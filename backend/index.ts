import {
  db,
  isRoleError,
  json,
  requireAuth,
  requireRole,
  roles,
  router,
} from '@appdeploy/sdk';

const NATIONAL_BASE = 'https://tri-state-grants-api.atphobia22.workers.dev';
const TIGER_BASE =
  'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const TIMEOUT_MS = 10000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;

const STATE_FIPS: Record<string, string> = {
  AL: '01',
  AK: '02',
  AZ: '04',
  AR: '05',
  CA: '06',
  CO: '08',
  CT: '09',
  DE: '10',
  DC: '11',
  FL: '12',
  GA: '13',
  HI: '15',
  ID: '16',
  IL: '17',
  IN: '18',
  IA: '19',
  KS: '20',
  KY: '21',
  LA: '22',
  ME: '23',
  MD: '24',
  MA: '25',
  MI: '26',
  MN: '27',
  MS: '28',
  MO: '29',
  MT: '30',
  NE: '31',
  NV: '32',
  NH: '33',
  NJ: '34',
  NM: '35',
  NY: '36',
  NC: '37',
  ND: '38',
  OH: '39',
  OK: '40',
  OR: '41',
  PA: '42',
  RI: '44',
  SC: '45',
  SD: '46',
  TN: '47',
  TX: '48',
  UT: '49',
  VT: '50',
  VA: '51',
  WA: '53',
  WV: '54',
  WI: '55',
  WY: '56',
  PR: '72',
};

type JsonRecord = Record<string, unknown>;
type OrgRecord = {
  orgId: string;
  name: string;
  createdBy: string;
  createdAt: string;
} & Record<string, unknown>;
type PipelineRecord = {
  orgId: string;
  createdBy: string;
  title: string;
  status: 'watching' | 'preparing' | 'submitted' | 'closed';
  deadline: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
} & Record<string, unknown>;

function asObject(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { accept: 'application/json', ...(init?.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      asObject(payload)?.detail ||
      asObject(payload)?.message ||
      'Upstream source unavailable';
    throw new Error(String(message) + ' (HTTP ' + response.status + ')');
  }
  return payload as T;
}

function sourceError(errorValue: unknown, source: string) {
  const message =
    errorValue instanceof Error
      ? errorValue.message
      : 'The source did not return a usable response.';
  console.error(source + ': ' + message);
  return json({ status: 'UNAVAILABLE', source, detail: message }, 502);
}

function queryUrl(path: string, params: Record<string, string | undefined>) {
  const url = new URL(NATIONAL_BASE + path);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

async function tigerLayer(
  service: string,
  layer: number,
  where: string,
  fields: string[]
) {
  const attributes: JsonRecord[] = [];
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(
      TIGER_BASE + '/' + service + '/MapServer/' + layer + '/query'
    );
    url.searchParams.set('where', where);
    url.searchParams.set('outFields', fields.join(','));
    url.searchParams.set('returnGeometry', 'false');
    url.searchParams.set('orderByFields', 'NAME ASC');
    url.searchParams.set('resultOffset', String(page * PAGE_SIZE));
    url.searchParams.set('resultRecordCount', String(PAGE_SIZE));
    url.searchParams.set('f', 'json');
    const payload = await fetchJson<{
      features?: Array<{ attributes?: JsonRecord }>;
      exceededTransferLimit?: boolean;
      error?: { message?: string };
    }>(url.toString());
    if (payload.error)
      throw new Error(payload.error.message || 'TIGERweb query failed');
    const current = (payload.features || [])
      .map(feature => feature.attributes)
      .filter((item): item is JsonRecord => Boolean(item));
    attributes.push(...current);
    if (!payload.exceededTransferLimit && current.length < PAGE_SIZE)
      return { attributes, truncated: false };
    if (page === MAX_PAGES - 1) truncated = true;
  }
  return { attributes, truncated };
}

function mapTigerPlace(row: JsonRecord, type: string) {
  return {
    geoid: String(row.GEOID || ''),
    name: String(row.NAME || row.BASENAME || 'Unnamed geography'),
    type,
    stateFips: String(row.STATE || ''),
    countyFips: row.COUNTY ? String(row.COUNTY) : null,
    latitude: row.INTPTLAT ? String(row.INTPTLAT) : null,
    longitude: row.INTPTLON ? String(row.INTPTLON) : null,
  };
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function validPipelineStatus(
  value: unknown
): value is PipelineRecord['status'] {
  return (
    value === 'watching' ||
    value === 'preparing' ||
    value === 'submitted' ||
    value === 'closed'
  );
}

function validatePipelineInput(value: unknown) {
  const body = asObject(value);
  if (!body || !isUuid(body.orgId))
    return { error: 'Choose a valid agency workspace.' } as const;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  const status = body.status;
  const deadline =
    body.deadline === '' ||
    body.deadline === null ||
    body.deadline === undefined
      ? null
      : typeof body.deadline === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.deadline)
        ? body.deadline
        : 'invalid';
  if (title.length < 3 || title.length > 120)
    return { error: 'Title must be between 3 and 120 characters.' } as const;
  if (notes.length > 1600)
    return {
      error: 'Coordination notes must be 1,600 characters or fewer.',
    } as const;
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(title + ' ' + notes)) {
    return {
      error:
        'Do not enter Social Security numbers or beneficiary identity details.',
    } as const;
  }
  if (!validPipelineStatus(status))
    return { error: 'Choose a valid pipeline stage.' } as const;
  if (deadline === 'invalid')
    return { error: 'Deadline must use YYYY-MM-DD.' } as const;
  return {
    value: { orgId: body.orgId, title, notes, status, deadline },
  } as const;
}

