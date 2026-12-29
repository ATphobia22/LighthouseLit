# Lighthouse Lit Cloudflare backend

Separate Cloudflare Workers + D1 backend for the Vercel frontend. The existing Cloudflare Pages site is not referenced or modified.

## Architecture
- Workers serves the API; D1 stores users, organizations, memberships, invitations, and private grant pipeline records.
- Public geographic, funding, and provider endpoints proxy national/public data services.
- Cloudflare Access protects only `/api/agency/*`; the Worker validates the Access JWT before reading or changing private records.
- Every workspace query is scoped to the authenticated user's D1 membership.

## Required one-time Cloudflare configuration
1. Create a Cloudflare Access self-hosted application for the Worker hostname. Protect path `/api/agency/*`; configure an email identity provider and allow only approved agency identities.
2. Create a scoped Cloudflare API token with Workers Scripts:Edit, D1:Edit, and Account Settings:Read.
3. Add GitHub Actions repository secrets:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_ACCESS_TEAM_DOMAIN`
   - `CLOUDFLARE_ACCESS_AUD`
   - `LIGHTHOUSE_OWNER_EMAIL`
   - `LIGHTHOUSE_VERCEL_ORIGIN` (exact Vercel origin)
4. Add repository variable `CLOUDFLARE_DEPLOY_ENABLED=true` only after all secrets are present. The GitHub workflow is gated and will skip deployment until this variable is true. Merge the backend branch into `main`; the workflow provisions D1 if absent, applies migrations, installs Worker secrets, and deploys the API.
5. Set Vercel `VITE_API_BASE_URL` to the deployed `workers.dev` origin in Production, Preview, and Development, then redeploy.

## Local
```sh
cd cloudflare
npm install
npx wrangler d1 create lighthouse-lit
```
Set the generated database UUID in `wrangler.jsonc`, then run `npm run db:migrate:remote` and `npm run dev`.

## Security
- Never commit Cloudflare credentials, Access audience, or owner identity.
- Do not disable Access on `/api/agency/*`.
- The configured owner email receives platform-owner rights on first authenticated session; all other identities receive no organization membership until invited.
- Invitations are single-use, expire after seven days, and are bound to the invited email. Email delivery is not configured; share the generated invitation link through an approved channel.
- This is a grant-coordination workspace, not beneficiary case management. Do not store personal, health, or identity information.
- Verify D1 backup/restore procedures before production use. Cloudflare free-tier quotas and limits apply.
