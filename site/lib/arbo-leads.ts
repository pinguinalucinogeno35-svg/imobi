// Envio de contatos do site como lead para o CRM Arbo / Superlógica Imobi.
// Documentação: https://imobiliarias.superlogica.com/hc/pt-br/articles/41461644285335
// O token é o de uma integração do tipo "Zapier" criada no CRM e fica só no servidor (ARBO_LEADS_TOKEN).
// O site apenas repassa o contato: nada é gravado no banco.
export const ARBO_LEADS_URL = 'https://sr3qgnognj.execute-api.sa-east-1.amazonaws.com/production/cliente';
const TIMES = ['Manhã', 'Tarde', 'Noite', 'Qualquer horário'];
const CHANNELS = ['WhatsApp', 'Ligação', 'E-mail'];
const DEALS = ['Comprar', 'Alugar', 'Investir', 'Vender ou anunciar meu imóvel'];
const MAX_PER_WINDOW = 5, WINDOW_MS = 10 * 60_000;

const clean = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const oneLine = (value: unknown, max: number) => clean(value, max).replace(/\s+/g, ' ');

export function leadsConfigured(env: any) { return !!String(env?.ARBO_LEADS_TOKEN || '').trim(); }

/** Confere e normaliza o que veio do formulário. Retorna os campos com problema em `errors`. */
export function parseLead(input: any) {
  const errors: Record<string, string> = {};
  const name = oneLine(input?.name, 80), email = oneLine(input?.email, 120).toLowerCase();
  const digits = String(input?.phone ?? '').replace(/\D/g, '').slice(0, 15);
  const time = oneLine(input?.time, 40), channel = oneLine(input?.channel, 40), deal = oneLine(input?.deal, 40);
  if (name.length < 2) errors.name = 'Informe seu nome.';
  if (digits.length < 10) errors.phone = 'Informe o telefone com DDD.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Informe um e-mail válido.';
  if (!TIMES.includes(time)) errors.time = 'Escolha o melhor horário.';
  if (!CHANNELS.includes(channel)) errors.channel = 'Escolha o meio de contato.';
  if (deal && !DEALS.includes(deal)) errors.deal = 'Opção inválida.';
  if (input?.consent !== true) errors.consent = 'É preciso autorizar o contato.';
  const code = oneLine(input?.code, 60).toUpperCase().replace(/[^A-Z0-9_.-]/g, '');
  return { errors, lead: { name, phone: digits, email, time, channel, deal, message: clean(input?.message, 600), code } };
}

/** Monta o corpo no formato que o CRM espera. */
export function leadPayload(lead: ReturnType<typeof parseLead>['lead'], origin: string) {
  const notes = [`Melhor horário para contato: ${lead.time}`, `Meio de contato ideal: ${lead.channel}`, lead.deal && `Negócio que procura: ${lead.deal}`, lead.message && `Mensagem: ${lead.message}`].filter(Boolean).join('\n');
  return { ...(lead.code ? { codigo_anuncio: lead.code } : {}), cliente: lead.name, telefone: lead.phone, email: lead.email, midia: `Site Torre (${origin})`, comentarioLead: notes, forcewhatsapp: true };
}

// Freio simples contra envio em massa. Vale por instância do servidor; não substitui a moderação do CRM.
const recent = new Map<string, number[]>();
export function resetLeadLimit() { recent.clear(); }
function allowed(key: string) {
  const now = Date.now(), list = (recent.get(key) || []).filter(t => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) { recent.set(key, list); return false; }
  list.push(now); recent.set(key, list);
  if (recent.size > 5000) recent.clear();
  return true;
}

export async function sendLead(env: any, input: any, origin: string, visitor: string, fetcher: typeof fetch = fetch) {
  if (!leadsConfigured(env)) return { status: 503, body: { error: 'Envio ao CRM indisponível.', fallback: true } };
  // Campo-armadilha preenchido só por robôs: responde como sucesso e descarta.
  if (clean(input?.website, 10)) return { status: 200, body: { ok: true } };
  const { errors, lead } = parseLead(input);
  if (Object.keys(errors).length) return { status: 422, body: { error: 'Revise os campos indicados.', fields: errors } };
  if (!allowed(visitor)) return { status: 429, body: { error: 'Muitos envios em pouco tempo. Tente de novo em alguns minutos.', fallback: true } };
  try {
    const response = await fetcher(String(env.ARBO_LEADS_URL || ARBO_LEADS_URL), {
      method: 'POST', headers: { Authorization: String(env.ARBO_LEADS_TOKEN).trim(), Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(leadPayload(lead, origin)), signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) { console.error('Arbo leads: http_' + response.status); return { status: 502, body: { error: 'Não foi possível registrar seu contato agora.', fallback: true } }; }
    return { status: 200, body: { ok: true } };
  } catch (error) {
    console.error('Arbo leads:', error instanceof Error ? error.name : 'unknown');
    return { status: 502, body: { error: 'Não foi possível registrar seu contato agora.', fallback: true } };
  }
}
