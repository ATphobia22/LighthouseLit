# Lighthouse Lit

**One Nation. Every Community. Every Opportunity.**

Lighthouse Lit is the resident-facing and agency-facing companion experience for i-CARE GODFirst USA. It connects community discovery, authoritative geographic context, funding discovery, provider leads, and private agency grant-development workflows.

**Project values:** God First · Love · Mercy · Amazing Grace.

## Canonical source

This repository, https://github.com/ATphobia22/LighthouseLit, is the canonical source of truth for application source, configuration, tests, data contracts, and documentation.

The Vercel frontend and Cloudflare backend are separate deployments sourced from this repository. The earlier AppDeploy deployment remains separate and is not overwritten by this migration.

## Product capabilities

- Resident-first welcome experience and compassionate navigation without public aggregate KPI tiles.
- Shared geographic query state persisted in the URL.
- U.S. Census Bureau TIGERweb county, county-subdivision, incorporated-place, and Census-designated-place discovery.
- Federal funding discovery through Grants.gov Search2 and the published national/state matrix.
- ZIP-based community-provider discovery with explicit verification and availability caveats.
- Private agency workspaces, organization-scoped staff membership, invitations, and persistent grant-development pipeline records.
- Responsive React experience with a Vite production build.

## Runtime architecture

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS | Public experience and agency UI |
| Hosting | Vercel | Git-connected frontend build and deployment |
| API | Cloudflare Workers | Public data proxy and authenticated agency API |
| Database | Cloudflare D1 | Users, organizations, memberships, invitations, pipeline |
| Identity | Cloudflare Access | Email identity, login, signed JWT assertion |
| Geography | U.S. Census TIGERweb | National county and place hierarchy |
| Funding | Grants.gov + national/state matrix | Opportunity discovery |

## Build and test

Run npm install, npm run typecheck, and npm run build from the repository root.

For the Worker, run npm install, npm run typecheck, and npx wrangler deploy --dry-run from cloudflare/.

GitHub Actions runs the frontend typecheck/build, acceptance-scenario contract validation, source integrity, and Worker typecheck/bundle validation.

## Deployment

- Cloudflare backend setup: cloudflare/README.md
- Deployment and release policy: DEPLOYMENT.md
- Vercel project: connect this GitHub repository, use the repository root, npm install, npm run build, output directory dist.
- Set Vercel environment variable VITE_API_BASE_URL to the deployed Worker origin.

## Data integrity and safety

- TIGERweb county subdivisions are county-scoped; incorporated places and CDPs are returned statewide because some cross county boundaries.
- Census does not define neighborhood or community-service boundaries.
- Provider directory results are discovery leads, not confirmation of current availability, eligibility, or capacity.
- Funding search results do not establish applicant eligibility or geographic fit.
- Agency pipeline notes must not contain beneficiary personal, health, or identity information.

## Protected production boundary

The existing Cloudflare Pages site https://tri-state-grant-matrix.pages.dev/ is a separate application and is intentionally outside this repository's deployment scope. Do not repoint, overwrite, or delete it.
