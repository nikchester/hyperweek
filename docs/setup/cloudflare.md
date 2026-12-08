# Cloudflare setup (#4)

Hosts the token-exchange Worker (`worker/`) that adds `client_secret` to Google token requests. Free plan only; no domain and no DNS changes — the Worker uses a `*.workers.dev` address.

## Account (now)

1. Sign up at <https://dash.cloudflare.com/sign-up> and confirm the e-mail. Do not add a payment method and do not subscribe to Workers Paid.
2. Do not add a website/domain: DNS stays where it is.
3. Open **Workers & Pages** (<https://dash.cloudflare.com/?to=/:account/workers-and-pages>). On first visit choose a `workers.dev` subdomain (for example `nikchester`). The Worker will live at `https://hyperweek-auth.<subdomain>.workers.dev`.
4. Send the team the `workers.dev` subdomain and the **Account ID** (shown on the Workers & Pages overview; it is not secret).

## Deploy access (choose one)

**Option A — deploy from GitHub Actions (recommended, keeps deployment in code).**

1. <https://dash.cloudflare.com/profile/api-tokens> → **Create Token** → **Create Custom Token**:
   - Token name `hyperweek-github-deploy`;
   - Permissions: **Account** → **Workers Scripts** → **Edit** (nothing else);
   - Account Resources: **Include** → your account;
   - **Continue to summary** → **Create Token**, copy the token.
2. In GitHub: <https://github.com/nikchester/hyperweek/settings/secrets/actions> → **New repository secret**, name `CLOUDFLARE_API_TOKEN`, paste the token. The team adds `CLOUDFLARE_ACCOUNT_ID` as a variable.

The deploy workflow is started manually (`workflow_dispatch`) after the Worker code is reviewed.

**Option B — deploy from the owner's laptop.** Claude Code on the laptop runs `npx wrangler login` and `npx wrangler deploy` in `worker/` from the reviewed commit. No token is stored in GitHub.

## Client secret (after the Worker is deployed)

5. Workers & Pages → `hyperweek-auth` → **Settings** → **Variables and Secrets** → **Add** → type **Secret**, name `GOOGLE_CLIENT_SECRET`, value — the Google client secret → **Deploy**.
   (Laptop alternative: `npx wrangler secret put GOOGLE_CLIENT_SECRET` in `worker/`.)

Only the owner handles the secret. It never goes into the repository, CI logs, Paperclip or chats.

## Notes

- Free plan limit: 100,000 Worker requests per day. Exceeding it makes sign-in fail until the next day; there are no charges on the Free plan.
- Workers Logs stay off; the Worker never logs request bodies or tokens.
