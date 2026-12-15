# Database tests (local Postgres, not Supabase)

Checks the schema, security rules and order function against plain Postgres 16 with stand-ins
for Supabase's `auth` and `storage` schemas. Never run these on the real Supabase project.

```bash
createdb otns_test
for f in tests/00_local_stubs.sql migrations/*.sql seed.sql tests/10_security_and_orders.sql tests/20_rep_trails.sql tests/30_function_grants.sql tests/40_admin_role.sql tests/50_product_images.sql tests/60_outlet_import.sql tests/70_multi_distributor.sql tests/80_day_km.sql tests/90_sales_managers.sql tests/95_regional_managers.sql tests/97_security.sql tests/99_targets.sql; do
  psql -d otns_test -f "$f"
done
```

Expected: reps see only their own beats' outlets, a rep's new outlet is forced to `pending`,
ordering for another rep's outlet fails, repeat order submits return the same order, reps cannot
change order status or prices, and `rep_trails` returns nothing for reps.
