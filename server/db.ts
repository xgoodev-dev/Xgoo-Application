import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

/**
 * Vercel/serverless: keep the pool tiny so we do not exhaust the DB connection limit.
 * Long-lived Node (Docker, VPS): default pg pool sizing is fine.
 */
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().replace(/^["']|["']$/g, "");
  if (!trimmed || trimmed === "undefined" || trimmed === "null") return undefined;
  return trimmed;
}

export function getSupabaseProjectRef(): string | null {
  const explicit = cleanEnvValue(process.env.SUPABASE_PROJECT_REF);
  if (explicit) return explicit;
  const supabaseUrl =
    cleanEnvValue(process.env.SUPABASE_URL) || cleanEnvValue(process.env.VITE_SUPABASE_URL);
  if (!supabaseUrl) return null;
  const match = supabaseUrl.match(/https?:\/\/([^.]+)\.supabase\.co/i);
  return match?.[1] ?? null;
}

/**
 * Passwords with @, #, etc. break postgres URLs unless encoded.
 * Split on the last @ so user:password can contain @.
 */
export function normalizePostgresUrl(raw: string): string {
  let trimmed = raw.trim().replace(/^["']|["']$/g, "");
  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) {
    trimmed = `postgresql://${trimmed}`;
  }

  const protoMatch = trimmed.match(/^(postgres(?:ql)?:\/\/)(.+)$/i);
  if (!protoMatch) return trimmed;

  const rest = protoMatch[2];
  const atIndex = rest.lastIndexOf("@");
  if (atIndex === -1) return trimmed;

  const userinfo = rest.slice(0, atIndex);
  const hostpart = rest.slice(atIndex + 1);
  const colonIndex = userinfo.indexOf(":");
  if (colonIndex === -1) return trimmed;

  const user = userinfo.slice(0, colonIndex);
  const password = userinfo.slice(colonIndex + 1);
  let decodedPassword = password;
  try {
    decodedPassword = decodeURIComponent(password);
  } catch {
    decodedPassword = password;
  }
  const encodedPassword = encodeURIComponent(decodedPassword);

  return `${protoMatch[1]}${user}:${encodedPassword}@${hostpart}`;
}

/** Supabase pooler requires username postgres.[project-ref], not plain postgres. */
export function fixSupabasePoolerUrl(raw: string): string {
  const normalized = normalizePostgresUrl(raw);
  if (!normalized.includes("pooler.supabase.com")) return normalized;

  const projectRef = getSupabaseProjectRef();
  if (!projectRef) return normalized;

  const match = normalized.match(/^(postgres(?:ql)?:\/\/)([^:]+):(.+)$/i);
  if (!match) return normalized;

  const [, proto, user, rest] = match;
  const nextUser = user === "postgres" ? `postgres.${projectRef}` : user;
  // Shared regional poolers reject tenants on stale aws-0 hosts; current projects live on aws-1.
  const nextRest = rest.replace(
    /@aws-0-([a-z0-9-]+)\.pooler\.supabase\.com/i,
    "@aws-1-$1.pooler.supabase.com",
  );
  return `${proto}${nextUser}:${nextRest}`;
}

export function getDatabaseHost(connectionString: string): string {
  const match = connectionString.match(/@([^/?:]+)/);
  const hostWithPort = match?.[1] ?? "";
  const host = hostWithPort.split(":")[0];
  return host || "unknown";
}

function isValidConnectionString(url: string): boolean {
  return /@/.test(url) && getDatabaseHost(url) !== "unknown";
}

function buildSupabasePoolerUrl(): string | null {
  const projectRef = getSupabaseProjectRef();
  const password = cleanEnvValue(process.env.SUPABASE_DB_PASSWORD);
  const poolerHost = cleanEnvValue(process.env.SUPABASE_POOLER_HOST);

  if (!projectRef || !password || !poolerHost) return null;

  const encodedPassword = encodeURIComponent(password);
  return `postgresql://postgres.${projectRef}:${encodedPassword}@${poolerHost}:6543/postgres`;
}

function resolveDatabaseUrl(): string {
  const poolerFromParts = buildSupabasePoolerUrl();
  const databasePoolUrl = cleanEnvValue(process.env.DATABASE_POOL_URL);
  const databaseUrl = cleanEnvValue(process.env.DATABASE_URL);
  const postgresUrl = cleanEnvValue(process.env.POSTGRES_URL);

  if (isServerless) {
    const serverlessCandidates = [
      databasePoolUrl,
      poolerFromParts,
      databaseUrl?.includes("pooler.supabase.com") ? databaseUrl : undefined,
    ]
      .filter(Boolean)
      .map((url) => fixSupabasePoolerUrl(url as string));

    for (const value of serverlessCandidates) {
      if (isValidConnectionString(value)) return value;
    }

    throw new Error(
      "On Vercel, set DATABASE_POOL_URL to the Supabase Transaction pooler URI (port 6543, user postgres.[project-ref]). Remove direct db.*.supabase.co URLs.",
    );
  }

  const candidates = [
    databasePoolUrl,
    poolerFromParts,
    databaseUrl,
    postgresUrl,
  ]
    .filter(Boolean)
    .map((url) => fixSupabasePoolerUrl(url as string));

  for (const value of candidates) {
    if (isValidConnectionString(value)) return value;
  }

  throw new Error(
    "DATABASE_URL must be set. On Supabase, use the pooler URI (port 6543) or set SUPABASE_PROJECT_REF + SUPABASE_DB_PASSWORD + SUPABASE_POOLER_HOST.",
  );
}

const connectionString = resolveDatabaseUrl();
export const databaseHost = getDatabaseHost(connectionString);

/** Smart SSL detection: Docker internal networks, local databases, cloud providers, and env overrides */
function shouldEnableSsl(url: string): boolean {
  // Explicit environment variable overrides
  const envSsl = cleanEnvValue(
    process.env.DATABASE_SSL || process.env.DB_SSL || process.env.PGSSLMODE,
  );
  if (envSsl === "false" || envSsl === "0" || envSsl === "disable") return false;
  if (envSsl === "true" || envSsl === "1" || envSsl === "require") return true;

  // URL query params
  if (/sslmode=disable/i.test(url) || /ssl=false/i.test(url)) return false;
  if (/sslmode=require/i.test(url) || /ssl=true/i.test(url)) return true;

  // Known cloud providers requiring SSL
  if (
    url.includes("supabase.co") ||
    url.includes("supabase.com") ||
    url.includes("pooler.supabase.com") ||
    url.includes("neon.tech") ||
    url.includes("cockroachlabs.cloud") ||
    url.includes("render.com") ||
    url.includes("railway.app") ||
    url.includes("aivencloud.com")
  ) {
    return true;
  }

  // Local / Docker network hostnames (e.g. postgres, db, localhost, 127.0.0.1, 0.0.0.0, internal service names)
  const host = getDatabaseHost(url).toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "postgres" ||
    host === "db" ||
    host === "database" ||
    !host.includes(".") // Single-word container host in Docker Compose / Dokploy network
  ) {
    return false;
  }

  return true;
}

const useSsl = shouldEnableSsl(connectionString);
const pool = new Pool({
  connectionString,
  max: isServerless ? 1 : 10,
  idleTimeoutMillis: isServerless ? 5000 : 30000,
  connectionTimeoutMillis: isServerless ? 15000 : 20000,
  // Supabase / PgBouncer transaction pooler on serverless requires prepared statements off.
  ...(isServerless ? { allowExitOnIdle: true, prepare: false as const } : {}),
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});

pool.on("error", (err) => {
  console.error("Unexpected Postgres pool error:", err);
});

export { pool };

export const db = drizzle(pool, { schema });

export async function verifyDatabaseConnection(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("SELECT 1");
  } finally {
    client.release();
  }
}
