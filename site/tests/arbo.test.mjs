import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, readdirSync} from 'node:fs';
import {build} from 'esbuild';

await build({entryPoints:{'arbo-test':'lib/arbo.ts','arbo-api-test':'lib/admin-api.ts'},outdir:'.sites-runtime',outExtension:{'.js':'.mjs'},bundle:true,splitting:true,platform:'node',format:'esm'});
const {arboToPublic,fetchArboCatalog,resetArboThrottle}=await import('../.sites-runtime/arbo-test.mjs');
const {handleAPI}=await import('../.sites-runtime/arbo-api-test.mjs');

// Formato do exemplo da documentação "API Imóveis" da Arbo.
const imovel=(over={})=>({ref_id:133921,codigo:'ap1821_torri',ativo:true,publicado:true,descricao:'Apartamento com 3 dormitórios sendo 1 suíte.',categoria:'Apartamento',finalidade:'Venda e Locação',titulo:'Apartamento com 3 quartos na Zona Sul, Ilhéus, BA',qtd_banheiro:3,qtd_quartos:3,qtd_suites:1,qtd_vagas:2,area_total:199.97,area_privativa:129,end_condominio:'Edifício Teste',end_bairro:'Zona Sul',end_cidade:'Ilhéus',end_estado:'BA',end_logradouro:'Rua Restrita',end_numero:62945,end_cep:'45600000',latitude:-14.8,longitude:-39.03,url_video:null,url_tour:'https://tour.example/abc',valor_venda:590000,valor_aluguel:2550,valor_condominio:800,valor_iptu:null,mobiliado:false,corretor:{codigo:1501,nome:'Corretor Privado',telefones:['73999990000']},fotos:[{url:'https://static.arboimoveis.com.br/AP1821/b.jpg',ordem:1,marcadagua_url:null,principal:false,sizes:{medium:'https://static.arboimoveis.com.br/AP1821/640x480/b.jpg'}},{url:'https://static.arboimoveis.com.br/AP1821/a.jpg',ordem:5,marcadagua_url:'https://static.arboimoveis.com.br/AP1821/a-marca.jpg',principal:true,sizes:{medium:'https://static.arboimoveis.com.br/AP1821/640x480/a.jpg'}},{url:'javascript:alert(1)',ordem:0,principal:false}],caracteristicas:['Churrasqueira','Portaria 24h','Sacada','Sacada'],prop_id:9917,financiamento:true,permuta:true,status_comercial:null,tipo_imovel:'Residencial',updated_at:'2026-01-28T12:43:36.182Z',...over});

test('converte um imóvel da Arbo para o formato do catálogo',()=>{
  const p=arboToPublic(imovel());
  assert.equal(p.id,'AP1821_TORRI');assert.equal(p.source,'arbo');
  assert.deepEqual(p.modes,['venda','locacao']);assert.equal(p.salePrice,590000);assert.equal(p.rentPrice,2550);
  assert.equal(p.area,129);assert.equal(p.areaKind,'privativa');assert.equal(p.areaTotal,199.97);
  assert.equal(p.rooms,3);assert.equal(p.baths,3);assert.equal(p.cond,800);assert.equal(p.iptuPeriod,'consultar');
  assert.deepEqual(p.images,['https://static.arboimoveis.com.br/AP1821/a-marca.jpg','https://static.arboimoveis.com.br/AP1821/b.jpg']);
  assert.equal(p.thumbs[0],'https://static.arboimoveis.com.br/AP1821/640x480/a.jpg');
  assert.deepEqual(p.features,['Churrasqueira','Sacada']);assert.deepEqual(p.condoFeatures,['Portaria 24h']);
  assert.equal(p.financing,'sim');assert.equal(p.furnished,'informar');assert.equal(p.tourUrl,'https://tour.example/abc');
});
test('endereço exato, coordenadas, corretor e proprietário não são divulgados',()=>{
  const raw=JSON.stringify(arboToPublic(imovel()));
  for(const secret of ['Rua Restrita','62945','45600000','-39.03','Corretor Privado','73999990000','9917'])assert(!raw.includes(secret),secret);
});
test('finalidades, preços ausentes e imóveis não publicados',()=>{
  const venda=arboToPublic(imovel({finalidade:'Venda',valor_venda:0,valor_aluguel:9999}));
  assert.deepEqual(venda.modes,['venda']);assert.equal(venda.price,null);assert.equal(venda.rentPrice,null);
  const emp=arboToPublic(imovel({finalidade:'Venda',valor_venda:null,emp_fields:{emp_preco_min:295068.66}}));assert.equal(emp.salePrice,295068.66);assert.equal(emp.priceFrom,true);assert.equal(arboToPublic(imovel()).priceFrom,false);
  const loc=arboToPublic(imovel({finalidade:'Locação',titulo:null,area_privativa:null}));
  assert.equal(loc.mode,'locacao');assert.equal(loc.price,2550);assert.equal(loc.areaKind,'total');assert.match(loc.title,/Apartamento para alugar, Zona Sul, Ilhéus/);
  assert.equal(arboToPublic(imovel({publicado:false})),null);assert.equal(arboToPublic(imovel({ativo:false})),null);
  assert.equal(arboToPublic(imovel({finalidade:'Temporada'})),null);assert.equal(arboToPublic(imovel({codigo:''})),null);
});

