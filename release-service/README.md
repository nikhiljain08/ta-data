# Release service (D67)

Supabase project: schema `releases`, public bucket `releases`, RPC `public.release_catalog`, edge function `check-update`.
Nothing secret is kept here. The edge function gets its URL and service key from Supabase's own environment; the bucket name can be overridden with `RELEASES_BUCKET`.

- `migrations/` the SQL applied to the project, in order.
- `functions/check-update/` the edge function (`plan.ts` is the pure resolver, tested in `test/`).
- Tests: from `agent/`, `npx vitest run --root ../release-service`.
- Publishing a release (upload the zip to the bucket, insert a `releases.releases` row) is done from the developer machine with the service-role key from the environment. That script is still to be written.
