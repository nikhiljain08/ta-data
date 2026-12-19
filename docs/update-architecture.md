# Layered install and upgrade (D67)

Goal: the installer never changes just because the website or the logic did. Three layers, each shipped and upgraded on its own.

| Layer | What it holds | Changes how often |
|---|---|---|
| `runtime` | Electron, the small launcher, the NSIS installer logic | rarely |
| `agent` | sync, Tally requests (read only), encrypted DB, data API, PIN | when the logic changes |
| `web` | the Next.js website (from ta-dashboard) | most often |

The launcher starts the newest verified `agent` payload from `userData/components/agent/<version>/`, and the agent starts the newest verified `web` payload from `userData/components/web/<version>/`. The previous version of each is kept for rollback.

## Release service (Supabase)

- Storage bucket `releases` (public read): the component zips.
- Schema `releases`: `components` (runtime, agent, web), `releases` (component, version, channel, sha256, size, signature, storage path, `requires` e.g. `{"agent_api": ">=3"}`, `provides` e.g. `{"agent_api": 3}`, notes, yanked, created_at). Writes only with the service role, from a publish script on the developer machine. The service key is never in the agent.
- Edge function `check-update` (public, read only, rate limited): input `{ installed: {runtime, agent, web}, channel, platform }`. Output: the ordered upgrade plan, resolved against `requires`/`provides`, e.g. `[agent 1.3, web 1.5]` because web 1.5 needs agent API 3. It sends back hashes, signatures and download URLs, never anything else.
- The agent sends only component versions and the channel. No company data, no machine id.
- Signing: ed25519 over each manifest entry. The private key stays offline with the developer. The public key is built into `runtime`. An unsigned or mismatched file is never run.

## Flows

- Install: a small installer (like the Windows Media Creation Tool) calls `check-update` with nothing installed, downloads `runtime`, `agent` and `web`, verifies, and shows progress. Offline: it says so and can be run again.
- Upgrade: the agent checks daily. The website shows "Upgrade available" with the layers it will change. One click downloads everything in the plan to a staging folder, verifies it, swaps atomically and restarts only what changed: `web` restarts its own process; `agent` restarts between sync cycles and resumes from the saved window ledger; `runtime` only on a real restart. A failed health check rolls back to the kept version.
- Compatibility is enforced both ways: an old agent ignores a web bundle it cannot serve, and the website says an agent upgrade is needed.

## Network rule (amends D49)

The only outbound call from the agent is `check-update` and the downloads it points at (one fixed host, HTTPS, signed). No business data leaves the computer. The agent still only reads from Tally (Rule 0).
