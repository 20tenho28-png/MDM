/* Ligação ao programa de faturação (TOConline), tarefa 2.1 do PLANO-IMPLEMENTACAO.md.
 *
 * Módulo puro: nada de Deno nem de Node. O fetch, o relógio, a espera e os armazéns (tokens e chaves de idempotência)
 * entram por parâmetro, para os testes correrem no Node com respostas simuladas (website/tests/faturacao). O index.ts
 * é só a ponte para o Deno.serve do Supabase.
 *
 * O que faz:
 * - acesso OAuth2 com renovação: renova antes de expirar (margem de 60 s) e, num 401, renova uma vez e repete; um
 *   segundo 401 dá o erro «credenciais». Os tokens ficam na tabela faturacao_ligacao (faturacao.sql), que só a chave de
 *   serviço lê; o primeiro refresh token vem do segredo TOCONLINE_REFRESH_TOKEN;
 * - cliente: procura pelo NIF e só cria se não existir;
 * - fatura e fatura de adiantamento, número e ligação do PDF, recibo;
 * - erros do TOConline numa mensagem curta em português e num código: sem_rede, credenciais, recusado, desconhecido;
 * - repetições com recuo só para 429 e 5xx (e falhas de rede nas leituras). Num pedido que cria um documento fiscal,
 *   só 429 e 503 se repetem: um 500 ou uma falha de rede a meio podem ter criado o documento;
 * - chave de idempotência por pedido (faturacao_pedidos): um «Faturar» repetido com a mesma chave devolve o mesmo
 *   documento em vez de criar outro. Se a criação ficou a meio sem resposta, a chave fica presa e pede-se para
 *   confirmar no TOConline antes de tentar de novo.
 *
 * Configuração só do ambiente (TOCONLINE_API_URL, TOCONLINE_TOKEN_URL, TOCONLINE_CLIENT_ID, FATURACAO_ORIGEM) e
 * credenciais só dos segredos do Supabase (TOCONLINE_CLIENT_SECRET, TOCONLINE_REFRESH_TOKEN). Nada disto está aqui.
 */

export type Codigo = 'sem_rede' | 'credenciais' | 'recusado' | 'desconhecido';

export class ErroFaturacao extends Error {
  codigo: Codigo;
  estado: number | null;
  // true quando um pedido que cria pode ter chegado ao TOConline sem se saber o resultado (rede, 5xx a meio).
  incerto: boolean;
  constructor(codigo: Codigo, mensagem: string, estado: number | null = null, incerto = false) {
    super(mensagem);
    this.name = 'ErroFaturacao';
    this.codigo = codigo;
    this.estado = estado;
    this.incerto = incerto;
  }
}

// semente: resumo (SHA-256) do refresh token inicial dos segredos que deu origem a estes tokens; se o segredo mudar
// (nova autorização), a função recomeça por ele.
export interface Tokens { access_token: string; refresh_token: string; expira_em: number; semente?: string | null }
export interface ArmazemTokens { ler(): Promise<Tokens | null>; gravar(t: Tokens): Promise<void> }
export interface Reserva { novo: boolean; acao: string; estado: 'em_curso' | 'feito'; resultado: unknown }
export interface ArmazemIdempotencia {
  reservar(chave: string, acao: string): Promise<Reserva>;
  concluir(chave: string, resultado: unknown): Promise<void>;
  libertar(chave: string): Promise<void>;
}
export interface Config { apiUrl: string; tokenUrl: string; clientId: string; clientSecret: string; refreshInicial?: string }
export interface Deps {
  fetch: typeof fetch;
  agora: () => number;
  dormir: (ms: number) => Promise<void>;
  tokens: ArmazemTokens;
  idempotencia: ArmazemIdempotencia;
}
export interface Cliente { nif: string; nome: string; morada?: string; codigo_postal?: string; localidade?: string; email?: string; telefone?: string }
export interface Linha { descricao: string; quantidade: number; preco_unitario: number; taxa_iva: number }
export type TipoDocumento = 'fatura' | 'fatura_adiantamento';
export interface PedidoFatura { chave: string; tipo: TipoDocumento; cliente: Cliente; linhas: Linha[]; data?: string; notas?: string }
export interface PedidoRecibo { chave: string; documento_id: string; valor: number; data?: string; meio?: string }
export interface Documento { id: string; numero: string | null; pdf: string | null; repetido?: boolean }

