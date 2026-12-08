import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Delete, Loader2, Lock, LogOut, ShieldCheck, Store, UserRound } from "lucide-react";
import { ALL_HUB_PERMISSIONS } from "@shared/hub-staff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PinField } from "@/components/staff/ChangeOwnPinDialog";
import xgooLogo from "@assets/XGoo-Logo-Build_20251130_080529_0001_1770959369961.png";
import { apiRequest } from "@/lib/queryClient";
import { setHubStaffSession } from "@/lib/hub-staff-session";
import {
  isHubStaffSessionQuery,
  setHubStaffStore,
  useHubStaff,
  type HubStaffPickerProfile,
  type HubStaffSessionInfo,
} from "@/hooks/use-hub-staff";
import { useAuth } from "@/hooks/use-auth";
import { workspaceLoginPath } from "@/lib/ops-workspace";
import { cn } from "@/lib/utils";
import { XGOO_MODULES } from "@/components/marketing/site-info";

const PIN_MAX = 6;

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/**
 * Full-screen "who's working?" step shown after a Hub login when the store uses
 * staff profiles. Pick your name, type your PIN; the app opens as you.
 */
export function StaffPinGate({ info }: { info: HubStaffSessionInfo }) {
  const queryClient = useQueryClient();
  const { logout } = useAuth();
  const { stores, staffStoreId, canChooseStore } = useHubStaff();
  const [selected, setSelected] = useState<HubStaffPickerProfile | null>(
    info.profiles.length === 1 ? info.profiles[0] : null,
  );
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(
    async (value: string) => {
      if (!selected || value.length < 4 || busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await apiRequest("POST", "/api/hub-staff/session", { profileId: selected.id, pin: value });
        const data = (await res.json()) as { token: string; expiresAt: string };
        setHubStaffSession(data.token, data.expiresAt);
        // Everything cached so far was loaded without a staff session.
        queryClient.removeQueries({ predicate: (q) => !isHubStaffSessionQuery(q) });
        await queryClient.invalidateQueries({ predicate: isHubStaffSessionQuery });
      } catch (err) {
        const message = err instanceof Error ? err.message.replace(/^\d{3}:\s*/, "") : "Could not sign in";
        setError(message);
        setPin("");
        void queryClient.invalidateQueries({ predicate: isHubStaffSessionQuery });
      } finally {
        setBusy(false);
      }
    },
    [busy, queryClient, selected],
  );

  const press = useCallback(
    (digit: string) => {
      setError(null);
      setPin((current) => (current.length >= PIN_MAX ? current : current + digit));
    },
    [],
  );

  // Keyboard: digits, backspace, enter, escape.
  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") setPin((current) => current.slice(0, -1));
      else if (event.key === "Enter") void submit(pin);
      else if (event.key === "Escape") {
        setSelected(null);
        setPin("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pin, press, selected, submit]);

  // Auto-submit once 6 digits are typed (4–5 digit PINs use the OK key / Enter).
  useEffect(() => {
    if (pin.length === PIN_MAX) void submit(pin);
  }, [pin, submit]);

  const signOutOfHub = async () => {
    queryClient.clear();
    await logout();
    window.location.href = workspaceLoginPath("hub");
  };

  return (
    <div className="flex min-h-svh flex-col bg-[#F6F7F9] dark:bg-background">
      <header className="flex items-center justify-between gap-3 border-b border-border/70 bg-card px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <img src={xgooLogo} alt="XGoo" className="size-9 shrink-0 object-contain" />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-base font-bold">{XGOO_MODULES.hub.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              Staff sign-in{info.storeName ? ` · ${info.storeName}` : ""}
            </p>
          </div>
        </div>
        {canChooseStore ? (
          <Select
            value={staffStoreId || undefined}
            onValueChange={(id) => {
              setSelected(null);
              setPin("");
              setHubStaffStore(id);
            }}
          >
            <SelectTrigger className="ml-auto w-44 sm:w-56" aria-label="Store">
              <Store className="mr-2 h-4 w-4 text-muted-foreground" />
              <SelectValue placeholder="Choose store" />
            </SelectTrigger>
            <SelectContent>
              {stores.map((store) => (
                <SelectItem key={store.id} value={store.id}>
                  {store.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <button
          type="button"
          onClick={signOutOfHub}
          className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
          data-testid="button-staff-gate-logout"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Sign out of {XGOO_MODULES.hub.name}</span>
        </button>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:py-12">
        {info.setupNeeded ? (
          <FirstAdminSetup info={info} />
        ) : !selected ? (
          <div className="w-full max-w-3xl">
            <div className="mb-6 text-center">
              <h1 className="text-2xl font-semibold tracking-tight">Who's working?</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Pick your name and enter your PIN. Everything you do is recorded under your name.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {info.profiles.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  disabled={!profile.hasPin}
                  onClick={() => {
                    setSelected(profile);
                    setPin("");
                    setError(null);
                  }}
                  className={cn(
                    "flex flex-col items-center gap-3 rounded-2xl border border-zinc-200/80 bg-white p-5 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)] transition-colors dark:border-border dark:bg-card",
                    profile.hasPin ? "hover:border-primary/60" : "cursor-not-allowed opacity-60",
                  )}
                  data-testid={`button-staff-profile-${profile.id}`}
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
                    {initials(profile.name) || <UserRound className="h-6 w-6" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{profile.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {profile.hasPin ? profile.roleLabel : "No PIN set yet"}
                    </span>
                  </span>
                  {profile.locked ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                      <Lock className="h-3 w-3" /> Locked
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            <p className="mt-6 text-center text-xs text-muted-foreground">
              Not on the list or forgot your PIN? Ask your store admin or {XGOO_MODULES.command.name}.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-xs">
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setPin("");
                setError(null);
              }}
              className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              Not {selected.name.split(" ")[0]}?
            </button>
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)] dark:border-border dark:bg-card">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
                {initials(selected.name)}
              </span>
              <p className="mt-3 font-semibold">{selected.name}</p>
              <p className="text-xs text-muted-foreground">{selected.roleLabel}</p>

              <div className="mt-5 flex justify-center gap-2.5" aria-label={`${pin.length} digits entered`}>
                {Array.from({ length: PIN_MAX }).map((_, index) => (
                  <span
                    key={index}
                    className={cn(
                      "h-3.5 w-3.5 rounded-full border-2",
                      index < pin.length ? "border-primary bg-primary" : "border-zinc-300 dark:border-zinc-600",
                    )}
                  />
                ))}
              </div>
              <p className={cn("mt-3 min-h-5 text-sm", error ? "text-rose-600" : "text-muted-foreground")} role="status">
                {busy ? "Checking…" : error || "Enter your 4–6 digit PIN"}
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                  <PinKey key={digit} onClick={() => press(digit)} disabled={busy}>
                    {digit}
                  </PinKey>
                ))}
                <PinKey onClick={() => setPin((current) => current.slice(0, -1))} disabled={busy} aria-label="Delete">
                  <Delete className="h-5 w-5" />
                </PinKey>
                <PinKey onClick={() => press("0")} disabled={busy}>
                  0
                </PinKey>
                <PinKey
                  onClick={() => void submit(pin)}
                  disabled={busy || pin.length < 4}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                  aria-label="Sign in"
                >
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "OK"}
                </PinKey>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function PinKey({
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-14 items-center justify-center rounded-xl bg-muted text-xl font-semibold tabular-nums transition-colors hover:bg-muted/70 disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** A store with no staff yet: the store admin / Command creates the first Store admin here. */
function FirstAdminSetup({ info }: { info: HubStaffSessionInfo }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!info.canSetup) {
    return (
      <div className="w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white p-6 text-center dark:border-border dark:bg-card">
        <ShieldCheck className="mx-auto h-8 w-8 text-primary" />
        <h1 className="mt-3 text-lg font-semibold">No staff profiles yet</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Each person needs a staff profile and PIN to use {info.storeName || "this store"}. Ask your store admin or{" "}
          {XGOO_MODULES.command.name} to add you.
        </p>
      </div>
    );
  }

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest("POST", "/api/hub-staff/profiles", {
        name: name.trim(),
        role: "store_admin",
        permissions: ALL_HUB_PERMISSIONS,
        pin,
        ...(info.storeId ? { branchId: info.storeId } : {}),
      });
      await queryClient.invalidateQueries({ predicate: isHubStaffSessionQuery });
    } catch (err) {
      setError(err instanceof Error ? err.message.replace(/^\d{3}:\s*/, "") : "Could not create the profile");
    } finally {
      setBusy(false);
    }
  };

  const ready = name.trim().length > 0 && /^\d{4,6}$/.test(pin) && pin === pin2 && !busy;
  return (
    <div className="w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.04)] dark:border-border dark:bg-card">
      <ShieldCheck className="h-8 w-8 text-primary" />
      <h1 className="mt-3 text-lg font-semibold">Set up staff sign-in</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Everyone using {info.storeName || "this store"} will pick their name and enter a PIN. Start with yourself as
        Store admin — you can add the rest of the team from Staff.
      </p>
      <div className="mt-5 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="first-admin-name">Your name</Label>
          <Input id="first-admin-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <PinField id="first-admin-pin" label="Your PIN (4–6 digits)" value={pin} onChange={setPin} />
        <PinField id="first-admin-pin-2" label="Repeat PIN" value={pin2} onChange={setPin2} />
        {pin2 && pin !== pin2 ? <p className="text-sm text-rose-600">The PINs don't match.</p> : null}
        {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        <Button className="w-full" disabled={!ready} onClick={create}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Create Store admin
        </Button>
      </div>
    </div>
  );
}
