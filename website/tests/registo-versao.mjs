/* Registo: controlo de versão quando dois aparelhos gravam o mesmo pedido a partir da mesma leitura (o
   guardar_pedido de migracao.sql recusa uma versão antiga com «conflito»). Confirma o comportamento de hoje, sem o mudar:
   - dois aparelhos (o chefe e o escritório) abrem o PED0001 na versão 1;
   - o chefe passa-o a «Visita por marcar»: versão 2 na base de dados;
   - o escritório, ainda com a leitura antiga (o stub não manda mudanças pelo tempo real), muda a próxima ação a partir
     da versão 1: a base de dados recusa (o RPC responde 400 com «conflito»), nada do escritório fica gravado nem nos
     eventos, o formulário diz quem alterou o pedido entretanto e o que lá está agora, e fica aberto, e a página
     relê os pedidos: a folha passa a mostrar «Visita por marcar»;
   - depois de reler, a mesma mudança do escritório grava por cima da versão 2 (versão 3), com o evento dele.
   Ainda: chamar o guardar_pedido com uma versão antiga diretamente na base de dados (com as claims do escritório) dá o
   mesmo erro «conflito» (SQLSTATE P0001).
   Uso: node website/tests/registo-versao.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, maisDaFicha } from './registo/comum.mjs';

const ID = PED(1);
const pedido = async () => (await bd.json(`select versao, atualizado_por, dados from pedidos where id = '${ID}'`))[0];
const eventos = async () => bd.json(`select texto, por from eventos where pedido_id = '${ID}' order by id`);

async function abrePedido(ctx, conta) {
  const page = await abre(ctx, '#p/' + ID);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForSelector('#sheetWrap #fichaFalta');
  await page.waitForLoadState('networkidle');
  return page;
}

try {
  await prepara('registo-versao');
  const ctxA = await aparelho(), ctxB = await aparelho();
  const a = await abrePedido(ctxA, CONTAS.chefe);
  const b = await abrePedido(ctxB, CONTAS.escritorio);
  ok((await pedido()).versao === 1, '0: os dois aparelhos leram o pedido na versão 1');

  // 1. O chefe grava primeiro.
  await maisDaFicha(a, 'Precisa de visita');
  await formularioPronto(a, '#t-acao');
  await a.click('#t-ok');
  let p = await ateQue(async () => { const x = await pedido(); return x.versao === 2 ? x : null; });
  ok(p && p.dados.estado === 'visita_por_marcar' && p.atualizado_por === CONTAS.chefe.email, '1: o chefe grava: versão 2, «Visita por marcar»', p && [p.versao, p.dados.estado]);
  const evAntes = await eventos();

  // 2. O escritório grava a partir da versão 1: recusado.
  ok(/Novo/.test(await b.$eval('#sheetWrap .est-barra [aria-current="step"]', (x) => x.textContent)), '2: o escritório ainda vê o pedido em Novo (leitura antiga)');
  stub.limpa();
  await maisDaFicha(b, 'Mudar a próxima ação');
  await formularioPronto(b, '#t-acao');
  await b.fill('#t-acao', 'Ação escrita pelo escritório');
  await b.click('#t-ok');
  await b.waitForFunction(() => { const e = document.getElementById('t-err'); return e && !e.hidden && e.textContent.trim() !== ''; }, null, { timeout: 8000 }).catch(() => {});
  const erro = await b.$eval('#t-err', (x) => x.textContent).catch(() => '');
  // Os dois mudaram a próxima ação: não há como juntar. (O que não é o mesmo campo junta-se sozinho: registo-juntar.)
  ok(erro.startsWith('Chefe Teste mudou este pedido entretanto. Próxima ação: «' + p.dados.proximaAcao + '»') && /Confere, e grava outra vez/.test(erro), '2: o formulário diz que alguém alterou o pedido entretanto, o quê e o que fazer', erro);
  const rpc = stub.registo.find((r) => r.caminho === '/rest/v1/rpc/guardar_pedido');
  ok(rpc && rpc.status === 400 && /conflito/.test(rpc.erro || ''), '2: a base de dados recusou a versão antiga com «conflito»', rpc);
  p = await pedido();
  ok(p.versao === 2 && p.dados.proximaAcao !== 'Ação escrita pelo escritório' && p.atualizado_por === CONTAS.chefe.email, '2: nada do escritório ficou gravado', [p.versao, p.dados.proximaAcao]);
  const evDepois = await eventos();
  ok(evDepois.length === evAntes.length, '2: nenhum evento novo', evDepois.slice(evAntes.length));
  ok(await b.isVisible('#t-acao'), '2: o formulário fica aberto, com o que se escreveu');
  ok(await ateQue(() => stub.registo.some((r) => r.caminho.startsWith('/rest/v1/pedidos?select=id,dados,versao'))), '2: a página relê os pedidos depois da recusa');
  ctxB.consola = ctxB.consola.filter((m) => !/status of 400/.test(m)); // a resposta 400 do conflito é a esperada

  // 3. Depois de reler, a mesma mudança grava (versão 3).
  await b.click('#sheetWrap button:text-is("Voltar")');
  await b.waitForFunction(() => /Visita por marcar/.test(document.querySelector('#sheetWrap .est-barra [aria-current="step"]').textContent), null, { timeout: 8000 });
  ok(true, '3: depois de reler, a folha do escritório mostra «Visita por marcar»');
  await maisDaFicha(b, 'Mudar a próxima ação');
  await formularioPronto(b, '#t-acao');
  await b.fill('#t-acao', 'Ação escrita pelo escritório');
  await b.click('#t-ok');
  p = await ateQue(async () => { const x = await pedido(); return x.versao === 3 ? x : null; });
  ok(p && p.dados.proximaAcao === 'Ação escrita pelo escritório' && p.dados.estado === 'visita_por_marcar' && p.atualizado_por === CONTAS.escritorio.email,
    '3: com a versão nova, a mudança do escritório grava (versão 3) sem desfazer a do chefe', p && [p.versao, p.dados.estado, p.dados.proximaAcao]);
  const ev = await eventos();
  ok(ev.length === evAntes.length + 1 && ev[ev.length - 1].por === CONTAS.escritorio.email && /^Próxima ação: Ação escrita pelo escritório/.test(ev[ev.length - 1].texto),
    '3: o evento do escritório fica registado', ev.slice(-1));

  // 4. Diretamente na base de dados, com as claims do escritório: versão antiga, «conflito».
  let codigo = null, msg = '';
  try {
    await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.escritorio.email}"}';
      select guardar_pedido('${ID}', (select dados || '{"estado":"novo"}' from public.pedidos where id = '${ID}'), 1, 'teste'); commit;`);
  } catch (e) { codigo = e.code; msg = e.message; }
  ok(codigo === 'P0001' && /conflito/.test(msg), '4: guardar_pedido com uma versão antiga dá «conflito» (P0001)', [codigo, msg]);
  ok((await pedido()).versao === 3, '4: e não muda o pedido');

  await espera(200);
  ok(ctxA.erros.length === 0 && ctxB.erros.length === 0, 'sem erros de JavaScript', ctxA.erros.concat(ctxB.erros));
  ok(ctxA.consola.length === 0 && ctxB.consola.length === 0, 'sem erros na consola (além do 400 do conflito)', ctxA.consola.concat(ctxB.consola));
  await fim();
} catch (e) { await rebentou(e); }
