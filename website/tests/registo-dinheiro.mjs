/* O dinheiro no escritório: o que a página propõe cobrar e o que ela guarda (segunda revisão do escritório, 28/12/2026).
   Só dados inventados.
   A. Ao conferir, a folha compara-se com os relatórios que contam: diz o que falta e o que está a mais, e um botão acerta as
      horas e os materiais sem mexer nos preços nem no que o escritório escreveu à mão. Nada muda sozinho.
   B. Um pedido fechado que reabre começa uma folha nova, só com os relatórios novos. A folha, a fatura, o pagamento e a
      garantia de antes ficam guardados: veem-se na ficha e continuam a contar nos Números, na exportação e na procura.
   O relógio da página está fixo numa quarta-feira às 11:00.
   Uso: node website/tests/registo-dinheiro.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, CONTAS, PED, ok, bd, fim, rebentou, stub } from './registo/comum.mjs';

const DIA = '2028-03-08', ANO = 2028;
const TRAV = /[\u2013\u2014]/;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const js = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const dados = async (id) => (await bd.json(`select dados from pedidos where id = '${id}'`))[0].dados;
const limpo = (t) => String(t == null ? '' : t).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

async function sessao(conta = CONTAS.escritorio, ecra = { largura: 1366, altura: 768 }) {
  const ctx = await aparelho(ecra);
  await ctx.clock.setFixedTime(new Date(DIA + 'T11:00:00Z'));
  const p = await abre(ctx);
  p.setDefaultTimeout(8000);
  p.dialogos = [];
  p.on('dialog', (d) => { p.dialogos.push(d.message()); (p.recusa ? d.dismiss() : d.accept()).catch(() => {}); });
  await entra(p, conta); await esperaPronto(p);
  return p;
}
const fecha = async (p) => { for (const b of ['#folhaFechar', '#riFechar']) if (await p.isVisible(b)) { await p.click(b); await espera(150); } for (let i = 0; i < 4 && await p.isVisible('#sheetWrap'); i++) { await p.click('#btnClose'); await espera(150); } };
const relê = async (p) => { const antes = stub.registo.length; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await ateQue(() => stub.registo.slice(antes).some((r) => r.caminho.startsWith('/rest/v1/clientes'))); await espera(250); };
const vai = async (p, id) => { await fecha(p); await relê(p); await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForFunction((x) => document.getElementById('sheetSub').textContent.includes(x) && !!document.querySelector('#sheetBody .ficha-topo'), id); await espera(250); };
const foto = async (p, n) => { if (process.env.MDM_CAPTURAS) await p.screenshot({ path: `${process.env.MDM_CAPTURAS}/${n}.png` }); };

// Um relatório assinado, como o técnico o entrega. horas: [[técnico, início, fim]]; mats: [[nome, quantidade]].
const relatorio = (id, horas, mats = [], extra = {}) => ({ id, grupo: id, num: '', pag: '1', de: '1', dataInicio: DIA, tecResp: horas[0] ? horas[0][0] : 'Técnico Teste', outrosTec: '', outrosTec2: '',
  cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', contacto: '900 000 009', tipo: {}, tipoOutro: '', linhas: horas.map(([tec, ini, f]) => ({ desc: 'Trabalho de teste', tec, data: DIA, ini, fim: f })), horasNormais: '', horasExtras: '',
  materiais: mats.map(([desc, qtd]) => ({ desc, adq: false, stk: true, cli: false, qtd, vun: '', vtot: '' })), obs: ['Trabalho de teste feito'], taxaSim: true, taxaNao: false, concluidaSim: true, concluidaNao: false,
  assTec: PNG, assCli: PNG, cliNome: 'Contacto', cliObs: [''], descricao: '', equip: [], guardadoEm: DIA + 'T10:00:00.000Z', ...extra });
const T = 'Técnico Teste';
const L = (g, desc, qtd, custo, venda = null, extra = {}) => ({ g, ref: g === 'mo' ? (/ajudante/.test(desc) ? 'Hora_Ajudante' : 'Hora_Técnico') : g === 'desl' ? 'Deslocação_Lisboa' : '', desc, qtd, custo, venda, ...extra });
const folhaFeita = (num, linhas, extra = {}) => ({ num, estado: 'aberta', fatura: '', emissao: DIA, cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', trabalhos: 'Trabalho combinado', observacoes: '', executante: T, tipo: '',
  taxaDeslocacao: true, orcamento: '', pat: '', refInterna: '', pedidoPor: '', local: 'Lisboa', instalacao: '', dataExecucao: DIA, guardadaEm: DIA + 'T08:00:00.000Z', linhas, ...extra });
let n = 500; // a descer: os que a página cria continuam a partir do maior
async function poe(nome, extra) {
  const id = `PED0${n--}_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${js({ cliente: nome, contacto: '900 000 009', esperaDe: null, esperaMotivo: null, ...extra })}, 1, now(), atualizado_por from public.pedidos where id = '${PED(2)}'`);
  return id;
}
const entregue = (nome, ris, extra = {}) => poe(nome, { estado: 'por_faturar', ris, entregaTecnica: { ri: ris[ris.length - 1].id, em: DIA + 'T10:30:00.000Z' }, ...extra });
const CONF = (ri) => ({ ri, em: DIA + 'T10:30:00.000Z', conferidaEm: DIA + 'T10:40:00.000Z', por: 'Escritório Teste' });
// Uma mudança feita noutro aparelho (o técnico que corrige e entrega outra vez).
const muda = (id, o) => bd.sql(`update public.pedidos set dados = dados || ${js(o)}, versao = versao + 1, atualizado = now() where id = '${id}'`);

async function confere(p, id) {
  await vai(p, id);
  await p.click('#btnPrincipal'); await p.waitForSelector('#riPrepararFolha:visible');
  await p.click('#riPrepararFolha'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input'); await espera(150);
}
const aviso = (p) => p.evaluate(() => { const e = document.getElementById('folhaFalta'); return e && !e.hidden ? e.querySelector('b').textContent.trim() : ''; });
const botaoFalta = (p) => p.evaluate(() => { const b = document.getElementById('folhaTraz'); return b && b.offsetParent ? b.textContent : ''; });
const linhas = (p) => p.evaluate(() => [...document.querySelectorAll('#folha tr[data-g]')].map((tr) => [tr.dataset.g, tr.querySelector('[aria-label="Designação"]').value, tr.querySelector('[aria-label="Quantidade"]').value, tr.querySelector('[aria-label="Preço unitário"]').value].join('|')));
const preco = (p, g, k, v) => p.locator(`#folha tr[data-g="${g}"] input[aria-label="Preço unitário"]`).nth(k).fill(v);
const faturaForm = async (p) => { await p.waitForSelector('#t-fat-v'); await espera(200); };
// Da folha aberta à fatura registada.
async function registaFatura(p, id, num, valor) {
  await p.click('#mdFatura'); await faturaForm(p);
  await p.fill('#t-fat-n', num); if (valor != null) await p.fill('#t-fat-v', valor);
  await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'faturado', 5000); await espera(300);
}
async function pagamento(p, id) {
  await p.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto'); await espera(200);
  await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'resolvido', 5000); await espera(300);
}
async function reabre(p, id) { await maisDaFicha(p, 'Reabrir: marcar visita'); await p.waitForSelector('#t-acao'); await espera(200); await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'visita_por_marcar', 5000); await espera(300); }
// Os Números: o que a página diz que se faturou este mês.
async function faturadoDoMes(p) {
  await fecha(p); await p.evaluate(() => { location.hash = '#painel'; }); await p.waitForSelector('#v-painel .dw'); await espera(200);
  return limpo(await p.evaluate(() => [...document.querySelectorAll('#v-painel .dw')].filter((x) => /Este mês|mês/i.test(x.querySelector('h3').textContent)).map((x) => x.innerText).join(' | ')));
}
// A exportação, como lista de linhas com o nome da coluna.
async function exporta(p) {
  await fecha(p); await p.evaluate(() => { location.hash = '#prazos'; }); await p.waitForSelector('#export button');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#export button', { hasText: 'Exportar CSV' }).click()]);
  const t = fs.readFileSync(await dl.path(), 'utf8').replace(/^\ufeff/, '');
  const le = (l) => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] != null ? m[1].replace(/""/g, '"') : m[2]));
  const ls = t.trim().split('\n'), cab = le(ls[0]);
  return ls.slice(1).map((l) => Object.fromEntries(le(l).map((v, i) => [cab[i], v])));
}

try {
  await prepara('registo-dinheiro');
  stub.validade = 4 * 366 * 86400;
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":200,"ultimaFolhaAno":${ANO}}')`);
  const p = await sessao();
  // Cada parte vale por si: uma que rebente conta como falha e as outras correm na mesma, com a página limpa.
  const parte = async (nome, fn) => {
    if (process.env.MDM_PARTES && !process.env.MDM_PARTES.split(',').some((x) => nome.startsWith(x))) return;
    try { await fn(); } catch (e) {
      ok(false, `${nome}: parou a meio`, String(e.message).split('\n')[0]);
      await p.evaluate(() => { location.hash = '#agenda'; }).catch(() => {}); await p.reload(); await esperaPronto(p); await espera(300);
    }
  };

  // ---------- A. A folha e os relatórios ----------
  // O caso da revisão: 8 h e 2 filtros conferidos, relatório devolvido, corrigido para 3 h e 1 filtro.
  await parte('A1', async () => {
    const id = await entregue('Cliente Fictício Horas', [relatorio('riA', [[T, '09:00', '13:00'], [T, '14:00', '18:00']], [['Filtro fictício', '2']])]);
    await confere(p, id);
    await preco(p, 'mat', 0, '12,50'); await p.click('#folhaGuardar');
    await ateQue(async () => (await dados(id)).entregaTecnica.conferidaEm, 5000);
    ok((await dados(id)).folha.totalDebito === 250, 'A1: a primeira folha dá 250 €', (await dados(id)).folha.totalDebito);
    await vai(p, id); await maisDaFicha(p, 'Devolver ao técnico'); await p.fill('#t-dev', 'A hora de fim está errada'); await p.click('#t-ok');
    await ateQue(async () => (await dados(id)).estado === 'em_execucao', 5000);
    await muda(id, { estado: 'por_faturar', ris: [relatorio('riA', [[T, '09:00', '12:00']], [['Filtro fictício', '1']])], entregaTecnica: { ri: 'riA', em: DIA + 'T10:50:00.000Z' } });
    await confere(p, id);
    const a = await aviso(p); await foto(p, 'A1-a-mais');
    ok(a === 'Esta folha tem a mais do que o relatório: 5:00 de trabalho e 1 Filtro fictício.' && await botaoFalta(p) === 'Acertar pelo relatório', 'A1: a folha diz o que tem a mais, com o botão para acertar', [a, await botaoFalta(p)]);
    const l0 = await linhas(p);
    ok(l0[0].endsWith('|8|') && l0.some((x) => x === 'mat|Filtro fictício|2|12,50'), 'A1: nada muda sozinho', l0);
    await p.click('#folhaTraz');
    const l1 = await linhas(p);
    ok(l1[0].endsWith('|3|') && l1.some((x) => x === 'mat|Filtro fictício|1|12,50') && l1.length === l0.length && !await aviso(p), 'A1: o botão acerta as horas e a quantidade, com o mesmo preço', l1);
    ok(/preços/.test(await p.innerText('#toast')), 'A1: e diz que os preços não mudaram', await p.innerText('#toast'));
    await p.click('#mdFatura'); await faturaForm(p);
    ok(await p.inputValue('#t-fat-v') === '112,50', 'A1: a fatura propõe 112,50 €, e não 250 €', await p.inputValue('#t-fat-v'));
  });
  // O que o escritório escreveu à mão fica: a deslocação, o equipamento e os preços.
  await parte('A2', async () => {
    const mao = [L('mo', 'Mão de obra: técnico', 8, 25, '40'), L('mo', 'Mão de obra: ajudante', 4, 20), L('desl', 'Deslocação (Lisboa)', 2, 25), L('mat', 'Aparelho escrito à mão', 1, 250, '300'), L('mat', 'Cabo fictício', 6, 1, '2'),
      L('mat', 'Filtro com outro nome', 2, 5, '9', { deRI: 'Filtro fictício' }), L('mat', 'Gás fictício', 1, 5, '60', { deRI: 'Gás fictício' })];
    const id = await entregue('Cliente Fictício Mão', [relatorio('riB', [[T, '09:00', '12:00']], [['Filtro fictício', '1'], ['Cabo fictício', '5'], ['Suporte fictício', '2']])], { folha: folhaFeita(`90/${ANO}`, mao) });
    await confere(p, id);
    const a = await aviso(p);
    ok(a === 'O relatório tem 1 material (Suporte fictício) que não está nesta folha. Esta folha tem a mais do que o relatório: 5:00 de trabalho e 1 Filtro com outro nome, 1 Gás fictício. Escreveste à mão mais do que o relatório diz (1 Cabo fictício): confere essa linha.' && !TRAV.test(a), 'A2: diz o que falta, o que está a mais e o que foi escrito à mão a mais', a);
    await p.click('#folhaTraz');
    const l = await linhas(p);
    ok(JSON.stringify(l) === JSON.stringify(['mo|Mão de obra: técnico|3|40', 'mo|Mão de obra: ajudante|4|', 'desl|Deslocação (Lisboa)|2|', 'mat|Aparelho escrito à mão|1|300', 'mat|Cabo fictício|6|2', 'mat|Filtro com outro nome|1|9', 'mat|Suporte fictício|2|']), 'A2: acerta só o que veio do relatório; os preços, a deslocação e as linhas à mão ficam', l);
    ok(/^Escreveste à mão mais/.test(await aviso(p)) && !await botaoFalta(p), 'A2: o que foi escrito à mão continua assinalado, sem botão que lhe mexa', [await aviso(p), await botaoFalta(p)]);
    await p.locator('#folha tr[data-g="mat"] input[aria-label="Quantidade"]').nth(1).fill('5');
    ok(!await aviso(p), 'A2: corrigido à mão, o aviso sai', await aviso(p));
  });
  // Dois técnicos e vários relatórios: um a mais e o outro a menos; contam todos os relatórios do trabalho.
  await parte('A3', async () => {
    const id = await entregue('Cliente Fictício Dois', [relatorio('riC1', [['Ana', '09:00', '11:00']], [], { dataInicio: '2028-03-07' }), relatorio('riC2', [['Ana', '09:00', '10:00'], ['Rui', '09:00', '13:00']])],
      { folha: folhaFeita(`91/${ANO}`, [L('mo', 'Mão de obra: técnico (Ana)', 5, 25, '30'), L('mo', 'Mão de obra: técnico (Rui)', 1, 25, '30')]) });
    await confere(p, id);
    ok(await aviso(p) === 'Os relatórios deste pedido têm 3:00 de trabalho que não estão nesta folha. Esta folha tem a mais do que os relatórios: 2:00 de trabalho.', 'A3: compara com a soma dos relatórios, técnico a técnico', await aviso(p));
    await p.click('#folhaTraz');
    ok((await linhas(p)).join() === 'mo|Mão de obra: técnico (Ana)|3|30,mo|Mão de obra: técnico (Rui)|4|30', 'A3: cada linha fica com as horas do seu técnico', await linhas(p));
    await fecha(p);
    // «Está bem assim» também vale para o que está a mais: quem decide guarda.
    const id2 = await entregue('Cliente Fictício Decide', [relatorio('riD', [[T, '09:00', '10:00']])], { folha: folhaFeita(`92/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)]) });
    await confere(p, id2);
    ok(/1:00 de trabalho/.test(await aviso(p)), 'A3: uma hora a mais também se diz', await aviso(p));
    await p.click('#folhaFaltaOk'); await p.click('#folhaGuardar');
    await ateQue(async () => (await dados(id2)).entregaTecnica.conferidaEm, 5000);
    ok((await dados(id2)).folha.totalDebito === 50, 'A3: «Está bem assim» confere com o que lá está', (await dados(id2)).folha.totalDebito);
    // Um material sem quantidade no relatório: a que o escritório escreveu não é «a mais».
    const id3 = await entregue('Cliente Fictício Sem Quantidade', [relatorio('riE', [[T, '09:00', '10:00']], [['Fita fictícia', '']])], { folha: folhaFeita(`93/${ANO}`, [L('mo', 'Mão de obra: técnico', 1, 25), L('mat', 'Fita fictícia', 3, 1, null, { deRI: 'Fita fictícia' })]) });
    await confere(p, id3);
    ok(!await aviso(p), 'A3: um material sem quantidade no relatório não dá aviso', await aviso(p));
    await fecha(p);
  });

  // ---------- B. Reabrir um pedido fechado ----------
  let idB;
  await parte('B1', async () => {
    const id = idB = await entregue('Cliente Fictício Voltou', [relatorio('riF1', [[T, '09:00', '11:00']])]);
    await confere(p, id); await registaFatura(p, id, 'FT TESTE/700'); await pagamento(p, id);
    let d = await dados(id); const num1 = d.folha.num;
    ok(d.valorFatura === 75 && d.dataPagamento === DIA, 'B1: o primeiro trabalho fica pago, com 75 €', [d.valorFatura, d.dataPagamento]);
    ok(/75 €/.test(await faturadoDoMes(p)), 'B1: e conta nos Números', await faturadoDoMes(p));
    await vai(p, id); await reabre(p, id);
    d = await dados(id); const f = (d.fechosAnteriores || [])[0] || {};
    ok(!d.folha && !d.fatura && !d.dataPagamento && d.valorFatura == null && d.dataFatura == null, 'B1: reaberto, o pedido começa sem folha, fatura nem pagamento', [d.folha, d.fatura, d.dataPagamento]);
    ok(f.fatura === 'FT TESTE/700' && f.valorFatura === 75 && f.dataPagamento === DIA && f.folha.num === num1 && f.folha.totalDebito === 75 && f.ris.join() === 'riF1', 'B1: e o que já estava fechado fica guardado inteiro', f);
    const ficha = limpo(await p.innerText('#sheetBody')); await foto(p, 'B1-reaberto');
    ok(ficha.includes('Fatura FT TESTE/700, paga · 75,00 € sem IVA · Folha ' + num1), 'B1: vê-se na ficha', ficha.slice(0, 600));
    ok(/75 €/.test(await faturadoDoMes(p)), 'B1: e continua a contar nos Números', await faturadoDoMes(p));
    // O trabalho novo: uma hora.
    await muda(id, { estado: 'por_faturar', ris: d.ris.concat([relatorio('riF2', [[T, '14:00', '15:00']])]), entregaTecnica: { ri: 'riF2', em: DIA + 'T10:55:00.000Z' } });
    await confere(p, id);
    const l = await linhas(p);
    ok(l.filter((x) => x.startsWith('mo|')).join() === 'mo|Mão de obra: técnico|1|' && !await aviso(p), 'B1: a folha nova só tem o relatório novo, sem avisos do antigo', [l, await aviso(p)]);
    await p.click('#mdFatura'); await faturaForm(p);
    ok(await p.inputValue('#t-fat-v') === '50' && await p.inputValue('#t-fat-n') === '', 'B1: a fatura propõe só o trabalho novo (50 €)', [await p.inputValue('#t-fat-v'), await p.inputValue('#t-fat-n')]);
    await p.fill('#t-fat-n', 'FT TESTE/701'); await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'faturado', 5000); await espera(300);
    d = await dados(id);
    ok(d.folha.num === `${Number(num1.split('/')[0]) + 1}/${ANO}`, 'B1: a folha nova segue a série', [num1, d.folha.num]);
    ok(d.fatura === 'FT TESTE/701' && !d.dataPagamento && d.fechosAnteriores[0].fatura === 'FT TESTE/700' && d.fechosAnteriores[0].dataPagamento === DIA, 'B1: a fatura nova não apaga a primeira nem o pagamento dela', [d.fatura, d.fechosAnteriores]);
    await vai(p, id); await pagamento(p, id);
    ok(/125 €/.test(await faturadoDoMes(p)), 'B1: os Números somam as duas', await faturadoDoMes(p));
    const x = (await exporta(p)).find((r) => r.Pedido === id);
    ok(x && x.Fatura === 'FT TESTE/701' && x['Valor da fatura s/IVA'] === '50,00' && x['Data do pagamento'] === DIA && /FT TESTE\/700/.test(x['Faturas anteriores']) && x['Valor das faturas anteriores s/IVA'] === '75,00', 'B1: a exportação leva as duas', x && [x.Fatura, x['Valor da fatura s/IVA'], x['Faturas anteriores'], x['Valor das faturas anteriores s/IVA']]);
    await p.evaluate(() => { location.hash = '#gerir'; }); await p.selectOption('#fVista', 'todos').catch(() => {});
    await p.fill('#q', 'TESTE/700'); await espera(500);
    ok(await p.evaluate((i) => !!document.querySelector(`#v-gerir [data-id="${i}"]`), id), 'B1: e a procura pela fatura antiga encontra o pedido');
    await p.fill('#q', ''); await espera(300);
    // Na base: as contas da fatura ao pagamento também têm as duas.
    const v = await bd.json(`select fatura_num, fatura_valor, dias from public.v_dias_pagamento where pedido_id = '${id}' order by fatura_num`);
    ok(v.length === 2 && v[0].fatura_num === 'FT TESTE/700' && Number(v[0].fatura_valor) === 75 && v[0].dias === 0, 'B1: as contas da base de dados têm as duas faturas', v);
  });
  await parte('B2', async () => {
    // Uma garantia reaberta: o que era grátis não volta à folha.
    const id = await poe('Cliente Fictício Grátis', { estado: 'resolvido', motivo: 'Garantia sem cobrança', dataFecho: DIA, garantiaSemCobranca: true, ris: [relatorio('riG1', [[T, '09:00', '14:00']], [['Placa fictícia', '1']])], entregaTecnica: CONF('riG1'),
      folha: folhaFeita(`94/${ANO}`, [L('mo', 'Mão de obra: técnico', 5, 25), L('mat', 'Placa fictícia', 1, 90.35)], { garantiaSemCobranca: true, estado: 'concluida', totalDebito: 0, totalCustos: 215.35 }) });
    await vai(p, id); await reabre(p, id);
    let d = await dados(id);
    ok(!d.folha && !d.garantiaSemCobranca && d.fechosAnteriores[0].garantiaSemCobranca === true && d.fechosAnteriores[0].folha.totalDebito === 0, 'B2: a garantia e a folha dela ficam como estavam, à parte', d.fechosAnteriores);
    ok(/Garantia sem cobrança · Folha 94\/2028/.test(limpo(await p.innerText('#fichaFechos'))) && !/a debitar/.test(await p.innerText('#sheetBody')), 'B2: a ficha mostra-a, e nada aparece a debitar', limpo(await p.innerText('#sheetBody')).slice(0, 500));
    // «Desfazer» devolve o pedido como estava.
    await maisDaFicha(p, 'Desfazer: voltar a'); await ateQue(async () => (await dados(id)).estado === 'resolvido', 5000);
    d = await dados(id);
    ok(d.garantiaSemCobranca === true && d.folha.num === `94/${ANO}` && !(d.fechosAnteriores || []).length, 'B2: «Desfazer» repõe tudo', [d.garantiaSemCobranca, d.fechosAnteriores]);
    await espera(300);
    // Um número de folha de um trabalho já fechado continua ocupado.
    await vai(p, id); await reabre(p, id); d = await dados(id);
    await muda(id, { estado: 'por_faturar', ris: d.ris.concat([relatorio('riG2', [[T, '09:00', '10:00']])]), entregaTecnica: { ri: 'riG2', em: DIA + 'T10:55:00.000Z' } });
    await confere(p, id);
    await p.fill('#folha input[aria-label="Número da folha"]', `94/${ANO}`); await p.click('#folhaGuardar'); await espera(500);
    ok(/94\/2028 já está/.test(await p.innerText('#toast')) && !(await dados(id)).folha, 'B2: o número da folha antiga não se repete', await p.innerText('#toast'));
    await fecha(p);
  });
  await parte('B3', async () => {
    // Um pedido perdido sem nada faturado retoma o que tinha: a folha e o relatório continuam a contar.
    const id = await poe('Cliente Fictício Perdido', { estado: 'perdido', motivo: 'Preço', dataFecho: DIA, ris: [relatorio('riH1', [[T, '09:00', '11:00']])], folha: folhaFeita(`95/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)], { totalDebito: 50, totalCustos: 50 }) });
    await vai(p, id); await reabre(p, id);
    const d = await dados(id);
    ok(d.folha && d.folha.num === `95/${ANO}` && !d.fechosAnteriores, 'B3: um pedido perdido sem fatura reabre com a folha que tinha', [d.folha && d.folha.num, d.fechosAnteriores]);
    // Reaberto numa versão antiga: a fatura paga ainda está no pedido. A nova não a apaga.
    const id2 = await entregue('Cliente Fictício Antigo', [relatorio('riI1', [[T, '09:00', '11:00']])], { fatura: 'FT TESTE/710', dataFatura: '2028-03-02', valorFatura: 60, dataPagamento: '2028-03-03', reaberturas: 1, entregaTecnica: CONF('riI1'), folha: folhaFeita(`96/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)], { totalDebito: 50, totalCustos: 50 }) });
    await vai(p, id2); await p.locator('#sheetBody .passo-bar button', { hasText: 'Fatura emitida' }).first().click(); await faturaForm(p);
    ok(/FT TESTE\/710/.test(await p.innerText('.tform')) && /já está paga/.test(await p.innerText('.tform')), 'B3: diz que já há uma fatura paga antes desta', limpo(await p.innerText('.tform')));
    await p.fill('#t-fat-n', 'FT TESTE/711'); await p.click('#t-ok'); await ateQue(async () => (await dados(id2)).estado === 'faturado', 5000);
    const d2 = await dados(id2);
    ok(d2.fatura === 'FT TESTE/711' && !d2.dataPagamento && d2.fechosAnteriores?.[0].fatura === 'FT TESTE/710' && d2.fechosAnteriores[0].valorFatura === 60 && d2.fechosAnteriores[0].dataPagamento === '2028-03-03', 'B3: a fatura antiga já paga fica guardada', [d2.fatura, d2.fechosAnteriores]);
  });
  await parte('B4', async () => {
    // O técnico: não recebe nada disto, trabalha no pedido reaberto e nada se perde quando ele grava.
    const id = await poe('Cliente Fictício Terreno', { estado: 'em_execucao', ris: [relatorio('riJ1', [[T, '09:00', '11:00']])], fechosAnteriores: [{ fatura: 'FT TESTE/720', valorFatura: 77.77, dataFatura: '2028-02-01', dataPagamento: '2028-02-02', ris: ['riJ1'], folha: folhaFeita(`97/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 38.88)], { totalDebito: 77.77 }) }] });
    const como = (q) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: CONTAS.tecnico.email })}'; ${q}; commit;`);
    const visto = (await como(`select dados from public.v_pedidos where id = '${id}'`)).trim();
    ok(visto.includes('Terreno') && !/fechosAnteriores|TESTE\/720|77[.,]77/.test(visto), 'B4: o técnico não recebe os trabalhos já fechados', visto.slice(0, 200));
    const d = JSON.parse(visto);
    await como(`select public.guardar_pedido('${id}', ${js({ ...d, estado: 'por_faturar', ris: d.ris.concat([relatorio('riJ2', [[T, '12:00', '13:00']])]), entregaTecnica: { ri: 'riJ2', em: DIA + 'T13:00:00.000Z' }, fechosAnteriores: [] })}, 1, null)`);
    const g = await dados(id);
    ok(g.estado === 'por_faturar' && g.ris.length === 2 && g.fechosAnteriores?.length === 1 && g.fechosAnteriores[0].valorFatura === 77.77, 'B4: a entrega dele entra e o que ele não vê fica como estava', [g.estado, g.fechosAnteriores]);
    const t = await sessao(CONTAS.tecnico, { largura: 390, altura: 844, tatil: true });
    await t.evaluate((x) => { location.hash = '#p/' + x; }, id); await t.waitForSelector('#sheetBody .ficha-topo'); await espera(300);
    ok(!/TESTE\/720|Já fechado antes|77,77/.test(await t.innerText('#sheet')), 'B4: nem na ficha dele');
    ok(t.context().erros.length === 0, 'B4: sem erros no telemóvel', t.context().erros);
    await t.context().close();
  });

  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
  await fim();
} catch (e) { await rebentou(e); }
