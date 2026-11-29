/* Registo: um pedido novo e a mudança de estado pelo caminho normal da página, confirmados no Postgres local
   (website/tests/registo/: SQL de produção, dados inventados, stub do Supabase com RLS a sério).
   - O escritório abre «Novo pedido» (o «+» da barra), escreve cliente, contacto, morada e tipo, e «Registar pedido»:
     o pedido fica na base de dados com o número seguinte (PED0007 do ano, a semente tem 6), versão 1, estado Novo,
     dono e próxima ação; o evento «Pedido registado em Novo» fica em eventos com o email de quem gravou; o gatilho de
     seguimentos.sql cria o primeiro contacto (sequência A) para esse pedido.
   - No próximo passo, «Precisa de visita» e «Confirmar»: versão 2, estado «Visita por marcar», a próxima ação do
     formulário, o evento «Novo → Visita por marcar» com o estado novo; o histórico do pedido mostra a mudança.
   - Recarregar a página: a lista mostra o pedido no estado novo (veio da base de dados, não da memória da página).
   - Tudo pelo RPC guardar_pedido, com a sessão do escritório; nenhum erro de JavaScript nem na consola.
   Uso: node website/tests/registo-estado.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, stub, bd, CONTAS, PED } from './registo/comum.mjs';

const pedido = async (id) => (await bd.json(`select id, versao, atualizado_por, dados from pedidos where id = '${id}'`))[0] || null;
const eventos = async (id) => bd.json(`select texto, estado, por from eventos where pedido_id = '${id}' order by id`);

try {
  await prepara('registo-estado');
  const ctx = await aparelho();
  const page = await abre(ctx);
  await entra(page, CONTAS.escritorio);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await page.waitForLoadState('networkidle');
  const novoId = PED(7);

  // 1. Pedido novo pelo formulário.
  await page.click('#railNovo');
  await page.waitForSelector('#d-cliente');
  ok((await page.textContent('#sheetSub')).trim() === novoId, '1: o formulário propõe o número seguinte', await page.textContent('#sheetSub'));
  await page.fill('#d-cliente', 'Cliente Novo de Teste');
  await page.fill('#d-contacto', '900 000 099');
  await page.fill('#d-localidade', 'Rua Inventada 99, 1000-099 Lisboa');
  await page.selectOption('#d-tipo', 'reparacao');
  await page.fill('#n-acao', 'Ligar para combinar a visita');
  stub.limpa();
  await page.click('#t-ok');
  await page.waitForFunction((id) => location.hash === '#p/' + id, novoId, { timeout: 8000 }).catch(() => {});
  await page.waitForLoadState('networkidle');
  let p = await pedido(novoId);
  ok(p && p.versao === 1, '1: o pedido novo fica na base de dados com a versão 1', p && p.versao);
  ok(p && p.dados.estado === 'novo' && p.dados.cliente === 'Cliente Novo de Teste' && p.dados.tipo === 'reparacao' && p.dados.contacto === '900 000 099',
    '1: com o estado Novo e os dados do formulário', p && p.dados);
  ok(p && p.dados.dono === CONTAS.escritorio.nome && p.dados.proximaAcao === 'Ligar para combinar a visita' && /^\d{4}-\d{2}-\d{2}$/.test(p.dados.dataProximaAcao || ''),
    '1: com dono, próxima ação e data', p && [p.dados.dono, p.dados.proximaAcao, p.dados.dataProximaAcao]);
  ok(p && p.atualizado_por === CONTAS.escritorio.email, '1: gravado pela conta do escritório', p && p.atualizado_por);
  let ev = await eventos(novoId);
  ok(ev.length === 1 && /^Pedido registado em Novo/.test(ev[0].texto) && ev[0].estado === 'novo' && ev[0].por === CONTAS.escritorio.email,
    '1: o evento «Pedido registado em Novo» fica em eventos', ev);
  const seg = await bd.json(`select sequencia, estado from seguimentos where pedido_id = '${novoId}'`);
  ok(seg.some((s) => s.sequencia === 'A'), '1: o gatilho de seguimentos cria o primeiro contacto (A)', seg);
  ok(stub.registo.some((r) => r.caminho === '/rest/v1/rpc/guardar_pedido' && r.status === 200 && r.email === CONTAS.escritorio.email),
    '1: gravado pelo RPC guardar_pedido com a sessão do escritório', stub.registo.map((r) => `${r.metodo} ${r.caminho} ${r.status}`));

  // 2. Mudar o estado pelo próximo passo.
  await page.waitForSelector('#sheetWrap button:has-text("Precisa de visita")');
  await page.click('#sheetWrap button:has-text("Precisa de visita")');
  await page.waitForSelector('#t-acao');
  await espera(400);
  await page.fill('#t-acao', 'Combinar o dia da visita de teste');
  await page.click('#t-ok');
  await page.waitForFunction(() => /Visita por marcar/.test(document.getElementById('sheetWrap').innerText), null, { timeout: 8000 });
  await page.waitForLoadState('networkidle');
  console.log(await page.evaluate(() => [...document.querySelectorAll('#sheetWrap .err, #t-err, .toast')].map(x => x.id + ':' + x.textContent + ':' + x.hidden)), await page.evaluate(() => [...document.querySelectorAll('[id=t-ok]')].length), await page.inputValue('#t-data'), await page.inputValue('#t-dono'));
  p = await pedido(novoId);
  ok(p && p.versao === 2 && p.dados.estado === 'visita_por_marcar', '2: na base de dados: versão 2, estado «Visita por marcar»', p && [p.versao, p.dados.estado]);
  ok(p && p.dados.proximaAcao === 'Combinar o dia da visita de teste', '2: com a próxima ação escrita no passo', p && p.dados.proximaAcao);
  ev = await eventos(novoId);
  ok(ev.length === 2 && /^Novo → Visita por marcar/.test(ev[1].texto) && ev[1].estado === 'visita_por_marcar' && ev[1].por === CONTAS.escritorio.email,
    '2: o evento da mudança fica em eventos, com o estado novo', ev);
  const hist = await page.$eval('#sheetWrap', (x) => x.innerText);
  ok(/Novo → Visita por marcar/.test(hist), '2: o histórico do pedido mostra a mudança');

  // 3. Depois de recarregar, a lista vem da base de dados.
  await page.goto(page.url().replace(/#.*$/, '') + '#gerir');
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await page.click('#rail-gerir');
  await page.waitForSelector(`tr.tb-r[data-id="${novoId}"]`);
  const linha = await page.$eval(`tr.tb-r[data-id="${novoId}"]`, (x) => x.innerText);
  ok(/Cliente Novo de Teste/.test(linha) && /Visita por marcar/.test(linha), '3: depois de recarregar, a lista mostra o pedido no estado novo', linha);
  await espera(200);

  ok(ctx.erros.length === 0, 'sem erros de JavaScript', ctx.erros);
  ok(ctx.consola.length === 0, 'sem erros na consola', ctx.consola);
  await fim();
} catch (e) { await rebentou(e); }
