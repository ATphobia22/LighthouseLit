export interface Env {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  OWNER_EMAIL: string;
  ALLOWED_ORIGINS: string;
}
interface D1Result<T=Record<string,unknown>> { results?: T[]; }
interface D1BoundStatement { first<T>():Promise<T|null>; all<T>():Promise<D1Result<T>>; run():Promise<unknown>; }
interface D1Statement { bind(...values:unknown[]):D1BoundStatement; }
interface D1Database { prepare(sql:string):D1Statement; batch(statements:D1BoundStatement[]):Promise<unknown[]>; }
type User={id:string;email:string;name:string;role:string};
type Claims={sub:string;email:string;name?:string;aud:string|string[];exp:number;iss:string;nbf?:number};
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const stages=["watching","preparing","submitted","closed"];
const STATE_FIPS:Record<string,string>={AL:"01",AK:"02",AZ:"04",AR:"05",CA:"06",CO:"08",CT:"09",DE:"10",DC:"11",FL:"12",GA:"13",HI:"15",ID:"16",IL:"17",IN:"18",IA:"19",KS:"20",KY:"21",LA:"22",ME:"23",MD:"24",MA:"25",MI:"26",MN:"27",MS:"28",MO:"29",MT:"30",NE:"31",NV:"32",NH:"33",NJ:"34",NM:"35",NY:"36",NC:"37",ND:"38",OH:"39",OK:"40",OR:"41",PA:"42",RI:"44",SC:"45",SD:"46",TN:"47",TX:"48",UT:"49",VT:"50",VA:"51",WA:"53",WV:"54",WI:"55",WY:"56",PR:"72"};
async function tiger(service:string,layer:number,where:string,fields:string[]){
 const items:Record<string,unknown>[]=[];
 for(let page=0;page<8;page++){
  const q=new URLSearchParams({where,outFields:fields.join(","),returnGeometry:"false",orderByFields:"NAME ASC",resultOffset:String(page*1000),resultRecordCount:"1000",f:"json"});
  const response=await fetch("https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/"+service+"/MapServer/"+layer+"/query?"+q.toString());
  if(!response.ok)throw new Error("Census TIGERweb returned HTTP "+response.status);
  const data=await response.json() as {features?:Array<{attributes?:Record<string,unknown>}>;exceededTransferLimit?:boolean;error?:{message?:string}};
  if(data.error)throw new Error(data.error.message||"Census TIGERweb query failed");
  const rows=(data.features||[]).map(x=>x.attributes||{});items.push(...rows);
  if(!data.exceededTransferLimit&&rows.length<1000)break;
 }
 return items;
}

