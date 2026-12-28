/* Registo: a página do técnico e a do escritório com a base de dados que não dá valores ao técnico (supabase/valores.sql, tarefa
   1.5 do plano). Postgres local, stub do Supabase (com o tempo real ligado), Chromium. O que a API deixa ler e gravar, campo a
   campo, está em registo-valores.mjs; as versões da página e da base de dados, em registo-valores-versoes.mjs.
   1. O técnico, no telemóvel, faz o percurso todo: chegada, relatório, material, assinatura, entrega, próxima ação e nota. No fim,
      o documento completo tem todos os valores iguais, comparado campo a campo com o de antes; e nada do que o aparelho recebeu
      (respostas, tempo real) ou guardou os leva.
   2. Tempo real: o técnico recebe a mudança do escritório pelo sinal, e o escritório a do técnico, sem recarregar.
   3. Sem rede: a fila do técnico, a resposta que se perde (a de uma nota com «€», que lhe volta sem ele) e o conflito.
   4. O escritório e o Admin: gravam com e sem rede, com os valores, como antes. As fichas de cliente dos dois lados.
   Uso: node website/tests/registo-valores-pagina.mjs (ou website/tests/registo/correr.sh). */
import { prepara, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, ANO, PED, maisDaFicha } from './registo/comum.mjs';
import { dia, lit, j, comValores, inteiro, igual, onde, leCampos, dinheiro, P1, visita, entrar, guardado, abrePedido, fechaPedido, ficha, notas, volta, naLista, escritorio, P2, P3, P5, hora } from './registo/valores-comum.mjs';