// Arbo simulada: 3 imóveis em 2 páginas, exige o token no cabeçalho Authorization.
const stock=[imovel({codigo:'AP0001_TORRI',finalidade:'Venda'}),imovel({codigo:'CA0002_TORRI',categoria:'Casa',finalidade:'Locação'}),imovel({codigo:'CA0194_TORRI',categoria:'Casa',finalidade:'Venda'})];
const arbo={calls:0,down:false,token:'token-de-teste',async fetch(url,init){arbo.calls++;if(arbo.down)return new Response('erro',{status:500});if(init.headers.Authorization!==arbo.token)return Response.json({message:'Unauthorized'},{status:401});const u=new URL(url);assert.equal(u.origin+u.pathname,'https://app-integracao.arboimoveis.com/api/imoveis');assert.deepEqual(JSON.parse(u.searchParams.get('search')),{ativo:true,publicado:true});const page=Number(u.searchParams.get('page')),per=2;return Response.json({page,perPage:per,lastPage:Math.ceil(stock.length/per),total:stock.length,data:stock.slice((page-1)*per,page*per)});}};
test('busca todas as páginas e recusa token inválido',async()=>{
  const list=await fetchArboCatalog({ARBO_API_TOKEN:arbo.token},arbo.fetch);assert.deepEqual(list.map(p=>p.code),['AP0001_TORRI','CA0002_TORRI','CA0194_TORRI']);
  await assert.rejects(fetchArboCatalog({ARBO_API_TOKEN:'errado'},arbo.fetch),/arbo_http_401/);
});

