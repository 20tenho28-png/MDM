/* Registo: a semana do técnico, terceira revisão (28/12/2026). Postgres local com os SQL de produção e dados inventados
   (website/tests/registo/), stub do Supabase, Chromium com o relógio parado numa semana de 2028. Os números são os dos
   problemas da revisão:
   1. Nada do que se escreveu fica para trás numa entrega: o rascunho de outro relatório do pedido abre-se, guarda-se e a
      entrega segue; o cartão «Feita» diz o que não chegou a entrar.
   2. As horas do mesmo técnico no mesmo dia contam uma só vez na folha de obra, e a lista dos relatórios vê-se sempre.
   3. «Fechar o trabalho» guarda o que se escreve no aparelho e repõe-no.
   4. No próprio dia o fim fica por preencher, com «Agora»; a hora que vem da marcação diz-se.
   5. Dois técnicos entregam sem rede: fica a entrega que lá está, sem perguntar, e entram os dois relatórios.
   6. «Hoje» abre sempre o dia do técnico, e o aviso da tarefa diária é só do Admin.
   7. No telemóvel, um relatório só para ler mostra as observações inteiras; numa obra, o dia atual fica à vista.
   Uso: node website/tests/registo-tecnico-casos.mjs [n.º do caso ...] (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED } from './registo/comum.mjs';

const TEC = 'Técnico Teste', AJU = 'Ajudante Fictício';
const CAJU = { email: 'ajudante@registo-teste.invalid', senha: 'teste-ajudante', nome: AJU };
const SEG = '2028-03-13', TER = '2028-03-14', QUA = '2028-03-15', QUI = '2028-03-16', SEX = '2028-03-17'; // hora de inverno: Lisboa é UTC
const quando = (t) => new Date(`${t.replace(' ', 'T')}:00Z`);
const CAP = process.env.CASOS_CAPTURAS || '';
const captura = async (p, nome) => { if (CAP) { fs.mkdirSync(CAP, { recursive: true }); await p.screenshot({ path: path.join(CAP, nome + '.png') }); } };
const linhaBd = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const ler = async (id) => (await linhaBd(id)).dados;
const estadoMarc = async (n) => (await bd.sql(`select estado from public.marcacoes where id = ${n}`)).trim();
const txt = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;

// Um pedido inventado por caso, com a visita marcada.
let nPed = 40;
async function cria(extra = {}) {
  const id = PED(nPed++);
  await bd.sql('delete from public.marcacoes');
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${txt({
    cliente: 'Cliente Fictício ' + id.slice(3, 7), estado: 'visita_marcada', tipo: 'reparacao', descricao: 'O quarto não arrefece', proximaAcao: 'Fazer a visita', entrouNoEstado: '2028-03-10T10:00:00.000Z', ...extra })}, 1, now(), 'chefe@registo-teste.invalid' from public.pedidos where id = '${PED(2)}'`);
  return id;
}
async function marca(id, ini, fim, tipo = 'reparacao', dois = false) {
  const t = (n) => `(select id from public.tecnicos where nome = '${n}')`;
  return Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) values ('${id}', '${tipo}', array[${t(TEC)}${dois ? ', ' + t(AJU) : ''}], '${ini}+00', '${fim}+00', 'confirmada', 'escritorio') returning id`)).trim().split('\n')[0]);
}
const mudaPedido = (id, patch) => bd.sql(`update public.pedidos set dados = dados || ${txt(patch)}, versao = versao + 1 where id = '${id}'`);
const VAZIAS = (n, x) => Array.from({ length: n }, () => ({ ...x }));
const linha = (ini, fim, tec = TEC, data = '13/03/2028', desc = 'O quarto não arrefece') => ({ desc, tec, data, ini, fim });
function ri(id, marcacao, dia, x = {}) {
  const { linhas = [], materiais = [], obs = [], ...resto } = x;
  return { id, grupo: id, num: '', dataInicio: dia, tecResp: TEC, outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 2', contacto: '900 000 002', tipo: {}, tipoOutro: '',
    linhas: linhas.concat(VAZIAS(10 - linhas.length, { desc: '', tec: '', data: '', ini: '', fim: '' })),
    materiais: materiais.concat(VAZIAS(12 - materiais.length, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })),
    obs: obs.concat(Array(6 - obs.length).fill('')), horasNormais: '', horasExtras: '', horasMao: false, orcSim: false, orcNao: false, orcNum: '', taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
    concluidaNao: false, concluidaSim: false, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'O quarto não arrefece', equip: [], ...(marcacao == null ? {} : { marcacao }), guardadoEm: `${dia}T18:00:00.000Z`, ...resto };
}
const ASS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const horasDe = (d) => ((d && d.linhas) || []).filter((l) => l.ini || l.fim).map((l) => l.ini + '-' + l.fim).join(' ');
const obsDe = (d) => ((d && d.obs) || []).filter(Boolean).join(' ');

// As perguntas do browser respondem-se com p.aceita (sim por omissão) e ficam em p.dlg. p.toques conta os toques.
async function entrar(t, { largura = 390, altura = 844, conta = CONTAS.tecnico, tatil = true } = {}) {
  const ctx = await aparelho({ largura, altura, tatil });
  await ctx.clock.setFixedTime(quando(t));
  const p = await abre(ctx);
  p.dlg = []; p.aceita = true; p.toques = 0;
  p.on('dialog', (d) => { p.dlg.push(d.message()); (p.aceita ? d.accept() : d.dismiss()).catch(() => {}); });
  await entra(p, conta);
  await p.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await p.waitForLoadState('networkidle');
  if (conta === CONTAS.tecnico || conta === CAJU) await p.waitForSelector('#hjFila .td-c, #hjFila .td-vazio');
  await espera(300);
  p.dlg.length = 0;
  return { ctx, p, relogio: (h) => ctx.clock.setFixedTime(quando(h)), fecha: async (quem) => { ok(ctx.erros.length === 0, quem + ': sem erros de JavaScript', ctx.erros); await ctx.close(); } };
}
const escritorio = (t) => entrar(t, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
const card = (n) => `#hjFila .td-c[data-marc="${n}"]`;
// Toca com o dedo, como uma pessoa: falha se o botão estiver tapado, e espera mais do que o meio segundo do toque repetido.
async function toca(p, sel) {
  const l = p.locator(sel).locator('visible=true').first();
  await l.tap({ timeout: 5000 }); p.toques++; await espera(600);
}
const poe = async (p, sel, t) => { await p.locator(sel).locator('visible=true').first().fill(t); await espera(120); };
async function risca(p, sel) {
  await p.evaluate(() => { document.getElementById('toast').hidden = true; }); // o aviso de antes já passou
  await p.locator(sel).scrollIntoViewIfNeeded(); await espera(200);
  const b = await p.locator(sel).boundingBox();
  await p.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.4); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.75, { steps: 4 }); await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.3, { steps: 4 }); await p.mouse.up();
  await espera(200);
}
const assina = async (p, bt = '#tmAssinar') => { await toca(p, bt); await p.waitForSelector('#assinaturaTela', { timeout: 4000 }); await risca(p, '#assinaturaTela'); await toca(p, '#assinaturaAplicar'); };
const valorDe = (p, sel) => p.$eval(sel, (e) => e.value).catch(() => null);
const texto = (p, sel) => p.$eval(sel, (e) => (e.hidden || !e.getClientRects().length ? '' : e.innerText.replace(/\s+/g, ' '))).catch(() => '');
const toast = (p) => p.$eval('#toast', (e) => (e.hidden ? '' : e.innerText.replace(/\s+/g, ' ')));
const cheios = (p, sel) => p.$$eval(sel + ' button', (bs) => bs.filter((b) => b.getClientRects().length && b.classList.contains('btn') && !b.classList.contains('btn-ghost')).map((b) => b.textContent.trim()).join('|'));
const recup = (p) => texto(p, '#riRecuperado');
const rascunhos = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('registo-rasc-')));
const entregue = async (id, ms = 6000) => await ateQue(async () => { const x = await ler(id); return x.estado === 'por_faturar' ? x : null; }, ms) || await ler(id);
const reabre = async (p) => { await p.reload(); await p.waitForSelector('#hjFila .td-c, #hjFila .td-vazio, #sheetWrap:not([hidden])'); await p.waitForLoadState('networkidle'); await espera(500); };
// Cheguei e Começar: abre o relatório da visita.
async function comeca(p, n, id) {
  await toca(p, card(n) + ' .tm-chegar'); await p.waitForSelector(card(n) + ' .td-cheg');
  await toca(p, card(n) + ' .td-b button:has-text("Começar")'); await p.waitForSelector('#riWrap:not([hidden])');
  if (id) await ateQue(async () => ((await ler(id)).ris || []).some((x) => Number(x.marcacao) === n));
  await espera(400);
}
const fechaRI = async (p) => { await toca(p, '#riFechar'); await p.waitForSelector('#riWrap', { state: 'hidden' }); await espera(200); };
const fechar = async (p, n) => { await toca(p, card(n) + ' button:has-text("Fechar o trabalho")'); await p.waitForSelector('#fcForm'); await espera(350); };
const estado = (p, v) => p.locator(`label:has(input[name="fc-estado"][value="${v}"])`).first().click();
const corta = (p, on) => p.evaluate((x) => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !x }); window.dispatchEvent(new Event(x ? 'offline' : 'online')); }, on);
// As linhas de mão de obra da folha que o escritório prepara a partir da conferência.
async function folhaDe(E, id) {
  await E.p.evaluate((h) => { location.hash = h; }, '#p/' + id); await E.p.waitForSelector('#btnPrincipal'); await espera(400);
  await E.p.click('#btnPrincipal'); await E.p.waitForSelector('#riPrepararFolha:not([hidden])'); await espera(400);
  const dias = await texto(E.p, '#riDias'), diz = await texto(E.p, '#mdObra');
  await captura(E.p, 'conferir-' + id);
  await E.p.click('#riPrepararFolha'); await E.p.waitForSelector('#folhaWrap:not([hidden])'); await espera(500);
  const mo = await E.p.$$eval('#folha tr', (trs) => trs.map((t) => [(t.querySelector('input[aria-label="Designação"]') || {}).value, (t.querySelector('input[aria-label="Quantidade"]') || {}).value]).filter((x) => /Mão de obra/.test(x[0] || '')));
  return { dias, diz, mo, h: mo.map((x) => x[1]).join(' ') };
}

const CASOS = {};

// ---------- 1. Nada escrito fica para trás numa entrega ----------
CASOS[1] = async () => {
  // Duas visitas: na segunda escreve e fecha sem guardar; na quarta entrega o relatório do regresso.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), p = T.p;
    await comeca(p, M, P); await poe(p, '#tmFeito', 'Desmontei a unidade e levei a placa.'); await T.relogio(`${SEG} 11:30`); await toca(p, '#tmAgora'); await espera(400); await fechaRI(p);
    const N = await marca(P, `${QUA} 14:00`, `${QUA} 15:00`); await T.relogio(`${QUA} 14:00`); await reabre(p); p.dlg.length = 0;
    await comeca(p, N, P); await poe(p, '#tmFeito', 'Montei a placa reparada.'); await T.relogio(`${QUA} 14:45`); await toca(p, '#tmAgora'); await assina(p); await toca(p, '#riEntregar'); await espera(500);
    ok(await p.isVisible('#riWrap') && await valorDe(p, '#tmFeito') === 'Desmontei a unidade e levei a placa.' && (await ler(P)).estado === 'visita_marcada', '1: entregar o regresso abre primeiro o relatório de segunda, com o texto recuperado', [await valorDe(p, '#tmFeito'), (await ler(P)).estado]);
    ok(/13\/03/.test(await recup(p)) && /guarda/i.test(await recup(p)) && /entrega/i.test(await recup(p)), '1: e diz de que dia é e o que falta fazer', await recup(p));
    await captura(p, '1-segunda-recuperada');
    if (await p.isVisible('#riRecEntrega')) await toca(p, '#riRecEntrega');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && /Desmontei/.test(obsDe(d.ris[0])) && horasDe(d.ris[0]) === '10:00-11:30' && /Montei/.test(obsDe(d.ris[1])), '1: um toque guarda e entrega, com os dois relatórios completos', [d.estado, d.ris.map((x) => [horasDe(x), obsDe(x)])]);
    ok(d.entregaTecnica?.ri === d.ris[1].id && !!d.ris[1].assTec && !p.dlg.length && !(await rascunhos(p)).length, '1: a entrega é a do relatório assinado, sem perguntas nem rascunhos por entrar', [p.dlg, await rascunhos(p)]);
    ok(await ateQue(async () => !(await p.isVisible('#riWrap')), 3000), '1: e volta a «O meu dia»');
    await T.fecha('1 (duas visitas)');
  }
  // Obra de três dias: o segundo dia ficou guardado e só depois se acrescentou texto. Entregue pelo cartão.
  {
    const P = await cria({ estado: 'em_execucao', tipo: 'instalacao', descricao: 'Instalar três splits' }), M = await marca(P, `${QUA} 08:00`, `${SEX} 17:00`, 'instalacao');
    await mudaPedido(P, { ris: [ri('riD1', M, QUA, { linhas: [linha('09:00', '12:00', TEC, '15/03/2028')], obs: ['Suportes montados.'], continua: true, visitaRapida: true, inicioVisita: '09:00' }), ri('riD2', M, QUI, { linhas: [linha('09:00', '12:00', TEC, '16/03/2028')], obs: ['Tubagem ligada.'], continua: true, visitaRapida: true, inicioVisita: '09:00' })] });
    const T = await entrar(`${QUI} 17:00`), p = T.p;
    await toca(p, card(M) + ' button:has-text("Ver o dia de hoje")'); await p.waitForSelector('#tmFeito'); await espera(300);
    await poe(p, '#tmFeito', 'Tubagem ligada. Parti um azulejo na cozinha.'); await espera(400); await fechaRI(p);
    await T.relogio(`${SEX} 09:00`); await reabre(p); p.dlg.length = 0;
    await comeca(p, M); await poe(p, '#tmFeito', 'Ligado e testado.'); await T.relogio(`${SEX} 11:00`); await toca(p, '#tmAgora'); await assina(p); await toca(p, '#riGuardar'); await espera(500); await fechaRI(p);
    await toca(p, card(M) + ' button:has-text("Entregar ao escritório")'); await espera(500);
    ok(/azulejo/.test(await valorDe(p, '#tmFeito') || '') && /16\/03/.test(await recup(p)), '1: numa obra, entregar pelo cartão abre o dia que tem texto por entrar', [await valorDe(p, '#tmFeito'), await recup(p)]);
    if (await p.isVisible('#riRecEntrega')) await toca(p, '#riRecEntrega');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && /azulejo/.test(obsDe(d.ris[1])) && d.entregaTecnica?.ri === d.ris[2].id, '1: e o que se acrescentou segue com a obra', [d.estado, d.ris.map(obsDe)]);
    await T.fecha('1 (obra)');
  }
  // Pelo outro caminho («Fechar o trabalho», concluído): o mesmo, e o que já estava no formulário não se perde.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), p = T.p;
    await comeca(p, M, P); await poe(p, '#tmFeito', 'Levei a placa para a oficina.'); await T.relogio(`${SEG} 11:00`); await toca(p, '#tmAgora'); await espera(400); await fechaRI(p);
    const N = await marca(P, `${QUA} 14:00`, `${QUA} 15:00`); await T.relogio(`${QUA} 14:00`); await reabre(p); await toca(p, card(N) + ' .tm-chegar'); await T.relogio(`${QUA} 14:40`); p.dlg.length = 0;
    await fechar(p, N); await poe(p, '#fc-feito', 'Placa montada.'); await estado(p, 'concluido'); await risca(p, '#fc-ass'); await toca(p, '#t-ok'); await espera(500);
    ok(await valorDe(p, '#tmFeito') === 'Levei a placa para a oficina.' && /13\/03/.test(await recup(p)) && (await ler(P)).estado === 'visita_marcada', '1: «Fechar o trabalho» também abre primeiro o relatório que tem texto por entrar', [await valorDe(p, '#tmFeito'), await recup(p), (await ler(P)).estado]);
    if (await p.isVisible('#riRecEntrega')) await toca(p, '#riRecEntrega'); await espera(500);
    ok(await valorDe(p, '#fc-feito') === 'Placa montada.' && await p.isChecked('input[name="fc-estado"][value="concluido"]').catch(() => false), '1: e volta ao formulário como estava', await valorDe(p, '#fc-feito'));
    await captura(p, '1-volta-ao-fecho');
    if (await p.isVisible('#t-ok')) await toca(p, '#t-ok');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && /oficina/.test(obsDe(d.ris[0])) && /Placa montada/.test(obsDe(d.ris[1])) && !!d.ris[1].assTec, '1: um toque em «Guardar» entrega os dois', [d.estado, (d.ris || []).map(obsDe), await texto(p, '#t-err')]);
    await T.fecha('1 (fechar)');
  }
  // O escritório mexeu no mesmo entretanto: escolhe-se, e depois de guardado entrega-se com um toque.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), p = T.p;
    await comeca(p, M, P); await poe(p, '#tmFeito', 'Levei a placa.'); await T.relogio(`${SEG} 11:00`); await toca(p, '#tmAgora'); await espera(400); await fechaRI(p);
    const r0 = (await ler(P)).ris[0]; await mudaPedido(P, { ris: [{ ...r0, obs: ['O cliente ligou: falta o comando.', '', '', '', '', ''], guardadoEm: `${TER}T09:00:00.000Z` }] });
    const N = await marca(P, `${QUA} 14:00`, `${QUA} 15:00`); await T.relogio(`${QUA} 14:00`); await reabre(p);
    await comeca(p, N, P); await poe(p, '#tmFeito', 'Placa montada.'); await T.relogio(`${QUA} 14:45`); await toca(p, '#tmAgora'); await assina(p); await toca(p, '#riEntregar'); await espera(500);
    ok(/Antes de entregar/.test(await toast(p)) && /13\/03/.test(await toast(p)) && /mexe no mesmo/.test(await recup(p)), '1: se outra pessoa mexeu no mesmo, diz-se antes de entregar', [await toast(p), await recup(p)]);
    if (await p.isVisible('#riRecVer')) await toca(p, '#riRecVer');
    ok(await valorDe(p, '#tmFeito') === 'Levei a placa.' && await p.isVisible('#riRecEntrega'), '1: vê-se o que se tinha escrito', await recup(p));
    if (await p.isVisible('#riRecEntrega')) await toca(p, '#riRecEntrega');
    for (const b of await p.locator('#riEscolha button[data-lado="dois"]').all()) await b.tap();
    if (await p.isVisible('#riEscolheOk')) await toca(p, '#riEscolheOk'); await espera(600);
    ok(/está guardado/.test(await recup(p)) && (await ler(P)).estado === 'visita_marcada', '1: escolhido e guardado, falta só entregar', [await recup(p), (await ler(P)).estado]);
    await captura(p, '1-guardado-falta-entregar');
    if (await p.isVisible('#riRecEntrega')) await toca(p, '#riRecEntrega');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && /Levei a placa/.test(obsDe(d.ris[0])) && /falta o comando/.test(obsDe(d.ris[0])) && d.entregaTecnica?.ri === d.ris[1].id, '1: e um toque entrega, com o texto dos dois', [d.estado, d.ris.map(obsDe)]);
    await T.fecha('1 (os dois mexeram)');
  }
  // «Deitar fora» o que ficou de segunda: volta ao relatório que se ia entregar.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), p = T.p;
    await comeca(p, M, P); await poe(p, '#tmFeito', 'Escrito por engano.'); await espera(400); await fechaRI(p);
    const N = await marca(P, `${QUA} 14:00`, `${QUA} 15:00`); await T.relogio(`${QUA} 14:00`); await reabre(p);
    await comeca(p, N, P); await poe(p, '#tmFeito', 'Placa montada.'); await T.relogio(`${QUA} 14:45`); await toca(p, '#tmAgora'); await assina(p); await toca(p, '#riEntregar'); await espera(500);
    if (await p.isVisible('#riRecFora')) await toca(p, '#riRecFora');
    ok(await p.isVisible('#riEntregar') && /14:00 a 14:45/.test(await texto(p, '#tmVisita')), '1: deitar fora volta ao relatório que se ia entregar', await texto(p, '#tmVisita'));
    if (await p.isVisible('#riEntregar')) await toca(p, '#riEntregar');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && !/engano/.test(JSON.stringify(d.ris)), '1: e a entrega faz-se sem ele', [d.estado, d.ris.map(obsDe)]);
    await T.fecha('1 (deitar fora)');
  }
  // O colega entregou o mesmo relatório enquanto este escrevia: o cartão diz que há texto que não entrou, e vê-se inteiro.
  {
    await stub.ligaTempoReal();
    const LONGO = 'Soldei a tubagem da unidade exterior e pus 900 g de gás. O disjuntor do quadro estava queimado e troquei-o por um de 16 A, que ficou por faturar ao cliente. A cliente pediu para voltarmos em junho para limpar os filtros da sala e do quarto.';
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 12:00`, 'reparacao', true), A = await entrar(`${SEG} 10:00`), B = await entrar(`${SEG} 10:00`, { conta: CAJU });
    await comeca(A.p, M, P); await ateQue(() => B.p.isVisible(card(M) + ' .td-b button:has-text("Continuar")'));
    await toca(B.p, card(M) + ' .td-b button:has-text("Continuar")'); await B.p.waitForSelector('#tmFeito'); await A.relogio(`${SEG} 11:50`); await B.relogio(`${SEG} 11:50`);
    await poe(B.p, '#tmFeito', LONGO); await espera(500);
    await poe(A.p, '#tmFeito', 'Compressor trocado.'); await toca(A.p, '#tmAgora'); await assina(A.p); await toca(A.p, '#riEntregar'); await entregue(P); await espera(1500);
    await fechaRI(B.p); await espera(400);
    const c = await texto(B.p, card(M));
    ok(/Feita/.test(c) && /não chegou a entrar/.test(c), '1: o cartão «Feita» diz que há texto que não chegou a entrar', c);
    await captura(B.p, '1-feita-com-texto');
    const bt = card(M) + ' button:has-text("Ver o que escreveste")';
    ok(await B.p.isVisible(bt), '1: com um botão para o ver');
    if (await B.p.isVisible(bt)) await toca(B.p, bt); else await toca(B.p, card(M) + ' button:has-text("Ver relatório")');
    ok((await recup(B.p)).includes(LONGO), '1: e vê-se inteiro', await recup(B.p));
    await captura(B.p, '1-entregue-pelo-colega');
    await B.p.evaluate(() => { window.__copiado = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copiado = t; return Promise.resolve(); } } }); });
    if (await B.p.isVisible('#riRecCopiar')) await toca(B.p, '#riRecCopiar');
    ok((await B.p.evaluate(() => window.__copiado)).includes(LONGO), '1: e pode copiar-se');
    await A.fecha('1 (colega A)'); await B.fecha('1 (colega B)');
  }
};

// ---------- 2. As horas do mesmo técnico no mesmo dia contam uma só vez ----------
CASOS[2] = async () => {
  const dois = (a, b, dia) => [linha(a, b, TEC, dia), linha(a, b, AJU, dia)];
  const pronto = (P, ris) => mudaPedido(P, { estado: 'por_faturar', ris, entregaTecnica: { ri: ris[0].id, em: `${SEG}T12:00:00.000Z` }, proximaAcao: 'Conferir o relatório e preparar a folha de obra' });
  // Os dois técnicos da mesma visita entregaram um relatório cada um, com as horas dos dois.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 12:00`, 'reparacao', true);
    await pronto(P, [ri('riA', M, SEG, { linhas: dois('10:00', '11:50'), obs: ['Compressor trocado.'], outrosTec: AJU, concluidaSim: true, assTec: ASS }), ri('riB', M, SEG, { linhas: dois('10:00', '11:50').reverse(), obs: ['Tubagem soldada.'], tecResp: AJU, outrosTec: TEC, concluidaSim: true, assTec: ASS })]);
    const E = await escritorio(`${SEG} 14:00`), f = await folhaDe(E, P);
    ok(f.h === '1,83 1,83', '2: a folha de obra traz 1,83 h de cada técnico, e não 3,67', f.mo);
    ok((f.dias.match(/13\/03/g) || []).length === 2 && f.dias.includes('Ajudante'), '2: a lista dos relatórios vê-se, também com os dois no mesmo dia, e diz de quem é cada um', f.dias);
    ok(/mais relatórios/.test(f.diz) && /em cima/.test(f.diz), '2: e a frase que manda olhar para ela diz a verdade', f.diz);
    await E.fecha('2 (dois técnicos)');
  }
  // Só se sobrepõem em parte: conta a união. Outro dia, outro técnico e o que passa da meia-noite contam à parte.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 12:00`), N = await marca(P, `${TER} 10:00`, `${TER} 11:00`);
    await pronto(P, [ri('riC', M, SEG, { linhas: [linha('10:00', '12:00'), linha('23:00', '01:00')], obs: ['Diagnóstico.'], concluidaSim: true, assTec: ASS }), ri('riD', M, SEG, { linhas: [linha('11:00', '13:00'), linha('14:00', '15:00', AJU)], obs: ['Reparação.'], concluidaSim: true, assTec: ASS }),
      ri('riE', N, TER, { linhas: [linha('00:30', '02:00', TEC, '14/03/2028'), linha('10:00', '11:00', TEC, '14/03/2028')], obs: ['Afinação.'], concluidaSim: true, assTec: ASS })]);
    const E = await escritorio(`${TER} 14:00`), f = await folhaDe(E, P);
    // 10:00 a 13:00 (3 h), 23:00 a 02:00 (3 h) e terça das 10:00 às 11:00 (1 h): 7 h. O ajudante, 1 h.
    ok(f.h === '7 1', '2: períodos que se sobrepõem em parte contam uma vez, e os outros dias contam todos', f.mo);
    ok(/13\/03.*14\/03/.test(f.dias), '2: e a lista tem também o relatório da outra visita', f.dias);
    await E.fecha('2 (em parte)');
  }
  // Um só relatório: não há lista nenhuma.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 12:00`);
    await pronto(P, [ri('riF', M, SEG, { linhas: [linha('10:00', '11:30')], obs: ['Gás reposto.'], concluidaSim: true, assTec: ASS })]);
    const E = await escritorio(`${SEG} 14:00`), f = await folhaDe(E, P);
    ok(f.h === '1,5' && !f.dias && !f.diz, '2: com um só relatório fica tudo como estava', [f.mo, f.dias, f.diz]);
    await E.fecha('2 (um só)');
  }
};

// ---------- 3. «Fechar o trabalho» guarda o que se escreve no aparelho ----------
CASOS[3] = async () => {
  const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), p = T.p, TXT = 'Troquei a sonda, limpei os filtros e medi as pressões.';
  await toca(p, card(M) + ' .tm-chegar'); await T.relogio(`${SEG} 10:40`);
  const escreve = async () => { await fechar(p, M); await poe(p, '#fc-feito', TXT); await poe(p, '#fc-mats .fc-md', 'Sonda'); await poe(p, '#fc-mats .fc-mq', '2'); await p.selectOption('#fc-mats .fc-mo', 'comprado'); await poe(p, '#fc-fim-texto', '1035'); };
  const lido = async () => [await valorDe(p, '#fc-feito'), await valorDe(p, '#fc-mats .fc-md'), await valorDe(p, '#fc-mats .fc-mq'), await valorDe(p, '#fc-mats .fc-mo'), await valorDe(p, '#fc-fim')].join('|');
  const certo = [TXT, 'Sonda', '2', 'comprado', '10:35'].join('|');
  const saidas = [['a aplicação fechada pelo telemóvel', async () => { await espera(500); await p.reload(); await p.waitForSelector('#hjFila .td-c, #sheetWrap:not([hidden])'); await espera(600); }], ['o «voltar» do telemóvel', () => p.goBack()], ['o ✕ da ficha', () => p.locator('#btnClose').tap()], ['«Cancelar»', () => toca(p, '#fcForm button:text-matches("^(Cancelar|Voltar)$")')]];
  for (const [nome, sai] of saidas) {
    await escreve(); p.dlg.length = 0; await sai(); await espera(500);
    if (nome.includes('✕')) ok(p.dlg.some((x) => /fica neste aparelho/.test(x)), '3: a pergunta ao fechar diz que o que se escreveu fica neste aparelho', p.dlg);
    if (await p.isVisible('#sheetWrap')) { await p.locator('#btnClose').tap(); await espera(400); }
    await fechar(p, M);
    ok(await lido() === certo, `3: com ${nome}, volta tudo o que se escreveu`, await lido());
    const r = await texto(p, '#fcRecuperado');
    ok(/Recuperado/.test(r) && /às 10:40/.test(r) && /Deitar fora/.test(r), `3: com ${nome}, uma linha diz que se recuperou`, r);
    if (nome === '«Cancelar»') break;
    await captura(p, '3-recuperado');
    if (await p.isVisible('#fcRecFora')) await toca(p, '#fcRecFora');
    ok(/^\|\|\|stock\|/.test(await lido()) && !/10:35/.test(await lido()) && !(await texto(p, '#fcRecuperado')) && !(await rascunhos(p)).length, `3: com ${nome}, «Deitar fora» deixa o formulário em branco`, [await lido(), await rascunhos(p)]);
    await toca(p, '#fcForm button:text-matches("^(Cancelar|Voltar)$")'); if (await p.isVisible('#sheetWrap')) { await p.locator('#btnClose').tap(); await espera(400); }
  }
  // Com a escolha e a assinatura feitas, também voltam; e guardar tira o rascunho.
  await estado(p, 'concluido'); await risca(p, '#fc-ass'); await espera(500);
  await p.reload(); await p.waitForSelector('#hjFila .td-c, #sheetWrap:not([hidden])'); await espera(600); if (await p.isVisible('#sheetWrap')) { await p.locator('#btnClose').tap(); await espera(400); }
  await fechar(p, M);
  ok(await p.isChecked('input[name="fc-estado"][value="concluido"]') && await p.isVisible('#fc-ass'), '3: a escolha de como ficou também volta');
  const tinta = await p.$eval('#fc-ass', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] < 200) n++; return n; }).catch(() => 0);
  ok(tinta > 20, '3: e a assinatura vê-se', tinta);
  p.dlg.length = 0; await toca(p, '#t-ok');
  const d = await entregue(P);
  ok(d.estado === 'por_faturar' && obsDe(d.ris[0]) === TXT && horasDe(d.ris[0]) === '10:00-10:35' && !!d.ris[0].assTec && d.ris[0].materiais[0].desc === 'Sonda', '3: um toque em «Guardar» entrega o que se recuperou', [d.estado, obsDe(d.ris?.[0]), horasDe(d.ris?.[0]), await texto(p, '#t-err')]);
  ok(!(await rascunhos(p)).length, '3: e o rascunho sai', await rascunhos(p));
  await T.fecha('3');
  // O que ficou escrito em «Fechar o trabalho» não se deixa para trás quando se entrega pelo relatório: pergunta-se.
  {
    const Q = await cria(), N = await marca(Q, `${SEG} 14:00`, `${SEG} 15:00`), U = await entrar(`${SEG} 14:00`), q = U.p;
    await toca(q, card(N) + ' .tm-chegar'); await fechar(q, N); await poe(q, '#fc-feito', 'A cliente quer orçamento para o quarto.'); await toca(q, '#fcForm button:text-matches("^(Cancelar|Voltar)$")'); await q.locator('#btnClose').tap(); await espera(500);
    await toca(q, card(N) + ' .td-b button:has-text("Começar")'); await q.waitForSelector('#tmFeito'); await espera(500); await poe(q, '#tmFeito', 'Gás reposto.'); await U.relogio(`${SEG} 14:40`); await toca(q, '#tmAgora'); await assina(q);
    q.dlg.length = 0; q.aceita = false; await toca(q, '#riEntregar'); await espera(600);
    ok(q.dlg.some((x) => /Fechar o trabalho.*A cliente quer orçamento/.test(x)) && (await ler(Q)).estado === 'visita_marcada' && await q.isVisible('#fcForm') && /A cliente quer orçamento/.test(await texto(q, '#fcRecuperado')), '3: entregar pelo relatório pergunta pelo que ficou em «Fechar o trabalho», e dizer que não mostra-o', [q.dlg, await texto(q, '#fcRecuperado')]);
    q.aceita = true; await toca(q, '#fcForm button:text-matches("^(Cancelar|Voltar)$")'); if (await q.isVisible('#sheetWrap')) { await q.locator('#btnClose').tap(); await espera(400); }
    await toca(q, card(N) + ' button:has-text("Entregar ao escritório")');
    ok((await entregue(Q)).estado === 'por_faturar' && await ateQue(async () => !(await rascunhos(q)).length, 3000), '3: dizer que sim entrega, e o rascunho sai', await rascunhos(q));
    await U.fecha('3 (os dois caminhos)');
  }
};

// ---------- 4. As horas no próprio dia ----------
CASOS[4] = async () => {
  // O relatório completo no tablet: chega às 10:40, sai às 12:40. Seis toques, a assinatura e o texto.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:40`, { largura: 1180, altura: 820 }), p = T.p;
    await comeca(p, M, P);
    ok(await valorDe(p, '#riIni') === '10:40' && await valorDe(p, '#riFim') === '' && await p.isVisible('#riAgora'), '4: no tablet, o início é a chegada, o fim fica por preencher e há «Agora» ao lado', [await valorDe(p, '#riIni'), await valorDe(p, '#riFim'), await p.isVisible('#riAgora')]);
    await captura(p, '4-tablet');
    await T.relogio(`${SEG} 12:40`); await toca(p, '#riIrEscrever'); await p.keyboard.type('Compressor trocado.'); await espera(300);
    await captura(p, '4-tablet-faixa');
    await assina(p, await p.isVisible('#riAgoraAssina') ? '#riAgoraAssina' : '#riIrAssinar'); await toca(p, '#riEntregar');
    const d = await entregue(P);
    ok(horasDe(d.ris[0]) === '10:40-12:00 13:00-12:40' || horasDe(d.ris[0]) === '10:40-12:40', '4: e entrega a hora a que saiu', horasDe(d.ris[0]));
    ok(d.estado === 'por_faturar' && p.toques <= 6 && !p.dlg.length, '4: em seis toques, sem perguntas', [d.estado, p.toques, p.dlg]);
    await T.fecha('4 (tablet)');
  }
  // «Agora» ao lado de «às»; e sem fim, entregar pergunta.
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:00`), T = await entrar(`${SEG} 14:05`, { largura: 820, altura: 1180 }), p = T.p;
    await comeca(p, M, P); await poe(p, '#riPg input[aria-label="Observações 1"]', 'Gás reposto.'); await T.relogio(`${SEG} 14:35`);
    ok(/hora a que acabaste/.test(await texto(p, '#riEntrega')), '4: a faixa diz que falta a hora a que acabou', await texto(p, '#riEntrega'));
    await assina(p, '#riTelaTec');
    ok(/Assinado\. Início às 14:05\. Falta a hora a que acabaste/.test(await texto(p, '#riEntrega')) && await cheios(p, '#riEntrega') === 'Acabei agora: ficou concluída', '4: assinado na folha antes da hora, a faixa pede-a logo', await texto(p, '#riEntrega'));
    await p.check('#riPg input[aria-label="Obra concluída: sim"]'); await espera(200);
    p.aceita = false; await toca(p, '#riEntregar'); await espera(400);
    ok(p.dlg.some((x) => /não tem horas/.test(x)) && (await ler(P)).estado === 'visita_marcada', '4: entregar sem fim pergunta', [p.dlg, (await ler(P)).estado]);
    p.aceita = true; p.dlg.length = 0;
    if (await p.isVisible('#riAgora')) await toca(p, '#riAgora');
    ok(await valorDe(p, '#riFim') === '14:35' && /14:05 a 14:35/.test(await texto(p, '#riEntrega')), '4: «Agora» põe a hora, e conta', [await valorDe(p, '#riFim'), await texto(p, '#riEntrega')]);
    await toca(p, '#riEntregar'); const d = await entregue(P);
    ok(d.estado === 'por_faturar' && horasDe(d.ris[0]) === '14:05-14:35' && !p.dlg.length, '4: e segue com o relatório', [horasDe(d.ris[0]), p.dlg]);
    await T.fecha('4 (agora)');
  }
  // Uma visita de um dia anterior: vale a hora da marcação, e diz-se.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [ri('riVelho', M, SEG, { obs: ['Sonda trocada.'], marcIni: '10:00', marcFim: '11:00' })] });
    const T = await entrar(`${TER} 09:00`, { largura: 820, altura: 1180 }), p = T.p;
    await toca(p, '#hjFila .td-porent button:has-text("Acabar o relatório")'); await p.waitForSelector('#riIni-texto'); await espera(300);
    ok(await valorDe(p, '#riIni') === '10:00' && await valorDe(p, '#riFim') === '11:00' && !(await p.isVisible('#riAgora')), '4: no dia seguinte continua a valer a hora da marcação', [await valorDe(p, '#riIni'), await valorDe(p, '#riFim')]);
    ok(/hora da marcação, confirma/i.test(await texto(p, '#riDasInfo')) && /hora da marcação, confirma/i.test(await texto(p, '#riEntrega')), '4: e a página diz que é a da marcação', [await texto(p, '#riDasInfo'), await texto(p, '#riEntrega')]);
    await captura(p, '4-dia-anterior');
    await poe(p, '#riIni-texto', '1010'); await poe(p, '#riFim-texto', '1130'); await espera(200);
    ok(!/marcação/.test(await texto(p, '#riDasInfo')), '4: mudadas, já não o diz', await texto(p, '#riDasInfo'));
    await T.fecha('4 (dia anterior)');
  }
  // Num dia anterior em que se chegou depois do fim marcado: «às» é a chegada mais a duração da marcação, até às 23:59.
  for (const [ch, de, ate, ini, fim] of [['12:30', '10:00', '11:00', '12:30', '13:30'], ['23:15', '18:00', '19:30', '23:15', '23:59']]) {
    const P = await cria(), M = await marca(P, `${SEG} ${de}`, `${SEG} ${ate}`); await mudaPedido(P, { chegadas: { [M]: `${SEG}T${ch}:00.000Z` }, ris: [ri('riTarde', M, SEG, { obs: ['Sonda trocada.'], marcIni: de, marcFim: ate })] });
    const T = await entrar(`${TER} 09:00`, { largura: 820, altura: 1180 }), p = T.p;
    await toca(p, '#hjFila .td-porent button:has-text("Acabar o relatório")'); await p.waitForSelector('#riIni-texto'); await espera(300);
    ok(await valorDe(p, '#riIni') === ini && await valorDe(p, '#riFim') === fim && /duração da marcação, confirma/.test(await texto(p, '#riDasInfo')), `4: num dia anterior, chegada às ${ch} depois do fim marcado: ${ini} a ${fim}`, [await valorDe(p, '#riIni'), await valorDe(p, '#riFim'), await texto(p, '#riDasInfo')]);
    await T.fecha('4 (chegada tarde)');
  }
  // «Fechar o trabalho»: da chegada até agora.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:12`), p = T.p;
    await toca(p, card(M) + ' .tm-chegar'); await T.relogio(`${SEG} 10:32`); await fechar(p, M);
    ok(await valorDe(p, '#fc-ini') === '10:10' && await valorDe(p, '#fc-fim') === '10:32' && !/marcação/.test(await texto(p, '#fc-info')), '4: «Fechar o trabalho» propõe da chegada até à hora atual', [await valorDe(p, '#fc-ini'), await valorDe(p, '#fc-fim'), await texto(p, '#fc-info')]);
    await captura(p, '4-fechar');
    await T.fecha('4 (fechar)');
  }
  // Chegou e fecha no mesmo minuto (o cliente não estava): não há horas para propor, e guarda-se na mesma.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), p = T.p;
    await toca(p, card(M) + ' .tm-chegar'); await fechar(p, M);
    ok(await valorDe(p, '#fc-ini') === '' && await valorDe(p, '#fc-fim') === '', '4: a fechar no minuto em que se chegou, as horas ficam em branco', [await valorDe(p, '#fc-ini'), await valorDe(p, '#fc-fim')]);
    await poe(p, '#fc-feito', 'O cliente não estava.'); await estado(p, 'voltar'); await poe(p, '#fc-porque', 'Ninguém em casa'); await toca(p, '#t-ok');
    ok(await ateQue(async () => (await ler(P)).estado === 'visita_por_marcar', 5000), '4: e a visita fecha-se', [(await ler(P)).estado, await texto(p, '#t-err')]);
    await T.fecha('4 (mesmo minuto)');
  }
  // Sem «Cheguei», o início é o da marcação e diz-se; num dia anterior, as duas horas são as dela.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 11:20`), p = T.p;
    await fechar(p, M);
    ok(await valorDe(p, '#fc-ini') === '10:00' && await valorDe(p, '#fc-fim') === '11:20' && /hora da marcação, confirma/i.test(await texto(p, '#fc-info')), '4: sem «Cheguei», o início é a hora da marcação, e diz-se', [await valorDe(p, '#fc-ini'), await valorDe(p, '#fc-fim'), await texto(p, '#fc-info')]);
    await T.fecha('4 (sem chegar)');
    await mudaPedido(P, { ris: [ri('riOntem', M, SEG, { obs: ['Sonda trocada.'], concluidaNao: true })] });
    const U = await entrar(`${TER} 09:00`), q = U.p; await toca(q, '#hjFila .td-porent button:has-text("Fechar o trabalho")'); await q.waitForSelector('#fcForm'); await espera(300);
    ok(await valorDe(q, '#fc-ini') === '10:00' && await valorDe(q, '#fc-fim') === '11:00' && /hora da marcação, confirma/i.test(await texto(q, '#fc-info')), '4: no dia seguinte, as duas horas são as da marcação, e diz-se', [await valorDe(q, '#fc-ini'), await valorDe(q, '#fc-fim'), await texto(q, '#fc-info')]);
    await U.fecha('4 (fechar no dia seguinte)');
  }
};

// ---------- 5. Dois técnicos entregam sem rede ----------
CASOS[5] = async () => {
  const P = await cria({ dono: '' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 12:00`, 'reparacao', true), A = await entrar(`${SEG} 10:00`), B = await entrar(`${SEG} 10:00`, { conta: CAJU });
  stub.cortado = true; await corta(A.p, true); await corta(B.p, true);
  for (const [T, t, h] of [[A, 'Compressor trocado.', '11:50'], [B, 'Tubagem soldada.', '11:55']]) {
    await comeca(T.p, M); await T.relogio(`${SEG} ${h}`); await poe(T.p, '#tmFeito', t); await toca(T.p, '#tmAgora'); await assina(T.p); await toca(T.p, '#riEntregar'); await espera(500);
  }
  // O segundo só volta a ter rede no dia seguinte: as datas da próxima ação são outras.
  stub.cortado = false; await corta(A.p, false); const a = await entregue(P, 9000);
  await B.relogio(`${TER} 08:00`); await corta(B.p, false); await ateQue(async () => ((await ler(P)).ris || []).length === 2, 9000); await espera(800);
  const d = await ler(P);
  ok(d.estado === 'por_faturar' && d.ris.length === 2 && /Compressor/.test(JSON.stringify(d.ris)) && /Tubagem/.test(JSON.stringify(d.ris)), '5: entram os dois relatórios', [d.estado, d.ris.map(obsDe)]);
  ok(!!a.entregaTecnica && d.entregaTecnica.ri === a.entregaTecnica.ri && d.entregaTecnica.em === a.entregaTecnica.em, '5: fica a entrega que lá estava', [a.entregaTecnica, d.entregaTecnica]);
  ok(!(await B.p.isVisible('#offVer')) && !(await B.p.evaluate(() => Object.keys(localStorage).some((k) => /^registo-conflitos:/.test(k) && localStorage.getItem(k) !== '[]'))), '5: sem perguntar nada ao segundo técnico', await texto(B.p, '#offTxt'));
  await captura(B.p, '5-segundo');
  const E = await escritorio(`${TER} 09:00`), f = await folhaDe(E, P);
  ok(f.h === '1,83 1,92' || f.h === '1,92 1,92', '5: e as horas de cada um contam uma vez', f.mo);
  await A.fecha('5 A'); await B.fecha('5 B'); await E.fecha('5 E');
};

// ---------- 6. «Hoje» e o aviso da tarefa diária ----------
CASOS[6] = async () => {
  const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 09:00`, { largura: 360, altura: 740 }), p = T.p;
  await toca(p, 'button:text-is("Seguimentos")'); await p.waitForSelector('#v-seguimentos:not([hidden])');
  ok(!/pg_cron|Supabase/.test(await p.innerText('body')), '6: o técnico não lê avisos do pg_cron', await texto(p, '#sgAviso'));
  await captura(p, '6-seguimentos');
  await toca(p, '#rail-hoje');
  ok(await p.isVisible(card(M)), '6: «Hoje» na barra volta ao dia do técnico', p.url());
  await toca(p, '#hjFilaChips button:has-text("Equipa")'); await toca(p, '#rail-agenda'); await toca(p, '#rail-hoje');
  ok(await p.isVisible(card(M)), '6: também depois de ver a fila da equipa');
  await T.fecha('6 (técnico)');
  for (const [conta, ve] of [[CONTAS.escritorio, false], [CONTAS.chefe, true]]) {
    await bd.sql(`delete from public.config where chave = 'seguimentos_motor'`);
    const E = await entrar(`${SEG} 06:00`, { largura: 1366, altura: 800, tatil: false, conta });
    await E.p.evaluate(() => { location.hash = '#seguimentos'; }); await E.p.reload(); await E.p.waitForSelector('#v-seguimentos:not([hidden])'); await E.p.waitForLoadState('networkidle'); await espera(600);
    ok(/pg_cron/.test(await texto(E.p, '#sgAviso')) === ve, `6: o aviso do pg_cron ${ve ? 'aparece ao Admin' : 'não aparece ao escritório'}`, await texto(E.p, '#sgAviso'));
    await E.fecha('6 ' + conta.nome);
  }
};

// ---------- 7. Ler um relatório no telemóvel ----------
CASOS[7] = async () => {
  const OBS = ['Compressor da unidade exterior trocado e vácuo feito durante 40 minutos com bomba.', 'O disjuntor do quadro estava queimado: troquei-o por um de 16 A.', 'A cliente pediu para voltarmos em junho para limpar os filtros da sala e dos quartos.'];
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${M}`);
    await mudaPedido(P, { estado: 'por_faturar', ris: [ri('riLer', M, SEG, { linhas: [linha('10:00', '11:00')], obs: OBS, concluidaSim: true, assTec: ASS })], entregaTecnica: { ri: 'riLer', em: `${SEG}T11:05:00.000Z` } });
    const T = await entrar(`${SEG} 12:00`), p = T.p;
    await toca(p, card(M) + ' button:has-text("Ver relatório")'); await p.waitForSelector('#riPg .ri-obs'); await espera(300);
    const v = await p.evaluate((obs) => { const b = document.querySelector('#riPg .ri-obs'), x = b.innerText.replace(/\s+/g, ' '), t = b.querySelector('.ri-obs-txt'); return { tem: obs.every((o) => x.includes(o)), corta: !t || t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 2, linhas: [...b.querySelectorAll('.ri-oline')].filter((e) => e.getClientRects().length).length }; }, OBS);
    ok(v.tem && !v.corta && v.linhas === 0, '7: as observações leem-se inteiras, em texto corrido', v);
    ok(!/Guardar e imprimir/.test(await cheios(p, '#riWrap .folha-bar')), '7: «Guardar e imprimir» não é o botão cheio do técnico', await cheios(p, '#riWrap .folha-bar'));
    await p.locator('#riPg .ri-obs').scrollIntoViewIfNeeded(); await captura(p, '7-observacoes');
    // No papel fica como era: as linhas, e não o texto corrido.
    await p.emulateMedia({ media: 'print' }); await p.evaluate(() => document.body.classList.add('a-imprimir-ri'));
    const papel = await p.evaluate(() => { const vis = (e) => !!e && e.getClientRects().length > 0; return [vis(document.querySelector('#riPg .ri-oline')), vis(document.querySelector('#riPg .ri-obs-txt'))]; });
    ok(papel[0] && !papel[1], '7: no papel ficam as linhas do modelo', papel);
    await T.fecha('7 (ler)');
    const E = await escritorio(`${SEG} 14:00`); await E.p.evaluate((h) => { location.hash = h; }, '#p/' + P); await E.p.waitForSelector('#btnPrincipal'); await E.p.click('#btnPrincipal'); await E.p.waitForSelector('#riPg .ri-obs'); await espera(300);
    ok(await E.p.$$eval('#riPg .ri-oline', (xs) => xs.filter((e) => e.getClientRects().length).length) === 6, '7: no computador do escritório nada muda');
    await E.fecha('7 (escritório)');
  }
  // Por assinar, as linhas continuam a escrever-se.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [ri('riMuda', M, SEG, { linhas: [linha('10:00', '10:20'), linha('10:30', '11:00')], obs: ['Uma.', 'Duas.'] })] });
    const T = await entrar(`${SEG} 11:00`), p = T.p; await toca(p, card(M) + ' button:has-text("Continuar")'); await p.waitForSelector('#riPg .ri-obs'); await espera(300);
    ok(await p.$$eval('#riPg .ri-oline', (xs) => xs.filter((e) => e.getClientRects().length).length) === 6 && !/Guardar e imprimir/.test(await cheios(p, '#riWrap')), '7: num relatório que ainda se muda ficam as linhas, e imprimir também não é o botão cheio', await cheios(p, '#riWrap'));
    await T.fecha('7 (por assinar)');
  }
  // Uma obra de três dias em 360 de largura: a etiqueta do dia de hoje fica à vista.
  {
    const P = await cria({ estado: 'em_execucao', tipo: 'instalacao', descricao: 'Instalar três splits' }), M = await marca(P, `${QUA} 08:00`, `${SEX} 17:00`, 'instalacao');
    await mudaPedido(P, { ris: [QUA, QUI, SEX].map((dia, k) => ri('riO' + k, M, dia, { linhas: [linha('09:00', '12:00', TEC, dia.split('-').reverse().join('/'))], obs: ['Dia ' + (k + 1) + '.'], visitaRapida: true, inicioVisita: '09:00' })) });
    const T = await entrar(`${SEX} 12:00`, { largura: 360, altura: 740 }), p = T.p; await toca(p, card(M) + ' button:has-text("Continuar")'); await p.waitForSelector('#riDias:not([hidden])'); await espera(300);
    const c = await p.$eval('#riDias [aria-pressed="true"]', (e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.left), Math.round(r.right), innerWidth]; });
    ok(/17\/03/.test(c[0]) && c[1] >= 0 && c[2] <= c[3], '7: numa obra de três dias, a etiqueta do dia atual fica dentro do ecrã a 360', c);
    await captura(p, '7-dias-360');
    await toca(p, '#riDias button:has-text("15/03")').catch(() => {}); await espera(300);
    const b = await p.$eval('#riDias [aria-pressed="true"]', (e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.left), Math.round(r.right), innerWidth]; });
    ok(/15\/03/.test(b[0]) && b[1] >= 0 && b[2] <= b[3], '7: e a do primeiro dia também, quando se abre', b);
    await T.fecha('7 (obra)');
  }
};

try {
  await prepara('registo-tecnico-casos');
  stub.validade = 3 * 366 * 86400;
  await bd.sql(`insert into public.tecnicos (nome, cor, telefone, email, zonas) select '${AJU}', '#AA5500', '900 000 010', '${CAJU.email}', '{}'`);
  await bd.sql(`insert into auth.users (id, email, senha) values ('00000000-0000-4000-8000-000000000009', '${CAJU.email}', '${CAJU.senha}')`);
  await bd.sql(`insert into public.colaboradores (email, nome, papel) values ('${CAJU.email}', '${AJU}', 'tecnico')`);
  const pedidos = process.argv.slice(2);
  for (const k of Object.keys(CASOS)) if (!pedidos.length || pedidos.includes(k)) {
    // Um caso que rebenta conta como falha e não esconde os seguintes.
    const t0 = Date.now();
    try { await CASOS[k](); } catch (e) { ok(false, `${k}: exceção: ${String((e && e.message) || e).slice(0, 400)}`); }
    stub.cortado = false;
    if (process.env.CASOS_TEMPOS) console.log(`caso ${k}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  await fim();
} catch (e) { await rebentou(e); }
