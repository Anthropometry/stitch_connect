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

## 4. M1: sign-up and sign-in

Run every command from the `app` folder. When a command asks for a value, type or paste it **there**, never in chat.

### 4.1 Server secrets (Cloudflare Worker)

1. **Supabase secret key:** Supabase → Project Settings → API keys → **Secret keys** → copy the `sb_secret_…` key, then:
   ```powershell
   npx.cmd wrangler secret put SUPABASE_SECRET_KEY
   ```
2. **PIN pepper:** a long random value that protects PINs. Create one with:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Copy the output, then run:
   ```powershell
   npx.cmd wrangler secret put PIN_PEPPER
   ```
   **Keep an offline copy** (e.g. a password manager). If it is lost, every PIN stops working.

### 4.2 Cloudflare Turnstile (bot check)

1. Cloudflare dashboard → **Turnstile** → **Add widget**. Name: `stitch-connect`. Hostnames: `stitch-connect.patience-sombang.workers.dev` and `localhost`. Mode: **Managed**. Create.
2. Copy the **Site key** (public) into `app/wrangler.jsonc` → `"TURNSTILE_SITE_KEY": "…"`, or tell Claude and it will add it.
3. Copy the **Secret key**, then:
   ```powershell
   npx.cmd wrangler secret put TURNSTILE_SECRET_KEY
   ```

### 4.3 Meta WhatsApp (test number, AD-17): **ON HOLD (AD-41)**

Skip this section for now: the WhatsApp check is switched off (`"PHONE_CHECK": "off"` in `app/wrangler.jsonc`). When you're ready, do the steps below, set `"PHONE_CHECK": "whatsapp"`, and deploy.

1. developers.facebook.com → **My Apps** → the app used for the Figma version → **WhatsApp** → **API Setup**.
2. Note the **test number** (public) and give it to Claude for `WHATSAPP_BUSINESS_NUMBER`. Under **To**, add up to 5 tester WhatsApp numbers (each gets a confirmation code).
3. Copy the **Phone number ID**, then:
   ```powershell
   npx.cmd wrangler secret put META_PHONE_NUMBER_ID
   ```
4. Create a **permanent access token**: Business settings → System users → add a system user with access to the app → Generate token with `whatsapp_business_messaging`. Then:
   ```powershell
   npx.cmd wrangler secret put META_ACCESS_TOKEN
   ```
5. App settings → Basic → **App secret** → Show. Then:
   ```powershell
   npx.cmd wrangler secret put META_APP_SECRET
   ```
6. Choose a **verify token**: any long word you make up. Then:
   ```powershell
   npx.cmd wrangler secret put META_VERIFY_TOKEN
   ```
7. WhatsApp → **Configuration** → Webhook → Edit. Callback URL: `https://stitch-connect.patience-sombang.workers.dev/api/whatsapp`. Verify token: the same word as step 6. Then **Verify and save**, and under Webhook fields **subscribe to `messages`**. This works only after M1 is deployed.

### 4.4 Database

Say **"approve db push"** for migration `20261205000000_m1_identity`, then run `npx.cmd supabase db push --remote`.

## 5. M2: photo storage (R2 bucket `sc-public`)

Holds avatars, covers and piece photos (AD-14). Free up to 10 GB; M2 stays far below that.

1. Go to **dash.cloudflare.com** and sign in to the Stitch Connect account (the one that owns `stitch-connect.patience-sombang.workers.dev`).
2. Left menu: **Storage & databases → R2 object storage** (older dashboards: **R2**).
3. If it asks you to **enable R2** or add a **payment method**: stop and tell Claude. Do not enter card details until we have decided together. If it does not ask, carry on.
4. Click **Create bucket**.
   - **Bucket name:** `sc-public` (exactly, lower case).
   - **Location:** **Specify jurisdiction / location hint → Western Europe (WEUR)**. Leave jurisdiction as **Automatic** (not "EU"), unless Claude says otherwise.
   - **Default storage class:** **Standard**.
5. Click **Create bucket**.
6. In the bucket, open **Settings**. Change nothing. Public access is off by default, which is what we want (the app serves photos itself):
   - **Custom domains:** empty.
   - If you see **Public Development URL** (or **R2.dev subdomain**) with an **Enable** button, leave it alone. If that section is not shown at all, that is fine too.
7. Tell Claude "bucket created". Claude then adds it to `app/wrangler.jsonc`. Deploys fail until this step is done.
8. When asked, say **"approve db push"** for the M2 migrations and run `npx.cmd supabase db push --remote` from `app/`.

No new secrets are needed: the Worker reaches the bucket through its binding.

