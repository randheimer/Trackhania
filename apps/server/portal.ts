export type PortalIdentity={id:string;name:string;kind:"guest"|"account"};
const token=process.env.PORTAL_INTERNAL_TOKEN;
const base=process.env.PORTAL_ORIGIN??"http://127.0.0.1:4170";
export const portalEnabled=!!token;
function cookie(req:Request){return req.headers.get("cookie")??"";}
export async function verifyPortal(cookieHeader:string):Promise<PortalIdentity|null>{
 const res=await fetch(new URL("/api/internal/identity",base),{
  headers:{Authorization:"Bearer "+token,Cookie:cookieHeader}, redirect:"error",signal:AbortSignal.timeout(3000)
 });
 if(res.status===401)return null;
 if(!res.ok)throw Error("Portal identity unavailable");
 const identity=await res.json() as PortalIdentity;
 if(typeof identity.id!=="string"||!identity.id||identity.id.length>128||typeof identity.name!=="string"||!identity.name.trim()||identity.name.length>64||!["guest","account"].includes(identity.kind))throw Error("Invalid portal identity");
 return identity;
}
export async function portalSession(req:Request){
 const headers=new Headers({"Cache-Control":"no-store","Vary":"Cookie"});
 const respond=(data:unknown,status=200)=>Response.json(data,{headers,status});
 if(!portalEnabled)return respond({enabled:false});
 try{
  let identity=await verifyPortal(cookie(req));
  if(!identity){
   const res=await fetch(new URL("/api/auth/session",base),{
    headers:{Cookie:cookie(req)},redirect:"error",signal:AbortSignal.timeout(3000)
   });
   if(!res.ok)throw Error("Portal session unavailable");
   const renewed=res.headers.getSetCookie();
   const updated=renewed.map(v=>v.split(";",1)[0]).join("; ");
   identity=await verifyPortal(updated||cookie(req));
   if(!identity)throw Error("Portal session was not validated");
   for(const value of renewed)headers.append("Set-Cookie",value);
  }
  return respond({enabled:true,name:identity.name,kind:identity.kind});
 }catch{return respond({enabled:true,error:"Portal-Sitzung derzeit nicht erreichbar."},503);}
}
