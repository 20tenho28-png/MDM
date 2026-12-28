/* Registo: os casos difíceis da visita do técnico no telemóvel (revisão de 28/12/2026). Postgres local com os SQL de
   produção e dados inventados (website/tests/registo/), stub do Supabase, Chromium com o relógio parado numa
   segunda-feira de 2028. O percurso normal está em registo-visita-movel; aqui está o que o podia estragar:
   1.  O registo rápido só abre o que consegue voltar a escrever igual: dois períodos, linhas mexidas à mão, dois textos
       ou um relatório assinado com mais do que um período abrem completos, e nada se perde a guardar, a assinar, no botão
       «Registo rápido» nem a passar do rápido ao completo e voltar sem guardar.
   2.  Guardar o rascunho e passar ao relatório completo funcionam com a visita cancelada, feita ou com o pedido noutro
       estado, e com a versão do pedido a mudar pelo meio (fica o que o escritório e o que o técnico escreveram). Assinar,
       entregar e pedir peça dizem o que mudou e guardam o texto. A visita só dada por feita na agenda não trava nada (28/12/2026):
       o trabalho está feito e tem de chegar ao escritório.
   6.  Na visita para orçamento o botão principal é «Precisa de orçamento»; em todas há «É preciso voltar».
   7.  «Fechar o trabalho» a partir de uma marcação usa só o relatório dela, ou cria um; pede só o que falta.
   13. Uma peça já usada, ou de um assunto já concluído, não volta a aparecer «em falta».
   16. A peça em rascunho vê-se no relatório completo e no tablet, e não vai para o papel.
   17. A linha de horas leva uma descrição que cabe no papel; imprimir não avisa de texto cortado.
   A.  Uma visita que começou antes da hora de estar no cliente aceita-se, com um aviso que não bloqueia.
   E o percurso simples continua com 8 ações, com e sem rede, a 360x740 e a 390x844.
   Uso: node website/tests/registo-visita-casos.mjs [n.º do caso ...] (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED } from './registo/comum.mjs';

const DIA = '2028-03-06', TEC = 'Técnico Teste';
const hora = (v, dia = DIA) => new Date(`${dia}T${v}:00Z`); // hora de inverno: Lisboa é UTC
const CAP = process.env.CASOS_CAPTURAS || '';
const captura = async (p, nome) => { if (CAP) { fs.mkdirSync(CAP, { recursive: true }); await p.screenshot({ path: path.join(CAP, nome + '.png') }); } };
const linhaBd = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const ler = async (id) => (await linhaBd(id)).dados;
const estadoMarc = async (n) => (await bd.sql(`select estado from public.marcacoes where id = ${n}`)).trim();
const txt = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;

// Um pedido inventado por caso, com a visita marcada, e sem mais nenhuma marcação no dia do técnico.
let nPed = 40;
async function cria(extra = {}) {
  const id = PED(nPed++);
  await bd.sql('delete from public.marcacoes');
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${txt({
    cliente: 'Cliente Fictício ' + id.slice(3, 7), estado: 'visita_marcada', tipo: 'reparacao', descricao: 'O quarto não arrefece', proximaAcao: 'Fazer a visita', ...extra })}, 1, now(), 'chefe@registo-teste.invalid' from public.pedidos where id = '${PED(2)}'`);
  return id;
}
async function marca(id, a, b, tipo = 'reparacao', dia = DIA) {
  return Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) select '${id}', '${tipo}', array[t.id], '${dia} ${a}+00', '${dia} ${b}+00', 'confirmada', 'escritorio' from public.tecnicos t where nome = '${TEC}' returning id`)).trim().split('\n')[0]);
}
// O escritório muda o pedido noutro aparelho (a versão sobe, como em guardar_pedido).
const mudaPedido = (id, patch) => bd.sql(`update public.pedidos set dados = dados || ${txt(patch)}, versao = versao + 1 where id = '${id}'`);
const poeRis = (id, ris, mais = {}) => mudaPedido(id, { ris, ...mais });
const VAZIAS = (n, x) => Array.from({ length: n }, () => ({ ...x }));
const linha = (ini, fim, desc = 'O quarto não arrefece', tec = TEC) => ({ desc, tec, data: '06/03/2028', ini, fim });
function ri(id, marcacao, x = {}) {
  const { linhas = [], materiais = [], obs = [], ...resto } = x;
  return { id, grupo: id, num: '', dataInicio: DIA, tecResp: TEC, outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 2', contacto: '900 000 002', tipo: {}, tipoOutro: '',
    linhas: linhas.concat(VAZIAS(10 - linhas.length, { desc: '', tec: '', data: '', ini: '', fim: '' })),
    materiais: materiais.concat(VAZIAS(12 - materiais.length, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })),
    obs: obs.concat(Array(6 - obs.length).fill('')), horasNormais: '', horasExtras: '', horasMao: false, orcSim: false, orcNao: false, orcNum: '', taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
    concluidaNao: false, concluidaSim: false, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'O quarto não arrefece', equip: [], marcacao, guardadoEm: `${DIA}T09:00:00.000Z`, ...resto };
}
const ASS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const horasDe = (d) => d.linhas.filter((l) => l.ini || l.fim).map((l) => l.ini + '-' + l.fim).join(' ');
const obsDe = (d) => d.obs.filter(Boolean).join(' ');

// A sessão do último aparelho fica aberta e recarrega-se quando o caso seguinte usa o mesmo (só uma: cada página aberta relê
// tudo a cada gravação). limpo: uma sessão só para este caso (o que deixa coisas na fila do aparelho).
let sessao = null;
async function entrar(h, { largura = 390, altura = 844, conta = CONTAS.tecnico, tatil = true, limpo = false } = {}) {
  const chave = [largura, altura, conta.email].join();
  let s = !limpo && sessao && sessao.chave === chave ? sessao : null;
  if (s) {
    await s.ctx.clock.setFixedTime(hora(h));
    await s.p.evaluate(() => { location.hash = '#hoje'; });
    await Promise.all([s.p.waitForResponse(/v_agenda\?/), s.p.reload()]);
  } else {
    if (sessao) { await sessao.ctx.close(); sessao = null; }
    const ctx = await aparelho({ largura, altura, tatil });
    await ctx.clock.setFixedTime(hora(h));
    const p = await abre(ctx);
    p.dlg = [];
    p.on('dialog', (d) => { p.dlg.push(d.message()); d.accept().catch(() => {}); });
    await entra(p, conta);
    s = { ctx, p, chave };
    if (!limpo) sessao = s;
  }
  const { ctx, p } = s;
  await p.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await p.waitForLoadState('networkidle');
  await espera(200);
  p.dlg.length = 0;
  return { ctx, p, fecha: async (quem) => { ok(ctx.erros.length === 0, quem + ': sem erros de JavaScript', ctx.erros); ctx.erros.length = 0; if (limpo) await ctx.close(); } };
}
const card = (n) => `#hjFila .td-c[data-marc="${n}"]`;
// Ler outra vez (como ao voltar à aplicação): espera pelos pedidos e pela agenda desta leitura, e não de uma anterior. O técnico
// lê os pedidos pela vista v_pedidos (valores.sql).
const reler = async (p) => {
  await p.waitForLoadState('networkidle');
  const pedidos = p.waitForResponse(/rest\/v1\/(v_)?pedidos\?/);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pedidos; await p.waitForResponse(/v_agenda\?/); await p.waitForLoadState('networkidle'); await espera(200);
};
const rapido = (p) => p.isVisible('#tmVisita');
const botoes = (p, sel) => p.$$eval(sel + ' button', (bs) => bs.filter((b) => b.getClientRects().length).map((b) => ({ t: b.textContent.trim(), cheio: !b.classList.contains('btn-ghost') })));
// Cheguei e Começar relatório: abre o registo rápido.
async function comeca(p, n, id) {
  // A resposta de cada gravação também: sem ela, o passo seguinte ainda apanhava a página a gravar.
  await Promise.all([p.waitForResponse(/rpc\/guardar_pedido/), p.click(card(n) + ' .tm-chegar')]);
  await ateQue(async () => !!(await ler(id)).chegadas?.[n]);
  await p.waitForSelector(card(n) + ' .td-cheg');
  await Promise.all([p.waitForResponse(/rpc\/guardar_pedido/), p.click(card(n) + ' button:has-text("Começar relatório")')]);
  await p.waitForSelector('#tmFeito');
  await ateQue(async () => (await ler(id)).ris?.some((x) => Number(x.marcacao) === n));
  await espera(350);
}
async function abreRelatorio(p, n) {
  await p.click(card(n) + ' .td-b button:has-text("Continuar"), ' + card(n) + ' .td-b button:has-text("Ver relatório")');
  await p.waitForSelector('#riWrap:not([hidden])');
  await espera(400);
}
const fechaRI = async (p) => { await p.click('#riFechar'); await p.waitForSelector('#riWrap', { state: 'hidden' }); await espera(150); };
async function risca(p, sel) {
  const b = await p.locator(sel).boundingBox();
  await p.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.4); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.75, { steps: 4 }); await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.3, { steps: 4 }); await p.mouse.up();
  await espera(150);
}
const cabe = (p) => p.evaluate(() => ['#riWrap .folha-palco', '#riWrap .folha-bar', '#tmVisita', '.tm-form'].every((s) => { const e = document.querySelector(s); return e.scrollWidth <= e.clientWidth + 1; }));
const valorDe = (p, sel) => p.$eval(sel, (e) => e.value).catch(() => null);
const aviso = (p) => p.$eval('#tmErro', (e) => (e.hidden ? '' : e.textContent)).catch(() => '');

const CASOS = {};

// ---------- 1. O registo rápido não inventa nem perde horas ----------
CASOS[1] = async () => {
  const P = await cria(), M = await marca(P, '09:00', '10:00');
  let { p, fecha } = await entrar('09:00');
  await comeca(p, M, P);
  await p.fill('#tmFim-texto', '1000'); await p.fill('#tmFeito', 'Diagnóstico da avaria.');
  // Do rápido ao completo e de volta, sem guardar: fica tudo.
  await p.click('#tmModo');
  await p.waitForSelector('#riPg input[aria-label="Início"]', { state: 'attached' });
  ok(!(await rapido(p)), '1: «Relatório completo» abre o completo sem guardar primeiro');
  await p.click('#tmModo'); await espera(200);
  ok(await rapido(p) && await valorDe(p, '#tmIni') === '09:00' && await valorDe(p, '#tmFim') === '10:00' && await valorDe(p, '#tmFeito') === 'Diagnóstico da avaria.',
    '1: e volta ao registo rápido, ainda por guardar, com as horas e o texto', [await valorDe(p, '#tmIni'), await valorDe(p, '#tmFim'), await valorDe(p, '#tmFeito')]);
  // No completo junta-se um segundo período.
  await p.click('#tmModo'); await espera(300);
  const cel = (l, i) => p.locator('#riPg .ri-wrap-int tbody tr').nth(i).locator(`input[aria-label="${l}"]`);
  await cel('Descrição', 1).fill('Segunda ida: teste final');
  await cel('Técnico', 1).fill(TEC);
  await cel('Início', 1).locator('visible=true').first().fill('14:00'); await cel('Fim', 1).locator('visible=true').first().fill('15:00');
  await p.locator('#riPg input[aria-label="Observações 2"]').click();
  await p.click('#tmModo').catch(() => {}); await espera(300);
  ok(!(await rapido(p)), '1: com dois períodos, o botão «Registo rápido» não volta ao rápido (por guardar)');
  await p.click('#riGuardar');
  ok(await ateQue(async () => horasDe((await ler(P)).ris[0]) === '09:00-10:00 14:00-15:00'), '1: guardar no completo grava os dois períodos', horasDe((await ler(P)).ris[0]));
  await espera(400);
  if (await p.isVisible('#tmModo')) { await p.click('#tmModo'); await espera(300); }
  ok(!(await rapido(p)), '1: nem depois de guardar');
  await fechaRI(p);
  await abreRelatorio(p, M);
  ok(!(await rapido(p)) && await p.isVisible('#riPg'), '1: ao continuar, um relatório com dois períodos abre completo');
  if (await rapido(p)) { await p.fill('#tmFeito', 'Mudado no rápido'); }
  await p.click('#riGuardar'); await espera(700);
  let d = (await ler(P)).ris[0];
  ok(horasDe(d) === '09:00-10:00 14:00-15:00' && d.totalMin === 120 && d.linhas[1].desc === 'Segunda ida: teste final', '1: continuar e guardar não mexe nas horas nem no texto da segunda linha', [horasDe(d), d.totalMin, d.linhas[1].desc]);
  await fechaRI(p);
  await fecha('1');

  // Os casos que o rápido consegue escrever igual, e os que não.
  const casos = [
    ['a divisão do almoço', true, { visitaRapida: true, linhas: [linha('11:00', '12:00'), linha('13:00', '15:00')], obs: ['Sonda trocada.'] }, '11:00-12:00 13:00-15:00'],
    ['um período', true, { visitaRapida: true, linhas: [linha('09:00', '10:00')], obs: ['Sonda trocada.'], materiais: [{ desc: 'Sonda', adq: false, stk: true, cli: false, qtd: '1', vun: '', vtot: '' }] }, '09:00-10:00'],
    ['o almoço com outro texto na tarde', false, { visitaRapida: true, linhas: [linha('11:00', '12:00'), linha('13:00', '15:00', 'Teste final')], obs: ['Sonda trocada.'] }, '11:00-12:00 13:00-15:00'],
    ['dois períodos seguidos', false, { visitaRapida: true, linhas: [linha('09:00', '10:00'), linha('10:00', '11:00')], obs: ['Sonda trocada.'] }, '09:00-10:00 10:00-11:00'],
    ['um almoço mais comprido', false, { visitaRapida: true, linhas: [linha('11:00', '12:00'), linha('14:00', '15:00')], obs: ['Sonda trocada.'] }, '11:00-12:00 14:00-15:00'],
    ['um período seguido por cima do almoço', false, { visitaRapida: true, linhas: [linha('09:00', '17:00')], obs: ['Sonda trocada.'] }, '09:00-17:00'],
    ['a linha escrita à mão', false, { visitaRapida: true, linhas: [linha('09:00', '10:00', 'Sala: troca da sonda')], obs: ['Sonda trocada.'] }, '09:00-10:00'],
    ['a linha de outro técnico', false, { visitaRapida: true, linhas: [linha('09:00', '10:00', 'O quarto não arrefece', 'Ajudante Fictício')], obs: ['Sonda trocada.'] }, '09:00-10:00'],
    ['duas observações separadas', false, { visitaRapida: true, linhas: [linha('09:00', '10:00')], obs: ['Sonda trocada.', 'O cliente pediu a fatura por email.'] }, '09:00-10:00'],
    ['«Obra concluída: Sim» sem assinatura', false, { visitaRapida: true, concluidaSim: true, linhas: [linha('09:00', '10:00')], obs: ['Sonda trocada.'] }, '09:00-10:00'],
    ['um material sem quantidade em número', false, { visitaRapida: true, linhas: [linha('09:00', '10:00')], obs: ['Limpeza.'], materiais: [{ desc: 'Líquido de limpeza', adq: false, stk: true, cli: false, qtd: '100 ml', vun: '', vtot: '' }] }, '09:00-10:00'],
    ['dois períodos assinados pelo técnico', false, { visitaRapida: true, concluidaSim: true, assTec: ASS, linhas: [linha('09:00', '10:00'), linha('14:00', '15:00')], obs: ['Sonda trocada.'] }, '09:00-10:00 14:00-15:00'],
  ];
  const Q = await cria(), N = await marca(Q, '09:00', '17:00');
  await mudaPedido(Q, { chegadas: { [N]: `${DIA}T09:00:00.000Z` } });
  const T = await entrar('17:00');
  for (const [nome, simples, x, horas] of casos) {
    const doc = ri('riCaso', N, { ...x, guardadoEm: `${DIA}T09:${String(nPed++ % 60).padStart(2, '0')}:00.000Z` });
    await poeRis(Q, [doc]); await reler(T.p);
    const antes = (await ler(Q)).ris[0]; // como a base de dados o guarda (a ordem das chaves é a dela)
    await abreRelatorio(T.p, N);
    const r = await rapido(T.p);
    ok(r === simples, `1: ${nome}: ${simples ? 'abre no registo rápido' : 'abre completo'}`, r);
    if (r) await T.p.evaluate(() => { const e = document.getElementById('tmFeito'); if (e) e.dispatchEvent(new Event('input', { bubbles: true })); });
    else await T.p.evaluate(() => { const e = document.querySelector('#riPg input[aria-label="Km"]'); if (e && !e.readOnly) { e.value = '4'; e.dispatchEvent(new Event('input', { bubbles: true })); } });
    await T.p.click('#riGuardar');
    await ateQue(async () => (await ler(Q)).ris[0].guardadoEm !== doc.guardadoEm, 3000);
    const g = (await ler(Q)).ris[0];
    const igual = (k) => JSON.stringify(g[k]) === JSON.stringify(antes[k]);
    ok(horasDe(g) === horas && igual('linhas') && igual('obs') && igual('materiais') && g.concluidaSim === doc.concluidaSim, `1: ${nome}: guardar não muda as linhas, as observações nem o material`, [horasDe(g), g.linhas.slice(0, 2), g.obs, g.materiais[0]]);
    await espera(300);
    await fechaRI(T.p);
  }
  // Assinar um relatório com dois períodos: no completo, com as mesmas linhas.
  await poeRis(Q, [ri('riAss', N, { visitaRapida: true, linhas: [linha('09:00', '10:00'), linha('14:00', '15:00', 'Segunda ida')], obs: ['Sonda trocada.'] })]); await reler(T.p);
  await abreRelatorio(T.p, N);
  if (await rapido(T.p)) await T.p.click('#tmAssinar');
  else { await T.p.locator('#riPg input[aria-label="Obra concluída: sim"]').check(); await T.p.click('#riAssinaTec, .md-assinar button:has-text("técnico"), #riPg canvas[aria-label="Assinatura do técnico"]').catch(() => {}); }
  if (!(await T.p.isVisible('#assinaturaTela'))) { await T.p.locator('#riPg canvas[aria-label="Assinatura do técnico"]').scrollIntoViewIfNeeded(); await espera(200); await risca(T.p, '#riPg canvas[aria-label="Assinatura do técnico"]'); }
  else { await risca(T.p, '#assinaturaTela'); await T.p.click('#assinaturaAplicar'); }
  await espera(200);
  await T.p.click('#riGuardar');
  const a = await ateQue(async () => { const x = (await ler(Q)).ris[0]; return x.assTec ? x : null; }) || (await ler(Q)).ris[0];
  ok(!!a.assTec && horasDe(a) === '09:00-10:00 14:00-15:00' && a.linhas[1].desc === 'Segunda ida' && a.totalMin === 120, '1: assinar guarda os dois períodos tal como estavam', [!!a.assTec, horasDe(a), a.totalMin]);
  await T.fecha('1 (casos)');
};

// ---------- 2. O que o técnico escreveu guarda-se sempre ----------
CASOS[2] = async () => {
  const muda = {
    cancelada: ['a visita foi cancelada', async (P, M) => { await bd.sql(`update public.marcacoes set estado = 'cancelada' where id = ${M}`); await mudaPedido(P, { estado: 'visita_por_marcar', dataVisita: null }); }, /cancelada/i],
    feita: ['a visita foi dada por feita', async (P, M) => { await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${M}`); await mudaPedido(P, { notas: 'Nota do escritório' }); }, /feita/i],
    estado: ['o pedido passou a «À espera de peça/fornecedor»', async (P) => { await mudaPedido(P, { estado: 'espera_fornecedor', esperaDe: 'visita_marcada', esperaMotivo: 'pausa', notas: 'Peça já pedida' }); }, /À espera de peça/],
  };
  for (const [k, [nome, aplica, diz]] of Object.entries(muda)) for (const sabe of [true, false]) {
    // sabe: o telemóvel já recebeu a mudança; senão descobre-a ao gravar (conflito de versão).
    const P = await cria(), M = await marca(P, '14:00', '15:00'), onde = `2: ${nome}${sabe ? '' : ' (o telemóvel ainda não sabe)'}`;
    const { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Compressor verificado, falta a placa.');
    await aplica(P, M); if (sabe) await reler(p);
    const antes = await ler(P);
    if (sabe && k === 'feita') {
      await p.click('#tmAssinar'); await espera(400);
      ok(await p.isVisible('#assinaturaGrande') && !(await aviso(p)), `${onde}: assina-se na mesma`, await aviso(p));
      await p.click('#assinaturaCancelar'); await espera(200);
      await p.fill('#tmFeito', 'Compressor verificado, falta a placa. Cliente avisado.');
    } else if (sabe) {
      await p.click('#tmAssinar'); await ateQue(() => aviso(p), 5000);
      ok(!(await p.isVisible('#assinaturaGrande')), `${onde}: não se assina`);
      const t = await aviso(p);
      ok(diz.test(t) && /guardado/.test(t), `${onde}: ao assinar diz o que mudou e que o texto está guardado`, t);
      let g = (await ler(P)).ris[0];
      ok(obsDe(g) === 'Compressor verificado, falta a placa.' && horasDe(g) === '14:00-14:40', `${onde}: e está mesmo guardado`, [obsDe(g), horasDe(g)]);
      if (k === 'cancelada') await captura(p, '2-cancelada');
      await p.fill('#tmFeito', 'Compressor verificado, falta a placa. Cliente avisado.');
    }
    await p.click('#riGuardar');
    let g = await ateQue(async () => { const x = (await ler(P)).ris[0]; return obsDe(x) === (sabe ? 'Compressor verificado, falta a placa. Cliente avisado.' : 'Compressor verificado, falta a placa.') ? x : null; }, 5000);
    ok(!!g && horasDe(g) === '14:00-14:40', `${onde}: «Guardar» guarda à primeira o texto e as horas`, obsDe((await ler(P)).ris[0]));
    const depois = await ler(P);
    ok(depois.estado === antes.estado && depois.notas === antes.notas, `${onde}: e fica o que o escritório mudou`, [depois.estado, depois.notas]);
    await espera(300);
    await p.fill('#tmFeito', 'Mais uma frase antes do completo.');
    await p.click('#tmModo'); await espera(300);
    ok(!(await rapido(p)) && await valorDe(p, '#riPg input[aria-label="Observações 1"]') === 'Mais uma frase antes do completo.', `${onde}: «Relatório completo» abre com o que se escreveu`);
    await p.click('#riGuardar');
    ok(await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Mais uma frase antes do completo.', 5000), `${onde}: e o completo guarda`);
    await fecha(onde);
  }

  // Pedir peça: com a visita mudada, guarda o texto e a peça em rascunho, e não muda o pedido.
  {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Falta trocar a placa.');
    await p.click('#tmPendente'); await p.fill('#tmFalta', 'Placa eletrónica');
    await muda.cancelada[1](P, M); await reler(p);
    await p.click('#tmConfirmar'); await ateQue(() => aviso(p), 5000);
    const d = await ler(P), t = await aviso(p);
    ok(d.estado === 'visita_por_marcar' && !d.ris[0].concluidaNao && d.ris[0].pecaRascunho === 'Placa eletrónica' && obsDe(d.ris[0]) === 'Falta trocar a placa.', '2: pedir peça numa visita cancelada não muda o pedido e guarda o texto e a peça', [d.estado, d.ris[0].pecaRascunho, obsDe(d.ris[0])]);
    ok(/cancelada/i.test(t) && /guardado/.test(t), '2: e diz o que mudou', t);
    await fecha('2 (peça, cancelada)');
  }
  // Pedir peça com uma nota do escritório pelo meio: entra à primeira, com a nota.
  {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Falta trocar a placa.');
    await p.click('#tmPendente'); await p.fill('#tmFalta', 'Placa eletrónica');
    await mudaPedido(P, { notas: 'O cliente tem cão' });
    await p.click('#tmConfirmar');
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'espera_fornecedor' ? x : null; }, 6000);
    ok(!!d && d.notas === 'O cliente tem cão' && d.ris[0].pecaPendente === 'Placa eletrónica', '2: com o pedido mudado pelo meio, «Guardar e pedir peça» entra à primeira e fica a nota do escritório', d && [d.estado, d.notas]);
    ok(await ateQue(async () => !(await p.isVisible('#riWrap')), 3000), '2: e volta a «O meu dia»');
    await fecha('2 (peça, nota)');
  }
  // Entregar: assinado, e a visita cai antes de entregar. Dada por feita na agenda, sem entrega, entrega-se.
  for (const k of ['cancelada', 'estado', 'feita']) {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Placa trocada.');
    await p.click('#tmAssinar'); await risca(p, '#assinaturaTela'); await p.click('#assinaturaAplicar');
    await p.waitForSelector('#riEntregar');
    await (k === 'cancelada' ? bd.sql(`update public.marcacoes set estado = 'cancelada' where id = ${M}`) : muda[k][1](P, M));
    if (k !== 'estado') await reler(p);
    const diz2 = async () => `${await aviso(p)} ${await p.$eval('#toast', (e) => (e.hidden ? '' : e.textContent))}`;
    await p.click('#riEntregar'); await ateQue(async () => (k === 'feita' ? (await ler(P)).estado === 'por_faturar' : /guardado neste/.test(await diz2())), 6000);
    if (k === 'feita') {
      const x = await ler(P);
      ok(x.estado === 'por_faturar' && x.entregaTecnica?.ri === x.ris[0].id && x.notas === 'Nota do escritório', '2: entregar com a visita dada por feita na agenda entrega, e fica a nota do escritório', [x.estado, x.notas]);
      await fecha('2 (entregar, feita)'); continue;
    }
    const d = await ler(P), t = await diz2();
    ok(!d.entregaTecnica && !!d.ris[0].assTec && obsDe(d.ris[0]) === 'Placa trocada.', `2: entregar com a visita mudada (${k}) não entrega e guarda o relatório assinado`, [!!d.entregaTecnica, !!d.ris[0].assTec]);
    ok((k === 'cancelada' ? /cancelada/i : /À espera de peça/).test(t) && /guardado/.test(t), `2: e diz o que mudou e que está guardado (${k})`, t);
    await fecha(`2 (entregar, ${k})`);
  }
  // Entregar com uma nota do escritório pelo meio: entra à primeira.
  {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Placa trocada.');
    await p.click('#tmAssinar'); await risca(p, '#assinaturaTela'); await p.click('#assinaturaAplicar');
    await p.waitForSelector('#riEntregar');
    await mudaPedido(P, { notas: 'O cliente paga por transferência' });
    await p.click('#riEntregar');
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'por_faturar' ? x : null; }, 6000);
    ok(!!d && d.notas === 'O cliente paga por transferência' && d.entregaTecnica?.ri === d.ris[0].id, '2: com o pedido mudado pelo meio, a entrega entra à primeira', d && [d.estado, d.notas]);
    await fecha('2 (entregar, nota)');
  }
  // Rede lenta: «Guardar» outra vez, com mais texto, antes de a primeira gravação acabar. Antes o segundo toque só avisava («ainda a
  // guardar»), e o «Relatório guardado» da primeira tapava o aviso: o texto novo ficava por enviar sem ninguém dar por isso.
  {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    const versao = async () => (await bd.json(`select versao from public.pedidos where id = '${P}'`))[0].versao, antes = await versao();
    stub.atraso = 700;
    try {
      await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Primeira parte.'); await p.click('#riGuardar'); await espera(120);
      await p.fill('#tmFeito', 'Primeira parte. E a segunda.'); await p.click('#riGuardar'); await espera(60); await p.click('#riGuardar');
      ok(await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Primeira parte. E a segunda.', 7000), '2: com a rede lenta, «Guardar» durante outra gravação espera por ela e guarda o que se escreveu depois', obsDe((await ler(P)).ris[0]));
      await espera(1200);
      ok(await p.$eval('#toast', (e) => e.textContent) === 'Relatório guardado' && await versao() === antes + 2, '2: e o toque a mais não grava outra vez', [await p.$eval('#toast', (e) => e.textContent), antes, await versao()]);
    } finally { stub.atraso = 0; }
    await fecha('2 (rede lenta)');
  }
  // Sem rede: o rascunho fica no aparelho, o escritório cancela, e a rede volta com o relatório ainda aberto. O texto junta-se
  // sozinho ao que o escritório deixou (28/12/2026; antes ficava de fora até se tocar outra vez em «Guardar»), e «Guardar»
  // continua a não apagar nada.
  {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { ctx, p, fecha } = await entrar('14:00', { limpo: true });
    await comeca(p, M, P);
    await ctx.clock.setFixedTime(hora('14:40')); // o relógio anda: o que se guarda agora é mais novo do que o que se abriu
    await ctx.setOffline(true);
    await p.fill('#tmFim-texto', '1440'); await p.fill('#tmFeito', 'Escrito sem rede.');
    await p.click('#riGuardar'); await espera(400);
    await p.click('#tmModo'); await espera(300);
    ok(!(await rapido(p)) && await valorDe(p, '#riPg input[aria-label="Observações 1"]') === 'Escrito sem rede.', '2: sem rede, guarda no aparelho e passa ao relatório completo');
    await p.click('#tmModo'); await espera(200);
    await muda.cancelada[1](P, M);
    await ctx.setOffline(false); await reler(p);
    const s = await ateQue(async () => { const x = await ler(P); return obsDe(x.ris[0]) === 'Escrito sem rede.' ? x : null; }, 8000) || await ler(P);
    ok(obsDe(s.ris[0]) === 'Escrito sem rede.' && s.estado === 'visita_por_marcar' && !/não entr|mudaram o mesmo/.test(await p.innerText('#offTxt').catch(() => '')), '2: com a rede de volta e a visita cancelada, o texto junta-se sozinho ao pedido como o escritório o deixou', [obsDe(s.ris[0]), s.estado]);
    await p.click('#riGuardar'); await espera(500);
    const d = await ler(P);
    ok(obsDe(d.ris[0]) === 'Escrito sem rede.' && d.estado === 'visita_por_marcar' && await valorDe(p, '#tmFeito') === 'Escrito sem rede.', '2: e «Guardar», com o relatório ainda aberto, não muda nada', [obsDe(d.ris[0]), d.estado]);
    await fecha('2 (sem rede)');
  }
  // O mesmo relatório mudado noutro aparelho (o tablet): não se grava por cima sem avisar, e nada desaparece do ecrã.
  {
    const P = await cria(), M = await marca(P, '14:00', '15:00'), { p, fecha } = await entrar('14:00');
    await comeca(p, M, P);
    await p.fill('#tmFeito', 'Escrito no telemóvel.');
    const doc = (await ler(P)).ris[0];
    await poeRis(P, [{ ...doc, obs: ['Escrito no tablet.', '', '', '', '', ''], guardadoEm: `${DIA}T14:20:00.000Z` }]);
    await p.click('#riGuardar'); await ateQue(() => p.isVisible('#riEscolha [data-lado=meu]'), 6000);
    ok(obsDe((await ler(P)).ris[0]) === 'Escrito no tablet.' && await valorDe(p, '#tmFeito') === 'Escrito no telemóvel.', '2: o relatório mudado noutro aparelho não se apaga em silêncio, e o texto deste fica no ecrã', obsDe((await ler(P)).ris[0]));
    // Desde 28/12/2026 mostra os dois textos e escolhe-se (registo-visita-semana, R); o que não fica vai para o histórico.
    ok(/Escrito no telemóvel\./.test(await p.innerText('#riEscolha')) && /Escrito no tablet\./.test(await p.innerText('#riEscolha')), '2: mostra-se o que é de cada um', await p.innerText('#riEscolha').catch(() => ''));
    await p.click('#riEscolha [data-lado=meu]'); await p.click('#riEscolheOk');
    ok(await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Escrito no telemóvel.', 5000) && /Escrito no tablet/.test(JSON.stringify((await ler(P)).historico)), '2: escolher o deste telemóvel fica com ele, e o outro texto fica no histórico');
    await fecha('2 (dois aparelhos)');
  }
};

// ---------- 6. Visita para orçamento, e «É preciso voltar» ----------
CASOS[6] = async () => {
  const fecho = (p) => botoes(p, '#tmFimVisita');
  {
    const P = await cria({ tipo: 'instalacao', descricao: 'Orçamento para ar condicionado na sala' }), M = await marca(P, '10:00', '11:00', 'visita'), { p, fecha } = await entrar('10:00', { largura: 360, altura: 740 });
    await comeca(p, M, P);
    const bs = await fecho(p);
    ok(bs[0]?.t === 'Precisa de orçamento' && bs[0].cheio && bs.filter((b) => b.cheio).length === 1, '6: na visita para orçamento, o botão principal é «Precisa de orçamento»', bs);
    ok(!bs.some((b) => /Concluir e assinar/.test(b.t)) && bs.some((b) => b.t === 'É preciso voltar'), '6: sem «Concluir e assinar», e com «É preciso voltar»', bs);
    ok(await cabe(p), '6: nada transborda a 360x740');
    await captura(p, '6-orcamento-360');
    await p.click('#tmOrcamento').catch(() => {});
    ok(/hora/.test(await aviso(p)) && (await ler(P)).estado === 'visita_marcada', '6: sem o fim e o que se viu, diz o que falta', await aviso(p));
    await p.click('#tmAgora'); await p.fill('#tmFim-texto', '1040');
    await p.fill('#tmFeito', 'Sala com 30 m2, parede exterior livre. Uma máquina de 12000 BTU.');
    await p.click('#tmOrcamento').catch(() => {});
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'orcamento_por_fazer' ? x : null; }, 6000) || await ler(P);
    ok(d.estado === 'orcamento_por_fazer' && /orçamento/i.test(d.proximaAcao) && !d.entregaTecnica, '6: o pedido passa a «Orçamento por fazer», com a próxima ação', [d.estado, d.proximaAcao]);
    ok(d.ris.length === 1 && d.ris[0].concluidaNao && !d.ris[0].concluidaSim && horasDe(d.ris[0]) === '10:00-10:40' && /30 m2/.test(obsDe(d.ris[0])), '6: com as horas e o que se viu no relatório', d.ris[0] && [horasDe(d.ris[0]), obsDe(d.ris[0])]);
    ok(/Precisa de orçamento/i.test(d.historico.map((x) => x.texto).join('\n')), '6: e a nota no histórico');
    ok(await ateQue(async () => (await estadoMarc(M)) === 'feita', 6000), '6: a marcação fica feita', await estadoMarc(M));
    ok(await ateQue(async () => !(await p.isVisible('#riWrap')), 3000), '6: e volta a «O meu dia»');
    await fecha('6 (orçamento)');
  }
  // Os outros casos têm o botão de sempre.
  for (const [nome, extra, tipo] of [['numa avaria', {}, 'reparacao'], ['numa visita de um orçamento já aceite', { tipo: 'instalacao', num: 'ORC0009_2028', dataAceite: '2028-03-01' }, 'visita'], ['numa visita de um trabalho em execução', { tipo: 'instalacao', estado: 'em_execucao' }, 'visita']]) {
    const P = await cria(extra), M = await marca(P, '10:00', '11:00', tipo), { p, fecha } = await entrar('10:00', { largura: 360, altura: 740 });
    await comeca(p, M, P);
    const bs = await fecho(p);
    ok(bs[0]?.t === 'Concluir e assinar' && bs[0].cheio && bs.filter((b) => b.cheio).length === 1 && bs.some((b) => b.t === 'Falta uma peça') && bs.some((b) => b.t === 'É preciso voltar'), `6: ${nome}, «Concluir e assinar» continua o principal, com «Falta uma peça» e «É preciso voltar»`, bs);
    if (tipo === 'reparacao') {
      await captura(p, '6-avaria-360');
      await p.fill('#tmFim-texto', '1020'); await p.fill('#tmFeito', 'Sem acesso à cobertura.');
      await p.click('#tmVoltar').catch(() => {}); await espera(150);
      await p.click('#tmConfirmarVoltar').catch(() => {});
      ok(/porqu/i.test(await aviso(p)) && (await ler(P)).estado === 'visita_marcada', '6: «É preciso voltar» pede o porquê', await aviso(p));
      ok(await cabe(p), '6: o porquê cabe a 360x740');
      await captura(p, '6-voltar-360');
      await p.fill('#tmPorque', 'O porteiro só está na quinta').catch(() => {});
      await p.click('#riGuardar'); await ateQue(async () => (await ler(P)).ris[0].voltarRascunho, 5000);
      let d = await ler(P);
      ok(d.estado === 'visita_marcada' && !d.ris[0].concluidaNao && d.ris[0].voltarRascunho === 'O porteiro só está na quinta', '6: guardar em rascunho guarda o porquê sem avisar o escritório', [d.estado, d.ris[0].voltarRascunho]);
      await fechaRI(p); await abreRelatorio(p, M);
      ok(await valorDe(p, '#tmPorque') === 'O porteiro só está na quinta' && await p.isVisible('#tmConfirmarVoltar'), '6: e continua lá ao abrir outra vez');
      await p.click('#tmConfirmarVoltar').catch(() => {});
      d = await ateQue(async () => { const x = await ler(P); return x.estado === 'visita_por_marcar' ? x : null; }, 6000) || await ler(P);
      ok(d.estado === 'visita_por_marcar' && /quinta/.test(d.proximaAcao) && d.ris[0].concluidaNao && !d.ris[0].voltarRascunho && /É preciso voltar: O porteiro/.test(obsDe(d.ris[0])), '6: o pedido volta a «Visita por marcar» com o motivo', [d.estado, d.proximaAcao, obsDe(d.ris[0])]);
      ok(await ateQue(async () => (await estadoMarc(M)) === 'feita', 6000), '6: e a marcação fica feita', await estadoMarc(M));
    }
    await fecha('6 (' + nome + ')');
  }
};

// ---------- 7. «Fechar o trabalho» é sempre da marcação em causa ----------
CASOS[7] = async () => {
  const manha = (M) => ri('riManha', M, { visitaRapida: true, linhas: [linha('09:00', '10:00')], obs: ['Diagnóstico da sonda. · Falta: Sonda de temperatura'], concluidaNao: true, pecaPendente: 'Sonda de temperatura', totalMin: 60 });
  const fechar = async (p, M) => { await p.click(card(M) + ' .td-b button:has-text("Fechar o trabalho")'); await p.waitForSelector('#fcForm'); await espera(200); };
  const assinaFecho = async (p) => { await p.locator('#fc-ass').scrollIntoViewIfNeeded(); await espera(200); await risca(p, '#fc-ass'); };
  const guarda = (p) => p.locator('#fcForm button:has-text("Guardar")').locator('visible=true').first().click();
  // De manhã faltou a peça; à tarde fecha-se pelo cartão, sem relatório da tarde.
  {
    const P = await cria(), A = await marca(P, '09:00', '10:00'), B = await marca(P, '16:00', '17:00');
    await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${A}`);
    await poeRis(P, [manha(A)], { chegadas: { [A]: `${DIA}T09:00:00.000Z`, [B]: `${DIA}T16:00:00.000Z` } });
    const antes = (await ler(P)).ris[0], { p, fecha } = await entrar('17:00');
    await fechar(p, B);
    ok(await p.isVisible('#fc-feito') && !(await p.$('#fc-ri')), '7: no regresso do mesmo dia, sem relatório da tarde, pede o que foi feito');
    ok(await valorDe(p, '#fc-ini') === '16:00' && await valorDe(p, '#fc-fim') === '17:00', '7: com as horas da visita da tarde', [await valorDe(p, '#fc-ini'), await valorDe(p, '#fc-fim')]);
    await captura(p, '7-tarde');
    if (await p.isVisible('#fc-feito')) await p.fill('#fc-feito', 'Sonda substituída.');
    await p.check('input[name="fc-estado"][value="concluido"]');
    if (await p.isVisible('#fc-ass')) await assinaFecho(p);
    await mudaPedido(P, { notas: 'O escritório escreveu entretanto' });
    await guarda(p);
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'por_faturar' ? x : null; }, 6000) || await ler(P);
    ok(d.notas === 'O escritório escreveu entretanto' && d.estado === 'por_faturar', '7: com o pedido mudado pelo meio, guarda à primeira e fica a nota do escritório', [d.estado, d.notas]);
    ok(d.ris.length === 2 && JSON.stringify(d.ris[0]) === JSON.stringify(antes), '7: o relatório da manhã fica intacto', [d.ris.length, JSON.stringify(d.ris[0]).length, JSON.stringify(antes).length]);
    const t = d.ris[1] || {};
    ok(Number(t.marcacao) === B && t.linhas && horasDe(t) === '16:00-17:00' && obsDe(t) === 'Sonda substituída.' && t.concluidaSim && !!t.assTec, '7: a tarde tem um relatório próprio, com as horas e o texto dela', t.linhas && [t.marcacao, B, horasDe(t), obsDe(t)]);
    ok(d.entregaTecnica?.ri === t.id, '7: e é esse que segue para o escritório', d.entregaTecnica);
    ok(await ateQue(async () => (await estadoMarc(B)) === 'feita', 6000), '7: a marcação da tarde fica feita', await estadoMarc(B));
    await fecha('7 (tarde sem relatório)');
  }
  // O mesmo pela ficha do pedido (sem tocar no cartão), e com o relatório da tarde começado e vazio.
  {
    const P = await cria(), A = await marca(P, '09:00', '10:00'), B = await marca(P, '16:00', '17:00');
    await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${A}`);
    await poeRis(P, [manha(A), ri('riTarde', B, { linhas: [] })], { chegadas: { [B]: `${DIA}T16:00:00.000Z` } });
    const antes = (await ler(P)).ris[0], { p, fecha } = await entrar('17:00');
    await p.click(card(B) + ' .td-cli');
    await p.waitForSelector('#sheetWrap:not([hidden]) #btnFecharT'); await p.click('#btnFecharT'); await p.waitForSelector('#fcForm'); await espera(200);
    ok(await p.isVisible('#fc-feito'), '7: pela ficha, também pede o que foi feito à tarde');
    if (await p.isVisible('#fc-feito')) await p.fill('#fc-feito', 'Sem acesso à máquina.');
    await p.check('input[name="fc-estado"][value="voltar"]'); await p.fill('#fc-porque', 'O cliente saiu');
    await guarda(p);
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'visita_por_marcar' ? x : null; }, 6000) || await ler(P);
    ok(d.ris.length === 2 && JSON.stringify(d.ris[0]) === JSON.stringify(antes) && d.ris[1].id === 'riTarde' && /Sem acesso/.test(obsDe(d.ris[1])) && horasDe(d.ris[1]) === '16:00-17:00', '7: escreve no relatório da tarde que já estava começado, e a manhã fica intacta', d.ris.map((x) => [x.id, horasDe(x), obsDe(x)]));
    ok(await ateQue(async () => (await estadoMarc(B)) === 'feita', 6000), '7: e a marcação da tarde fica feita', await estadoMarc(B));
    await fecha('7 (pela ficha)');
  }
  // Pela ficha, uma visita antiga que ninguém deu por feita não é a de hoje; e o relatório de hoje começado na ficha (sem
  // marcação) continua a valer quando o pedido só tem uma visita hoje.
  {
    const P = await cria({ estado: 'em_execucao' }), V = await marca(P, '09:00', '10:00', 'visita', '2028-03-01'), { p, fecha } = await entrar('15:00');
    const pelaFicha = async (id) => { await p.evaluate((h) => { location.hash = h; }, '#p/' + id); await p.waitForSelector('#sheetWrap:not([hidden]) #btnFecharT'); await p.click('#btnFecharT'); await p.waitForSelector('#fcForm'); await espera(200); };
    await pelaFicha(P);
    await p.fill('#fc-feito', 'Primeiro dia da obra.'); await p.check('input[name="fc-estado"][value="voltar"]'); await p.fill('#fc-porque', 'Continua amanhã'); await guarda(p);
    const d = await ateQue(async () => { const x = await ler(P); return x.ris?.length ? x : null; }, 6000);
    ok(!!d && d.ris[0].dataInicio === DIA && Number(d.ris[0].marcacao) !== V, '7: uma visita antiga por fechar não fica com o trabalho de hoje', d && [d.ris[0].dataInicio, d.ris[0].marcacao]);
    const Q = await cria(), A = await marca(Q, '14:00', '15:00');
    await poeRis(Q, [ri('riFicha', undefined, { linhas: [linha('14:00', '14:50')], obs: ['Escrito pela ficha.'] })], { chegadas: { [A]: `${DIA}T14:00:00.000Z` } });
    await reler(p); await pelaFicha(Q);
    ok(!!(await p.$('#fc-ri')) && !(await p.$('#fc-feito')), '7: o relatório de hoje começado na ficha não se pede outra vez');
    await fecha('7 (ficha, visita antiga)');
  }
  // O relatório da visita já tem tudo: não se pede outra vez. E quando lhe falta só o texto, pede-se só o texto.
  for (const [nome, x, texto] of [['com tudo escrito', { visitaRapida: true, linhas: [linha('09:00', '10:00')], obs: ['Sonda trocada.'] }, false], ['só com as horas', { visitaRapida: true, linhas: [linha('09:00', '10:00')] }, true]]) {
    const P = await cria(), A = await marca(P, '09:00', '10:00');
    await poeRis(P, [ri('riDia', A, x)], { chegadas: { [A]: `${DIA}T09:00:00.000Z` } });
    const { p, fecha } = await entrar('10:00');
    await fechar(p, A);
    ok(!!(await p.$('#fc-ri')) && !(await p.$('#fc-ini')) && !!(await p.$('#fc-feito')) === texto, `7: ${nome}, ${texto ? 'pede só o que foi feito' : 'só pergunta como ficou'}`, [!!(await p.$('#fc-ri')), !!(await p.$('#fc-feito')), !!(await p.$('#fc-ini'))]);
    if (texto) { await captura(p, '7-falta-texto'); await p.check('input[name="fc-estado"][value="concluido"]'); await guarda(p); ok(/foi feito/.test(await p.innerText('#t-err').catch(() => '')) && (await ler(P)).estado === 'visita_marcada', '7: e não fecha sem ele'); await p.fill('#fc-feito', 'Sonda trocada.').catch(() => {}); }
    await p.check('input[name="fc-estado"][value="concluido"]');
    await assinaFecho(p); await guarda(p);
    const d = await ateQue(async () => { const y = await ler(P); return y.estado === 'por_faturar' ? y : null; }, 6000) || await ler(P);
    ok(d.ris.length === 1 && d.ris[0].id === 'riDia' && horasDe(d.ris[0]) === '09:00-10:00' && obsDe(d.ris[0]) === 'Sonda trocada.' && !!d.ris[0].assTec, `7: ${nome}, fecha com o mesmo relatório`, d.ris.map((y) => [y.id, horasDe(y), obsDe(y)]));
    await fecha('7 (' + nome + ')');
  }
};

// ---------- 13. A peça já usada não volta a faltar ----------
CASOS[13] = async () => {
  const peca = { desc: 'Sonda de temperatura', adq: false, stk: true, cli: false, qtd: '1', vun: '', vtot: '' };
  const v1 = (M) => ri('ri1', M, { visitaRapida: true, dataInicio: '2028-03-01', linhas: [linha('09:00', '10:00')], obs: ['Diagnóstico. · Falta: Sonda de temperatura'], concluidaNao: true, pecaPendente: 'Sonda de temperatura' });
  const v2 = (M, x) => ri('ri2', M, { visitaRapida: true, dataInicio: '2028-03-02', linhas: [linha('09:00', '10:00')], obs: ['Segunda visita.'], ...x });
  for (const [nome, x, mostra] of [
    ['usada numa visita que ficou concluída', { concluidaSim: true, assTec: ASS, materiais: [peca] }, false],
    ['usada numa visita que ficou por acabar', { concluidaNao: true, materiais: [peca] }, false],
    ['numa visita posterior concluída sem a usar', { concluidaSim: true, assTec: ASS }, false],
    ['com uma visita posterior sem acesso', { concluidaNao: true, obs: ['Ninguém em casa. · É preciso voltar: o cliente saiu'] }, true],
  ]) {
    const P = await cria(), A = await marca(P, '09:00', '10:00', 'reparacao', '2028-03-01'), B = await marca(P, '09:00', '10:00', 'reparacao', '2028-03-02'), C = await marca(P, '09:00', '10:00');
    await bd.sql(`update public.marcacoes set estado = 'feita' where id in (${A}, ${B})`);
    await poeRis(P, [v1(A), v2(B, x)]);
    const { p, fecha } = await entrar('09:00');
    const t = await p.innerText(card(C));
    ok(/Sonda/.test(t) === mostra, `13: peça ${nome}: o cartão ${mostra ? 'ainda a mostra' : 'já não a mostra em falta'}`, t);
    await comeca(p, C, P);
    ok(!!(await p.$('#tmUsar')) === mostra, `13: peça ${nome}: ${mostra ? 'com' : 'sem'} o botão «Usei»`);
    await fecha('13 (' + nome + ')');
  }
};

// ---------- 16. A peça por pedir vê-se no relatório completo ----------
CASOS[16] = async () => {
  const P = await cria(), M = await marca(P, '14:00', '15:00');
  let { p, fecha } = await entrar('14:00');
  await comeca(p, M, P);
  await p.fill('#tmFeito', 'Diagnóstico feito.');
  await p.click('#tmPendente'); await p.fill('#tmFalta', 'Placa eletrónica');
  await p.click('#tmModo'); await espera(300);
  const ve = (q) => q.$$eval('#riAjuda *', (es) => es.filter((e) => !e.children.length && e.getClientRects().length).map((e) => e.textContent).join(' ')).catch(() => '');
  ok(/Peça por pedir: Placa eletrónica/.test(await p.innerText('#riAjuda')), '16: no telemóvel, o relatório completo diz «Peça por pedir: ...»', await ve(p));
  await captura(p, '16-telemovel');
  await p.click('#riGuardar'); await ateQue(async () => (await ler(P)).ris[0].pecaRascunho === 'Placa eletrónica'); await espera(300);
  await fecha('16 (telemóvel)');
  const T = await entrar('14:10', { largura: 1180, altura: 820 });
  await abreRelatorio(T.p, M);
  ok(/Peça por pedir: Placa eletrónica/.test(await T.p.innerText('#riAjuda')), '16: no tablet também se vê');
  await captura(T.p, '16-tablet');
  ok(!/Placa eletrónica/.test(await T.p.innerText('#riPg')) && !(await T.p.$$eval('#riPg input', (es) => es.some((e) => /Placa eletrónica/.test(e.value)))), '16: sem ir para a folha');
  await T.p.evaluate(() => document.body.classList.add('a-imprimir-ri')); await T.p.emulateMedia({ media: 'print' });
  ok(!(await T.p.isVisible('#riAjuda')), '16: nem para o papel');
  await T.p.emulateMedia({ media: 'screen' }); await T.p.evaluate(() => document.body.classList.remove('a-imprimir-ri'));
  // No tablet pede-se em «Fechar o trabalho», com a peça já escrita; depois deixa de estar «por pedir».
  await fechaRI(T.p);
  await T.p.click(card(M) + ' .td-b button:has-text("Fechar o trabalho")'); await T.p.waitForSelector('#fcForm'); await espera(200);
  await T.p.check('input[name="fc-estado"][value="falta"]');
  ok(await valorDe(T.p, '#fc-falta') === 'Placa eletrónica', '16: «Fechar o trabalho» já traz a peça escrita', await valorDe(T.p, '#fc-falta'));
  await T.p.fill('#fc-falta', 'Placa eletrónica');
  await T.p.locator('#fcForm button:has-text("Guardar")').locator('visible=true').first().click();
  const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'espera_fornecedor' ? x : null; }, 6000) || await ler(P);
  ok(d.ris[0].pecaPendente === 'Placa eletrónica' && !d.ris[0].pecaRascunho, '16: e depois de pedida deixa de estar por pedir', [d.ris[0].pecaPendente, d.ris[0].pecaRascunho]);
  await T.fecha('16 (tablet)');
};

// ---------- 17. A linha de horas cabe no papel ----------
CASOS[17] = async () => {
  const longo = 'Verificação completa da unidade interior e da exterior, limpeza dos filtros e da turbina, medição das pressões, substituição da sonda de temperatura e do condensador do ventilador, teste de arrefecimento durante vinte minutos com o cliente.';
  const pedido = 'O ar condicionado do quarto principal não arrefece desde sexta-feira e a unidade exterior faz um barulho muito alto durante a noite\nLigar antes';
  // Imprimir não avisa de texto cortado, no telemóvel nem no computador do escritório.
  const imprime = async (q, nome, onde) => {
    await q.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; }; });
    const antes = q.dlg.length;
    await q.click('#riImprimir');
    ok(await ateQue(async () => (await q.evaluate(() => window.__imp)) > 0, 4000), `17: ${nome}, imprime ${onde}`);
    const ds = q.dlg.slice(antes).filter((x) => /cortado|não cabe/.test(x));
    ok(ds.length === 0, `17: ${nome}, imprimir ${onde} não avisa de texto cortado`, ds);
  };
  const feitos = [];
  for (const [nome, descricao, desc] of [['com um pedido curto', 'O quarto não arrefece', /^O quarto não arrefece$/], ['com um pedido comprido', pedido, /^O ar condicionado do quarto principal .*…$/], ['com um pedido sem descrição', '', /^Verificação completa .*…$/]]) {
    const P = await cria({ descricao }), M = await marca(P, '11:00', '14:00'), { p, fecha } = await entrar('11:00');
    await comeca(p, M, P);
    await p.fill('#tmFim-texto', '1400'); await p.fill('#tmFeito', longo);
    await p.click('#riGuardar');
    const d = await ateQue(async () => { const x = (await ler(P)).ris[0]; return horasDe(x) ? x : null; }, 5000) || (await ler(P)).ris[0];
    const ds = d.linhas.filter((l) => l.ini).map((l) => l.desc);
    ok(ds.length === 2 && ds.every((x) => desc.test(x) && x.length <= 70), `17: ${nome}, as linhas de horas levam uma descrição curta`, ds);
    ok(obsDe(d) === longo, `17: ${nome}, o texto inteiro fica nas observações`, obsDe(d));
    await espera(300);
    await fechaRI(p); await abreRelatorio(p, M);
    ok(await rapido(p) && await valorDe(p, '#tmFeito') === longo, `17: ${nome}, e continua no registo rápido com o texto inteiro`);
    await p.click('#tmModo'); await espera(200); await imprime(p, nome, 'no telemóvel');
    await fecha(`17 (${nome})`);
    feitos.push([nome, P]);
  }
  // «Fechar o trabalho» com um pedido comprido: a mesma regra.
  const P = await cria({ descricao: pedido }), M = await marca(P, '09:00', '10:00'), { p, fecha } = await entrar('10:00');
  await p.click(card(M) + ' .td-b button:has-text("Fechar o trabalho")'); await p.waitForSelector('#fcForm'); await espera(200);
  await p.fill('#fc-feito', longo); await p.check('input[name="fc-estado"][value="voltar"]'); await p.fill('#fc-porque', 'Falta o escadote');
  await p.locator('#fcForm button:has-text("Guardar")').locator('visible=true').first().click();
  const d = await ateQue(async () => { const x = await ler(P); return x.ris?.length ? x.ris[0] : null; }, 6000);
  ok(!!d && d.linhas[0].desc.length <= 70 && /…$/.test(d.linhas[0].desc) && obsDe(d).startsWith(longo), '17: «Fechar o trabalho» também põe uma descrição curta na linha', d && d.linhas[0].desc);
  await fecha('17 (fechar)');
  feitos.push(['fechado em «Fechar o trabalho»', P]);
  const E = await entrar('15:00', { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
  for (const [nome, id] of feitos) {
    await E.p.evaluate((h) => { location.hash = h; }, '#p/' + id);
    await E.p.waitForFunction((n) => { const e = document.querySelector('#sheetWrap:not([hidden]) .ri-lst button'); return e && document.getElementById('sheetWrap').innerText.includes(n); }, id, { timeout: 8000 });
    await E.p.click('#sheetWrap .ri-lst button:has-text("Abrir")'); await E.p.waitForSelector('#riPg input'); await espera(300);
    ok(await E.p.$$eval('#riPg .ri-wrap-int input[aria-label="Descrição"], #riPg .ri-obs .rf', (es) => es.every((e) => e.scrollWidth <= e.clientWidth + 1)), `17: ${nome}, no papel nenhuma linha fica cortada`);
    await imprime(E.p, nome, 'no computador');
    await fechaRI(E.p);
  }
  await E.fecha('17 (escritório)');
};

// ---------- A. Começar antes da hora de estar no cliente ----------
CASOS.A = async () => {
  const P = await cria(), M = await marca(P, '09:00', '10:00'), { p, fecha } = await entrar('08:40');
  await comeca(p, M, P);
  ok(await valorDe(p, '#tmIni') === '08:40', 'A: a hora a que chegou é a que aparece', await valorDe(p, '#tmIni'));
  await p.fill('#tmIni-texto', '0835'); await p.fill('#tmFim-texto', '0930'); await p.fill('#tmFeito', 'Gás reposto.');
  ok(/09:00/.test(await p.innerText('#tmVisita .tm-form').catch(() => '')), 'A: há um aviso com a hora de estar no cliente', await p.innerText('#tmVisita .tm-form'));
  ok(await p.$eval('#tmVisita', (e) => !e.querySelector('[aria-invalid=true]')) && !(await aviso(p)), 'A: que não é um erro');
  await captura(p, 'A-0835');
  await p.click('#riGuardar');
  ok(await ateQue(async () => horasDe((await ler(P)).ris[0]) === '08:35-09:30', 5000), 'A: guarda as 08:35', horasDe((await ler(P)).ris[0]));
  await espera(300);
  await p.click('#tmAssinar'); await espera(200);
  ok(await p.isVisible('#assinaturaGrande'), 'A: e deixa assinar');
  await risca(p, '#assinaturaTela'); await p.click('#assinaturaAplicar'); await p.waitForSelector('#riEntregar'); await p.click('#riEntregar');
  const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'por_faturar' ? x : null; }, 6000);
  ok(!!d && d.ris[0].totalMin === 55 && d.ris[0].horasNormais === '0:55', 'A: e entregar', d && [d.ris[0].totalMin, d.ris[0].horasNormais]);
  await fecha('A');
  // Às nove em ponto não há aviso.
  const Q = await cria(), N = await marca(Q, '09:00', '10:00'), T = await entrar('09:00');
  await comeca(T.p, N, Q);
  ok(!/hora de estar no cliente/.test(await T.p.innerText('#tmVisita')), 'A: às 09:00 não há aviso nenhum');
  await T.fecha('A (09:00)');
};

// ---------- O percurso simples: 8 ações, com e sem rede ----------
CASOS.P = async () => {
  for (const [largura, altura] of [[360, 740], [390, 844]]) for (const rede of [true, false]) {
    const onde = `percurso ${largura}x${altura} ${rede ? 'com' : 'sem'} rede`;
    const P = await cria(), M = await marca(P, '10:00', '11:00'), { ctx, p, fecha } = await entrar('10:00', { largura, altura, limpo: !rede });
    if (!rede) await ctx.setOffline(true);
    let acoes = 0; const toca = async (sel) => { await p.locator(sel).locator('visible=true').first().tap(); acoes++; };
    await toca(card(M) + ' .tm-chegar'); await p.waitForSelector(card(M) + ' .td-cheg'); await espera(200);
    await toca(card(M) + ' button:has-text("Começar relatório")'); await p.waitForSelector('#tmFeito'); await espera(500);
    await ctx.clock.setFixedTime(hora('10:50'));
    ok(await cabe(p), `${onde}: nada transborda`);
    await captura(p, `percurso-${largura}-${rede ? 'rede' : 'semrede'}-1`);
    await toca('#tmAgora');
    await p.fill('#tmFeito', 'Condensador trocado, arrefece bem.'); acoes++;
    const alvos = await p.$$eval('#tmFimVisita button', (bs) => bs.map((b) => Math.round(b.getBoundingClientRect().height)));
    ok(alvos.every((x) => x >= 44), `${onde}: os botões do fim têm 44 px ou mais`, alvos);
    await toca('#tmAssinar'); await risca(p, '#assinaturaTela'); acoes++;
    await toca('#assinaturaAplicar'); await p.waitForSelector('#riEntregar');
    await captura(p, `percurso-${largura}-${rede ? 'rede' : 'semrede'}-2`);
    await toca('#riEntregar'); await p.waitForSelector('#riWrap', { state: 'hidden' });
    ok(acoes === 8, `${onde}: 8 ações do princípio ao fim`, acoes);
    if (!rede) { ok(!(await ler(P)).entregaTecnica, `${onde}: a entrega fica no aparelho`); await ctx.setOffline(false); await reler(p); }
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'por_faturar' ? x : null; }, 15000);
    ok(!!d && d.ris.length === 1 && horasDe(d.ris[0]) === '10:00-10:50' && obsDe(d.ris[0]) === 'Condensador trocado, arrefece bem.' && !!d.ris[0].assTec, `${onde}: chega ao escritório com as horas, o texto e a assinatura`, d && [horasDe(d.ris[0]), obsDe(d.ris[0])]);
    ok(await ateQue(async () => (await estadoMarc(M)) === 'feita', 15000), `${onde}: e a marcação fica feita`, await estadoMarc(M));
    ok(p.dlg.length === 0, `${onde}: sem perguntas do browser`, p.dlg);
    await fecha(onde);
  }
};

try {
  await prepara('registo-visita-casos');
  stub.validade = 3 * 366 * 86400;
  const pedidos = process.argv.slice(2);
  for (const k of Object.keys(CASOS)) if (!pedidos.length || pedidos.includes(k)) {
    // Um caso que rebenta conta como falha e não esconde os seguintes.
    const t0 = Date.now();
    try { await CASOS[k](); } catch (e) { ok(false, `${k}: exceção: ${String((e && e.message) || e).slice(0, 400)}`); }
    if (process.env.CASOS_TEMPOS) console.log(`caso ${k}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  await fim();
} catch (e) { await rebentou(e); }
