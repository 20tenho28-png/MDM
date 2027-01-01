/* Registo: a semana do técnico (segunda revisão do percurso, 28/12/2026). Postgres local com os SQL de produção e dados
   inventados (website/tests/registo/), stub do Supabase, Chromium com o relógio parado na semana de 13 a 17 de março de
   2028. O percurso normal está em registo-visita-movel e os casos difíceis da mesma visita em registo-visita-casos; aqui
   está o que acontece todas as semanas:
   1.  O relatório devolvido, o que ficou por entregar de um dia para o outro e a visita que passa da meia-noite entregam-se.
   2.  O que se escreve fica num rascunho neste aparelho, e o «voltar» fecha o relatório em vez de sair da aplicação.
   3.  Nenhum relatório se entrega com zero horas sem uma pergunta, «Das» e «às» contam sem mais um toque, e a faixa do fundo
       diz sempre o que falta. Começar sem chegar, e a visita com duas pessoas, também no registo rápido.
   5.  Uma obra de vários dias tem um relatório por dia, e «Continuo amanhã».
   6.  Na ficha, o botão principal do técnico é o do trabalho.
   7.  «Cheguei» desfaz-se, corrige-se e pergunta quando é muito antes da hora.
   8.  O cliente assina no resumo do registo rápido, antes da entrega.
   9.  Antes das 09:00 aceita-se nos três sítios, com um aviso.
   10. Dois toques seguidos não carregam no botão que aparece por baixo.
   11. O motivo da devolução está no cimo do relatório.
   12. O «Hoje» do técnico é só o trabalho dele, com nomes na barra e alvos de 44 px.
   R.  O mesmo relatório escrito por duas pessoas: junta-se, ou escolhe-se com os dois textos à vista. Nunca pelas horas dos
       aparelhos, e nunca em silêncio.
   P.  A resposta de «Guardar» que se perde, e V. a leitura a seguir que não chega: não há conflito com o que o próprio gravou.
   J.  O relatório de cada dia, «Continuo amanhã», a chegada corrigida e o rascunho com a junção das mudanças de duas pessoas.
   Uso: node website/tests/registo-visita-semana.mjs [n.º do caso ...] (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, maisDaFicha, CONTAS, PED, listasDeHoje } from './registo/comum.mjs';

const TEC = 'Técnico Teste', AJU = 'Ajudante Fictício';
// A semana: hora de inverno, Lisboa é UTC.
const SEG = '2028-03-13', TER = '2028-03-14', QUA = '2028-03-15', QUI = '2028-03-16', SEX = '2028-03-17';
const quando = (t) => new Date(`${t.replace(' ', 'T')}:00Z`);
const CAP = process.env.CASOS_CAPTURAS || '';
const captura = async (p, nome) => { if (CAP) { fs.mkdirSync(CAP, { recursive: true }); await p.screenshot({ path: path.join(CAP, nome + '.png') }); } };
const linhaBd = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const ler = async (id) => (await linhaBd(id)).dados;
const estadoMarc = async (n) => (await bd.sql(`select estado from public.marcacoes where id = ${n}`)).trim();
const txt = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;

// Um pedido inventado por caso, com a visita marcada.
let nPed = 40;
async function cria(extra = {}, fica = false) {
  const id = PED(nPed++);
  if (!fica) await bd.sql('delete from public.marcacoes');
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${txt({
    cliente: 'Cliente Fictício ' + id.slice(3, 7), estado: 'visita_marcada', tipo: 'reparacao', descricao: 'O quarto não arrefece', proximaAcao: 'Fazer a visita', entrouNoEstado: '2028-03-10T10:00:00.000Z', ...extra })}, 1, now(), 'chefe@registo-teste.invalid' from public.pedidos where id = '${PED(2)}'`);
  return id;
}
// Uma marcação de «dia hora» a «dia hora». dois: o técnico e o ajudante.
async function marca(id, ini, fim, tipo = 'reparacao', dois = false) {
  const t = (n) => `(select id from public.tecnicos where nome = '${n}')`;
  return Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) values ('${id}', '${tipo}', array[${t(TEC)}${dois ? ', ' + t(AJU) : ''}], '${ini}+00', '${fim}+00', 'confirmada', 'escritorio') returning id`)).trim().split('\n')[0]);
}
const mudaPedido = (id, patch) => bd.sql(`update public.pedidos set dados = dados || ${txt(patch)}, versao = versao + 1 where id = '${id}'`);
const VAZIAS = (n, x) => Array.from({ length: n }, () => ({ ...x }));
const linha = (ini, fim, data = '13/03/2028', desc = 'O quarto não arrefece', tec = TEC) => ({ desc, tec, data, ini, fim });
function ri(id, marcacao, dia, x = {}) {
  const { linhas = [], materiais = [], obs = [], ...resto } = x;
  return { id, grupo: id, num: '', dataInicio: dia, tecResp: TEC, outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 2', contacto: '900 000 002', tipo: {}, tipoOutro: '',
    linhas: linhas.concat(VAZIAS(10 - linhas.length, { desc: '', tec: '', data: '', ini: '', fim: '' })),
    materiais: materiais.concat(VAZIAS(12 - materiais.length, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })),
    obs: obs.concat(Array(6 - obs.length).fill('')), horasNormais: '', horasExtras: '', horasMao: false, orcSim: false, orcNao: false, orcNum: '', taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
    concluidaNao: false, concluidaSim: false, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'O quarto não arrefece', equip: [], ...(marcacao == null ? {} : { marcacao }), guardadoEm: `${dia}T18:00:00.000Z`, ...resto };
}
const ASS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const horasDe = (d) => d.linhas.filter((l) => l.ini || l.fim).map((l) => l.ini + '-' + l.fim).join(' ');
const obsDe = (d) => d.obs.filter(Boolean).join(' ');

// As perguntas do browser respondem-se com p.aceita (sim por omissão) e ficam em p.dlg.
async function entrar(t, { largura = 390, altura = 844, conta = CONTAS.tecnico, tatil = true } = {}) {
  const ctx = await aparelho({ largura, altura, tatil });
  await ctx.clock.setFixedTime(quando(t));
  const p = await abre(ctx);
  p.dlg = []; p.aceita = true;
  p.on('dialog', (d) => { p.dlg.push(d.message()); (p.aceita ? d.accept() : d.dismiss()).catch(() => {}); });
  await entra(p, conta);
  await p.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await p.waitForLoadState('networkidle');
  if (conta === CONTAS.tecnico) await p.waitForSelector('#hjFila .td-c, #hjFila .td-vazio'); // a agenda já chegou
  await espera(250);
  p.dlg.length = 0;
  return { ctx, p, relogio: (h) => ctx.clock.setFixedTime(quando(h)), fecha: async (quem) => { ok(ctx.erros.length === 0, quem + ': sem erros de JavaScript', ctx.erros); await ctx.close(); } };
}
const card = (n) => `#hjFila .td-c[data-marc="${n}"]`;
const porEntregar = (id) => `#hjFila .td-porent[data-pedido="${id}"]`;
const reler = async (p) => {
  await p.waitForLoadState('networkidle');
  const pedidos = p.waitForResponse(/rest\/v1\/(v_)?pedidos\?/);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pedidos; await p.waitForResponse(/v_agenda\?/); await p.waitForLoadState('networkidle'); await espera(200);
};
// A aplicação aberta outra vez (o telemóvel tinha-a fechado): sai do ecrã e recarrega.
const reabre = async (p) => { await p.reload(); await p.waitForSelector('#hjFila .td-c, #hjFila .td-vazio, #sheetWrap:not([hidden])'); await p.waitForLoadState('networkidle'); await espera(400); };
const rapido = (p) => p.isVisible('#tmVisita');
const botoes = (p, sel) => p.$$eval(sel + ' button', (bs) => bs.filter((b) => b.getClientRects().length).map((b) => ({ t: b.textContent.trim(), cheio: b.classList.contains('btn') && !b.classList.contains('btn-ghost') })));
const cheios = async (p, sel) => (await botoes(p, sel)).filter((b) => b.cheio).map((b) => b.t).join('|');
const valorDe = (p, sel) => p.$eval(sel, (e) => e.value).catch(() => null);
const texto = (p, sel) => p.$eval(sel, (e) => (e.hidden || !e.getClientRects().length ? '' : e.innerText.replace(/\s+/g, ' '))).catch(() => '');
const aviso = (p) => p.$eval('#tmErro', (e) => (e.hidden ? '' : e.textContent)).catch(() => '');
const toast = (p) => p.$eval('#toast', (e) => (e.hidden ? '' : e.textContent));
async function chega(p, n, id) {
  await p.click(card(n) + ' .tm-chegar');
  await ateQue(async () => !!(await ler(id)).chegadas?.[n]);
  await p.waitForSelector(card(n) + ' .td-cheg');
}
async function comeca(p, n, id) {
  await chega(p, n, id);
  await p.click(card(n) + ' button:has-text("Começar")');
  await p.waitForSelector('#tmFeito');
  await ateQue(async () => (await ler(id)).ris?.some((x) => Number(x.marcacao) === n));
  await espera(350);
}
const fechaRI = async (p) => { await p.click('#riFechar'); await p.waitForSelector('#riWrap', { state: 'hidden' }); await espera(150); };
async function risca(p, sel) {
  const b = await p.locator(sel).boundingBox();
  await p.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.4); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.75, { steps: 4 }); await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.3, { steps: 4 }); await p.mouse.up();
  await espera(150);
}
const usaAssinatura = async (p) => { await p.waitForSelector('#assinaturaTela'); await risca(p, '#assinaturaTela'); await p.click('#assinaturaAplicar'); await espera(250); };
const assina = async (p, bt = '#tmAssinar') => { await p.click(bt); await usaAssinatura(p); };
const entregue = async (id, ms = 6000) => await ateQue(async () => { const x = await ler(id); return x.estado === 'por_faturar' ? x : null; }, ms) || await ler(id);
// O escritório devolve o relatório ao técnico, pela página.
async function devolve(id, motivo, t) {
  const E = await entrar(t, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
  await E.p.evaluate((h) => { location.hash = h; }, '#p/' + id);
  await E.p.waitForSelector('#sheetWrap:not([hidden]) #sheetAcoes .mais-b');
  await maisDaFicha(E.p, 'Devolver ao técnico'); await E.p.waitForSelector('#t-dev'); await espera(150);
  await E.p.fill('#t-dev', motivo); await E.p.click('#t-ok');
  await ateQue(async () => (await ler(id)).estado === 'em_execucao');
  await E.ctx.close();
}
// Um relatório escrito no registo rápido, de princípio a fim, sem assinar.
async function escreve(p, relogio, n, id, fim, feito) { await comeca(p, n, id); await relogio(fim); await p.click('#tmAgora'); await p.fill('#tmFeito', feito); }

const CASOS = {};

// ---------- 1. O relatório que ficou preso ----------
CASOS[1] = async () => {
  // Devolvido, no mesmo dia: corrige-se, assina-se e entrega-se.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`);
    let T = await entrar(`${SEG} 10:00`);
    await escreve(T.p, T.relogio, M, P, `${SEG} 10:45`, 'Sonda trocada.');
    await assina(T.p); await T.p.click('#riEntregar'); await entregue(P); await T.ctx.close();
    await devolve(P, 'Faltou dizer que sonda foi', `${SEG} 11:30`);
    T = await entrar(`${TER} 09:00`); // no dia seguinte, com a visita já dada por feita
    await T.p.click('#hjFila .td-dev button:has-text("Corrigir o relatório")'); await T.p.waitForSelector('#riWrap:not([hidden])'); await espera(300);
    ok(await rapido(T.p), '1: o relatório do registo rápido devolvido abre outra vez no registo rápido');
    if (await rapido(T.p)) { await T.p.fill('#tmFeito', 'Sonda da unidade interior trocada.'); await assina(T.p); } else { await assina(T.p, '#riTelaTec'); }
    await T.p.click('#riEntregar').catch(() => {});
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === d.ris[0].id && d.ris.length === 1, '1: devolvido, corrige-se e entrega-se no dia seguinte', [d.estado, await aviso(T.p), await toast(T.p)]);
    ok(obsDe(d.ris[0]) === 'Sonda da unidade interior trocada.' && horasDe(d.ris[0]) === '10:00-10:45' && !d.relatorioDevolvido, '1: com o que se corrigiu e as horas de antes', [obsDe(d.ris[0]), horasDe(d.ris[0])]);
    await T.fecha('1 (devolvido)');
  }
  // Esquecido, já assinado: no dia seguinte está no cimo de «O meu dia» e entrega-se com um toque.
  {
    const P = await cria(), M = await marca(P, `${SEG} 16:00`, `${SEG} 17:00`), Q = await cria({}, true), N = await marca(Q, `${TER} 10:00`, `${TER} 11:00`);
    let T = await entrar(`${SEG} 16:00`);
    await escreve(T.p, T.relogio, M, P, `${SEG} 16:50`, 'Gás reposto.'); await assina(T.p);
    await T.p.click('#riGuardar'); await ateQue(async () => !!(await ler(P)).ris[0].assTec); await T.ctx.close();
    T = await entrar(`${TER} 09:30`);
    const c = await texto(T.p, porEntregar(P));
    ok(/ontem por entregar/.test(c) && /Falta só entregar/.test(c), '1: o relatório assinado ontem aparece no dia seguinte em «O meu dia», com o que falta', c);
    const topo = await T.p.evaluate(([a, b]) => { const y = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null; }; return [y(a), y(b)]; }, [porEntregar(P), card(N)]);
    ok(topo[0] != null && topo[0] < topo[1], '1: por cima do trabalho de hoje', topo);
    await captura(T.p, '1-ontem-assinado');
    await T.p.click(porEntregar(P) + ' button:has-text("Entregar ao escritório")').catch(() => {});
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === d.ris[0].id && await ateQue(async () => (await estadoMarc(M)) === 'feita'), '1: e entrega-se com um toque', [d.estado, await toast(T.p)]);
    ok(await ateQue(async () => !(await T.p.$(porEntregar(P))), 3000), '1: depois disso sai do dia');
    await T.fecha('1 (esquecido, assinado)');
  }
  // Esquecido, por assinar: diz o que falta, abre-se e acaba-se.
  {
    const P = await cria(), M = await marca(P, `${SEG} 16:00`, `${SEG} 17:00`);
    let T = await entrar(`${SEG} 16:00`);
    await comeca(T.p, M, P); await T.p.fill('#tmFeito', 'Filtros limpos.'); await T.p.click('#riGuardar'); await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Filtros limpos.'); await T.ctx.close();
    T = await entrar(`${QUA} 09:30`);
    const c = await texto(T.p, porEntregar(P));
    ok(/13\/03 por entregar/.test(c) && /as horas e a tua assinatura/.test(c), '1: dois dias depois, o relatório por assinar diz o que falta', c);
    await captura(T.p, '1-por-assinar');
    await T.p.click(porEntregar(P) + ' button').catch(() => {}); // o nome do cliente é o primeiro botão: abre-se pelo de baixo
    await T.p.evaluate(() => { if (!document.getElementById('sheetWrap').hidden) document.getElementById('btnClose').click(); });
    await T.p.click(porEntregar(P) + ' button:has-text("Acabar o relatório")').catch(() => {});
    await T.p.waitForSelector('#tmFeito', { timeout: 4000 }).catch(() => {});
    ok(await rapido(T.p) && !(await T.p.isVisible('#tmAgora')), '1: abre no registo rápido, sem «Agora» (a visita não é de agora)');
    await T.p.fill('#tmFim-texto', '1650'); await assina(T.p); await T.p.click('#riEntregar');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && horasDe(d.ris[0]) === '16:00-16:50' && d.ris[0].dataInicio === SEG, '1: e entrega-se, com o dia em que se fez', [d.estado, horasDe(d.ris[0]), d.ris[0].dataInicio]);
    await T.fecha('1 (esquecido, por assinar)');
  }
  // A visita que passa da meia-noite: uma linha, com as horas certas no relatório, nos extras e na folha.
  {
    const P = await cria(), M = await marca(P, `${SEG} 22:30`, `${SEG} 23:30`);
    const T = await entrar(`${SEG} 22:30`);
    await comeca(T.p, M, P); await T.relogio(`${TER} 00:40`);
    await T.p.click('#tmAgora'); await T.p.fill('#tmFeito', 'Bomba de condensados trocada.');
    ok(/2:10/.test(await texto(T.p, '#tmTempo')) && /dia seguinte/.test(await texto(T.p, '#tmTempo')), '1: das 22:30 às 00:40 mostra a duração e que acaba no dia seguinte', await texto(T.p, '#tmTempo'));
    await captura(T.p, '1-meia-noite');
    await assina(T.p); await T.p.click('#riEntregar').catch(() => {});
    const d = await entregue(P), r = d.ris[0];
    ok(d.estado === 'por_faturar' && horasDe(r) === '22:30-00:40' && r.totalMin === 130 && r.horasNormais === '0:00' && r.horasExtras === '2:10', '1: entrega-se com 2:10, todas extras', [d.estado, horasDe(r), r.totalMin, r.horasNormais, r.horasExtras]);
    ok(T.p.dlg.length === 0, '1: sem perguntas (são menos de 12 horas)', T.p.dlg);
    await T.fecha('1 (meia-noite)');
    const E = await entrar(`${TER} 09:00`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
    await E.p.evaluate((h) => { location.hash = h; }, '#p/' + P); await E.p.waitForSelector('#btnPrincipal'); await E.p.click('#btnPrincipal'); await E.p.waitForSelector('#riPrepararFolha:not([hidden])');
    ok(await valorDe(E.p, '#riDurTotal') === '2:10', '1: no relatório que o escritório vê, a duração total é 2:10', await valorDe(E.p, '#riDurTotal'));
    await E.p.click('#riPrepararFolha'); await E.p.waitForSelector('#folhaWrap:not([hidden])'); await espera(300);
    const q = await E.p.$$eval('#folha tr', (trs) => trs.filter((t) => /Mão de obra: técnico/.test((t.querySelector('input[aria-label="Designação"]') || {}).value || '')).map((t) => t.querySelector('input[aria-label="Quantidade"]').value));
    ok(q.join() === '2,17', '1: e a folha de obra traz 2,17 horas de técnico', q);
    await E.fecha('1 (meia-noite, escritório)');
  }
  // Da tarde para a noite: as normais até às 17:00, o resto extras. E mais de 12 horas pergunta antes.
  {
    const P = await cria(), M = await marca(P, `${SEG} 16:00`, `${SEG} 18:00`), T = await entrar(`${SEG} 16:00`);
    await comeca(T.p, M, P); await T.p.fill('#tmFim-texto', '0030'); await T.p.fill('#tmFeito', 'Compressor trocado.'); await T.p.click('#riGuardar');
    let r = await ateQue(async () => { const x = (await ler(P)).ris[0]; return x.totalMin === 510 ? x : null; }) || (await ler(P)).ris[0];
    ok(r.totalMin === 510 && r.horasNormais === '1:00' && r.horasExtras === '7:30', '1: das 16:00 às 00:30 são 8:30, com uma hora normal', [r.totalMin, r.horasNormais, r.horasExtras]);
    await espera(300);
    await T.p.fill('#tmFim-texto', '1530'); T.p.aceita = false; await T.p.click('#tmAssinar'); await espera(300);
    ok(T.p.dlg.some((x) => /23:30|22:30/.test(x) && /dia seguinte/.test(x)) && !(await T.p.isVisible('#assinaturaTela')) && !!(await aviso(T.p)), '1: um fim antes do início por engano pergunta, e dizendo que não volta-se às horas', [T.p.dlg, await aviso(T.p)]);
    T.p.aceita = true; await T.p.click('#tmAssinar'); await espera(300);
    ok(await T.p.isVisible('#assinaturaTela'), '1: e dizendo que sim, assina-se');
    await T.fecha('1 (mais de 12 horas)');
  }
  // A visita marcada para passar da meia-noite não é uma obra de dois dias, e continua no dia seguinte com o mesmo relatório.
  {
    const P = await cria(), M = await marca(P, `${SEG} 22:30`, `${TER} 00:30`), T = await entrar(`${SEG} 22:40`);
    await comeca(T.p, M, P); await T.p.fill('#tmFeito', 'Quadro verificado.'); await T.p.click('#riGuardar'); await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Quadro verificado.'); await espera(300); await fechaRI(T.p);
    await T.relogio(`${TER} 00:20`); await reler(T.p);
    ok(!(await T.p.$(porEntregar(P))) && /Continuar/.test(await texto(T.p, card(M))), '1: depois da meia-noite, a visita que ainda decorre fica no cartão dela', await texto(T.p, '#hjFila'));
    await T.p.click(card(M) + ' button:has-text("Continuar")'); await T.p.waitForSelector('#tmFeito'); await espera(250);
    ok(await valorDe(T.p, '#tmFeito') === 'Quadro verificado.' && await valorDe(T.p, '#tmIni') === '22:40', '1: e abre o mesmo relatório', [await valorDe(T.p, '#tmFeito'), await valorDe(T.p, '#tmIni')]);
    await T.p.click('#tmAgora'); await assina(T.p); await T.p.click('#riEntregar');
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && d.ris.length === 1 && d.ris[0].dataInicio === SEG && d.ris[0].totalMin === 100, '1: um só relatório, com a data em que começou', [d.estado, d.ris.length, d.ris[0].dataInicio, d.ris[0].totalMin]);
    await T.fecha('1 (marcada para a noite)');
  }
  // O que trava a entrega continua a travar: a visita cancelada e o pedido que já seguiu.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await escreve(T.p, T.relogio, M, P, `${SEG} 10:30`, 'Placa trocada.'); await assina(T.p); await T.p.click('#riGuardar'); await ateQue(async () => !!(await ler(P)).ris[0].assTec); await espera(300);
    await bd.sql(`update public.marcacoes set estado = 'cancelada' where id = ${M}`); await reler(T.p);
    await T.p.click('#riEntregar'); await espera(700);
    ok(/cancelada/.test(await aviso(T.p)) && !(await ler(P)).entregaTecnica, '1: com a visita cancelada não se entrega, e diz-se', await aviso(T.p));
    // Dada por feita na agenda, sem ninguém entregar: o trabalho tem de chegar ao escritório.
    await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${M}`); await reler(T.p);
    await T.p.click('#riEntregar');
    ok((await entregue(P)).estado === 'por_faturar', '1: com a visita dada por feita na agenda, entrega-se', await aviso(T.p));
    await T.fecha('1 (o que trava)');
  }
};

// ---------- 3. Nunca com zero horas sem uma pergunta, e a faixa que diz o que falta ----------
const faixa = (p) => texto(p, '#riEntrega');
const obs1 = '#riPg input[aria-label="Observações 1"]';
async function comecaCompleto(p, n, id) { await p.click(card(n) + ' .td-b button:has-text("Começar")'); await p.waitForSelector('#riWrap:not([hidden]) #riPg input'); await ateQue(async () => (await ler(id)).ris?.length); await espera(400); }
CASOS[3] = async () => {
  // Duas pessoas no telemóvel: o registo rápido, com os nomes à vista e as horas para as duas.
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 16:00`, 'reparacao', true), T = await entrar(`${SEG} 14:00`, { largura: 360, altura: 740 });
    ok(await cheios(T.p, card(M) + ' .td-b') === 'Cheguei', '3: antes de chegar, o único botão cheio do cartão é «Cheguei»', await botoes(T.p, card(M)));
    await captura(T.p, '3-cartao-antes');
    await chega(T.p, M, P);
    ok(await cheios(T.p, card(M) + ' .td-b') === 'Começar relatório', '3: depois de chegar, passa a ser «Começar relatório»', await botoes(T.p, card(M)));
    await T.p.click(card(M) + ' button:has-text("Começar relatório")'); await T.p.waitForSelector('#riWrap:not([hidden])'); await espera(400);
    ok(await rapido(T.p) && (await texto(T.p, '.tm-nomes')).includes(TEC) && (await texto(T.p, '.tm-nomes')).includes(AJU) && /os dois/.test(await texto(T.p, '.tm-nomes')), '3: a visita com duas pessoas abre no registo rápido, com os dois nomes', await texto(T.p, '#riWrap'));
    if (await rapido(T.p)) { await T.relogio(`${SEG} 15:40`); await T.p.click('#tmAgora'); await T.p.fill('#tmFeito', 'Compressor trocado.'); }
    ok(/1:40/.test(await texto(T.p, '#tmTempo')) && /para cada um/.test(await texto(T.p, '#tmTempo')), '3: a duração diz que vale para cada um', await texto(T.p, '#tmTempo'));
    await captura(T.p, '3-duas-pessoas');
    await assina(T.p); await captura(T.p, '3-duas-pessoas-assinado'); await T.p.click('#riEntregar');
    const d = await entregue(P), r = d.ris[0];
    ok(d.estado === 'por_faturar' && r.totalMin === 200 && r.linhas.filter((l) => l.ini).map((l) => l.tec).join() === `${TEC},${AJU}`, '3: chega ao escritório com 1:40 de cada técnico', [d.estado, r.totalMin, horasDe(r)]);
    ok(T.p.dlg.length === 0, '3: sem perguntas', T.p.dlg);
    await T.fecha('3 (duas pessoas)');
  }
  // Começar sem «Cheguei»: o registo rápido com a hora de agora, ou por preencher quando já é tarde.
  for (const [h, ini, onde] of [['10:05', '10:05', 'perto da hora'], ['11:20', '', 'muito depois da hora']]) {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} ${h}`);
    await T.p.click(card(M) + ' .td-b button:has-text("Começar")'); await T.p.waitForSelector('#riWrap:not([hidden])'); await espera(500);
    ok(await rapido(T.p) && await valorDe(T.p, '#tmIni') === ini && /Não tocaste em «Cheguei»/.test(await texto(T.p, '.tm-semcheg')), `3: «Começar» sem «Cheguei», ${onde}, abre o registo rápido com o início ${ini || 'por preencher'}`, [await rapido(T.p), await valorDe(T.p, '#tmIni')]);
    if (!ini) await captura(T.p, '3-sem-cheguei');
    if (!ini && await rapido(T.p)) { await T.p.fill('#tmFim-texto', '1115'); await T.p.fill('#tmFeito', 'Filtro limpo.'); await T.p.click('#tmAssinar'); await espera(250); ok(/início/.test(await aviso(T.p)) && !(await T.p.isVisible('#assinaturaTela')), '3: e não assina sem ele', await aviso(T.p)); }
    if (!ini && await rapido(T.p)) {
      await T.p.fill('#tmFeito', ''); await T.p.fill('#tmFim-texto', ''); await T.p.click('#riFechar'); await espera(200); await T.p.click(card(M) + ' .td-b button:has-text("Continuar")'); await espera(300); await T.p.click('#riRecFora').catch(() => {}); await espera(300);
      await T.p.click('#tmModo'); await T.p.waitForSelector('#riIni-texto'); await T.p.fill('#riIni-texto', '1005'); await T.p.fill('#riFim-texto', '1055'); await espera(100); await T.p.click('#tmModo'); await espera(300);
      ok(await valorDe(T.p, '#tmIni') === '10:05' && await valorDe(T.p, '#tmFim') === '10:55', '3: do completo ao rápido, as horas mudadas em «Das» e «às» vão atrás', [await rapido(T.p), await valorDe(T.p, '#tmIni'), await valorDe(T.p, '#tmFim')]);
    }
    await T.fecha(`3 (sem chegar, ${h})`);
  }
  // O telemóvel deitado também tem o registo rápido.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`, { largura: 740, altura: 360 });
    await chega(T.p, M, P); await T.p.click(card(M) + ' .td-b button:has-text("Começar")'); await T.p.waitForSelector('#riWrap:not([hidden])'); await espera(500);
    ok(await rapido(T.p) && await T.p.evaluate(() => ['#riWrap .folha-palco', '.tm-form'].every((s) => { const e = document.querySelector(s); return e && e.scrollWidth <= e.clientWidth + 1; })), '3: o telemóvel deitado abre o registo rápido, e cabe');
    await captura(T.p, '3-deitado');
    await T.fecha('3 (deitado)');
  }
  // O relatório completo (tablet): a faixa leva pela mão, e «Das» e «às» contam sem «Preencher horas».
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:40`, 'reparacao', true), T = await entrar(`${SEG} 15:40`, { largura: 820, altura: 1180 });
    await comecaCompleto(T.p, M, P);
    ok(/falta escrever o que fizeste, pôr as horas e assinar/.test(await faixa(T.p)) && await valorDe(T.p, '#riIni') === '14:00' && await valorDe(T.p, '#riFim') === '' && await cheios(T.p, '#riEntrega') === 'Escrever', '3: ao abrir, a faixa diz o que falta para entregar, e o fim ainda não está posto', await faixa(T.p));
    await captura(T.p, '3-completo-1');
    await T.p.click('#riIrEscrever').catch(() => {}); ok(await T.p.evaluate((s) => document.activeElement === document.querySelector(s), obs1), '3: «Escrever» leva ao sítio certo');
    await T.p.fill(obs1, 'Compressor trocado.');
    ok(/Início às 14:00 \(hora da marcação, confirma\)\. Falta a hora a que acabaste e assinar/.test(await faixa(T.p)) && await cheios(T.p, '#riEntrega') === 'Acabei agora: assinar', '3: escrito o texto, falta a hora a que acabou e assinar, num só botão', await faixa(T.p));
    await assina(T.p, '#riAgoraAssina').catch(() => {});
    ok(/Falta só entregar/.test(await faixa(T.p)) && /1:40, 2 técnicos/.test(await faixa(T.p)), '3: assinado, falta só entregar, com as horas à vista', await faixa(T.p));
    await captura(T.p, '3-completo-2');
    await T.p.click('#riEntregar').catch(() => {});
    const d = await entregue(P), r = d.ris[0];
    ok(d.estado === 'por_faturar' && r.totalMin === 200 && horasDe(r) === '14:00-15:40 14:00-15:40' && r.concluidaSim, '3: e as horas de «Das» e a de agora foram com o relatório, sem mais um toque', [d.estado, r.totalMin, horasDe(r)]);
    ok(T.p.dlg.length === 0, '3: sem perguntas', T.p.dlg);
    await T.fecha('3 (completo)');
  }
  // Assinado pelo botão de cima, sem dizer se ficou concluída: diz-se e resolve-se num toque.
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:00`), T = await entrar(`${SEG} 15:00`, { largura: 820, altura: 1180 });
    await comecaCompleto(T.p, M, P); await T.p.fill(obs1, 'Gás reposto.'); await T.p.click('#riAgora').catch(() => {}); await assina(T.p, '#riTelaTec');
    ok(/ficou concluída\?/.test(await faixa(T.p)) && !(await T.p.isVisible('#riEntregar')), '3: assinado sem «Obra concluída», a faixa pergunta', await faixa(T.p));
    await captura(T.p, '3-concluida');
    await T.p.click('#riFicou').catch(() => {}); await espera(200);
    ok(await T.p.isVisible('#riEntregar') && await T.p.isChecked('#riPg input[aria-label="Obra concluída: sim"]'), '3: um toque marca «Sim» e fica pronto a entregar', await faixa(T.p));
    // O cliente assina a seguir: continua pronto.
    await assina(T.p, '#riTelaCli'); await T.p.click('#riEntregar').catch(() => {});
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && !!d.ris[0].assCli && horasDe(d.ris[0]) === '14:00-15:00', '3: e entrega-se, com o cliente a assinar por último', [d.estado, horasDe(d.ris[0])]);
    await T.fecha('3 (concluída)');
  }
  // Devolvido por a hora estar errada: mudar «às» e assinar muda mesmo a hora.
  {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`);
    await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${M}`);
    await mudaPedido(P, { ris: [ri('riHora', M, SEG, { linhas: [linha('10:00', '10:45')], obs: ['Sonda trocada.'], concluidaSim: true })], relatorioDevolvido: { ri: 'riHora', motivo: 'A hora de saída está errada', em: `${SEG}T12:00:00.000Z`, por: 'Escritório Teste' } });
    const T = await entrar(`${SEG} 12:30`, { largura: 820, altura: 1180 });
    await T.p.click('#hjFila .td-dev button:has-text("Corrigir o relatório")'); await T.p.waitForSelector('#riFim-texto'); await espera(300);
    await T.p.fill('#riFim-texto', '1100'); await assina(T.p, '#riTelaTec'); await T.p.click('#riEntregar').catch(() => {});
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && horasDe(d.ris[0]) === '10:00-11:00' && d.ris[0].totalMin === 60, '3: num relatório devolvido, mudar «às» para 11:00 e assinar deixa lá 11:00', [d.estado, horasDe(d.ris[0])]);
    await T.fecha('3 (devolvido, hora errada)');
  }
  // Outro período em «Das» e «às» pergunta se é para juntar; e «Preencher horas» continua a juntar.
  {
    const P = await cria(), M = await marca(P, `${SEG} 09:00`, `${SEG} 10:00`); await mudaPedido(P, { ris: [ri('riDois', M, SEG, { linhas: [linha('09:00', '10:00')], obs: ['Diagnóstico.'] })] });
    const T = await entrar(`${SEG} 15:00`, { largura: 820, altura: 1180 });
    await T.p.click(card(M) + ' button:has-text("Continuar")'); await T.p.waitForSelector('#riIni-texto'); await espera(300);
    await T.p.fill('#riIni-texto', '1400'); await T.p.fill('#riFim-texto', '1500'); await T.p.click('#riGuardar');
    const r = await ateQue(async () => { const x = (await ler(P)).ris[0]; return x.totalMin === 120 ? x : null; }, 4000) || (await ler(P)).ris[0];
    ok(horasDe(r) === '09:00-10:00 14:00-15:00' && T.p.dlg.some((x) => /Juntar/.test(x)), '3: outro período em «Das» e «às» junta-se depois de perguntar', [horasDe(r), T.p.dlg]);
    await T.fecha('3 (dois períodos)');
  }
  // Zero horas: pergunta, no cartão e em «Fechar o trabalho», e dizer que não deixa tudo como está.
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:00`); await mudaPedido(P, { ris: [ri('riZero', M, SEG, { obs: ['Sonda trocada.'], concluidaSim: true, assTec: ASS })] });
    const T = await entrar(`${SEG} 15:00`);
    T.p.aceita = false; await T.p.click(card(M) + ' button:has-text("Entregar ao escritório")'); await espera(500);
    ok(T.p.dlg.some((x) => /não tem horas/.test(x)) && (await ler(P)).estado === 'visita_marcada' && await T.p.isVisible('#riWrap'), '3: entregar um relatório sem horas pergunta primeiro, e dizendo que não abre-o', [T.p.dlg, (await ler(P)).estado]);
    await fechaRI(T.p).catch(() => {}); T.p.aceita = true; T.p.dlg.length = 0;
    if ((await ler(P)).estado === 'visita_marcada') await T.p.click(card(M) + ' button:has-text("Entregar ao escritório")').catch(() => {});
    ok((await entregue(P)).estado === 'por_faturar' && T.p.dlg.filter((x) => /não tem horas/.test(x)).length === 1, '3: e dizendo que sim entrega', T.p.dlg);
    const Q = await cria(), N = await marca(Q, `${SEG} 14:00`, `${SEG} 15:00`); await reler(T.p);
    await T.p.evaluate(() => { document.getElementById('toast').hidden = true; });
    await T.p.click(card(N) + ' button:has-text("Fechar o trabalho")'); await T.p.waitForSelector('#fcForm'); await espera(200);
    await T.p.fill('#fc-feito', 'Filtro limpo.'); await T.p.fill('#fc-ini-texto', ''); await T.p.fill('#fc-fim-texto', ''); await T.p.check('input[name="fc-estado"][value="concluido"]');
    await T.p.locator('#fc-ass').scrollIntoViewIfNeeded(); await espera(200); await risca(T.p, '#fc-ass');
    T.p.aceita = false; T.p.dlg.length = 0; await T.p.locator('#fcForm button:has-text("Guardar")').locator('visible=true').first().click(); await espera(500);
    ok(T.p.dlg.some((x) => /não tem horas/.test(x)) && (await ler(Q)).estado === 'visita_marcada', '3: «Fechar o trabalho» sem horas também pergunta', [T.p.dlg, await texto(T.p, '#t-err')]);
    T.p.aceita = true;
    await T.fecha('3 (zero horas)');
  }
};

// ---------- 9. Antes das 09:00, nos três sítios ----------
CASOS[9] = async () => {
  {
    const P = await cria(), M = await marca(P, `${SEG} 08:00`, `${SEG} 09:00`), T = await entrar(`${SEG} 09:00`, { largura: 820, altura: 1180 });
    await comecaCompleto(T.p, M, P);
    ok(await valorDe(T.p, '#riFim') === '', '9: no próprio dia o fim fica por preencher', await valorDe(T.p, '#riFim')); await T.p.click('#riAgora').catch(() => {});
    ok(await valorDe(T.p, '#riIni') === '08:00' && await valorDe(T.p, '#riFim') === '09:00' && /antes das 09:00.*continua/.test(await texto(T.p, '#riDasInfo')), '9: no relatório completo, a visita das 08:00 fica das 08:00 às 09:00 («Agora») e avisa sem travar', [await valorDe(T.p, '#riIni'), await valorDe(T.p, '#riFim'), await texto(T.p, '#riDasInfo')]);
    await captura(T.p, '9-completo');
    await T.p.click('#riAjuda button:has-text("Preencher horas")'); await espera(200);
    ok(await valorDe(T.p, '#riDurTotal') === '1:00', '9: e «Preencher horas» aceita', await valorDe(T.p, '#riDurTotal'));
    await T.fecha('9 (completo)');
  }
  {
    const P = await cria(), M = await marca(P, `${SEG} 08:00`, `${SEG} 09:00`), T = await entrar(`${SEG} 09:00`);
    await T.p.click(card(M) + ' button:has-text("Fechar o trabalho")'); await T.p.waitForSelector('#fcForm'); await espera(300);
    ok(await valorDe(T.p, '#fc-ini') === '08:00' && await valorDe(T.p, '#fc-fim') === '09:00', '9: «Fechar o trabalho» propõe as horas da visita', [await valorDe(T.p, '#fc-ini'), await valorDe(T.p, '#fc-fim')]);
    await T.p.fill('#fc-fim-texto', '0845'); await T.p.fill('#fc-feito', 'Filtro limpo.');
    ok(/0:45/.test(await texto(T.p, '#fc-info')) && /antes das 09:00.*continua/.test(await texto(T.p, '#fc-info')), '9: com o mesmo aviso', await texto(T.p, '#fc-info'));
    await captura(T.p, '9-fechar');
    await T.p.check('input[name="fc-estado"][value="concluido"]'); await T.p.locator('#fc-ass').scrollIntoViewIfNeeded(); await espera(200); await risca(T.p, '#fc-ass');
    await T.p.locator('#fcForm button:has-text("Guardar")').locator('visible=true').first().click();
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && horasDe(d.ris[0]) === '08:00-08:45' && d.ris[0].totalMin === 45, '9: e entrega 08:00 a 08:45', [d.estado, await texto(T.p, '#t-err')]);
    await T.fecha('9 (fechar)');
  }
  {
    const P = await cria(), M = await marca(P, `${SEG} 08:00`, `${SEG} 09:00`), T = await entrar(`${SEG} 08:00`);
    await comeca(T.p, M, P); await T.p.fill('#tmFim-texto', '0845'); await T.p.fill('#tmFeito', 'Filtro limpo.');
    ok(/antes das 09:00.*continua/.test(await texto(T.p, '#tmCedo')), '9: o registo rápido diz o mesmo');
    await assina(T.p); await T.p.click('#riEntregar');
    ok(horasDe((await entregue(P)).ris[0]) === '08:00-08:45', '9: e entrega');
    await T.fecha('9 (rápido)');
  }
};

// ---------- 2. O que se escreve não se perde, e o «voltar» ----------
const rascunhos = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('registo-rasc-')));
const recup = (p) => texto(p, '#riRecuperado');
const abreCartao = async (p, n) => { await p.click(card(n) + ' .td-b button:has-text("Continuar")'); await p.waitForSelector('#riWrap:not([hidden])'); await espera(350); };
CASOS[2] = async () => {
  // No registo rápido: o texto, as horas, o material e a peça, com e sem rede.
  for (const rede of [true, false]) {
    const onde = `2: registo rápido ${rede ? 'com' : 'sem'} rede`;
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P); await T.relogio(`${SEG} 10:42`); if (!rede) await T.ctx.setOffline(true);
    await T.p.fill('#tmFim-texto', '1040'); await T.p.fill('#tmFeito', 'Diagnóstico da sonda, sem tocar em guardar.');
    await T.p.click('#tmMais'); await T.p.fill('#tmMaterial', 'Fita isoladora'); await T.p.fill('#tmQtd', '2'); await T.p.click('#tmMateriais input[value=adq]');
    await T.p.click('#tmPendente'); await T.p.fill('#tmFalta', 'Sonda de temperatura'); await espera(500);
    if (!rede) await T.ctx.setOffline(false);
    ok(!(await ler(P)).ris[0].obs.some(Boolean), `${onde}: nada foi para o pedido`);
    await reabre(T.p);
    ok(/por guardar neste relatório, escritas às 10:42/.test(await texto(T.p, card(M))), `${onde}: a aplicação aberta outra vez diz no cartão que há coisas por guardar`, await texto(T.p, card(M)));
    if (rede) await captura(T.p, '2-cartao');
    await abreCartao(T.p, M);
    const v = [await valorDe(T.p, '#tmIni'), await valorDe(T.p, '#tmFim'), await valorDe(T.p, '#tmFeito'), await valorDe(T.p, '#tmMaterial'), await valorDe(T.p, '#tmQtd'), await T.p.isChecked('#tmMateriais input[value=adq]').catch(() => false), await valorDe(T.p, '#tmFalta'), await T.p.isVisible('#tmConfirmar')];
    ok(JSON.stringify(v) === JSON.stringify(['10:00', '10:40', 'Diagnóstico da sonda, sem tocar em guardar.', 'Fita isoladora', '2', true, 'Sonda de temperatura', true]), `${onde}: ao abrir o relatório volta tudo como estava`, v);
    ok(/Recuperado o que tinhas escrito às 10:42/.test(await recup(T.p)), `${onde}: e diz que o recuperou`, await recup(T.p));
    ok(!(await T.p.isVisible('#riEntrega')), `${onde}: sem a faixa do relatório completo por baixo`, await texto(T.p, '#riEntrega'));
    if (rede) await captura(T.p, '2-recuperado');
    await T.p.click('#riGuardar');
    ok(await ateQue(async () => (await ler(P)).ris[0].pecaRascunho === 'Sonda de temperatura') && await ateQue(async () => !(await rascunhos(T.p)).length, 3000) && !(await recup(T.p)), `${onde}: guardado, o rascunho sai`, await rascunhos(T.p));
    await T.fecha(onde);
  }
  // A assinatura também: recarrega logo a seguir a «Usar assinatura», e entrega-se.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await escreve(T.p, T.relogio, M, P, `${SEG} 10:50`, 'Condensador trocado.'); await assina(T.p);
    await reabre(T.p); await abreCartao(T.p, M);
    ok(await T.p.isVisible('.tm-resumo img') && await T.p.isVisible('#riEntregar'), '2: a assinatura feita antes de a aplicação fechar continua lá', await texto(T.p, '#riWrap'));
    await T.p.click('#riEntregar').catch(() => {});
    const d = await entregue(P);
    ok(d.estado === 'por_faturar' && !!d.ris[0].assTec && horasDe(d.ris[0]) === '10:00-10:50' && !(await rascunhos(T.p)).length, '2: e entrega-se, sem deixar rascunho', [d.estado, await rascunhos(T.p)]);
    await T.fecha('2 (assinatura)');
  }
  // No relatório completo: as observações, «às», o cliente. E «Deitar fora» volta ao que estava guardado.
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:00`), T = await entrar(`${SEG} 14:10`, { largura: 820, altura: 1180 });
    await comecaCompleto(T.p, M, P);
    await T.p.fill(obs1, 'Gás reposto.'); await T.p.fill('#riFim-texto', '1535'); await T.p.fill('#riPg input[aria-label="Km"]', '12'); await espera(500);
    await reabre(T.p); await abreCartao(T.p, M);
    const v = [await valorDe(T.p, obs1), await valorDe(T.p, '#riFim'), await valorDe(T.p, '#riPg input[aria-label="Km"]')];
    ok(JSON.stringify(v) === JSON.stringify(['Gás reposto.', '15:35', '12']) && /Recuperado/.test(await recup(T.p)), '2: no relatório completo também volta tudo', v);
    ok(/14:10 a 15:35/.test(await faixa(T.p)), '2: e as horas mudadas contam, da hora a que começou', await faixa(T.p));
    await captura(T.p, '2-recuperado-completo');
    await T.p.click('#riRecFora'); await espera(300);
    ok(await T.p.isVisible('#riWrap') && await valorDe(T.p, obs1) === '' && await valorDe(T.p, '#riFim') === '' && !(await rascunhos(T.p)).length && !(await recup(T.p)), '2: «Deitar fora» volta ao relatório guardado', [await valorDe(T.p, obs1), await valorDe(T.p, '#riFim'), await rascunhos(T.p)]);
    await T.fecha('2 (completo)');
  }
  // O relatório do pedido é mais novo do que o rascunho: não se tapa, diz-se.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P); await T.relogio(`${SEG} 10:20`); await T.p.fill('#tmFeito', 'Escrito no telemóvel.'); await espera(500);
    const doc = (await ler(P)).ris[0]; await mudaPedido(P, { ris: [{ ...doc, obs: ['Escrito no tablet, mais tarde.', '', '', '', '', ''], guardadoEm: `${SEG}T10:30:00.000Z` }] });
    await T.relogio(`${SEG} 10:40`); await reabre(T.p);
    ok(/escritas às 10:20/.test(await texto(T.p, card(M))), '2: o cartão diz que há coisas por guardar', await texto(T.p, card(M)));
    await abreCartao(T.p, M);
    const visto = await texto(T.p, '#riWrap') + ' ' + (await valorDe(T.p, obs1) || '') + ' ' + (await valorDe(T.p, '#tmFeito') || '');
    ok(/tablet, mais tarde/.test(visto) && /mudou este relatório depois/.test(await recup(T.p)) && /rascunho, escrito às 10:20/.test(await recup(T.p)), '2: os dois mexeram no mesmo: abre o que está no pedido, e diz que há um rascunho', await recup(T.p));
    await captura(T.p, '2-mais-novo');
    await T.p.click('#riRecVer').catch(() => {}); await espera(300);
    ok(await valorDe(T.p, '#tmFeito') === 'Escrito no telemóvel.', '2: que se pode ver', await valorDe(T.p, '#tmFeito'));
    ok(obsDe((await ler(P)).ris[0]) === 'Escrito no tablet, mais tarde.', '2: sem mexer no que está guardado');
    await T.fecha('2 (mais novo)');
  }
  // Duas pessoas no mesmo aparelho: cada uma com os seus rascunhos.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`, { largura: 820, altura: 1180 });
    await comecaCompleto(T.p, M, P); await T.p.fill(obs1, 'Só do técnico.'); await espera(500);
    const outra = async (c) => { await T.p.evaluate(() => { Object.keys(localStorage).filter((k) => /auth-token/.test(k)).forEach((k) => localStorage.removeItem(k)); }); await T.p.reload(); await entra(T.p, c); await T.p.waitForFunction((n) => document.getElementById('userTxt').textContent === n, c.nome); await T.p.waitForLoadState('networkidle'); await espera(400); };
    await outra(CONTAS.escritorio);
    await T.p.evaluate((h) => { location.hash = h; }, '#p/' + P); await T.p.waitForSelector('#sheetWrap:not([hidden]) .ri-lst button'); await T.p.click('.ri-lst button:has-text("Abrir")'); await T.p.waitForSelector('#riPg input'); await espera(300);
    ok(await valorDe(T.p, obs1) === '' && !(await recup(T.p)), '2: outra pessoa no mesmo aparelho não vê o rascunho do técnico', await valorDe(T.p, obs1));
    await fechaRI(T.p); await T.p.evaluate(() => { location.hash = '#hoje'; }); await outra(CONTAS.tecnico);
    await T.p.evaluate(() => { const b = document.getElementById('btnClose'); if (!document.getElementById('sheetWrap').hidden) b.click(); document.getElementById('rail-hoje').click(); }); await espera(300);
    await abreCartao(T.p, M);
    ok(await valorDe(T.p, obs1) === 'Só do técnico.', '2: e o técnico encontra-o quando volta a entrar', await valorDe(T.p, obs1));
    await T.fecha('2 (duas pessoas)');
  }
  // Aparelho sem espaço: a cópia de leitura de outra conta dá lugar ao rascunho.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P);
    // Um aparelho cheio: a partir daqui só cabe o que lá está (e a cópia de outra conta ocupa 100 000 letras).
    await T.p.evaluate(() => { localStorage.setItem('registo-cache-base:outra@registo-teste.invalid', 'x'.repeat(100000));
      const usado = () => Object.keys(localStorage).reduce((n, k) => n + k.length + localStorage.getItem(k).length, 0), max = usado() + 200, poe = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { const antes = (this.getItem(k) || '').length; if (this === localStorage && usado() - antes + String(v).length > max) throw new DOMException('cheio', 'QuotaExceededError'); return poe.call(this, k, v); }; });
    await T.p.fill('#tmFeito', 'Escrito sem espaço no aparelho.'); await espera(600);
    ok((await rascunhos(T.p)).length === 1, '2: sem espaço, a cópia de leitura de outra conta sai para o rascunho entrar', await rascunhos(T.p));
    ok(!(await T.p.evaluate(() => localStorage.getItem('registo-cache-base:outra@registo-teste.invalid'))), '2: (só essa cópia, que se volta a ler com rede)');
    await T.fecha('2 (sem espaço)');
  }
  // O «voltar» do telemóvel fecha o relatório, com a pergunta de sempre, e fica-se na aplicação.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P);
    await T.p.goBack(); await espera(300);
    ok(!(await T.p.isVisible('#riWrap')) && await T.p.isVisible('#hjFila') && T.p.dlg.length === 0, '2: sem nada por guardar, o «voltar» fecha o relatório e volta a «O meu dia»', [T.p.url(), T.p.dlg]);
    await abreCartao(T.p, M); await T.p.fill('#tmFeito', 'A meio.'); await espera(100);
    T.p.aceita = false; await T.p.goBack(); await espera(300);
    ok(await T.p.isVisible('#riWrap') && await valorDe(T.p, '#tmFeito') === 'A meio.' && T.p.dlg.length === 1 && /por guardar/.test(T.p.dlg[0]), '2: com alterações pergunta, e dizendo que não fica tudo como estava', T.p.dlg);
    T.p.aceita = true; await T.p.goBack(); await espera(300);
    ok(!(await T.p.isVisible('#riWrap')) && await T.p.isVisible('#hjFila'), '2: dizendo que sim, fecha e continua na aplicação', T.p.url());
    await abreCartao(T.p, M);
    ok(await valorDe(T.p, '#tmFeito') === 'A meio.', '2: e o que se tinha escrito ficou no aparelho', await valorDe(T.p, '#tmFeito'));
    // Fechar pelo botão não deixa passos a mais: a seguir abre-se a ficha, e o «voltar» fecha-a.
    await fechaRI(T.p); await espera(200);
    await T.p.click(card(M) + ' .td-cli'); await T.p.waitForSelector('#sheetWrap:not([hidden])'); await espera(200);
    await T.p.goBack(); await espera(300);
    ok(!(await T.p.isVisible('#sheetWrap')) && await T.p.isVisible('#hjFila'), '2: depois de fechar pelo botão, o «voltar» da ficha continua a fechar a ficha', T.p.url());
    await T.fecha('2 (voltar)');
  }
  // No escritório, a folha de obra e o relatório por cima da ficha: o «voltar» fecha só o que está à frente.
  {
    const P = await cria({ estado: 'por_faturar' }), E = await entrar(`${SEG} 12:00`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
    await E.p.evaluate((id) => { const b = [...document.querySelectorAll('button')].find((x) => x.id === 'rail-gerir'); b.click(); location.hash = '#p/' + id; }, P); await E.p.waitForSelector('#sheetWrap:not([hidden]) .folha-bloco button');
    await E.p.click('#sheetWrap .folha-bloco button'); await E.p.waitForSelector('#folhaWrap:not([hidden])'); await espera(200);
    await E.p.goBack(); await espera(300);
    ok(!(await E.p.isVisible('#folhaWrap')) && await E.p.isVisible('#sheetWrap'), '2: no escritório, o «voltar» fecha a folha de obra e fica a ficha', E.p.url());
    await E.fecha('2 (folha)');
  }
};

// ---------- 5. A obra de vários dias ----------
CASOS[5] = async () => {
  // No telemóvel: quarta e quinta. «Continuo amanhã», e na quinta um relatório novo, com o de ontem à vista.
  {
    const P = await cria({ estado: 'em_execucao', tipo: 'instalacao', descricao: 'Instalar duas máquinas', dataAceite: '2028-03-01' }), M = await marca(P, `${QUA} 08:00`, `${QUI} 17:00`, 'instalacao');
    let T = await entrar(`${QUA} 09:00`);
    ok(/dia 1 de 2/.test(await texto(T.p, card(M))), '5: o cartão diz em que dia da obra se vai', await texto(T.p, card(M)));
    await escreve(T.p, T.relogio, M, P, `${QUA} 17:00`, 'Tubagem passada e suportes montados.');
    const bs = await botoes(T.p, '#tmFimVisita');
    ok(bs[0]?.t === 'Continuo amanhã' && bs[0].cheio && bs.filter((b) => b.cheio).length === 1 && bs.some((b) => /Já está concluída/.test(b.t)), '5: no primeiro dia o botão principal é «Continuo amanhã»', bs);
    await captura(T.p, '5-dia1');
    await T.p.click('#tmContinua').catch(() => {}); await T.p.waitForSelector('#riWrap', { state: 'hidden', timeout: 4000 }).catch(() => {});
    let d = await ateQue(async () => { const x = await ler(P); return x.ris?.[0]?.continua ? x : null; }, 5000) || await ler(P);
    ok(d.estado === 'em_execucao' && d.ris.length === 1 && horasDe(d.ris[0]) === '09:00-12:00 13:00-17:00' && !d.ris[0].assTec && await estadoMarc(M) === 'confirmada', '5: guarda o dia sem assinar, sem fechar a marcação nem mudar o estado', [d.estado, d.ris.length, horasDe(d.ris[0]), await estadoMarc(M)]);
    const dia = await texto(T.p, '#hjFila');
    ok(/trabalhos de hoje estão feitos/.test(dia) && /continua amanhã/.test(dia) && /Próximo dia com trabalho: amanhã/.test(dia), '5: «O meu dia» diz que o dia está guardado e que a obra é o trabalho de amanhã', dia.slice(0, 500));
    await captura(T.p, '5-dia1-guardado');
    await T.ctx.close();
    T = await entrar(`${QUI} 08:55`);
    ok(!(await T.p.$(porEntregar(P))) && /dia 2 de 2/.test(await texto(T.p, card(M))) && await cheios(T.p, card(M) + ' .td-b') === 'Cheguei', '5: no segundo dia o cartão recomeça em «Cheguei», e o de ontem não conta como por entregar', await texto(T.p, '#hjFila'));
    await captura(T.p, '5-dia2');
    await comeca(T.p, M, P);
    ok(await valorDe(T.p, '#tmFeito') === '' && await valorDe(T.p, '#tmIni') === '08:55', '5: e abre um relatório novo, com a chegada de hoje', [await valorDe(T.p, '#tmFeito'), await valorDe(T.p, '#tmIni')]);
    ok(/Dia anterior · 15\/03 · 09:00 a 17:00/.test(await texto(T.p, '#tmVisita summary')) && (await botoes(T.p, '#riDias')).length === 2, '5: com o de ontem à vista', [await texto(T.p, '#tmVisita summary'), await texto(T.p, '#riDias')]);
    ok((await botoes(T.p, '#tmFimVisita'))[0]?.t === 'Concluir e assinar', '5: no último dia, o botão principal é «Concluir e assinar»');
    await captura(T.p, '5-dia2-relatorio');
    await T.relogio(`${QUI} 15:30`); await T.p.click('#tmAgora'); await T.p.fill('#tmFeito', 'Máquinas ligadas e testadas.'); await assina(T.p); await T.p.click('#riEntregar');
    d = await entregue(P);
    ok(d.estado === 'por_faturar' && d.ris.length === 2 && d.entregaTecnica?.ri === d.ris[1].id && d.ris[1].dataInicio === QUI && horasDe(d.ris[1]) === '08:55-12:00 13:00-15:30' && /2 relatórios da obra/.test(d.proximaAcao), '5: a entrega leva os dois relatórios, e a próxima ação di-lo', [d.estado, d.ris.map((x) => [x.dataInicio, horasDe(x)]), d.proximaAcao]);
    ok(await ateQue(async () => (await estadoMarc(M)) === 'feita'), '5: e a marcação fica feita');
    ok(T.p.dlg.length === 0, '5: sem perguntas', T.p.dlg);
    await T.fecha('5 (telemóvel)');
    // O escritório confere: vê os dois dias, e a folha leva as horas dos dois.
    const E = await entrar(`${QUI} 16:30`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
    await E.p.evaluate((h) => { location.hash = h; }, '#p/' + P); await E.p.waitForSelector('#btnPrincipal'); await E.p.click('#btnPrincipal'); await E.p.waitForSelector('#riDias:not([hidden])', { timeout: 4000 }).catch(() => {}); await espera(250);
    ok(/Dias desta obra 15\/03 · 7:00 16\/03 · 5:35/.test(await texto(E.p, '#riDias')) && /mais relatórios/.test(await texto(E.p, '#mdObra')), '5: o escritório que confere vê os dois relatórios da obra, com as horas', [await texto(E.p, '#riDias'), await texto(E.p, '#mdObra')]);
    await captura(E.p, '5-escritorio');
    await E.p.click('#riDias button:has-text("15/03")').catch(() => {}); await espera(300);
    ok(await valorDe(E.p, obs1) === 'Tubagem passada e suportes montados.', '5: e abre o do primeiro dia com um toque', await valorDe(E.p, obs1));
    await E.p.click('#riDias button:has-text("16/03")').catch(() => {}); await espera(300); await E.p.click('#riPrepararFolha'); await E.p.waitForSelector('#folhaWrap:not([hidden])'); await espera(300);
    const q = await E.p.$$eval('#folha tr', (trs) => trs.filter((t) => /Mão de obra: técnico/.test((t.querySelector('input[aria-label="Designação"]') || {}).value || '')).map((t) => t.querySelector('input[aria-label="Quantidade"]').value));
    ok(q.join() === '12,58', '5: e a folha de obra traz as horas dos dois dias (12,58)', q);
    await E.fecha('5 (escritório)');
  }
  // No tablet: a faixa oferece «Continuo a 20/03» numa obra de sexta a segunda; «Guardar» sem mais nada também não estraga o
  // segundo dia, e o que falta ao primeiro diz-se.
  {
    const P = await cria({ estado: 'em_execucao', tipo: 'instalacao', descricao: 'Instalar duas máquinas' }), M = await marca(P, `${SEX} 08:00`, '2028-03-20 17:00', 'instalacao');
    let T = await entrar(`${SEX} 16:45`, { largura: 820, altura: 1180 });
    await comecaCompleto(T.p, M, P); await T.p.fill(obs1, 'Suportes montados.');
    ok(await cheios(T.p, '#riEntrega') === 'Acabei agora: continuo a 20/03', '5: no tablet, à sexta-feira, a faixa oferece «Continuo a 20/03» (segunda)', [await faixa(T.p), await botoes(T.p, '#riEntrega')]);
    await captura(T.p, '5-tablet');
    await T.p.click('#riAgoraGuarda').catch(() => {}); await T.p.waitForSelector('#riWrap', { state: 'hidden', timeout: 4000 }).catch(() => {});
    let d = await ler(P);
    ok(d.estado === 'em_execucao' && d.ris[0]?.continua && horasDe(d.ris[0]) === '09:00-12:00 13:00-16:45', '5: e guarda o dia, até à hora de agora', [d.estado, horasDe(d.ris[0])]);
    // Como se na sexta só se tivesse guardado, sem horas.
    const r0 = d.ris[0]; await mudaPedido(P, { ris: [{ ...r0, continua: undefined, totalMin: 0, linhas: r0.linhas.map((l) => ({ ...l, ini: '', fim: '', desc: '', tec: '', data: '' })), guardadoEm: `${SEX}T17:10:00.000Z` }] });
    await T.ctx.close(); T = await entrar('2028-03-20 09:00', { largura: 820, altura: 1180 });
    ok(/17\/03 por acabar/.test(await texto(T.p, porEntregar(P))) && /Faltam as horas\./.test(await texto(T.p, porEntregar(P))), '5: na segunda, o relatório de sexta sem horas está no cimo, por acabar', await texto(T.p, porEntregar(P)));
    await T.p.click(porEntregar(P) + ' button:has-text("Acabar o relatório")').catch(() => {}); await T.p.waitForSelector('#riIni-texto'); await espera(300);
    await T.p.fill('#riIni-texto', '0900'); await T.p.fill('#riFim-texto', '1645'); await espera(100);
    ok(await cheios(T.p, '#riEntrega') === 'Guardar este dia', '5: aí o botão é «Guardar este dia»', await botoes(T.p, '#riEntrega'));
    await T.p.click('#riContinua').catch(() => {}); await T.p.waitForSelector('#riWrap', { state: 'hidden', timeout: 4000 }).catch(() => {}); await espera(300);
    ok(!(await T.p.$(porEntregar(P))) && horasDe((await ler(P)).ris[0]) === '09:00-12:00 13:00-16:45', '5: e o dia fica completo', horasDe((await ler(P)).ris[0]));
    // Na segunda, «Começar» abre um relatório novo; «Preencher horas» já não choca com as de sexta, e a entrega entra.
    await T.p.click(card(M) + ' .td-b button:has-text("Começar")'); await T.p.waitForSelector('#riIni-texto'); await ateQue(async () => (await ler(P)).ris.length === 2); await espera(400);
    await T.p.fill('#riFim-texto', '1700'); await T.p.click('#riAjuda button:has-text("Preencher horas")'); await espera(200);
    ok(await valorDe(T.p, '#riDurTotal') === '7:00', '5: no segundo dia «Preencher horas» aceita o mesmo horário', [await valorDe(T.p, '#riDurTotal'), await toast(T.p)]);
    await T.p.fill(obs1, 'Máquinas ligadas.'); await assina(T.p, '#riIrAssinar'); await T.p.click('#riEntregar').catch(() => {});
    d = await entregue(P);
    ok(d.estado === 'por_faturar' && d.ris.length === 2, '5: e entrega-se no último dia', [d.estado, d.ris.length]);
    await T.fecha('5 (tablet)');
  }
};

// ---------- 6. Na ficha, o botão principal do técnico é o do trabalho ----------
CASOS[6] = async () => {
  const principal = (p) => texto(p, '#sheetWrap #btnPrincipal');
  const abreFicha = async (p, sel) => { await p.click(sel + ' .td-cli'); await p.waitForSelector('#sheetWrap:not([hidden]) .ficha-topo'); await espera(250); };
  const fechaFicha = async (p) => { await p.click('#btnClose'); await p.waitForSelector('#sheetWrap', { state: 'hidden' }); await espera(150); };
  const semPassar = async (p) => !(await p.$('#sheetWrap [data-ja]')) && !/Passar já/.test(await texto(p, '#sheetWrap .ficha-topo'));
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:20`);
    await chega(T.p, M, P); await abreFicha(T.p, card(M));
    ok(await principal(T.p) === 'Começar o relatório' && await semPassar(T.p), '6: numa reparação, o botão principal da ficha é «Começar o relatório», sem «Passar já»', await texto(T.p, '#sheetWrap .ficha-topo'));
    await captura(T.p, '6-ficha');
    await T.p.click('#btnPrincipal'); await T.p.waitForSelector('#tmFeito'); await ateQue(async () => (await ler(P)).ris?.length); await espera(300); await fechaRI(T.p);
    ok(await principal(T.p) === 'Continuar o relatório' && await semPassar(T.p) && (await ler(P)).estado === 'visita_marcada', '6: a meio do trabalho é «Continuar o relatório», e o pedido fica onde está', await principal(T.p));
    await T.p.click('#btnPrincipal'); await T.p.waitForSelector('#tmFeito'); await espera(300); await T.p.fill('#tmFim-texto', '1050'); await T.p.fill('#tmFeito', 'Sonda trocada.'); await assina(T.p); await T.p.click('#riGuardar'); await ateQue(async () => !!(await ler(P)).ris[0].assTec); await espera(300); await fechaRI(T.p);
    ok(await principal(T.p) === 'Entregar ao escritório', '6: assinado, é «Entregar ao escritório»', await principal(T.p));
    // Também não há o toque único na lista de pedidos.
    await fechaFicha(T.p); await T.p.click('#rail-gerir'); await espera(400);
    ok(!(await T.p.$(`[data-ja="${P}"]`)), '6: nem o toque único na lista de pedidos');
    await T.fecha('6 (reparação)');
  }
  // Sem marcação de hoje: «Fechar o trabalho». Marcada para outro dia: espera. Para orçamento: como sempre.
  for (const [nome, extra, dia, tipo, espero] of [['com a visita de anteontem por fechar', {}, null, 'reparacao', 'Fechar o trabalho'], ['com a visita marcada para quinta', {}, QUI, 'reparacao', ''], ['numa visita para orçamento', { tipo: 'instalacao', descricao: 'Quer ar condicionado' }, QUA, 'visita', 'Visita feita: fazer orçamento']]) {
    const P = await cria(extra); if (dia) await marca(P, `${dia} 10:00`, `${dia} 11:00`, tipo); else await marca(P, `${SEG} 10:00`, `${SEG} 11:00`, tipo);
    const T = await entrar(`${QUA} 10:30`);
    await T.p.evaluate((h) => { location.hash = h; }, '#p/' + P); await T.p.waitForSelector('#sheetWrap:not([hidden]) .ficha-topo'); await espera(300);
    ok(await principal(T.p) === espero && (tipo === 'visita' || await semPassar(T.p)), `6: ${nome}, o botão principal é ${espero || 'nenhum'}`, await texto(T.p, '#sheetWrap .ficha-topo'));
    if (!espero) ok(/Visita a 16\/03, ainda por fazer/.test(await texto(T.p, '#sheetWrap .ficha-topo')) && !(await T.p.$('#btnPassoSec')), '6: e diz para quando é, sem «Visita feita»', await texto(T.p, '#sheetWrap .ficha-topo'));
    await T.fecha(`6 (${nome})`);
  }
};

// ---------- 7. «Cheguei» no cliente errado ----------
CASOS[7] = async () => {
  const chegada = async (P, M) => (await ler(P)).chegadas?.[M] || '';
  const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:00`), T = await entrar(`${SEG} 10:00`, { largura: 360, altura: 740 });
  // Quatro horas antes: pergunta, com o nome e a hora. Dizendo que não, nada fica registado.
  T.p.aceita = false; await T.p.click(card(M) + ' .tm-chegar'); await espera(500);
  ok(T.p.dlg.length === 1 && /14:00/.test(T.p.dlg[0]) && /10:00/.test(T.p.dlg[0]) && /Cliente Fictício/.test(T.p.dlg[0]) && !(await chegada(P, M)), '7: às 10:00, «Cheguei» na visita das 14:00 pergunta se é mesmo essa', T.p.dlg);
  // Dizendo que sim, o aviso tem «Desfazer», e não tapa os botões do cartão.
  T.p.aceita = true; await T.p.click(card(M) + ' .tm-chegar'); await ateQue(async () => !!(await chegada(P, M))); await T.p.waitForSelector(card(M) + ' .td-cheg'); await espera(200);
  ok(/Chegada registada às 10:00/.test(await toast(T.p)) && (await botoes(T.p, '#toast')).some((b) => b.t === 'Desfazer'), '7: o aviso tem «Desfazer»', await toast(T.p));
  await captura(T.p, '7-cheguei');
  ok(await T.p.evaluate((s) => { const b = [...document.querySelectorAll(s + ' .td-b button')].find((x) => /Começar/.test(x.textContent)), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }, card(M)), '7: e não tapa «Começar relatório»');
  await T.p.click('#toast button:has-text("Desfazer")').catch(() => {});
  ok(await ateQue(async () => !(await chegada(P, M)), 4000) && /Cheguei/.test(await texto(T.p, card(M) + ' .tm-chegar')) && (await ler(P)).historico.some((x) => /desfeita/.test(x.texto)), '7: «Desfazer» tira a chegada, e o cartão volta a «Cheguei»', [await chegada(P, M), await texto(T.p, card(M))]);
  // Corrigir a hora no cartão, com um toque; e o registo rápido começa à hora corrigida.
  await T.relogio(`${SEG} 14:20`); await reler(T.p); await T.p.click(card(M) + ' .tm-chegar'); await ateQue(async () => !!(await chegada(P, M))); await T.p.waitForSelector(card(M) + ' .td-cheg'); await espera(200);
  await T.p.click(card(M) + ' .td-cheg'); await T.p.waitForSelector('#ch-hora-texto', { timeout: 3000 }).catch(() => {});
  await captura(T.p, '7-corrigir');
  await T.p.fill('#ch-hora-texto', '1450').catch(() => {}); await T.p.click('.pop button:has-text("Guardar")').catch(() => {}); await espera(200);
  ok(/ainda não chegou/.test(await texto(T.p, '.pop')), '7: uma hora que ainda não chegou não se aceita', await texto(T.p, '.pop'));
  await T.p.fill('#ch-hora-texto', '1355').catch(() => {}); await T.p.click('.pop button:has-text("Guardar")').catch(() => {});
  ok(await ateQue(async () => (await chegada(P, M)).includes('T13:55'), 4000) && /Chegou às 13:55/.test(await texto(T.p, card(M))), '7: corrige-se para as 13:55', [await chegada(P, M), await texto(T.p, card(M))]);
  await T.p.click(card(M) + ' button:has-text("Começar relatório")'); await T.p.waitForSelector('#tmFeito'); await espera(400);
  ok(await valorDe(T.p, '#tmIni') === '13:55', '7: e o relatório começa a essa hora', await valorDe(T.p, '#tmIni'));
  // Com o relatório começado e ainda sem horas, corrigir a chegada corrige o início.
  await T.p.fill('#tmFeito', 'Diagnóstico.'); await T.p.click('#riGuardar'); await ateQue(async () => (await ler(P)).ris?.[0]?.inicioVisita === '13:55'); await espera(300); await fechaRI(T.p);
  await T.p.click(card(M) + ' .td-cheg'); await T.p.waitForSelector('#ch-hora-texto', { timeout: 3000 }).catch(() => {}); await T.p.fill('#ch-hora-texto', '1410').catch(() => {}); await T.p.click('.pop button:has-text("Guardar")').catch(() => {});
  ok(await ateQue(async () => (await ler(P)).ris[0].inicioVisita === '14:10', 4000), '7: e o relatório já começado acompanha a correção', (await ler(P)).ris[0].inicioVisita);
  // Sem rede também se desfaz.
  const Q = await cria({}, true), N = await marca(Q, `${SEG} 15:00`, `${SEG} 16:00`); await reler(T.p); await T.ctx.setOffline(true);
  await T.p.click(card(N) + ' .tm-chegar'); await T.p.waitForSelector(card(N) + ' .td-cheg'); await espera(200);
  ok(/Sem rede/.test(await toast(T.p)) && T.p.dlg.length === 2, '7: sem rede fica no aparelho (e a menos de duas horas não pergunta)', [await toast(T.p), T.p.dlg]);
  await T.p.click('#toast button:has-text("Desfazer")').catch(() => {}); await espera(400);
  ok(!(await T.p.$(card(N) + ' .td-cheg')), '7: e desfaz-se sem rede');
  await T.ctx.setOffline(false);
  await T.fecha('7');
};

// ---------- 8. O cliente assina no resumo, antes da entrega ----------
CASOS[8] = async () => {
  const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`, { largura: 360, altura: 740 });
  await escreve(T.p, T.relogio, M, P, `${SEG} 10:45`, 'Sonda trocada.'); await assina(T.p);
  ok(await T.p.isVisible('#tmCliente') && await valorDe(T.p, '#tmCliNome') === 'Contacto 2' && await T.p.isVisible('#riEntregar'), '8: o resumo assinado tem «Assinatura do cliente», com o nome do contacto, e já se pode entregar sem ela', await botoes(T.p, '#riWrap'));
  await captura(T.p, '8-resumo');
  await T.p.fill('#tmCliNome', 'D. Outra Fictícia').catch(() => {}); await assina(T.p, '#tmCliente').catch(() => {});
  ok(await T.p.isVisible('.tm-cliente img') && /D\. Outra Fictícia/.test(await texto(T.p, '.tm-cliente')) && /Falta só entregar/.test(await texto(T.p, '#riEntrega')), '8: o cliente assina ali, e continua a faltar só entregar', [await texto(T.p, '.tm-cliente'), await texto(T.p, '#riEntrega')]);
  await captura(T.p, '8-cliente');
  // Guardar, fechar e abrir outra vez: continua no resumo, com as duas assinaturas.
  await T.p.click('#riGuardar'); await ateQue(async () => !!(await ler(P)).ris[0].assCli); await espera(300); await fechaRI(T.p); await abreCartao(T.p, M);
  ok(await rapido(T.p) && await T.p.isVisible('.tm-cliente img'), '8: guardado e aberto outra vez, está como ficou');
  // Corrigir tira as duas, e a versão que o cliente assinou fica guardada.
  await T.p.click('#tmCorrigir'); await espera(300);
  ok(T.p.dlg.some((x) => /e a do cliente/.test(x)) && await T.p.isVisible('#tmFeito'), '8: corrigir avisa que o cliente assina outra vez', T.p.dlg);
  await T.p.fill('#tmFeito', 'Sonda do quarto trocada.'); await assina(T.p); await assina(T.p, '#tmCliente').catch(() => {}); await T.p.click('#riEntregar');
  const d = await entregue(P), r = d.ris[0];
  ok(d.estado === 'por_faturar' && !!r.assTec && !!r.assCli && r.cliNome === 'D. Outra Fictícia' && obsDe(r) === 'Sonda do quarto trocada.' && r.assinados?.length === 1 && obsDe(r.assinados[0].ri) === 'Sonda trocada.', '8: entrega-se com as duas assinaturas, e a versão assinada antes fica guardada', [d.estado, !!r.assCli, r.cliNome, r.assinados?.length]);
  await T.fecha('8');
};

// ---------- 10. Dois toques seguidos no mesmo sítio ----------
CASOS[10] = async () => {
  const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`, { largura: 360, altura: 740 });
  const doisToques = async (sel, ms = 90) => { const b = await T.p.locator(sel).locator('visible=true').first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await T.p.touchscreen.tap(x, y); await espera(ms); await T.p.touchscreen.tap(x, y); await espera(500); };
  await chega(T.p, M, P);
  await doisToques(card(M) + ' button:has-text("Começar relatório")');
  ok(await T.p.isVisible('#tmAssinar') && !(await T.p.isVisible('#tmRegresso')) && !(await T.p.isVisible('#tmPedir')), '10: dois toques em «Começar relatório» só abrem o relatório', await botoes(T.p, '#tmVisita'));
  await captura(T.p, '10-comecar');
  await T.relogio(`${SEG} 10:45`); await T.p.tap('#tmAgora'); await T.p.fill('#tmFeito', 'Sonda trocada.'); await espera(550); await T.p.tap('#tmAssinar'); await T.p.waitForSelector('#assinaturaTela'); await espera(300); await risca(T.p, '#assinaturaTela'); await espera(550);
  await doisToques('#assinaturaAplicar');
  ok(T.p.dlg.length === 0 && await T.p.isVisible('.tm-resumo img') && await T.p.isVisible('#riEntregar'), '10: dois toques em «Usar assinatura» não pedem para a retirar', [T.p.dlg, await botoes(T.p, '#tmVisita')]);
  // Passado meio segundo, o mesmo sítio volta a contar; e dois toques no mesmo botão contam os dois.
  await T.p.locator('#tmCorrigir').scrollIntoViewIfNeeded(); await espera(400); const c = await T.p.locator('#tmCorrigir').boundingBox(); await T.p.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2); await espera(400);
  ok(T.p.dlg.length === 1, '10: um toque de propósito, depois disso, conta', T.p.dlg);
  await T.fecha('10');
  const Q = await cria(), N = await marca(Q, `${SEG} 10:00`, `${SEG} 11:00`), U = await entrar(`${SEG} 10:00`, { largura: 820, altura: 1180 });
  await comecaCompleto(U.p, N, Q);
  const b = await U.p.locator('#riEqMais').boundingBox(); await U.p.touchscreen.tap(b.x + 20, b.y + 15); await espera(120); await U.p.touchscreen.tap(b.x + 20, b.y + 15); await espera(300);
  ok((await U.p.$$('.ri-eq')).length === 2, '10: dois toques em «+ Equipamento» juntam dois', (await U.p.$$('.ri-eq')).length);
  await U.fecha('10 (o mesmo botão)');
};

// ---------- 11. O motivo da devolução, enquanto se corrige ----------
CASOS[11] = async () => {
  for (const [largura, altura] of [[360, 740], [820, 1180]]) {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), motivo = 'Falta dizer que gás foi reposto e quanto';
    await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${M}`);
    await mudaPedido(P, { ris: [ri('riDev', M, SEG, { visitaRapida: true, linhas: [linha('10:00', '10:45')], obs: ['Gás reposto.'], concluidaSim: true })], relatorioDevolvido: { ri: 'riDev', motivo, em: `${SEG}T12:00:00.000Z`, por: 'Escritório Teste' } });
    const T = await entrar(`${SEG} 12:30`, { largura, altura });
    await T.p.click('#hjFila .td-dev button:has-text("Corrigir o relatório")'); await T.p.waitForSelector('#riWrap:not([hidden])'); await espera(300);
    const v = await T.p.evaluate(() => { const e = document.getElementById('riMotivo'), r = e.getBoundingClientRect(); return { t: e.innerText, topo: r.top, fundo: r.bottom, alt: innerHeight }; });
    ok(v.t.includes(motivo) && v.topo >= 0 && v.fundo < v.alt / 2, `11: a ${largura}x${altura}, o motivo da devolução está no cimo do relatório`, v);
    await captura(T.p, `11-${largura}`);
    await T.p.evaluate(() => { const s = document.querySelector('#riWrap .folha-palco'); s.scrollTop = s.scrollHeight; }); await espera(150);
    ok((await texto(T.p, '#riMotivo')).includes(motivo) && await T.p.evaluate(() => document.getElementById('riMotivo').getBoundingClientRect().top >= 0), `11: e continua à vista a deslizar (${largura})`);
    await (largura < 640 ? assina(T.p) : assina(T.p, '#riIrAssinar').catch(() => assina(T.p, '#riTelaTec'))); await T.p.click('#riEntregar');
    ok((await entregue(P)).estado === 'por_faturar', `11: e entrega-se (${largura})`);
    await T.fecha(`11 (${largura})`);
  }
};

// ---------- J. Com a junção das mudanças de duas pessoas ----------
CASOS.J = async () => {
  const volta = async (T) => { await T.ctx.setOffline(false); await reler(T.p); };
  const naFila = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /^registo-(fila|conflitos):/.test(k)).map((k) => k.split(':')[0] + ' ' + JSON.parse(localStorage.getItem(k)).length).join());
  const corrige = async (p, n, h) => { await p.click(card(n) + ' .td-cheg'); await p.waitForSelector('#ch-hora-texto'); await p.fill('#ch-hora-texto', h); await p.click('.pop button:has-text("Guardar")'); await espera(300); };
  // A obra de dois dias, com o segundo dia todo sem rede e o escritório a mexer no pedido e no relatório do primeiro.
  {
    const P = await cria({ estado: 'em_execucao', tipo: 'instalacao', descricao: 'Instalar duas máquinas', dataAceite: '2028-03-01' }), M = await marca(P, `${QUA} 08:00`, `${QUI} 17:00`, 'instalacao');
    let T = await entrar(`${QUA} 09:00`);
    await comeca(T.p, M, P); await T.p.fill('#tmFeito', 'Tubagem passada.'); await T.relogio(`${QUA} 17:00`); await T.p.click('#tmAgora');
    await T.ctx.setOffline(true); await T.p.click('#tmContinua'); await T.p.waitForSelector('#riWrap', { state: 'hidden' });
    ok(/continua amanhã/.test(await texto(T.p, '#hjFila')) && !(await ler(P)).ris[0].continua, 'J: «Continuo amanhã» sem rede fica no aparelho', await texto(T.p, '#hjFila'));
    await mudaPedido(P, { notas: 'Levar o escadote grande' }); await volta(T);
    let d = await ateQue(async () => { const x = await ler(P); return x.ris[0].continua ? x : null; }, 15000) || await ler(P);
    ok(d.estado === 'em_execucao' && d.ris.length === 1 && d.ris[0].continua && horasDe(d.ris[0]) === '09:00-12:00 13:00-17:00' && d.notas === 'Levar o escadote grande', 'J: e junta-se à nota que o escritório pôs entretanto', [d.estado, horasDe(d.ris[0]), d.notas]);
    await T.ctx.close();
    T = await entrar(`${QUI} 09:00`); await T.ctx.setOffline(true);
    await T.p.click(card(M) + ' .tm-chegar'); await T.p.waitForSelector(card(M) + ' .td-cheg'); await T.p.click(card(M) + ' button:has-text("Começar")'); await T.p.waitForSelector('#tmFeito'); await espera(300);
    await T.relogio(`${QUI} 15:30`); await T.p.click('#tmAgora'); await T.p.fill('#tmFeito', 'Máquinas ligadas.'); await assina(T.p); await T.p.click('#riEntregar'); await T.p.waitForSelector('#riWrap', { state: 'hidden' });
    const dia1 = (await ler(P)).ris[0];
    await mudaPedido(P, { notas: 'Cobrar a deslocação', proximaAcao: 'Ligar ao cliente', contacto: '900 000 099', ris: [{ ...dia1, obs: ['Tubagem passada e escadote devolvido.', '', '', '', '', ''], guardadoEm: `${QUI}T10:00:00.000Z` }] });
    await volta(T);
    d = await entregue(P, 15000);
    ok(d.estado === 'por_faturar' && d.ris.length === 2 && d.ris[1].dataInicio === QUI && d.entregaTecnica?.ri === d.ris[1].id && horasDe(d.ris[1]) === '09:00-12:00 13:00-15:30', 'J: o segundo dia, feito sem rede, entra inteiro e entregue', [d.estado, d.ris.map((x) => [x.dataInicio, horasDe(x)]), d.entregaTecnica]);
    ok(obsDe(d.ris[0]) === 'Tubagem passada e escadote devolvido.' && d.notas === 'Cobrar a deslocação' && d.contacto === '900 000 099' && /2 relatórios da obra/.test(d.proximaAcao), 'J: com o que o escritório mudou no relatório do primeiro dia, na nota e no telefone', [obsDe(d.ris[0]), d.notas, d.contacto, d.proximaAcao]);
    ok(String(d.chegadas?.[M]).startsWith(`${QUI}T09:00`) && await ateQue(async () => (await estadoMarc(M)) === 'feita', 10000) && !(await rascunhos(T.p)).length && !/[1-9]/.test((await naFila(T.p)).replace(/registo-/g, '')), 'J: a chegada é a do segundo dia, e não fica nada por enviar nem em rascunho', [d.chegadas, await naFila(T.p), await rascunhos(T.p)]);
    await T.fecha('J (obra)');
  }
  // A chegada corrigida e a chegada desfeita sem rede, com uma nota do escritório pelo meio.
  {
    const P = await cria(), M = await marca(P, `${SEG} 14:00`, `${SEG} 15:00`), Q = await cria({}, true), N = await marca(Q, `${SEG} 15:00`, `${SEG} 16:00`), T = await entrar(`${SEG} 14:20`);
    await chega(T.p, M, P); await espera(300); await chega(T.p, N, Q); await espera(300);
    await T.ctx.setOffline(true); await corrige(T.p, M, '1405');
    await T.p.click(card(N) + ' .td-cheg'); await T.p.click('.pop button:has-text("Ainda não cheguei")'); await espera(300);
    await mudaPedido(P, { notas: 'Nota do escritório' }); await mudaPedido(Q, { notas: 'Nota do escritório' }); await volta(T);
    ok(await ateQue(async () => String((await ler(P)).chegadas?.[M]).includes('T14:05'), 15000) && (await ler(P)).notas === 'Nota do escritório', 'J: a hora de chegada corrigida sem rede junta-se à nota do escritório', [(await ler(P)).chegadas, (await ler(P)).notas]);
    ok(await ateQue(async () => !(await ler(Q)).chegadas?.[N], 15000) && (await ler(Q)).notas === 'Nota do escritório', 'J: e a chegada retirada não volta', [(await ler(Q)).chegadas, (await ler(Q)).notas]);
    // Com rede e o pedido mudado sem o telemóvel saber: entra à primeira.
    await stub.desligaTempoReal(); await mudaPedido(Q, { notas: 'Outra nota' });
    await T.p.click(card(N) + ' .tm-chegar');
    ok(await ateQue(async () => !!(await ler(Q)).chegadas?.[N], 6000) && (await ler(Q)).notas === 'Outra nota', 'J: «Cheguei» com o pedido mudado entretanto entra à primeira', [(await ler(Q)).chegadas, (await ler(Q)).notas]);
    await stub.ligaTempoReal();
    await T.fecha('J (chegadas)');
  }
  // O mesmo relatório mudado no tablet, com uma gravação na fila e um rascunho por cima dela: nada se tapa em silêncio.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P); const doc = (await ler(P)).ris[0];
    await T.relogio(`${SEG} 10:30`); await T.ctx.setOffline(true); await T.p.fill('#tmFeito', 'Do telemóvel, guardado.'); await T.p.click('#riGuardar'); await espera(400);
    await T.p.fill('#tmFeito', 'Do telemóvel, guardado. E mais isto.'); await espera(500);
    await mudaPedido(P, { ris: [{ ...doc, obs: ['Do tablet.', '', '', '', '', ''], guardadoEm: `${SEG}T10:10:00.000Z` }] });
    await T.relogio(`${SEG} 10:40`); await T.ctx.setOffline(false); await reabre(T.p);
    await ateQue(async () => /conflitos [1-9]/.test(await naFila(T.p)), 10000);
    ok(obsDe((await ler(P)).ris[0]) === 'Do tablet.' && /conflitos 1/.test(await naFila(T.p)), 'J: o mesmo relatório mudado nos dois sítios fica por escolher', [obsDe((await ler(P)).ris[0]), await naFila(T.p)]);
    await reler(T.p); await abreCartao(T.p, M);
    const visto = await valorDe(T.p, '#tmFeito') || await valorDe(T.p, obs1);
    ok(visto === 'Do tablet.' && /mudou este relatório depois/.test(await recup(T.p)), 'J: ao abrir vê-se o que está no pedido, e diz-se que há um rascunho', [visto, await recup(T.p)]);
    await captura(T.p, 'J-rascunho');
    await T.p.click('#riRecVer'); await espera(300);
    ok(await valorDe(T.p, '#tmFeito') === 'Do telemóvel, guardado. E mais isto.', 'J: que se pode ver', await valorDe(T.p, '#tmFeito'));
    await T.fecha('J (o mesmo relatório)');
  }
};

// ---------- R. O mesmo relatório escrito por duas pessoas ----------
CASOS.R = async () => {
  const historia = async (id) => JSON.stringify((await ler(id)).historico);
  const doEscritorio = (id, patch) => bd.sql(`update public.pedidos set dados = dados || ${txt({ atualizadoPor: CONTAS.escritorio.email, ...patch })}, versao = versao + 1 where id = '${id}'`);
  const doTecnico = (id, patch) => bd.sql(`update public.pedidos set dados = dados || ${txt({ atualizadoPor: CONTAS.tecnico.email, ...patch })}, versao = versao + 1 where id = '${id}'`);
  const base = (id, M, x = {}) => ri(id, M, SEG, { linhas: [linha('10:00', '11:00')], obs: ['Aparelho montado.'], materiais: [{ desc: 'Placa eletrónica', adq: false, stk: true, cli: false, qtd: '1', vun: '', vtot: '' }], ...x });
  const abreDaFicha = async (p, id) => { await p.evaluate((h) => { location.hash = h; }, '#p/' + id); await p.waitForSelector('#sheetWrap:not([hidden]) .ri-lst button'); await p.click('.ri-lst button:has-text("Abrir")'); await p.waitForSelector('#riPg input'); await espera(300); };
  const obsN = (n) => `#riPg input[aria-label="Observações ${n}"]`;
  // O escritório põe o preço enquanto o técnico escreve e muda a quantidade. A página já se atualizou, ou ainda não, e o telemóvel
  // tem o relógio uma hora atrasado: fica tudo, sem perguntas.
  for (const [nome, hora, relido] of [['já relido', '12:10', true], ['por reler', '12:10', false], ['com o telemóvel uma hora atrasado', '10:10', true]]) {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [base('riDois', M)] });
    const E = await entrar(`${SEG} 12:00`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
    await abreDaFicha(E.p, P); await E.p.click('#riValBt'); await E.p.locator('#riPg input[aria-label="Valor unitário"]').first().fill('10,50');
    const g = (await ler(P)).ris[0];
    await doTecnico(P, { ris: [{ ...g, obs: ['Aparelho montado.', 'Fuga no tubo da sala, falta soldar.', '', '', '', ''], materiais: [{ ...g.materiais[0], qtd: '2' }].concat(g.materiais.slice(1)), guardadoEm: `${SEG}T${hora}:00.000Z` }] });
    await E.relogio(`${SEG} 12:15`); if (relido) await reler(E.p);
    await E.p.click('#riGuardar');
    const r = await ateQue(async () => { const x = (await ler(P)).ris[0]; return x.materiais[0].vun === '10,50' ? x : null; }, 6000) || (await ler(P)).ris[0];
    ok(obsDe(r) === 'Aparelho montado. Fuga no tubo da sala, falta soldar.' && r.materiais[0].qtd === '2' && r.materiais[0].vun === '10,50' && r.materiais[0].vtot === '21,00', `R: ${nome}, fica o texto e a quantidade do técnico e o preço do escritório, com o total certo`, [obsDe(r), r.materiais[0]]);
    ok(E.p.dlg.length === 0 && !(await E.p.isVisible('#riEscolha')) && /junto com o que .* mudou/.test(await toast(E.p)) && await valorDe(E.p, obsN(2)) === 'Fuga no tubo da sala, falta soldar.', `R: ${nome}, sem perguntas, a dizer que se juntou e com tudo no ecrã`, [await toast(E.p), await valorDe(E.p, obsN(2))]);
    ok(!/10,50/.test(await historia(P)), `R: ${nome}, o histórico não leva o preço`);
    await E.fecha(`R (${nome})`);
  }
  // O técnico no tablet, com outra linha de observações e as horas mudadas pelo escritório.
  {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [base('riTab', M)] });
    const T = await entrar(`${SEG} 11:00`, { largura: 820, altura: 1180 });
    await abreCartao(T.p, M); await T.p.fill(obsN(2), 'Fuga soldada.');
    const g = (await ler(P)).ris[0]; await doEscritorio(P, { ris: [{ ...g, obs: ['Aparelho montado.', '', 'O cliente pede fatura em nome da empresa.', '', '', ''], linhas: [{ ...g.linhas[0], fim: '12:30' }].concat(g.linhas.slice(1)), guardadoEm: `${SEG}T11:10:00.000Z` }] });
    await reler(T.p); await T.p.click('#riGuardar');
    const r = await ateQue(async () => { const x = (await ler(P)).ris[0]; return /soldada/.test(obsDe(x)) ? x : null; }, 6000) || (await ler(P)).ris[0];
    ok(obsDe(r) === 'Aparelho montado. Fuga soldada. O cliente pede fatura em nome da empresa.' && r.linhas[0].fim === '12:30' && r.totalMin === 150, 'R: no tablet, linhas diferentes ficam as duas, com as horas do escritório e o total refeito', [obsDe(r), r.linhas[0].fim, r.totalMin]);
    // Uma linha nova de cada um no mesmo sítio: ficam as duas.
    await espera(300); const g2 = (await ler(P)).ris[0]; await T.p.fill(obsN(4), 'Do técnico.'); await doEscritorio(P, { ris: [{ ...g2, obs: g2.obs.map((o, i) => (i === 3 ? 'Do escritório.' : o)) }] }); await reler(T.p); await T.p.click('#riGuardar');
    ok(await ateQue(async () => /Do escritório\. Do técnico\./.test(obsDe((await ler(P)).ris[0])), 6000), 'R: duas linhas novas no mesmo sítio ficam as duas', obsDe((await ler(P)).ris[0]));
    await T.fecha('R (tablet)');
  }
  // Os dois mudam o mesmo: mostram-se os dois textos. «Agora não» não perde nada; os dois; e escolher um deixa o outro no histórico.
  for (const [largura, altura] of [[360, 740], [740, 360], [820, 1180]]) {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [base('riMesmo', M, { visitaRapida: true })] });
    const T = await entrar(`${SEG} 11:00`, { largura, altura }), campo = largura < 820 ? '#tmFeito' : obs1, onde = `R (${largura})`;
    await abreCartao(T.p, M); await T.p.fill(campo, 'Aparelho montado e fuga soldada.');
    const deles = async (t) => { const g = (await ler(P)).ris[0]; await doEscritorio(P, { ris: [{ ...g, obs: [t, '', '', '', '', ''], guardadoEm: `${SEG}T09:00:00.000Z` }] }); await reler(T.p); };
    await deles('Aparelho montado. Faturar à empresa.'); await T.p.click('#riGuardar'); await espera(400);
    const q = await texto(T.p, '#riEscolha');
    ok(/O teu Aparelho montado e fuga soldada\./.test(q) && /De Escritório Teste Aparelho montado\. Faturar à empresa\./.test(q) && /^Escolhe o que fica Tu e Escritório Teste mudaram o mesmo/.test(q) && obsDe((await ler(P)).ris[0]) === 'Aparelho montado. Faturar à empresa.', `${onde}: com o mesmo texto mudado pelos dois, mostra o de cada um e não grava`, q);
    ok(await T.p.evaluate(() => [...document.querySelectorAll('#riEscolha button')].every((b) => b.getBoundingClientRect().height >= 44) && document.querySelector('#riEscolha').scrollWidth <= document.querySelector('#riEscolha').clientWidth + 1 && document.querySelector('#riEscolheOk').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.re-corpo').clientHeight >= 90), `${onde}: o quadro cabe, com alvos de 44 px`);
    await captura(T.p, `R-escolha-${largura}`);
    await T.p.click('#riEscolheNao'); await espera(200);
    ok(await valorDe(T.p, campo) === 'Aparelho montado e fuga soldada.' && (await rascunhos(T.p)).length === 1, `${onde}: «Agora não» deixa o meu texto no ecrã e no aparelho`, await valorDe(T.p, campo));
    // Com a aplicação fechada a meio, abre-se o do pedido e o rascunho continua lá.
    await reabre(T.p); await abreCartao(T.p, M);
    ok(await valorDe(T.p, campo) === 'Aparelho montado. Faturar à empresa.' && /mudou este relatório depois/.test(await recup(T.p)), `${onde}: aberto outra vez, vê-se o do pedido e diz-se que há um rascunho`, await recup(T.p));
    await T.p.click('#riRecVer'); await espera(300); await T.p.click('#riGuardar'); await T.p.waitForSelector('#riEscolha[open]');
    await T.p.click('#riEscolha [data-lado=dois]'); await T.p.click('#riEscolheOk');
    ok(await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Aparelho montado. Faturar à empresa. · Aparelho montado e fuga soldada.', 5000), `${onde}: «Ficam os dois» junta os dois textos`, obsDe((await ler(P)).ris[0]));
    await espera(400); await T.p.fill(campo, 'Só fuga soldada.'); await deles('Só faturar à empresa.'); await T.p.click('#riGuardar'); await T.p.waitForSelector('#riEscolha[open]');
    await T.p.click('#riEscolha [data-lado=dele]'); await T.p.click('#riEscolheOk');
    ok(await ateQue(async () => /Só fuga soldada/.test(await historia(P)), 5000) && obsDe((await ler(P)).ris[0]) === 'Só faturar à empresa.' && !(await rascunhos(T.p)).length, `${onde}: escolher o do outro deixa o meu texto no histórico`, [obsDe((await ler(P)).ris[0]), await rascunhos(T.p)]);
    await T.fecha(onde);
  }
  // O rascunho sabe de que versão partiu: com a aplicação morta a meio, junta-se ao que o escritório mudou entretanto.
  {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [base('riRasc', M, { visitaRapida: true })] });
    const T = await entrar(`${SEG} 11:00`); await abreCartao(T.p, M); await T.p.fill('#tmFeito', 'Montado e testado.'); await espera(900);
    const g = (await ler(P)).ris[0]; await doEscritorio(P, { ris: [{ ...g, morada: 'Rua Corrigida 5', guardadoEm: `${SEG}T23:00:00.000Z` }] });
    await reabre(T.p); await abreCartao(T.p, M);
    ok(await valorDe(T.p, '#tmFeito') === 'Montado e testado.' && /Recuperado o que tinhas escrito às .*, junto com o que Escritório Teste mudou depois/.test(await recup(T.p)), 'R: o rascunho entra, junto com a mudança do escritório, e diz-se', [await valorDe(T.p, '#tmFeito'), await recup(T.p)]);
    await T.p.click('#riGuardar');
    ok(await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Montado e testado.', 6000) && (await ler(P)).ris[0].morada === 'Rua Corrigida 5' && !(await rascunhos(T.p)).length, 'R: e guardado fica com os dois', [obsDe((await ler(P)).ris[0]), (await ler(P)).ris[0].morada]);
    await T.fecha('R (rascunho)');
  }
  // Fechar a visita por acabar leva também a mudança do escritório, e quem se nomeia é quem mexeu no relatório.
  {
    const P = await cria({ estado: 'visita_marcada' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P); await T.p.fill('#tmFim-texto', '1040'); await T.p.fill('#tmFeito', 'Diagnóstico feito.'); await espera(300);
    const x = await ler(P); await bd.sql(`update public.pedidos set dados = dados || ${txt({ atualizadoPor: 'whatsapp', historico: x.historico.concat([{ em: `${SEG}T10:01:00.000Z`, texto: 'Relatório de intervenção de 13/03/2028 atualizado', por: 'Rita Fictícia' }]), ris: [{ ...x.ris[0], morada: 'Rua Corrigida 7' }] })}, versao = versao + 1 where id = '${P}'`);
    await reler(T.p); await T.p.click('#tmPendente'); await T.p.fill('#tmFalta', 'Condensador 45 uF'); await T.p.click('#tmConfirmar');
    const d = await ateQue(async () => { const y = await ler(P); return y.estado === 'espera_fornecedor' ? y : null; }, 8000) || await ler(P);
    ok(d.estado === 'espera_fornecedor' && d.ris[0].morada === 'Rua Corrigida 7' && obsDe(d.ris[0]).startsWith('Diagnóstico feito.') && /Condensador/.test(d.ris[0].pecaPendente || ''), 'R: «Falta uma peça» fecha a visita sem apagar a mudança do escritório', [d.estado, d.ris[0].morada, obsDe(d.ris[0]), await aviso(T.p), await toast(T.p)]);
    await T.fecha('R (falta uma peça)');
  }
  // Entregue ou assinado pelo cliente entretanto: não se muda por baixo da assinatura; o preço do escritório ainda entra na entrega.
  {
    const P = await cria({ estado: 'em_execucao' }), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P, { ris: [base('riFech', M)] });
    const E = await entrar(`${SEG} 12:00`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
    await abreDaFicha(E.p, P); await E.p.click('#riValBt'); await E.p.locator('#riPg input[aria-label="Valor unitário"]').first().fill('7,00');
    let g = (await ler(P)).ris[0]; await doTecnico(P, { estado: 'por_faturar', entregaTecnica: { ri: g.id, em: `${SEG}T11:30:00.000Z` }, ris: [{ ...g, assTec: ASS, obs: ['Aparelho montado.', 'Entregue.', '', '', '', ''] }] });
    await reler(E.p); await E.p.click('#riGuardar');
    ok(await ateQue(async () => (await ler(P)).ris[0].materiais[0].vun === '7,00', 6000) && !!(await ler(P)).ris[0].assTec && /Entregue\./.test(obsDe((await ler(P)).ris[0])) && (await ler(P)).estado === 'por_faturar', 'R: o preço que o escritório estava a pôr entra no relatório entregue pelo meio', [(await ler(P)).ris[0].materiais[0], await toast(E.p)]);
    await E.fecha('R (entregue)');
    const P2 = await cria({ estado: 'em_execucao' }), M2 = await marca(P2, `${SEG} 10:00`, `${SEG} 11:00`); await mudaPedido(P2, { ris: [base('riAss', M2)] });
    const F = await entrar(`${SEG} 12:00`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.escritorio });
    await abreDaFicha(F.p, P2); await F.p.fill(obsN(3), 'Escrito depois.');
    g = (await ler(P2)).ris[0]; await doTecnico(P2, { ris: [{ ...g, assTec: ASS, assCli: ASS, cliNome: 'Cliente Fictício' }] });
    await reler(F.p); await F.p.click('#riGuardar'); await espera(500);
    const f = (await ler(P2)).ris[0];
    ok(!!f.assCli && !/Escrito depois/.test(obsDe(f)) && /cliente já assinou este relatório.*desbloqueia/.test(await toast(F.p)) && (await rascunhos(F.p)).length === 1 && await valorDe(F.p, obsN(3)) === 'Escrito depois.', 'R: por baixo da assinatura do cliente não entra texto novo: diz-se, e o texto fica no aparelho', [obsDe(f), await toast(F.p)]);
    await F.fecha('R (assinado)');
  }
  // Sem rede: partes diferentes juntam-se quando ela volta; a mesma escolhe-se, e o texto que não fica vai para o histórico.
  {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
    await comeca(T.p, M, P); await T.p.fill('#tmFeito', 'Sonda trocada.'); await T.p.click('#riGuardar'); await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Sonda trocada.'); await espera(300);
    await T.ctx.setOffline(true); await T.p.fill('#tmFeito', 'Sonda trocada e testada.'); await T.p.click('#riGuardar'); await espera(400);
    let g = (await ler(P)).ris[0]; await doEscritorio(P, { ris: [{ ...g, morada: 'Rua Corrigida 9', materiais: [{ desc: 'Sonda', adq: true, stk: false, cli: false, qtd: '1', vun: '', vtot: '' }].concat(g.materiais.slice(1)) }] });
    await T.ctx.setOffline(false); await reler(T.p);
    g = await ateQue(async () => { const x = (await ler(P)).ris[0]; return /testada/.test(obsDe(x)) ? x : null; }, 15000) || (await ler(P)).ris[0];
    ok(obsDe(g) === 'Sonda trocada e testada.' && g.morada === 'Rua Corrigida 9' && g.materiais[0].desc === 'Sonda', 'R: sem rede, o texto do técnico e a morada e o material do escritório juntam-se no mesmo relatório', [obsDe(g), g.morada, g.materiais[0].desc]);
    // Com o relatório ainda aberto, guardar outra vez traz o do escritório para o ecrã e não apaga nada.
    await espera(400); await T.p.fill('#tmFeito', 'Sonda trocada, testada e limpa.'); await T.p.click('#riGuardar');
    ok(await ateQue(async () => /limpa/.test(obsDe((await ler(P)).ris[0])), 6000) && (await ler(P)).ris[0].morada === 'Rua Corrigida 9' && (await ler(P)).ris[0].materiais[0].desc === 'Sonda' && !(await T.p.isVisible('#riEscolha')), 'R: e guardar a seguir, com o relatório aberto, não o apaga nem pergunta', [obsDe((await ler(P)).ris[0]), (await ler(P)).ris[0].morada]);
    await espera(300); await T.ctx.setOffline(true); await T.p.fill('#tmFeito', 'Versão do técnico.'); await T.p.click('#riGuardar'); await espera(400);
    g = (await ler(P)).ris[0]; await doEscritorio(P, { ris: [{ ...g, contacto: '900 000 077', obs: ['Versão do escritório.', '', '', '', '', ''] }] });
    await T.p.click('#riFechar'); await espera(200); await T.ctx.setOffline(false); await reler(T.p);
    await T.p.waitForSelector('#offVer:not([hidden])', { timeout: 15000 }); await T.p.click('#offVer'); await T.p.waitForSelector('.pop .cf-escolha'); await T.p.click('.pop button:has-text("Ficar com a minha")');
    ok(await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Versão do técnico.', 6000) && (await ler(P)).ris[0].contacto === '900 000 077' && /Versão do escritório/.test(await historia(P)), 'R: o mesmo texto mudado sem rede escolhe-se: fica o do técnico, com o contacto que o escritório corrigiu, e o outro texto no histórico', [obsDe((await ler(P)).ris[0]), (await ler(P)).ris[0].contacto]);
    await T.fecha('R (sem rede)');
  }
};

// ---------- P. A resposta de «Guardar» que se perde ----------
// A rede cai com o relatório já na base e a resposta por chegar: o que o técnico escreve a seguir não é um conflito com ele
// próprio. Repete-se com o escritório a mudar outra parte do mesmo relatório, e com a segunda gravação com e sem rede.
CASOS.P = async () => {
  for (const segunda of ['sem rede', 'com rede']) {
    const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`), onde = `P, a segunda ${segunda}`;
    await comeca(T.p, M, P); await espera(300); await T.p.fill('#tmFeito', 'Sonda trocada.');
    let perdidas = 0;
    stub.perdeResposta = (r) => { if (perdidas || !/rpc\/guardar_pedido/.test(r.caminho) || r.status !== 200) return false; perdidas++; if (segunda === 'sem rede') stub.cortado = true; return true; };
    await T.p.click('#riGuardar'); await ateQue(async () => perdidas === 1); await espera(500);
    ok(obsDe((await ler(P)).ris[0]) === 'Sonda trocada.' && await T.p.inputValue('#tmFeito') === 'Sonda trocada.', `${onde}: a base ficou com o relatório e o telemóvel não o sabe`, await toast(T.p));
    const g0 = (await ler(P)).ris[0];
    await bd.sql(`update public.pedidos set dados = dados || ${txt({ atualizadoPor: CONTAS.escritorio.email, ris: [{ ...g0, morada: 'Rua Corrigida 9' }] })}, versao = versao + 1 where id = '${P}'`);
    await T.p.fill('#tmFeito', 'Sonda trocada e testada.'); await T.p.click('#riGuardar'); await espera(500);
    stub.perdeResposta = null; stub.cortado = false; await T.p.evaluate(() => window.dispatchEvent(new Event('online'))); await reler(T.p);
    const g = await ateQue(async () => { const x = (await ler(P)).ris[0]; return /testada/.test(obsDe(x)) ? x : null; }, 15000) || (await ler(P)).ris[0];
    ok(obsDe(g) === 'Sonda trocada e testada.' && g.morada === 'Rua Corrigida 9', `${onde}: fica o último texto do técnico e a morada do escritório`, [obsDe(g), g.morada, await toast(T.p)]);
    ok(!(await T.p.isVisible('#riEscolha')) && !(await T.p.isVisible('#offVer')) && await T.p.inputValue('#tmFeito') === 'Sonda trocada e testada.', `${onde}: sem perguntar nada`, await toast(T.p));
    ok((await ler(P)).historico.filter((h) => /Relatório de intervenção .* atualizado/.test(h.texto)).length <= 2, `${onde}: e sem linhas repetidas no histórico`, (await ler(P)).historico.map((h) => h.texto));
    await T.fecha(onde);
  }
};

// ---------- V. A releitura a seguir a «Guardar» que não chega ----------
// Depois de gravar, a página lê os pedidos outra vez. Se a rede cai aí, vale a cópia do aparelho, que é de antes da gravação:
// o pedido no ecrã não pode andar para trás, senão o que se escreve a seguir dá conflito com o que a própria pessoa gravou.
CASOS.V = async () => {
  await stub.ligaTempoReal(); // é ele que manda reler, como no registo verdadeiro
  const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`), T = await entrar(`${SEG} 10:00`);
  await comeca(T.p, M, P); await espera(600); await T.p.fill('#tmFeito', 'Sonda trocada.');
  let cortadas = 0; stub.perdeResposta = (r) => r.metodo === 'GET' && ++cortadas > 0;
  await T.p.click('#riGuardar'); await ateQue(async () => obsDe((await ler(P)).ris[0]) === 'Sonda trocada.'); await espera(300);
  await T.ctx.setOffline(true); await T.p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(500);
  await T.p.fill('#tmFeito', 'Sonda trocada e testada.'); await T.p.click('#riGuardar'); await espera(500);
  ok(cortadas > 0, 'V: a página tentou reler e não conseguiu', cortadas);
  const g0 = (await ler(P)).ris[0];
  await bd.sql(`update public.pedidos set dados = dados || ${txt({ atualizadoPor: CONTAS.escritorio.email, ris: [{ ...g0, morada: 'Rua Corrigida 9' }] })}, versao = versao + 1 where id = '${P}'`);
  stub.perdeResposta = null; await T.ctx.setOffline(false); await reler(T.p);
  const g = await ateQue(async () => { const x = (await ler(P)).ris[0]; return /testada/.test(obsDe(x)) ? x : null; }, 12000) || (await ler(P)).ris[0];
  ok(obsDe(g) === 'Sonda trocada e testada.' && g.morada === 'Rua Corrigida 9', 'V: fica o último texto do técnico e a morada do escritório', [obsDe(g), g.morada, await toast(T.p), cortadas]);
  ok(!(await T.p.isVisible('#riEscolha')) && !(await T.p.isVisible('#offVer')), 'V: sem perguntar ao técnico entre dois textos dele', await toast(T.p));
  // Guardar, perder a rede antes da leitura, fechar a aplicação e abri-la sem rede: está lá o que se guardou.
  await espera(400); stub.perdeResposta = (r) => r.metodo === 'GET';
  await T.p.fill('#tmFeito', 'Sonda trocada, testada e limpa.'); await T.p.click('#riGuardar'); await ateQue(async () => /limpa/.test(obsDe((await ler(P)).ris[0]))); await espera(400);
  stub.perdeResposta = null; stub.cortado = true;
  await T.p.reload(); await T.p.waitForSelector(card(M) + ' .td-b button:has-text("Continuar")', { timeout: 20000 }); await abreCartao(T.p, M);
  ok(await T.p.inputValue('#tmFeito') === 'Sonda trocada, testada e limpa.', 'V: ao abrir outra vez sem rede, está o que se guardou', await T.p.inputValue('#tmFeito'));
  stub.cortado = false;
  await T.fecha('V'); stub.desligaTempoReal();
};

// ---------- 12. O «Hoje» do técnico ----------
CASOS[12] = async () => {
  // O que se toca, à vista, com menos de 44 px (as ligações dentro de um texto não contam).
  const pequenos = (p, sel) => p.$$eval(sel, (es) => es.filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map((e) => { const r = e.getBoundingClientRect(); return [(e.innerText || e.getAttribute('aria-label') || e.id).trim().slice(0, 30).replace(/\s+/g, ' '), Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44));
  const P = await cria(), M = await marca(P, `${SEG} 10:00`, `${SEG} 11:00`);
  const F1 = await cria({ estado: 'por_faturar', dono: TEC, proximaAcao: 'Emitir a fatura e registar o número', dataProximaAcao: SEG, descricao: 'Troca de sonda' }, true);
  for (const [largura, altura] of [[360, 740], [390, 844], [740, 360]]) {
    const T = await entrar(`${SEG} 09:00`, { largura, altura }), onde = `12: ${largura}x${altura}`;
    const hoje = await texto(T.p, '#v-hoje');
    ok(/O meu dia/.test(hoje) && hoje.includes('Cliente Fictício ' + P.slice(3, 7)), `${onde}: vê o trabalho dele`, hoje.slice(0, 300));
    ok(!/Para enviar|Enviar hoje|Visitas hoje|Visitas de hoje|Por marcar|Alertas|Atrasado \d|Primeiro contacto/i.test(hoje) && !(await botoes(T.p, '#v-hoje')).some((b) => b.t === 'Enviar') && !(await T.p.isVisible('#hjKpis')), `${onde}: sem envios, alertas, números nem atrasos do escritório`, hoje.slice(0, 700));
    const barra = await T.p.$$eval('.rail > button', (bs) => bs.filter((b) => b.getClientRects().length).map((b) => { const l = b.querySelector('.r-lab'), r = b.getBoundingClientRect(); return [l && l.getClientRects().length ? l.innerText.trim() : '', Math.round(r.width), Math.round(r.height), r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1, !l || l.scrollWidth <= l.clientWidth + 1]; }));
    ok(barra.map((x) => x[0]).join('|') === 'Novo|Hoje|Pedidos|Agenda|Clientes|Sair' && barra.every((x) => x[1] >= 44 && x[2] >= 44 && x[3] && x[4]), `${onde}: a barra diz o nome de cada sítio, inteira e com 44 px`, barra);
    const p1 = await pequenos(T.p, '#v-hoje button, #v-hoje a, #subnav button, .topbar button, .page > .cab button');
    ok(p1.length === 0, `${onde}: no «Hoje», tudo o que se toca tem 44 px`, p1);
    await captura(T.p, `12-hoje-${largura}`);
    await T.p.click(card(M) + ' .td-cli'); await T.p.waitForSelector('#sheetWrap:not([hidden]) .ficha-topo'); await espera(250);
    const p2 = await pequenos(T.p, '#sheet button, #sheet a.btn');
    ok(p2.length === 0, `${onde}: e na ficha também`, p2);
    await captura(T.p, `12-ficha-${largura}`);
    await T.p.click('#btnClose'); await espera(200);
    ok(await T.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${onde}: sem transbordar para o lado`);
    if (largura === 390) {
      // A ação que é só do escritório não lhe diz nada: «Com o escritório».
      ok(/Com o escritório/.test(await texto(T.p, '#v-hoje .td-mais')) && !/Emitir a fatura/.test(await texto(T.p, '#v-hoje')), `${onde}: «Emitir a fatura» lê-se «Com o escritório» no dia`, await texto(T.p, '#v-hoje .td-mais'));
      await T.p.evaluate((h) => { location.hash = h; }, '#p/' + F1); await T.p.waitForSelector('#fichaFalta'); await espera(200);
      ok(/Com o escritório/.test(await texto(T.p, '#fichaFalta .what')) && !/Emitir a fatura/.test(await texto(T.p, '#fichaFalta')), `${onde}: e na ficha`, await texto(T.p, '#fichaFalta'));
      const guardada = await T.p.evaluate(() => Object.keys(localStorage).flatMap((k) => (localStorage.getItem(k).match(/.{60}"?proximaAcao"?:\s*"Emitir a fatura.{20}/g) || [])));
      ok(guardada.length === 0, `${onde}: nem chega ao aparelho`, guardada);
    }
    await T.fecha(onde);
  }
  // O escritório continua a ver tudo, e a ação verdadeira.
  const E = await entrar(`${SEG} 09:00`, { largura: 1366, altura: 800, tatil: false, conta: CONTAS.chefe });
  await E.p.evaluate(() => { location.hash = '#hoje'; }); await E.p.waitForSelector('#hsTr .hj-l, #hsTr .hs-feito'); await espera(300);
  ok(await E.p.isVisible('#hjVis'), '12: o Admin vê as visitas de hoje logo ao abrir');
  await listasDeHoje(E.p); await E.p.waitForSelector('#hjKpis .kpi');
  ok(await E.p.isVisible('#hjEnv') && await E.p.isVisible('#hjVis') && await E.p.isVisible('#hjAl') && await E.p.isVisible('#hjKpis') && !(await E.p.$eval('.rail .r-novo .r-lab', (e) => !!e.getClientRects().length)), '12: o Admin continua com os envios, as visitas, os alertas e os números');
  ok((await ler(F1)).proximaAcao === 'Emitir a fatura e registar o número', '12: e na base está a ação verdadeira');
  await E.fecha('12 (Admin)');
};


try {
  await prepara('registo-visita-semana');
  stub.validade = 3 * 366 * 86400;
  await bd.sql(`insert into public.tecnicos (nome, cor, telefone, email, zonas) select '${AJU}', '#AA5500', '900 000 010', 'ajudante@registo-teste.invalid', '{}' where not exists (select 1 from public.tecnicos where nome = '${AJU}')`);
  const pedidos = process.argv.slice(2);
  for (const k of Object.keys(CASOS)) if (!pedidos.length || pedidos.includes(k)) {
    // Um caso que rebenta conta como falha e não esconde os seguintes.
    const t0 = Date.now();
    try { await CASOS[k](); } catch (e) { ok(false, `${k}: exceção: ${String((e && e.message) || e).slice(0, 400)}`); }
    if (process.env.CASOS_TEMPOS) console.log(`caso ${k}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  await fim();
} catch (e) { await rebentou(e); }
