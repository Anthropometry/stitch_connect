# Stitch Connect: Account Setup

Step-by-step setup for the accounts the app uses. Each step is done **by the owner**.

**On this PC, PowerShell blocks scripts, so type `npx.cmd` instead of `npx`** (and `npm.cmd` if `npm` is blocked). The `.cmd` versions run without changing any security setting.

**Golden rule: never paste a secret into chat, a document or the code.**

- Public values (the Supabase URL and the *publishable* key) may be shared.
- Secret values go only into the dashboards or the `wrangler secret` prompt:
  - the Supabase *secret* or *service_role* key;
  - the database password;
  - Cloudflare API tokens;
  - Meta tokens.

## 1. Supabase (database and sign-in)

Project: `ntrcppaqtisomiwteycd` (AD-38).

1. **Region.** Dashboard → Project Settings → General. Region: **West EU (Ireland, `eu-west-1`)**, confirmed by the owner on 2026-12-04 (AD-11).
2. **Public values.** Project Settings → API keys. Copy the **publishable** key. It starts with `sb_publishable_` and is safe to share. The Project URL is `https://ntrcppaqtisomiwteycd.supabase.co`.
3. **Link the CLI** on your PC (once). In a terminal, from the repository folder:
   ```powershell
   cd app
   npx.cmd supabase login
   npx.cmd supabase link --project-ref ntrcppaqtisomiwteycd
   ```
   `link` asks for the **database password**. Type it there, never in chat.

   Always add `--remote` to database commands (`db push --remote`): this version of the Supabase CLI otherwise targets a local Docker database, which this project does not use.
4. **Applying database changes.** When Claude reports a migration is ready and you have said **"approve db push"**:
   ```powershell
   cd app
   npx.cmd supabase db push --remote
   ```
   Claude may run this for you only after your "approve db push".

## 2. Cloudflare (hosting and server code)

1. **Log in Wrangler** on your PC (once): `cd app`, then `npx.cmd wrangler login`. A browser window opens; approve it.
2. **First deploy by hand** (creates the `stitch-connect` Worker and its `workers.dev` address): `cd app`, then `npm.cmd run build`, then `npx.cmd wrangler deploy`. Note the address it prints.
3. **API token for GitHub deploys.** Cloudflare dashboard → My Profile → API Tokens → Create Token → template **"Edit Cloudflare Workers"** → limit to your account → create. Copy it **straight into GitHub** (next section), not into chat.
4. **Account ID.** Cloudflare dashboard → Workers & Pages → Account details (right side). The Account ID is not secret, but store it as a GitHub secret too, for tidiness.

## 3. GitHub (Anthropometry/stitch_connect)

1. **Secrets.** Settings → Secrets and variables → Actions → New repository secret:
   - `CLOUDFLARE_API_TOKEN`: the token from 2.3;
   - `CLOUDFLARE_ACCOUNT_ID`: from 2.4.
2. **Production approval.** Settings → Environments → New environment `production` → Required reviewers → add yourself. Every deploy then waits for your click.
3. **Protect `main`.** Settings → Branches → Add rule for `main`: require a pull request before merging; require status checks to pass (select `ci`); do not allow bypassing.

## 4. Later milestones (not needed for M0)

| When | What |
|---|---|
| M1 | Meta developer app + test number (from the Figma setup); webhook URL `https://<worker address>/api/whatsapp`; Worker secrets via `npx.cmd wrangler secret put <NAME>`; Cloudflare Turnstile site |
| M2 | R2 buckets `sc-public`, `sc-private`; later `sc-research`, `sc-backup` |
| M7 | Own domain; dedicated WhatsApp business SIM; Meta business verification |
