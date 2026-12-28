/* Registo: papéis (supabase/papeis.sql). O técnico não vê na página nem recebe da base de dados o que lhe é negado.
   Página (Chromium, Postgres local com os SQL de produção e dados inventados):
   - o escritório (com o modo simples desligado, para ver a barra toda) tem Números em Hoje, «A contactar» e
     Faturação em Clientes, e Definições na barra;
   - o técnico entra com a classe «tecnico» no documento; Hoje sem Números, Clientes sem «A contactar» nem Faturação,
     Definições e «A contactar» fora da barra; os endereços #faturacao e #painel não abrem essas vistas;
   - a leitura da faturação que a página do técnico faz ao entrar volta vazia da base de dados (RLS), não por a página a
     esconder.
   Base de dados (pedidos feitos de dentro da página, com a sessão de cada um, pelo stub do Supabase):
   - faturação: o escritório lê o mês da semente, o técnico recebe uma lista vazia;
   - config: o técnico não lê «objetivos»; não cria nem muda chaves (insert recusado com 403 e a mensagem da RLS, update
     sem efeito), nem o contador «orcamento_numero» (decisão do dono de 06/12/2026: o técnico já não orçamenta;
     o resto dessa decisão está em registo-papeis-tecnico.mjs);
   - orcamento_calculo (orcamento-calculo.sql): o técnico não lê nem escreve;
   - a mesma recusa diretamente no Postgres, com as claims do técnico e o papel authenticated (sem BYPASSRLS).
   Faturação (AGENTES.md, secção 6: «O técnico não vê custos, margens, faturação nem definições»), com o escritório
   como prova de que o resto fica como estava:
   - Dados do pedido sem n.º, data, valor da fatura nem data do pagamento; o histórico, o cartão da folha e a atividade
     sem «X € a debitar» (nem com os preços de venda postos); sem «Fatura emitida», «Pagamento recebido»,
     «Lembrei o pagamento» nem «Perdido» num pedido por faturar ou faturado, nem no menu «Passo» da Tabela, nem como
     destino do arrastar no Quadro; a folha faturada aparece-lhe como «Concluída» e ele não a muda;
   - a procura não encontra pelo n.º da fatura; Quadro sem o passo «Faturados» do funil nem os avisos de cobrança;
     Contactos sem as colunas «Faturado 12 meses», «Por cobrar» e «Última fatura»; Seguimentos sem «Da fatura ao pagamento»;
   - o motor de seguimentos (seg_diario) escreve a cobrança no pedido: o técnico não lê a ação, as notas, o alerta nem o n.º
     da fatura (pedido, lista, Tabela, Quadro, atividade, procura); sem «Perdido» no pedido em pausa que vinha de «Por faturar»;
     Contactos sem as situações de faturação, sem as colunas no CSV nem os mosaicos Faturas e Por cobrar na ficha; um técnico
     escolhido chefe vê os números do dono em Hoje sem «Previsão em aberto», «Faturado no mês» nem «Por pagar +60 dias»;
   - «Mudar ação» (pedido e tablet) do técnico mostra «Com o escritório» e, mudando só a data, não grava esse texto por cima da
     ação do motor; num pedido faturado não tem os botões dos seguimentos (cobrança ativa ou fechada); num pedido resolvido
     não lê «Pago» nem a data do fecho (cartão, histórico, lista) e não o reabre; o ✕ da lista só fica ativo com «Perdido»;
     numa pausa à espera do fornecedor vinda de «Por faturar» continua a ter «Perguntei ao fornecedor»; no mesmo aparelho,
     sem recarregar, o escritório que entra depois do técnico tem outra vez todas as situações do filtro de Contactos.
   Uso: node website/tests/registo-papeis.mjs (ou website/tests/registo/correr.sh). */
import { readFileSync } from 'node:fs';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, ANO, PED, maisDaFicha } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

