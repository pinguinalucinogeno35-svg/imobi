import seed from './property-seed.json';
import {sendLead} from './arbo-leads';
import { fromLegacy, sanitize, validate, toPublic } from '../public/admin/model.js';
import { arboReady, arboList, arboDetail, arboStatus, syncArbo, configured as arboConfigured } from './arbo';
const base=seed.map(fromLegacy);
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function authorized(request:Request,env:any){const id=request.headers.get('oai-authenticated-user-id');const email=request.headers.get('oai-authenticated-user-email')?.toLowerCase();const list=String(env.TORRE_ADMIN_EMAILS||'').toLowerCase().split(',').map((s:string)=>s.trim()).filter(Boolean);return id&&email&&list.includes(email)?{id,email}:null;}
async function all(env:any){if(!env.DB)throw new Error('storage');const {results}=await env.DB.prepare('SELECT data, revision, updated_at FROM properties').all();const map=new Map(base.map((p:any)=>[p.id,p]));for(const row of results)map.set(JSON.parse(row.data).id,{...JSON.parse(row.data),revision:row.revision,updatedAt:row.updated_at});return [...map.values()] as any[];}
async function panelRows(env:any){const {results}=await env.DB.prepare('SELECT data FROM properties').all();return results.map((r:any)=>JSON.parse(r.data)) as any[];}
async function readJSON(request:Request){if(Number(request.headers.get('content-length'))>180000)throw new Error('too_large');const raw=await request.text();if(raw.length>180000)throw new Error('too_large');return JSON.parse(raw);}
export async function handleAPI(request:Request,env:any,background?:(work:Promise<unknown>)=>void){const url=new URL(request.url),path=url.pathname;const who=authorized(request,env);const mutation=!['GET','HEAD'].includes(request.method);
if(mutation&&request.headers.get('origin')!==url.origin)return json({error:'Origem não autorizada.'},403);
if(path==='/api/admin/me')return json({authenticated:!!request.headers.get('oai-authenticated-user-id'),authorized:!!who,configured:!!String(env.TORRE_ADMIN_EMAILS||'').trim(),email:who?.email||null});
if(path.startsWith('/api/admin/')&&!who)return json({error:'Acesso restrito à equipe autorizada.'},request.headers.get('oai-authenticated-user-id')?403:401);
try{
if(path==='/api/catalog'&&request.method==='GET'){
// Com a Arbo configurada, ela é a fonte principal. Um cadastro do painel com o mesmo código tem prioridade (publicado substitui; pausado/arquivado oculta).
if(!await arboReady(env,background))return json((await all(env)).filter(p=>p.status==='published').map(toPublic));
const panel=await panelRows(env);const codes=new Set(panel.map((p:any)=>p.code));
return json([...(await arboList(env)).filter((p:any)=>!codes.has(p.code)),...panel.filter((p:any)=>p.status==='published').map(toPublic)]);}
if(/^\/api\/catalog\/[^/]+$/.test(path)&&request.method==='GET'){
const id=decodeURIComponent(path.split('/').pop()!);const own=(await panelRows(env)).find((p:any)=>p.id===id||p.code===id);
if(own)return own.status==='published'?json(toPublic(own)):json({error:'Imóvel indisponível.'},404);
const p=arboConfigured(env)?await arboDetail(env,id):null;return p?json(p):json({error:'Imóvel indisponível.'},404);}
if(path==='/api/leads'&&request.method==='POST'){let input:any;try{input=await readJSON(request);}catch{return json({error:'Dados inválidos.'},400);}const r=await sendLead(env,input,url.host,request.headers.get('cf-connecting-ip')||'desconhecido');return json(r.body,r.status);}
if(path==='/api/admin/arbo'&&request.method==='GET')return json(await arboStatus(env));
if(path==='/api/admin/arbo/sync'&&request.method==='POST'){if(!arboConfigured(env))return json({error:'Integração com a Arbo não configurada.'},409);try{const total=await syncArbo(env);return json({total,syncedAt:(await arboStatus(env)).syncedAt});}catch(e){const m=e instanceof Error?e.message:'';return json({error:/arbo_http_40[13]/.test(m)?'A Arbo recusou o token. Confira a integração "API Imóveis" no CRM.':'Não foi possível consultar a Arbo agora. O catálogo anterior foi mantido.'},502);}}
if(path==='/api/admin/properties'&&request.method==='GET')return json(await all(env));
if(path==='/api/admin/audit'&&request.method==='GET'){const {results}=await env.DB.prepare('SELECT property_id,action,created_at FROM audit ORDER BY created_at DESC LIMIT 30').all();return json(results);}
if(path==='/api/admin/properties'&&request.method==='POST'||/^\/api\/admin\/properties\/[^/]+$/.test(path)&&request.method==='PUT'){
const input=await readJSON(request);const p=sanitize(input);const creating=request.method==='POST';if(creating){p.id=crypto.randomUUID();p.revision=0;}else{const id=decodeURIComponent(path.split('/').pop()!);if(p.id!==id)return json({error:'Identificação inválida.'},400);}
const errors=validate(p,p.status==='published');if(p.images.some((i:any)=>!/^\/(assets\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)|api\/media\/[a-f0-9-]+\.(jpg|png|webp))$/.test(i.url)))errors.images='Use fotos enviadas pelo painel.';
if(Object.keys(errors).length)return json({error:'Revise os campos indicados.',fields:errors},422);
const list=await all(env);const existing=list.find(x=>x.id===p.id);if(!creating&&!existing)return json({error:'Imóvel não encontrado.'},404);if(existing&&existing.revision!==p.revision)return json({error:'Outra pessoa alterou este imóvel. Reabra o cadastro antes de salvar.'},409);if(list.some(x=>x.code===p.code&&x.id!==p.id))return json({error:'Este código já está em uso.',fields:{code:'Escolha um código diferente.'}},409);
for(const image of p.images.filter((i:any)=>i.url.startsWith('/api/media/'))){const m=await env.DB.prepare('SELECT id FROM media WHERE id=?').bind(image.url.split('/').pop()).first();if(!m)return json({error:'Uma das fotos não foi localizada. Envie novamente.'},422);}
const revision=p.revision+1,now=new Date().toISOString();const value=JSON.stringify({...p,revision,updatedAt:now});let result;
if(p.revision===0){try{result=await env.DB.prepare('INSERT INTO properties (id,code,status,data,revision,updated_at,updated_by) VALUES (?,?,?,?,?,?,?)').bind(p.id,p.code,p.status,value,revision,now,who!.id).run();}catch{return json({error:'Cadastro alterado ou código em uso. Atualize a lista.'},409);}}
else result=await env.DB.prepare('UPDATE properties SET code=?,status=?,data=?,revision=?,updated_at=?,updated_by=? WHERE id=? AND revision=?').bind(p.code,p.status,value,revision,now,who!.id,p.id,p.revision).run();
if(!result.meta.changes)return json({error:'Cadastro alterado por outra pessoa. Atualize a lista.'},409);
await env.DB.prepare('INSERT INTO audit (id,property_id,action,actor,created_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),p.id,creating?'created':p.status!==existing?.status?'status:'+p.status:'updated',who!.id,now).run();return json(JSON.parse(value),creating?201:200);
}
if(path==='/api/admin/images'&&request.method==='POST'){
if(!env.BUCKET)return json({error:'Armazenamento de fotos indisponível.'},503);const declared=Number(request.headers.get('content-length'));if(declared>5*1024*1024)return json({error:'A foto deve ter até 5 MB.'},413);const bytes=new Uint8Array(await request.arrayBuffer());if(bytes.length>5*1024*1024||bytes.length<12)return json({error:'Arquivo inválido ou maior que 5 MB.'},413);let mime='',ext='';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';ext='jpg';}else if(bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10'){mime='image/png';ext='png';}else if(new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP'){mime='image/webp';ext='webp';}else return json({error:'Envie uma imagem JPG, PNG ou WebP.'},415);
const id=crypto.randomUUID()+'.'+ext;await env.BUCKET.put(id,bytes,{httpMetadata:{contentType:mime}});await env.DB.prepare('INSERT INTO media(id,mime,size,created_by,created_at) VALUES(?,?,?,?,?)').bind(id,mime,bytes.length,who!.id,new Date().toISOString()).run();return json({url:'/api/media/'+id,caption:''},201);
}
if(/^\/api\/media\/[a-f0-9-]+\.(jpg|png|webp)$/.test(path)&&request.method==='GET'){
const id=path.split('/').pop()!;if(!who){const row=await env.DB.prepare("SELECT id FROM properties WHERE status='published' AND data LIKE ? LIMIT 1").bind('%/api/media/'+id+'%').first();if(!row)return json({error:'Foto indisponível.'},404);}
const obj=await env.BUCKET.get(id);if(!obj)return json({error:'Foto não encontrada.'},404);return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}});
}
return json({error:'Rota não encontrada.'},404);
}catch(e){console.error('Torre API:',e instanceof Error?e.message:'unknown');if(e instanceof SyntaxError)return json({error:'Dados inválidos.'},400);if(e instanceof Error&&e.message==='too_large')return json({error:'Cadastro muito grande.'},413);return json({error:'Não foi possível concluir. Tente novamente; seus dados no formulário foram mantidos.'},503);}
}
