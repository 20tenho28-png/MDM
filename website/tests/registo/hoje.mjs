/* Peças comuns às suites do Hoje no modo simples (registo-hoje-simples, registo-hoje-respostas e registo-hoje-decisoes): os pedidos inventados, a
   entrada na página, o que a pessoa vê, onde toca, e os dias que passam. */
import { aparelho, abre, entra, ok, espera, ateQue, bd, stub, CONTAS, ANO, BASE } from './comum.mjs';

export const TELEFONE = { largura: 390, altura: 844, tatil: true };
export const TABLET = { largura: 1024, altura: 768, tatil: true };
export const COMPUTADOR = { largura: 1366, altura: 768 };
export const TRAV = /[\u2014\u2013]/;
export const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();
export const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
export const ID = (n) => `PED${String(n).padStart(4, '0')}_${ANO}`;
export const pedido = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];

/* Um pedido inventado. agora: o instante (em ms) a que a suite corre, que pode ser o de um dia fixo; dias: a data da próxima ação, contada desse dia. O
   relógio de cada pedido recomeça nesse momento, para o atraso vir só dessa data e não da hora a que a suite corre. */
export const PESSOA = 'Chefe Teste';
export const fazPedido = (agora, hoje) => (n, cliente, estado, dias, extra = {}) => ({ id: ID(n), dados: {
  cliente, contacto: `900 000 ${String(100 + n)}`, contactoNome: null, localidade: `Rua Inventada ${n}, 1000-001 Lisboa`, tipo: 'reparacao', origem: 'telefone', canal: 'whatsapp', unidades: 1,
  prioridade: 'P3', prioridadeEntrada: 'P3', descricao: `Trabalho inventado n.º ${n}`, dataPedido: soma(hoje, -20), porConfirmar: false, estado,
  entrouNoEstado: new Date(agora - 600000).toISOString(), criado: new Date(agora - 20 * 86400000).toISOString(), ultimoContacto: new Date(agora - 19 * 86400000).toISOString(),
  dono: PESSOA, proximaAcao: { novo: 'Responder ao cliente', visita_por_marcar: 'Combinar a data da visita', orcamento_por_fazer: 'Fazer e enviar o orçamento', em_execucao: 'Abrir a folha de obra e encomendar o equipamento',
    por_faturar: 'Emitir a fatura e registar o número', espera_cliente: 'Ligar ao cliente se não responder', visita_marcada: 'Fazer a visita', faturado: 'Confirmar o pagamento', espera_fornecedor: 'Perguntar ao fornecedor pela peça' }[estado],
  dataProximaAcao: dias == null ? null : soma(hoje, dias), acumuladoH: 0, seguimentos: 0, escalado: false, historico: [{ em: new Date(agora).toISOString(), texto: 'Pedido de teste registado' }], ...extra } });
export const junta = (pedidos) => bd.sql(`insert into public.pedidos (id, dados, versao) values ${pedidos.map((p) => `('${p.id}', '${JSON.stringify(p.dados).replace(/'/g, "''")}'::jsonb, 1)`).join(',\n')};`);
export async function semeia(pedidos) { await bd.sql('truncate public.pedidos cascade; truncate public.eventos;'); if (pedidos.length) await junta(pedidos); }

// As ligações que a página abre (WhatsApp, email, telefone) ficam guardadas em vez de saírem da página.
export const prendeLigacoes = () => {
  window.__ligacoes = [];
  window.open = (u) => { window.__ligacoes.push(String(u)); return {}; };
  const clique = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (/^(mailto|tel|https?):/.test(this.href) && !/127\.0\.0\.1/.test(this.href)) { window.__ligacoes.push(this.href); return; } return clique.call(this); };
};
export const ligacoes = (page) => page.evaluate(() => { const l = window.__ligacoes.slice(); window.__ligacoes.length = 0; return l; });

