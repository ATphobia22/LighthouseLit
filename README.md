# Lighthouse Lit

**One Nation. Every Community. Every Opportunity.**

Lighthouse Lit is the resident-facing and agency-facing companion experience for **i-CARE GODFirst USA**. It helps residents discover community support, explore authoritative geography, find funding opportunities, and take a clear next step. Authorized agency teams can coordinate grant-development work in a private workspace.

**God First · Love · Mercy · Amazing Grace.**

## Start here

- **Live application:** [https://lighthouselit.vercel.app](https://lighthouselit.vercel.app)
- **Canonical source repository:** [https://github.com/ATphobia22/LighthouseLit](https://github.com/ATphobia22/LighthouseLit)
- **Deployment:** Vercel
- **Backend:** Supabase project `LighthouseLit`

This repository is the canonical source of truth for application code, configuration, migrations, tests, data contracts, and documentation. Make changes here and deploy from this repository. Do not use a separate AppDeploy source snapshot as the canonical application.

## What you can do

### For residents and community members

The public experience is available without an account.

1. Open the application and choose a destination from the navigation.
2. Select **Find Help** to search community-provider directory leads by ZIP code and service.
3. Select **Find Funding** to explore federal grant opportunities and funding information.
4. Select **Explore Places** to choose a state, county, county subdivision, incorporated place, or Census-designated place. The geographic selection is reflected in the URL so a selected place can be shared.
5. Select **Community Beacons** to discover community organizations and service leads.
6. Select **Lighthouse Academy** to learn grant and geography terminology in plain language.

The application uses Census Bureau TIGERweb geography and federal funding search sources, including Grants.gov. A directory match is a lead—not confirmation that a provider is open, has capacity, or can serve a particular person. A funding search result is not a determination of eligibility or geographic fit. Confirm important details with the provider or funding agency.

### For agency staff

Agency Workspace is private and requires an authorized account.

1. Open **Agency Workspace** and choose **Sign in securely**.
2. Enter the email address associated with your agency account. The application sends a passwordless sign-in link.
3. Open the email and follow the secure link in the same browser where you want to use the workspace.
4. An agency owner or administrator must invite staff to the appropriate organization. Open the invitation using the invited email address and complete sign-in to accept it.
5. Choose an organization to view its private grant-development pipeline.
6. Add work items with a title, stage, optional deadline, and coordination note. Available stages are `watching`, `preparing`, `submitted`, and `closed`.
7. Administrators can invite colleagues and view the authorized team, subject to server-side role checks.

Organization creation is restricted to the provisioned platform owner. Staff membership is granted through an organization invitation; signing in alone does not grant access to an agency's records.

**Privacy rule:** Do not put beneficiary names, Social Security numbers, health information, case histories, immigration details, or private referral narratives in pipeline notes. This workspace is for grant-development coordination, not case management.

## Install for local development

### Requirements

- Git
- Node.js **20.19+** or **22.12+**
- npm (included with Node.js)
- Access to the Lighthouse Lit Supabase project, or a separately configured Supabase project

### 1. Clone the canonical repository

```bash
git clone https://github.com/ATphobia22/LighthouseLit.git
cd LighthouseLit
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure the frontend environment

Create your local environment file from the checked-in example:

```bash
cp .env.example .env.local
```

Set the following values in `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://akhndlqigaasrgnazfxu.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

Use the publishable key from the Supabase project's API settings. The URL shown above is the configured Lighthouse Lit project URL. If you are using a separate Supabase project, replace it with that project's URL and publishable key.

Only browser-safe values prefixed with `VITE_` belong in this file. **Never put a Supabase service-role key, database password, or other server secret in `.env.local`, a `VITE_` variable, source control, or the browser bundle.** The local environment file is ignored by Git.

### 4. Start the development server

```bash
npm run dev
```

Vite prints the local address (normally [http://localhost:5173](http://localhost:5173)). Open that address in a browser. The frontend uses the configured Supabase backend for authentication and API requests.

### 5. Check the production build

```bash
npm run typecheck
npm run build
npm run preview
```

The `build` script runs the TypeScript check before creating the Vite production bundle in `dist/`. The `preview` script serves that built bundle locally.

## Available npm commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run typecheck` | Run TypeScript without emitting files. |
| `npm run build` | Type-check and create the production bundle in `dist/`. |
| `npm run preview` | Preview the production bundle locally. |

## Backend and Supabase setup

The hosted Lighthouse Lit Supabase project is already provisioned for the deployed application:

- **Project name:** `LighthouseLit`
- **Project ref:** `akhndlqigaasrgnazfxu`
- **Region:** `us-east-1`
- **Edge Function:** `lighthouse-api`
- **Supabase configuration:** `supabase/config.toml`

The schema and hardening migrations are in `supabase/migrations/`. Apply them in filename order when provisioning a new Supabase project; do not re-run them manually against the already-migrated production database. The Lighthouse Lit schema migration is `20261229184020_initial_lighthouselit.sql`, followed by the subsequent cleanup and function-search-path hardening migrations.

For a new Supabase environment:

1. Create a Supabase project and update the frontend URL and publishable key in its deployment environment.
2. Install and authenticate the Supabase CLI using the [official CLI instructions](https://supabase.com/docs/guides/cli).
3. From the repository root, link the project and apply the checked-in migrations:

   ```bash
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

4. Deploy the API function:

   ```bash
   supabase functions deploy lighthouse-api --no-verify-jwt
   ```

5. Configure the function's `APP_URL` secret to the exact public application origin:

   ```bash
   supabase secrets set APP_URL=https://your-application.example
   ```

6. In Supabase Authentication URL Configuration, set the Site URL to the application origin and allow the production, preview, and local callback URLs that you actually use.
7. Provision the initial platform administrator's `app_metadata.platform_role` through a trusted administrative operation. Do not use user-editable `user_metadata` for authorization.

The API gateway's JWT verification is disabled because the function serves both public discovery and private agency routes. The function itself validates bearer tokens for private agency operations and enforces organization authorization. Keep the service-role credential exclusively in the Supabase Edge Function's managed secrets. Do not expose it to Vercel or client code.

## Deployments

The canonical GitHub repository is connected to the Vercel project **`lighthouselit`**. The production application is served at [https://lighthouselit.vercel.app](https://lighthouselit.vercel.app).

The Vercel project should use these settings:

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Root directory | Repository root |
| Install command | `npm install` |
| Build command | `npm run build` |
| Output directory | `dist` |

Configure these environment variables for Development, Preview, and Production:

- `VITE_SUPABASE_URL` — Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key.

After changing environment variables, trigger a new deployment so the build receives the updated values. Never add the service-role key to Vercel frontend environment variables.

## Project structure

```text
.
├── .github/                     # CI workflows
├── src/                         # React application and client libraries
├── supabase/
│   ├── functions/
│   │   └── lighthouse-api/      # Edge Function API
│   ├── migrations/              # Ordered database migrations
│   └── config.toml              # Supabase project/function configuration
├── tests/                       # Product acceptance scenarios
├── .env.example                 # Browser environment template
├── package.json                # Dependencies and npm scripts
├── vercel.json                 # Vercel routing/build configuration
└── vite.config.ts              # Vite configuration
```

## Data interpretation and trust

- Census TIGERweb county subdivisions are county-scoped. Incorporated places and Census-designated places may cross county boundaries.
- Census geography does not define neighborhood boundaries or community-service coverage.
- Provider directory results are discovery leads, not proof of current operations, eligibility, capacity, or availability.
- Funding listings do not establish applicant eligibility, award likelihood, or geographic fit.
- Use source links and direct agency/provider confirmation before making decisions.

The public experience intentionally avoids aggregate KPI dashboards. It prioritizes useful paths, understandable information, and practical next steps for residents and agencies.

## Contributing and source-of-truth policy

1. Branch from `main` for each focused change.
2. Keep changes scoped and preserve existing application data, migrations, and unrelated systems.
3. Run `npm run typecheck` and `npm run build` before opening a pull request.
4. Open a pull request against `main` and review the resulting diff.
5. Deploy from the canonical GitHub repository after the change is approved.

The separate legacy AppDeploy deployment and [tri-state-grant-matrix.pages.dev](https://tri-state-grant-matrix.pages.dev/) application are not alternate sources of truth for this repository. Do not modify or remove them as part of ordinary Lighthouse Lit development.

---

**The Lighthouse is lit.** Find help, find hope, find your next step.

**God First. Love · Mercy · Amazing Grace.**
