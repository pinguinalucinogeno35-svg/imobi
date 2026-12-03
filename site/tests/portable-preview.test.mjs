import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';
import {build} from 'esbuild';

const result=await build({stdin:{contents:"export {store,loadCatalog} from './public/admin/store.js'; export {imageURL,siteURL} from './public/admin/runtime.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'preview'});
function run(url,root='../',fetcher=()=>{throw new Error('Unexpected network call');}) {
  const scope={URL,URLSearchParams,location:new URL(url),document:{baseURI:url,querySelector:()=>({content:root})},crypto:webcrypto,structuredClone,fetch:fetcher,indexedDB:{open(){throw new Error('Storage blocked');}}};
  vm.createContext(scope);vm.runInContext(result.outputFiles[0].text,scope);return scope.preview;
}
test('direct-file demo loads catalog without fetch or server',async()=>{
  const p=run('file:///Users/test/Torre%20site/public/admin/index.html');
  assert.equal(p.store.demo,true);assert.equal((await p.store.access()).authorized,true);
  assert.equal((await p.store.list()).length,7);assert.equal((await p.loadCatalog()).length,7);
  assert.equal(p.imageURL('/assets/logo-torre.png'),'file:///Users/test/Torre%20site/public/assets/logo-torre.png');
});
test('blocked storage keeps demo usable and declares temporary mode',async()=>{
  const p=run('file:///Users/test/Torre/public/admin/index.html');
  const list=await p.store.list();assert.equal(p.store.temporary,true);
  const draft=await p.store.save({...list[0],id:'',code:'FILE-TEST',status:'draft',revision:0});
  assert(draft.id);assert.equal((await p.store.list()).length,8);assert.equal((await p.loadCatalog()).length,7);
});
test('subdirectory preview resolves its own resources and API',async()=>{
  const calls=[];const p=run('http://localhost:8000/Torre/public/admin/index.html','../',async url=>{calls.push(url);return {ok:true,json:async()=>({authorized:false})};});
  assert.equal(p.store.demo,false);assert.equal((await p.store.access()).authorized,false);
  assert.equal(calls[0],'http://localhost:8000/Torre/public/api/admin/me');
  assert.equal(p.imageURL('/assets/logo-torre.png'),'http://localhost:8000/Torre/public/assets/logo-torre.png');
  assert.equal(p.imageURL('javascript:alert(1)'),'');
});
test('hosted failure never switches to demo or stale catalog',async()=>{
  const p=run('https://torre.test/index.html','./',async()=>({ok:false,status:503}));
  assert.equal(p.store.demo,false);await assert.rejects(p.loadCatalog(),/indisponível/);
});
test('downloaded HTML references real relative styles, images and classic scripts',()=>{
  for(const file of ['public/admin/index.html','public/index.html']){
    const html=readFileSync(file,'utf8');assert(!html.includes('type="module"'));
    const base=new URL(file,'file://'+process.cwd()+'/');
    for(const match of html.matchAll(/(?:src|href)="([^"#?]+\.(?:css|js|png|jpg))"/g)){
      const path=match[1];assert(!path.startsWith('/'),path);assert(existsSync(fileURLToPath(new URL(path,base))),path);
    }
  }
});