// A página lê os pedidos e, a seguir, os textos preparados, a agenda e os contratos: só se mede depois de tudo chegar e de o ecrã parar de mudar.
// Com a máquina carregada isso demora, e medir antes dava falhas que não o eram.
export async function quieto(page) {
  let antes = '';
  for (let i = 0, iguais = 0; i < 100 && iguais < 3; i++) { const t = await page.evaluate(() => document.getElementById('v-hoje').textContent + document.getElementById('kpis').textContent); iguais = t === antes && !/A carregar/.test(t) ? iguais + 1 : 0; antes = t; await espera(120); }
}
const chegou = (page, conta) => Promise.all(['seguimentos', 'v_agenda', ...(conta === CONTAS.tecnico ? [] : ['v_contrato_visitas'])].map((x) => page.waitForResponse((r) => r.url().includes(`/rest/v1/${x}?`), { timeout: 20000 }).catch(() => null)));
// Entra na página como uma pessoa. completo: com o modo simples desligado; dia e hora: o relógio do aparelho nesse instante (o da base é outro: poeRelogio).
export async function entrar(conta = CONTAS.chefe, disp = TELEFONE, completo = false, { quando = null, hash = '#hoje', antes = null } = {}) {
  const ctx = await aparelho({ ...disp, antes: completo ? () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } : undefined });
  if (quando) await ctx.clock.install({ time: new Date(quando) });
  await ctx.addInitScript(prendeLigacoes);
  if (antes) await antes(ctx);
  const page = await abre(ctx, hash);
  page.setDefaultTimeout(8000);
  // As perguntas do navegador: ficam em page.avisos, e responde-se «OK» (ou «Cancelar», com page.recusa).
  page.avisos = []; page.recusa = false; page.on('dialog', (d) => { page.avisos.push(d.message()); if (page.recusa) d.dismiss(); else d.accept(); });
  const leituras = chegou(page, conta);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await leituras; await page.waitForLoadState('networkidle'); await quieto(page);
  return { ctx, page };
}
// Recarrega, já com a sessão, e espera que tudo chegue outra vez.
export async function recarrega(page, conta = CONTAS.chefe) { const leituras = chegou(page, conta); await page.reload(); await page.waitForSelector('#app', { state: 'visible' }); await leituras; await page.waitForLoadState('networkidle'); await quieto(page); }

/* O relógio da base (seg_agora, «mdm.agora») parado num instante, para uma suite poder andar dias para a frente. O do aparelho põe-se em entrar() com «quando». A sessão do stub tem de
   durar mais do que os dias que se andam. */
export const poeRelogio = (ts) => { stub.validade = 400 * 86400; return bd.sql(`alter database registo set mdm.agora = '${ts}'`); };
export const soltaRelogio = () => { stub.validade = 3600; return bd.sql('alter database registo reset mdm.agora'); };
// A rotina das 07:00 desse dia, e a base fica às 09:30.
export async function manha(d) { await poeRelogio(`${d} 07:00+00`); await bd.sql('select public.seg_diario(null)'); await poeRelogio(`${d} 09:30+00`); }

