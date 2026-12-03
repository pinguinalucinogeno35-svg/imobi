// Integração somente leitura com a "API Imóveis" do CRM Arbo / Superlógica Imobi.
// Documentação: https://documenter.getpostman.com/view/17050484/UVBzpAZ8
// O token fica apenas no servidor (variável ARBO_API_TOKEN) e nunca chega ao navegador.
import { safeHttps } from '../public/admin/model.js';

export const ARBO_BASE_URL = 'https://app-integracao.arboimoveis.com/api';
const PER_PAGE = 50;
const MAX_PAGES = 40;
const MAX_PHOTOS = 24;
const DEFAULT_TTL_MINUTES = 15;
const RETRY_AFTER_FAILURE_MS = 60_000;

const PURPOSES: Record<string, string> = { venda: 'venda', locacao: 'locacao', aluguel: 'locacao', 'venda e locacao': 'ambos', 'venda e aluguel': 'ambos', 'locacao e venda': 'ambos' };
// Características da Arbo são texto livre; estas indicam estrutura do condomínio.
const CONDO_HINTS = /portaria|elevador|sal[aã]o|playground|academia|quadra|brinquedoteca|biciclet|pet place|coworking|gourmet|sauna|piscina (adulto|infantil|aquecida)|condom[ií]nio/i;

const plain = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const text = (value: unknown, max = 500) => String(value ?? '').trim().slice(0, max);
const positive = (value: unknown) => { const n = Number(value); return value !== null && value !== '' && Number.isFinite(n) && n > 0 ? n : null; };
const count = (value: unknown) => { const n = Number(value); return value !== null && value !== undefined && value !== '' && Number.isInteger(n) && n >= 0 && n <= 1000 ? n : null; };
const yes = (value: unknown) => (value === true ? 'sim' : 'informar');

export function configured(env: any) { return !!String(env?.ARBO_API_TOKEN || '').trim(); }

/** Converte um imóvel da Arbo no formato público que o catálogo do site já usa. Retorna null se não puder ser divulgado. */
export function arboToPublic(item: any) {
  if (!item || item.ativo === false || item.publicado === false) return null;
  const code = text(item.codigo, 60).toUpperCase();
  const purpose = PURPOSES[plain(item.finalidade)];
  if (!code || !purpose) return null;
  const photos = (Array.isArray(item.fotos) ? [...item.fotos] : [])
    .sort((a, b) => Number(!!b?.principal) - Number(!!a?.principal) || (Number(a?.ordem) || 0) - (Number(b?.ordem) || 0))
    .map(f => ({ full: safeHttps(f?.marcadagua_url) || safeHttps(f?.url), thumb: safeHttps(f?.sizes?.medium) }))
    .filter(f => f.full)
    .slice(0, MAX_PHOTOS);
  const type = text(item.categoria, 80) || 'Imóvel';
  const city = text(item.end_cidade, 120), neighborhood = text(item.end_bairro, 120);
  const salePrice = purpose === 'locacao' ? null : positive(item.valor_venda);
  const rentPrice = purpose === 'venda' ? null : positive(item.valor_aluguel);
  const traits = [...new Set((Array.isArray(item.caracteristicas) ? item.caracteristicas : []).map((c: unknown) => text(c, 80)).filter(Boolean))].slice(0, 60) as string[];
  const iptu = positive(item.valor_iptu);
  const title = text(item.titulo, 300) || `${type} ${purpose === 'venda' ? 'à venda' : purpose === 'locacao' ? 'para alugar' : 'à venda e locação'}${neighborhood ? ', ' + neighborhood : ''}${city ? ', ' + city : ''}`;
  return {
    id: code, code, source: 'arbo', title, type, subtype: text(item.tipo_imovel, 80),
    mode: purpose === 'ambos' ? 'venda' : purpose, modes: purpose === 'ambos' ? ['venda', 'locacao'] : [purpose],
    city, state: text(item.end_estado, 2).toUpperCase(), neighborhood, condominium: text(item.end_condominio, 160),
    price: purpose === 'locacao' ? rentPrice : salePrice, salePrice, rentPrice,
    area: positive(item.area_privativa) ?? positive(item.area_total), areaKind: positive(item.area_privativa) ? 'privativa' : 'total',
    areaTotal: positive(item.area_privativa) ? positive(item.area_total) : null, areaBuilt: null, frontage: null, depth: null,
    rooms: count(item.qtd_quartos), suites: count(item.qtd_suites), baths: count(item.qtd_banheiro), parking: count(item.qtd_vagas), coveredParking: null, floor: '',
    cond: positive(item.valor_condominio), iptu, iptuPeriod: iptu === null ? 'consultar' : 'informado', otherFees: null,
    features: traits.filter(t => !CONDO_HINTS.test(t)), condoFeatures: traits.filter(t => CONDO_HINTS.test(t)),
    furnished: yes(item.mobiliado), financing: yes(item.financiamento), exchange: yes(item.permuta),
    description: text(item.descricao, 10000),
    images: photos.map(f => f.full), thumbs: photos.map(f => f.thumb || f.full), imageCaptions: photos.map(() => ''),
    videoUrl: safeHttps(item.url_video), tourUrl: safeHttps(item.url_tour), url: '',
    // Rua, número, coordenadas, corretor e proprietário nunca são divulgados.
    address: '', updatedAt: text(item.updated_at, 40),
  };
}

