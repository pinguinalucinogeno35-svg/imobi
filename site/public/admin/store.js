import seed from '../properties.json';
import {fromLegacy,sanitize,toPublic,validate,makeId} from './model.js';
import {localFile,siteURL} from './runtime.js';

// Direct-file previews always use isolated demonstration data, never live APIs.
const demo = localFile || new URLSearchParams(location.search).get('demo') === '1';
let dbPromise, temporary = false;
const memory = new Map();
function db() {
  return dbPromise ??= new Promise(resolve => {
    try {
      const request = indexedDB.open('torre-admin-demo-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('properties', {keyPath:'id'});
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { temporary = true; resolve(null); };
    } catch { temporary = true; resolve(null); }
  });
}
async function demoRead() {
  const database = await db();
  if (!database) return [...memory.values()].map(p=>structuredClone(p));
  return new Promise((resolve,reject)=>{
    const request = database.transaction('properties','readonly').objectStore('properties').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Não foi possível ler os cadastros locais.'));
  });
}
async function demoWrite(property) {
  const database = await db();
  if (!database) { memory.set(property.id,structuredClone(property)); return property; }
  return new Promise((resolve,reject)=>{
    const transaction = database.transaction('properties','readwrite');
    transaction.objectStore('properties').put(property);
    transaction.oncomplete = () => resolve(property);
    transaction.onabort = () => reject(new Error('Não há espaço para salvar. Remova algumas fotos e tente novamente.'));
  });
}
async function api(path, options={}) {
  const response = await fetch(siteURL(path), {...options, headers:{...(options.body&&typeof options.body==='string'?{'Content-Type':'application/json'}:{}), ...options.headers}});
  let data;
  try { data = await response.json(); } catch { throw new Error('O servidor do painel não está disponível.'); }
  if (!response.ok) { const error = new Error(data.error||'Não foi possível concluir.'); error.fields=data.fields; throw error; }
  return data;
}
export const store = {
  demo,
  get temporary() { return temporary; },
  async access() { return demo ? {authorized:true,email:'Demonstração local'} : api('/api/admin/me'); },
  async list() {
    if (!demo) return api('/api/admin/properties');
    const map = new Map(seed.map(fromLegacy).map(p=>[p.id,p]));
    for (const property of await demoRead()) map.set(property.id,property);
    return [...map.values()];
  },
  async save(input) {
    if (!demo) return api('/api/admin/properties'+(input.id?'/'+encodeURIComponent(input.id):''),{method:input.id?'PUT':'POST',body:JSON.stringify(input)});
    const property=sanitize(input), errors=validate(property,property.status==='published');
    if (Object.keys(errors).length) { const error=new Error('Revise os campos indicados.'); error.fields=errors; throw error; }
    const list=await this.list();
    if (list.some(p=>p.code===property.code&&p.id!==property.id)) { const error=new Error('Este código já existe.'); error.fields={code:'Escolha outro código.'}; throw error; }
    const existing=list.find(p=>p.id===property.id);
    if (existing&&existing.revision!==property.revision) throw new Error('Cadastro alterado em outra aba. Reabra antes de salvar.');
    property.id ||= makeId();
    property.revision++;
    property.updatedAt=new Date().toISOString();
    return demoWrite(property);
  },
  async upload(blob) {
    if (demo) return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve({url:reader.result,caption:''});
      reader.onerror=()=>reject(new Error('Erro ao ler a imagem.'));
      reader.readAsDataURL(blob);
    });
    return api('/api/admin/images',{method:'POST',headers:{'Content-Type':blob.type},body:blob});
  }
};
export async function loadCatalog() {
  if (demo) return (await store.list()).filter(p=>p.status==='published').map(toPublic);
  const response=await fetch(siteURL('/api/catalog'));
  if (response.status===404) return seed.map(fromLegacy).map(toPublic);
  if (!response.ok) throw new Error('Catálogo temporariamente indisponível.');
  return response.json();
}
// Ficha completa de um imóvel cuja listagem veio resumida (catálogo do CRM).
export async function loadProperty(id) {
  const response=await fetch(siteURL('/api/catalog/'+encodeURIComponent(id)));
  if (!response.ok) throw new Error('Imóvel indisponível.');
  return response.json();
}
