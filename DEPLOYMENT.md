# Deployment and source-of-truth policy

## Canonical repository

All application source, folders, configuration, data contracts, tests, and documentation are maintained in this repository. AppDeploy's remote source snapshot is a production runtime snapshot, not an independent canonical source.

## Current production runtime

- App: Lighthouse Lit
- AppDeploy ID: `lighthouse-lit-fiq70z`
- Production URL: https://lighthouse-lit-fiq70z.v2.appdeploy.ai/
- Imported source snapshot: AppDeploy production version `1798566375711`

## Runtime compatibility

The current application uses AppDeploy-injected modules:

- Frontend: `@appdeploy/client`
- Backend: `@appdeploy/sdk`

The backend also relies on AppDeploy authentication, roles, invitation lifecycle, database, and realtime APIs. These are material runtime contracts. A generic Vercel deployment cannot preserve these capabilities merely by changing the build command.

Before enabling a different deployment target, implement and test a compatible backend/auth/database adapter or retain AppDeploy as the execution runtime. Never replace protected organization-scoped persistence with localStorage, mocks, or an unauthenticated endpoint.

## Release procedure

1. Review the GitHub diff and acceptance scenarios.
2. Run the production-compatible typecheck and build in the target runtime.
3. Execute the user-visible geography, funding, provider, agency authorization, invitation, and persistence acceptance tests.
4. Inspect frontend, network, and backend errors.
5. Confirm the deployed version corresponds to the reviewed Git commit.
6. Keep the separate Cloudflare Pages site untouched.

## Protected deployment

The existing site https://tri-state-grant-matrix.pages.dev/ must not be modified by Lighthouse Lit repository or deployment work. Use a separate application and deployment target.