/** Busca todas as páginas de imóveis ativos e publicados da imobiliária dona do token. */
export async function fetchArboCatalog(env: any, fetcher: typeof fetch = fetch) {
  const token = String(env.ARBO_API_TOKEN || '').trim();
  const base = String(env.ARBO_API_URL || ARBO_BASE_URL).replace(/\/+$/, '');
  const seen = new Map<string, NonNullable<ReturnType<typeof arboToPublic>>>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const search = encodeURIComponent(JSON.stringify({ ativo: true, publicado: true }));
    const response = await fetcher(`${base}/imoveis?page=${page}&perPage=${PER_PAGE}&search=${search}`, { headers: { Authorization: token, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error('arbo_http_' + response.status);
    const body: any = await response.json();
    if (!Array.isArray(body?.data)) throw new Error('arbo_format');
    for (const item of body.data) { const p = arboToPublic(item); if (p) seen.set(p.id, p); }
    if (!body.data.length || page >= (Number(body.lastPage) || 1)) return [...seen.values()];
  }
  return [...seen.values()];
}

let lastAttempt = 0;
export function resetArboThrottle() { lastAttempt = 0; }

async function readSnapshot(env: any) {
  const { results } = await env.DB.prepare('SELECT data, synced_at FROM arbo_properties ORDER BY position').all();
  return { items: results.map((r: any) => JSON.parse(r.data)), syncedAt: results.length ? Date.parse(results[0].synced_at) : 0 };
}

async function writeSnapshot(env: any, items: any[]) {
  const now = new Date().toISOString();
  const statements = [env.DB.prepare('DELETE FROM arbo_properties'), ...items.map((p, i) => env.DB.prepare('INSERT INTO arbo_properties (code,position,data,synced_at) VALUES (?,?,?,?)').bind(p.code, i, JSON.stringify(p), now))];
  if (typeof env.DB.batch === 'function') await env.DB.batch(statements); else for (const s of statements) await s.run();
}

/**
 * Imóveis da Arbo para o catálogo. Usa a cópia guardada no D1 enquanto estiver recente,
 * atualiza quando vence e, se a Arbo falhar, continua servindo a última cópia boa.
 * Retorna null quando a integração não está configurada ou ainda não há nenhuma cópia.
 */
export async function arboCatalog(env: any, opts: { force?: boolean; fetcher?: typeof fetch } = {}) {
  if (!configured(env) || !env.DB) return null;
  const ttl = (Number(env.ARBO_CACHE_MINUTES) || DEFAULT_TTL_MINUTES) * 60_000;
  const snapshot = await readSnapshot(env);
  const fresh = snapshot.syncedAt && Date.now() - snapshot.syncedAt < ttl;
  if (!opts.force && (fresh || Date.now() - lastAttempt < RETRY_AFTER_FAILURE_MS)) return snapshot.syncedAt ? snapshot : null;
  lastAttempt = Date.now();
  try {
    const items = await fetchArboCatalog(env, opts.fetcher);
    // Uma resposta vazia não apaga um catálogo existente: pode ser falha momentânea da Arbo.
    if (!items.length && snapshot.items.length && !opts.force) return snapshot;
    await writeSnapshot(env, items);
    return { items, syncedAt: Date.now() };
  } catch (error) {
    console.error('Arbo:', error instanceof Error ? error.message : 'unknown');
    if (opts.force) throw error;
    return snapshot.syncedAt ? snapshot : null;
  }
}
