# Lighthouse Lit

**One Nation. Every Community. Every Opportunity.**

Lighthouse Lit is the resident-facing and agency-facing companion experience for i-CARE GODFirst USA. It connects community discovery, authoritative geographic context, funding discovery, provider leads, and private agency grant-development workflows.

**Project values:** God First · Love · Mercy · Amazing Grace.

## Canonical source

This repository, [ATphobia22/LighthouseLit](https://github.com/ATphobia22/LighthouseLit), is the canonical source of truth for application source, configuration, tests, data contracts, and documentation. Production currently runs at [Lighthouse Lit](https://lighthouse-lit-fiq70z.v2.appdeploy.ai/).

The deployed AppDeploy production source snapshot was imported into this repository. The deployed runtime remains online and was not overwritten by this import.

## Application capabilities

- Welcome experience and action-oriented navigation without public aggregate KPI tiles.
- Shared geographic query state persisted in the URL.
- Census TIGERweb county, county-subdivision, incorporated-place, and Census-designated-place discovery.
- Federal opportunity discovery through Grants.gov Search2 and the published national/state funding matrix.
- ZIP-based community-provider discovery with explicit verification and availability caveats.
- Authenticated agency workspaces, organization-scoped staff roles, invitations, and persistent grant-development pipeline records.
- Responsive layouts and a five-scenario product acceptance suite.

## Stack

- React 19, TypeScript, Vite 8, Tailwind CSS 3.
- AppDeploy-hosted frontend client and backend SDK.
- AppDeploy authentication, role/invitation services, database, and realtime runtime.
- U.S. Census Bureau TIGERweb and Grants.gov public search APIs.

## Important runtime boundary

The current source imports `@appdeploy/client` in the browser and `@appdeploy/sdk` in the backend. These are platform-provided runtime modules, not dependencies published in this repository's package manifest. The application therefore requires the AppDeploy runtime as currently implemented. A generic Vercel/static deployment is **not** a drop-in replacement: authentication, scoped authorization, persistence, invitation, realtime, and backend routes must first be ported to an explicitly selected runtime and verified. Do not remove or emulate these platform services with local-only mocks.

## Development and verification

```sh
npm install
npm run typecheck
npm run build
```

The commands above require the AppDeploy-provided SDK type/runtime integration for a complete build. The production AppDeploy deployment has previously reported a successful TypeScript check and Vite production build. Repository CI validates source integrity and the acceptance-test contract; it does not claim that a portable Vercel deployment has been verified.

Product acceptance scenarios are in [tests/tests.json](tests/tests.json). These scenarios describe user-visible acceptance behavior; they are not a substitute for an executed browser E2E report.

## Data integrity and trust

- TIGERweb county subdivisions are county-scoped; incorporated places and CDPs are returned statewide because some cross county boundaries.
- Census does not define neighborhood or community-service boundaries.
- Provider directory results are discovery leads, not confirmation of current availability, eligibility, or capacity.
- Funding search results do not establish applicant eligibility or geographic fit.
- Agency pipeline notes must not contain beneficiary personal, health, or identity information.

## Production safety

The existing Cloudflare Pages site [tri-state-grant-matrix.pages.dev](https://tri-state-grant-matrix.pages.dev/) is a separate application and is intentionally outside this repository import and deployment scope. Do not repoint, overwrite, or delete it.
