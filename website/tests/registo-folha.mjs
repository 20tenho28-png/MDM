/* Registo: a folha de obra escolhe o orçamento e o PAT de uma lista do registo, tem estado numa lista fechada, data de
   execução e n.º da fatura (tarefa 2.3 do plano). Postgres local, dados inventados (website/tests/registo/).
   - As listas (datalist do campo) trazem os orçamentos e os PAT que existem no registo: primeiro os do próprio pedido.
   - Um orçamento ou um PAT que não existe no registo não se grava: a mensagem aparece junto do campo e a base de dados
     fica como estava (versão e folha). Um orçamento vazio é permitido (nem toda a obra tem orçamento).
   - Com valores que existem, a folha grava orcamento, pat, estado (aberta, concluida, faturada ou cancelada), dataExecucao
     e fatura em dados.folha; recarregar a página e abrir outra vez mostra o mesmo.
   - O técnico não vê o campo da fatura (nem a opção «Faturada»); a folha é para ele só para ler (decisão do dono de
     06/12/2026) e abri-la não grava nada, por isso a fatura que lá estava fica.
   - Na impressão os valores saem em texto simples (o estado e a data de execução em .so-print).
   - Guardar sem mudar nada não grava versão nova nem linha no histórico, e a folha «Para a visita» não fala em débito
     (conta o estado do pedido, não a vista escolhida no ecrã).
   - Nenhum erro de JavaScript nem na consola.
   Uso: node website/tests/registo-folha.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const pedido = async (id) => (await bd.json(`select id, versao, dados from pedidos where id = '${id}'`))[0] || null;
const hoje = new Date().toISOString().slice(0, 10);
const ORC1 = `ORC0001_${ANO}`, ORC2 = `ORC0002_${ANO}`, PAT1 = `034/${ANO}`, PAT2 = `035/${ANO}`;

// A folha do pedido, como uma pessoa: Pedidos, a linha, o botão «Folha de obra» (ou «Abrir»).
async function abreFolha(page, id) {
  await espera(300);
  // Depois de recarregar, o pedido que estava aberto volta aberto.
  if (await page.$eval('#sheetWrap', (e) => e.hidden)) {
    await page.click('#rail-gerir');
    await page.waitForSelector(`tr.tb-r[data-id="${id}"]`);
    await page.click(`tr.tb-r[data-id="${id}"] td.tb-cli button`);
  }
  await page.waitForSelector('#sheetWrap .acao button:has-text("Folha de obra"), #sheetWrap .acao button:has-text("Abrir")');
  await page.click('#sheetWrap .acao:has-text("Folha de obra") button');
  await page.waitForSelector('#folhaWrap:not([hidden]) #folha input');
  await espera(150);
}
const opcoes = (page, campo) => page.$$eval(`#folha datalist[id="f-lista-${campo}"] option`, (o) => o.map((x) => x.value));
const erroVisivel = (page, campo) => page.$eval(`#f-err-${campo}`, (e) => (!e.hidden && e.textContent.trim()) || '').catch(() => '');
const fechaFolha = async (page) => { await page.evaluate(() => { if (!document.getElementById('folhaWrap').hidden) document.getElementById('folhaFechar').click(); }); await espera(200); };

try {
  await prepara('registo-folha');
  // A numeração das folhas continua num ponto de partida (config «tarifas»), como na produção; dois PAT, para a lista ter
  // de onde escolher (dados inventados).
  await bd.sql(`insert into config (chave, valor) values ('tarifas', '{"ultimaFolha":159,"ultimaFolhaAno":${ANO}}')`);
  await bd.sql(`update pedidos set dados = dados || '{"pat":"${PAT1}"}'::jsonb where id = '${PED(3)}';
                update pedidos set dados = dados || '{"pat":"${PAT2}"}'::jsonb where id = '${PED(5)}'`);
  const ctx = await aparelho({ largura: 1440, altura: 1000 });
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept()); // «Fechar mesmo assim?» com alterações por guardar
  await entra(page, CONTAS.escritorio);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await page.waitForLoadState('networkidle');
  const id = PED(4);

  // 1. As listas.
  await abreFolha(page, id);
  const lo = await opcoes(page, 'orcamento'), lp = await opcoes(page, 'pat');
  ok(lo[0] === ORC2 && lo.includes(ORC1) && lo.length === 2, '1: a lista de orçamentos tem os do registo, o do pedido primeiro', lo);
  ok(lp.includes(PAT1) && lp.includes(PAT2) && lp.length === 2, '1: a lista de PAT tem os do registo', lp);
  ok((await page.inputValue('#f-orcamento')) === ORC2, '1: o orçamento do pedido vem escolhido', await page.inputValue('#f-orcamento'));
  const estados = await page.$$eval('#f-estado option', (o) => o.map((x) => x.value + '=' + x.textContent));
  ok(estados.join('|') === 'aberta=Aberta|concluida=Concluída|faturada=Faturada|cancelada=Cancelada', '1: o estado é uma lista fechada de quatro', estados);
  ok(await page.$('#f-dataExecucao[type=date]') !== null, '1: a data de execução é um campo de data');
  ok(await page.$('#f-fatura') !== null, '1: o escritório vê o n.º da fatura');

  // 2. Um orçamento que não existe: recusado, junto do campo, e nada se grava.
  await page.fill('#f-orcamento', `ORC9999_${ANO}`);
  await page.click('#folhaGuardar');
  await espera(400);
  ok((await erroVisivel(page, 'orcamento')) === 'Esse orçamento não existe no registo.', '2: a mensagem aparece junto do campo', await erroVisivel(page, 'orcamento'));
  let p = await pedido(id);
  ok(p && p.versao === 1 && !p.dados.folha, '2: na base de dados o pedido fica como estava (versão 1, sem folha)', p && [p.versao, p.dados.folha]);

  // 3. Um PAT que não existe: o mesmo.
  await page.fill('#f-orcamento', ORC1);
  await page.fill('#f-pat', `999/${ANO}`);
  await page.click('#folhaGuardar');
  await espera(400);
  ok((await erroVisivel(page, 'pat')) === 'Esse PAT não existe no registo.', '3: a mensagem do PAT aparece junto do campo', await erroVisivel(page, 'pat'));
  ok((await erroVisivel(page, 'orcamento')) === '', '3: o orçamento certo já não mostra erro', await erroVisivel(page, 'orcamento'));
  p = await pedido(id);
  ok(p && p.versao === 1 && !p.dados.folha, '3: na base de dados continua sem folha', p && [p.versao, p.dados.folha]);

  // 4. Com valores que existem, grava tudo.
  await page.fill('#f-pat', PAT1);
  await page.selectOption('#f-estado', 'concluida');
  await page.fill('#f-dataExecucao', hoje);
  await page.fill('#f-fatura', `FT 7/${ANO}`);
  await page.click('#folhaGuardar');
  p = await ateQue(async () => { const x = await pedido(id); return x && x.dados.folha ? x : null; });
  const f = (p && p.dados.folha) || {};
  ok(p && p.versao === 2, '4: gravada com controlo de versão (versão 2)', p && p.versao);
  ok(f.orcamento === ORC1 && f.pat === PAT1 && f.estado === 'concluida' && f.dataExecucao === hoje && f.fatura === `FT 7/${ANO}`,
    '4: folha.orcamento, pat, estado, dataExecucao e fatura gravados', f);
  ok((await erroVisivel(page, 'orcamento')) === '' && (await erroVisivel(page, 'pat')) === '', '4: sem mensagens de erro');

  // 5. Um orçamento vazio é permitido.
  await page.fill('#f-orcamento', '');
  await page.click('#folhaGuardar');
  p = await ateQue(async () => { const x = await pedido(id); return x && x.versao >= 3 ? x : null; });
  ok(p && p.versao === 3 && p.dados.folha.orcamento === '', '5: sem orçamento também se grava (nem toda a obra tem orçamento)', p && [p.versao, p.dados.folha && p.dados.folha.orcamento]);

  // 6. Impressão: o texto simples.
  await page.fill('#f-orcamento', ORC2);
  await page.evaluate(() => document.body.classList.add('a-imprimir'));
  await page.emulateMedia({ media: 'print' });
  const imp = await page.evaluate(() => {
    const vis = (e) => !!e && getComputedStyle(e).display !== 'none';
    const so = [...document.querySelectorAll('#folha .so-print')].filter(vis).map((e) => e.textContent.trim());
    const val = (i) => { const e = document.getElementById(i); return e ? e.value : null; };
    return { so, orc: val('f-orcamento'), pat: val('f-pat'), fatura: val('f-fatura'), selVisivel: vis(document.getElementById('f-estado')), dataVisivel: vis(document.getElementById('f-dataExecucao')) };
  });
  ok(imp.so.includes('Concluída'), '6: na impressão o estado sai em texto', imp);
  ok(imp.so.includes(hoje.split('-').reverse().join('.')), '6: na impressão a data de execução sai em texto (dd.mm.aaaa)', imp.so);
  ok(imp.orc === ORC2 && imp.pat === PAT1 && imp.fatura === `FT 7/${ANO}`, '6: o orçamento, o PAT e a fatura saem como texto dos campos', imp);
  ok(!imp.selVisivel && !imp.dataVisivel, '6: o seletor e o campo de data não saem na impressão', imp);
  await page.evaluate(() => document.body.classList.remove('a-imprimir'));
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => { document.getElementById('folhaFechar').click(); });
  await espera(200);
  await page.evaluate(() => { const c = [...document.querySelectorAll('button')].find((b) => /Fechar mesmo|Sim|OK/.test(b.textContent)); if (c) c.click(); });

  // 7. Depois de recarregar, a folha mostra o que está na base de dados.
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await abreFolha(page, id);
  ok((await page.inputValue('#f-estado')) === 'concluida' && (await page.inputValue('#f-dataExecucao')) === hoje && (await page.inputValue('#f-pat')) === PAT1,
    '7: depois de recarregar, a folha mostra o estado, a data e o PAT gravados');
  await fechaFolha(page);

  // 8. O técnico: sem fatura, e a fatura gravada não se perde.
  const ctxT = await aparelho({ largura: 1440, altura: 1000 });
  const pageT = await abre(ctxT);
  await entra(pageT, CONTAS.tecnico);
  await pageT.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
  await pageT.waitForLoadState('networkidle');
  await abreFolha(pageT, id);
  ok(await pageT.$('#f-fatura') === null, '8: o técnico não vê o campo da fatura');
  ok(!/Factura|Fatura/.test(await pageT.$eval('#folha', (e) => e.innerText)), '8: nem o texto «Factura Nº» na folha');
  const estT = await pageT.$$eval('#f-estado option', (o) => o.map((x) => x.value));
  ok(!estT.includes('faturada'), '8: nem a opção «Faturada»', estT);
  // Decisão do dono de 06/12/2026: a folha do técnico é só para ler (não escolhe o orçamento, não muda datas, não grava).
  const v8 = (await pedido(id)).versao;
  ok(await pageT.$eval('#f-orcamento', (e) => e.disabled) && await pageT.$eval('#f-dataExecucao', (e) => e.disabled) && await pageT.$eval('#f-estado', (e) => e.disabled),
    '8: o técnico vê o orçamento, a execução e o estado, mas fechados (só para ler)');
  ok(await pageT.$eval('#folhaGuardar', (e) => e.hidden) && await pageT.$eval('#folhaImprimir', (e) => e.hidden), '8: e sem «Guardar» nem «Guardar e imprimir»');
  await espera(500);
  p = await pedido(id);
  ok(p.versao === v8 && p.dados.folha.fatura === `FT 7/${ANO}`, '8: abrir a folha não grava nada e a fatura que lá estava fica intacta', p && [p.versao, v8, p.dados.folha.fatura]);

  // 9. Guardar sem mudar nada não grava versão nova nem linha no histórico (imprime na mesma); na folha «Para a visita»
  // a linha do histórico não fala em débito, porque nada se debita ao cliente numa folha de visita.
  const id2 = PED(2);
  await page.click('#btnClose'); // fecha o pedido que ficou aberto
  await abreFolha(page, id2);
  await page.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; }; });
  await page.click('#folhaImprimir');
  p = await ateQue(async () => { const x = await pedido(id2); return x && x.dados.folha ? x : null; });
  ok(p && p.dados.folha && p.versao === 2, '9: a primeira vez grava a folha (versão 2)', p && [p.versao, !!p.dados.folha]);
  const v9 = p.versao, h9 = p.dados.historico.length;
  ok(/^Folha de obra \d+\/\d{4} aberta/.test(p.dados.historico[h9 - 1].texto), '9: o histórico regista a abertura da folha', p.dados.historico[h9 - 1]);
  await page.click('#folhaImprimir');
  await espera(700);
  await page.click('#folhaGuardar');
  await espera(700);
  p = await pedido(id2);
  ok(p.versao === v9 && p.dados.historico.length === h9, '9: «Guardar e imprimir» e «Guardar» sem mudar nada não gravam versão nova nem linha no histórico', [p.versao, v9, p.dados.historico.length, h9]);
  ok(await page.evaluate(() => window.__imp) === 2, '9: e o «Guardar e imprimir» imprime na mesma', await page.evaluate(() => window.__imp));
  await page.fill('input[aria-label="Observações"], textarea[aria-label="Observações"]', 'Chave na receção (teste)');
  await page.click('#folhaGuardar');
  p = await ateQue(async () => { const x = await pedido(id2); return x && x.versao > v9 ? x : null; });
  ok(p && p.versao === v9 + 1 && p.dados.folha.observacoes === 'Chave na receção (teste)', '9: mudar um campo grava uma versão nova', p && [p.versao, p.dados.folha.observacoes]);
  const ult9 = p ? p.dados.historico[p.dados.historico.length - 1].texto : '';
  ok(/^Folha de obra \d+\/\d{4} atualizada$/.test(ult9), '9: a linha do histórico da folha de visita não fala em débito', ult9);
  await fechaFolha(page);
  // O que conta é a folha ser de depois da visita (o pedido já em execução), não a vista escolhida no ecrã: na vista
  // «Para a visita», a linha do histórico continua a dizer o que fica a debitar.
  // (recarrega-se para a página ter a versão mais recente do pedido)
  await page.click('#btnClose');
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await page.waitForLoadState('networkidle');
  await abreFolha(page, id);
  const v9b = (await pedido(id)).versao;
  await page.click('#folhaModoVisita');
  await page.fill('input[aria-label="Observações"], textarea[aria-label="Observações"]', 'Chave na receção (teste 2)');
  await page.click('#folhaGuardar');
  p = await ateQue(async () => { const x = await pedido(id); return x && x.versao > v9b ? x : null; });
  const ult9b = p ? p.dados.historico[p.dados.historico.length - 1].texto : '';
  ok(p && p.dados.folha.totalDebito > 0 && /^Folha de obra \d+\/\d{4} atualizada \(.+ a debitar\)$/.test(ult9b), '9: a folha de depois da visita, vista «Para a visita», diz no histórico o que fica a debitar', [p && p.dados.folha.totalDebito, ult9b]);
  await fechaFolha(page);

  ok(ctx.erros.length === 0 && ctxT.erros.length === 0, 'sem erros de JavaScript', [ctx.erros, ctxT.erros]);
  ok(ctx.consola.length === 0 && ctxT.consola.length === 0, 'sem erros na consola', [ctx.consola, ctxT.consola]);
  await fim();
} catch (e) { await rebentou(e); }