## 6. M3a: chat files and translation

1. **R2 bucket `sc-private`:** created by the owner (2026-12-06) the same way as `sc-public` in §5: Western Europe, public access off, no custom domain. Bound in `app/wrangler.jsonc` as `PRIVATE_BUCKET`. Chat photos, PDFs and voice notes go here and are only served through the Worker to the two people in the conversation.
2. **Workers AI:** nothing to create. The binding `AI` is in `app/wrangler.jsonc`; translation uses Meta's open model `@cf/meta/m2m100-1.2b` on the free daily allowance. If Cloudflare ever asks for a payment method for Workers AI, stop and tell Claude.
3. When asked, say **"approve db push"** for `m3_messaging` and run `npx.cmd supabase db push --remote` from `app/`.

No new secrets are needed for M3a. Push notifications (M3b) will add keys and a database webhook.

## 7. M3b: push notifications

Three steps. No secret is ever pasted into chat or saved in a file. Run the commands in PowerShell from the `app` folder.

**Step 1: push keys.** This creates a key pair on your PC, sends the private key straight to Cloudflare, and shows only the public key:

```powershell
node scripts/vapid-keys.mjs | npx.cmd wrangler secret put VAPID_PRIVATE_KEY
```

Copy the **public key** it prints (a long text starting with `B`) and paste it to Claude. It is public by design; Claude puts it in `app/wrangler.jsonc`. If you run the command again, the old keys stop working, so send Claude the new public key.

**Step 2: webhook secret.** This makes a random secret that only the database and the Worker know:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Copy the text it prints (keep the window open; do not paste it in chat). Then run:

```powershell
npx.cmd wrangler secret put PUSH_WEBHOOK_SECRET
```

and paste the same text when it asks.

**Step 3: the database webhook (Supabase).**

1. Go to **supabase.com/dashboard**, open the Stitch Connect project.
2. Webhooks are **not** under the Database menu. In the narrow bar of icons on the far left, click **Integrations** (near the bottom), then **Database Webhooks**. Or open `https://supabase.com/dashboard/project/ntrcppaqtisomiwteycd/integrations/webhooks/overview`, or press **Ctrl+K** and type "webhooks". If it asks to **enable** webhooks, click **Enable webhooks**.
3. Click **Create a new hook**.
   - **Name:** `push_new_message`
   - **Table:** `messages` (schema `public`)
   - **Events:** tick **Insert** only.
   - **Type:** **HTTP Request**
   - **Method:** `POST`
   - **URL:** `https://stitch-connect.patience-sombang.workers.dev/api/push/send`
   - **Timeout:** `5000`
   - **HTTP Headers:** keep `Content-type: application/json`, then **Add a new header**: name `x-webhook-secret`, value: the text from step 2.
   - **HTTP Parameters:** none.
4. Click **Create webhook**. Close the PowerShell window from step 2.

**Step 4:** when asked, say **"approve db push"** for `m3b_push`.

The webhook sends each new message to the Worker, which refuses it without the secret. The Worker then reads the message again from the database and notifies the other person's devices.

## 8. M4a: measurements

Nothing to create. Measurement files use the `sc-private` bucket from §6.

1. Say **"approve db push"** for `m4a_measurements`. I then run the push.

## 9. M4b: clients and orders

The migration `m4b_clients_orders` is already pushed. One step tells clients when their order moves on (Sewing, Ready, Delivered, Cancelled):

1. Open the Database Webhooks page as in §7 step 3 (**Integrations** → **Database Webhooks**).
2. Click **Create a new hook**.
   - **Name:** `push_order_status`
   - **Table:** `orders` (schema `public`)
   - **Events:** tick **Update** only.
   - **Type:** **HTTP Request**
   - **Method:** `POST`
   - **URL:** `https://stitch-connect.patience-sombang.workers.dev/api/push/send` (the same as `push_new_message`)
   - **Timeout:** `5000`
   - **HTTP Headers:** keep `Content-type: application/json`, then **Add a new header**: name `x-webhook-secret`, value: the **same** secret as `push_new_message` (open `push_new_message` with **Edit** and copy its `x-webhook-secret` value). If you cannot see it, make a new secret as in §7 step 2 and put it in **both** webhooks and in `PUSH_WEBHOOK_SECRET`.
   - **HTTP Parameters:** none.
3. Click **Create webhook**.

The Worker ignores updates that do not change the status, and reads the order again from the database before it sends anything. The order summary uses the Workers AI binding that translation already uses: nothing to set up.

## 10. M5: camera measurement

