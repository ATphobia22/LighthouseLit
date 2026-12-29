# Deployment and source-of-truth policy

## Canonical repository

All application source, folders, configuration, data contracts, tests, migrations, and documentation are maintained in [ATphobia22/LighthouseLit](https://github.com/ATphobia22/LighthouseLit). AppDeploy's remote source snapshot is not an independent source of truth.

## Target architecture

- **GitHub:** `ATphobia22/LighthouseLit` — canonical application source and migrations.
- **Vercel:** separate `lighthouselit` project — React/Vite frontend deployment.
- **Supabase:** project `LighthouseLit`, ref `akhndlqigaasrgnazfxu` — PostgreSQL, Auth, RLS, and Edge Functions.

The Supabase project is active. The Lighthouse Lit schema migration is applied and verified. The `lighthouse-api` Edge Function is deployed. The frontend has been migrated in the GitHub branch `feature/supabase-backend-vercel`.

## Required Vercel configuration

- Framework preset: Vite.
- Root directory: repository root.
- Build command: `npm run build`.
- Output directory: `dist`.
- Install command: `npm install`.
- Required browser environment variables in Development, Preview, and Production:
  - `VITE_SUPABASE_URL=https://akhndlqigaasrgnazfxu.supabase.co`
  - `VITE_SUPABASE_PUBLISHABLE_KEY=<Supabase publishable key>`

Never expose a Supabase service-role or secret key in Vercel frontend environment variables.

## Required Supabase configuration

- Confirm Auth email delivery and allowed redirect URLs for the final Vercel origin.
- Set Edge Function secret `APP_URL` to the final Vercel origin before issuing organization invitations.
- Set the first platform administrator's `app_metadata.platform_role` to `platform_admin` through a trusted administrative operation. Do not use user-editable `user_metadata` for authorization.
- Keep `lighthouse-api` gateway JWT verification disabled only because it includes public discovery routes; private agency endpoints verify the bearer token inside the function.
- Preserve the RLS policies and keep invitations service-role-only.

## Release gates

1. Review the feature branch and migration diff.
2. Run GitHub Actions typecheck and production build.
3. Create/link the separate Vercel project to this repository.
4. Configure Vercel environment variables and the Supabase Auth redirect allowlist.
5. Run public geography, funding, and provider endpoint tests.
6. Test passwordless sign-in, invitation acceptance, organization isolation, team visibility, and pipeline CRUD with separate user accounts.
7. Inspect function logs and Supabase security/performance/health advisors.
8. Promote only the reviewed, tested commit to production.
9. Keep the legacy AppDeploy deployment and [tri-state-grant-matrix.pages.dev](https://tri-state-grant-matrix.pages.dev/) separate until the cutover is explicitly approved.

## Current limitation

Vercel project creation was rejected by the connected Vercel account with HTTP 403 `forbidden` (project creation permission denied). No Vercel project or deployment was created. The existing Cloudflare Pages application remains untouched.
