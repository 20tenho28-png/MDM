/* O dinheiro no escritório: o que a página propõe cobrar e o que ela guarda (segunda revisão do escritório, 28/12/2026).
   Só dados inventados.
   A. Ao conferir, a folha compara-se com os relatórios que contam: diz o que falta e o que está a mais, e um botão acerta as
      horas e os materiais sem mexer nos preços nem no que o escritório escreveu à mão. Nada muda sozinho.
   B. Um pedido fechado que reabre começa uma folha nova, só com os relatórios novos. A folha, a fatura, o pagamento e a
      garantia de antes ficam guardados: veem-se na ficha e continuam a contar nos Números, na exportação e na procura.
   C. Com orçamento aceite, a fatura propõe o valor aceite. Se a folha der outro, mostram-se os dois com a diferença e
      escolhe-se com um toque. O que já se faturou desse orçamento desconta-se; um adiantamento de que não se sabe o valor diz-se.
   D. O valor da fatura escreve-se sem IVA e vê-se ao lado o total com IVA, à taxa do orçamento ou a 23 %. A mensagem de
      cobrança leva esse total; uma fatura antiga sem taxa não leva valor nenhum. Uma fatura sem valor pergunta.
   E. Duas pessoas no mesmo pedido: o valor, a taxa e o total de uma fatura andam juntos, e reabrir junta-se com o que o
      colega escreveu sem perder a fatura antiga.
   O relógio da página está fixo numa quarta-feira às 11:00.
   Uso: node website/tests/registo-dinheiro.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, CONTAS, PED, REGISTO, ok, bd, fim, rebentou, stub, listasDeHoje } from './registo/comum.mjs';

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
  const le = (l) => [...l.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)].map((m) => (m[1] != null ? m[1].replace(/""/g, '"') : m[2]));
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
    ok(x && x.Fatura === 'FT TESTE/701' && x['Valor da fatura s/IVA'] === '50,00' && x['Data do pagamento'] === DIA.split('-').reverse().join('/') && /FT TESTE\/700/.test(x['Faturas anteriores']) && x['Valor das faturas anteriores s/IVA'] === '75,00', 'B1: a exportação leva as duas', x && [x.Fatura, x['Valor da fatura s/IVA'], x['Faturas anteriores'], x['Valor das faturas anteriores s/IVA']]);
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

  // ---------- C. O orçamento aceite ----------
  const valorF = (q) => q.inputValue('#t-fat-v'), totalF = async (q) => limpo(await q.innerText('#t-fat-total'));
  const chips = (q) => q.evaluate(() => [...document.querySelectorAll('#t-fat-escolha .chip')].map((b) => b.textContent.replace(/[\u00a0\u202f]/g, ' ') + (b.getAttribute('aria-pressed') === 'true' ? ' *' : '')));
  const abreFatura = async (q, id) => { await vai(q, id); await q.locator('#sheetBody .passo-bar button', { hasText: 'Fatura emitida' }).first().click(); await faturaForm(q); };
  const ACEITE = (num, valor, extra = {}) => ({ num, seq: 55, ano: ANO, valor, dataEnvio: '2028-02-20', dataAceite: '2028-02-25', ...extra });
  const conferido = (nome, k, num, linhasF, extra = {}) => entregue(nome, [relatorio(k, [[T, '09:00', '11:00']])], { entregaTecnica: CONF(k), folha: folhaFeita(num, linhasF, { totalDebito: linhasF.reduce((t, l) => t + l.qtd * (l.venda ?? l.custo), 0), totalCustos: 100 }), ...extra });
  await parte('C1', async () => {
    const id = await entregue('Cliente Fictício Orçado', [relatorio('riK', [[T, '09:00', '13:00'], [T, '14:00', '17:00']], [['Aparelho fictício', '2']])], ACEITE(`ORC0055_${ANO}`, 1200));
    await confere(p, id);
    ok(/Orçamento aceite 1 200,00 €/.test(limpo(await p.innerText('#mdSaida'))), 'C1: a conferência mostra o orçamento aceite', limpo(await p.innerText('#mdSaida')));
    await preco(p, 'mat', 0, '300'); await p.click('#mdFatura'); await faturaForm(p); await foto(p, 'C1-escolha');
    const t = limpo(await p.innerText('#t-fat-escolha'));
    ok(await valorF(p) === '1200' && /a folha dá menos 400,00 €/.test(t), 'C1: propõe o valor aceite e diz a diferença para a folha', [await valorF(p), t]);
    const num = (await dados(id)).folha.num;
    ok((await chips(p)).join() === `Orçamento aceite · 1 200,00 € *,Folha ${num} · 800,00 €`, 'C1: mostra os dois valores', await chips(p));
    await p.locator('#t-fat-escolha .chip').nth(1).click(); await espera(60);
    ok(await valorF(p) === '800' && await totalF(p) === '984,00 €' && /800,00 € \*$/.test((await chips(p))[1]), 'C1: um toque escolhe a folha, com o total ao lado', [await valorF(p), await totalF(p), await chips(p)]);
    await p.locator('#t-fat-escolha .chip').first().click(); await espera(60);
    await p.fill('#t-fat-n', 'FT TESTE/800'); await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'faturado', 5000);
    const d = await dados(id);
    ok(d.valorFatura === 1200 && d.faturaIva === 23 && d.faturaTotal === 1476 && d.folha.totalDebito === 800, 'C1: fica o que se escolheu, e a folha não muda', [d.valorFatura, d.faturaIva, d.faturaTotal]);
  });
  await parte('C2', async () => {
    const igual = await conferido('Cliente Fictício Igual', 'riL', `101/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25), L('mat', 'Aparelho fictício', 1, 350)], ACEITE(`ORC0056_${ANO}`, 400));
    await abreFatura(p, igual);
    ok(await valorF(p) === '400' && !await p.isVisible('#t-fat-escolha') && /Do orçamento aceite ORC0056/.test(await p.innerText('.tform')), 'C2: com os dois iguais não há nada para escolher', await valorF(p));
    const semAceite = await conferido('Cliente Fictício Sem Aceite', 'riM', `102/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)], ACEITE(`ORC0057_${ANO}`, 900, { dataAceite: null }));
    await abreFatura(p, semAceite);
    ok(await valorF(p) === '50' && !await p.isVisible('#t-fat-escolha'), 'C2: um orçamento por aceitar não se propõe: vale a folha', await valorF(p));
    // Em Hoje lê-se o mesmo que a fatura vai propor.
    const dif = await conferido('Cliente Fictício Diferente', 'riN', `103/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)], ACEITE(`ORC0058_${ANO}`, 40));
    await fecha(p); await relê(p); await p.evaluate(() => { location.hash = '#hoje'; }); await espera(400); await listasDeHoje(p);
    const hoje = limpo(await p.evaluate(() => document.getElementById('hsFat').innerText));
    await abreFatura(p, dif);
    ok(await valorF(p) === '40' && /a folha dá mais 10,00 €/.test(limpo(await p.innerText('#t-fat-escolha'))), 'C2: também quando a folha dá mais', limpo(await p.innerText('#t-fat-escolha')));
    ok(/Orçamento aceite: 40,00 € · Folha 103\/2028: 50,00 €|Ver todos/.test(hoje), 'C2: «Hoje» diz os dois', hoje.slice(0, 700));
  });
  await parte('C3', async () => {
    // Um adiantamento: sabe-se que houve, mas não de quanto.
    const id = await conferido('Cliente Fictício Sinal', 'riO', `104/${ANO}`, [L('mat', 'Aparelho fictício', 1, 1000)], ACEITE(`ORC0059_${ANO}`, 1000, { adiantamento: true }));
    await abreFatura(p, id);
    ok(await valorF(p) === '1000' && /não sabe de quanto foi/.test(await p.innerText('#t-fat-adiant')), 'C3: com um adiantamento de valor desconhecido, diz que é preciso descontá-lo', await valorF(p));
    await p.uncheck('#t-fat-a'); ok(!await p.isVisible('#t-fat-adiant'), 'C3: sem adiantamento, o aviso sai');
    // Com a fatura do adiantamento nos ficheiros SAF-T, desconta-se.
    const doc = (n, liq, orc) => ({ n, tipo: 'FT', estado: 'N', data: '2028-02-26', cliente: 'Cliente Fictício Sinal', liquido: liq, iva: num(liq * 0.23), bruto: num(liq * 1.23), desc: 'Adiantamento', ivaBase: { 23: liq }, refs: [], orc, por: 'teste' }), num = (x) => Math.round(x * 100) / 100;
    const mes = { mes: '2028-02', periodo: { de: '2028-02-01', ate: '2028-02-29' }, ficheiro: 'teste.xml', docs: [doc('FT TESTE/901', 400, `ORC0059_${ANO}`), doc('FT TESTE/902', 40, `ORC0058_${ANO}`)], recibos: [] };
    await bd.sql(`insert into public.faturacao (mes, dados) values ('2028-02', ${js(mes)})`);
    await p.reload(); await esperaPronto(p); await abreFatura(p, id); await foto(p, 'C3-adiantamento');
    ok(await valorF(p) === '600' && /Já se faturaram 400,00 € deste orçamento \(FT TESTE\/901\): faltam 600,00 € dos 1 000,00 € aceites/.test(limpo(await p.innerText('#t-fat-ja'))) && !await p.isVisible('#t-fat-adiant') && !await p.isVisible('#t-fat-escolha'), 'C3: o que já se faturou do orçamento desconta-se', [await valorF(p), await p.isVisible('#t-fat-ja') && limpo(await p.innerText('#t-fat-ja'))]);
    await bd.sql(`update public.pedidos set dados = jsonb_set(dados, '{folha,totalDebito}', '900'), versao = versao + 1 where id = '${id}'`); await abreFatura(p, id);
    ok((await chips(p)).join() === `Resto do orçamento aceite · 600,00 € *,Folha 104/${ANO}, menos o já faturado · 500,00 €` && /menos 100,00 €/.test(limpo(await p.innerText('#t-fat-escolha'))), 'C3: e também à folha, quando ela dá outro valor', await chips(p));
    await bd.sql(`delete from public.faturacao where mes = '2028-02'`); await p.reload(); await esperaPronto(p);
  });
  await parte('C4', async () => {
    // Reaberto depois de cobrado: o orçamento gasto não se cobra outra vez; um aceite novo, sim.
    const id = await poe('Cliente Fictício Outra Vez', { estado: 'resolvido', motivo: 'Pago', dataFecho: DIA, ...ACEITE(`ORC0060_${ANO}`, 700), fatura: 'FT TESTE/810', dataFatura: DIA, valorFatura: 700, dataPagamento: DIA, ris: [relatorio('riP1', [[T, '09:00', '10:00']])], entregaTecnica: CONF('riP1'), folha: folhaFeita(`105/${ANO}`, [L('mo', 'Mão de obra: técnico', 1, 25)], { totalDebito: 25 }) });
    await vai(p, id); await reabre(p, id);
    const d = await dados(id), novo = { estado: 'por_faturar', ris: d.ris.concat([relatorio('riP2', [[T, '09:00', '11:00']])]), entregaTecnica: CONF('riP2'), folha: folhaFeita(`106/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)], { totalDebito: 50 }) };
    await muda(id, novo); await abreFatura(p, id);
    ok(await valorF(p) === '50' && !await p.isVisible('#t-fat-escolha'), 'C4: o orçamento que já se cobrou não volta a propor-se', await valorF(p));
    await muda(id, { valor: 900, dataAceite: DIA }); await abreFatura(p, id);
    ok(await valorF(p) === '900', 'C4: um orçamento aceite depois de reabrir propõe-se', await valorF(p));
    // Reaberto numa versão antiga, com a fatura desse orçamento já paga e ainda no pedido: também não se cobra outra vez.
    const velho = await conferido('Cliente Fictício Reaberto Antigo', 'riP3', `112/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)], ACEITE(`ORC0063_${ANO}`, 700, { fatura: 'FT TESTE/811', dataFatura: '2028-02-28', valorFatura: 700, dataPagamento: '2028-03-01', reaberturas: 1 }));
    await abreFatura(p, velho);
    ok(await valorF(p) === '50' && !await p.isVisible('#t-fat-escolha'), 'C4: nem num pedido reaberto numa versão antiga', await valorF(p));
  });

  // ---------- D. Com e sem IVA ----------
  const orcReg = (num, linhasO, extra = {}) => { const c = { recomendada: 'A', opcoes: [{ k: 'A', titulo: 'Única', marca: '', linhas: linhasO }], comuns: [], cliente: { nome: 'x', tipo: extra.autoliquidacao ? 'empresa' : 'particular' }, ...extra }, base = linhasO.reduce((t, l) => t + l.qtd * l.preco, 0);
    return { v: 1, num, rev: 1, emitidoEm: DIA + 'T08:00:00.000Z', enviadoRev: 1, hash: 'x', ...c, aceite: { rev: 1, k: 'A', titulo: 'Única', marca: '', base: Math.round(base * 100), unico: true }, ultimoPdf: { rev: 1, conteudo: c } }; };
  await parte('D1', async () => {
    const id = await conferido('Cliente Fictício Iva', 'riQ', `107/${ANO}`, [L('mat', 'Peça fictícia', 1, 120.85)]);
    await abreFatura(p, id);
    const f = limpo(await p.innerText('.tform'));
    ok(await valorF(p) === '120,85' && /Valor sem IVA \(€\)/.test(f) && await totalF(p) === '148,65 €' && await p.inputValue('#t-fat-iva') === '23', 'D1: o campo diz «sem IVA» e o total com IVA está ao lado, a 23 %', [await valorF(p), await totalF(p), await p.inputValue('#t-fat-iva')]);
    await p.selectOption('#t-fat-iva', '6'); ok(await totalF(p) === '128,10 €', 'D1: a taxa muda-se ali mesmo', await totalF(p));
    await p.selectOption('#t-fat-iva', '23'); await p.fill('#t-fat-v', '100'); await espera(50);
    ok(await totalF(p) === '123,00 €', 'D1: o total acompanha o valor', await totalF(p));
    await p.fill('#t-fat-v', '120,85'); await p.fill('#t-fat-n', 'FT TESTE/820'); await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'faturado', 5000); await espera(300);
    const d = await dados(id);
    ok(d.valorFatura === 120.85 && d.faturaIva === 23 && d.faturaTotal === 148.65, 'D1: guarda o valor sem IVA, a taxa e o total', [d.valorFatura, d.faturaIva, d.faturaTotal]);
    await vai(p, id);
    ok(/148,65 € com IVA/.test(limpo(await p.innerText('.md-fecho'))), 'D1: na ficha lê-se o que o cliente tem a pagar', limpo(await p.innerText('.md-fecho')));
    await p.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto');
    ok(/148,65 € com IVA/.test(limpo(await p.innerText('.tform'))), 'D1: e ao receber o pagamento também', limpo(await p.innerText('.tform')));
    // Um orçamento do registo com duas taxas, e um com autoliquidação.
    const misto = orcReg(`ORC0061_${ANO}`, [{ desc: 'Aparelho', qtd: 1, preco: 1000, iva: 23 }, { desc: 'Mão de obra', qtd: 1, preco: 200, iva: 6 }]);
    const idM = await conferido('Cliente Fictício Duas Taxas', 'riR', `108/${ANO}`, [L('mat', 'Aparelho', 1, 1200)], { ...ACEITE(`ORC0061_${ANO}`, 1200), orcamento: misto });
    await abreFatura(p, idM);
    ok(await totalF(p) === '1 442,00 €' && /23 % e 6 %/.test(await p.locator('#t-fat-iva option:checked').textContent()), 'D1: com duas taxas no orçamento, o total é o do orçamento', [await totalF(p), await p.locator('#t-fat-iva option:checked').textContent()]);
    const idZ = await conferido('Cliente Fictício Autoliquidação', 'riS', `109/${ANO}`, [L('mat', 'Aparelho', 1, 500)], { ...ACEITE(`ORC0062_${ANO}`, 500), orcamento: orcReg(`ORC0062_${ANO}`, [{ desc: 'Obra', qtd: 1, preco: 500, iva: 23 }], { autoliquidacao: true }) });
    await abreFatura(p, idZ);
    ok(await totalF(p) === '500,00 €' && await p.inputValue('#t-fat-iva') === '0', 'D1: com autoliquidação, o total não leva IVA', [await totalF(p), await p.inputValue('#t-fat-iva')]);
  });
  await parte('D2', async () => {
    // Os textos da cobrança, os três contactos nos três canais.
    const fat = { cliente: 'Cliente Fictício Iva', contactoNome: 'D. Marta', fatura: 'FT TESTE/820', dataFatura: '2028-01-05', valor: 999, valorFatura: 120.85 };
    const texto = async (d, k, canal) => limpo((await bd.json(`select texto from public.seg_texto(public.seg_cfg(), 'D', ${k}, '${canal}', ${js(d)}, '2028-02-10')`))[0].texto);
    const com = [], sem = [];
    for (const k of [1, 2, 3]) for (const canal of ['whatsapp', 'email', 'telefone']) { com.push(await texto({ ...fat, faturaIva: 23, faturaTotal: 148.65 }, k, canal)); sem.push(await texto(fat, k, canal)); }
    ok(com.every((t) => t.includes('148,65 € com IVA') && !/120,85|999/.test(t)), 'D2: a cobrança leva o total com IVA e di-lo', com);
    ok(com[0].startsWith('Olá D. Marta, lembramos que a fatura FT TESTE/820 de 05/01/2028, no valor de 148,65 € com IVA, ainda consta por liquidar.'), 'D2: o resto da frase não muda', com[0]);
    ok(sem.every((t) => !/€|120,85|999|\{|\(\s*\)|no valor de| ,|  /.test(t)), 'D2: uma fatura antiga, sem taxa, não leva valor nenhum', sem);
    ok(sem[0].startsWith('Olá D. Marta, lembramos que a fatura FT TESTE/820 de 05/01/2028 ainda consta por liquidar.') && sem[3].startsWith('Olá D. Marta, a fatura FT TESTE/820 de 05/01/2028 continua por liquidar.'), 'D2: e a frase fica inteira', [sem[0], sem[3]]);
    ok((await texto({ ...fat, faturaIva: 0, faturaTotal: 120.85 }, 1, 'whatsapp')).includes('no valor de 120,85 €, ainda'), 'D2: sem IVA a cobrar, não diz «com IVA»', await texto({ ...fat, faturaIva: 0, faturaTotal: 120.85 }, 1, 'whatsapp'));
    // As que já estavam preparadas com o valor sem IVA, antes desta mudança; uma delas mexida pelo escritório.
    const a = await poe('Cliente Fictício Preparada', { estado: 'faturado', fatura: 'FT TESTE/830', dataFatura: '2028-01-05', valorFatura: 1120.85 }), b = await poe('Cliente Fictício Preparada Dois', { estado: 'faturado', fatura: 'FT TESTE/831', dataFatura: '2028-01-05', valorFatura: 100, faturaIva: 23, faturaTotal: 123 });
    const velho = (id, t) => bd.sql(`insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, devido_em, canal, rascunho) select pedido_id, 'D', ciclo, 1, entrada, '2028-02-04', 'whatsapp', $t$${t}$t$ from public.seguimentos where pedido_id = '${id}' and sequencia = 'D' and numero = 0`);
    await velho(a, 'Bom dia, a fatura FT TESTE/830 (1 120,85 €) está por pagar. Posso ligar às 15h?'); await velho(b, 'Olá, a fatura FT TESTE/831, no valor de 100,00 €, ainda consta por liquidar.');
    for (let volta = 0; volta < 2; volta++) for (const f of ['seguimentos.sql', 'valores.sql']) bd.sqlFicheiro(path.join(REGISTO, 'supabase', f), 'registo');
    stub.esquece();
    const r = async (id) => limpo((await bd.json(`select rascunho from public.seguimentos where pedido_id = '${id}' and numero = 1`))[0].rascunho);
    ok(await r(a) === 'Bom dia, a fatura FT TESTE/830 está por pagar. Posso ligar às 15h?', 'D2: uma cobrança já preparada perde o valor sem IVA e mais nada', await r(a));
    ok(await r(b) === 'Olá, a fatura FT TESTE/831, no valor de 123,00 € com IVA, ainda consta por liquidar.', 'D2: ou passa a levar o total, se se souber; correr outra vez não muda nada', await r(b));
  });
  await parte('D3', async () => {
    // Uma fatura de antes: a taxa está por indicar até alguém a dizer.
    const id = await poe('Cliente Fictício Fatura Antiga', { estado: 'faturado', fatura: 'FT TESTE/840', dataFatura: '2028-01-05', valorFatura: 200 });
    await vai(p, id);
    ok(/200,00 € sem IVA/.test(limpo(await p.innerText('.md-fecho'))), 'D3: a ficha diz que o valor é sem IVA', limpo(await p.innerText('.md-fecho')));
    await p.keyboard.press('e'); await p.waitForSelector('#d-fat-v'); await espera(100);
    ok(await p.inputValue('#d-fat-iva') === '' && /Escolhe a taxa/.test(await p.innerText('#d-fat-total')) && /Valor da fatura sem IVA/.test(await p.innerText('#fsDados')), 'D3: a taxa não se inventa', [await p.inputValue('#d-fat-iva'), await p.innerText('#d-fat-total')]);
    await p.fill('#d-notas', 'x'); await p.locator('#sheetBody button', { hasText: 'Guardar dados' }).click(); await ateQue(async () => (await dados(id)).notas === 'x', 5000);
    ok((await dados(id)).faturaTotal == null, 'D3: guardar outra coisa não lhe põe taxa', (await dados(id)).faturaTotal);
    await espera(300); if (!await p.isVisible('#d-fat-iva')) { await p.keyboard.press('e'); await p.waitForSelector('#d-fat-iva'); }
    await p.selectOption('#d-fat-iva', '23'); await p.locator('#sheetBody button', { hasText: 'Guardar dados' }).click(); await ateQue(async () => (await dados(id)).faturaTotal != null, 5000);
    const d = await dados(id);
    ok(d.faturaTotal === 246 && d.faturaIva === 23 && d.valorFatura === 200, 'D3: escolhida a taxa, fica o total', [d.faturaTotal, d.faturaIva, d.valorFatura]);
  });
  await parte('D4', async () => {
    const id = await conferido('Cliente Fictício Sem Valor', 'riU', `110/${ANO}`, [L('mat', 'Peça fictícia', 1, 10)]);
    await abreFatura(p, id); p.dialogos.length = 0; p.recusa = true;
    await p.fill('#t-fat-n', 'FT TESTE/850'); await p.fill('#t-fat-v', ''); await p.click('#t-ok'); await espera(400);
    ok(p.dialogos.length === 1 && /sem valor/.test(p.dialogos[0]) && !TRAV.test(p.dialogos[0]) && (await dados(id)).estado === 'por_faturar', 'D4: uma fatura sem valor pergunta, e cancelar não a regista', [p.dialogos, (await dados(id)).estado]);
    p.recusa = false; await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'faturado', 5000);
    ok((await dados(id)).fatura === 'FT TESTE/850' && (await dados(id)).valorFatura == null, 'D4: quem confirma regista-a sem valor');
  });

  // ---------- E. Com um colega a mexer no mesmo pedido ----------
  await parte('E', async () => {
    const bloco = /\/\/ juntar:inicio[^\n]*\n([\s\S]*?)\/\/ juntar:fim/.exec(fs.readFileSync(path.join(REGISTO, 'index.html'), 'utf8'));
    const JT = new Function(`${bloco[1]}\nreturn JT;`)(), junta = (a, m, d) => JT.junta(JT.resumo(a), m, d, { hoje: DIA, perguntar: true });
    const antes = { estado: 'faturado', fatura: 'FT TESTE/860', valorFatura: 100, faturaIva: 23, faturaTotal: 123, notas: '' };
    let j = junta(antes, { ...antes, valorFatura: 200, faturaTotal: 246 }, { ...antes, notas: 'Nota do colega' });
    ok(!j.conflitos.length && j.doc.valorFatura === 200 && j.doc.faturaTotal === 246 && j.doc.notas === 'Nota do colega', 'E: corrigir o valor junta-se com a nota do colega', j);
    j = junta(antes, { ...antes, valorFatura: 200, faturaTotal: 246 }, { ...antes, faturaIva: 6, faturaTotal: 106 });
    ok(j.conflitos.length === 1 && j.doc.valorFatura === 100 && j.doc.faturaIva === 6 && j.doc.faturaTotal === 106, 'E: o valor de um nunca fica com o total do outro: escolhe-se tudo junto', j);
    // Na página: o colega escreve uma nota enquanto se reabre um pedido pago.
    const id = await poe('Cliente Fictício Junto', { estado: 'resolvido', motivo: 'Pago', dataFecho: DIA, fatura: 'FT TESTE/861', dataFatura: DIA, valorFatura: 90, faturaIva: 23, faturaTotal: 110.7, dataPagamento: DIA, ris: [relatorio('riV', [[T, '09:00', '10:00']])], entregaTecnica: CONF('riV'), folha: folhaFeita(`111/${ANO}`, [L('mo', 'Mão de obra: técnico', 1, 90)], { totalDebito: 90 }) });
    await vai(p, id); await maisDaFicha(p, 'Reabrir: marcar visita'); await p.waitForSelector('#t-acao'); await espera(200);
    await muda(id, { notas: 'O cliente prefere de manhã' }); await p.click('#t-ok'); await ateQue(async () => (await dados(id)).estado === 'visita_por_marcar', 5000);
    const d = await dados(id), f = (d.fechosAnteriores || [])[0] || {};
    ok(d.notas === 'O cliente prefere de manhã' && !d.fatura && !d.folha && d.faturaTotal == null && f.fatura === 'FT TESTE/861' && f.faturaTotal === 110.7 && f.dataPagamento === DIA && f.folha.num === `111/${ANO}`, 'E: reabrir junta-se com a nota do colega, com a fatura antiga guardada', [d.estado, d.notas, d.fatura, f]);
  });

  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
  await fim();
} catch (e) { await rebentou(e); }