/* ===================================================================================================================
 * ADAPTADOR DO TOCONLINE: caminhos e formas dos pedidos e das respostas.
 * Tudo o que depende da API verdadeira está aqui e só aqui: por confirmar na tarefa 1.4 (a documentação em
 * api-docs.toconline.pt não foi lida; isto segue o que se sabe da API, JSON:API nos clientes e /api/v1 nos documentos).
 * O resto do módulo só usa estas funções.
 * =================================================================================================================== */
const ADAPTADOR = {
  // por confirmar na tarefa 1.4: renovação OAuth2 com o client id e o segredo em Basic.
  pedidoRenovacao(cfg: Config, refresh: string) {
    return {
      headers: { authorization: 'Basic ' + btoa(`${cfg.clientId}:${cfg.clientSecret}`), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }).toString(),
    };
  },
  // por confirmar na tarefa 1.4
  lerRenovacao(j: any): { access_token: string; refresh_token?: string; expires_in: number } {
    return { access_token: j.access_token, refresh_token: j.refresh_token, expires_in: Math.min(Math.max(Number.isFinite(Number(j.expires_in)) ? Number(j.expires_in) : 3600, 60), 86400) };
  },
  // por confirmar na tarefa 1.4: procurar cliente pelo NIF.
  procurarCliente: (nif: string) => `/api/customers?filter[tax_registration_number]=${encodeURIComponent(nif)}`,
  lerClientes: (j: any): string[] => (Array.isArray(j?.data) ? j.data.map((c: any) => String(c.id)) : []),
  // por confirmar na tarefa 1.4: criar cliente.
  criarCliente: '/api/customers',
  corpoCliente(c: Cliente) {
    return {
      data: {
        type: 'customers',
        attributes: {
          tax_registration_number: c.nif, business_name: c.nome, address_detail: c.morada ?? null, postcode: c.codigo_postal ?? null,
          city: c.localidade ?? null, email: c.email ?? null, phone_number: c.telefone ?? null, country_iso_alpha_2: 'PT',
        },
      },
    };
  },
  lerClienteCriado: (j: any): string | null => idOuNulo(j?.data?.id ?? j?.id),
  // por confirmar na tarefa 1.4: documento de venda. A fatura de adiantamento sai como FT com a nota de adiantamento;
  // falta confirmar se o TOConline tem um campo próprio para o adiantamento.
  criarDocumento: '/api/v1/commercial_sales_documents',
  // A marca do adiantamento é a nota a começar por «Adiantamento» (por confirmar na tarefa 1.4).
  corpoDocumento(p: PedidoFatura, clienteId: string, hoje: string) {
    return {
      document_type: 'FT',
      date: p.data ?? hoje,
      customer_id: clienteId,
      notes: p.tipo === 'fatura_adiantamento' ? ['Adiantamento', p.notas].filter(Boolean).join('. ') : (p.notas ?? null),
      lines: p.linhas.map((l) => ({ item_type: 'Service', description: l.descricao, quantity: l.quantidade, unit_price: l.preco_unitario, tax_percentage: l.taxa_iva })),
    };
  },
  lerDocumento: (j: any) => ({ id: idOuNulo(j?.id ?? j?.data?.id), numero: (j?.document_no ?? j?.data?.attributes?.document_no ?? null) as string | null }),
  documento: (id: string) => `/api/v1/commercial_sales_documents/${encodeURIComponent(id)}`,
  // por confirmar na tarefa 1.4: ligação para o PDF.
  pdf: (id: string) => `/api/url_for_print/${encodeURIComponent(id)}?filter[type]=Document`,
  lerPdf: (j: any): string | null => j?.data?.attributes?.url ?? j?.url ?? null,
  // por confirmar na tarefa 1.4: recibo de um documento.
  criarRecibo: '/api/v1/commercial_sales_receipts',
  corpoRecibo(p: PedidoRecibo, hoje: string) {
    return { date: p.data ?? hoje, payment_mechanism: p.meio ?? 'TB', lines: [{ receivable_id: p.documento_id, settled_amount: p.valor }] };
  },
  // por confirmar na tarefa 1.4: a explicação de um erro (JSON:API ou OAuth2).
  lerErro(j: any): string {
    const e = Array.isArray(j?.errors) ? j.errors[0] : null;
    return String(e?.detail ?? e?.title ?? j?.error_description ?? j?.message ?? j?.error ?? '').trim();
  },
};
/* ============================================ FIM DO ADAPTADOR ============================================ */

