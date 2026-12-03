// Integração somente leitura com a "API Imóveis" do CRM Arbo / Superlógica Imobi.
// Documentação: https://documenter.getpostman.com/view/17050484/UVBzpAZ8
// O token fica apenas no servidor (variável ARBO_API_TOKEN) e nunca chega ao navegador.
import { safeHttps } from '../public/admin/model.js';

export const ARBO_BASE_URL = 'https://app-integracao.arboimoveis.com/api';
const PER_PAGE = 50;
const MAX_PAGES = 40;
const MAX_PHOTOS = 24;
const DEFAULT_TTL_MINUTES = 30;
const PARALLEL_PAGES = 6;
const WRITE_CHUNK = 40;
const RETRY_AFTER_FAILURE_MS = 60_000;

const PURPOSES: Record<string, string> = { venda: 'venda', locacao: 'locacao', aluguel: 'locacao', 'venda e locacao': 'ambos', 'venda e aluguel': 'ambos', 'locacao e venda': 'ambos' };
// Características da Arbo são texto livre; estas indicam estrutura do condomínio.
const CONDO_HINTS = /portaria|elevador|sal[aã]o|playground|academia|quadra|brinquedoteca|biciclet|pet place|coworking|gourmet|sauna|piscina (adulto|infantil|aquecida)|condom[ií]nio/i;

const plain = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const text = (value: unknown, max = 500) => String(value ?? '').trim().slice(0, max);
const positive = (value: unknown) => { const n = Number(value); return value !== null && value !== '' && Number.isFinite(n) && n > 0 ? n : null; };
const count = (value: unknown) => { const n = Number(value); return value !== null && value !== undefined && value !== '' && Number.isInteger(n) && n >= 0 && n <= 1000 ? n : null; };
const yes = (value: unknown) => (value === true ? 'sim' : 'informar');

// Muitas descrições chegam do CRM sem as quebras de linha ("1 suíte67 m²", "cobertaINFRAESTRUTURAPortaria").
// Recupera as quebras nos pontos em que duas palavras ficaram coladas.
const KEEP_JOINED = /WhatsApp|YouTube|iPhone|iPad|PlayStation|AirBnb|AirBnB|LinkedIn|McDonald|kWh|mAh/g;
export function tidyDescription(value: unknown) {
  const kept: string[] = [];
  return text(value, 10000)
    .replace(/<\s*(br|\/p|\/div|\/li)\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/\r\n?/g, '\n')
    .replace(KEEP_JOINED, m => { kept.push(m); return `\u0000${kept.length - 1}\u0000`; })
    .replace(/([a-zà-ÿ])([A-ZÀ-Ý])/g, '$1\n$2')
    .replace(/([A-ZÀ-Ý]{3,})([A-ZÀ-Ý][a-zà-ÿ]{2,})/g, '$1\n$2')
    .replace(/([a-zà-ÿ]{3,})(\d)/g, '$1\n$2')
    .replace(/([!?;,])([A-Za-zÀ-ÿ])/g, '$1 $2').replace(/([a-zà-ÿ\d][.:])([A-ZÀ-Ý])/g, '$1 $2')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)])
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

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
  // Empreendimentos e lançamentos costumam vir sem valor de venda, só com a faixa de preços.
  const from = purpose === 'locacao' || positive(item.valor_venda) ? null : positive(item.emp_fields?.emp_preco_min);
  const salePrice = purpose === 'locacao' ? null : positive(item.valor_venda) ?? from;
  const rentPrice = purpose === 'venda' ? null : positive(item.valor_aluguel);
  const traits = [...new Set((Array.isArray(item.caracteristicas) ? item.caracteristicas : []).map((c: unknown) => text(c, 80)).filter(Boolean))].slice(0, 60) as string[];
  const iptu = positive(item.valor_iptu);
  const title = text(item.titulo, 300) || `${type} ${purpose === 'venda' ? 'à venda' : purpose === 'locacao' ? 'para alugar' : 'à venda e locação'}${neighborhood ? ', ' + neighborhood : ''}${city ? ', ' + city : ''}`;
  return {
    id: code, code, source: 'arbo', title, type, subtype: text(item.tipo_imovel, 80),
    mode: purpose === 'ambos' ? 'venda' : purpose, modes: purpose === 'ambos' ? ['venda', 'locacao'] : [purpose],
    city, state: text(item.end_estado, 2).toUpperCase(), neighborhood, condominium: text(item.end_condominio, 160),
    price: purpose === 'locacao' ? rentPrice : salePrice, salePrice, rentPrice, priceFrom: from !== null,
    area: positive(item.area_privativa) ?? positive(item.area_total), areaKind: positive(item.area_privativa) ? 'privativa' : 'total',
    areaTotal: positive(item.area_privativa) ? positive(item.area_total) : null, areaBuilt: null, frontage: null, depth: null,
    rooms: count(item.qtd_quartos), suites: count(item.qtd_suites), baths: count(item.qtd_banheiro), parking: count(item.qtd_vagas), coveredParking: null, floor: '',
    cond: positive(item.valor_condominio), iptu, iptuPeriod: iptu === null ? 'consultar' : 'informado', otherFees: null,
    features: traits.filter(t => !CONDO_HINTS.test(t)), condoFeatures: traits.filter(t => CONDO_HINTS.test(t)),
    furnished: yes(item.mobiliado), financing: yes(item.financiamento), exchange: yes(item.permuta),
    description: tidyDescription(item.descricao),
    images: photos.map(f => f.full), thumbs: photos.map(f => f.thumb || f.full), imageCaptions: photos.map(() => ''),
    videoUrl: safeHttps(item.url_video), tourUrl: safeHttps(item.url_tour), url: '',
    // Rua, número, coordenadas, corretor e proprietário nunca são divulgados.
    address: '', updatedAt: text(item.updated_at, 40),
  };
}