// «Para tratar» como a pessoa o vê: só o que tem tamanho no ecrã.
export const lista = (page) => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0, t = (e) => (e ? e.innerText.replace(/\s+/g, ' ').trim() : ''), caixa = document.getElementById('hsTr');
  const linhas = [...caixa.querySelectorAll('.hj-l')].filter(vis).map((l) => ({ id: l.dataset.id, nome: t(l.querySelector('.hj-n')), porque: t(l.querySelector('.hj-s')), bts: [...l.querySelectorAll('button.btn')].filter(vis).map(t),
    cheio: [...l.querySelectorAll('button.btn')].filter(vis).some((b) => !b.classList.contains('btn-ghost')), mais: vis(l.querySelector('.mais-b')), depois: l.classList.contains('hs-dep') }));
  return { linhas: linhas.filter((l) => !l.depois), depois: linhas.filter((l) => l.depois), conta: t(document.getElementById('hsTrCount')), vazio: t(caixa.querySelector('.hs-feito')),
    outros: t([...caixa.querySelectorAll('.hj-mais')].filter(vis)[0]), antigos: vis(document.getElementById('hsAnt')) ? t(document.getElementById('hsAnt')) : '', barra: document.getElementById('hjBadge').textContent };
});
// O que há no ecrã: títulos, números, avisos e botões à vista.
export const ecra = (page) => page.evaluate(() => {
  const v = document.getElementById('v-hoje'), vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  return { titulos: [...v.querySelectorAll('h2')].filter(vis).map((e) => e.childNodes[0].textContent.trim()), numeros: [...v.querySelectorAll('.kpi')].filter(vis).length, botoes: [...v.querySelectorAll('button, a')].filter(vis).length,
    avisos: [...v.querySelectorAll('.cop-av, .hj-leads')].filter(vis).length, ecras: +(document.documentElement.scrollHeight / innerHeight).toFixed(2), largura: document.documentElement.scrollWidth, janela: innerWidth, texto: v.innerText };
});
export const linha = (page, n) => page.locator(`#hsTr .hj-l[data-id="${ID(n)}"]`);
export const tocaLinha = async (page, n) => { await linha(page, n).locator('button.btn').first().click(); };
export const menuLinha = async (page, n) => { await linha(page, n).locator('.mais-b').click(); await page.waitForSelector('.pop.menu [role=menuitem]'); return page.$$eval('.pop.menu [role=menuitem]', (xs) => xs.map((x) => x.innerText.trim())); };
export const escolhe = (page, texto) => page.locator('.pop.menu [role=menuitem]', { hasText: texto }).first().click();
export const abreTodos = async (page) => { if (await page.locator('#hsOutros[aria-expanded=false]').count()) { await page.click('#hsOutros'); await espera(150); } };
export const fecha = async (page) => { if (await page.isVisible('#btnClose')) { await page.click('#btnClose'); await espera(250); } };
export const hoje = async (page) => { await page.evaluate(() => { location.hash = '#hoje'; }); await espera(350); };
export const aviso = (page) => page.$eval('#toast', (t) => (t.hidden ? '' : t.innerText.replace(/\s+/g, ' ')));
export const semErros = (ctx, onde) => ok(ctx.erros.length === 0, `${onde}: sem erros de JavaScript`, ctx.erros);
// A linha de um pedido na lista (ou em «Depois»), quando lá está; e esperar até ela dizer o que se espera.
export const verLinha = async (page, n) => { const l = await lista(page); return l.linhas.concat(l.depois).find((x) => x.id === ID(n)) || null; };
export const ateLinha = (page, n, cond, ms = 6000) => ateQue(async () => cond(await verLinha(page, n)), ms);

/* ---------- O dia parado das suites que andam dias para a frente (registo-hoje-respostas e registo-hoje-decisoes) ----------
   Terça-feira, 12 de janeiro de 2027: assim dão o mesmo em qualquer dia. Em janeiro a hora de Lisboa é a UTC. */
