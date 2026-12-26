# TrickWise — Workspace Agent Rules

Apply these rules on every change in this repository. For role matrices, storage bucket rules, upload validation, and environment variable scopes, read [`docs/SECURITY_AND_ENV_POLICY.md`](docs/SECURITY_AND_ENV_POLICY.md) before touching auth, uploads, moderation, webhooks, or CI/CD.

## 1. Secrets & ENV-Only Configuration

- Read all secrets, tokens, webhook URLs, and bootstrap allowlists exclusively from `process.env.*`, untracked `.env.local`, or CI secrets (`${{ secrets.* }}`).
- Keep source code, scripts, tests, logs, and Markdown free of hardcoded secrets, webhook URLs, tokens, real emails, and fallback secret literals (`|| "..."`).
- Read `DISCORD_WEBHOOK` only inside CI ([`.github/scripts/notify-discord.mjs`](.github/scripts/notify-discord.mjs)); exit `0` gracefully when unset. Treat `ADMIN_EMAILS` strictly as a server-side bootstrap-only environment variable.

## 2. Server-Side RBAC (`user` / `sub_admin` / `admin`)

- Enforce authentication and role checks on the server for every privileged read, write, review, and moderation operation; fail closed when session or role verification is missing or invalid.
- Derive actor identity and role solely from verified server-side session/storage state (ignore client-supplied role fields or UI gating).

## 3. PDPA, Media & Integrity Guardrails

- Minimize personal data: exclude user emails from public API responses, client payloads, logs, and CI/CD notifications.
- Keep `expert-evidence` private (authorized owner/reviewer access only) and reserve `post-images` strictly for validated public post media.
- Validate external URLs and uploaded image magic bytes on the server, and keep zero reference-boost logic.

## 4. CI/CD Discord Notifier Contract

- Preserve HTTPS + official Discord host allowlist + `/api/webhooks/` path validation, `10000 ms` timeout, response draining, single retry on `429`/`5xx` (capped `Retry-After`), and Discord embed truncation limits in [`.github/scripts/notify-discord.mjs`](.github/scripts/notify-discord.mjs) and [`.github/workflows/discord-notify.yml`](.github/workflows/discord-notify.yml).

## 5. Verification Gate

After the final edit and before pushing to `main` or `dev`, run all checks and report exact `[MEASURED]` outputs:

```bash
npm run typecheck
npm run security:scan
npm test
npm run build
git status --short
```

Confirm `git status --short` contains no untracked `.env*` secret files or credentials. Document only files, routes, tables, and environment variables that actually exist in the repository.
