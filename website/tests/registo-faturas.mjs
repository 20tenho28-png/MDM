/* As faturas de um pedido, o que falta receber, os «Números» e os ficheiros para o Excel (terceira revisão do escritório,
   28/12/2026). Só dados inventados.
   A. A fatura final desconta os adiantamentos já faturados do mesmo aceite, diz-o por palavras e deixa mudar o valor.
   B. Um pedido tem no máximo uma fatura por pagar: outro número pergunta se é a correção dela ou outra fatura, e nunca a
      apaga. Um pedido perdido com uma fatura por pagar diz que ela existe quando reabre, e ela continua a contar.
   C. «A contactar», a exportação de clientes, a ficha do cliente e o Quadro dizem o total da fatura com IVA, ou «sem IVA»
      quando não se sabe a taxa; nunca o valor do orçamento.
   D. Em «Números», cada barra e cada número que se toca abre exatamente os pedidos que contou.
   E. Os ficheiros CSV abrem em colunas no Excel em português, e nenhum texto vira fórmula nem data.
   Uso: node website/tests/registo-faturas.mjs (ou website/tests/registo/correr.sh). MDM_PARTES=A,B corre só essas partes. */
import fs from 'node:fs';
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, CONTAS, PED, ok, bd, fim, rebentou, stub, listasDeHoje } from './registo/comum.mjs';

const DIA = '2028-03-08', ANO = 2028, T = 'Técnico Teste';
const TRAV = /[\u2013\u2014]/;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const js = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const dados = async (id) => (await bd.json(`select dados from pedidos where id = '${id}'`))[0].dados;
const limpo = (t) => String(t == null ? '' : t).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const dia = (k) => { const x = new Date(DIA + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };

async function sessao(conta = CONTAS.escritorio, ecra = { largura: 1366, altura: 768 }) {
  const ctx = await aparelho(ecra);
  await ctx.clock.setFixedTime(new Date(DIA + 'T11:00:00Z'));
  const p = await abre(ctx);
  p.setDefaultTimeout(8000);
  p.dialogos = [];
  p.on('dialog', (d) => { p.dialogos.push(d.message()); d.accept().catch(() => {}); });
  await entra(p, conta); await esperaPronto(p);
  return p;
}
const fecha = async (p) => { for (const b of ['#folhaFechar', '#riFechar']) if (await p.isVisible(b)) { await p.click(b); await espera(150); } for (let i = 0; i < 4 && await p.isVisible('#sheetWrap'); i++) { await p.click('#btnClose'); await espera(150); } };
const rele = async (p) => { const antes = stub.registo.length; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await ateQue(() => stub.registo.slice(antes).some((r) => r.caminho.startsWith('/rest/v1/clientes'))); await espera(250); };
const vai = async (p, id) => { await fecha(p); await rele(p); await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForFunction((x) => document.getElementById('sheetSub').textContent.includes(x) && !!document.querySelector('#sheetBody .ficha-topo'), id); await espera(250); };
const vista = async (p, v) => { await fecha(p); await p.evaluate((x) => { location.hash = '#agenda'; location.hash = '#' + x; }, v); await espera(400); if (v === 'hoje') await listasDeHoje(p); };
const foto = async (p, n) => { if (process.env.MDM_CAPTURAS) await p.screenshot({ path: `${process.env.MDM_CAPTURAS}/${n}.png` }); };
const texto = async (p, s) => limpo(await p.innerText(s).catch(() => ''));

const relatorio = (id, horas) => ({ id, grupo: id, num: '', pag: '1', de: '1', dataInicio: DIA, tecResp: T, outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', contacto: '900 000 009', tipo: {}, tipoOutro: '',
  linhas: horas.map(([tec, ini, f]) => ({ desc: 'Trabalho de teste', tec, data: DIA, ini, fim: f })), horasNormais: '', horasExtras: '', materiais: [], obs: ['Trabalho de teste feito'], taxaSim: true, taxaNao: false, concluidaSim: true, concluidaNao: false,
  assTec: PNG, assCli: PNG, cliNome: 'Contacto', cliObs: [''], descricao: '', equip: [], guardadoEm: DIA + 'T10:00:00.000Z' });
const folha = (num, total, extra = {}) => ({ num, estado: 'aberta', fatura: '', emissao: DIA, cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', trabalhos: 'Trabalho combinado', observacoes: '', executante: T, tipo: '', taxaDeslocacao: true, orcamento: '', pat: '', refInterna: '', pedidoPor: '',
  local: 'Lisboa', instalacao: '', dataExecucao: DIA, guardadaEm: DIA + 'T08:00:00.000Z', linhas: [{ g: 'mat', ref: '', desc: 'Obra completa', qtd: 1, custo: total / 2, venda: String(total) }], totalDebito: total, totalCustos: total / 2, ...extra });
const CONF = (ri) => ({ ri, em: DIA + 'T10:30:00.000Z', conferidaEm: DIA + 'T10:40:00.000Z', por: 'Escritório Teste' });
const ACEITE = (seq, valor, extra = {}) => ({ num: `ORC00${seq}_${ANO}`, seq, ano: ANO, valor, dataEnvio: '2028-02-20', dataAceite: '2028-02-25', enviadoPor: 'Escritório Teste', envioConfirmado: true, ...extra });
const FAT = (num, valor, extra = {}) => ({ fatura: num, dataFatura: '2028-02-28', valorFatura: valor, faturaIva: 23, faturaTotal: Math.round(valor * 123) / 100, ...extra });
let n = 700;
async function poe(nome, extra) {
  const id = `PED0${n--}_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', (dados - 'num' - 'seq' - 'ano' - 'valor' - 'dataEnvio' - 'dataAceite') || ${js({ cliente: nome, contacto: '900 000 009', esperaDe: null, esperaMotivo: null, porConfirmar: false, ...extra })}, 1, now(), atualizado_por from public.pedidos where id = '${PED(2)}'`);
  return id;
}
const muda = (id, o) => bd.sql(`update public.pedidos set dados = dados || ${js(o)}, versao = versao + 1, atualizado = now(), atualizado_por = '${CONTAS.chefe.email}' where id = '${id}'`);
// Um pedido por faturar, com o relatório conferido e a folha guardada.
const conferido = (nome, k, folhaDe, extra = {}) => poe(nome, { estado: 'por_faturar', ris: [relatorio(k, [[T, '09:00', '11:00']])], entregaTecnica: CONF(k), folha: folhaDe, ...extra });