// Identificadores do TOConline que entram em caminhos: só letras, algarismos, hífen e sublinhado (nada de «..» nem «/»).
const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/;
export const idValido = (id: unknown): boolean => typeof id === 'string' && ID_VALIDO.test(id);
function idOuNulo(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  // Só texto ou inteiro não negativo: true, listas ou objetos não são um identificador.
  if (typeof v !== 'string' && !(typeof v === 'number' && Number.isSafeInteger(v) && v >= 0)) return null;
  const s = String(v);
  return ID_VALIDO.test(s) ? s : null;
}

// Data de hoje em Lisboa (AAAA-MM-DD): é a data que vai na fatura.
export function dataLisboa(ms: number): string {
  const partes = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const v = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return `${v('year')}-${v('month')}-${v('day')}`;
}

async function resumo(texto: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
}

const ESPERAS_RENOVACAO_MS = [250, 500, 1000];
const MARGEM_MS = 60_000;
const RECUOS_MS = [500, 1000, 2000];
const TETO_ESPERA_MS = 10_000;
const LIMITE_MS = 20_000;

const MENSAGENS: Record<Codigo, string> = {
  sem_rede: 'Sem ligação ao TOConline. Tente outra vez daqui a pouco.',
  credenciais: 'A ligação ao TOConline não está autorizada (acesso expirado ou revogado). Peça ao chefe para a autorizar de novo.',
  recusado: 'O TOConline recusou o pedido.',
  desconhecido: 'O TOConline respondeu com um erro. Tente outra vez mais tarde.',
};

const curto = (s: string, n = 160) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
async function lerJson(r: Response): Promise<any> {
  const t = await r.text();
  if (!t) return null;
  try { return JSON.parse(t); } catch { return { message: t }; }
}
function comLimite(): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(LIMITE_MS) : undefined;
}

// O que se pode repetir: leituras em 429 e 5xx; pedidos que criam só em 429 e 503 (o servidor não chegou a tratar).
function repete(cria: boolean, estado: number): boolean {
  if (estado === 429) return true;
  if (estado >= 500) return cria ? estado === 503 : true;
  return false;
}