// Um pedido REST feito de dentro da página, com a sessão que o supabase-js guardou (passa pelo stub, como a app).
async function api(page, metodo, caminho, corpo) {
  return page.evaluate(async ({ metodo, caminho, corpo, host }) => {
    const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x));
    const s = JSON.parse(localStorage.getItem(k));
    const r = await fetch(`https://${host}${caminho}`, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { apikey: 'chave-publica', authorization: 'Bearer ' + s.access_token, 'content-type': 'application/json', prefer: 'return=representation' } });
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch (e) { j = t; }
    return { status: r.status, corpo: j };
  }, { metodo, caminho, corpo, host: SUPABASE_HOST });
}
async function entrar(conta, simples = true) {
  const ctx = await aparelho({ antes: simples ? undefined : () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
const pedido = async (id) => (await bd.json(`select id, versao, dados from pedidos where id = '${id}'`))[0] || null;
const visivel = (page, sel) => page.$eval(sel, (b) => !b.hidden && getComputedStyle(b).display !== 'none').catch(() => false);
async function subnav(page, rail) {
  await page.click(rail); await espera(200);
  return page.$$eval('#subnav button', (xs) => xs.filter((x) => !x.hidden && getComputedStyle(x).display !== 'none').map((x) => x.textContent.trim()));
}

try {
  await prepara('registo-papeis');

  // 1. O escritório vê tudo.
  const E = await entrar(CONTAS.escritorio, false);
  ok(!(await E.page.evaluate(() => document.documentElement.classList.contains('tecnico'))), '1: o escritório não tem a classe «tecnico»');
  ok((await subnav(E.page, '#rail-hoje')).includes('Números'), '1: o escritório tem Números em Hoje');
  const cliE = await subnav(E.page, '#rail-clientes');
  ok(cliE.includes('Faturação') && cliE.includes('A contactar'), '1: o escritório tem Faturação e «A contactar» em Clientes', cliE);
  ok(await visivel(E.page, '#rail-prazos'), '1: o escritório tem Definições na barra');
  let r = await api(E.page, 'GET', '/rest/v1/faturacao?select=mes');
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 1, '1: o escritório lê a faturação da semente', r);
  r = await api(E.page, 'GET', '/rest/v1/config?select=chave&chave=eq.objetivos');
  ok(r.status === 200 && r.corpo.length === 1, '1: o escritório lê os objetivos', r);

  // 2. O técnico, na página.
  stub.limpa();
  const T = await entrar(CONTAS.tecnico, false);
  // O nome aparece antes de as leituras acabarem: com a máquina ocupada, a da faturação ainda não tinha chegado.
  await ateQue(() => stub.registo.some((x) => x.email === CONTAS.tecnico.email && x.caminho.startsWith('/rest/v1/faturacao')));
  const leituraFat = stub.registo.filter((x) => x.email === CONTAS.tecnico.email && x.caminho.startsWith('/rest/v1/faturacao'));
  ok(leituraFat.length > 0 && leituraFat.every((x) => x.status === 200 && x.linhas === 0), '2: a leitura da faturação da página do técnico volta vazia da base de dados', leituraFat);
  ok(await T.page.evaluate(() => document.documentElement.classList.contains('tecnico')), '2: o técnico tem a classe «tecnico»');
  const hojeT = await subnav(T.page, '#rail-hoje');
  ok(!hojeT.includes('Números'), '2: Hoje sem Números para o técnico', hojeT);
  const cliT = await subnav(T.page, '#rail-clientes');
  ok(!cliT.includes('Faturação') && !cliT.includes('A contactar'), '2: Clientes sem Faturação nem «A contactar» para o técnico', cliT);
  ok(!(await visivel(T.page, '#rail-prazos')) && !(await visivel(T.page, '#rail-contactar')), '2: Definições e «A contactar» fora da barra do técnico');
  for (const v of ['faturacao', 'painel', 'prazos']) {
    await T.page.evaluate((h) => { location.hash = '#' + h; }, v);
    await espera(300);
    ok(await T.page.$eval('#v-' + v, (x) => x.hidden), `2: o endereço #${v} não abre essa vista ao técnico`);
  }

  // 3. O técnico, na base de dados (pela página e pelo stub).
  r = await api(T.page, 'GET', '/rest/v1/faturacao?select=mes,dados');
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, '3: a base de dados não dá a faturação ao técnico (lista vazia)', r);
  r = await api(T.page, 'GET', '/rest/v1/config?select=chave');
  const chaves = (r.corpo || []).map((x) => x.chave);
  ok(r.status === 200 && chaves.includes('probabilidades') && !chaves.includes('objetivos'), '3: o técnico lê a config sem os objetivos', chaves);
  r = await api(T.page, 'POST', '/rest/v1/config', { chave: 'prazos', valor: { teste: 1 } });
  ok(r.status === 403 && /row-level security/.test((r.corpo && r.corpo.message) || ''), '3: o técnico não cria chaves em config (403, RLS)', r);
  r = await api(T.page, 'PATCH', '/rest/v1/config?chave=eq.probabilidades', { valor: { novo: 99 } });
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, '3: o técnico não muda chaves de config (nenhuma linha mudada)', r);
  const prob = await bd.json(`select valor from config where chave = 'probabilidades'`);
  ok(JSON.stringify(prob[0].valor) === '{}', '3: a chave ficou como estava', prob);
  r = await api(T.page, 'POST', '/rest/v1/config', { chave: 'orcamento_numero', valor: { ano: ANO, n: 1 } });
  ok(r.status === 403 && /row-level security/.test((r.corpo && r.corpo.message) || ''), '3: o técnico não cria o contador orcamento_numero (403, RLS)', r);
  r = await api(T.page, 'GET', '/rest/v1/orcamento_calculo?select=pedido_id');
  ok(r.status === 200 && r.corpo.length === 0, '3: orcamento_calculo vazio para o técnico', r);
  r = await api(T.page, 'POST', '/rest/v1/orcamento_calculo', { pedido_id: PED(3), dados: { teste: 1 } });
  ok(r.status === 403, '3: o técnico não escreve em orcamento_calculo', r);
  r = await api(E.page, 'POST', '/rest/v1/orcamento_calculo', { pedido_id: PED(3), dados: { teste: 1 } });
  ok(r.status === 201, '3: o escritório escreve em orcamento_calculo', r);
  // Pela vista sem valores (valores.sql); a tabela, que os tem, fica-lhe fechada (registo-valores.mjs).
  r = await api(T.page, 'GET', '/rest/v1/v_pedidos?select=id');
  ok(r.status === 200 && r.corpo.length === 6, '3: o técnico lê os pedidos (precisa deles na rua)', r.corpo && r.corpo.length);
  r = await api(T.page, 'GET', '/rest/v1/pedidos?select=id');
  ok(r.status === 200 && r.corpo.length === 0, '3: o técnico não lê a tabela dos pedidos, que tem os valores', r.corpo && r.corpo.length);

  // 4. Diretamente no Postgres, com as claims do técnico.
  const comoTecnico = (q) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.tecnico.email}"}'; ${q}; commit;`);
  ok((await comoTecnico('select count(*) from faturacao')).trim() === '0', '4: no Postgres, o técnico conta 0 linhas de faturação');
  ok((await bd.sql('select count(*) from faturacao')).trim() === '1', '4: a linha existe (vista sem RLS)');
  let codigo = null;
  try { await comoTecnico(`insert into faturacao (mes, dados) values ('2000-01', '{}')`); } catch (e) { codigo = e.code; }
  ok(codigo === '42501', '4: no Postgres, o técnico não escreve na faturação (42501)', codigo);
  const rls = await bd.json(`select relname, relrowsecurity from pg_class where relname in ('faturacao', 'config', 'pedidos', 'orcamento_calculo') order by relname`);
  ok(rls.length === 4 && rls.every((x) => x.relrowsecurity), '4: a RLS está ligada nas tabelas', rls);
  const papel = await bd.json(`select rolbypassrls from pg_roles where rolname = 'authenticated'`);
  ok(papel[0] && papel[0].rolbypassrls === false, '4: o papel authenticated não passa por cima da RLS', papel);

  // 5. O técnico não vê faturação. PED0004 fica «Por faturar», com a folha já faturada e custos sem preços de venda
  // (o total «a debitar» gravado é então o dos custos); PED0005 «Faturado» há 60 dias (a cobrança estaria em atraso).
  // O relógio do pedido faturado segue a data do motor de seguimentos (a mesma de Hoje e de Números): a fatura e a âncora da
  // cobrança (sequência D) recuam também 60 dias, senão o motor marca o primeiro lembrete para daqui a uns dias e nada atrasa.
  const ped4 = PED(4), ped5 = PED(5);
  const folha = { num: `160/${ANO}`, estado: 'faturada', fatura: `FT 9/${ANO}`, emissao: '2026-01-10', guardadaEm: new Date().toISOString(),
    linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 3, custo: 25, venda: null },
             { g: 'mat', ref: '', desc: 'Material de teste', qtd: 1, custo: 40, venda: null }],
    totalCustos: 115, totalDebito: 115 };
  const agora = new Date().toISOString(), ha60 = new Date(Date.now() - 60 * 86400000).toISOString();
  await bd.sql(`update pedidos set dados = dados || $j$${JSON.stringify({ estado: 'por_faturar', folha, historico: [{ em: agora, texto: `Folha de obra 160/${ANO} atualizada (115,00 € a debitar)` }] })}$j$::jsonb where id = '${ped4}'`);
  await bd.sql(`update pedidos set dados = dados || $j$${JSON.stringify({ entrouNoEstado: ha60, dataFatura: ha60.slice(0, 10) })}$j$::jsonb where id = '${ped5}'`);
  await bd.sql(`update seguimentos set ancora = '${ha60.slice(0, 10)}', devido_em = '${ha60.slice(0, 10)}' where pedido_id = '${ped5}' and sequencia = 'D' and numero = 0`);
  const abrePedido = async (page, id) => {
    await page.evaluate((x) => { location.hash = '#p/' + x; }, id);
    await page.waitForSelector('#sheetWrap:not([hidden]) #sheet h3');
    await espera(300);
  };
  const fechaPedido = async (page) => { await page.keyboard.press('Escape'); await espera(200); };
  const menuItens = async (page) => page.$$eval('[role=menuitem]', (xs) => xs.map((x) => x.textContent.trim()));
  // Bloco 5 (11/12/2026): no computador o histórico fica numa coluna ao lado do corpo (#fichaLado, dentro de #sheet):
  // lê-se a ficha inteira, para o que o técnico não pode ler contar também com o histórico.
  const corpo = (page) => page.$eval('#sheet', (b) => b.innerText);
  const PROIBIDO = /Fatura emitida|Pagamento recebido|Lembrei o pagamento|Perdido|Registar fatura|Registar pagamento/;

  const E5 = await entrar(CONTAS.escritorio, false);
  const T5 = await entrar(CONTAS.tecnico, false);

  // 5.1 Pedido por faturar: o cartão da folha, o histórico, os passos e os dados do pedido.
  await abrePedido(E5.page, ped4);
  let txt = await corpo(E5.page);
  ok(/115,00.*a debitar/.test(txt), '5: o escritório vê «a debitar» no cartão da folha', txt.slice(0, 400));
  ok(/115,00 € a debitar\)/.test(await E5.page.$eval('#sheet .hist-ped', (b) => b.innerText)), '5: o escritório lê o histórico inteiro');
  ok(!!(await E5.page.$('#sheetWrap .passo-bar button:has-text("Fatura emitida")')), '5: o escritório tem o passo «Fatura emitida»');
  await E5.page.click('#sheetWrap details.dados summary'); await espera(150);
  ok(!!(await E5.page.$('#d-fat-n')) && !!(await E5.page.$('#d-fat-v')) && !!(await E5.page.$('#d-pag')), '5: o escritório tem os campos da fatura e do pagamento em Dados do pedido');
  await fechaPedido(E5.page);

  await abrePedido(T5.page, ped4);
  txt = await corpo(T5.page);
  ok(!/a debitar|115,00|FT 9\//.test(txt), '5: o técnico não lê «a debitar» nem o total dos custos no pedido (cartão da folha e histórico)', txt.slice(0, 600));
  ok(/Folha de obra 160\/\d+ atualizada/.test(txt), '5: o histórico continua a dizer que a folha foi atualizada', txt.slice(-300));
  ok(!(await T5.page.$('#sheetWrap .passo-bar button:has-text("Fatura emitida")')), '5: o técnico não tem o passo «Fatura emitida»');
  await T5.page.click('#sheetAcoes .mais-b'); await espera(150);
  let itens = await menuItens(T5.page);
  ok(itens.length > 0 && !itens.some((x) => PROIBIDO.test(x)), '5: o menu «⋯» do técnico, por faturar, sem fatura nem «Perdido»', itens);
  await T5.page.keyboard.press('Escape'); await espera(100);
  await T5.page.click('#sheetWrap details.dados summary'); await espera(150);
  ok(!(await T5.page.$('#d-fat-n')) && !(await T5.page.$('#d-fat-d')) && !(await T5.page.$('#d-fat-v')) && !(await T5.page.$('#d-pag')) && !(await T5.page.$('#d-fat-a')),
    '5: Dados do pedido do técnico sem n.º, data, valor da fatura, pagamento nem adiantamento');

  // 5.2 A folha faturada: o técnico lê «Concluída», não a muda, e a base de dados fica como estava.
  await T5.page.click('#sheetWrap .acao:has-text("Folha de obra") button'); await espera(300);
  await T5.page.waitForSelector('#f-estado');
  const ops = await T5.page.$$eval('#f-estado option', (xs) => xs.map((x) => x.textContent.trim()));
  ok(!ops.includes('Faturada') && ops.includes('Concluída'), '5: a folha faturada não mostra «Faturada» ao técnico', ops);
  ok(await T5.page.$eval('#f-estado', (x) => x.disabled), '5: o técnico não muda o estado de uma folha faturada');
  ok((await T5.page.$eval('#folhaEstadoPrint', (x) => x.textContent.trim())) === 'Concluída' && !(await T5.page.$('#f-fatura')), '5: na impressão da folha, «Concluída» e sem n.º da fatura');
  await T5.page.keyboard.press('Escape'); await espera(200);
  await fechaPedido(T5.page);
  await abrePedido(E5.page, ped4);
  await E5.page.click('#sheetWrap .acao:has-text("Folha de obra") button'); await E5.page.waitForSelector('#f-estado');
  ok((await E5.page.$$eval('#f-estado option', (xs) => xs.map((x) => x.textContent.trim()))).includes('Faturada') && await E5.page.$eval('#f-estado', (x) => x.value === 'faturada'),
    '5: o escritório continua a ver a folha «Faturada»');
  await E5.page.keyboard.press('Escape'); await espera(200); await fechaPedido(E5.page);
  ok((await pedido(ped4)).dados.folha.estado === 'faturada', '5: a folha ficou faturada na base de dados');

  // 5.3 Pedido faturado: sem n.º, valor nem pagamento, sem «Pagamento recebido».
  // No escritório, «Pagamento recebido» é o único passo em frente e fica à vista na barra (não no «⋯»).
  await abrePedido(E5.page, ped5);
  ok(!!(await E5.page.$('#sheetWrap .passo-bar .trans > button:text-is("Pagamento recebido")')), '5: o escritório tem «Pagamento recebido» no pedido faturado');
  await fechaPedido(E5.page);
  await abrePedido(T5.page, ped5);
  txt = await corpo(T5.page);
  ok(!/FT 1\/|200|Pagamento recebido|Lembrei/.test(txt), '5: o técnico não lê o n.º nem o valor da fatura, nem o passo do pagamento', txt.slice(0, 500));
  ok(!/Pagamento em atraso/.test(txt) && /Atrasado/.test(txt), '5: o técnico lê «Atrasado», não «Pagamento em atraso: cobrar»', txt.slice(0, 200));
  await T5.page.click('#sheetWrap details.dados summary'); await espera(150);
  ok(!(await T5.page.$('#d-fat-n')) && !(await T5.page.$('#d-pag')) && !/FT 1\//.test(await T5.page.$eval('#sheetBody', (b) => Array.from(b.querySelectorAll('input')).map((i) => i.value).join('|'))),
    '5: nenhum campo do pedido faturado leva o n.º da fatura');
  await T5.page.click('#sheetAcoes .mais-b'); await espera(150);
  itens = await menuItens(T5.page);
  ok(!itens.some((x) => PROIBIDO.test(x)), '5: o menu «⋯» do técnico, faturado, sem pagamento nem «Perdido»', itens);
  await T5.page.keyboard.press('Escape'); await fechaPedido(T5.page);

  // 5.4 Tabela, Quadro, arrastar, Contactos, Seguimentos e atividade.
  for (const [P, nome] of [[E5.page, 'escritório'], [T5.page, 'técnico']]) {
    const tec = nome === 'técnico';
    await P.click('#rail-gerir'); await espera(200);
    await P.click('#subnav button:has-text("Tabela")'); await espera(400);
    await P.click(`#tabela tr[data-id="${ped4}"] td.tb-estado`); await espera(200);
    itens = await menuItens(P);
    ok(tec ? !itens.some((x) => PROIBIDO.test(x)) && itens.some((x) => /Abrir o pedido/.test(x)) : itens.some((x) => /Fatura emitida/.test(x)), `5: menu «Passo» da Tabela (${nome})`, itens);
    await P.keyboard.press('Escape'); await espera(100);
    await P.click('#subnav button:has-text("Quadro")'); await espera(500);
    const funil = await P.$eval('#funil', (b) => b.innerText), fugas = await P.$eval('#fugas', (b) => b.innerText);
    ok(tec ? !/Faturados/i.test(funil) && /Ganhos/i.test(funil) : /Faturados/i.test(funil), `5: funil do Quadro (${nome})`, funil);
    ok(tec ? !/Pagamento em atraso|fatura por cobrar|Ganho sem fatura/i.test(fugas) : /Pagamento em atraso/.test(fugas), `5: avisos do Quadro (${nome})`, fugas);
    await P.click('#rail-clientes'); await espera(200);
    if (!tec) await P.click('#sub-contactos'); // o técnico só tem Contactos em Clientes: a barra de vistas nem aparece
    await espera(500);
    const cols = await P.$$eval('#cliTabela thead th', (xs) => xs.map((x) => x.textContent.replace('⋯', '').trim()));
    const dePagamento = ['Faturado 12 meses', 'Por cobrar', 'Última fatura'];
    ok(tec ? !cols.some((c) => dePagamento.includes(c)) && cols.includes('Pedidos') : dePagamento.every((c) => cols.includes(c)), `5: colunas de Contactos (${nome})`, cols);
    await P.click('#rail-hoje'); await espera(200);
    await P.click('#subnav button:has-text("Seguimentos")'); await espera(400);
    const pag = await P.$eval('#h-sg-pag', (x) => x.offsetParent !== null);
    ok(pag === !tec, `5: «Da fatura ao pagamento» em Seguimentos (${nome})`, pag);
    const ativ = await P.$eval('#atividade', (b) => b.textContent);
    ok(tec ? !/a debitar/.test(ativ) : true, `5: a atividade de Hoje (${nome})`, ativ.slice(0, 300));
    // Arrastar o pedido por faturar no Quadro (por último: o gesto do rato fica de fora das outras verificações).
    await P.click('#rail-gerir'); await espera(200);
    await P.click('#sub-pipeline'); await espera(500);
    const card = await P.$(`#board .kcard[data-id="${ped4}"]`);
    await card.scrollIntoViewIfNeeded();
    const bb = await card.boundingBox();
    await P.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await P.mouse.down();
    await P.mouse.move(bb.x + bb.width / 2 + 30, bb.y + bb.height / 2 + 20, { steps: 4 });
    const alvos = await P.$$eval('#board .col.alvo', (xs) => xs.map((x) => x.getAttribute('data-estado')));
    await P.keyboard.press('Escape'); await P.mouse.up(); await espera(200);
    ok(tec ? alvos.length > 0 && !alvos.includes('faturado') : alvos.includes('faturado'), `5: ao arrastar o pedido por faturar, o passo «Faturado» ${tec ? 'não acende' : 'acende'} (${nome})`, alvos);
  }

  // 5.5 Mesmo com todos os preços de venda postos, o técnico não vê o débito ao cliente nem o custo (decisão do dono de
  // 06/12/2026: nenhum valor em euros para o técnico; antes via o débito).
  folha.linhas[0].venda = 30; folha.linhas[1].venda = 50; folha.totalDebito = 140;
  await bd.sql(`update pedidos set dados = dados || $j$${JSON.stringify({ folha })}$j$::jsonb where id = '${ped4}'`);
  await T5.page.reload();
  await T5.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
  await T5.page.waitForLoadState('networkidle');
  await abrePedido(T5.page, ped4);
  txt = await corpo(T5.page);
  ok(!/a debitar|140,00|115,00| · custo|€/.test(txt), '5: com preços de venda, o técnico continua sem o débito, sem o custo e sem «€»', txt.slice(0, 600));
  await fechaPedido(T5.page);

  // 5.6 A procura (tablet): o n.º da fatura só o escritório encontra.
  for (const conta of [CONTAS.escritorio, CONTAS.tecnico]) {
    const tec = conta === CONTAS.tecnico;
    const ctx = await aparelho({ tatil: true });
    const page = await abre(ctx);
    await entra(page, conta);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('/'); await page.waitForSelector('#procQ', { state: 'visible' });
    await page.fill('#procQ', 'FT 1/'); await espera(500);
    const res = await page.$eval('#procRes', (b) => b.innerText);
    ok(tec ? !/Épsilon/.test(res) : /Épsilon/.test(res), `5: procura pelo n.º da fatura (${tec ? 'técnico' : 'escritório'})`, res.slice(0, 200));
    await ctx.close();
  }

  // 6. O motor de seguimentos (seg_diario) escreve a cobrança no próprio pedido: próxima ação, histórico e alerta de escalada.
  // Aí o n.º da fatura e o estado do pagamento chegavam ao técnico por outro caminho. O escritório fica como prova.
  const motor = async (dias) => {
    const d = new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);
    await bd.sql(`update pedidos set dados = dados || '{"dataFatura":"${d}"}'::jsonb where id = '${ped5}'`);
    await bd.sql(`update seguimentos set ancora = '${d}', devido_em = '${d}' where pedido_id = '${ped5}' and sequencia = 'D' and numero = 0`);
    await bd.json(`select public.seg_diario(current_date)`);
    return (await pedido(ped5)).dados;
  };
  const recarrega = async (P, conta) => {
    await P.reload();
    await P.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await P.waitForLoadState('networkidle');
  };
  const COBRANCA = /Pagamento \d+\/\d+|Pagamento: fatura|Cobrança em atraso|Aguardar o pagamento|FT 1\//;
  const olha = async (P, termo) => {
    await abrePedido(P, ped5);
    const painel = await corpo(P);
    await fechaPedido(P);
    await P.click('#rail-gerir'); await espera(300);
    await P.click('#sub-gerir'); await espera(300);
    await P.fill('#q', termo); await espera(500);
    const filtro = await P.$eval('#v-gerir', (b) => b.innerText);
    await P.fill('#q', ''); await espera(200);
    await P.click('#rail-hoje'); await espera(300);
    const ativ = await P.$eval('#atividade', (b) => b.textContent).catch(() => '');
    return { painel, filtro, ativ };
  };
  for (const [dias, termo, fase] of [[35, 'Pagamento 1', 'rascunho de cobrança'], [70, 'Cobrança em atraso', 'escalada da cobrança']]) {
    const dados = await motor(dias);
    ok(COBRANCA.test(`${dados.proximaAcao} ${(dados.historico || []).map((x) => x.texto).join(' ')}`), `6: o motor escreveu a cobrança no pedido (${fase})`, dados.proximaAcao);
    if (dias === 70) {
      // Sem Admin escolhido em Seguimentos, a nota diz «o Admin» (o papel «chefe» aparece sempre como «Admin»).
      const esc = (dados.historico || []).map((x) => x.texto).filter((t) => /tarefa P1 para/.test(t));
      ok(esc.length && esc.every((t) => /tarefa P1 para o Admin$/.test(t)), '6: a nota da escalada da cobrança diz «o Admin», nunca «o chefe»', esc);
    }
    await recarrega(E5.page, CONTAS.escritorio); await recarrega(T5.page, CONTAS.tecnico);
    const e = await olha(E5.page, termo), t = await olha(T5.page, termo);
    ok(COBRANCA.test(e.painel) && /Épsilon/.test(e.filtro), `6: o escritório lê a cobrança no pedido e encontra-o (${fase})`, e.painel.slice(0, 300));
    ok(!COBRANCA.test(t.painel), `6: o técnico não lê a cobrança, o n.º da fatura nem o pagamento no pedido (${fase})`, t.painel.split('\n').filter((l) => COBRANCA.test(l)));
    // As frases da cobrança na linha do tempo, as de hoje e as de antes: é esta expressão que garante que o técnico não a vê.
    const SEQ_D = /A seguir: Pagamento|Próximo contacto · Pagamento|Fatura (?:emitida|registada) ·/;
    ok(SEQ_D.test(e.painel) && !SEQ_D.test(t.painel), `6: a linha do tempo de seguimentos do pedido sem a cobrança (sequência D) para o técnico (${fase})`, t.painel.split('\n').filter((l) => SEQ_D.test(l)));
    ok(!/Épsilon/.test(t.filtro), `6: a lista de pedidos do técnico não encontra o pedido pela cobrança (${fase})`, t.filtro.slice(0, 200));
    ok(!COBRANCA.test(t.ativ), `6: a atividade de Hoje do técnico sem a cobrança (${fase})`, t.ativ.slice(0, 300));
  }
  {
    // Tabela (coluna «Próxima ação»), procura do tablet pelo n.º que o motor pôs na ação, e Quadro.
    for (const [P, tec] of [[E5.page, false], [T5.page, true]]) {
      await P.click('#rail-gerir'); await espera(200);
      await P.click('#subnav button:has-text("Tabela")'); await espera(400);
      const linha = await P.$eval(`#tabela tr[data-id="${ped5}"]`, (x) => x.innerText).catch(() => '');
      ok(tec ? !COBRANCA.test(linha) && /Épsilon/.test(linha) : /Cobrança em atraso/.test(linha), `6: coluna «Próxima ação» da Tabela (${tec ? 'técnico' : 'escritório'})`, linha.slice(0, 300));
      await P.click('#subnav button:has-text("Quadro")'); await espera(400);
      const cartao = await P.$eval(`#board .kcard[data-id="${ped5}"]`, (x) => x.innerText).catch(() => '');
      ok(tec ? !COBRANCA.test(cartao) : /Cobrança em atraso/.test(cartao), `6: cartão do Quadro (${tec ? 'técnico' : 'escritório'})`, cartao.slice(0, 300));
    }
    for (const conta of [CONTAS.escritorio, CONTAS.tecnico]) {
      const tec = conta === CONTAS.tecnico;
      const ctx = await aparelho({ tatil: true });
      const page = await abre(ctx);
      await entra(page, conta);
      await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
      await page.waitForLoadState('networkidle');
      await page.keyboard.press('/'); await page.waitForSelector('#procQ', { state: 'visible' });
      await page.fill('#procQ', 'Cobrança em atraso: fatura FT'); await espera(500);
      const res = await page.$eval('#procRes', (b) => b.innerText);
      ok(tec ? !/Épsilon/.test(res) : /Épsilon/.test(res), `6: procura pela ação escrita pelo motor (${tec ? 'técnico' : 'escritório'})`, res.slice(0, 200));
      await ctx.close();
    }
  }

  // 7. Dar por «Perdido» um pedido por faturar continua fechado ao técnico quando o pedido está em pausa (esperaDe por faturar).
  await bd.sql(`update pedidos set dados = dados || '{"estado":"espera_cliente","esperaDe":"por_faturar","esperaMotivo":"pausa"}'::jsonb where id = '${ped4}'`);
  await recarrega(E5.page, CONTAS.escritorio); await recarrega(T5.page, CONTAS.tecnico);
  for (const [P, tec] of [[E5.page, false], [T5.page, true]]) {
    await abrePedido(P, ped4);
    await P.click('#sheetAcoes .mais-b'); await espera(150);
    const its = await menuItens(P);
    ok(tec ? !its.includes('Perdido') : its.includes('Perdido'), `7: «Perdido» no pedido em pausa que vinha de «Por faturar» (${tec ? 'técnico' : 'escritório'})`, its);
    await P.keyboard.press('Escape'); await fechaPedido(P);
  }

  // 8. Contactos: o filtro de situação e o CSV do técnico sem faturação (o ecrã largo tem o botão «Exportar CSV»).
  for (const [P, tec] of [[E5.page, false], [T5.page, true]]) {
    await P.click('#rail-clientes'); await espera(200);
    if (!tec) await P.click('#sub-contactos');
    await espera(400);
    const ops = await P.$$eval('#cliEstado option', (xs) => xs.map((x) => x.textContent.trim()));
    const deFat = ops.filter((x) => /fatura|faturação/i.test(x));
    ok(tec ? deFat.length === 0 && ops.length > 1 : deFat.length > 0, `8: situações do filtro de Contactos (${tec ? 'técnico' : 'escritório'})`, ops);
    await P.click('#cliTabela button:has-text("Épsilon")'); await espera(400);
    const ficha = await P.$eval('#sheetBody', (b) => b.innerText);
    ok(tec ? !/^(FATURAS|POR COBRAR)$/m.test(ficha) && /PEDIDOS/.test(ficha) : /^POR COBRAR$/m.test(ficha) && /^FATURAS$/m.test(ficha), `8: ficha do cliente sem os mosaicos Faturas e Por cobrar (${tec ? 'técnico' : 'escritório'})`, ficha.slice(0, 300));
    await fechaPedido(P);
    const [dl] = await Promise.all([P.waitForEvent('download'), P.click('#btnCliCSV')]);
    const cab = readFileSync(await dl.path(), 'utf8').split('\n')[0];
    ok(tec ? !/Faturas|Faturado|Última fatura|Por cobrar/.test(cab) && /Pedidos/.test(cab) : /Última fatura/.test(cab) && /Por cobrar/.test(cab), `8: colunas do CSV de Contactos (${tec ? 'técnico' : 'escritório'})`, cab);
  }

  // 9. Um técnico escolhido como chefe em Seguimentos: Hoje mostra-lhe os números do dono sem a faturação.
  for (const [P, conta, tec] of [[E5.page, CONTAS.escritorio, false], [T5.page, CONTAS.tecnico, true]]) {
    await bd.sql(`update config set valor = valor || '{"chefe":"${conta.nome}"}'::jsonb where chave = 'seguimentos'`);
    await recarrega(P, conta);
    await P.click('#rail-hoje'); await espera(400);
    await P.click('#subnav button:has-text("Hoje")').catch(() => {}); await espera(300);
    const kpis = await P.$eval('#hjDono', (b) => b.hidden ? '' : b.innerText).catch(() => '');
    // Decisão do dono de 06/12/2026: o técnico não vê nenhum valor em euros, por isso também sem «Previsão em aberto».
    ok(tec ? /Para decidir/.test(kpis) && !/Previsão em aberto|Faturado no mês|Por pagar|€/.test(kpis) : /Previsão em aberto/.test(kpis) && /Faturado no mês/.test(kpis) && /Por pagar/.test(kpis), `9: números do dono em Hoje (${tec ? 'técnico escolhido chefe' : 'escritório escolhido chefe'})`, kpis);
    await fechaPedido(P);
  }

  // 10. O que o técnico ainda mudava na cobrança e no pagamento, e o que ainda lia do pagamento. O escritório fica como prova.
  await bd.sql(`update config set valor = valor || '{"chefe":""}'::jsonb where chave = 'seguimentos'`);
  await recarrega(E5.page, CONTAS.escritorio); await recarrega(T5.page, CONTAS.tecnico);
  // 10.1 «Mudar ação» (pedido e «Mudar» de Hoje no tablet): o campo diz «Com o escritório»; mudar só a data não grava esse
  // texto por cima da ação escrita pelo motor, e a nota do histórico que leva a cobrança continua escondida ao técnico.
  {
    const acaoMotor = (await pedido(ped5)).dados.proximaAcao;
    ok(COBRANCA.test(acaoMotor), '10: o motor deixou a cobrança na próxima ação do pedido faturado', acaoMotor);
    await abrePedido(T5.page, ped5);
    await maisDaFicha(T5.page, 'Mudar a próxima ação'); await T5.page.waitForSelector('#t-acao');
    const pre = await T5.page.$eval('#t-acao', (x) => x.value);
    ok(pre === 'Com o escritório', '10: «Mudar a próxima ação» do técnico mostra «Com o escritório», não a cobrança', pre);
    await T5.page.fill('#t-data', new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
    await T5.page.click('#t-ok'); await espera(1500);
    let dados = (await pedido(ped5)).dados;
    ok(dados.proximaAcao === acaoMotor, '10: o técnico muda só a data e a ação escrita pelo motor fica', dados.proximaAcao);
    await abrePedido(T5.page, ped5);
    txt = await corpo(T5.page);
    ok(!COBRANCA.test(txt) && !/Com o escritório \(/.test(txt), '10: a nota «Próxima ação» com a cobrança não aparece ao técnico', txt.split('\n').filter((l) => COBRANCA.test(l) || /Com o escritório \(/.test(l)));
    await fechaPedido(T5.page);
    const ctx = await aparelho({ tatil: true });
    const page = await abre(ctx);
    await entra(page, CONTAS.tecnico);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
    await page.waitForLoadState('networkidle');
    await page.click('#hjFilaChips button:has-text("Equipa")'); await espera(300);
    await page.click('#hjFila .hj-l:has-text("Épsilon") button:has-text("Mudar")'); await page.waitForSelector('#mr-acao');
    const preT = await page.$eval('#mr-acao', (x) => x.value);
    ok(preT === 'Com o escritório', '10: «Mudar» de Hoje no tablet mostra «Com o escritório» ao técnico', preT);
    await page.fill('#mr-data', new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
    await page.click('button:has-text("Guardar"):visible'); await espera(1500);
    dados = (await pedido(ped5)).dados;
    ok(dados.proximaAcao === acaoMotor && dados.dataProximaAcao === new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
      '10: no tablet, o técnico muda só a data e a ação do motor fica', [dados.proximaAcao, dados.dataProximaAcao]);
    ok(ctx.erros.length === 0, '10: sem erros de JavaScript no tablet', ctx.erros);
    await ctx.close();
  }
  // 10.2 Num pedido faturado (cobrança, sequência D), o técnico não tem os botões dos seguimentos: nem com a cobrança ativa,
  // nem depois de fechada (aí «Recomeçar os seguimentos» abria um ciclo novo da cobrança).
  {
    const botoesSeg = async (P) => P.$$eval('#sheetBody button', (xs) => xs.map((x) => x.textContent.trim()).filter((t) => /Recomeçar os seguimentos|O cliente respondeu/.test(t)));
    await abrePedido(T5.page, ped5);
    let bts = await botoesSeg(T5.page);
    ok(bts.length === 0, '10: o técnico não tem os botões dos seguimentos no pedido faturado (cobrança por fechar)', bts);
    await fechaPedido(T5.page);
    await bd.sql(`update seguimentos set fechado_em = now(), fecho = 'respondeu' where pedido_id = '${ped5}' and fechado_em is null`);
    const nD = async () => (await bd.json(`select count(*)::int n from seguimentos where pedido_id = '${ped5}' and sequencia = 'D'`))[0].n;
    const nD0 = await nD();
    await recarrega(E5.page, CONTAS.escritorio); await recarrega(T5.page, CONTAS.tecnico);
    await abrePedido(E5.page, ped5);
    bts = await botoesSeg(E5.page);
    ok(bts.includes('Recomeçar os seguimentos'), '10: o escritório tem «Recomeçar os seguimentos» com a cobrança fechada', bts);
    await fechaPedido(E5.page);
    await abrePedido(T5.page, ped5);
    bts = await botoesSeg(T5.page);
    ok(bts.length === 0, '10: o técnico não tem «Recomeçar os seguimentos» com a cobrança fechada', bts);
    await fechaPedido(T5.page);
    ok((await nD()) === nD0, '10: a cobrança não recomeçou', [nD0, await nD()]);
  }
  // 10.3 Pedido resolvido (pago há 5 dias): o técnico não lê «Pago» nem a data do pagamento (cartão, histórico, lista) e não o
  // reabre (reabrir apagava o registo do pagamento). Na lista, o ✕ «Fechar como perdido» só fica ativo a quem tem «Perdido».
  // A nota do histórico fica com a hora em que foi escrita (a mudança de passo, que o técnico continua a ver): aqui, um dia antes.
  {
    const ped6 = PED(6), d5 = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
    const dd = `${d5.slice(8, 10)}/${d5.slice(5, 7)}`;
    await bd.sql(`update pedidos set dados = dados || $j$${JSON.stringify({ dataFecho: d5, dataPagamento: d5, motivo: 'Pago',
      historico: [{ em: new Date(Date.now() - 6 * 86400000).toISOString(), texto: 'Faturado, à espera do pagamento → Resolvido (Pago)' }] })}$j$::jsonb where id = '${ped6}'`);
    await recarrega(E5.page, CONTAS.escritorio); await recarrega(T5.page, CONTAS.tecnico);
    // «Reabrir» está no menu «Mais» da ficha: conta-se o que está à vista e o que está no menu.
    const reabrir = async (P) => {
      const aVista = await P.$$eval('#sheetWrap button', (xs) => xs.map((x) => x.textContent.trim()).filter((t) => /Reabrir/.test(t)));
      if (!(await P.$('#sheetAcoes .mais-b'))) return aVista;
      await P.click('#sheetAcoes .mais-b'); await espera(150);
      const noMenu = await P.$$eval('[role=menuitem]', (xs) => xs.map((x) => x.textContent.trim()).filter((t) => /Reabrir/.test(t)));
      await P.keyboard.press('Escape'); await espera(100);
      return aVista.concat(noMenu);
    };
    await abrePedido(E5.page, ped6);
    txt = await corpo(E5.page);
    ok(txt.includes(`Resolvido: Pago (${dd})`) && /\(Pago\)/.test(txt), '10: o escritório lê «Resolvido: Pago» com a data e o histórico inteiro', txt.slice(0, 300));
    ok((await reabrir(E5.page)).length > 0, '10: o escritório pode reabrir o pedido pago', await reabrir(E5.page));
    await fechaPedido(E5.page);
    await abrePedido(T5.page, ped6);
    txt = await corpo(T5.page);
    ok(!/Pago/.test(txt) && !txt.includes(dd), '10: o técnico não lê «Pago» nem a data do pagamento no pedido resolvido', txt.split('\n').filter((l) => /Pago/.test(l) || l.includes(dd)));
    ok((await reabrir(T5.page)).length === 0, '10: o técnico não reabre o pedido pago', await reabrir(T5.page));
    await fechaPedido(T5.page);
    for (const [P, tec] of [[E5.page, false], [T5.page, true]]) {
      const nome = tec ? 'técnico' : 'escritório';
      await P.click('#rail-gerir'); await espera(200);
      await P.click('#sub-gerir'); await espera(300);
      await P.selectOption('#fEstado', 'todos'); await espera(400);
      const l6 = await P.$eval(`#v-gerir .t-row[data-id="${ped6}"]`, (x) => x.innerText).catch(() => '');
      ok(tec ? !!l6 && !/Pago|há 5 dias/.test(l6) && !/Reabrir/.test(l6) : /Pago/.test(l6) && /Reabrir/.test(l6), `10: linha do pedido pago na lista (${nome})`, l6);
      // «Fechar como perdido» passou para o «⋯» da linha (no iPad, uma só ação principal à vista): só aparece a quem tem «Perdido».
      // A lista de toque só se vê no tablet (no computador fica a Tabela), por isso o «⋯» abre-se com um clique no próprio botão.
      const temPerdido = async (id) => {
        await P.$eval(`#v-gerir .t-row[data-id="${id}"] .t-btns .mais-b`, (b) => b.click()); await espera(150);
        const its = await menuItens(P);
        await P.keyboard.press('Escape'); await espera(100);
        return its.includes('Fechar como perdido');
      };
      for (const id of [ped4, ped5]) {
        const ativo = await temPerdido(id);
        ok(ativo === !tec, `10: «Fechar como perdido» no «⋯» do pedido ${id === ped4 ? 'em pausa vindo de «Por faturar»' : 'faturado'} (${nome})`, ativo);
      }
      const ab = await temPerdido(PED(1));
      ok(ab, `10: «Fechar como perdido» continua no «⋯» de um pedido novo (${nome})`, ab);
      await P.selectOption('#fEstado', 'abertos').catch(() => {});
    }
  }
  // 10.4 Pedido em pausa à espera do fornecedor, vindo de «Por faturar» (o técnico chega lá com «Falta peça ou cotação»):
  // «Perguntei ao fornecedor» não é faturação e fica ao técnico; «Perdido» continua a não lhe aparecer.
  {
    await bd.sql(`update pedidos set dados = dados || '{"estado":"espera_fornecedor","esperaDe":"por_faturar","esperaMotivo":"peca"}'::jsonb where id = '${ped4}'`);
    await recarrega(E5.page, CONTAS.escritorio); await recarrega(T5.page, CONTAS.tecnico);
    for (const [P, tec] of [[E5.page, false], [T5.page, true]]) {
      await abrePedido(P, ped4);
      await P.click('#sheetAcoes .mais-b'); await espera(150);
      const its = await menuItens(P);
      ok(its.includes('Perguntei ao fornecedor') && (tec ? !its.includes('Perdido') : its.includes('Perdido')),
        `10: «Perguntei ao fornecedor» no pedido à espera do fornecedor vindo de «Por faturar» (${tec ? 'técnico' : 'escritório'})`, its);
      await P.keyboard.press('Escape'); await fechaPedido(P);
    }
  }
  // 10.5 O mesmo aparelho, sem recarregar a página: o escritório entra, sai, entra o técnico (Contactos), sai, e o
  // escritório volta a ter todas as situações do filtro de Contactos (e o técnico continua sem as de faturação).
  {
    const ctx = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
    const page = await abre(ctx);
    page.on('dialog', (d) => d.accept());
    const opcoes = () => page.$$eval('#cliEstado option', (xs) => xs.map((x) => x.textContent.trim()));
    const vaiContactos = async (tec) => {
      await page.click('#rail-clientes'); await espera(200);
      if (!tec) await page.click('#sub-contactos');
      await espera(500);
    };
    const entraAqui = async (conta) => {
      await page.waitForSelector('#l-email', { state: 'visible' });
      await entra(page, conta);
      await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
      await page.waitForLoadState('networkidle');
    };
    const sai = async () => { await page.click('#btnSair'); await espera(1000); };
    await entraAqui(CONTAS.escritorio);
    await vaiContactos(false);
    const antes = await opcoes();
    ok(antes.some((x) => /fatura/i.test(x)), '10: o escritório tem as situações de faturação no filtro de Contactos', antes);
    await sai();
    await entraAqui(CONTAS.tecnico);
    await vaiContactos(true);
    const doTec = await opcoes();
    ok(doTec.length > 1 && !doTec.some((x) => /fatura|esfriar/i.test(x)), '10: o técnico, no mesmo aparelho, não tem as situações de faturação', doTec);
    await sai();
    await entraAqui(CONTAS.escritorio);
    await vaiContactos(false);
    const depois = await opcoes();
    ok(JSON.stringify(antes) === JSON.stringify(depois), '10: o escritório tem as mesmas situações depois de o técnico usar o aparelho', { antes, depois });
    await page.selectOption('#cliEstado', 'cobrar'); await espera(300);
    const sel = await page.$eval('#cliEstado', (x) => x.value);
    ok(sel === 'cobrar', '10: o escritório filtra por «Fatura por cobrar» depois de o técnico usar o aparelho', sel);
    ok(ctx.erros.length === 0, '10: sem erros de JavaScript ao trocar de conta no aparelho', ctx.erros);
    await ctx.close();
  }

  ok(E5.ctx.erros.length === 0 && T5.ctx.erros.length === 0, '5: sem erros de JavaScript', E5.ctx.erros.concat(T5.ctx.erros));
  ok(E.ctx.erros.length === 0 && T.ctx.erros.length === 0, 'sem erros de JavaScript', E.ctx.erros.concat(T.ctx.erros));
  // Os 403 de cima foram pedidos de propósito: a consola só pode ter esses.
  const consola = E.ctx.consola.concat(T.ctx.consola, E5.ctx.consola, T5.ctx.consola).filter((m) => !/status of 403/.test(m));
  ok(consola.length === 0, 'sem erros na consola (além das recusas pedidas)', consola);
  await fim();
} catch (e) { await rebentou(e); }