const passo = async (p, t) => { await p.locator('#sheetBody .passo-bar button', { hasText: t }).first().click(); await espera(250); };
const abreFatura = async (p, id) => { await vai(p, id); await passo(p, 'Fatura emitida'); await p.waitForSelector('#t-fat-v'); await espera(200); };
const form = async (p) => ({ n: await p.inputValue('#t-fat-n'), d: await p.inputValue('#t-fat-d'), v: await p.inputValue('#t-fat-v'), a: await p.isChecked('#t-fat-a'), total: await texto(p, '#t-fat-total') });
const estado = (id, e) => ateQue(async () => (await dados(id)).estado === e, 5000);
const reabre = async (p, id) => { await maisDaFicha(p, 'Reabrir: marcar visita'); await p.waitForSelector('#t-acao'); await espera(200); };

// O CSV como o Excel em português o abre: colunas separadas por ponto e vírgula.
function leCsv(bruto, sep = ';') {
  const t = bruto.replace(/^\ufeff/, ''), linhas = []; let c = '', l = [], asp = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (asp) { if (x === '"' && t[i + 1] === '"') { c += '"'; i++; } else if (x === '"') asp = false; else c += x; } else if (x === '"') asp = true;
    else if (x === sep) { l.push(c); c = ''; } else if (x === '\n') { l.push(c.replace(/\r$/, '')); linhas.push(l); l = []; c = ''; } else c += x;
  }
  if (c || l.length) { l.push(c); linhas.push(l); }
  return linhas;
}
const comNomes = (ls) => ls.slice(1).map((l) => Object.fromEntries(l.map((v, i) => [ls[0][i], v])));
async function descarrega(p, botao) {
  const [dl] = await Promise.all([p.waitForEvent('download'), botao.click()]);
  return { nome: dl.suggestedFilename(), bruto: fs.readFileSync(await dl.path(), 'utf8') };
}