export const D = '2027-01-12', dia = (n) => soma(D, n), as = (d, h = '09:30') => `${d}T${h}:00.000Z`;
export const base = (...x) => fazPedido(Date.parse(as(D)), D)(...x);
const pid = (n) => (typeof n === 'number' ? ID(n) : n);
export const dados = async (n) => (await pedido(pid(n))).dados;
export const segs = (n) => bd.json(`select sequencia as s, ciclo as c, numero as n, estado as e, resultado as r, fecho as f, fechado_em is not null as fechado, devido_em::text as d, canal from public.seguimentos where pedido_id = '${pid(n)}' order by id`);
export const ultimas = (d, k = 3) => (d.historico || []).slice(-k).map((x) => x.texto);
// Um dia, como a pessoa o começa: a rotina das 07:00 já correu e a página abre em Hoje às 09:30.
export async function noDia(d, { conta = CONTAS.chefe, disp = TELEFONE, completo = false, rotina = true, ...o } = {}) { if (rotina) await manha(d); else await poeRelogio(`${d} 09:30+00`); return entrar(conta, disp, completo, { quando: as(d), ...o }); }
// O mesmo aparelho noutro dia, com o que lá ficou guardado: a página estava fechada e abre outra vez.
export async function outroDia(ctx, page, d, conta = CONTAS.chefe) {
  await poeRelogio(`${d} 09:30+00`); await ctx.clock.setSystemTime(new Date(as(d))); await page.goto('about:blank');
  const leituras = chegou(page, conta); await page.goto(`${BASE}/registo/#hoje`); await page.waitForFunction((n) => document.getElementById('userTxt') && document.getElementById('userTxt').textContent === n, conta.nome); await leituras; await page.waitForLoadState('networkidle'); await quieto(page);
}
// Os dias que passam sem ninguém abrir a página: em cada um corre a rotina das 07:00 e, às 10:00, dá-se a cada lembrete que está para hoje o resultado pedido
// («enviado» ou «nao_atendeu»), pela função que a página chama e com a conta do dono. Assim os lembretes gastam-se como na vida real.
export async function passaDias(de, ate, resultado, so = null) {
  const jwt = JSON.stringify({ role: 'authenticated', email: CONTAS.chefe.email, sub: '00000000-0000-4000-8000-000000000001' });
  for (let d = de; d <= ate; d = soma(d, 1)) {
    await manha(d); await poeRelogio(`${d} 10:00+00`);
    for (const s of await bd.json('select id, pedido_id as p from public.v_seguimentos_hoje order by id')) {
      if (so && !so.map(pid).includes(s.p)) continue;
      await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${jwt}'; select public.seg_enviar(${s.id}, null, null, null, ${resultado === 'enviado' ? 'null' : `'${resultado}'`}); commit;`);
    }
  }
}
export const pergunta = (p) => p.evaluate(() => { const c = document.getElementById('enviei'); return c.hidden ? '' : c.innerText.replace(/\s+/g, ' ').trim(); });
// Responde à pergunta como uma pessoa: espera que ela apareça e que os botões respondam.
export async function responde(p, qual) { const s = { sim: '#envieiSim', nao: '#envieiNao', fora: '#envieiFora' }[qual]; await p.waitForSelector(`${s}:not([disabled])`, { state: 'visible' }); await espera(450); await p.click(s); }
// A página lê tudo outra vez. Espera-se pelas respostas (os lembretes e a agenda chegam a seguir aos pedidos), e não por um tempo certo: com a máquina carregada demoram mais do que
// ele, e «networkidle» já está dado por cumprido depois de a página abrir. Sem rede não chegam: espera-se seis segundos.
export const relê = async (p) => {
  const vem = Promise.all(['pedidos', 'seguimentos', 'v_agenda'].map((x) => p.waitForResponse((r) => r.url().includes(`/rest/v1/${x}?`), { timeout: 6000 }).then((r) => r.finished()).catch(() => null)));
  await p.evaluate(() => window.dispatchEvent(new Event('online'))); await espera(900); await vem; await espera(300);
};
// Um pedido do site que nunca teve resposta, com telefone e o canal «telefone» (é o que o site grava a quem deixa o número).
export const doSite = (n, nome, dias = 0, extra = {}) => base(n, nome, 'novo', dias, { origem: 'site', canal: 'telefone', contacto: `210 000 ${String(100 + n)}`, ultimoContacto: null, criado: as(dia(dias), '09:00'), entrouNoEstado: as(dia(dias), '09:00'), dataPedido: dia(dias), ...extra });
export const orc = (n, env, extra = {}) => ({ num: `ORC${String(n).padStart(4, '0')}_${ANO}`, seq: n, ano: Number(ANO), valor: 500, dataEnvio: dia(env), enviadoPorOnde: 'whatsapp', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', entrouNoEstado: as(dia(env), '10:00'), ...extra });
export const abrePed = async (p, n) => { await p.evaluate((x) => { location.hash = '#p/' + x; }, pid(n)); await p.waitForSelector('#sheetBody .ficha-topo'); await espera(350); };
// Um passo da ficha, pelo botão dele: o principal, o discreto ao lado, ou a entrada do menu «Mais».
export const passoDe = async (p, rot) => { const b = p.locator('#sheet button', { hasText: rot }).locator('visible=true'); if (await b.count()) return b.first().click(); await p.click('#sheetAcoes .mais-b'); await espera(300); return p.locator('.pop [role=menuitem]', { hasText: rot }).first().click(); };
// «Mudar o que falta, quem trata ou o dia», no «⋯» da linha. Devolve o que o formulário trazia e o aviso.
export async function muda(p, n, { acao = null, data = null, falei = false } = {}) {
  await abreTodos(p); await menuLinha(p, n); await escolhe(p, 'Mudar o que falta'); await p.waitForSelector('#mr-acao'); await espera(200);
  const antes = await p.inputValue('#mr-acao'), v = (await pedido(ID(n))).versao;
  if (acao) await p.fill('#mr-acao', acao);
  if (data) await p.evaluate((x) => { const e = document.getElementById('mr-data'); e.value = x; e._atualiza?.(); e.dispatchEvent(new Event('change', { bubbles: true })); }, data);
  if (falei) await p.check('#mr-falei');
  await p.locator('.pop.mudar button', { hasText: 'Guardar' }).click(); await ateQue(async () => (await pedido(ID(n))).versao > v, 8000); await espera(400);
  return { antes, aviso: await aviso(p) };
}
