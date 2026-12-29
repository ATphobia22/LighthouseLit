import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2.89.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const APP_URL = (Deno.env.get("APP_URL") ?? "https://lighthouselit.vercel.app").replace(/\/+$/, "");
const NATIONAL_BASE = "https://tri-state-grants-api.atphobia22.workers.dev";
const TIGER_BASE = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb";
const TIMEOUT_MS = 10000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 10;

const STATE_FIPS: Record<string, string> = {
  AL:"01",AK:"02",AZ:"04",AR:"05",CA:"06",CO:"08",CT:"09",DE:"10",DC:"11",FL:"12",GA:"13",HI:"15",ID:"16",IL:"17",IN:"18",IA:"19",KS:"20",KY:"21",LA:"22",ME:"23",MD:"24",MA:"25",MI:"26",MN:"27",MS:"28",MO:"29",MT:"30",NE:"31",NV:"32",NH:"33",NJ:"34",NM:"35",NY:"36",NC:"37",ND:"38",OH:"39",OK:"40",OR:"41",PA:"42",RI:"44",SC:"45",SD:"46",TN:"47",TX:"48",UT:"49",VT:"50",VA:"51",WA:"53",WV:"54",WI:"55",WY:"56",PR:"72"
};

type JsonRecord = Record<string, unknown>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  "access-control-max-age": "86400"
};
function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}
function routePath(url: URL): string { return url.pathname.replace(/^\/functions\/v1\/lighthouse-api/, "").replace(/^\/lighthouse-api/, ""); }
function asObject(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}
async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { accept: "application/json", ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const record = asObject(payload);
    throw new Error(String(record?.detail ?? record?.message ?? "Upstream source unavailable") + " (HTTP " + response.status + ")");
  }
  return payload as T;
}
function queryUrl(path: string, params: Record<string, string | undefined>): string {
  const url = new URL(NATIONAL_BASE + path);
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  return url.toString();
}
function sourceError(error: unknown, source: string): Response {
  const message = error instanceof Error ? error.message : "The source did not return a usable response.";
  console.error(source + ": " + message);
  return json({ status: "UNAVAILABLE", source, detail: message }, 502);
}
async function tigerLayer(service: string, layer: number, where: string, fields: string[]) {
  const attributes: JsonRecord[] = [];
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(TIGER_BASE + "/" + service + "/MapServer/" + layer + "/query");
    url.searchParams.set("where", where);
    url.searchParams.set("outFields", fields.join(","));
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("orderByFields", "NAME ASC");
    url.searchParams.set("resultOffset", String(page * PAGE_SIZE));
    url.searchParams.set("resultRecordCount", String(PAGE_SIZE));
    url.searchParams.set("f", "json");
    const payload = await fetchJson<{features?: Array<{attributes?: JsonRecord}>, exceededTransferLimit?: boolean, error?: {message?: string}}>(url.toString());
    if (payload.error) throw new Error(payload.error.message || "TIGERweb query failed");
    const current = (payload.features || []).map(feature => feature.attributes).filter((item): item is JsonRecord => Boolean(item));
    attributes.push(...current);
    if (!payload.exceededTransferLimit && current.length < PAGE_SIZE) return { attributes, truncated: false };
    if (page === MAX_PAGES - 1) truncated = true;
  }
  return { attributes, truncated };
}
function mapTigerPlace(row: JsonRecord, type: string) {
  return { geoid: String(row.GEOID || ""), name: String(row.NAME || row.BASENAME || "Unnamed geography"), type, stateFips: String(row.STATE || ""), countyFips: row.COUNTY ? String(row.COUNTY) : null, latitude: row.INTPTLAT ? String(row.INTPTLAT) : null, longitude: row.INTPTLON ? String(row.INTPTLON) : null };
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function validStatus(value: unknown): value is "watching" | "preparing" | "submitted" | "closed" {
  return value === "watching" || value === "preparing" || value === "submitted" || value === "closed";
}
function validPipeline(body: JsonRecord) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  const deadline = body.deadline === "" || body.deadline === null || body.deadline === undefined ? null : body.deadline;
  if (!isUuid(body.orgId)) return "Choose a valid agency workspace.";
  if (title.length < 3 || title.length > 120) return "Title must be between 3 and 120 characters.";
  if (notes.length > 1600 || /\b\d{3}-\d{2}-\d{4}\b/.test(title + " " + notes)) return "Notes are too long or contain prohibited beneficiary identifiers.";
  if (!validStatus(body.status)) return "Choose a valid pipeline stage.";
  if (deadline !== null && (typeof deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(deadline))) return "Deadline must use YYYY-MM-DD.";
  return null;
}
function userClient(token: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } });
}
function serviceClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function requireUser(request: Request): Promise<{ client: SupabaseClient; service: SupabaseClient; user: User } | Response> {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json({ error: "Authentication is required." }, 401);
  const client = userClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return json({ error: "Your sign-in session is invalid or expired." }, 401);
  return { client, service: serviceClient(), user: data.user };
}
async function requireOrgRole(service: SupabaseClient, userId: string, orgId: string, adminOnly = false): Promise<string | null> {
  const { data, error } = await service.from("memberships").select("role").eq("organization_id", orgId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (adminOnly && data.role !== "owner" && data.role !== "admin") return null;
  return String(data.role);
}
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}
async function handleNational(request: Request, url: URL): Promise<Response | null> {
  const path = routePath(url);
  if (request.method !== "GET") return null;
  if (path === "/national/states") {
    try { return json(await fetchJson(queryUrl("/api/usa/states", { limit: "100" }))); }
    catch (error) { return sourceError(error, "National state index"); }
  }
  if (path === "/national/counties") {
    const state = (url.searchParams.get("state") || "").toUpperCase();
    const stateFips = STATE_FIPS[state];
    if (!stateFips) return json({ error: "Use a two-letter state or jurisdiction code." }, 400);
    try {
      const result = await tigerLayer("State_County", 1, "STATE='" + stateFips + "'", ["GEOID","NAME","BASENAME","STATE","COUNTY","LSADC","MTFCC","INTPTLAT","INTPTLON"]);
      return json({ source: "U.S. Census Bureau TIGERweb State_County layer 1", sourceUrl: TIGER_BASE + "/State_County/MapServer/1", vintage: "January 1, 2026", items: result.attributes.map(row => ({ geoid: String(row.GEOID || ""), name: String(row.NAME || row.BASENAME || "Unnamed county equivalent"), stateFips: String(row.STATE || stateFips), countyFips: String(row.COUNTY || "") })).filter(item => /^\d{5}$/.test(item.geoid)), truncated: result.truncated });
    } catch (tigerError) {
      try {
        const fallback = await fetchJson<JsonRecord>(queryUrl("/api/usa/counties", { state_fips: stateFips, limit: "1000" }));
        const items = Array.isArray(fallback.items) ? fallback.items : Array.isArray(fallback.counties) ? fallback.counties : [];
        return json({ source: "U.S. Census Bureau 2024 Gazetteer package (fallback)", vintage: 2024, fallback: true, warning: "Current TIGERweb could not be reached. County attributes are from the 2024 Gazetteer and must not be described as 2026 TIGERweb boundaries.", items });
      } catch { return sourceError(tigerError, "TIGERweb county geography"); }
    }
  }
  if (path === "/national/places") {
    const stateFips = url.searchParams.get("state_fips") || "";
    const countyGeoid = url.searchParams.get("county_geoid") || "";
    if (!/^\d{2}$/.test(stateFips) || !/^\d{5}$/.test(countyGeoid) || countyGeoid.slice(0,2) !== stateFips) return json({ error: "Select a county within the selected state." }, 400);
    const countyFips = countyGeoid.slice(2,5);
    const stateWhere = "STATE='" + stateFips + "'";
    const countyWhere = stateWhere + " AND COUNTY='" + countyFips + "'";
    try {
      const [subdivisions, places, designated] = await Promise.all([
        tigerLayer("Places_CouSub_ConCity_SubMCD",1,countyWhere,["GEOID","NAME","BASENAME","STATE","COUNTY","COUSUB","LSADC","MTFCC","INTPTLAT","INTPTLON"]),
        tigerLayer("Places_CouSub_ConCity_SubMCD",4,stateWhere,["GEOID","NAME","BASENAME","STATE","PLACE","LSADC","MTFCC","INTPTLAT","INTPTLON"]),
        tigerLayer("Places_CouSub_ConCity_SubMCD",5,stateWhere,["GEOID","NAME","BASENAME","STATE","PLACE","LSADC","MTFCC","INTPTLAT","INTPTLON"])
      ]);
      return json({ source: "U.S. Census Bureau TIGERweb", sourceUrl: TIGER_BASE + "/Places_CouSub_ConCity_SubMCD/MapServer", vintage: "January 1, 2026", countySubdivisions: subdivisions.attributes.map(row => mapTigerPlace(row,"county_subdivision")).filter(item => item.geoid), incorporatedPlaces: places.attributes.map(row => mapTigerPlace(row,"incorporated_place")).filter(item => item.geoid), censusDesignatedPlaces: designated.attributes.map(row => mapTigerPlace(row,"census_designated_place")).filter(item => item.geoid), statewidePlaceScope: true, note: "County subdivisions are county-scoped. Incorporated places and Census-designated places are returned statewide because some cross county boundaries; they are not falsely assigned to one county. Census does not define neighborhood or community-service boundaries.", truncated: subdivisions.truncated || places.truncated || designated.truncated });
    } catch (error) { return sourceError(error,"TIGERweb county subdivisions and places"); }
  }
  if (path === "/national/funding") {
    const state = (url.searchParams.get("state") || "US").toUpperCase();
    const keyword = (url.searchParams.get("q") || "community development").trim().slice(0,100);
    if (state !== "US" && !/^[A-Z]{2}$/.test(state)) return json({ error: "State must be a two-letter code or US." },400);
    if (!keyword) return json({ error: "Enter a funding search phrase." },400);
    const [matrix, grants] = await Promise.allSettled([
      fetchJson<JsonRecord>(queryUrl("/api/usa/funding/search",{state,q:keyword,limit:"100"})),
      fetchJson<JsonRecord>("https://api.grants.gov/v1/api/search2",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({rows:25,keyword,oppStatuses:"forecasted|posted",startRecordNum:0})})
    ]);
    const matrixData = matrix.status === "fulfilled" ? matrix.value : null;
    const grantsData = grants.status === "fulfilled" ? grants.value : null;
    const grantsRoot = asObject(grantsData?.data);
    const items = Array.isArray(grantsRoot?.oppHits) ? grantsRoot.oppHits : [];
    if (!matrixData && !grantsData) return sourceError(matrix.status === "rejected" ? matrix.reason : grants.status === "rejected" ? grants.reason : "No response","Federal and state funding sources");
    return json({ query:keyword,state,matrix:matrixData?{status:"AVAILABLE",data:matrixData}:{status:"UNAVAILABLE",detail:"Published national/state matrix could not be reached."},grantsGov:grantsData?{status:"AVAILABLE",source:"Grants.gov Search2 API",sourceUrl:"https://www.grants.gov/search-grants",retrievedAt:new Date().toISOString(),total:grantsRoot?.hitCount??null,items,eligibilityVerified:false}:{status:"UNAVAILABLE",detail:"Live Grants.gov search could not be reached."},caution:"Discovery only. Applicant eligibility, current funding, match requirements, and geographic fit must be verified in the current official notice."});
  }
  if (path === "/national/providers") {
    const zip = url.searchParams.get("zip") || "";
    const state = (url.searchParams.get("state") || "").toUpperCase();
    const keyword = (url.searchParams.get("q") || "").trim().slice(0,120);
    if (!/^\d{5}$/.test(zip)) return json({error:"Enter a five-digit ZIP code."},400);
    if (state && !/^[A-Z]{2}$/.test(state)) return json({error:"State must be a two-letter code."},400);
    try {
      const payload = await fetchJson<JsonRecord>(queryUrl("/api/community/providers",{zip,radius:"25",state,q:keyword,limit:"100"}));
      return json({...payload,source:"National i-CARE community-provider registry",discoveryOnly:true,availabilityVerified:false,eligibilityVerified:false,note:"Listings are discovery leads. Contact details, service availability, eligibility, hours, and current capacity must be confirmed directly with the provider."});
    } catch (error) { return sourceError(error,"National community-provider registry"); }
  }
  return null;
}
async function handleAgency(request: Request, url: URL): Promise<Response> {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { client, service, user } = auth;
  const path = routePath(url);
  const method = request.method;
  const body = method === "GET" ? {} : asObject(await request.json().catch(() => ({}))) || {};
  if (path === "/agency/organizations" && method === "GET") {
    const { data: memberships, error } = await client.from("memberships").select("organization_id,role");
    if (error) return json({error:error.message},500);
    const ids = (memberships || []).map(row => row.organization_id);
    if (!ids.length) return json({items:[]});
    const { data, error: orgError } = await client.from("organizations").select("id,name,created_at").in("id",ids).order("name");
    if (orgError) return json({error:orgError.message},500);
    return json({items:(data||[]).map(row=>({orgId:row.id,name:row.name,createdAt:row.created_at}))});
  }
  if (path === "/agency/organizations" && method === "POST") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 3 || name.length > 120) return json({error:"Agency name must be 3-120 characters."},400);
    const {data,error} = await client.from("organizations").insert({name,created_by:user.id}).select("id,name,created_at").single();
    if (error) return json({error:error.message}, error.code === "42501" ? 403 : 400);
    return json({orgId:data.id,name:data.name,createdAt:data.created_at},201);
  }
  if (path === "/agency/workspace" && method === "GET") {
    const orgId = url.searchParams.get("orgId") || "";
    if (!isUuid(orgId)) return json({error:"Choose a valid agency workspace."},400);
    const {data,error} = await client.from("pipeline_items").select("id,organization_id,title,status,deadline,notes,created_at,updated_at").eq("organization_id",orgId).order("updated_at",{ascending:false}).limit(100);
    if (error) return json({error:error.message},error.code === "42501" ? 403 : 400);
    return json({items:(data||[]).map(row=>({id:row.id,orgId:row.organization_id,title:row.title,status:row.status,deadline:row.deadline,notes:row.notes,createdAt:row.created_at,updatedAt:row.updated_at}))});
  }
  if (path === "/agency/workspace" && method === "POST") {
    const invalid = validPipeline(body);
    if (invalid) return json({error:invalid},400);
    const {data,error} = await client.from("pipeline_items").insert({organization_id:body.orgId,created_by:user.id,title:(body.title as string).trim(),status:body.status,deadline:body.deadline||null,notes:typeof body.notes==="string"?body.notes.trim():""}).select("id,organization_id,title,status,deadline,notes,created_at,updated_at").single();
    if (error) return json({error:error.message},error.code === "42501" ? 403 : 400);
    return json({id:data.id,orgId:data.organization_id,title:data.title,status:data.status,deadline:data.deadline,notes:data.notes,createdAt:data.created_at,updatedAt:data.updated_at},201);
  }
  const updateMatch = path.match(/^\/agency\/workspace\/([0-9a-f-]+)$/i);
  if (updateMatch && method === "PUT") {
    const orgId = body.orgId;
    if (!isUuid(orgId)) return json({error:"Choose a valid agency workspace."},400);
    const patch: JsonRecord = {};
    if (body.title !== undefined) {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (title.length < 3 || title.length > 120) return json({error:"Title must be 3-120 characters."},400);
      patch.title = title;
    }
    if (body.notes !== undefined) {
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      if (notes.length > 1600 || /\b\d{3}-\d{2}-\d{4}\b/.test(notes)) return json({error:"Notes are too long or contain prohibited beneficiary identifiers."},400);
      patch.notes = notes;
    }
    if (body.status !== undefined) {
      if (!validStatus(body.status)) return json({error:"Choose a valid pipeline stage."},400);
      patch.status = body.status;
    }
    if (body.deadline !== undefined) {
      if (body.deadline !== null && body.deadline !== "" && (typeof body.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.deadline))) return json({error:"Deadline must use YYYY-MM-DD."},400);
      patch.deadline = body.deadline || null;
    }
    if (!Object.keys(patch).length) return json({error:"No supported fields were supplied."},400);
    const {data,error} = await client.from("pipeline_items").update(patch).eq("id",updateMatch[1]).eq("organization_id",orgId).select("id").maybeSingle();
    if (error) return json({error:error.message},error.code === "42501" ? 403 : 400);
    if (!data) return json({error:"The item was not found in this organization or is not accessible."},404);
    return json({updated:true});
  }
  if (path === "/agency/team" && method === "GET") {
    const orgId = url.searchParams.get("orgId") || "";
    if (!isUuid(orgId)) return json({error:"Choose a valid agency workspace."},400);
    const role = await requireOrgRole(service,user.id,orgId,true);
    if (!role) return json({error:"Team access is restricted to organization administrators."},403);
    const {data: memberships,error} = await service.from("memberships").select("role,user_id,created_at").eq("organization_id",orgId).order("created_at");
    if (error) return json({error:error.message},500);
    const userIds = (memberships || []).map(row => row.user_id);
    const {data: profiles,error: profileError} = userIds.length ? await service.from("profiles").select("id,email,display_name").in("id",userIds) : {data:[],error:null};
    if (profileError) return json({error:profileError.message},500);
    const profileById = new Map((profiles || []).map(profile => [profile.id,profile]));
    return json({members:(memberships || []).map(row=>({name:profileById.get(row.user_id)?.display_name || null,email:profileById.get(row.user_id)?.email || null,role:row.role}))});
  }
  if (path === "/agency/invite" && method === "POST") {
    const orgId = body.orgId;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!isUuid(orgId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:"A valid organization and staff email are required."},400);
    const role = await requireOrgRole(service,user.id,orgId,true);
    if (!role) return json({error:"Only organization owners and administrators may invite staff."},403);
    if (!APP_URL) return json({error:"The application URL is not configured for secure invitation redirects."},503);
    const token = randomToken();
    const tokenHash = await sha256(token);
    const expiresAt = new Date(Date.now()+7*24*60*60*1000).toISOString();
    const {error:insertError} = await service.from("invitations").insert({organization_id:orgId,email,token_hash:tokenHash,invited_by:user.id,expires_at:expiresAt});
    if (insertError) return json({error:"The invitation could not be created."},500);
    const redirectTo = APP_URL + "/?invite=" + encodeURIComponent(token) + "#/join";
    const {error:inviteError} = await service.auth.admin.inviteUserByEmail(email,{redirectTo,data:{invitation_org_id:orgId}});
    if (inviteError) {
      return json({emailed:false,expiresAt,joinUrl:redirectTo,message:"A secure invitation link was created, but Supabase Auth could not email it. Share this link only with the invited address."},201);
    }
    return json({emailed:true,expiresAt,joinUrl:null,message:"Supabase Auth sent the staff invitation email."},201);
  }
  if (path === "/agency/join" && method === "POST") {
    const token = typeof body.code === "string" ? body.code.trim() : "";
    if (!token || token.length !== 64) return json({error:"A valid invitation code is required."},400);
    if (!user.email) return json({error:"A verified email address is required to accept this invitation."},403);
    const tokenHash = await sha256(token);
    const {data:invitation,error:lookupError} = await service.from("invitations").select("id,organization_id,email,expires_at,accepted_at").eq("token_hash",tokenHash).maybeSingle();
    if (lookupError || !invitation) return json({error:"This invitation is invalid or has expired."},400);
    if (invitation.accepted_at || new Date(invitation.expires_at).getTime() <= Date.now()) return json({error:"This invitation has already been used or has expired."},400);
    if (String(invitation.email).toLowerCase() !== user.email.toLowerCase()) return json({error:"Sign in with the email address that received this invitation."},403);
    const {error:memberError} = await service.from("memberships").upsert({organization_id:invitation.organization_id,user_id:user.id,role:"staff"},{onConflict:"organization_id,user_id",ignoreDuplicates:true});
    if (memberError) return json({error:"The organization membership could not be activated."},500);
    const {error:acceptError} = await service.from("invitations").update({accepted_at:new Date().toISOString()}).eq("id",invitation.id).is("accepted_at",null);
    if (acceptError) return json({error:"Membership was added, but invitation confirmation needs administrator review."},500);
    return json({accepted:true,membership:{orgId:invitation.organization_id,role:"staff"}});
  }
  return json({error:"Agency route not found."},404);
}
Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return withCors(new Response(null,{status:204}));
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) return withCors(json({error:"The backend is not configured."},500));
  try {
    const url = new URL(request.url);
    const national = await handleNational(request,url);
    if (national) return withCors(national);
    if (routePath(url).startsWith("/agency/")) return withCors(await handleAgency(request,url));
    return withCors(json({error:"Route not found."},404));
  } catch (error) {
    console.error("lighthouse-api unhandled error",error);
    return withCors(json({error:"The request could not be completed."},500));
  }
});
