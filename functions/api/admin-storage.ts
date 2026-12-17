interface Env { KATOBA_KV: KVNamespace; ADMIN_SECRET: string }
interface KVNamespace { get(key:string):Promise<string|null>; put(key:string,value:string):Promise<void>; list(options?:{prefix?:string}):Promise<{keys:{name:string}[]}> }
type PagesFunction<E>=(context:{request:Request;env:E})=>Promise<Response>;
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
function safeEqual(a:string,b:string){if(a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
export const onRequestPost:PagesFunction<Env>=async({request,env})=>{
 if(!env.ADMIN_SECRET||!safeEqual(request.headers.get('x-admin-secret')||'',env.ADMIN_SECRET))return json({error:'Доступ запрещён.'},401);
 let body:{action?:string;key?:string;value?:string};
 try{body=await request.json() as typeof body;}catch{return json({error:'Некорректный JSON.'},400);}
 if(body.action==='list'){const listed=await env.KATOBA_KV.list({prefix:'katoba-admin:'});const result=await Promise.all(listed.keys.map(async k=>({key:k.name.slice('katoba-admin:'.length),value:await env.KATOBA_KV.get(k.name)})));return json({result});}
 if(body.action!=='put'||typeof body.key!=='string'||typeof body.value!=='string')return json({error:'Недопустимая операция.'},400);
 if(body.key.length>300||body.value.length>2_000_000||!/^(file:|change:|note:|users$)/.test(body.key))return json({error:'Ключ или размер содержимого не разрешён.'},400);
 await env.KATOBA_KV.put('katoba-admin:'+body.key,body.value);
 return json({result:{saved:true}});
};
