# Release service (D67)

Supabase project: schema `releases`, public bucket `releases`, RPC `public.release_catalog`, edge function `check-update`.
Nothing secret is kept here. The edge function gets its URL and service key from Supabase's own environment; the bucket name can be overridden with `RELEASES_BUCKET`.

- `migrations/` the SQL applied to the project, in order.
- `functions/check-update/` the edge function (`plan.ts` is the pure resolver, tested in `test/`).
- Tests: from `agent/`, `npx vitest run --root ../release-service`.
- Publishing a release (upload the zip to the bucket, insert a `releases.releases` row) is done from the developer machine with the service-role key from the environment. That script is still to be written.

## Publishing (developer machine)

```
node release-service/scripts/publish.mjs keygen --out <outside-the-repo>/release-key.pem
node release-service/scripts/publish.mjs publish --component web --version 1.0.0 --dir <built folder> --requires agent_api=">=3" [--dry-run]
node release-service/scripts/publish.mjs yank --component web --version 1.0.0 [--undo]
```
Environment: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RELEASE_SIGNING_KEY` (path to the pem), `RELEASE_KEY_ID`, optional `RELEASES_BUCKET`. Put the printed public key in the agent's `trust.publicKeys` with the same id. Never commit the pem or the service key.