1. **R2 bucket `sc-research`** (Keep my photos, AD-36): create it the same way as `sc-public` in §5 (Western Europe, Standard, public access off, no custom domain, no Public Development URL). Tell Claude "bucket created"; Claude then binds it in `app/wrangler.jsonc` as `RESEARCH_BUCKET`. Until then the camera works and saves sets, but no photos are kept (the upload answers 503).
2. **Camera files:** nothing to upload. They ship with the app (proposed AD-46). The build copies MediaPipe's WebAssembly from the installed package; the two model files are in `app/public/models/estimate-v0/1.0.0/`.
3. Say **"approve db push"** for `m5_camera`. Claude then runs the push.
4. Later (AD-36): give the model team read access to `sc-research` with a separate R2 token. Not needed for M5 to work.

## 11. M6: admin, moderation and sample accounts

After the M6 database change is pushed ("approve db push") and the app is deployed:

1. **Make your account the admin.** Supabase dashboard → SQL Editor → run, with your own number in full:
   `insert into public.admins (profile_id) select id from public.profiles where phone = '+237XXXXXXXXX';`
   Then open Profile in the app: an **Admin** entry appears. To remove an admin: `delete from public.admins where profile_id = (select id from public.profiles where phone = '+237XXXXXXXXX');`
2. **Sample accounts (AD-49).** Claude does these steps with your go-ahead; they are listed so you know what happens:
   - a random token is written to `app/samples.local/token.txt` (git-ignored) and set as the Worker secret `SAMPLE_TOKEN`;
   - `node scripts/sample-accounts.mjs` makes the accounts; the numbers, PINs and details are in `app/samples.local/sample-accounts.local.md`;
   - the secret is deleted again (`npx.cmd wrangler secret delete SAMPLE_TOKEN`), which closes the sample routes.
   To remove all samples later: set the secret again, run `node scripts/sample-accounts.mjs --remove`, delete the secret.

## 12. M8: Body M (camera engine)

- Model files: R2 bucket `sc-models`, folder `anthro/r4/` (done 2026-12-09). Never in Git (`Model/` is ignored).
- Worker var in `app/wrangler.jsonc`: `BODYM_ALLOWED` (`on` while the app is non-commercial). Anything else stops serving the files and the camera offers entry by hand. Changing it needs a deploy.
- Everyone gets Body M in the camera (owner, 2026-12-10: no switch).
- Local test of the files route: `npx.cmd wrangler r2 object put sc-models/anthro/r4/<file> --file ../Model/<file> --local` for the four files, then `npm.cmd run preview:worker`.
- A new model version: new folder (for example `anthro/r5/`), new `MANIFEST_SHA256` in `app/src/features/camera/bodymFiles.ts`, and the code copied again from the model project.

## 13. M9: sign in with Google or an email code

Do these in order. The code is ready on branch `m9-signin`; nothing goes live before the migration push.

1. **Google Cloud**: create an OAuth client (type *Web application*). Authorised redirect URI: `https://ntrcppaqtisomiwteycd.supabase.co/auth/v1/callback`. Consent screen: app name Stitch Connect, scopes `email` and `profile` only.
2. **Supabase → Authentication → Sign In / Providers → Google**: turn on, paste the client ID and secret. Keep the secret out of Git.
3. **Supabase → Authentication → URL Configuration**: Site URL = the live app address. Redirect URLs: the live address + `/auth/callback`, and `http://localhost:5173/auth/callback` for testing.
4. **Email codes (D1)**: Supabase → Authentication → Emails → SMTP settings: custom SMTP with a Gmail address and a Gmail *app password* (Google account → Security → 2-Step Verification → App passwords). Host `smtp.gmail.com`, port 465.
5. **Email template** "Magic link": make it show the code, e.g. `Your Stitch Connect code is {{ .Token }}. It expires in 10 minutes.` Set the email OTP length to 6 and expiry to 600 seconds.
6. **Bot check**: leave Authentication → Attack Protection → CAPTCHA **off**. The Worker checks Turnstile before it asks Supabase to send a code (`/api/email/start`). Turning Supabase's CAPTCHA on would also block phone + PIN sign-in.
7. **Suspended accounts**: after the migration push, Authentication → Hooks → *Customize Access Token*: turn on, choose `public.custom_access_token_hook`.
8. **Migration**: type "approve db push"; then from `app/`: `npx.cmd supabase db push --remote --yes` (applies `20261218000000_m9_identity_signin.sql`).

## 14. Later milestones

| When | What |
|---|---|
| M6 | R2 bucket `sc-backup` |
| M7 | Own domain; dedicated WhatsApp business SIM; Meta business verification |
