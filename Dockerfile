# ============================================================
# XGoo Courier SaaS - Production Dockerfile
# Multi-stage build: deps → builder → runner
# ============================================================

# ---- Stage 1: Install ALL dependencies (including dev) ----
FROM node:22-alpine AS deps
WORKDIR /app

# Install native build tools required for compiling any optional packages
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json ./
RUN npm ci

# ---- Stage 2: Build (Vite client + esbuild server bundle) ----
FROM node:22-alpine AS builder
WORKDIR /app

# Copy all installed deps (including devDeps needed for build tools: tsx, vite, esbuild)
COPY --from=deps /app/node_modules ./node_modules

# Copy full source
COPY . .

# Vite bakes these into the client bundle at build time — pass as Docker build args
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_DEFAULT_OFFICE_SLUG
ARG VITE_SITE_URL
ARG VITE_META_PIXEL_ID
ARG VITE_WHATSAPP_NUMBER

ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID \
    VITE_DEFAULT_OFFICE_SLUG=$VITE_DEFAULT_OFFICE_SLUG \
    VITE_SITE_URL=$VITE_SITE_URL \
    VITE_META_PIXEL_ID=$VITE_META_PIXEL_ID \
    VITE_WHATSAPP_NUMBER=$VITE_WHATSAPP_NUMBER \
    NODE_OPTIONS=--max-old-space-size=2048

# Build: Vite compiles client → dist/public, esbuild bundles server → dist/index.cjs
RUN npm run build

# Drop dev/optional packages here so the runner can copy node_modules as-is instead of
# running a second `npm ci` (that second install was the memory spike killing Dokploy deploys).
RUN npm prune --omit=dev --omit=optional && npm cache clean --force

# ---- Stage 3: Production runner (lean image) ----
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3005

# Everything comes from the builder (already pruned to production deps), so nothing is
# installed twice. --chown avoids a slow `chown -R` over node_modules.
COPY --from=builder --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
# Logo used on the WhatsApp invoice PDF (server/shipment-invoice-pdf.ts)
COPY --from=builder --chown=node:node /app/attached_assets/XGoo-Logo-Build_20251130_080529_0001_1770959369961.png ./attached_assets/

# Create uploads directory owned by the non-root user
RUN mkdir -p /app/uploads && chown node:node /app /app/uploads

# Run as non-root user for security
USER node

# Expose the application port (default 3005)
EXPOSE 3005

# Health check endpoint verification
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3005/ || exit 1

CMD ["node", "dist/index.cjs"]
