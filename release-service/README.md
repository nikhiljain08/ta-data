# Release service (D67)

Supabase project: schema `releases`, public bucket `releases`, RPC `public.release_catalog`, edge function `check-update`.
Nothing secret is kept here. The edge function gets its URL and service key from Supabase's own environment; the bucket name can be overridden with `RELEASES_BUCKET`.

- `migrations/` the SQL applied to the project, in order.
- `functions/check-update/` the edge function (`plan.ts` is the pure resolver, tested in `test/`).
- Tests: from `agent/`, `npx vitest run --root ../release-service`.
- Publishing a release is done from the developer machine with the service-role key from the environment, see below.

## Publishing (developer machine)

```
node release-service/scripts/publish.mjs keygen --out <outside-the-repo>/release-key.pem
node release-service/scripts/publish.mjs publish --installer agent/release/v0.1.N/TallySyncAgentSetup.exe --version 0.1.N   # the runtime layer; the file is on GitHub (D84)
node release-service/scripts/publish.mjs publish --dir agent/dist/web-app [--dry-run]      # or agent/dist/agent-layer; layer.json in the folder says what it is
node release-service/scripts/publish.mjs yank --component web --version 1.0.0 [--undo]
```
Environment: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RELEASE_SIGNING_KEY` (path to the pem), `RELEASE_KEY_ID`, optional `RELEASES_BUCKET`. Add the printed public key to `SHIPPED_KEYS` in `agent/src/config/update-config.ts` with the same id. Never commit the pem or the service key.