const sql=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const DB={prepare(q){let vals=[];return {bind(...a){vals=a;return this;},async all(){return {results:sql.prepare(q).all(...vals)};},async first(){return sql.prepare(q).get(...vals)||null;},async run(){const r=sql.prepare(q).run(...vals);return {meta:{changes:r.changes}};}};},async batch(list){sql.exec('BEGIN');try{for(const s of list)await s.run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
const env={DB,TORRE_ADMIN_EMAILS:'editor@example.test',ARBO_API_TOKEN:arbo.token};
const staff={'oai-authenticated-user-id':'test-editor','oai-authenticated-user-email':'editor@example.test',Origin:'https://torre.test'};
const call=(path,method='GET',headers={},body)=>handleAPI(new Request('https://torre.test'+path,{method,headers,body}),env);
const catalog=async()=>(await call('/api/catalog')).json();
const realFetch=globalThis.fetch;globalThis.fetch=arbo.fetch;test.after(()=>{globalThis.fetch=realFetch;});

test('catálogo público passa a vir da Arbo, resumido, e fica em cache',async()=>{
  resetArboThrottle();arbo.calls=0;const list=await catalog();assert.deepEqual(list.map(p=>p.code),['AP0001_TORRI','CA0002_TORRI','CA0194_TORRI']);
  const item=list.find(p=>p.code==='CA0194_TORRI');assert.equal(item.source,'arbo','o imóvel da Arbo substitui o da base inicial');
  assert.equal(item.partial,true);assert.equal(item.description,undefined);assert.equal(item.images.length,1);
  const before=arbo.calls;assert.equal((await catalog()).length,3);assert.equal(arbo.calls,before,'segunda leitura usa a cópia local');
});
test('ficha completa é servida por imóvel',async()=>{
  const r=await call('/api/catalog/CA0194_TORRI');assert.equal(r.status,200);const p=await r.json();
  assert.equal(p.images.length,2);assert.match(p.description,/3 dormitórios/);assert.equal(p.partial,undefined);
  assert.equal((await call('/api/catalog/NAO-EXISTE')).status,404);
});
test('cópia vencida é servida na hora e atualizada em segundo plano',async()=>{
  sql.exec("UPDATE arbo_properties SET synced_at='2020-01-01T00:00:00.000Z'");resetArboThrottle();stock.push(imovel({codigo:'TE0003_TORRI',categoria:'Terreno',finalidade:'Venda'}));
  const jobs=[];const r=await handleAPI(new Request('https://torre.test/api/catalog'),env,w=>jobs.push(w));
  assert.equal((await r.json()).length,3,'responde com a cópia existente');assert.equal(jobs.length,1);await Promise.all(jobs);
  assert.equal((await catalog()).length,4,'a atualização entra na leitura seguinte');
});
test('se a Arbo cair, o site mantém a última cópia boa',async()=>{
  sql.exec("UPDATE arbo_properties SET synced_at='2020-01-01T00:00:00.000Z'");resetArboThrottle();arbo.down=true;
  try{assert.equal((await catalog()).length,4);}finally{arbo.down=false;}
});
test('imóvel removido do CRM sai do site na sincronização seguinte',async()=>{
  stock.pop();resetArboThrottle();const r=await call('/api/admin/arbo/sync','POST',staff);assert.equal(r.status,200);assert.equal((await r.json()).total,3);
  assert.equal((await catalog()).length,3);assert.equal((await call('/api/catalog/TE0003_TORRI')).status,404);
});
test('sem token configurado, o site segue com a base inicial',async()=>{
  const r=await handleAPI(new Request('https://torre.test/api/catalog'),{...env,ARBO_API_TOKEN:''});assert.equal((await r.json()).length,7);
});
test('painel tem prioridade: pausar oculta um imóvel da Arbo',async()=>{
  const data={id:'x1',code:'CA0002_TORRI',status:'paused',title:'Pausado pela equipe'};
  sql.prepare('INSERT INTO properties (id,code,status,data,revision,updated_at,updated_by) VALUES (?,?,?,?,?,?,?)').run('x1','CA0002_TORRI','paused',JSON.stringify(data),1,'2026-01-01','t');
  assert.deepEqual((await catalog()).map(p=>p.code),['AP0001_TORRI','CA0194_TORRI']);assert.equal((await call('/api/catalog/CA0002_TORRI')).status,404);
});
test('sincronização manual é restrita à equipe e informa erro de token',async()=>{
  assert.equal((await call('/api/admin/arbo/sync','POST',{Origin:'https://torre.test'})).status,401);
  assert.equal((await (await call('/api/admin/arbo','GET',staff)).json()).total,3);
  resetArboThrottle();const bad=await handleAPI(new Request('https://torre.test/api/admin/arbo/sync',{method:'POST',headers:staff}),{...env,ARBO_API_TOKEN:'errado'});assert.equal(bad.status,502);assert.match((await bad.json()).error,/recusou o token/);
  assert.equal((await catalog()).length,2,'falha na sincronização não apaga o catálogo');
});

test('descrição do CRM recupera as quebras de linha perdidas',async()=>{
  const {tidyDescription}=await import('../lib/arbo.ts');
  const out=tidyDescription('2 quartos sendo 1 Suíte67 m2. Nascente.Piso porcelanato em todos os ambientes1 Garagem cobertaINFRAESTRUTURAPortaria 24hPrédio com lazer. Fale no WhatsApp<br>Valor:R$600.000,00');
  assert.equal(out,'2 quartos sendo 1 Suíte\n67 m2. Nascente. Piso porcelanato em todos os ambientes\n1 Garagem coberta\nINFRAESTRUTURA\nPortaria 24h\nPrédio com lazer. Fale no WhatsApp\nValor: R$600.000,00');
  assert.equal(tidyDescription('Apartamento com 3 dormitórios, sendo 1 suíte. Área de 67 m2 e R$ 1.200,50.'),'Apartamento com 3 dormitórios, sendo 1 suíte. Área de 67 m2 e R$ 1.200,50.');
});
test('descrição preserva sites e e-mails',async()=>{
  const {tidyDescription}=await import('../lib/arbo.ts');
  const t='Veja em www.torre.com.br ou contato@torre.com.br. Visite!';
  assert.equal(tidyDescription(t),t);
});

const lead={name:' Maria  Teste ',phone:'(73) 99999-0000',email:'Maria@Example.com',time:'Tarde',channel:'WhatsApp',deal:'Comprar',message:'Aceita financiamento?',consent:true,code:'ap0042_torri'};
const post=(body,e=env,headers={})=>handleAPI(new Request('https://torre.test/api/leads',{method:'POST',headers:{origin:'https://torre.test','content-type':'application/json',...headers},body:JSON.stringify(body)}),e);
test('lead do site vai para o CRM no formato da Arbo, com o token só no servidor',async()=>{
  const sent=[];const real=globalThis.fetch;globalThis.fetch=async(url,init)=>{sent.push({url:String(url),init});return Response.json({ok:true});};
  try{
    const r=await post(lead,{...env,ARBO_LEADS_TOKEN:' token-leads '},{'cf-connecting-ip':'1.1.1.1'});assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
    assert.equal(sent.length,1);assert.match(sent[0].url,/production\/cliente$/);assert.equal(sent[0].init.headers.Authorization,'token-leads');
    const body=JSON.parse(sent[0].init.body);
    assert.deepEqual(body,{codigo_anuncio:'AP0042_TORRI',cliente:'Maria Teste',telefone:'73999990000',email:'maria@example.com',midia:'Site Torre (torre.test)',comentarioLead:'Melhor horário para contato: Tarde\nMeio de contato ideal: WhatsApp\nNegócio que procura: Comprar\nMensagem: Aceita financiamento?',forcewhatsapp:true});
    const invalid=await post({...lead,email:'x',consent:false},{...env,ARBO_LEADS_TOKEN:'t'});assert.equal(invalid.status,422);assert.deepEqual(Object.keys((await invalid.json()).fields).sort(),['consent','email']);
    const bot=await post({...lead,website:'spam'},{...env,ARBO_LEADS_TOKEN:'t'});assert.equal(bot.status,200);
    assert.equal(sent.length,1);
    const off=await post(lead,{...env,ARBO_LEADS_TOKEN:''});assert.equal(off.status,503);assert.equal((await off.json()).fallback,true);
    const cross=await handleAPI(new Request('https://torre.test/api/leads',{method:'POST',headers:{origin:'https://outro.test'},body:JSON.stringify(lead)}),{...env,ARBO_LEADS_TOKEN:'t'});assert.equal(cross.status,403);
    globalThis.fetch=async()=>new Response('no',{status:403});
    const down=await post(lead,{...env,ARBO_LEADS_TOKEN:'t'},{'cf-connecting-ip':'2.2.2.2'});assert.equal(down.status,502);assert.equal((await down.json()).fallback,true);
    globalThis.fetch=async()=>Response.json({ok:true});let last;for(let i=0;i<6;i++)last=await post(lead,{...env,ARBO_LEADS_TOKEN:'t'},{'cf-connecting-ip':'3.3.3.3'});assert.equal(last.status,429);
  }finally{globalThis.fetch=real;}
});
