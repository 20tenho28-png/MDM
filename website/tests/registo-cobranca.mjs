/* A cobrança e os lembretes por enviar acompanham o pedido (terceira revisão do escritório, 28/12/2026). Só dados inventados.
   2. A data do pagamento escrita em «Dados do pedido» fecha o pedido como «Pagamento recebido», com «Desfazer», e a base de dados
      nunca prepara nem deixa por enviar um lembrete de uma fatura com data de pagamento, venha a data por onde vier.
   3. Um rascunho por enviar segue os dados do pedido (fatura, data, valor, taxa, orçamento, nomes). O que alguém editou à mão
      fica como está e a página avisa; o que já foi enviado nunca muda.
   7. «Desfazer» deixa os lembretes como estavam. Reabrir e faturar outra vez começa uma cobrança nova, com o aviso ao Admin.
   8. Vários «Enviar» seguidos ficam todos à espera de resposta, também depois de mudar de separador e de recarregar.
   O relógio da página e o do motor estão fixos em 28/12/2026.
   Uso: node website/tests/registo-cobranca.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, CONTAS, ok, bd, fim, rebentou, stub } from './registo/comum.mjs';

const QUANDO = '2026-12-28T10:00:00Z', HOJE = '2026-12-28';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const js = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const dados = async (id) => (await bd.json(`select dados from pedidos where id = '${id}'`))[0].dados;
const limpo = (t) => String(t == null ? '' : t).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const foto = async (p, n) => { if (process.env.MDM_CAPTURAS) await p.screenshot({ path: `${process.env.MDM_CAPTURAS}/${n}.png` }); };
// A hora do motor na base de dados (seg_agora), sempre um pouco antes da da página.
const relogioBd = (ts) => bd.sql(`alter database registo set mdm.agora = '${ts}'`);
const motor = async (dia) => { await relogioBd(dia + 'T09:30:00Z'); await bd.sql(`select public.seg_diario('${dia}')`); };
const segs = (id, seq) => bd.json(`select id, sequencia, ciclo, numero, estado, rascunho, assunto, resultado, fecho, devido_em, ancora, fechado_em is null as aberto from seguimentos where pedido_id = '${id}'${seq ? ` and sequencia = '${seq}'` : ''} order by id`);
const porEnviar = async (id) => (await segs(id)).filter((x) => x.estado === 'pendente' && x.aberto);
const muda = (id, o) => bd.sql(`update public.pedidos set dados = dados || ${js(o)}, versao = versao + 1, atualizado = now(), atualizado_por = '${CONTAS.chefe.email}' where id = '${id}'`);
// Como uma pessoa com sessão, pela mesma função que a página chama.
const comoConta = (conta, q) => bd.sql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"email":"${conta.email}","role":"authenticated"}', true); ${q}; commit;`);

let nn = 800;
async function poe(nome, extra) {
  const id = `PED0${nn--}_2026`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${js({ cliente: nome, contacto: '912 000 009', esperaDe: null, esperaMotivo: null, contactoNome: null, canal: 'whatsapp', ...extra })}, 1, now(), atualizado_por from public.pedidos where id like 'PED0002_%'`);
  return id;
}
const fatura = (n, extra) => ({ estado: 'faturado', fatura: 'FT 2600/' + n, dataFatura: '2026-11-27', entrouNoEstado: '2026-11-27T12:00:00.000Z', valorFatura: 1000, faturaIva: 23, faturaTotal: 1230, ...extra });
const orcamento = (n, extra) => ({ estado: 'espera_cliente', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', num: `ORC00${n}_2026`, seq: n, ano: 2026, valor: 1500, dataEnvio: '2026-12-23', enviadoPorOnde: 'whatsapp', enviadoPor: 'Escritório Teste', entrouNoEstado: '2026-12-23T12:00:00.000Z', ...extra });
const relatorio = (id, dia) => ({ id, grupo: id, num: '', pag: '1', de: '1', dataInicio: dia, tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', contacto: '900 000 009', tipo: {}, tipoOutro: '',
  linhas: [{ desc: 'Trabalho de teste', tec: 'Técnico Teste', data: dia, ini: '09:00', fim: '11:00' }], horasNormais: '', horasExtras: '', materiais: [], obs: ['Trabalho de teste feito'], taxaSim: true, taxaNao: false, concluidaSim: true, concluidaNao: false,
  assTec: PNG, assCli: PNG, cliNome: 'Contacto', cliObs: [''], descricao: '', equip: [], guardadoEm: dia + 'T10:00:00.000Z' });

async function sessao(conta = CONTAS.escritorio, ecra = { largura: 1366, altura: 768 }) {
  const ctx = await aparelho(ecra);
  await ctx.clock.setFixedTime(new Date(QUANDO));
  await ctx.addInitScript(() => { window.__abriu = []; window.open = (u) => { window.__abriu.push(u); return { opener: null }; }; });
  const p = await abre(ctx);
  p.setDefaultTimeout(8000);
  p.on('dialog', (d) => { d.accept().catch(() => {}); });
  await entra(p, conta); await esperaPronto(p); await espera(300);
  return p;
}
const fecha = async (p) => { for (const b of ['#folhaFechar', '#riFechar']) if (await p.isVisible(b)) { await p.click(b); await espera(150); } for (let i = 0; i < 4 && await p.isVisible('#sheetWrap'); i++) { await p.click('#btnClose'); await espera(150); } };
const rele = async (p) => { const antes = stub.registo.length; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await ateQue(() => stub.registo.slice(antes).some((r) => r.caminho.startsWith('/rest/v1/v_dias_pagamento')), 4000); await espera(300); };
const vai = async (p, id) => { await fecha(p); await rele(p); await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForFunction((x) => document.getElementById('sheetSub').textContent.includes(x) && !!document.querySelector('#sheetBody .ficha-topo'), id); await espera(250); };
const toast = async (p) => limpo(await p.innerText('#toast').catch(() => ''));
const ficha = async (p) => limpo(await p.innerText('#sheetBody'));
const abreDados = async (p, sel) => { if (!await p.isVisible(sel)) await p.click('#sheetBody details.dados > summary'); await p.waitForSelector(sel, { state: 'visible' }); await espera(200); };
const guardaDados = async (p) => { await p.locator('#sheetBody button', { hasText: 'Guardar dados' }).click(); };
const desfaz = async (p) => { await p.locator('#toast button', { hasText: 'Desfazer' }).click(); };
const mensagem = async (p) => limpo(decodeURIComponent(await p.evaluate(() => window.__abriu.pop() || '')));
const estado = (id, e) => ateQue(async () => (await dados(id)).estado === e, 5000);
const hoje = async (p) => { await fecha(p); await p.evaluate(() => { location.hash = '#hoje'; }); await espera(500); };
const linhaHoje = (p, nome) => p.locator('#hjEnv .hj-l', { hasText: nome });

// Cada parte corre até ao fim mesmo que outra pare a meio.
const parte = async (nome, fn) => { try { await fn(); } catch (e) { ok(false, `${nome}: parou a meio`, String(e && e.stack || e).split('\n').filter((l) => /Error|exceeded|waiting|registo-cobranca/.test(l)).slice(0, 4)); } };

try {
  await prepara('registo-cobranca');
  stub.validade = 6 * 366 * 86400;
  await relogioBd(HOJE + 'T09:30:00Z');
  await bd.sql(`update public.config set valor = valor || '{"chefe":"Chefe Teste"}' where chave = 'seguimentos'`);

  const p = await sessao();
  let d, r;

  // ---------- 2. Quem já pagou não recebe cobranças ----------
  await parte('2', async () => {
  const pagou = await poe('Cliente Fictício Pagou', fatura(10)), pagouCedo = await poe('Cliente Fictício Pagou Cedo', fatura(12, { dataFatura: '2026-12-14', entrouNoEstado: '2026-12-14T12:00:00.000Z' }));
  await motor(HOJE);
  const antesPagar = (await segs(pagou, 'D')).map(({ id, ...x }) => x);
  ok(antesPagar.length === 2 && antesPagar[1].estado === 'pendente', '2: o lembrete dos 30 dias está preparado', antesPagar);
  await vai(p, pagou); await abreDados(p, '#d-pag-texto');
  await p.fill('#d-pag-texto', '27/12/2026'); await p.press('#d-pag-texto', 'Tab'); await p.fill('#d-notas', 'Pagou por transferência'); await guardaDados(p);
  ok(await estado(pagou, 'resolvido'), '2: a data do pagamento em «Dados do pedido» fecha o pedido', (await dados(pagou)).estado);
  await espera(500); d = await dados(pagou);
  ok(d.dataPagamento === '2026-12-27' && d.motivo === 'Pago' && d.dataFecho === HOJE && d.proximaAcao === null && d.dataProximaAcao === null, '2: com a data escrita, o motivo e o fecho do passo «Pagamento recebido»', { p: d.dataPagamento, m: d.motivo, f: d.dataFecho, a: d.proximaAcao });
  ok(d.historico.some((x) => /^Faturado.* → Resolvido \(Pago\)/.test(x.texto)) && d.notas === 'Pagou por transferência', '2: fica no histórico, e o resto do que se escreveu também se guardou', d.historico.slice(-2));
  ok(/Resolvido/.test(await toast(p)) && /pagamento/i.test(await toast(p)) && /Desfazer/.test(await toast(p)), '2: o aviso diz que o pedido fechou e dá «Desfazer»', await toast(p));
  await foto(p, 'cobranca-2-pago');
  ok((await porEnviar(pagou)).length === 0, '2: e o lembrete já não está por enviar', await porEnviar(pagou));
  await desfaz(p); ok(await estado(pagou, 'faturado'), '2: «Desfazer» volta a Faturado'); await espera(400); d = await dados(pagou);
  ok(!d.dataPagamento && !d.motivo && !d.dataFecho && d.notas === 'Pagou por transferência', '2: sem a data do pagamento, e com o resto que se escreveu', { p: d.dataPagamento, m: d.motivo, n: d.notas });
  ok(JSON.stringify((await segs(pagou, 'D')).map(({ id, ...x }) => x)) === JSON.stringify(antesPagar), '2: e com o lembrete como estava antes', await segs(pagou, 'D'));
  // Um erro no meio do formulário continua a não gravar nada.
  await vai(p, pagou); await abreDados(p, '#d-pag-texto'); await p.fill('#d-cliente', ''); await p.fill('#d-pag-texto', '27/12/2026'); await p.press('#d-pag-texto', 'Tab'); await guardaDados(p); await espera(400);
  ok((await dados(pagou)).estado === 'faturado' && /Falta o nome/.test(await p.innerText('#d-err')), '2: sem o nome do cliente não grava, e diz porquê');
  await p.fill('#d-cliente', 'Cliente Fictício Pagou'); await guardaDados(p); await estado(pagou, 'resolvido'); await espera(300);
  // Na base de dados, a data do pagamento chega, venha por onde vier (outra versão da página, a fila de um aparelho, à mão).
  const direto = await poe('Cliente Fictício Direto', fatura(13)); await motor(HOJE);
  ok((await porEnviar(direto)).length === 1, '2: há um lembrete por enviar');
  await muda(direto, { dataPagamento: HOJE }); await muda(pagouCedo, { dataPagamento: HOJE });
  ok((await porEnviar(direto)).length === 0 && !(await bd.json(`select 1 from v_seguimentos_hoje where pedido_id = '${direto}'`)).length, '2: escrita só a data, o lembrete deixa de estar por enviar', await porEnviar(direto));
  for (const dia of ['2027-01-13', '2027-01-28', '2027-02-12', '2027-03-15']) await motor(dia);
  ok((await porEnviar(direto)).length === 0 && (await porEnviar(pagouCedo)).length === 0 && !(await dados(direto)).cobrancaEscalada && !(await dados(pagouCedo)).cobrancaEscalada, '2: o motor não prepara outro nem passa a cobrança ao Admin', [await porEnviar(pagouCedo), (await dados(direto)).cobrancaEscalada]);
  await relogioBd(HOJE + 'T09:30:00Z'); await muda(direto, { dataPagamento: null });
  const voltou = await porEnviar(direto); ok(voltou.length === 1 && /FT 2600\/13/.test(voltou[0].rascunho), '2: tirada a data (era engano), o lembrete volta', voltou);
  // Correr o SQL outra vez fecha os que já lá estavam assim, sem mexer em nenhum pedido.
  await bd.sql(`alter table pedidos disable trigger pedidos_seguimentos; update pedidos set dados = dados || '{"dataPagamento":"${HOJE}"}' where id = '${direto}'; alter table pedidos enable trigger pedidos_seguimentos`);
  const pedidosAntes = await bd.sql(`select md5(string_agg(id || versao || dados::text, '|' order by id)) from pedidos`);
  for (const f of bd.SQL_PRODUCAO.filter((x) => /(seguimentos|agenda|agenda-provisoria|valores)\.sql$/.test(x))) bd.sqlFicheiro(f, 'registo');
  ok((await porEnviar(direto)).length === 0 && pedidosAntes === await bd.sql(`select md5(string_agg(id || versao || dados::text, '|' order by id)) from pedidos`), '2: correr o SQL outra vez fecha os lembretes de quem já pagou e não muda pedidos', await porEnviar(direto));

  });

  // ---------- 3. O rascunho por enviar segue o pedido ----------
  await parte('3', async () => {
  const lembra = await poe('Cliente Fictício Lembrete', fatura(20)), orc = await poe('Cliente Fictício Orçado', orcamento(90)), mao = await poe('Cliente Fictício À Mão', fatura(21)), sexta = await poe('Cliente Fictício Sessenta', fatura(22, { dataFatura: '2026-10-29', entrouNoEstado: '2026-10-29T12:00:00.000Z', contactoNome: 'Dona Inventada', canal: 'email', contacto: 'cliente@exemplo.invalid' }));
  await motor(HOJE);
  // O dos 60 dias leva os dias da fatura: põe-se já nesse passo, com os dois primeiros enviados.
  for (const n of [1, 2]) { await bd.sql(`update seguimentos set estado = 'enviado', enviado_em = '2026-12-${10 + n}T10:00:00Z', resultado = 'enviado' where pedido_id = '${sexta}' and numero = ${n}`); await motor(HOJE); }
  await vai(p, lembra); await abreDados(p, '#d-fat-n');
  await p.fill('#d-fat-n', 'FT 2600/23'); await p.fill('#d-fat-v', '100'); await p.fill('#d-cnome', 'Senhor Inventado'); await guardaDados(p);
  await ateQue(async () => (await dados(lembra)).valorFatura === 100); await espera(700);
  r = (await porEnviar(lembra))[0];
  ok(/^Olá Senhor Inventado, .*FT 2600\/23 de 27\/11\/2026, no valor de 123,00 € com IVA/.test(limpo(r.rascunho)), '3: corrigida a fatura, o valor e o nome, o lembrete leva os novos', r.rascunho);
  await p.locator('#sheetBody .sg button', { hasText: 'Enviar por WhatsApp' }).click(); const m = await mensagem(p);
  ok(/FT 2600\/23/.test(m) && /123,00 €/.test(m) && !/1 230/.test(m), '3: e é isso que a página abre, sem recarregar', m);
  await p.click('#envieiNao');
  await muda(orc, { valor: 1850, cliente: 'Cliente Fictício Novo Nome' }); r = (await porEnviar(orc))[0];
  ok(/^Olá Cliente Fictício Novo Nome, .*ORC0090_2026, no valor de 1 850,00 €/.test(limpo(r.rascunho)), '3: o do orçamento leva o valor e o nome corrigidos', r.rascunho);
  await muda(orc, { num: 'ORC0091_2026', seq: 91 }); r = (await porEnviar(orc))[0];
  ok(/ORC0091_2026/.test(r.rascunho), '3: e o número', r.rascunho);
  // Com os dias da fatura no texto, dias depois de preparado, e com o assunto do email.
  r = (await porEnviar(sexta))[0]; ok(r && r.numero === 3 && /há 60 dias/.test(r.rascunho) && /FT 2600\/22/.test(r.assunto), '3: o terceiro lembrete diz há quantos dias', r);
  await relogioBd('2026-12-30T09:30:00Z'); await muda(sexta, { fatura: 'FT 2600/24', faturaIva: 6, faturaTotal: 1060 }); r = (await porEnviar(sexta))[0];
  ok(/FT 2600\/24 .*1 060,00 € com IVA\) está por liquidar há 62 dias/.test(limpo(r.rascunho)) && /FT 2600\/24 .*62 dias/.test(r.assunto), '3: refeito dois dias depois, leva o número, a taxa, os dias e o assunto certos', [r.rascunho, r.assunto]);
  await relogioBd(HOJE + 'T09:30:00Z');
  const enviadosAntes = JSON.stringify((await segs(sexta)).filter((x) => x.estado === 'enviado').map((x) => [x.id, x.rascunho, x.assunto, x.resultado]));
  await muda(sexta, { contactoNome: 'Dona Fictícia' });
  ok(/^Olá Dona Fictícia/.test((await porEnviar(sexta))[0].rascunho) && JSON.stringify((await segs(sexta)).filter((x) => x.estado === 'enviado').map((x) => [x.id, x.rascunho, x.assunto, x.resultado])) === enviadosAntes, '3: o que já foi enviado não muda');
  // O que não conta para a mensagem não mexe nela.
  const igual = JSON.stringify(await segs(lembra)); await muda(lembra, { notas: 'Outra coisa', localidade: 'Lisboa' });
  ok(JSON.stringify(await segs(lembra)) === igual, '3: mudar as notas ou a morada não mexe no rascunho');
  // A data da fatura corrigida para mais tarde: o lembrete espera pelos 30 dias dela.
  const tarde = await poe('Cliente Fictício Data Trocada', fatura(25)); await motor(HOJE); await muda(tarde, { dataFatura: '2026-12-21' }); r = (await porEnviar(tarde))[0];
  ok(/de 21\/12\/2026/.test(r.rascunho) && r.devido_em === '2027-01-20' && !(await bd.json(`select 1 from v_seguimentos_hoje where pedido_id = '${tarde}'`)).length, '3: com a data da fatura corrigida, o lembrete leva a data nova e só vence 30 dias depois dela', r);
  // Editado à mão: fica como está, e a página avisa.
  const meu = 'Bom dia, falámos ontem ao telefone sobre a fatura FT 2600/21 de 1 230,00 €. Obrigado.';
  await vai(p, mao); await p.locator('#sheetBody .sg .mais-b, #sheetBody .sg button[aria-haspopup]').first().click(); await p.locator('.pop [role="menuitem"]', { hasText: 'Editar o texto' }).click(); await espera(200);
  await p.fill('#sg-texto', meu); await p.locator('#sheetBody .sg-ed button', { hasText: 'Guardar' }).click(); await ateQue(async () => (await porEnviar(mao))[0].rascunho === meu); await espera(400);
  const cartao = async () => limpo(await p.locator('#sheetBody .sg').first().innerText());
  ok(await ateQue(async () => !await p.isVisible('#sg-texto') && /falámos ontem/.test(await cartao()), 4000), '3: guardado o texto, a ficha mostra-o já', await cartao());
  ok(!/dados.*mudaram/i.test(await p.locator('#sheetBody .sg').first().innerText()), '3: editado à mão e sem mudanças no pedido, não há aviso');
  await abreDados(p, '#d-fat-v'); await p.fill('#d-fat-v', '500'); await guardaDados(p); await ateQue(async () => (await dados(mao)).valorFatura === 500); await espera(700);
  ok((await porEnviar(mao))[0].rascunho === meu, '3: o texto editado à mão fica como está', (await porEnviar(mao))[0].rascunho);
  ok(/dados.*mudaram/i.test(await p.locator('#sheetBody .sg').first().innerText()), '3: e a página avisa junto do texto que os dados mudaram depois', await p.locator('#sheetBody .sg').first().innerText());
  await foto(p, 'cobranca-3-aviso-ficha');
  await fecha(p); await p.evaluate(() => { location.hash = '#seguimentos'; }); await espera(500);
  ok(/dados.*mudaram/i.test(await p.locator('#sgHoje .sg', { hasText: 'À Mão' }).innerText()), '3: também em Seguimentos'); await foto(p, 'cobranca-3-aviso-seguimentos');
  await hoje(p); ok(/dados.*mudaram/i.test(await linhaHoje(p, 'À Mão').innerText()), '3: e em Hoje, ao pé do «Enviar»', await linhaHoje(p, 'À Mão').innerText()); await foto(p, 'cobranca-3-aviso-hoje');
  await vai(p, mao); await p.locator('#sheetBody .sg .mais-b, #sheetBody .sg button[aria-haspopup]').first().click(); await p.locator('.pop [role="menuitem"]', { hasText: 'Editar o texto' }).click(); await espera(200);
  await p.fill('#sg-texto', meu.replace('1 230,00', '615,00')); await p.locator('#sheetBody .sg-ed button', { hasText: 'Guardar' }).click(); await ateQue(async () => /615/.test((await porEnviar(mao))[0].rascunho)); await espera(500);
  ok(await ateQue(async () => /615,00/.test(await cartao()) && !/dados.*mudaram/i.test(await cartao()), 4000), '3: revisto o texto, o aviso sai', await cartao());
  // O técnico muda um nome num pedido com um lembrete do escritório: grava-se, e o texto do escritório acompanha.
  await comoConta(CONTAS.tecnico, `select public.guardar_pedido('${lembra}', (select dados from public.v_pedidos where id = '${lembra}') || '{"contactoNome":"Senhora Inventada"}', (select versao from public.v_pedidos where id = '${lembra}'), null)`);
  ok((await dados(lembra)).contactoNome === 'Senhora Inventada' && /^Olá Senhora Inventada/.test((await porEnviar(lembra))[0].rascunho), '3: o técnico muda o nome e o rascunho acompanha', (await porEnviar(lembra))[0].rascunho);
  let recusou = ''; try { await comoConta(CONTAS.tecnico, `select public.seg_editar(${(await porEnviar(lembra))[0].id}, 'outro texto')`); } catch (e) { recusou = e.message; }
  ok(/sem permissão/.test(recusou), '3: mas o texto da cobrança continua a não ser dele', recusou);

  });

  // ---------- 7. Desfazer deixa os lembretes como estavam; reabrir começa outra cobrança ----------
  await parte('7', async () => {
  const engano = await poe('Cliente Fictício Engano', fatura(61, { dataFatura: '2026-12-10', entrouNoEstado: '2026-12-10T12:00:00.000Z' })), recusa = await poe('Cliente Fictício Recusou', orcamento(70)), perde = await poe('Cliente Fictício Perdido', orcamento(71));
  await motor(HOJE);
  const estava = {}; for (const i of [engano, recusa, perde]) estava[i] = JSON.stringify(await segs(i));
  await vai(p, engano); await p.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto'); await espera(200); await p.click('#t-ok'); await estado(engano, 'resolvido'); await espera(300);
  await desfaz(p); await estado(engano, 'faturado'); await espera(500);
  ok(JSON.stringify(await segs(engano)) === estava[engano], '7: desfeito o pagamento, os lembretes estão como estavam', await segs(engano));
  for (const [i, botao, motivo] of [[recusa, 'Recusou', 'Preço'], [perde, 'Perdido', 'Sem resposta']]) {
    await vai(p, i); const b = p.locator('#sheetBody .passo-bar button', { hasText: botao }).first(); if (await b.count() && await b.isVisible()) await b.click(); else await maisDaFicha(p, botao);
    await p.waitForSelector('#t-motivo'); await espera(200); await p.selectOption('#t-motivo', motivo); await p.click('#t-ok'); await estado(i, 'perdido'); await espera(300);
    ok((await porEnviar(i)).length === 0, `7: com «${botao}» não fica nada por enviar`);
    await desfaz(p); await estado(i, 'espera_cliente'); await espera(500);
    ok(JSON.stringify(await segs(i)) === estava[i], `7: desfeito o «${botao}», os lembretes estão como estavam`, await segs(i));
  }
  await motor('2027-01-11');
  ok((await porEnviar(engano)).length === 1 && (await porEnviar(engano))[0].numero === 1, '7: e a cobrança desfeita segue o seu caminho aos 30 dias', await porEnviar(engano));
  await relogioBd(HOJE + 'T09:30:00Z');
  // Uma resposta do cliente continua a acabar os lembretes, mesmo que depois se desfaça outro passo.
  const falou = await poe('Cliente Fictício Falou', orcamento(72)); await muda(falou, { contactoCliente: '2026-12-28T09:00:00.000Z' });
  const voltaA = await dados(falou); await muda(falou, { estado: 'perdido', motivo: 'Preço', entrouNoEstado: '2026-12-28T09:31:00.000Z' }); await muda(falou, { estado: voltaA.estado, motivo: null, entrouNoEstado: voltaA.entrouNoEstado });
  ok((await segs(falou)).every((x) => !x.aberto) && (await segs(falou)).every((x) => x.fecho === 'respondeu'), '7: o que já tinha acabado por resposta do cliente não volta', await segs(falou));
  // O técnico também pode desfazer um passo num pedido com lembretes do escritório: eles voltam, e ele continua sem lhes mexer.
  const doTec = await poe('Cliente Fictício Técnico', orcamento(74)); await motor(HOJE); const antesTec = JSON.stringify(await segs(doTec));
  const gravaTec = (o) => comoConta(CONTAS.tecnico, `select public.guardar_pedido('${doTec}', (select dados from public.v_pedidos where id = '${doTec}') || ${js(o)}, (select versao from public.v_pedidos where id = '${doTec}'), null)`);
  await gravaTec({ estado: 'perdido', motivo: 'Preço', dataFecho: HOJE, entrouNoEstado: '2026-12-28T09:31:00.000Z' }); ok((await porEnviar(doTec)).length === 0, '7: o técnico dá o orçamento por recusado e os lembretes param');
  await gravaTec({ estado: 'espera_cliente', motivo: null, dataFecho: null, entrouNoEstado: '2026-12-23T12:00:00.000Z' }); ok(JSON.stringify(await segs(doTec)) === antesTec, '7: desfaz, e estão como estavam', await segs(doTec));
  // O que o motor deu por perdido por silêncio também não volta sozinho: esse reabre-se em «Reabrir», como sempre.
  const calado = await poe('Cliente Fictício Calado', orcamento(73)); await bd.sql(`update seguimentos set fechado_em = '${HOJE}T09:30:00Z', fecho = 'perdido' where pedido_id = '${calado}'`);
  await muda(calado, { estado: 'perdido', motivo: 'sem resposta (orçamento)', perdidoSilencio: { sequencia: 'C', ciclo: 1, em: HOJE } }); await muda(calado, { estado: 'espera_cliente', motivo: null });
  ok((await segs(calado)).every((x) => !x.aberto && x.fecho === 'perdido'), '7: nem o que se perdeu por silêncio', await segs(calado));

  });
  await parte('7, reabrir', async () => {
  // Uma cobrança que passou ao Admin, paga; o pedido reabre e fatura-se outra vez.
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":200,"ultimaFolhaAno":2026}') on conflict (chave) do update set valor = excluded.valor`);
  const atrasado = await poe('Cliente Fictício Atrasado', fatura(5, { dataFatura: '2026-10-20', entrouNoEstado: '2026-10-20T10:00:00.000Z', valorFatura: 300, faturaTotal: 369, prioridade: 'P3' }));
  await motor(HOJE); d = await dados(atrasado); ok(d.cobrancaEscalada === HOJE && d.prioridade === 'P1' && d.dono === 'Chefe Teste', '7: a primeira cobrança passou ao Admin', [d.cobrancaEscalada, d.prioridade, d.dono]);
  await vai(p, atrasado); await p.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto'); await espera(200); await p.click('#t-ok'); await estado(atrasado, 'resolvido'); await espera(300);
  await maisDaFicha(p, 'Reabrir: marcar visita'); await p.waitForSelector('#t-ok'); await espera(200); await p.click('#t-ok'); await estado(atrasado, 'visita_por_marcar'); await espera(300); d = await dados(atrasado);
  ok(!d.cobrancaEscalada && d.prioridade === 'P3', '7: reaberto, a cobrança antiga e a prioridade dela ficam para trás', [d.cobrancaEscalada, d.prioridade]);
  await muda(atrasado, { estado: 'por_faturar', ris: [relatorio('riZ', HOJE)], entregaTecnica: { ri: 'riZ', em: HOJE + 'T10:30:00.000Z' } });
  await vai(p, atrasado); await p.click('#btnPrincipal'); await p.waitForSelector('#riPrepararFolha:visible'); await p.click('#riPrepararFolha'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input'); await espera(200);
  await p.click('#mdFatura'); await p.waitForSelector('#t-fat-v'); await espera(300); await p.fill('#t-fat-n', 'FT 2600/60'); await p.fill('#t-fat-v', '200'); await p.click('#t-ok'); await estado(atrasado, 'faturado'); await espera(600);
  await vai(p, atrasado); ok(!/Cobrança em atraso/.test(await ficha(p)), '7: a fatura nova não nasce em atraso'); await foto(p, 'cobranca-7-fatura-nova');
  const novas = async () => (await segs(atrasado, 'D')).filter((x) => x.ciclo === 2);
  ok((await novas()).length === 1 && (await novas())[0].ancora === HOJE, '7: a cobrança nova conta da fatura nova', await novas());
  for (const [dia, n] of [['2027-01-27', 1], ['2027-02-11', 2], ['2027-02-26', 3]]) {
    await motor(dia); const x = (await porEnviar(atrasado))[0]; ok(x && x.ciclo === 2 && x.numero === n && /FT 2600\/60/.test(x.rascunho), `7: o ${n}.º lembrete da fatura nova sai a ${dia}`, x);
    if (x) await bd.sql(`update seguimentos set estado = 'enviado', enviado_em = '${dia}T10:00:00Z', resultado = 'enviado' where id = ${x.id}`);
  }
  await motor('2027-03-08'); d = await dados(atrasado);
  ok(d.cobrancaEscalada === '2027-03-08' && d.prioridade === 'P1' && /^Cobrança em atraso: fatura FT 2600\/60/.test(d.proximaAcao), '7: e aos 60 dias passa também ao Admin', [d.cobrancaEscalada, d.prioridade, d.proximaAcao]);
  });
  await relogioBd(HOJE + 'T09:30:00Z');

  // ---------- 8. Vários «Enviar» seguidos ----------
  await parte('8', async () => {
  const nomes = ['Lembra Um', 'Lembra Dois', 'Lembra Três', 'Lembra Quatro'], ids = {};
  for (const [i, n] of nomes.entries()) ids[n] = await poe('Cliente Fictício ' + n, fatura(80 + i, { contacto: `912 000 08${i}` }));
  await motor(HOJE); await fecha(p); await rele(p);
  const estadoDe = async (n) => (await segs(ids[n], 'D')).find((x) => x.numero === 1).estado;
  const chamadas = () => stub.registo.filter((x) => x.caminho.startsWith('/rest/v1/rpc/seg_enviar')).length, antes8 = chamadas();
  await p.evaluate(() => { location.hash = '#seguimentos'; }); await espera(500);
  for (const n of nomes) {
    await p.locator('#sgHoje .sg', { hasText: 'Cliente Fictício ' + n }).locator('button', { hasText: 'Enviar' }).click(); await espera(150);
    ok(limpo(await p.innerText('#envieiTxt')).includes('Cliente Fictício ' + n), `8: depois de «Enviar» pergunta por ${n}`, await p.innerText('#envieiTxt'));
  }
  const barra = async () => await p.isVisible('#enviei') ? limpo(await p.innerText('#enviei')) : '';
  const pergunta = async () => limpo(await p.innerText('#envieiTxt'));
  // Responde ao que está escrito na pergunta de cima e devolve o nome que lá estava.
  const responde = async (botao) => { const t = await pergunta(), n = nomes.find((x) => t.includes(x)); await p.click(botao); await ateQue(async () => !(await barra()).includes(n), 4000); await espera(300); return n; };
  let dito = await barra(); ok(nomes.every((n) => dito.includes('Cliente Fictício ' + n)), '8: os quatro ficam à espera de resposta, em lista', dito); await foto(p, 'cobranca-8-lista');
  ok(chamadas() === antes8, '8: até lá a aplicação não marca nada como enviado');
  // Mudar de separador e recarregar: nada se perde.
  await p.evaluate(() => { location.hash = '#gerir'; }); await espera(400); dito = await barra(); ok(nomes.every((n) => dito.includes(n)), '8: noutro separador continuam lá', dito);
  await p.reload(); await esperaPronto(p); await espera(700); dito = await barra(); ok(nomes.every((n) => dito.includes(n)), '8: depois de recarregar também', dito);
  ok(chamadas() === antes8, '8: e recarregar não responde por ninguém');
  const sim = await responde('#envieiSim'); ok(await ateQue(async () => await estadoDe(sim) === 'enviado', 3000), `8: «Sim» marca o que está escrito (${sim})`, await estadoDe(sim));
  ok((await Promise.all(nomes.filter((n) => n !== sim).map(estadoDe))).every((e) => e === 'pendente'), '8: e só esse');
  await foto(p, 'cobranca-8-aviso');
  const nao = await responde('#envieiNao'); ok(nao !== sim && await estadoDe(nao) === 'pendente', `8: «Ainda não» deixa por enviar o que está escrito (${nao})`, await estadoDe(nao));
  // Os outros respondem-se na própria linha, pela ordem que se quiser.
  const resta = nomes.filter((n) => n !== sim && n !== nao), topo = await pergunta(), baixo = resta.find((n) => !topo.includes(n));
  await p.locator('#enviei .enviei-l', { hasText: baixo }).locator('button', { hasText: 'Sim' }).click(); await ateQue(async () => await estadoDe(baixo) === 'enviado', 3000); await espera(600);
  ok(await estadoDe(baixo) === 'enviado' && (await pergunta()).includes(resta.find((n) => n !== baixo)), `8: responde-se a qualquer um da lista (${baixo})`, await barra());
  // Um que outra pessoa marcou entretanto sai da lista; o último responde-se sem rede e grava-se quando ela volta.
  const ultimo = resta.find((n) => n !== baixo);
  await p.context().setOffline(true); await espera(200); await p.click('#envieiSim'); await espera(400);
  ok(await barra() === '' && await estadoDe(ultimo) === 'pendente', '8: sem rede, o «Sim» fica guardado neste aparelho', await barra());
  await p.context().setOffline(false); ok(await ateQue(async () => await estadoDe(ultimo) === 'enviado', 8000), '8: e grava-se quando a rede volta', await estadoDe(ultimo)); await espera(600);
  await p.evaluate(() => { location.hash = '#seguimentos'; }); await espera(400);
  await p.locator('#sgHoje .sg', { hasText: 'Cliente Fictício ' + nao }).locator('button', { hasText: 'Enviar' }).click(); await espera(200); ok((await barra()).includes(nao), '8: o que ficou por enviar pode voltar a enviar-se');
  await comoConta(CONTAS.chefe, `select public.seg_enviar(${(await porEnviar(ids[nao]))[0].id})`); await rele(p); await espera(400);
  ok(await barra() === '', '8: a pergunta sai quando outra pessoa já o marcou', await barra());
  });
  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
} catch (e) { rebentou(e); } finally { await fim(); }