export const handler = router({
  'GET /api/national/states': [
    async () => {
      try {
        return json(
          await fetchJson(queryUrl('/api/usa/states', { limit: '100' }))
        );
      } catch (err) {
        return sourceError(err, 'National state index');
      }
    },
  ],

  'GET /api/national/counties': [
    async ({ query }) => {
      const state = String(query.state || '').toUpperCase();
      const stateFips = STATE_FIPS[state];
      if (!stateFips)
        return json(
          { error: 'Use a two-letter state or jurisdiction code.' },
          400
        );
      try {
        const result = await tigerLayer(
          'State_County',
          1,
          "STATE='" + stateFips + "'",
          [
            'GEOID',
            'NAME',
            'BASENAME',
            'STATE',
            'COUNTY',
            'LSADC',
            'MTFCC',
            'INTPTLAT',
            'INTPTLON',
          ]
        );
        return json({
          source: 'U.S. Census Bureau TIGERweb State_County layer 1',
          sourceUrl: TIGER_BASE + '/State_County/MapServer/1',
          vintage: 'January 1, 2026',
          items: result.attributes
            .map(row => ({
              geoid: String(row.GEOID || ''),
              name: String(
                row.NAME || row.BASENAME || 'Unnamed county equivalent'
              ),
              stateFips: String(row.STATE || stateFips),
              countyFips: String(row.COUNTY || ''),
            }))
            .filter(item => /^\d{5}$/.test(item.geoid)),
          truncated: result.truncated,
        });
      } catch (tigerError) {
        try {
          const fallback = await fetchJson<JsonRecord>(
            queryUrl('/api/usa/counties', {
              state_fips: stateFips,
              limit: '1000',
            })
          );
          const rawItems = Array.isArray(fallback.items)
            ? fallback.items
            : Array.isArray(fallback.counties)
              ? fallback.counties
              : [];
          return json({
            source: 'U.S. Census Bureau 2024 Gazetteer package (fallback)',
            vintage: 2024,
            fallback: true,
            warning:
              'Current TIGERweb could not be reached. County attributes are from the 2024 Gazetteer and must not be described as 2026 TIGERweb boundaries.',
            items: rawItems,
          });
        } catch {
          return sourceError(tigerError, 'TIGERweb county geography');
        }
      }
    },
  ],

  'GET /api/national/places': [
    async ({ query }) => {
      const stateFips = String(query.state_fips || '');
      const countyGeoid = String(query.county_geoid || '');
      if (
        !/^\d{2}$/.test(stateFips) ||
        !/^\d{5}$/.test(countyGeoid) ||
        countyGeoid.slice(0, 2) !== stateFips
      ) {
        return json(
          { error: 'Select a county within the selected state.' },
          400
        );
      }
      const countyFips = countyGeoid.slice(2, 5);
      const stateWhere = "STATE='" + stateFips + "'";
      const countyWhere = stateWhere + " AND COUNTY='" + countyFips + "'";
      try {
        const [subdivisions, places, designatedPlaces] = await Promise.all([
          tigerLayer('Places_CouSub_ConCity_SubMCD', 1, countyWhere, [
            'GEOID',
            'NAME',
            'BASENAME',
            'STATE',
            'COUNTY',
            'COUSUB',
            'LSADC',
            'MTFCC',
            'INTPTLAT',
            'INTPTLON',
          ]),
          tigerLayer('Places_CouSub_ConCity_SubMCD', 4, stateWhere, [
            'GEOID',
            'NAME',
            'BASENAME',
            'STATE',
            'PLACE',
            'LSADC',
            'MTFCC',
            'INTPTLAT',
            'INTPTLON',
          ]),
          tigerLayer('Places_CouSub_ConCity_SubMCD', 5, stateWhere, [
            'GEOID',
            'NAME',
            'BASENAME',
            'STATE',
            'PLACE',
            'LSADC',
            'MTFCC',
            'INTPTLAT',
            'INTPTLON',
          ]),
        ]);
        return json({
          source: 'U.S. Census Bureau TIGERweb',
          sourceUrl: TIGER_BASE + '/Places_CouSub_ConCity_SubMCD/MapServer',
          vintage: 'January 1, 2026',
          countySubdivisions: subdivisions.attributes
            .map(row => mapTigerPlace(row, 'county_subdivision'))
            .filter(item => item.geoid),
          incorporatedPlaces: places.attributes
            .map(row => mapTigerPlace(row, 'incorporated_place'))
            .filter(item => item.geoid),
          censusDesignatedPlaces: designatedPlaces.attributes
            .map(row => mapTigerPlace(row, 'census_designated_place'))
            .filter(item => item.geoid),
          statewidePlaceScope: true,
          note: 'County subdivisions are county-scoped. Incorporated places and Census-designated places are returned statewide because some cross county boundaries; they are not falsely assigned to one county. Census does not define neighborhood or community-service boundaries.',
          truncated:
            subdivisions.truncated ||
            places.truncated ||
            designatedPlaces.truncated,
        });
      } catch (err) {
        return sourceError(err, 'TIGERweb county subdivisions and places');
      }
    },
  ],

  'GET /api/national/funding': [
    async ({ query }) => {
      const state = String(query.state || 'US').toUpperCase();
      const keyword = String(query.q || 'community development')
        .trim()
        .slice(0, 100);
      if (state !== 'US' && !/^[A-Z]{2}$/.test(state))
        return json({ error: 'State must be a two-letter code or US.' }, 400);
      if (!keyword)
        return json({ error: 'Enter a funding search phrase.' }, 400);
      const matrixUrl = queryUrl('/api/usa/funding/search', {
        state,
        q: keyword,
        limit: '100',
      });
      const grantsUrl = 'https://api.grants.gov/v1/api/search2';
      const [matrix, grants] = await Promise.allSettled([
        fetchJson<JsonRecord>(matrixUrl),
        fetchJson<JsonRecord>(grantsUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            rows: 25,
            keyword,
            oppStatuses: 'forecasted|posted',
            startRecordNum: 0,
          }),
        }),
      ]);
      const matrixData = matrix.status === 'fulfilled' ? matrix.value : null;
      const grantsData = grants.status === 'fulfilled' ? grants.value : null;
      const grantsRoot = asObject(grantsData?.data);
      const liveItems = Array.isArray(grantsRoot?.oppHits)
        ? grantsRoot.oppHits
        : [];
      if (!matrixData && !grantsData)
        return sourceError(
          matrix.status === 'rejected'
            ? matrix.reason
            : grants.status === 'rejected'
              ? grants.reason
              : 'No response',
          'Federal and state funding sources'
        );
      return json({
        query: keyword,
        state,
        matrix: matrixData
          ? { status: 'AVAILABLE', data: matrixData }
          : {
              status: 'UNAVAILABLE',
              detail: 'Published national/state matrix could not be reached.',
            },
        grantsGov: grantsData
          ? {
              status: 'AVAILABLE',
              source: 'Grants.gov Search2 API',
              sourceUrl: 'https://www.grants.gov/search-grants',
              retrievedAt: new Date().toISOString(),
              total: grantsRoot?.hitCount ?? null,
              items: liveItems,
              eligibilityVerified: false,
            }
          : {
              status: 'UNAVAILABLE',
              detail: 'Live Grants.gov search could not be reached.',
            },
        caution:
          'Discovery only. Applicant eligibility, current funding, match requirements, and geographic fit must be verified in the current official notice.',
      });
    },
  ],

  'GET /api/national/providers': [
    async ({ query }) => {
      const zip = String(query.zip || '');
      const state = String(query.state || '').toUpperCase();
      const keyword = String(query.q || '')
        .trim()
        .slice(0, 120);
      if (!/^\d{5}$/.test(zip))
        return json({ error: 'Enter a five-digit ZIP code.' }, 400);
      if (state && !/^[A-Z]{2}$/.test(state))
        return json({ error: 'State must be a two-letter code.' }, 400);
      try {
        const payload = await fetchJson<JsonRecord>(
          queryUrl('/api/community/providers', {
            zip,
            radius: '25',
            state,
            q: keyword,
            limit: '100',
          })
        );
        return json({
          ...payload,
          source: 'National i-CARE community-provider registry',
          discoveryOnly: true,
          availabilityVerified: false,
          eligibilityVerified: false,
          note: 'Listings are discovery leads. Contact details, service availability, eligibility, hours, and current capacity must be confirmed directly with the provider.',
        });
      } catch (err) {
        return sourceError(err, 'National community-provider registry');
      }
    },
  ],

  'GET /api/agency/organizations': [
    requireAuth(),
    requireRole('staff'),
    async ctx => {
      const page = await db.list<OrgRecord>('agency_organizations', {
        limit: 100,
        appdeploy_system_id: true,
      });
      const inScope = roles.scopeFilter(ctx.role, 'orgId');
      return json({
        items: page.items
          .filter(item => inScope(item))
          .map(item => ({
            orgId: item.orgId,
            name: item.name,
            createdAt: item.createdAt,
          })),
      });
    },
  ],

  'POST /api/agency/organizations': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const body = asObject(ctx.body);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (name.length < 3 || name.length > 120)
        return json({ error: 'Agency name must be 3-120 characters.' }, 400);
      const orgId = crypto.randomUUID();
      const [recordId] = await db.add('agency_organizations', [
        {
          orgId,
          name,
          createdBy: ctx.user!.userId,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (!recordId)
        return json({ error: 'The organization could not be created.' }, 409);
      return json({ orgId, name }, 201);
    },
  ],

  'GET /api/agency/team': [
    requireAuth(),
    requireRole('admin'),
    async () => json(await roles.list()),
  ],

  'POST /api/agency/invite': [
    requireAuth(),
    requireRole('admin', {
      scope: ctx => {
        const body = asObject(ctx.body);
        return typeof body?.orgId === 'string' ? body.orgId : undefined;
      },
    }),
    async ctx => {
      const body = asObject(ctx.body);
      const orgId = body?.orgId;
      const email =
        typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!isUuid(orgId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json(
          { error: 'A valid organization and staff email are required.' },
          400
        );
      }
      try {
        const invite = await roles.invite({
          email,
          role: 'staff',
          scopes: [orgId],
          joinPath: '#/join',
        });
        return json(
          {
            emailed: invite.emailed,
            expiresAt: invite.expiresAt,
            joinUrl: invite.emailed ? null : invite.joinUrl,
            message: invite.emailed
              ? 'The platform sent the staff invitation.'
              : 'Copy the invitation link and share it with the intended staff member.',
          },
          201
        );
      } catch (err) {
        if (isRoleError(err)) return json({ error: err.code }, 403);
        throw err;
      }
    },
  ],

  'POST /api/agency/join': [
    requireAuth(),
    async ctx => {
      const body = asObject(ctx.body);
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!code || code.length > 200)
        return json({ error: 'A valid invitation code is required.' }, 400);
      try {
        const membership = await roles.acceptInvite({ code });
        return json({ accepted: true, membership });
      } catch (err) {
        if (isRoleError(err)) return json({ error: err.code }, 400);
        throw err;
      }
    },
  ],

  'GET /api/agency/workspace': [
    requireAuth(),
    requireRole('staff', { scope: ctx => ctx.query.orgId }),
    async ctx => {
      const orgId = String(ctx.query.orgId || '');
      if (!isUuid(orgId))
        return json({ error: 'Choose an agency workspace.' }, 400);
      const page = await db.list<PipelineRecord>('agency_pipeline', {
        limit: 100,
        appdeploy_system_id: true,
      });
      const inScope = roles.scopeFilter(ctx.role, 'orgId');
      return json({
        items: page.items
          .filter(item => item.orgId === orgId && inScope(item))
          .map(item => ({
            id: item.__appdeploy_ddb_id,
            orgId: item.orgId,
            title: item.title,
            status: item.status,
            deadline: item.deadline,
            notes: item.notes,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          })),
      });
    },
  ],

  'POST /api/agency/workspace': [
    requireAuth(),
    requireRole('staff', {
      scope: ctx => {
        const body = asObject(ctx.body);
        return typeof body?.orgId === 'string' ? body.orgId : undefined;
      },
    }),
    async ctx => {
      const validation = validatePipelineInput(ctx.body);
      if ('error' in validation) return json({ error: validation.error }, 400);
      const now = new Date().toISOString();
      const [recordId] = await db.add('agency_pipeline', [
        {
          ...validation.value,
          createdBy: ctx.user!.userId,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      if (!recordId)
        return json({ error: 'The pipeline item could not be saved.' }, 409);
      return json(
        { id: recordId, ...validation.value, createdAt: now, updatedAt: now },
        201
      );
    },
  ],

  'PUT /api/agency/workspace/:id': [
    requireAuth(),
    requireRole('staff', {
      scope: ctx => {
        const body = asObject(ctx.body);
        return typeof body?.orgId === 'string' ? body.orgId : undefined;
      },
    }),
    async ctx => {
      const body = asObject(ctx.body);
      const orgId = body?.orgId;
      if (!isUuid(orgId))
        return json({ error: 'Choose a valid agency workspace.' }, 400);
      const patch: JsonRecord = { updatedAt: new Date().toISOString() };
      if (typeof body?.title === 'string') {
        const title = body.title.trim();
        if (title.length < 3 || title.length > 120)
          return json({ error: 'Title must be 3-120 characters.' }, 400);
        patch.title = title;
      }
      if (typeof body?.notes === 'string') {
        const notes = body.notes.trim();
        if (notes.length > 1600 || /\b\d{3}-\d{2}-\d{4}\b/.test(notes))
          return json(
            {
              error:
                'Notes are too long or contain prohibited beneficiary identifiers.',
            },
            400
          );
        patch.notes = notes;
      }
      if (body?.status !== undefined) {
        if (!validPipelineStatus(body.status))
          return json({ error: 'Choose a valid pipeline stage.' }, 400);
        patch.status = body.status;
      }
      if (body?.deadline !== undefined) {
        if (
          body.deadline !== null &&
          body.deadline !== '' &&
          (typeof body.deadline !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(body.deadline))
        ) {
          return json({ error: 'Deadline must use YYYY-MM-DD.' }, 400);
        }
        patch.deadline = body.deadline || null;
      }
      const [updated] = await db.tx.update(
        'agency_pipeline',
        [
          {
            id: ctx.params.id,
            record: patch,
            if: { orgId },
          },
        ],
        { patch: true }
      );
      if (!updated)
        return json(
          {
            error:
              'The item was not found in this organization or has changed.',
          },
          404
        );
      return json({ updated: true });
    },
  ],

  'DELETE /api/agency/workspace/:id': [
    requireAuth(),
    requireRole('admin', { scope: ctx => ctx.query.orgId }),
    async ctx => {
      const orgId = String(ctx.query.orgId || '');
      if (!isUuid(orgId))
        return json({ error: 'Choose a valid agency workspace.' }, 400);
      const [record] = await db.get<PipelineRecord>(
        'agency_pipeline',
        [ctx.params.id],
        { consistent: true }
      );
      if (!record || record.orgId !== orgId)
        return json(
          { error: 'The item was not found in this organization.' },
          404
        );
      const [deleted] = await db.delete('agency_pipeline', [ctx.params.id]);
      if (!deleted)
        return json({ error: 'The item could not be deleted.' }, 409);
      return json({ deleted: true });
    },
  ],
});