try {
  await prepara('registo-valores-pagina');
  stub.validade = 3 * 366 * 86400;
  await leCampos();
  await stub.ligaTempoReal();
  await bd.sql(`update public.pedidos set dados = dados || ${j({ ...comValores(6), estado: 'visita_marcada', tipo: 'reparacao', descricao: 'O quarto não arrefece', dataVisita: dia, proximaAcao: 'Fazer a visita', dataProximaAcao: dia })} where id = ${lit(P2)};
    update public.pedidos set dados = dados || ${j({ ...comValores(7), estado: 'faturado', entrouNoEstado: '2028-02-01T09:00:00.000Z', proximaAcao: 'Cobrança em atraso: fatura FT TESTE/9001 com 70 dias' })} where id = ${lit(P5)};
    update public.clientes set dados = dados || '{"contrato": {"tipo": "preventiva", "periodicidade": 6, "valor": 7020.20}}' where id = 'cliente ficticio alfa';`);

  // ---------- 1. O percurso do técnico ----------
  {
    const antes = (await inteiro(P2)).dados, m = await visita(P2, '14:00', '15:00');
    const { ctx, page: p } = await entrar(CONTAS.tecnico, { largura: 390, altura: 844, tatil: true }, hora('14:00'));
    const card = `#hjFila .td-c[data-marc="${m}"]`;
    await p.waitForSelector(card);
    await p.tap(`${card} .tm-chegar`);
    ok(await ateQue(async () => !!((await inteiro(P2)).dados.chegadas || {})[m]), '1: a chegada grava-se');
    await p.waitForSelector(`${card} .td-cheg`);
    await p.tap(`${card} button:has-text("Começar relatório")`); await p.waitForSelector('#tmFeito'); await espera(400);
    await ctx.clock.setFixedTime(hora('15:00'));
    await p.tap('#tmAgora'); await p.fill('#tmFeito', 'Peça trocada, arrefece bem.');
    await p.tap('#tmMais');
    await p.fill('#tmMaterial', 'Condensador'); await p.fill('#tmQtd', '1'); await p.tap('#tmMateriais input[value=stk]');
    await p.tap('#tmAssinar'); await p.waitForSelector('#assinaturaTela', { state: 'visible' });
    const c = await p.locator('#assinaturaTela').boundingBox(), canal = await ctx.newCDPSession(p);
    for (const [type, dx, dy] of [['touchStart', 0.1, 0.4], ['touchMove', 0.32, 0.67], ['touchMove', 0.45, 0.18], ['touchMove', 0.7, 0.75], ['touchEnd', 0, 0]])
      await canal.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: c.x + c.width * dx, y: c.y + c.height * dy }] });
    await espera(220); await p.tap('#assinaturaAplicar'); await p.waitForSelector('#riEntregar');
    await p.tap('#riEntregar'); await p.waitForSelector('#riWrap', { state: 'hidden' });
    ok(await ateQue(async () => (await inteiro(P2)).dados.estado === 'por_faturar'), '1: o trabalho assinado fica entregue ao escritório');
    await abrePedido(p, P2);
    const t1 = await ficha(p);
    ok(!onde(t1) && !t1.includes('€'), '1: a ficha do pedido não mostra valores ao técnico', onde(t1));
    await maisDaFicha(p, 'Mudar a próxima ação'); await p.waitForSelector('#t-acao');
    await p.fill('#t-acao', 'Ligar daqui a uma semana'); await p.click('#t-ok');
    ok(await ateQue(async () => (await inteiro(P2)).dados.proximaAcao === 'Ligar daqui a uma semana'), '1: a próxima ação grava-se');
    await fechaPedido(p);
    await notas(p, P2, 'O cão ladra mas não morde');
    ok(await ateQue(async () => (await inteiro(P2)).dados.notas === 'O cão ladra mas não morde'), '1: e a nota também');
    // A folha de obra, só para ler.
    await abrePedido(p, P2); await p.click('#sheetWrap .acao:has-text("Folha de obra") button'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha'); await espera(200);
    const f1 = await p.evaluate(() => ({ v: [...document.querySelectorAll('#folha input, #folha textarea')].map((e) => e.value).join('|'), t: document.getElementById('folhaWrap').textContent }));
    ok(/Ver o aparelho do quarto/.test(f1.v) && /Mão de obra: técnico/.test(f1.v) && !onde(f1.v + f1.t) && !f1.t.includes('€'), '1: a folha abre com os trabalhos e as linhas, sem preços', f1.v.slice(0, 300));
    await p.evaluate(() => document.getElementById('folhaFechar').click()); await fechaPedido(p);

    const depois = (await inteiro(P2)).dados, d0 = dinheiro(antes), d1 = dinheiro(depois);
    ok(Object.keys(d0).length >= 12 && igual(d0, d1), '1: no fim, todos os campos de dinheiro estão iguais, um a um', { antes: d0, depois: d1 });
    ok(igual(depois.folha, antes.folha) && igual(depois.orcamento, antes.orcamento) && igual(depois.ris[0], antes.ris[0]), '1: a folha, o orçamento e o relatório antigo ficam iguais');
    ok(igual(depois.historico.slice(0, 3), antes.historico) && depois.historico.length >= 7, '1: o histórico guarda o que ele não vê, pela ordem, e o dele no fim', depois.historico.map((x) => x.texto));
    ok(depois.ris.length === 2 && depois.ris[1].materiais[0].desc === 'Condensador' && depois.ris[1].assTec.length > 100 && depois.entregaTecnica.ri === depois.ris[1].id, '1: e o relatório novo está completo');
    ok(['cliente', 'contacto', 'localidade', 'descricao', 'prioridade', 'num', 'criado', 'dono'].every((k) => igual(antes[k], depois[k])), '1: o resto do pedido fica como estava');
    ok(ctx.recebido.length > 20 && !ctx.recebido.some((x) => onde(x.t)), '1: nada do que chegou ao aparelho leva valores', ctx.recebido.filter((x) => onde(x.t)).map((x) => [x.url.slice(0, 80), onde(x.t)]));
    ok(!onde(await guardado(p)), '1: nem o que ficou guardado nele', onde(await guardado(p)));
    const env = stub.enviados.filter((x) => x.email === CONTAS.tecnico.email);
    ok(env.length > 0 && env.every((x) => !onde(x.texto) && x.tabela !== 'pedidos' && x.tabela !== 'clientes'), '1: nem o que o tempo real lhe mandou', env.filter((x) => onde(x.texto) || x.tabela === 'pedidos').map((x) => x.texto.slice(0, 300)));
    ok(ctx.erros.length === 0, '1: sem erros de JavaScript', ctx.erros);
    await ctx.close();
  }

  // ---------- 2. Tempo real, dos dois lados ----------
  const T = await entrar(CONTAS.tecnico), E = await entrar(CONTAS.escritorio);
  {
    for (const P of [T.page, E.page]) { await P.click('#rail-gerir'); await P.click('#subnav button:has-text("Tabela")'); await espera(400); }
    stub.enviados.length = 0; stub.limpa();
    await escritorio(P1, { cliente: 'Cliente Mudado no Escritório', valor: 7030.3 });
    ok(await naLista(T.page, P1, 'Mudado no Escritório'), '2: o técnico vê a mudança do escritório sem recarregar');
    ok(await naLista(E.page, P1, 'Mudado no Escritório') && /7\s?030,30/.test(await E.page.$eval(`#tabela tr[data-id="${P1}"]`, (x) => x.textContent)), '2: e outro escritório também, com o valor', await E.page.$eval(`#tabela tr[data-id="${P1}"]`, (x) => x.textContent));
    ok(stub.enviados.some((x) => x.email === CONTAS.tecnico.email && x.tabela === 'pedidos_sinal') && stub.enviados.some((x) => x.email === CONTAS.escritorio.email && x.tabela === 'pedidos') && !stub.enviados.some((x) => x.email === CONTAS.tecnico.email && x.tabela === 'pedidos'),
      '2: o técnico ouve o sinal, o escritório ouve a tabela', stub.enviados.map((x) => [x.email, x.tabela]));
    await notas(T.page, P1, 'Do técnico');
    ok(await ateQue(async () => { const l = stub.enviados.filter((x) => x.email === CONTAS.escritorio.email && x.tabela === 'pedidos'); return l.some((x) => /Do técnico/.test(x.texto) && /7030\.3/.test(x.texto)); }), '2: a mudança do técnico chega ao escritório, com o valor lá');
    await bd.sql(`update public.clientes set dados = dados || '{"telefone": "900 000 077"}', versao = versao + 1 where id = 'cliente ficticio alfa'`);
    ok(await ateQue(async () => stub.enviados.some((x) => x.email === CONTAS.tecnico.email && x.tabela === 'clientes_sinal')), '2: a mudança de uma ficha também chega ao técnico pelo sinal');
    ok(!stub.enviados.some((x) => x.email === CONTAS.tecnico.email && onde(x.texto)), '2: sem valores');
    const aberto = await T.page.evaluate(() => document.getElementById('liveDot').className);
    ok(/ok/.test(aberto), '2: a página do técnico diz que o tempo real está ligado', aberto);
  }

  // ---------- 3. Sem rede ----------
  {
    const p = T.page, fila = () => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^registo-fila:/.test(k))) || '[]'));
    const conflitos = () => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^registo-conflitos:/.test(k))) || '[]'));
    const v0 = await inteiro(P2);
    await T.ctx.setOffline(true); await espera(200);
    await notas(p, P2, 'Escrito sem rede'); await notas(p, P2, 'Escrito sem rede, outra vez');
    ok((await fila()).length === 1 && !onde(JSON.stringify(await fila())) && (await inteiro(P2)).versao === v0.versao, '3: sem rede, a mudança do técnico fica na fila do aparelho, sem valores');
    await T.ctx.setOffline(false); await volta(p);
    ok(await ateQue(async () => (await inteiro(P2)).dados.notas === 'Escrito sem rede, outra vez', 15000) && igual(dinheiro((await inteiro(P2)).dados), dinheiro(v0.dados)), '3: com rede entra, e os valores ficam');
    ok(await ateQue(async () => (await fila()).length === 0), '3: e sai da fila', await fila());

    // A resposta que se perde: gravou, mas o aparelho não soube.
    let perdidas = 0;
    stub.perdeResposta = (r) => /rpc\/guardar_pedido/.test(r.caminho) && r.status === 200 && ++perdidas === 1;
    const v1 = await inteiro(P2);
    await abrePedido(p, P2); await p.click('#sheetWrap button:has-text("Pedir orçamento")').catch(() => {});
    if (await p.$('#po-notas')) { await p.fill('#po-notas', 'Cliente quer gastar até 300 €'); await p.click('#po-ok'); }
    ok(await ateQue(async () => perdidas >= 1), '3: a resposta perdeu-se');
    ok((await inteiro(P2)).versao === v1.versao + 1 && (await fila()).length === 1, '3: a base gravou e o aparelho guarda a mudança para enviar outra vez', [(await inteiro(P2)).versao, v1.versao]);
    await fechaPedido(p); await volta(p); await espera(500); await volta(p);
    ok(await ateQue(async () => (await fila()).length === 0, 15000) && (await conflitos()).length === 0, '3: reenviada, não dá conflito', await conflitos());
    ok((await inteiro(P2)).versao === v1.versao + 1 && (await inteiro(P2)).dados.historico.filter((x) => /300 €/.test(x.texto)).length === 1, '3: nem se repete', (await inteiro(P2)).dados.historico.slice(-3));
    ok((await bd.json(`select count(*)::int as n from public.eventos where texto like '%até 300 €%'`))[0].n === 1, '3: com um só evento');
    stub.perdeResposta = null;

    // O conflito: o escritório mudou o mesmo pedido enquanto o técnico estava sem rede.
    await T.ctx.setOffline(true); await espera(200);
    await notas(p, P1, 'A do técnico');
    await escritorio(P1, { notas: 'A do escritório', valor: 7031.31 });
    await T.ctx.setOffline(false); await volta(p);
    ok(await ateQue(async () => (await conflitos()).length === 1, 15000) && (await inteiro(P1)).dados.notas === 'A do escritório', '3: um pedido mudado pelo escritório dá conflito e não se perde nada', await conflitos());
    ok((await inteiro(P1)).dados.valor === 7031.31 && !onde(JSON.stringify(await conflitos())), '3: e o que fica por escolher não leva valores');
    await p.click('#offVer'); await p.click('.pop button:has-text("Ficar com a minha")');
    ok(await ateQue(async () => (await inteiro(P1)).dados.notas === 'A do técnico') && (await inteiro(P1)).dados.valor === 7031.31, '3: «Ficar com a minha» grava a dele e deixa o valor do escritório', (await inteiro(P1)).dados.valor);
    ok(await ateQue(async () => (await conflitos()).length === 0), '3: e o conflito sai');

    // A ficha do cliente, com e sem rede.
    const cli = async () => (await bd.json(`select dados from public.clientes where id = 'cliente ficticio alfa'`))[0].dados;
    const abreFicha = async () => { await p.click('#rail-clientes'); await espera(300); await p.click('#cliTabela button:has-text("Fictício Alfa")'); await p.waitForSelector('#c-tel'); };
    await abreFicha();
    ok(!(await p.$('#ct-valor')) && !onde(await ficha(p)) && (await p.inputValue('#ct-per')) === '6', '3: a ficha do cliente abre com o contrato e sem o valor');
    await p.fill('#c-tel', '900 000 055'); await p.fill('#ct-per', '3'); await p.click('#sheetWrap button:has-text("Guardar ficha")');
    ok(await ateQue(async () => (await cli()).telefone === '900 000 055') && igual((await cli()).contrato, { ...(await cli()).contrato, periodicidade: 3, valor: 7020.2 }), '3: o técnico grava a ficha e o valor do contrato fica', await cli());
    await fechaPedido(p);
    await ateQue(async () => /900 000 055/.test(await guardado(p))); // a leitura a seguir à gravação já chegou
    await T.ctx.setOffline(true); await espera(200);
    await abreFicha(); await p.fill('#c-tel', '900 000 056'); await p.click('#sheetWrap button:has-text("Guardar ficha")'); await espera(300); await fechaPedido(p);
    await T.ctx.setOffline(false); await volta(p);
    ok(await ateQue(async () => (await cli()).telefone === '900 000 056', 15000) && (await cli()).contrato.valor === 7020.2, '3: também sem rede', [await cli(), (await guardado(p)).match(/registo-(fila-clientes|conflitos):[^\]]*\]/g)]);
    ok(T.ctx.erros.length === 0 && !T.ctx.recebido.some((x) => onde(x.t)) && !onde(await guardado(p)), '3: sem erros, e o aparelho continua sem valores', [T.ctx.erros, onde(await guardado(p))]);
  }

  // ---------- 4. O escritório e o Admin, como antes ----------
  {
    let porque = null;
    const valorNaFicha = async (page, id, v) => {
      await abrePedido(page, id);
      if (!(await page.$eval('#sheetWrap details.dados', (d) => d.open))) await page.click('#sheetWrap details.dados summary');
      const antes = await page.inputValue('#d-valor');
      await page.fill('#d-valor', v); await page.click('#sheetWrap button:has-text("Guardar dados")'); await espera(300);
      // Falhou uma vez no CI sem se perceber porquê: se voltar a acontecer, a mensagem do ecrã diz o que a página respondeu.
      porque = await page.evaluate(() => [(document.querySelector('.toast') || {}).innerText, (document.getElementById('d-err') || {}).textContent, (document.getElementById('d-valor') || {}).value, document.activeElement && document.activeElement.id]);
      await fechaPedido(page);
      return antes;
    };
    const p = E.page;
    ok(/7031,31/.test(await valorNaFicha(p, P1, '7032,32')) && await ateQue(async () => (await inteiro(P1)).dados.valor === 7032.32), '4: o escritório lê o valor e muda-o', [(await inteiro(P1)).dados.valor, porque]);
    await E.ctx.setOffline(true); await espera(200);
    await valorNaFicha(p, P1, '7033,33');
    ok(/7033\.33/.test(await guardado(p)) && (await inteiro(P1)).dados.valor === 7032.32, '4: sem rede, fica na fila do aparelho dele, com o valor');
    await E.ctx.setOffline(false); await volta(p);
    ok(await ateQue(async () => (await inteiro(P1)).dados.valor === 7033.33, 15000), '4: e entra quando a rede volta', (await inteiro(P1)).dados.valor);
    ok(onde(await guardado(p)) && !stub.registo.some((x) => x.email === CONTAS.escritorio.email && /v_pedidos|v_clientes|guardar_cliente/.test(x.caminho)), '4: o escritório continua a ler e a gravar pelas tabelas de sempre, com a cópia completa no aparelho');
    await p.click('#rail-clientes'); await p.click('#sub-contactos'); await espera(300); await p.click('#cliTabela button:has-text("Fictício Alfa")'); await p.waitForSelector('#ct-valor');
    ok((await p.inputValue('#ct-valor')) === '7020,20', '4: o escritório lê o valor do contrato na ficha', await p.inputValue('#ct-valor'));
    await p.fill('#ct-valor', '7021,21'); await p.click('#sheetWrap button:has-text("Guardar ficha")');
    ok(await ateQue(async () => (await bd.json(`select dados from public.clientes where id = 'cliente ficticio alfa'`))[0].dados.contrato.valor === 7021.21), '4: e muda-o');
    await fechaPedido(p);
    const A = await entrar(CONTAS.chefe);
    await abrePedido(A.page, P5);
    ok(/FT TESTE/.test(await ficha(A.page)) && /Cobrança em atraso/.test(await ficha(A.page)), '4: o Admin lê a fatura e a cobrança');
    await abrePedido(T.page, P5);
    ok(/Com o escritório/.test(await ficha(T.page)) && !onde(await ficha(T.page)), '4: no mesmo pedido, o técnico lê «Com o escritório»', onde(await ficha(T.page)));
    await fechaPedido(T.page);
    // O mesmo aceite, feito pelo técnico (que não vê os valores das opções) e pelo escritório: o pedido fica com o mesmo valor.
    const doPdf = { recomendada: 'A', titulo: 'Orçamento', cliente: { nome: 'x', tipo: 'particular' }, comuns: [{ desc: 'Deslocação', qtd: 1, preco: 7041.41, iva: 23 }],
      opcoes: [{ k: 'A', titulo: 'Gama um', marca: 'Midea', linhas: [{ desc: 'Aparelho', qtd: 1, preco: 7042.42, iva: 23 }] }, { k: 'B', titulo: 'Gama dois', marca: 'Daikin', linhas: [{ desc: 'Aparelho', qtd: 1.5, preco: 7043.43, iva: 23 }, { desc: 'Suporte', qtd: 0.333, preco: 7044.44, iva: 6 }] }] };
    const PA = PED(21), PB = PED(22);
    for (const [id, n] of [[PA, 21], [PB, 22]]) await bd.sql(`insert into public.pedidos (id, dados) select ${lit(id)}, dados || ${j({ cliente: 'Cliente Fictício ' + n, estado: 'espera_cliente', esperaMotivo: 'decisao', num: `ORC00${n}_${ANO}`, valor: 7042.42, dataEnvio: '2026-12-01',
      orcamento: { v: 1, num: `ORC00${n}_${ANO}`, rev: 1, emitidoEm: '2026-12-01T09:00:00.000Z', enviadoRev: 1, enviadoEm: '2026-12-01', hash: 'x', ...doPdf, ultimoPdf: { rev: 1, conteudo: doPdf } } })} from public.pedidos where id = ${lit(P3)}`);
    for (const [P, id] of [[T.page, PA], [E.page, PB]]) {
      await volta(P); await espera(400); await P.waitForLoadState('networkidle');
      await abrePedido(P, id);
      const b = P.locator('#sheetWrap button:has-text("Aceitou: começar o trabalho")').locator('visible=true');
      if (await b.count()) await b.first().click(); else await maisDaFicha(P, 'Aceitou: começar o trabalho');
      await P.waitForSelector('#t-opcao'); await P.selectOption('#t-opcao', 'B'); await P.click('#t-ok');
      await ateQue(async () => (await inteiro(id)).dados.estado === 'em_execucao'); await fechaPedido(P);
    }
    const a = (await inteiro(PA)).dados, b = (await inteiro(PB)).dados;
    ok(a.estado === 'em_execucao' && b.estado === 'em_execucao' && a.valor === b.valor && a.valor > 14000 && igual(a.orcamento.aceite, b.orcamento.aceite), '4: aceitar a opção B dá o mesmo valor ao pedido pela mão do técnico e do escritório', [a.valor, b.valor, a.orcamento.aceite, b.orcamento.aceite]);
    ok(igual({ ...a.orcamento, num: 0 }, { ...b.orcamento, num: 0 }), '4: e o mesmo orçamento');
    const cols = (P) => P.$$eval('#tabela thead th', (xs) => xs.map((x) => x.textContent.replace('⋯', '').trim()));
    for (const P of [T.page, E.page]) { await P.click('#rail-gerir'); await P.click('#subnav button:has-text("Tabela")'); await espera(300); }
    ok(!(await cols(T.page)).some((x) => /Valor|Prob|Previsão/.test(x)), '4: a Tabela do técnico sem «Prob.», que ele já não lê nem muda', await cols(T.page));
    ok((await cols(E.page)).includes('Prob.'), '4: a do escritório com ela', await cols(E.page));
    ok(!onde(await guardado(T.page)) && T.ctx.erros.length === 0, '4: e o aparelho do técnico continua sem valores', [onde(await guardado(T.page)), T.ctx.erros]);
    ok(E.ctx.erros.length === 0 && A.ctx.erros.length === 0, '4: sem erros de JavaScript', E.ctx.erros.concat(A.ctx.erros));
    await A.ctx.close();
  }
  await T.ctx.close();

  ok(E.ctx.erros.length === 0, 'sem erros de JavaScript no escritório', E.ctx.erros);
  stub.desligaTempoReal();
  await fim();
} catch (e) { await rebentou(e); }
