# Lighthouse Lit deployment and source-of-truth policy

## Canonical repository

https://github.com/ATphobia22/LighthouseLit is the canonical source for application code, schemas, migrations, data contracts, tests, and operational documentation.

## Deployment topology

- Frontend: Vercel, connected to this repository's main branch.
- Backend: Cloudflare Worker named lighthouse-lit-api.
- Persistence: Cloudflare D1 database named lighthouse-lit.
- Agency identity: Cloudflare Access protecting only the Worker's /api/agency/* path.
- Public APIs: Census geography, Grants.gov, national funding matrix, and community-provider discovery.

The old AppDeploy runtime remains online separately during migration. It is not the canonical runtime for new source changes.

## Cloudflare provisioning

Follow cloudflare/README.md. The GitHub Actions workflow creates or locates D1, applies migrations, installs Cloudflare Access validation secrets, and deploys the Worker. It requires repository secrets for the scoped Cloudflare API token, account ID, Access team domain, Access AUD, owner email, and exact Vercel origin.

## Vercel configuration

- Framework: Vite
- Root directory: repository root
- Install command: npm install
- Build command: npm run build
- Output directory: dist
- Environment: VITE_API_BASE_URL=https://lighthouse-lit-api.<account-subdomain>.workers.dev

Set VITE_API_BASE_URL in Production, Preview, and Development after the Worker has been deployed. The Vercel deployment must not be promoted to production until the API origin is reachable and the Access-protected agency login path has been tested.

## Security boundaries

- Cloudflare Access must protect /api/agency/*; public discovery routes remain public.
- The Worker validates the Access JWT signature, issuer, audience, and expiry.
- D1 membership checks scope every agency workspace query and mutation to the authenticated user.
- Invitations expire after seven days and are bound to the invited email.
- Email delivery is not configured in this first backend cut; the API returns a single-use invitation URL for an authorized administrator to share.
- Do not store beneficiary identity, health, or case-management information in the grant pipeline.
- Configure and test D1 backup/restore procedures before operational production use.

## Release gates

1. Frontend typecheck and Vite production build pass.
2. Worker typecheck and Wrangler bundle validation pass.
3. D1 migration applies successfully.
4. Cloudflare Access policy and JWT verification pass.
5. Public geography, funding, and provider endpoints return valid source-labelled responses.
6. Agency owner, staff invitation, membership isolation, pipeline create/read/update, and unauthorized access tests pass.
7. Vercel production deployment references the reviewed Git commit and configured Worker origin.
8. Existing Cloudflare Pages site remains untouched.

## Existing deployment

The former AppDeploy deployment is retained separately during transition. No deployment step in this repository targets or changes https://tri-state-grant-matrix.pages.dev/.
