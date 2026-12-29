# Lighthouse Lit

**One Nation. Every Community. Every Opportunity.**

Lighthouse Lit is the resident-facing and agency-facing companion experience for i-CARE GODFirst USA. It connects community discovery, authoritative geographic context, funding discovery, provider leads, and private agency grant-development workflows.

**Project values:** God First · Love · Mercy · Amazing Grace.

## Canonical source

This repository, [ATphobia22/LighthouseLit](https://github.com/ATphobia22/LighthouseLit), is the canonical source of truth for application source, configuration, tests, data contracts, migrations, and documentation.

The legacy AppDeploy production deployment remains separate during this migration and is not the canonical source. The Cloudflare Pages application at [tri-state-grant-matrix.pages.dev](https://tri-state-grant-matrix.pages.dev/) is also separate and must remain untouched.

## Application capabilities

- Welcome experience and action-oriented navigation without public aggregate KPI tiles.
- Shared geographic query state persisted in the URL.
- Census TIGERweb county, county-subdivision, incorporated-place, and Census-designated-place discovery.
- Federal opportunity discovery through Grants.gov Search2 and the published national/state funding matrix.
- ZIP-based community-provider discovery with explicit verification and availability caveats.
- Supabase Auth passwordless email sign-in.
- Supabase PostgreSQL agency organizations, memberships, invitations, and grant-development pipeline records protected by RLS.
- Supabase Edge Function API for national-source proxying and privileged agency invitation/team operations.
- Responsive layouts and a five-scenario product acceptance suite.

## Runtime architecture

- **Frontend:** React 19, TypeScript, Vite 8.
- **Deployment target:** Vercel (project creation and Git linking are pending Vercel account permission).
- **Identity and data:** Supabase Auth and PostgreSQL.
- **Authorization:** Postgres Row Level Security; service-role operations remain inside the Edge Function.
- **API:** Supabase Edge Function `lighthouse-api`.
- **Authoritative sources:** U.S. Census Bureau TIGERweb, Grants.gov, and the national i-CARE data service.

The browser uses only the Supabase project URL and publishable key. The Supabase service-role key must never be added to Vercel client environment variables or committed to this repository.

## Development

Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key. Then run:

```sh
npm install
npm run typecheck
npm run build
```

GitHub Actions runs the source-integrity checks and the TypeScript/Vite production build on pull requests and pushes to the migration branch and main.

## Database and Edge Function

- Project ref: `akhndlqigaasrgnazfxu`.
- Migration: `supabase/migrations/20261229000100_initial_lighthouselit.sql`.
- Edge Function: `supabase/functions/lighthouse-api/index.ts`.
- Function JWT verification is disabled at the gateway because national discovery routes are public; every agency route independently validates the caller's Supabase access token and enforces user-scoped RLS or explicit organization-admin checks.
- Set the Edge Function secret `APP_URL` to the actual Vercel application origin before enabling invitation redirects.

The project already contained an unrelated, empty game schema and migration before Lighthouse Lit was added. Those tables and their migration were preserved. Do not drop them as part of this application rollout.

## Data integrity and trust

- TIGERweb county subdivisions are county-scoped; incorporated places and CDPs are returned statewide because some cross county boundaries.
- Census does not define neighborhood or community-service boundaries.
- Provider directory results are discovery leads, not confirmation of current availability, eligibility, or capacity.
- Funding search results do not establish applicant eligibility or geographic fit.
- Agency pipeline notes must not contain beneficiary personal, health, or identity information.

## Release safety

Do not mark the migration complete until the Vercel project is created and linked to this repository, its environment variables are configured, the production build succeeds, authentication redirects are tested, and public and private API paths pass browser acceptance tests.
