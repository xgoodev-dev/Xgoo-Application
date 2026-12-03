# Shipment customer ("brought in by") — migration

Adds `shipments.booked_by_customer_id`: the walk-in or business customer who brought the
parcel to the store. It is separate from the Sender (always the XGoo store) and from the
existing `shipments.customer_id` (which new Hub bookings fill with the sender's address-book entry).

## SQL

```sql
ALTER TABLE shipments
  ADD COLUMN IF NOT EXISTS booked_by_customer_id varchar
  REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shipments_booked_by_customer
  ON shipments (booked_by_customer_id);
```

Both statements are additive and idempotent. No backfill: every existing shipment starts with no customer.

## How it gets applied

1. **Automatically at runtime.** `ensureHubBookingColumns()` in `server/storage.ts` runs the same
   two statements the first time the server reads shipments. This is the same pattern the other
   Hub shipment columns use. **This means deploying the code applies the column to whatever
   database `DATABASE_URL` points at**, production included.
2. **Or by hand / drizzle:** `shared/schema.ts` has the column, so `npm run db:push` against a
   dev database will add it too. Don't run `db:push` against production. Use the SQL above if you
   want to apply it there ahead of the deploy.

## Rollback

```sql
DROP INDEX IF EXISTS idx_shipments_booked_by_customer;
ALTER TABLE shipments DROP COLUMN IF EXISTS booked_by_customer_id;
```
(Remove the column from `shared/schema.ts` and `ensureHubBookingColumns()` first, or it comes back on restart.)