type AccessJwk = JsonWebKey & { kid?: string };
let keys:{expires:number;items:AccessJwk[]}|null=null;
const enc=new TextEncoder();
function out(data:unknown,status=200,extra:Record<string,string>={}){return new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});}
function error(message:string,status=400){return out({error:message},status);}
function decode(v:string){const s=v.replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(s.padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));}
async function claims(request:Request,env:Env):Promise<Claims|null>{
 const cookie=request.headers.get("Cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith("CF_Authorization="))?.slice("CF_Authorization=".length);
 const token=request.headers.get("Cf-Access-Jwt-Assertion")||cookie;if(!token)return null;
 const p=token.split(".");if(p.length!==3)return null;
 try{
  const h=JSON.parse(new TextDecoder().decode(decode(p[0]))) as {kid:string;alg:string};
  const c=JSON.parse(new TextDecoder().decode(decode(p[1]))) as Claims;
  const issuer="https://"+env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//,"").replace(/\/$/,"");
  if(h.alg!=="RS256"||c.iss!==issuer||c.exp<=Date.now()/1000||(c.nbf&&c.nbf>Date.now()/1000)||!(Array.isArray(c.aud)?c.aud:[c.aud]).includes(env.ACCESS_AUD))return null;
  if(!keys||keys.expires<Date.now()){
   const r=await fetch(issuer+"/cdn-cgi/access/certs");if(!r.ok)return null;
   const j=await r.json() as {keys?:AccessJwk[]};keys={items:j.keys||[],expires:Date.now()+300000};
  }
  const jwk=keys.items.find(k=>k.kid===h.kid);if(!jwk)return null;
  const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(p[2]),enc.encode(p[0]+"."+p[1]))?c:null;
 }catch{return null;}
}
function origin(request:Request,env:Env){const o=request.headers.get("Origin")||"";return env.ALLOWED_ORIGINS.split(",").map(x=>x.trim()).includes(o)?o:"";}
async function userFor(request:Request,env:Env):Promise<User|null>{
 const c=await claims(request,env);if(!c?.sub||!c.email)return null;
 const email=c.email.toLowerCase();const found=await env.DB.prepare("SELECT id,email,name,role FROM users WHERE id=?").bind(c.sub).first<User>();
 if(found)return found;
 const role=email===env.OWNER_EMAIL.toLowerCase()?"owner":"user";
 await env.DB.prepare("INSERT OR IGNORE INTO users(id,email,name,role,created_at) VALUES(?,?,?,?,?)").bind(c.sub,email,(c.name||email).slice(0,160),role,new Date().toISOString()).run();
 return env.DB.prepare("SELECT id,email,name,role FROM users WHERE id=?").bind(c.sub).first<User>();
}
async function member(env:Env,u:User,org:string){return env.DB.prepare("SELECT role FROM memberships WHERE user_id=? AND org_id=?").bind(u.id,org).first<{role:string}>();}
async function agency(request:Request,env:Env,url:URL){
 const u=await userFor(request,env);if(!u)return error("Sign in through the protected Cloudflare Access application.",401);
 const path=url.pathname,m=request.method;
 if(path==="/api/agency/session"&&m==="GET"){
  const returnTo=url.searchParams.get("returnTo");
  if(returnTo){try{const destination=new URL(returnTo);const allowed=env.ALLOWED_ORIGINS.split(",").map(v=>v.trim());if(allowed.includes(destination.origin))return Response.redirect(destination.toString(),302);}catch{return error("Invalid sign-in return URL.");}}
  return out({user:{userId:u.id,email:u.email,name:u.name,role:u.role}});
 }
 if(path==="/api/agency/organizations"&&m==="GET"){
  const r=await env.DB.prepare("SELECT o.id AS orgId,o.name,o.created_at AS createdAt,m.role FROM organizations o JOIN memberships m ON m.org_id=o.id WHERE m.user_id=? ORDER BY o.name").bind(u.id).all();return out({items:r.results||[]});
 }
 if(path==="/api/agency/organizations"&&m==="POST"){
  if(u.role!=="owner")return error("Only the platform owner can create an organization.",403);
  const b=await request.json() as Record<string,unknown>;const name=String(b.name||"").trim();if(name.length<3||name.length>120)return error("Agency name must be 3-120 characters.");
  const id=crypto.randomUUID(),now=new Date().toISOString();
  await env.DB.batch([env.DB.prepare("INSERT INTO organizations(id,name,created_by,created_at) VALUES(?,?,?,?)").bind(id,name,u.id,now),env.DB.prepare("INSERT INTO memberships(org_id,user_id,role,created_at) VALUES(?,?,?,?)").bind(id,u.id,"owner",now)]);
  return out({orgId:id,name},201);
 }
 if(path==="/api/agency/team"&&m==="GET"){
  const org=url.searchParams.get("orgId")||"";const role=await member(env,u,org);if(!uuid.test(org)||!role||!["owner","admin"].includes(role.role))return error("Organization administrator access required.",403);
  const r=await env.DB.prepare("SELECT u.name,u.email,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.org_id=? ORDER BY u.name").bind(org).all();return out({members:r.results||[]});
 }
 if(path==="/api/agency/invite"&&m==="POST"){
  const b=await request.json() as Record<string,unknown>;const org=String(b.orgId||""),email=String(b.email||"").trim().toLowerCase();const role=await member(env,u,org);
  if(!uuid.test(org)||!role||!["owner","admin"].includes(role.role)||!/^\S+@\S+\.\S+$/.test(email))return error("Valid organization, administrator access, and staff email are required.",403);
  const code=crypto.randomUUID()+crypto.randomUUID(),now=Date.now();await env.DB.prepare("INSERT INTO invitations(code,org_id,email,invited_by,expires_at,created_at) VALUES(?,?,?,?,?,?)").bind(code,org,email,u.id,now+604800000,now).run();
  return out({emailed:false,joinUrl:(request.headers.get("Origin")||"")+"/#/join?code="+code,message:"Single-use invitation created. Email delivery is not configured."},201);
 }
 if(path==="/api/agency/join"&&m==="POST"){
  const b=await request.json() as Record<string,unknown>;const code=String(b.code||"");const i=await env.DB.prepare("SELECT org_id,email,expires_at FROM invitations WHERE code=? AND accepted_at IS NULL").bind(code).first<{org_id:string;email:string;expires_at:number}>();
  if(!i||i.expires_at<Date.now()||i.email.toLowerCase()!==u.email.toLowerCase())return error("Invitation is invalid, expired, or belongs to another sign-in address.",403);
  await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO memberships(org_id,user_id,role,created_at) VALUES(?,?,?,?)").bind(i.org_id,u.id,"staff",new Date().toISOString()),env.DB.prepare("UPDATE invitations SET accepted_at=? WHERE code=?").bind(Date.now(),code)]);return out({accepted:true});
 }
 if(path==="/api/agency/workspace"&&m==="GET"){
  const org=url.searchParams.get("orgId")||"";if(!uuid.test(org)||!(await member(env,u,org)))return error("Workspace access is not authorized.",403);
  const r=await env.DB.prepare("SELECT id,org_id AS orgId,title,status,deadline,notes,created_at AS createdAt,updated_at AS updatedAt FROM pipeline WHERE org_id=? ORDER BY updated_at DESC LIMIT 100").bind(org).all();return out({items:r.results||[]});
 }
 if(path==="/api/agency/workspace"&&m==="POST"){
  const b=await request.json() as Record<string,unknown>;const org=String(b.orgId||""),title=String(b.title||"").trim(),notes=String(b.notes||"").trim(),status=String(b.status||"watching"),deadline=b.deadline?String(b.deadline):null;
  if(!uuid.test(org)||!(await member(env,u,org)))return error("Workspace access is not authorized.",403);
  if(title.length<3||title.length>120||notes.length>1600||!stages.includes(status)||(deadline&&!/^\d{4}-\d{2}-\d{2}$/.test(deadline))||/\b\d{3}-\d{2}-\d{4}\b/.test(title+" "+notes))return error("Invalid pipeline fields or prohibited identity information.");
  const id=crypto.randomUUID(),now=new Date().toISOString();await env.DB.prepare("INSERT INTO pipeline(id,org_id,created_by,title,status,deadline,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,org,u.id,title,status,deadline,notes,now,now).run();return out({id,orgId:org,title,status,deadline,notes,createdAt:now,updatedAt:now},201);
 }
 const match=path.match(/^\/api\/agency\/workspace\/([0-9a-f-]+)$/i);
 if(match&&m==="PUT"){
  const b=await request.json() as Record<string,unknown>;const org=String(b.orgId||"");if(!uuid.test(org)||!(await member(env,u,org)))return error("Workspace access is not authorized.",403);
  const set:string[]=[],values:unknown[]=[];if(b.status!==undefined){if(!stages.includes(String(b.status)))return error("Invalid pipeline stage.");set.push("status=?");values.push(b.status);}
  if(b.title!==undefined){const v=String(b.title).trim();if(v.length<3||v.length>120)return error("Invalid title.");set.push("title=?");values.push(v);}
  if(b.notes!==undefined){const v=String(b.notes).trim();if(v.length>1600||/\b\d{3}-\d{2}-\d{4}\b/.test(v))return error("Invalid or prohibited notes.");set.push("notes=?");values.push(v);}
  if(b.deadline!==undefined){const v=b.deadline?String(b.deadline):null;if(v&&!/^\d{4}-\d{2}-\d{2}$/.test(v))return error("Invalid deadline.");set.push("deadline=?");values.push(v);}
  if(!set.length)return error("No update fields supplied.");set.push("updated_at=?");values.push(new Date().toISOString(),match[1],org);
  await env.DB.prepare("UPDATE pipeline SET "+set.join(",")+" WHERE id=? AND org_id=?").bind(...values).run();return out({updated:true});
 }
 if(match&&m==="DELETE"){
  const org=url.searchParams.get("orgId")||"",role=await member(env,u,org);if(!uuid.test(org)||!role||!["owner","admin"].includes(role.role))return error("Organization administrator access required.",403);
  await env.DB.prepare("DELETE FROM pipeline WHERE id=? AND org_id=?").bind(match[1],org).run();return out({deleted:true});
 }
 return error("Agency endpoint not found.",404);
}
async function proxy(path:string,request:Request){const target=new URL("https://tri-state-grants-api.atphobia22.workers.dev"+path),incoming=new URL(request.url);incoming.searchParams.forEach((v,k)=>target.searchParams.set(k,v));const r=await fetch(target,{headers:{accept:"application/json"}});return new Response(await r.text(),{status:r.status,headers:{"content-type":"application/json","cache-control":"public, max-age=60"}});}
export default {async fetch(request:Request,env:Env):Promise<Response>{
 const url=new URL(request.url),o=origin(request,env),cors:Record<string,string>={"vary":"Origin","access-control-allow-methods":"GET,POST,PUT,DELETE,OPTIONS","access-control-allow-headers":"content-type","access-control-allow-credentials":"true"};
 if(o)cors["access-control-allow-origin"]=o;if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 try{
  let r:Response;
  if(url.pathname==="/health")r=out({ok:true,service:"lighthouse-lit-api",runtime:"cloudflare-workers",timestamp:new Date().toISOString()});
  else if(url.pathname==="/api/national/states"&&request.method==="GET")r=await proxy("/api/usa/states",request);
  else if(url.pathname==="/api/national/counties"&&request.method==="GET"){
   const code=(url.searchParams.get("state")||"").toUpperCase(),fips=STATE_FIPS[code];
   if(!fips)r=error("Select a valid state or jurisdiction.");
   else {const rows=await tiger("State_County",1,"STATE='"+fips+"'",["GEOID","NAME","STATE","COUNTY"]);r=out({source:"U.S. Census Bureau TIGERweb State_County layer 1",vintage:"January 1, 2026",items:rows.map(x=>({geoid:String(x.GEOID||""),name:String(x.NAME||"Unnamed county equivalent"),stateFips:String(x.STATE||fips),countyFips:String(x.COUNTY||"")})).filter(x=>/^\d{5}$/.test(x.geoid))});}
  }
  else if(url.pathname==="/api/national/places"&&request.method==="GET"){
   const state=url.searchParams.get("state_fips")||"",county=url.searchParams.get("county_geoid")||"";
   if(!/^\d{2}$/.test(state)||!/^\d{5}$/.test(county)||county.slice(0,2)!==state)r=error("Select a county within the selected state.");
   else {
    const countyWhere="STATE='"+state+"' AND COUNTY='"+county.slice(2)+"'",stateWhere="STATE='"+state+"'";
    const [subs,places,cdps]=await Promise.all([tiger("Places_CouSub_ConCity_SubMCD",1,countyWhere,["GEOID","NAME","STATE","COUNTY","INTPTLAT","INTPTLON"]),tiger("Places_CouSub_ConCity_SubMCD",4,stateWhere,["GEOID","NAME","STATE","INTPTLAT","INTPTLON"]),tiger("Places_CouSub_ConCity_SubMCD",5,stateWhere,["GEOID","NAME","STATE","INTPTLAT","INTPTLON"])]);
    const map=(x:Record<string,unknown>,type:string)=>({geoid:String(x.GEOID||""),name:String(x.NAME||"Unnamed geography"),type,stateFips:String(x.STATE||""),countyFips:x.COUNTY?String(x.COUNTY):null,latitude:x.INTPTLAT?String(x.INTPTLAT):null,longitude:x.INTPTLON?String(x.INTPTLON):null});
    r=out({source:"U.S. Census Bureau TIGERweb",vintage:"January 1, 2026",countySubdivisions:subs.map(x=>map(x,"county_subdivision")),incorporatedPlaces:places.map(x=>map(x,"incorporated_place")),censusDesignatedPlaces:cdps.map(x=>map(x,"census_designated_place")),statewidePlaceScope:true,note:"County subdivisions are county-scoped. Incorporated places and Census-designated places are returned statewide because some cross county boundaries. Census does not define neighborhood or community-service boundaries."});
   }
  }
  else if(url.pathname==="/api/national/providers"&&request.method==="GET")r=/^\d{5}$/.test(url.searchParams.get("zip")||"")?await proxy("/api/community/providers",request):error("Enter a five-digit ZIP code.");
  else if(url.pathname==="/api/national/funding"&&request.method==="GET"){
   const q=(url.searchParams.get("q")||"community development").slice(0,100),state=url.searchParams.get("state")||"US";
   const [matrix,grants]=await Promise.allSettled([proxy("/api/usa/funding/search",new Request("https://local.invalid/?state="+encodeURIComponent(state)+"&q="+encodeURIComponent(q)+"&limit=100")).then(x=>x.json()),fetch("https://api.grants.gov/v1/api/search2",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({rows:25,keyword:q,oppStatuses:"forecasted|posted",startRecordNum:0})}).then(x=>x.json())]);
   const gd=grants.status==="fulfilled"?grants.value as Record<string,unknown>:{};const data=gd.data&&typeof gd.data==="object"?gd.data as Record<string,unknown>:{};
   r=out({state,query:q,matrix:matrix.status==="fulfilled"?{status:"AVAILABLE",data:matrix.value}:{status:"UNAVAILABLE"},grantsGov:grants.status==="fulfilled"?{status:"AVAILABLE",items:Array.isArray(data.oppHits)?data.oppHits:[],eligibilityVerified:false}:{status:"UNAVAILABLE",items:[]},caution:"Discovery only. Verify current eligibility and notice details with the awarding agency."});
  }
  else if(url.pathname.startsWith("/api/agency/"))r=await agency(request,env,url);
  else r=error("Route not found.",404);
  const h=new Headers(r.headers);for(const [k,v] of Object.entries(cors))h.set(k,v);return new Response(r.body,{status:r.status,headers:h});
 }catch(e){console.error("Lighthouse Lit API error",e);return out({error:"The service could not complete this request."},500,cors);}
}};