try {
  await prepara('registo-faturas');
  stub.validade = 4 * 366 * 86400;
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":200,"ultimaFolhaAno":${ANO}}')`);
  await bd.sql(`alter database registo set mdm.agora = '${DIA}T11:00:00Z'`);
  const p = await sessao();
  const parte = async (nome, fn) => {
    if (process.env.MDM_PARTES && !process.env.MDM_PARTES.split(',').some((x) => nome.startsWith(x))) return;
    try { await fn(); } catch (e) {
      ok(false, `${nome}: parou a meio`, String(e.message).split('\n')[0]);
      await p.evaluate(() => { location.hash = '#agenda'; }).catch(() => {}); await p.reload(); await esperaPronto(p); await espera(300);
    }
  };

  // ---------- A. O adiantamento já faturado ----------
  await parte('A1', async () => {
    // O percurso da revisão, pelo ecrã: a fatura do adiantamento, o pagamento, reabrir para a obra e a fatura final.
    const id = await conferido('Cliente Fictício Adianta', 'riA', folha(`301/${ANO}`, 2000), ACEITE(71, 2000));
    await abreFatura(p, id);
    await p.fill('#t-fat-n', 'FT TESTE/30'); await p.fill('#t-fat-v', '800'); await p.check('#t-fat-a'); await espera(100);
    ok(/fatura do adiantamento/i.test(await texto(p, '#t-fat-adiant')), 'A1: ao marcar o adiantamento, diz o que escrever na fatura dele', await texto(p, '#t-fat-adiant'));
    await p.click('#t-ok'); await estado(id, 'faturado'); await espera(300);
    // «Está tudo feito e pago» continua a fechar; reaberto, o adiantamento conta na mesma.
    await maisDaFicha(p, 'Está tudo feito e pago'); await p.waitForSelector('#t-pag-texto'); await espera(200); await p.click('#t-ok'); await estado(id, 'resolvido'); await espera(300);
    await reabre(p, id); await p.click('#t-ok'); await estado(id, 'visita_por_marcar'); await espera(300);
    await muda(id, { estado: 'por_faturar', ris: [relatorio('riA2', [[T, '09:00', '17:00']])], entregaTecnica: CONF('riA2'), folha: folha(`302/${ANO}`, 2000) });
    await vista(p, 'hoje'); await rele(p);
    ok(/Cliente Fictício Adianta ?Por faturar · Resto do orçamento aceite: 1 200,00 €/.test(await texto(p, '#hsFat')), 'A1: «Hoje» diz o que falta faturar, não o orçamento inteiro', await texto(p, '#hsFat'));
    await abreFatura(p, id); await foto(p, 'A1-fatura-final');
    const f = await form(p), t = await texto(p, '#t-fat-adiantado');
    ok(f.v === '1200' && f.total === '1 476,00 €', 'A1: a fatura final propõe o que falta', f);
    ok(/^Orçamento aceite 2 000,00 €, menos o adiantamento de 800,00 € da FT TESTE\/30: faltam 1 200,00 €\./.test(t), 'A1: e diz porquê, por palavras', t);
    ok(f.n === '' && !f.a && !await p.isVisible('#t-fat-escolha'), 'A1: é outra fatura: sem número, sem a marca de adiantamento e sem nada para escolher (a folha dá o mesmo que o orçamento)', f);
    await p.fill('#t-fat-n', 'FT TESTE/31'); await p.fill('#t-fat-v', '1250'); await p.click('#t-ok'); await estado(id, 'faturado');
    const d = await dados(id);
    ok(d.valorFatura === 1250 && d.fatura === 'FT TESTE/31' && !d.adiantamento && d.fechosAnteriores.length === 1 && d.fechosAnteriores[0].valorFatura === 800, 'A1: o valor muda-se, e as duas faturas ficam', [d.valorFatura, d.fatura, d.adiantamento, d.fechosAnteriores?.length]);
    // Depois da fatura final, o orçamento está gasto: um terceiro trabalho não o propõe outra vez.
    await espera(300); await passo(p, 'Pagamento recebido'); await p.waitForSelector('#t-pag-texto'); await espera(200); await p.click('#t-ok'); await estado(id, 'resolvido'); await espera(300);
    await reabre(p, id); await p.click('#t-ok'); await estado(id, 'visita_por_marcar');
    await muda(id, { estado: 'por_faturar', ris: [relatorio('riA3', [[T, '09:00', '10:00']])], entregaTecnica: CONF('riA3'), folha: folha(`303/${ANO}`, 60) });
    await abreFatura(p, id);
    ok((await form(p)).v === '60' && !await p.isVisible('#t-fat-adiantado'), 'A1: com o orçamento todo faturado, vale a folha do trabalho novo', await form(p));
  });
  await parte('A1b', async () => {
    // Receber o adiantamento não fecha o pedido: segue para a obra, continua à vista, e a fatura final desconta-o.
    const id = await conferido('Cliente Fictício Sinal Pago', 'riS', folha(`321/${ANO}`, 2000), { ...ACEITE(81, 2000), ...FAT('FT TESTE/81', 800), estado: 'faturado', adiantamento: true });
    await vista(p, 'hoje'); await rele(p); await p.evaluate((h) => { location.hash = '#p/' + h; }, id); await p.waitForSelector('#btnPrincipal, #btnPassoSec'); await espera(300);
    ok(/^Adiantamento recebido/.test(await texto(p, '#btnPrincipal, #btnPassoSec')), 'A1b: o botão da ficha fala do adiantamento', await texto(p, '#btnPrincipal, #btnPassoSec'));
    await p.click('#btnPrincipal, #btnPassoSec'); await p.waitForSelector('#t-pag-texto'); await espera(200); await foto(p, 'A1b-adiantamento');
    ok(/segue para a obra/.test(await texto(p, '#sheetBody .tform')) && !/será fechado/.test(await texto(p, '#sheetBody .tform')), 'A1b: e diz o que acontece a seguir', await texto(p, '#sheetBody .tform .md-etapa'));
    await p.click('#t-ok'); await estado(id, 'em_execucao');
    let d = await dados(id);
    ok(d.estado === 'em_execucao' && !!d.dataPagamento && d.fatura === 'FT TESTE/81' && d.adiantamento === true && !d.dataFecho && !!d.proximaAcao, 'A1b: o pedido segue para a obra, com o adiantamento pago', [d.estado, d.dataPagamento, d.proximaAcao]);
    ok(d.historico.some((h) => /^Adiantamento da FT TESTE\/81 recebido a /.test(h.texto)), 'A1b: e o histórico di-lo', d.historico.slice(-2).map((h) => h.texto));
    // Feita a obra, a fatura final propõe só o resto.
    await muda(id, { estado: 'por_faturar', ris: [relatorio('riS2', [[T, '09:00', '17:00']])], entregaTecnica: CONF('riS2'), folha: folha(`322/${ANO}`, 2000) });
    await vista(p, 'hoje'); await rele(p); await abreFatura(p, id);
    const f = await form(p); ok(f.v === '1200' && f.n === '' && !f.a, 'A1b: a fatura final propõe o que falta', f);
    await p.fill('#t-fat-n', 'FT TESTE/82'); await p.click('#t-ok'); await estado(id, 'faturado'); d = await dados(id);
    ok(d.fatura === 'FT TESTE/82' && d.valorFatura === 1200 && !d.dataPagamento && !d.adiantamento && d.fechosAnteriores?.[0].fatura === 'FT TESTE/81' && !!d.fechosAnteriores[0].dataPagamento, 'A1b: e as duas faturas ficam, a primeira paga e a segunda por receber', [d.fatura, d.valorFatura, d.dataPagamento, d.fechosAnteriores?.length]);
    // A mesma coisa pela «Data do pagamento» em «Dados do pedido».
    const b = await conferido('Cliente Fictício Sinal Nos Dados', 'riT', folha(`323/${ANO}`, 2000), { ...ACEITE(83, 2000), ...FAT('FT TESTE/83', 800), estado: 'faturado', adiantamento: true });
    await vista(p, 'hoje'); await rele(p); await p.evaluate((h) => { location.hash = '#p/' + h; }, b); await p.waitForSelector('#sheetWrap details.dados'); await espera(300);
    if (!(await p.$eval('#sheetWrap details.dados', (x) => x.open))) await p.click('#sheetWrap details.dados summary');
    await p.fill('#d-pag-texto', (await dados(b)).dataFatura.split('-').reverse().join('')); await p.press('#d-pag-texto', 'Tab'); await p.click('#sheetWrap button:has-text("Guardar dados")'); await estado(b, 'em_execucao'); d = await dados(b);
    ok(d.estado === 'em_execucao' && !!d.dataPagamento && !d.dataFecho && !!d.proximaAcao, 'A1b: escrita em «Dados do pedido», a data do adiantamento também não fecha o pedido', [d.estado, d.dataPagamento, d.proximaAcao]);
  });
  await parte('A2', async () => {
    // O adiantamento registado no próprio pedido, já pago.
    const id = await conferido('Cliente Fictício Resto', 'riB', folha(`304/${ANO}`, 1900), { ...ACEITE(72, 2000), ...FAT('FT TESTE/40', 800), adiantamento: true, dataPagamento: '2028-03-01' });
    await abreFatura(p, id); await foto(p, 'A2-proprio');
    const f = await form(p), c = await texto(p, '#t-fat-escolha');
    ok(f.v === '1200' && !f.a && /menos o adiantamento de 800,00 € da FT TESTE\/40: faltam 1 200,00 €/.test(await texto(p, '#t-fat-adiantado')), 'A2: o adiantamento do próprio pedido também se desconta', [f, await texto(p, '#t-fat-adiantado')]);
    ok(/Resto do orçamento aceite · 1 200,00 €/.test(c) && /Folha 304\/2028, menos o já faturado · 1 100,00 €/.test(c), 'A2: e a escolha entre o orçamento e a folha desconta-o dos dois lados', c);
    await p.fill('#t-fat-n', 'FT TESTE/41'); await p.click('#t-ok'); await estado(id, 'faturado');
    const d = await dados(id);
    ok(d.valorFatura === 1200 && d.fechosAnteriores?.[0].fatura === 'FT TESTE/40' && d.fechosAnteriores[0].adiantamento === true && !d.adiantamento, 'A2: a do adiantamento fica guardada como tal', [d.valorFatura, d.adiantamento, d.fechosAnteriores]);
  });
  await parte('A3', async () => {
    // Dois adiantamentos; o segundo também está nos ficheiros SAF-T, escrito de outra maneira: não se desconta duas vezes.
    const fecho = (num, v, extra = {}) => ({ guardadoEm: '2028-03-01T10:00:00.000Z', ris: [], ...FAT(num, v), dataPagamento: '2028-03-01', adiantamento: true, aceite: { dataAceite: '2028-02-25', num: `ORC0073_${ANO}`, valor: 3000 }, ...extra });
    const id = await conferido('Cliente Fictício Dois Sinais', 'riC', folha(`305/${ANO}`, 3000), { ...ACEITE(73, 3000), fechosAnteriores: [fecho('FT TESTE/50', 500), fecho('FT TESTE/51', 700)] });
    const mes = { mes: '2028-02', periodo: { de: '2028-02-01', ate: '2028-02-29' }, ficheiro: 'teste.xml', docs: [{ n: 'FT TESTE/000051', tipo: 'FT', estado: 'N', data: '2028-02-28', cliente: 'Cliente Fictício Dois Sinais', liquido: 700, iva: 161, bruto: 861, desc: 'Adiantamento', ivaBase: { 23: 700 }, refs: [], orc: `ORC0073_${ANO}`, por: 'teste' }], recibos: [{ n: 'RG 1', data: '2028-02-29', estado: 'N', cliente: 'Cliente Fictício Dois Sinais', valor: 861, docs: ['FT TESTE/000051'] }] };
    await bd.sql(`insert into public.faturacao (mes, dados) values ('2028-02', ${js(mes)})`);
    await p.reload(); await esperaPronto(p); await abreFatura(p, id); await foto(p, 'A3-dois');
    ok((await form(p)).v === '1800' && /menos os adiantamentos de 500,00 € \(FT TESTE\/50\) e 700,00 € \(FT TESTE\/51\): faltam 1 800,00 €/.test(await texto(p, '#t-fat-adiantado')) && !await p.isVisible('#t-fat-ja'), 'A3: descontam-se os dois, cada um uma vez', [await form(p), await texto(p, '#t-fat-adiantado'), await texto(p, '#t-fat-ja')]);
    await bd.sql(`delete from public.faturacao where mes = '2028-02'`); await p.reload(); await esperaPronto(p);
    // O adiantamento cobriu o orçamento todo: não se propõe cobrar outra vez.
    const tudo = await conferido('Cliente Fictício Tudo Pago', 'riD', folha(`306/${ANO}`, 3000), { ...ACEITE(73, 3000), fechosAnteriores: [fecho('FT TESTE/52', 3000)] });
    await abreFatura(p, tudo);
    ok((await form(p)).v === '' && /já faturado no adiantamento de 3 000,00 € da FT TESTE\/52/.test(await texto(p, '#t-fat-adiantado')), 'A3: com tudo já faturado, não propõe valor nenhum e diz porquê', [await form(p), await texto(p, '#t-fat-adiantado')]);
    // Um adiantamento sem valor escrito: não se inventa.
    const sem = await conferido('Cliente Fictício Sinal Sem Valor', 'riE', folha(`307/${ANO}`, 3000), { ...ACEITE(73, 3000), fechosAnteriores: [fecho('FT TESTE/53', 0, { valorFatura: null, faturaTotal: null })] });
    await abreFatura(p, sem);
    ok((await form(p)).v === '3000' && /FT TESTE\/53.*não tem o valor escrito/.test(await texto(p, '#t-fat-adiantado')), 'A3: sem o valor do adiantamento, diz que é preciso descontá-lo', [await form(p), await texto(p, '#t-fat-adiantado')]);
    // Um aceite novo, depois do adiantamento de outro orçamento: não se mistura.
    const novo = await conferido('Cliente Fictício Outro Aceite', 'riF', folha(`308/${ANO}`, 900), { ...ACEITE(74, 900, { dataAceite: '2028-03-05' }), fechosAnteriores: [fecho('FT TESTE/54', 500)] });
    await abreFatura(p, novo);
    ok((await form(p)).v === '900' && !await p.isVisible('#t-fat-adiantado'), 'A3: o adiantamento de outro orçamento não se desconta deste', await form(p));
    ok(/já se faturou um adiantamento: FT TESTE\/54, 500,00 €\. Se é deste trabalho, desconta-o/.test(await texto(p, '#t-fat-adiant-outro')), 'A3: mas avisa que ele existe (o orçamento pode ter sido revisto)', await texto(p, '#t-fat-adiant-outro'));
    // Sem orçamento no registo: a folha também não volta a cobrar o adiantamento.
    const semOrc = await conferido('Cliente Fictício Sem Orçamento', 'riG', folha(`309/${ANO}`, 1000), { fechosAnteriores: [fecho('FT TESTE/55', 300, { aceite: undefined })] });
    await abreFatura(p, semOrc);
    ok((await form(p)).v === '700' && /^Folha 309\/2028: 1 000,00 €, menos o adiantamento de 300,00 € da FT TESTE\/55: faltam 700,00 €/.test(await texto(p, '#t-fat-adiantado')), 'A3: sem orçamento, desconta-se à folha', [await form(p), await texto(p, '#t-fat-adiantado')]);
  });

  // ---------- B. Uma fatura por pagar não desaparece ----------
  await parte('B1', async () => {
    await bd.sql(`delete from public.pedidos where dados->>'estado' in ('por_faturar', 'faturado')`);
    const id = await conferido('Cliente Fictício Volta', 'riH', folha(`310/${ANO}`, 300, { estado: 'faturada', fatura: 'FT TESTE/60' }), { estado: 'faturado', ...FAT('FT TESTE/60', 300, { dataFatura: '2028-01-20' }), entrouNoEstado: '2028-01-20T12:00:00.000Z' });
    await vai(p, id); await maisDaFicha(p, 'Perdido'); await p.waitForSelector('#t-motivo'); await espera(200); await p.selectOption('#t-motivo', { index: 1 }); await p.click('#t-ok'); await estado(id, 'perdido'); await espera(300);
    await reabre(p, id); await foto(p, 'B1-reabrir');
    ok(/fatura FT TESTE\/60 por receber: 369,00 € com IVA, de 20\/01/.test(await texto(p, '.tform')) && /continua a contar/.test(await texto(p, '.tform')), 'B1: ao reabrir diz logo que há uma fatura por receber', await texto(p, '.tform'));
    await p.click('#t-ok'); await estado(id, 'visita_por_marcar'); await espera(400); await foto(p, 'B1-reaberto');
    ok(/Fatura por receber.*FT TESTE\/60.*369,00 € com IVA/.test(await texto(p, '.md-fecho')), 'B1: a ficha reaberta mostra-a', await texto(p, '.md-fecho'));
    await vista(p, 'hoje');
    ok(/1 fatura por receber, 1 atrasada/.test(await texto(p, '#hsReceber')) && /Cliente Fictício Volta ?FT TESTE\/60 de 20\/01, por receber · 369,00 € com IVA/.test(await texto(p, '#hsFat')), 'B1: e continua a contar em «Hoje»', [await texto(p, '#hsReceber'), await texto(p, '#hsFat')]);
    await p.click('#hsReceber'); await espera(400);
    ok(await p.locator('#tabela .tb-r').count() === 1 && /Volta/.test(await texto(p, '#tabela')), 'B1: o número abre-a', await p.locator('#tabela .tb-r').count());
    // O trabalho novo, por faturar: o formulário traz a fatura guardada, com a data dela.
    await muda(id, { estado: 'por_faturar', ris: [relatorio('riH2', [[T, '09:00', '11:00']])], entregaTecnica: CONF('riH2') });
    await abreFatura(p, id); await foto(p, 'B1-form');
    const f = await form(p);
    ok(f.n === 'FT TESTE/60' && f.v === '300' && f.d === '2028-01-20', 'B1: o número, o valor e a data são os guardados', f);
    await p.fill('#t-fat-n', 'FT TESTE/61'); await p.fill('#t-fat-v', '75'); await p.click('#t-ok'); await espera(500); await foto(p, 'B1-pergunta');
    let q = await texto(p, '#t-fat-qual');
    ok((await dados(id)).estado === 'por_faturar' && /já tem a FT TESTE\/60 por receber \(369,00 € com IVA, de 20\/01\)/.test(q) && /correção/.test(q) && /outra fatura/.test(q) && !TRAV.test(q), 'B1: outro número pergunta se é a correção ou outra fatura, e não grava nada', q);
    await p.locator('#t-fat-qual button', { hasText: 'É outra fatura' }).click(); await espera(300); await foto(p, 'B1-outra');
    q = await texto(p, '#t-fat-qual');
    const g = await form(p), d = await dados(id);
    ok(/A FT TESTE\/60 continua por receber/.test(q) && /FT TESTE\/61 num pedido novo/.test(q) && d.fatura === 'FT TESTE/60' && d.valorFatura === 300 && d.estado === 'por_faturar', 'B1: outra fatura não a substitui: diz onde se regista', [q, d.fatura, d.valorFatura]);
    ok(g.n === 'FT TESTE/60' && g.v === '300' && g.d === '2028-01-20', 'B1: e o formulário volta à fatura deste pedido', g);
    await p.locator('#t-fat-qual button', { hasText: 'Pedido novo' }).click(); await p.waitForSelector('#d-cliente'); await espera(300);
    ok(await p.inputValue('#d-cliente') === 'Cliente Fictício Volta', 'B1: o botão abre um pedido novo deste cliente', await p.inputValue('#d-cliente'));
    await fecha(p); await abreFatura(p, id); await p.click('#t-ok'); await estado(id, 'faturado');
    const h = await dados(id);
    ok(h.fatura === 'FT TESTE/60' && h.valorFatura === 300 && h.dataFatura === '2028-01-20' && h.faturaTotal === 369, 'B1: confirmar sem mexer deixa a fatura como estava', [h.fatura, h.valorFatura, h.dataFatura]);
  });
  await parte('B2', async () => {
    // A correção do número: substitui, e o histórico diz qual era.
    const id = await conferido('Cliente Fictício Engano', 'riI', folha(`311/${ANO}`, 350), FAT('FT TESTE/62', 350, { dataFatura: '2028-03-02' }));
    await abreFatura(p, id);
    await p.fill('#t-fat-n', 'FT TESTE/63'); await p.fill('#t-fat-v', '355'); await p.click('#t-ok'); await espera(400);
    ok(/FT TESTE\/62/.test(await texto(p, '#t-fat-qual')) && (await dados(id)).fatura === 'FT TESTE/62', 'B2: pergunta antes de trocar', await texto(p, '#t-fat-qual'));
    await p.locator('#t-fat-qual button', { hasText: 'É a correção' }).click(); await estado(id, 'faturado');
    const d = await dados(id);
    ok(d.fatura === 'FT TESTE/63' && d.valorFatura === 355 && d.dataFatura === '2028-03-02' && !d.fechosAnteriores && d.historico.some((x) => /FT TESTE\/62.*FT TESTE\/63/.test(x.texto)), 'B2: a correção fica com o número novo e o histórico diz o antigo', [d.fatura, d.valorFatura, d.dataFatura, d.fechosAnteriores, d.historico.slice(-2)]);
    // O mesmo número escrito de outra maneira não é outra fatura.
    const m = await conferido('Cliente Fictício Zeros', 'riJ', folha(`312/${ANO}`, 100), FAT('FT TESTE/64', 100));
    await abreFatura(p, m); await p.fill('#t-fat-n', 'ft teste/000064'); await p.click('#t-ok'); await estado(m, 'faturado');
    ok((await dados(m)).estado === 'faturado', 'B2: «ft teste/000064» é a mesma fatura: não pergunta', (await dados(m)).estado);
    // Um adiantamento por pagar no próprio pedido: a fatura final espera pelo pagamento dele.
    const a = await conferido('Cliente Fictício Sinal Por Pagar', 'riK', folha(`313/${ANO}`, 2000), { ...ACEITE(75, 2000), ...FAT('FT TESTE/65', 800), adiantamento: true });
    await abreFatura(p, a); await p.fill('#t-fat-n', 'FT TESTE/66'); await p.click('#t-ok'); await espera(300);
    await p.locator('#t-fat-qual button', { hasText: 'É outra fatura' }).click(); await espera(300); await foto(p, 'B2-adiantamento');
    ok(/Quando for paga, escreve a data do pagamento em «Dados do pedido»/.test(await texto(p, '#t-fat-qual')) && (await dados(a)).fatura === 'FT TESTE/65', 'B2: com um adiantamento por pagar, diz como se chega à fatura final', await texto(p, '#t-fat-qual'));
  });

  // ---------- C. Quanto é que o cliente deve ----------
  await parte('C1', async () => {
    await bd.sql(`delete from public.pedidos where dados->>'estado' in ('por_faturar', 'faturado') or dados->>'fatura' is not null`);
    await bd.sql('delete from public.faturacao'); await p.reload(); await esperaPronto(p);
    const fat = (nome, num, quando, v, extra = {}) => poe(nome, { estado: 'faturado', ...FAT(num, v, { dataFatura: quando }), entrouNoEstado: quando + 'T12:00:00.000Z', ...extra });
    await fat('Cliente Fictício Deve', 'FT TESTE/70', '2028-01-10', 1200, ACEITE(76, 2000));
    await fat('Cliente Fictício Duas', 'FT TESTE/72', '2028-03-07', 900, ACEITE(77, 950));
    await fat('Cliente Fictício Duas', 'FT TESTE/71', '2028-01-04', 100);
    await fat('Cliente Fictício Sem Taxa', 'FT TESTE/73', '2028-01-12', 200, { ...ACEITE(78, 999), faturaIva: null, faturaTotal: null });
    await fecha(p); await rele(p); await vista(p, 'clientes'); await foto(p, 'C1-contactar');
    const v = await texto(p, '#v-clientes'), kpi = await texto(p, '#cliKpis');
    ok(/Por cobrar ?3 ?1 599,00 € com IVA e 200,00 € sem IVA, há mais de 30 dias/i.test(kpi), 'C1: o número de cima diz quanto está por cobrar', kpi);
    ok(/FT TESTE\/70 de 10\/01\/28 sem pagamento registado, 1 476,00 € com IVA/.test(v) && !/2 ?000,00/.test(v), 'C1: a linha diz o total da fatura, não o orçamento', v.slice(0, 1200));
    ok(/FT TESTE\/71 de 04\/01\/28 sem pagamento registado, 123,00 € com IVA/.test(v) && !/950,00/.test(v), 'C1: com duas faturas, fala da que está em atraso', v.slice(0, 1200));
    ok(/FT TESTE\/73 de 12\/01\/28 sem pagamento registado, 200,00 € sem IVA/.test(v) && !/999,00/.test(v), 'C1: sem se saber a taxa, diz «sem IVA»', v.slice(0, 1200));
    // A exportação e a ficha do cliente.
    await vista(p, 'prazos'); await p.waitForSelector('#export button');
    const c = await descarrega(p, p.locator('#export button', { hasText: 'Exportar clientes' })), xs = comNomes(leCsv(c.bruto, c.bruto.split('\n')[0].includes(';') ? ';' : ',')), de = (x) => xs.find((y) => y.Cliente === 'Cliente Fictício ' + x) || {};
    ok(de('Deve')['Por cobrar c/IVA'] === '1476,00' && de('Duas')['Por cobrar c/IVA'] === '1230,00' && de('Sem Taxa')['Por cobrar c/IVA'] === '0,00' && Object.entries(de('Sem Taxa')).some(([k, z]) => /Por cobrar s\/IVA/.test(k) && z === '200,00'), 'C1: a exportação de clientes leva o que falta receber', [de('Deve'), de('Duas'), de('Sem Taxa')]);
    ok(/1 476,00 € com IVA/.test(limpo(de('Deve').Motivo)) && !xs.some((x) => /2 ?000,00/.test(limpo(x.Motivo))), 'C1: e o mesmo texto', de('Deve').Motivo);
    await vista(p, 'contactos'); await espera(200);
    ok(/1 476,00 €/.test(await p.locator('#cliTabela tr', { hasText: 'Fictício Deve' }).first().innerText().then(limpo)), 'C1: a tabela dos contactos também', await p.locator('#cliTabela tr', { hasText: 'Fictício Deve' }).first().innerText().then(limpo));
    await p.locator('#cliTabela button', { hasText: 'Fictício Duas' }).first().click(); await espera(400);
    ok(/Por cobrar ?1 230,00 € ?2 faturas por receber/i.test(await texto(p, '#sheetBody')), 'C1: e a ficha do cliente', (await texto(p, '#sheetBody')).slice(0, 300));
    await fecha(p); await vista(p, 'pipeline'); await espera(200);
    const col = await texto(p, '#board .col[data-estado="faturado"] .col-h');
    ok(/2 706,00 € com IVA e 200,00 € sem IVA/.test(col) && !/3 ?949|2 ?950/.test(col), 'C1: a coluna «Faturado» do Quadro soma as faturas, não os orçamentos', col);
  });
  await parte('C3', async () => {
    // «Hoje» > faturas por receber: a lista que abre diz o que falta receber de cada uma, e a soma do grupo também.
    await vista(p, 'hoje'); await p.click('#hsReceber'); await espera(500); await foto(p, 'C3-tabela');
    const cab = await p.$$eval('#tabela thead th', (xs) => xs.map((x) => x.textContent.replace('⋯', '').trim()));
    const l = await texto(p, '#tabela');
    ok(cab.includes('Por receber') && /1 476,00 €/.test(l) && /200,00 € s\/IVA/.test(l) && /4 pedidos · 2 706,00 € com IVA e 200,00 € sem IVA/.test(l), 'C3: a Tabela das faturas por receber tem a coluna «Por receber», com a soma', [cab, l.slice(0, 500)]);
    await p.selectOption('#fEstado', 'novo'); await espera(300);
    ok(!(await p.$$eval('#tabela thead th', (xs) => xs.map((x) => x.textContent))).some((x) => /Por receber/.test(x)), 'C3: nas outras listas a coluna não aparece');
  });
  await parte('C2', async () => {
    // A mesma fatura no pedido e nos ficheiros SAF-T conta uma vez.
    const mes = { mes: '2028-01', periodo: { de: '2028-01-01', ate: '2028-01-31' }, ficheiro: 'teste.xml', docs: [{ n: 'FT TESTE/70', tipo: 'FT', estado: 'N', data: '2028-01-10', cliente: 'Cliente Fictício Deve', liquido: 1200, iva: 276, bruto: 1476, desc: 'Obra', ivaBase: { 23: 1200 }, refs: [], orc: null, por: 'teste' }], recibos: [] };
    await bd.sql(`insert into public.faturacao (mes, dados) values ('2028-01', ${js(mes)}), ('2028-02', ${js({ ...mes, mes: '2028-02', docs: [], periodo: { de: '2028-02-01', ate: '2028-02-29' } })})`);
    await p.reload(); await esperaPronto(p); await vista(p, 'clientes');
    ok(/Por cobrar ?3 ?1 599,00 € com IVA e 200,00 € sem IVA/i.test(await texto(p, '#cliKpis')), 'C2: a fatura que também está nos SAF-T não conta duas vezes', await texto(p, '#cliKpis'));
    await bd.sql(`delete from public.faturacao where mes in ('2028-01', '2028-02')`); await p.reload(); await esperaPronto(p);
  });

  // ---------- D. «Números»: cada número abre o que contou ----------
  await parte('D', async () => {
    const e = (k) => ({ entrouNoEstado: dia(k) + 'T10:00:00.000Z', criado: dia(k) + 'T10:00:00.000Z', dataPedido: dia(k), dataProximaAcao: dia(3) });
    const eu = 'Escritório Teste', orc = (seq, v, k) => ACEITE(seq, v, { dataEnvio: dia(k), dataAceite: null });
    await poe('Cliente Fictício D1', { estado: 'novo', ...e(0), dono: null });
    for (let i = 0; i < 3; i++) await poe(`Cliente Fictício D2${i}`, { estado: 'visita_por_marcar', ...e(-2), dono: eu });
    await poe('Cliente Fictício D3', { estado: 'espera_cliente', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', ...e(-1), ...orc(81, 1000, -1), dono: eu });
    await poe('Cliente Fictício D4', { estado: 'espera_cliente', esperaDe: 'visita_por_marcar', esperaMotivo: 'pausa', falta: ['NIF'], ...e(-1), dono: eu });
    await poe('Cliente Fictício D5', { estado: 'espera_fornecedor', esperaDe: 'em_execucao', esperaMotivo: 'pausa', ...e(-1), dono: null });
    const fim_ = (k) => ({ dataFecho: dia(k), proximaAcao: null, dataProximaAcao: null });
    await poe('Cliente Fictício D6', { estado: 'perdido', motivo: 'Preço', ...e(-20), ...orc(82, 500, -18), ...fim_(-5) });
    await poe('Cliente Fictício D7', { estado: 'perdido', motivo: 'Preço', ...e(-200), ...fim_(-150) });
    await poe('Cliente Fictício D8', { estado: 'perdido', motivo: 'Prazo', ...e(-20), ...fim_(-3) });
    await poe('Cliente Fictício D9', { estado: 'em_execucao', ...e(-3), ...orc(83, 700, -10), dataAceite: dia(-2), dono: 'Outro Teste' });
    await p.reload(); await esperaPronto(p); await espera(300);
    const linhas = () => p.evaluate(() => [...document.querySelectorAll('#tabela tr.tb-r')].filter((x) => x.checkVisibility()).map((x) => x.querySelector('.tb-nome').textContent.trim()).sort());
    const abrir = async () => { await vista(p, 'painel'); await p.evaluate(() => { document.querySelectorAll('#v-painel details').forEach((d) => { d.open = true; }); }); await espera(250); };
    // As barras: [rótulo, número, linhas que a página abriu].
    const barras = async (caixa) => { await abrir(); return p.evaluate((c) => [...document.querySelectorAll(c + ' .bar:not([disabled])')].map((b) => [b.querySelector('.bl').firstChild.textContent, parseInt(b.querySelector('.bn').textContent, 10)]), caixa); };
    for (const [caixa, nome, min] of [['#pnCarga', 'Carga por dono', 3], ['#donos', 'Por dono', 3], ['#pnPerdas', 'Motivos de perda', 2], ['#valor', 'Motivos da perda, 90 dias', 2], ['#fila', 'Fila por estado', 4]]) {
      const bs = await barras(caixa);
      ok(bs.length >= min, `D: (preparação) «${nome}» tem barras`, bs);
      if (caixa === '#fila') { await p.locator('#fila').scrollIntoViewIfNeeded(); await foto(p, 'D-fila'); }
      if (caixa === '#pnCarga' || caixa === '#donos') ok(bs.some((b) => b[0] === 'Sem dono' && b[1] >= 1), `D: (preparação) «${nome}» tem «Sem dono»`, bs);
      for (const [rot, k] of bs) {
        await abrir(); await p.locator(`${caixa} .bar`).filter({ has: p.locator('.bl', { hasText: rot }) }).first().click(); await espera(350);
        const l = await linhas();
        ok(l.length === k, `D: «${nome}», a barra «${rot}» diz ${k} e abre ${k}`, [k, l.length, l.slice(0, 12)]);
      }
    }
    await abrir(); await p.locator('#pnCarga .bar', { hasText: 'Sem dono' }).click(); await espera(350); await foto(p, 'D-sem-dono');
    const semDono = await linhas();
    ok(semDono.includes('Cliente Fictício D1') && !semDono.includes('Cliente Fictício D5') && !semDono.some((x) => /D2|D3|D4/.test(x)), 'D: «Sem dono» abre só os que não têm dono e estão com a MDM', semDono);
    // Os mosaicos do resumo do mês.
    await abrir();
    const ts = await p.evaluate(() => [...document.querySelectorAll('#kpis .kpi')].map((b) => [b.querySelector('.k-l').textContent, b.querySelector('.k-v').textContent, b.querySelector('.k-s').textContent]));
    ok(ts.length === 8, 'D: (preparação) os oito mosaicos', ts);
    for (const [rot, v, sub] of ts) {
      const k = rot === 'Taxa de aceitação' ? (sub.match(/\d+/g) || [0]).reduce((t, x) => t + Number(x), 0) : parseInt(v, 10);
      await abrir(); await p.locator('#kpis .kpi', { hasText: rot }).click(); await espera(350);
      const l = await linhas();
      ok(l.length === k, `D: o mosaico «${rot}» diz ${k} e abre ${k}`, [k, sub, l.length, l.slice(0, 12)]);
    }
    // «Previsão em aberto» soma todos os abertos: abre-os todos, sem o filtro que lá estava.
    await abrir(); await p.locator('#kpis .kpi', { hasText: 'Vencem hoje' }).click(); await espera(300);
    await abrir(); await p.locator('#dash button.dw-num').click(); await espera(400);
    const ab = (await bd.json(`select count(*)::int k from pedidos where dados->>'estado' not in ('resolvido', 'perdido')`))[0].k;
    ok((await linhas()).length === ab, 'D: «Previsão em aberto» abre os pedidos que soma', [ab, (await linhas()).length]);
    // Os 12 passos: o número grande conta também os que esperam o cliente ou o fornecedor.
    await abrir();
    const ps = await p.evaluate(() => [...document.querySelectorAll('#pnPassos button:not([disabled])')].map((b) => [b.querySelector('.pt').textContent, Number(b.querySelector('.pv').textContent)]));
    ok(ps.some((x) => x[0] === 'Seguimento' && x[1] > 0), 'D: (preparação) há pedidos em seguimento', ps);
    for (const [rot, k] of ps) {
      await abrir(); await p.locator('#pnPassos button').filter({ has: p.locator('.pt', { hasText: rot }) }).first().click(); await espera(250);
      const c = await p.locator('#pnFila button.lp').count(); if (rot === 'Cobrar') await foto(p, 'D-passo');
      ok(c === k, `D: o passo «${rot}» diz ${k} e mostra ${k}`, [k, c, (await texto(p, '#pnFila')).slice(0, 300)]);
      await p.locator('#pnFilaModo').click();
    }
  });

  // ---------- E. Os ficheiros para o Excel ----------
  await parte('E', async () => {
    const mau = await poe('=1+1; Fictício "Aspas", Lda', { estado: 'faturado', ...FAT('FT TESTE/99', 1234.5, { dataFatura: '2028-02-01' }), notas: 'Linha 1\nLinha 2; com ponto e vírgula', contacto: '+351 900 000 098', localidade: '@casa', dataPedido: '2028-01-31', folha: folha(`5/${ANO}`, 1234.5) });
    await poe('Cliente Fictício Hífen', { estado: 'novo', notas: '-2 máquinas', contacto: '+351900000097', dono: '+Teste' });
    await bd.sql(`insert into public.clientes (id, dados) values ('cliente ficticio hifen', ${js({ nome: 'Cliente Fictício Hífen', telefone: '+351 900 000 097', nif: '509999990', proximoContacto: '2028-04-02', notas: '=SOMA(A1:A9)' })}) on conflict (id) do update set dados = excluded.dados`);
    await p.reload(); await esperaPronto(p); await vista(p, 'prazos'); await p.waitForSelector('#export button');
    const a = await descarrega(p, p.locator('#export button', { hasText: 'Exportar CSV' })), b = await descarrega(p, p.locator('#export button', { hasText: 'Exportar clientes' }));
    await vista(p, 'contactos'); const c = await descarrega(p, p.locator('#btnCliCSV'));
    if (process.env.MDM_CAPTURAS) { fs.writeFileSync(`${process.env.MDM_CAPTURAS}/pedidos.csv`, a.bruto); fs.writeFileSync(`${process.env.MDM_CAPTURAS}/clientes.csv`, b.bruto); }
    for (const [nome, x] of [['pedidos', a], ['clientes', b], ['clientes, dos Contactos', c]]) {
      const ls = leCsv(x.bruto), larg = ls[0].length;
      ok(x.bruto.charCodeAt(0) === 0xfeff && larg > 15 && ls.every((l) => l.length === larg), `E: ${nome}: abre em colunas (marca UTF-8 e ponto e vírgula)`, [x.bruto.charCodeAt(0), larg, ls.find((l) => l.length !== larg)]);
      const formula = ls.flat().filter((z) => /^[=+@\t\r]/.test(z) || /^-(?!\d+(,\d+)?%?$)/.test(z));
      ok(!formula.length, `E: ${nome}: nenhum texto começa por =, +, - ou @`, formula);
      ok(!ls.flat().some((z) => /^\d{4}-\d{2}-\d{2}$/.test(z)) && ls.flat().some((z) => /^\d{2}\/\d{2}\/20\d{2}$/.test(z)), `E: ${nome}: as datas leem-se dia/mês/ano`, ls.flat().filter((z) => /^\d{4}-\d{2}-\d{2}$/.test(z)).slice(0, 5));
    }
    const xs = comNomes(leCsv(a.bruto)), l = xs.find((x) => x.Pedido === mau) || {};
    ok(/=1\+1; Fictício "Aspas", Lda$/.test(l.Cliente) && l['Data da fatura'] === '01/02/2028' && l['Data do pedido'] === '31/01/2028' && l['Valor da fatura s/IVA'] === '1234,50' && l['Total da fatura c/IVA'] === '1518,44' && /Linha 2; com ponto/.test(l.Notas), 'E: o ponto e vírgula, as aspas e as linhas de dentro ficam na célula certa', l);
    ok(l.Contacto === '(+351) 900 000 098' && (xs.find((x) => x.Cliente === 'Cliente Fictício Hífen') || {}).Contacto === '(+351) 900000097', 'E: os telefones com + continuam a ler-se', [l.Contacto, (xs.find((x) => x.Cliente === 'Cliente Fictício Hífen') || {}).Contacto]);
    ok(l['Folha de obra'] === `'5/${ANO}`, 'E: uma folha «5/2028» não vira a data «maio de 2028»', l['Folha de obra']);
    const y = comNomes(leCsv(b.bruto)).find((x) => x.Cliente === 'Cliente Fictício Hífen') || {};
    ok(y['Próximo contacto'] === '02/04/2028' && /=SOMA/.test(y.Notas) && y.NIF === '509999990', 'E: a ficha do cliente também', y);
    const nota = await p.$eval('#export .note', (x) => x.textContent);
    ok(/em colunas no Excel/.test(nota) && !/vírgula/.test(nota), 'E: o texto das Definições diz como abre', nota);
  });

  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
  await fim();
} catch (e) { await rebentou(e); }