const SUMMARY_FIELDS = ['id', 'code', 'source', 'title', 'type', 'mode', 'modes', 'city', 'state', 'neighborhood', 'condominium', 'price', 'salePrice', 'rentPrice', 'priceFrom', 'area', 'rooms', 'suites', 'baths', 'parking'] as const;
/** Versão enxuta para a listagem: sem descrição nem galeria. A ficha completa é buscada ao abrir o imóvel. */
export function arboSummary(p: any) {
  const s: any = { partial: true };
  for (const key of SUMMARY_FIELDS) s[key] = p[key];
  // Na listagem basta a miniatura da capa (endereço curto); a galeria vem na ficha.
  s.images = p.thumbs.slice(0, 1); if (p.images[0] && p.images[0] !== s.images[0]) s.cover = p.images[0]; s.imageCaptions = p.imageCaptions.slice(0, 1);
  return s;
}

/** Busca todas as páginas de imóveis ativos e publicados da imobiliária dona do token. */
export async function fetchArboCatalog(env: any, fetcher: typeof fetch = fetch) {
  const token = String(env.ARBO_API_TOKEN || '').trim();
  const base = String(env.ARBO_API_URL || ARBO_BASE_URL).replace(/\/+$/, '');
  const search = encodeURIComponent(JSON.stringify({ ativo: true, publicado: true }));
  const seen = new Map<string, NonNullable<ReturnType<typeof arboToPublic>>>();
  const load = async (page: number) => {
    const response = await fetcher(`${base}/imoveis?page=${page}&perPage=${PER_PAGE}&search=${search}`, { headers: { Authorization: token, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error('arbo_http_' + response.status);
    const body: any = await response.json();
    if (!Array.isArray(body?.data)) throw new Error('arbo_format');
    return body;
  };
  const first = await load(1);
  const pages = [first];
  const last = Math.min(Number(first.lastPage) || 1, MAX_PAGES);
  for (let next = 2; next <= last; next += PARALLEL_PAGES) {
    const group = Array.from({ length: Math.min(PARALLEL_PAGES, last - next + 1) }, (_, i) => load(next + i));
    pages.push(...(await Promise.all(group)));
  }
  for (const body of pages) for (const item of body.data) { const p = arboToPublic(item); if (p) seen.set(p.id, p); }
  return [...seen.values()];
}

let lastAttempt = 0;
let running: Promise<number> | null = null;
export function resetArboThrottle() { lastAttempt = 0; running = null; }

async function snapshotInfo(env: any) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS total, MAX(synced_at) AS synced_at FROM arbo_properties').first();
  return { total: Number(row?.total) || 0, syncedAt: row?.synced_at ? Date.parse(row.synced_at) : 0, syncedAtText: row?.synced_at || null };
}

async function writeSnapshot(env: any, items: any[]) {
  // Grava a nova leva por cima e só depois remove o que saiu do CRM: quem consulta no meio nunca vê o catálogo vazio.
  const now = new Date().toISOString();
  const rows = items.map((p, i) => env.DB.prepare('INSERT OR REPLACE INTO arbo_properties (code,position,summary,data,synced_at) VALUES (?,?,?,?,?)').bind(p.code, i, JSON.stringify(arboSummary(p)), JSON.stringify(p), now));
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
    const chunk = rows.slice(i, i + WRITE_CHUNK);
    if (typeof env.DB.batch === 'function') await env.DB.batch(chunk); else for (const s of chunk) await s.run();
  }
  await env.DB.prepare('DELETE FROM arbo_properties WHERE synced_at<>?').bind(now).run();
}

/** Lê a Arbo e substitui a cópia local. Chamadas simultâneas compartilham a mesma sincronização. */
export function syncArbo(env: any, fetcher?: typeof fetch) {
  lastAttempt = Date.now();
  return running ??= (async () => {
    try {
      const items = await fetchArboCatalog(env, fetcher);
      // Uma resposta vazia não apaga um catálogo existente: pode ser falha momentânea da Arbo.
      if (!items.length && (await snapshotInfo(env)).total) throw new Error('arbo_empty');
      await writeSnapshot(env, items);
      return items.length;
    } finally { running = null; }
  })();
}

export async function arboStatus(env: any) {
  const info = await snapshotInfo(env);
  return { configured: configured(env), total: info.total, syncedAt: info.syncedAtText };
}

/**
 * Garante que existe uma cópia local utilizável e a mantém atualizada.
 * - Cópia recente: usa direto.
 * - Cópia vencida: usa a existente e atualiza em segundo plano (background), sem atrasar o visitante.
 * - Sem cópia: sincroniza na hora (só na primeira vez).
 * Retorna false quando a integração não está configurada ou ainda não há nenhuma cópia.
 */
export async function arboReady(env: any, background?: (work: Promise<unknown>) => void) {
  if (!configured(env) || !env.DB) return false;
  const ttl = (Number(env.ARBO_CACHE_MINUTES) || DEFAULT_TTL_MINUTES) * 60_000;
  const info = await snapshotInfo(env);
  if (info.syncedAt && Date.now() - info.syncedAt < ttl) return true;
  if (Date.now() - lastAttempt < RETRY_AFTER_FAILURE_MS && !running) return info.total > 0;
  const work = syncArbo(env).catch(error => { console.error('Arbo:', error instanceof Error ? error.message : 'unknown'); return 0; });
  if (info.total > 0 && background) { background(work); return true; }
  await work;
  return (await snapshotInfo(env)).total > 0;
}

export async function arboList(env: any) {
  const { results } = await env.DB.prepare('SELECT summary FROM arbo_properties ORDER BY position').all();
  return results.map((r: any) => JSON.parse(r.summary));
}

export async function arboDetail(env: any, code: string) {
  const row = await env.DB.prepare('SELECT data FROM arbo_properties WHERE code=?').bind(code).first();
  return row ? JSON.parse(row.data) : null;
}
