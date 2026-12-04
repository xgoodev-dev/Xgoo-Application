# Shipment From / To customers — migration

XGoo is the courier service provider. Each shipment can link **two** Hub customers
(individual or business), saved separately for later tracking:

| Role | Column | Meaning |
|------|--------|---------|
| **From** (shipper) | `shipments.booked_by_customer_id` | Who asked XGoo to move the parcel |
| **To** (consignee) | `shipments.receiver_customer_id` | Who receives the parcel |

These are separate from the booking address fields (`sender_*` / `receiver_*`) and from
the legacy `shipments.customer_id` address-book link.

## SQL

```sql
ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS booked_by_customer_id varchar
  REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shipments_booked_by_customer
  ON shipments (booked_by_customer_id);

ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS receiver_customer_id varchar
  REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shipments_receiver_customer
  ON shipments (receiver_customer_id);
```

All statements are additive and idempotent. No backfill: existing shipments start with no
linked From/To customers until Hub booking create auto-links them or staff assigns them.

## How it gets applied

1. **Automatically at runtime.** `ensureHubBookingColumns()` in `server/storage.ts` runs the
   same statements the first time the server reads shipments. Deploying the code applies the
   columns to whatever database `DATABASE_URL` points at.
2. **Or by hand / drizzle:** `shared/schema.ts` has both columns, so `npm run db:push` against
   a dev database will add them. Don't run `db:push` against production — use the SQL above.

## Rollback

```sql
DROP INDEX IF EXISTS idx_shipments_receiver_customer;
ALTER TABLE shipments DROP COLUMN IF EXISTS receiver_customer_id;
DROP INDEX IF EXISTS idx_shipments_booked_by_customer;
ALTER TABLE shipments DROP COLUMN IF EXISTS booked_by_customer_id;
```

(Remove the columns from `shared/schema.ts` and `ensureHubBookingColumns()` first, or they
come back on restart.)