export function criaFaturacao(cfg: Config, deps: Deps) {
  const { agora, dormir, tokens, idempotencia } = deps;
  const hoje = () => dataLisboa(agora());
  const incerto = (estado: number | null = null) => new ErroFaturacao('desconhecido',
    'O TOConline não confirmou o documento. Confirme no TOConline se foi criado antes de tentar outra vez.', estado, true);

  // Renova o acesso. «daSemente»: começar pelo refresh token inicial dos segredos (primeira vez, ou nova autorização).
  // Na renovação ainda nada foi criado no TOConline: um erro inesperado (segredo com caracteres inválidos, resposta
  // estranha, base de dados) é um erro certo de credenciais, e a chave do pedido pode ser libertada.
  async function renova(atual: Tokens | null, daSemente: boolean): Promise<Tokens> {
    try { return await renovaSemRede(atual, daSemente); }
    catch (e) {
      if (e instanceof ErroFaturacao) throw e;
      console.error('faturacao: erro inesperado a renovar o acesso', e);
      throw new ErroFaturacao('credenciais', MENSAGENS.credenciais, null, false);
    }
  }
  async function renovaSemRede(atual: Tokens | null, daSemente: boolean): Promise<Tokens> {
    const refresh = daSemente ? cfg.refreshInicial : atual?.refresh_token || cfg.refreshInicial;
    if (!refresh) throw new ErroFaturacao('credenciais', 'Falta autorizar a ligação ao TOConline (segredo TOCONLINE_REFRESH_TOKEN).');
    const semente = daSemente || !atual ? (cfg.refreshInicial ? await resumo(cfg.refreshInicial) : null) : (atual.semente ?? null);
    const p = ADAPTADOR.pedidoRenovacao(cfg, refresh);
    const r = await chama(cfg.tokenUrl, { method: 'POST', headers: p.headers, body: p.body }, false);
    if (!r.ok) {
      // Outro pedido pode estar a renovar ao mesmo tempo (o refresh token muda a cada renovação): espera um pouco pelos
      // tokens que ele grava antes de dar a ligação por perdida.
      for (let i = 0; i <= ESPERAS_RENOVACAO_MS.length; i++) {
        const outro = await tokens.ler();
        if (outro && outro.access_token !== atual?.access_token && outro.expira_em - agora() > MARGEM_MS) return outro;
        if (i < ESPERAS_RENOVACAO_MS.length) await dormir(ESPERAS_RENOVACAO_MS[i]);
      }
      if (r.status === 400 || r.status === 401 || r.status === 403) throw new ErroFaturacao('credenciais', MENSAGENS.credenciais, r.status);
      let j: any = null;
      try { j = await lerJson(r); } catch { /* sem corpo */ }
      throw erroDe(r.status, j);
    }
    let j;
    try { j = ADAPTADOR.lerRenovacao(await lerJson(r)); } catch { throw new ErroFaturacao('sem_rede', MENSAGENS.sem_rede); }
    if (!j.access_token) throw new ErroFaturacao('credenciais', MENSAGENS.credenciais, r.status);
    const novo: Tokens = { access_token: j.access_token, refresh_token: j.refresh_token || refresh, expira_em: agora() + j.expires_in * 1000, semente };
    await tokens.gravar(novo);
    return novo;
  }

  async function acesso(forcar = false): Promise<string> {
    const t = await tokens.ler();
    // Segredo novo (nova autorização no TOConline): recomeça por ele. Sem semente guardada não se sabe, e fica o que há.
    if (t && t.semente && cfg.refreshInicial && t.semente !== (await resumo(cfg.refreshInicial))) return (await renova(t, true)).access_token;
    if (!forcar && t && t.expira_em - agora() > MARGEM_MS) return t.access_token;
    return (await renova(t, !t)).access_token;
  }

  // Um pedido HTTP com as repetições. Devolve a resposta (de qualquer estado); falha de rede esgotada dá sem_rede.
  async function chama(url: string, init: RequestInit, cria: boolean): Promise<Response> {
    for (let tentativa = 0; ; tentativa++) {
      let r: Response;
      try {
        r = await deps.fetch(url, { ...init, signal: comLimite() });
      } catch {
        if (cria || tentativa >= RECUOS_MS.length) throw new ErroFaturacao('sem_rede', MENSAGENS.sem_rede, null, cria);
        await dormir(RECUOS_MS[tentativa]);
        continue;
      }
      if (!repete(cria, r.status) || tentativa >= RECUOS_MS.length) return r;
      const pedido = Number(r.headers.get('retry-after'));
      await dormir(Number.isFinite(pedido) && pedido > 0 ? Math.min(pedido * 1000, TETO_ESPERA_MS) : RECUOS_MS[tentativa]);
    }
  }

  function erroDe(estado: number, j: any): ErroFaturacao {
    if (estado === 401 || estado === 403) return new ErroFaturacao('credenciais', MENSAGENS.credenciais, estado);
    if (estado >= 400 && estado < 500 && estado !== 429) {
      const porque = ADAPTADOR.lerErro(j);
      return new ErroFaturacao('recusado', porque ? `O TOConline recusou o pedido: ${curto(porque)}` : MENSAGENS.recusado, estado);
    }
    return new ErroFaturacao('desconhecido', `${MENSAGENS.desconhecido} (${estado})`, estado);
  }

  // Pedido à API com o acesso: renova antes de expirar e, num 401, renova uma vez e repete.
  async function api(metodo: string, caminho: string, corpo?: unknown, cria = false): Promise<any> {
    let renovou = false;
    for (;;) {
      const at = await acesso(renovou);
      const r = await chama(cfg.apiUrl + caminho, {
        method: metodo,
        headers: { authorization: 'Bearer ' + at, accept: 'application/json', ...(corpo ? { 'content-type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
      }, cria);
      if (r.status === 401 && !renovou) { renovou = true; continue; }
      let j: any;
      try {
        j = await lerJson(r);
      } catch {
        // A ligação caiu a meio do corpo: num pedido que cria, o documento pode ter ficado criado.
        throw new ErroFaturacao('sem_rede', MENSAGENS.sem_rede, r.status, cria && (r.ok || (r.status >= 500 && r.status !== 503)));
      }
      if (!r.ok) {
        const e = erroDe(r.status, j);
        e.incerto = cria && r.status >= 500 && r.status !== 503;
        throw e;
      }
      return j;
    }
  }

  async function encontrarOuCriarCliente(c: Cliente): Promise<{ id: string; criado: boolean }> {
    const nif = String(c.nif || '').replace(/\s+/g, '');
    if (!nif) throw new ErroFaturacao('recusado', 'O cliente não tem NIF.');
    const procura = async () => ADAPTADOR.lerClientes(await api('GET', ADAPTADOR.procurarCliente(nif)));
    const ids = await procura();
    if (ids.length) return { id: ids[0], criado: false };
    // Criar um cliente é uma criação: não se repete às cegas. Se ficar a dúvida, volta a procurar pelo NIF; uma nova
    // tentativa também começa por procurar, por isso a dúvida aqui nunca prende a chave da fatura.
    let erro: ErroFaturacao;
    try {
      const id = ADAPTADOR.lerClienteCriado(await api('POST', ADAPTADOR.criarCliente, ADAPTADOR.corpoCliente({ ...c, nif }), true));
      if (id) return { id, criado: true };
      erro = incerto();
    } catch (e) {
      if (!(e instanceof ErroFaturacao && e.incerto)) throw e;
      erro = e;
    }
    let depois: string[] = [];
    try { depois = await procura(); } catch { /* fica o erro da criação */ }
    if (depois.length) return { id: depois[0], criado: true };
    erro.incerto = false;
    throw erro;
  }

  async function pdfDe(id: string): Promise<string | null> {
    try { return ADAPTADOR.lerPdf(await api('GET', ADAPTADOR.pdf(id))); } catch { return null; }
  }

  async function obterDocumento(id: string): Promise<Documento> {
    if (!idValido(id)) throw new ErroFaturacao('recusado', 'Identificador de documento inválido.');
    const d = ADAPTADOR.lerDocumento(await api('GET', ADAPTADOR.documento(id)));
    if (!d.id) throw new ErroFaturacao('desconhecido', 'O TOConline não devolveu o documento.');
    return { id: d.id, numero: d.numero, pdf: await pdfDe(d.id) };
  }

  /* A chave de idempotência à volta de um pedido que cria um documento. «criar» devolve o resultado logo que o
     TOConline confirma a criação (isso fica guardado antes de mais nada); «completar» junta o resto (PDF), e uma falha
     aí já não liberta a chave. */
  async function comChave<T extends object>(chave: string, acao: string, criar: () => Promise<T>, completar: (r: T) => Promise<T>): Promise<T & { repetido?: boolean; aviso?: string }> {
    if (!chave || typeof chave !== 'string') throw new ErroFaturacao('recusado', 'Falta a chave do pedido.');
    const reserva = await idempotencia.reservar(chave, acao);
    if (!reserva.novo) {
      if (reserva.acao !== acao) throw new ErroFaturacao('recusado', 'Esta chave de pedido já foi usada noutra operação.');
      if (reserva.estado === 'feito') return { ...(reserva.resultado as T), repetido: true };
      throw new ErroFaturacao('recusado', 'Este pedido ficou a meio ou ainda está a correr. Confirme no TOConline se o documento foi criado antes de tentar outra vez.');
    }
    let feito: T;
    try {
      feito = await criar();
    } catch (e) {
      // Só um erro conhecido e certo (recusa clara, ou falha antes de criar) liberta a chave. Sem resposta clara a meio
      // da criação, ou com um erro inesperado, o documento pode ter ficado criado: a chave fica presa.
      if (e instanceof ErroFaturacao && !e.incerto) {
        try { await idempotencia.libertar(chave); } catch (le) { console.error('faturacao: não foi possível libertar a chave', chave, le); }
      }
      throw e;
    }
    const aviso = 'Documento criado no TOConline, mas não ficou registado localmente. Não volte a faturar: confirme no TOConline.';
    let registado = true;
    try { await idempotencia.concluir(chave, feito); } catch (e) { registado = false; console.error('faturacao: documento criado mas a chave não ficou gravada', chave, feito, e); }
    const completo = await completar(feito);
    if (registado && completo !== feito) {
      try { await idempotencia.concluir(chave, completo); } catch (e) { console.error('faturacao: não foi possível juntar o PDF à chave', chave, e); }
    }
    return registado ? completo : { ...completo, aviso };
  }

  async function criarFatura(p: PedidoFatura): Promise<Documento> {
    const invalido = pedidoFaturaInvalido(p);
    if (invalido) throw new ErroFaturacao('recusado', invalido);
    const acao = p.tipo === 'fatura_adiantamento' ? 'criar_fatura_adiantamento' : 'criar_fatura';
    return comChave<Documento>(p.chave, acao, async () => {
      const cliente = await encontrarOuCriarCliente(p.cliente);
      const d = ADAPTADOR.lerDocumento(await api('POST', ADAPTADOR.criarDocumento, ADAPTADOR.corpoDocumento(p, cliente.id, hoje()), true));
      if (!d.id) throw incerto();
      return { id: d.id, numero: d.numero, pdf: null };
    }, async (d) => {
      let numero = d.numero;
      if (!numero) { try { numero = ADAPTADOR.lerDocumento(await api('GET', ADAPTADOR.documento(d.id))).numero; } catch { /* fica sem número */ } }
      return { ...d, numero, pdf: await pdfDe(d.id) };
    });
  }

  async function registarRecibo(p: PedidoRecibo): Promise<{ id: string; numero: string | null; repetido?: boolean; aviso?: string }> {
    if (!idValido(p.documento_id) || !(Number(p.valor) > 0)) throw new ErroFaturacao('recusado', 'O recibo precisa do documento e de um valor.');
    return comChave(p.chave, 'registar_recibo', async () => {
      const d = ADAPTADOR.lerDocumento(await api('POST', ADAPTADOR.criarRecibo, ADAPTADOR.corpoRecibo(p, hoje()), true));
      if (!d.id) throw incerto();
      return { id: d.id, numero: d.numero };
    }, async (r) => r);
  }

  return { encontrarOuCriarCliente, criarFatura, obterDocumento, registarRecibo };
}

/* ---------------------------------- armazéns no Supabase (PostgREST, chave de serviço) ---------------------------------- */

export function lojaSupabase(f: typeof fetch, supabaseUrl: string, chaveServico: string): { tokens: ArmazemTokens; idempotencia: ArmazemIdempotencia } {
  const base = supabaseUrl.replace(/\/+$/, '') + '/rest/v1/';
  const h = (prefer?: string) => ({ apikey: chaveServico, authorization: 'Bearer ' + chaveServico, 'content-type': 'application/json', ...(prefer ? { prefer } : {}) });
  async function pede(metodo: string, caminho: string, corpo?: unknown, prefer?: string): Promise<any> {
    let r: Response;
    try {
      r = await f(base + caminho, { method: metodo, headers: h(prefer), body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    } catch {
      throw new ErroFaturacao('sem_rede', 'Sem ligação à base de dados da faturação. Tente outra vez daqui a pouco.');
    }
    if (!r.ok) throw new ErroFaturacao('desconhecido', `Falhou a base de dados da faturação (${r.status}).`, r.status);
    try {
      return r.status === 204 ? null : await lerJson(r);
    } catch {
      throw new ErroFaturacao('sem_rede', 'Sem ligação à base de dados da faturação. Tente outra vez daqui a pouco.');
    }
  }
  const eq = (v: string) => 'eq.' + encodeURIComponent(v);

  const tokens: ArmazemTokens = {
    async ler() {
      const l = await pede('GET', 'faturacao_ligacao?id=eq.1&select=access_token,refresh_token,expira_em,semente');
      const t = Array.isArray(l) ? l[0] : null;
      return t && t.refresh_token
        ? { access_token: t.access_token || '', refresh_token: t.refresh_token, expira_em: t.expira_em ? Date.parse(t.expira_em) : 0, semente: t.semente ?? null }
        : null;
    },
    async gravar(t) {
      await pede('POST', 'faturacao_ligacao?on_conflict=id',
        { id: 1, access_token: t.access_token, refresh_token: t.refresh_token, expira_em: new Date(t.expira_em).toISOString(), semente: t.semente ?? null,
          atualizado_em: new Date().toISOString() },
        'resolution=merge-duplicates,return=minimal');
    },
  };

  const idempotencia: ArmazemIdempotencia = {
    async reservar(chave, acao) {
      const ins = await pede('POST', 'faturacao_pedidos?on_conflict=chave', { chave, acao, estado: 'em_curso' }, 'resolution=ignore-duplicates,return=representation');
      if (Array.isArray(ins) && ins.length) return { novo: true, acao, estado: 'em_curso', resultado: null };
      const l = await pede('GET', `faturacao_pedidos?chave=${eq(chave)}&select=acao,estado,resultado`);
      const x = Array.isArray(l) ? l[0] : null;
      if (!x) throw new ErroFaturacao('desconhecido', 'Não foi possível reservar a chave do pedido.');
      return { novo: false, acao: x.acao, estado: x.estado, resultado: x.resultado };
    },
    async concluir(chave, resultado) {
      await pede('PATCH', `faturacao_pedidos?chave=${eq(chave)}`, { estado: 'feito', resultado, atualizado_em: new Date().toISOString() }, 'return=minimal');
    },
    async libertar(chave) {
      await pede('DELETE', `faturacao_pedidos?chave=${eq(chave)}&estado=eq.em_curso`);
    },
  };
  return { tokens, idempotencia };
}

/* ---------------------------------------- validação dos pedidos ---------------------------------------- */

function clienteInvalido(c: any): string | null {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return 'Falta o cliente.';
  if (typeof c.nif !== 'string' || !/^\d{9}$/.test(c.nif.replace(/\s+/g, ''))) return 'O cliente não tem um NIF de 9 algarismos.';
  if (typeof c.nome !== 'string' || !c.nome.trim()) return 'O cliente não tem nome.';
  return null;
}

function pedidoFaturaInvalido(p: any): string | null {
  const c = clienteInvalido(p?.cliente);
  if (c) return c;
  if (!Array.isArray(p.linhas) || !p.linhas.length) return 'A fatura não tem linhas.';
  for (const l of p.linhas) {
    if (!l || typeof l.descricao !== 'string' || !l.descricao.trim()) return 'Há uma linha sem descrição.';
    if (![l.quantidade, l.preco_unitario, l.taxa_iva].every((n) => typeof n === 'number' && Number.isFinite(n))) return 'Há uma linha sem quantidade, preço ou IVA.';
  }
  return null;
}

/* -------------------------------------------- a função HTTP -------------------------------------------- */

type Ambiente = Record<string, string | undefined>;
export interface DepsFuncao { fetch: typeof fetch; agora: () => number; dormir: (ms: number) => Promise<void>; tokens?: ArmazemTokens; idempotencia?: ArmazemIdempotencia }

const ESTADO_HTTP: Record<Codigo, number> = { recusado: 422, credenciais: 502, sem_rede: 503, desconhecido: 502 };

function cabecalhos(env: Ambiente): Record<string, string> {
  const h: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'Origin',
  };
  if (env.FATURACAO_ORIGEM) h['access-control-allow-origin'] = env.FATURACAO_ORIGEM;
  return h;
}

/* Quem chama: só chefe e escritório (do_escritorio() de papeis.sql), confirmado na base de dados com o token de quem
   chama; o técnico recebe 403. Depois, uma de quatro ações:
   { acao: 'criar_fatura', chave, tipo: 'fatura' | 'fatura_adiantamento', cliente, linhas, data?, notas? }
   { acao: 'cliente', cliente }
   { acao: 'documento', id }
   { acao: 'recibo', chave, documento_id, valor, data?, meio? } */
export async function trata(req: Request, env: Ambiente, deps: DepsFuncao): Promise<Response> {
  const h = cabecalhos(env);
  const responde = (estado: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status: estado, headers: h });
  const falha = (estado: number, codigo: string, mensagem: string) => responde(estado, { ok: false, codigo, mensagem });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return falha(405, 'pedido_invalido', 'Só se aceita POST.');

  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+/i.test(auth)) return falha(401, 'sem_sessao', 'Entre no registo para faturar.');
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return falha(500, 'configuracao', 'Falta SUPABASE_URL ou SUPABASE_ANON_KEY no ambiente da função.');

  let autorizado: boolean;
  try {
    const r = await deps.fetch(env.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/rpc/do_escritorio', {
      method: 'POST', headers: { apikey: env.SUPABASE_ANON_KEY, authorization: auth, 'content-type': 'application/json' }, body: '{}',
    });
    if (r.status === 401) return falha(401, 'sem_sessao', 'A sessão expirou. Entre outra vez no registo.');
    if (!r.ok) return falha(502, 'desconhecido', 'Não foi possível confirmar o seu papel no registo.');
    autorizado = (await r.json()) === true;
  } catch {
    return falha(503, 'sem_rede', 'Não foi possível confirmar o seu papel no registo.');
  }
  if (!autorizado) return falha(403, 'sem_permissao', 'Só o chefe e o escritório podem faturar.');

  let corpo: any;
  try { corpo = await req.json(); } catch { return falha(400, 'pedido_invalido', 'O pedido não é JSON.'); }
  const acao = corpo?.acao;
  if (!['criar_fatura', 'cliente', 'documento', 'recibo'].includes(acao)) return falha(400, 'pedido_invalido', 'Ação desconhecida.');
  if ((acao === 'criar_fatura' || acao === 'recibo') && (typeof corpo.chave !== 'string' || corpo.chave.length < 8 || corpo.chave.length > 200)) {
    return falha(400, 'pedido_invalido', 'Falta a chave do pedido (entre 8 e 200 caracteres).');
  }

  if (acao === 'criar_fatura') {
    const invalido = pedidoFaturaInvalido(corpo);
    if (invalido) return falha(400, 'pedido_invalido', invalido);
  }
  if (acao === 'cliente' && clienteInvalido(corpo.cliente)) return falha(400, 'pedido_invalido', clienteInvalido(corpo.cliente) as string);
  if (acao === 'documento' && !idValido(corpo.id)) return falha(400, 'pedido_invalido', 'Identificador de documento inválido.');
  if (acao === 'recibo' && (!idValido(corpo.documento_id) || !(Number(corpo.valor) > 0))) return falha(400, 'pedido_invalido', 'O recibo precisa do documento e de um valor.');

  const falta = ['TOCONLINE_API_URL', 'TOCONLINE_TOKEN_URL', 'TOCONLINE_CLIENT_ID', 'TOCONLINE_CLIENT_SECRET'].filter((k) => !env[k]);
  if (!deps.tokens || !deps.idempotencia) { if (!env.SUPABASE_SERVICE_ROLE_KEY) falta.push('SUPABASE_SERVICE_ROLE_KEY'); }
  if (falta.length) return falha(ESTADO_HTTP.credenciais, 'credenciais', `Falta configurar a ligação ao TOConline: ${falta.join(', ')}.`);

  const loja = deps.tokens && deps.idempotencia ? null : lojaSupabase(deps.fetch, env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY as string);
  const fat = criaFaturacao(
    { apiUrl: (env.TOCONLINE_API_URL as string).replace(/\/+$/, ''), tokenUrl: env.TOCONLINE_TOKEN_URL as string, clientId: env.TOCONLINE_CLIENT_ID as string,
      clientSecret: env.TOCONLINE_CLIENT_SECRET as string, refreshInicial: env.TOCONLINE_REFRESH_TOKEN },
    { fetch: deps.fetch, agora: deps.agora, dormir: deps.dormir, tokens: deps.tokens ?? loja!.tokens, idempotencia: deps.idempotencia ?? loja!.idempotencia },
  );

  try {
    let r: unknown;
    if (acao === 'criar_fatura') r = await fat.criarFatura({ chave: corpo.chave, tipo: corpo.tipo === 'fatura_adiantamento' ? 'fatura_adiantamento' : 'fatura', cliente: corpo.cliente, linhas: corpo.linhas, data: corpo.data, notas: corpo.notas });
    else if (acao === 'cliente') r = await fat.encontrarOuCriarCliente(corpo.cliente || {});
    else if (acao === 'documento') r = await fat.obterDocumento(String(corpo.id || ''));
    else r = await fat.registarRecibo({ chave: corpo.chave, documento_id: String(corpo.documento_id || ''), valor: Number(corpo.valor), data: corpo.data, meio: corpo.meio });
    return responde(200, { ok: true, ...(r as object) });
  } catch (e) {
    if (e instanceof ErroFaturacao) return falha(ESTADO_HTTP[e.codigo], e.codigo, e.message);
    return falha(500, 'desconhecido', MENSAGENS.desconhecido);
  }
}
