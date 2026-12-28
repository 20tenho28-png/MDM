/* Registo: Hoje, Números, Definições e a folha do pedido dizem a mesma coisa (Postgres local, stub do Supabase;
   website/tests/registo/). Cada ponto reproduz um defeito achado nos testes de 01/12/2026.
   - 4: o seguimento do orçamento enviado ao Cliente Fictício Gama está atrasado para o motor de seguimentos; Hoje, o
     separador Seguimentos, Números («Seguimentos de hoje») e o relógio do pedido dizem o mesmo (atrasado, não «Faltam 24 h»).
   - 6: «Atrasados» conta só o prazo passado; o alerta de um pedido a vermelho diz a razão (ação com a data passada, sem
     próxima ação) em vez do tempo que falta.
   - 7: no tablet, o chefe vê o mosaico «Atrasados» uma só vez.
   - 5: em Faturado, «Pagamento recebido» é o botão à vista do escritório; o técnico não o tem à vista.
   - 10: o menu «Passo» da tabela oferece «Perdido» em Novo e em Em execução, e mantém os fechos sem fatura.
   - 8 e 9: dois pedidos novos ao mesmo tempo: o segundo fica com o número seguinte sem perder o que escreveu; o pedido novo
     fica no endereço da página (#p/...).
   - 3 e 11: gravar os prazos não apaga o que se escreveu em «Probabilidade de fecho» e em «Objetivos»; o objetivo mensal da
     semente ({}), que não é um número, aparece vazio e não impede de gravar.
   - 4 (Números): «Fora do prazo» (supabase/painel.sql, v_itens) usa a mesma data de seguimento: o Gama conta como fora do
     prazo na tabela, no passo e na fila, tal como em Hoje e no relógio.
   - 4 (fim do dia): no dia do seguimento, depois das 18:00, o relógio ainda diz «Vence hoje», como Números e «Enviar hoje».
   - 4 (perdido): quando o próximo da sequência é a perda automática, o relógio não lhe chama «próximo seguimento».
   Os pedidos da semente ficam com datas que não dependem da hora do dia (o relógio de cada pedido recomeça agora).
   Uso: node website/tests/registo-hoje-numeros.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const antes = () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } };
const pedido = async (id) => (await bd.json(`select id, versao, dados from pedidos where id = '${id}'`))[0] || null;
const config = async (chave) => (await bd.json(`select valor, versao from config where chave = '${chave}'`))[0] || null;
const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();

async function entrar(conta, opcoes) {
  const ctx = await aparelho({ antes, ...(opcoes || {}) });
  const page = await abre(ctx, '#hoje');
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
const vista = async (page, v) => {
  await page.evaluate((h) => { location.hash = '#' + h; }, v);
  await page.waitForSelector('#v-' + v, { state: 'visible', timeout: 5000 }).catch(() => {});
  await espera(300);
};
const recarrega = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));
const texto = (page, sel) => page.$eval(sel, (x) => x.innerText.replace(/\s+/g, ' ').trim()).catch(() => null);

try {
  await prepara('registo-hoje-numeros');

  // Preparação (antes de abrir a página): só o Gama (espera_cliente, orçamento enviado) fica com o relógio de há dias; nos
  // outros o relógio recomeça agora (nenhum está atrasado pelo prazo). O Alfa fica com a ação marcada para trás e o Beta sem
  // próxima ação: ficam a vermelho sem o prazo estar passado.
  await bd.sql(`
    update pedidos set dados = jsonb_set(dados, '{entrouNoEstado}', to_jsonb(to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
      where id <> '${PED(3)}';
    update pedidos set dados = jsonb_set(dados, '{dataProximaAcao}', to_jsonb(to_char(now() - interval '2 days', 'YYYY-MM-DD'))) where id = '${PED(1)}';
    update pedidos set dados = jsonb_set(jsonb_set(dados, '{proximaAcao}', '""'), '{dataProximaAcao}', 'null') where id = '${PED(2)}';
  `);
  // O envio do Gama fica a 10 dias: o 1.º seguimento é ao 3.º dia e passa para o dia útil seguinte (fins de semana e feriados,
  // no máximo quatro dias seguidos), por isso está sempre atrasado, seja que dia for. Com os 6 dias da semente, na segunda-feira
  // 28/12/2026 (a seguir ao Natal) calhava no próprio dia e a suite falhava.
  await bd.sql(`update seguimentos set ancora = public.seg_hoje() - 10, devido_em = public.seg_hoje() - 10, enviado_em = now() - interval '10 days'
    where pedido_id = '${PED(3)}' and sequencia = 'C' and numero = 0`);
  // A página só corre o motor depois das 07:00 (como a tarefa das 07:00); o teste corre-o já, para não depender da hora a que corre.
  await bd.sql(`select public.seg_diario(public.seg_hoje())`);
  const seg = await bd.json(`select p.id, q.devido::text as devido, q.tipo, q.sequencia, (select count(*) from v_seguimentos_hoje h where h.pedido_id = p.id) as hoje from pedidos p cross join lateral seg_proximo(p.id) q where p.id = '${PED(3)}'`);
  const hojeLisboa = (await bd.sql(`select (now() at time zone 'Europe/Lisbon')::date`)).trim();
  const devidoGama = (seg.find((s) => s.sequencia === 'C') || {}).devido;
  ok(devidoGama && devidoGama < hojeLisboa, 'preparação: o motor tem o seguimento do Gama devido antes de hoje', { seg, hojeLisboa });

  // ===== O escritório =====
  const E = await entrar(CONTAS.escritorio);
  const ep = E.page;

  // 4. Hoje, Seguimentos, Números e o relógio do pedido dizem o mesmo.
  const envHoje = await ateQue(async () => { const t = await texto(ep, '#hjEnv'); return t && /Gama/.test(t) ? t : null; });
  ok(!!envHoje, '4: Hoje › «Enviar hoje» lista o Gama', await texto(ep, '#hjEnv'));
  await vista(ep, 'seguimentos');
  ok(/Gama/.test((await texto(ep, '#sgHoje')) || ''), '4: Seguimentos lista o Gama', await texto(ep, '#sgHoje'));
  await vista(ep, 'painel');
  const numeros = await ateQue(async () => { const t = await texto(ep, '#pnFollow'); return t && /Gama/.test(t) ? t : null; });
  ok(!!numeros, '4: Números › «Seguimentos de hoje» lista o Gama (a mesma data do motor)', await texto(ep, '#pnFollow'));
  ok(/atraso|devido há/.test(numeros || ''), '4: e diz que está em atraso', numeros);
  const fora = await ep.$$eval('#pnAtrasos tbody tr', (xs) => xs.map((x) => Number(x.children[2].innerText.trim())));
  ok(fora.reduce((t, n) => t + n, 0) === 1, '4: Números › «Fora do prazo» conta o Gama (a mesma data), como Hoje e o relógio', fora);
  ok(/1 fora do prazo/.test((await texto(ep, '#pnPassos')) || ''), '4: e o passo do seguimento diz «1 fora do prazo»', await texto(ep, '#pnPassos'));
  if (/Ver de todos/.test((await texto(ep, '#pnFilaModo')) || '')) await ep.click('#pnFilaModo');
  const fila = (await texto(ep, '#pnFila')) || '';
  ok(/Gama/.test(fila) && /Fora do prazo/.test(fila), '4: e a fila de todos põe o Gama «Fora do prazo»', fila);
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, PED(3));
  await ep.waitForSelector('#sheetBody .clock .big', { state: 'visible' });
  const relogio = limpa(await ep.textContent('#sheetBody .clock'));
  ok(/Atrasado/.test(relogio) && !/Faltam/.test(relogio), '4: o relógio do pedido também diz atrasado, não «Faltam 24 h»', relogio);
  ok(/Próximo seguimento marcado para/.test(relogio), '4: e diz de onde vem a data (o motor de seguimentos)', relogio);
  await ep.click('#btnClose');

  // 6. «Atrasados» conta só o prazo passado; o alerta diz a razão.
  await vista(ep, 'hoje');
  const alertas = await ep.$$eval('#hjAl .hj-l', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean));
  const linhaDe = (nome) => alertas.find((t) => t.includes(nome)) || '';
  ok(/Atrasado/.test(linhaDe('Gama')) && !/Faltam/.test(linhaDe('Gama')), '6: o alerta do Gama diz que está atrasado', alertas);
  ok(/Ação com a data passada/.test(linhaDe('Alfa')) && !/Faltam|Vence/.test(linhaDe('Alfa')), '6: o alerta do Alfa diz «Ação com a data passada»', linhaDe('Alfa'));
  ok(/Sem próxima ação/.test(linhaDe('Beta')) && !/Faltam|Vence/.test(linhaDe('Beta')), '6: o alerta do Beta diz «Sem próxima ação»', linhaDe('Beta'));
  const tiles = await ep.$$eval('#hjKpis .kpi', (xs) => xs.map((x) => [x.querySelector('.k-l').innerText.trim(), x.querySelector('.k-v').innerText.trim()]));
  const atrasados = (tiles.find((t) => t[0].toLowerCase() === 'atrasados') || [])[1];
  ok(atrasados === '1', '6: «Atrasados» conta só o que passou o prazo (o Gama), não a ação atrasada nem a que falta', tiles);

  // 5. Faturado: «Pagamento recebido» à vista.
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, PED(5));
  await ep.waitForSelector('#sheetBody .passo-bar', { state: 'visible' });
  let bts = await ep.$$eval('#sheetBody .passo-bar .trans > button.btn', (xs) => xs.map((x) => x.innerText.trim()));
  ok(bts[0] === 'Pagamento recebido', '5: em Faturado, «Pagamento recebido» é o botão à vista do escritório', bts);
  await ep.click('#btnClose');

  // 10. O menu «Passo» da tabela: «Perdido» em Novo e em Em execução, e os fechos sem fatura continuam lá.
  await vista(ep, 'gerir');
  const menuPasso = async (n) => {
    await ep.click(`tr.tb-r[data-id="${PED(n)}"] td.tb-estado`);
    await ep.waitForSelector('.pop.menu button');
    const itens = await ep.$$eval('.pop.menu button', (xs) => xs.map((x) => x.textContent.trim()));
    await ep.keyboard.press('Escape');
    await ep.evaluate(() => document.body.click());
    return itens;
  };
  let itens = await menuPasso(1);
  ok(itens.includes('Perdido') && itens.includes('Resolvido ao telefone, sem fatura'), '10: Novo: o menu tem «Perdido» e «Resolvido ao telefone, sem fatura»', itens);
  itens = await menuPasso(4);
  ok(itens.includes('Perdido') && itens.includes('Fechar sem fatura (garantia, contrato)'), '10: Em execução: o menu tem «Perdido» e «Fechar sem fatura»', itens);
  itens = await menuPasso(3);
  ok(itens.includes('Perdido') && itens.includes('Recusou'), '10: Espera do cliente: o menu tem «Perdido» e «Recusou»', itens);

  // 8 e 9. Dois pedidos novos ao mesmo tempo, e o endereço do pedido novo.
  const C = await entrar(CONTAS.chefe);
  const cp = C.page;
  const preenche = async (page, nome) => {
    await page.click('#railNovo');
    await formularioPronto(page, '#d-cliente');
    await page.fill('#d-cliente', nome);
    await page.fill('#d-contacto', '900 000 099');
    await page.fill('#d-localidade', 'Rua Inventada 99, 1000-099 Lisboa');
    await page.selectOption('#d-tipo', 'reparacao');
    await page.fill('#d-desc','Avaria no aparelho de teste');
  };
  await preenche(ep, 'Cliente Primeiro de Teste');
  await preenche(cp, 'Cliente Segundo de Teste');
  ok(limpa(await ep.textContent('#sheetSub')) === PED(7) && limpa(await cp.textContent('#sheetSub')) === PED(7), '8: os dois formulários propõem o mesmo número', [await ep.textContent('#sheetSub'), await cp.textContent('#sheetSub')]);
  await ep.click('#t-ok');
  ok(!!(await ateQue(() => pedido(PED(7)))), '8: o primeiro grava o PED0007');
  ok((await ep.evaluate(() => location.hash)) === '#p/' + PED(7), '9: o pedido novo fica no endereço da página (#p/...)', await ep.evaluate(() => location.hash));
  await cp.click('#t-ok');
  const segundo = await ateQue(() => pedido(PED(8)));
  ok(!!segundo && segundo.dados.cliente === 'Cliente Segundo de Teste', '8: o segundo fica com o número seguinte, com o que escreveu', segundo && segundo.dados.cliente);
  const p7 = await pedido(PED(7));
  ok(p7 && p7.dados.cliente === 'Cliente Primeiro de Teste', '8: o primeiro pedido não foi tocado', p7 && p7.dados.cliente);
  await espera(300);
  ok(limpa(await cp.textContent('#sheetSub')).startsWith(PED(8)), '8: a folha do segundo mostra o número novo', await cp.textContent('#sheetSub'));
  ok((await cp.evaluate(() => location.hash)) === '#p/' + PED(8), '9: e o endereço também', await cp.evaluate(() => location.hash));

  // 3 e 11. Definições do chefe.
  cp.on('dialog', (d) => d.accept());
  if (await cp.isVisible('#sheetWrap')) await cp.click('#btnClose');
  await vista(cp, 'prazos');
  await cp.waitForSelector('#obj-anual');
  ok((await cp.inputValue('#obj-mensal')) === '', '11: o objetivo mensal que não é um número aparece vazio, não «[object Object]»', await cp.inputValue('#obj-mensal'));
  await cp.fill('#prob-novo', '15');
  await cp.fill('#obj-anual', '130000');
  const pz = Number((await cp.inputValue('#pz-novo-P3')).replace(',', '.'));
  await cp.fill('#pz-novo-P3', String(pz + 1));
  await cp.click('#btnPrazos');
  const prazos = await ateQue(async () => { const c = await config('prazos'); return c && c.valor && c.valor.valores && c.valor.valores.novo.P3 === pz + 1 ? c : null; });
  ok(!!prazos, '3: os prazos ficam gravados');
  await espera(500);
  ok((await cp.inputValue('#prob-novo')) === '15', '3: gravar os prazos não apaga a probabilidade escrita', await cp.inputValue('#prob-novo'));
  ok((await cp.inputValue('#obj-anual')) === '130000', '3: nem o objetivo anual escrito', await cp.inputValue('#obj-anual'));
  await cp.click('button:has-text("Guardar probabilidades")');
  const prob = await ateQue(async () => { const c = await config('probabilidades'); return c && c.valor && c.valor.novo === 15 ? c : null; });
  ok(!!prob, '3: «Guardar probabilidades» grava o valor escrito', await config('probabilidades'));
  await cp.click('button:has-text("Guardar objetivos")');
  const obj = await ateQue(async () => { const c = await config('objetivos'); return c && c.valor && c.valor.anual === 130000 ? c : null; });
  ok(!!obj, '11: «Guardar objetivos» grava (o mensal que não era número não o impede)', await config('objetivos'));
  ok(obj && (obj.valor.mensal === null || obj.valor.mensal === undefined), '11: e o mensal fica vazio', obj && obj.valor);

  // 3 (voltar atrás). Escrever e desfazer à mão não deixa a secção «mexida»: a alteração de um colega volta a aparecer. E um
  // objetivo guardado como texto com espaços («12 000») conta como o número que é.
  await cp.fill('#prob-novo', '40');
  await cp.fill('#prob-novo', '15');
  await bd.sql(`update config set valor = jsonb_set(valor, '{novo}', '20') where chave = 'probabilidades';
    update config set valor = '{"anual": "12 000", "mensal": {}}'::jsonb where chave = 'objetivos'`);
  await cp.evaluate(() => window.dispatchEvent(new Event('online'))); // o que um colega gravou chega com a leitura seguinte
  const chegou = await ateQue(async () => (await cp.inputValue('#prob-novo')) === '20' ? true : null, 8000);
  ok(!!chegou, '3: depois de desfazer à mão, a alteração de um colega volta a aparecer em «Probabilidade de fecho»', await cp.inputValue('#prob-novo'));
  ok((await cp.inputValue('#obj-anual')) === '12000', '11: um objetivo guardado como texto («12 000») aparece como o número', await cp.inputValue('#obj-anual'));

  // 7. No tablet, o chefe vê «Atrasados» uma só vez.
  const T = await entrar(CONTAS.chefe, { largura: 1024, altura: 768, tatil: true });
  await T.page.waitForSelector('#hjDono .kpi', { state: 'visible' });
  const rotulos = await T.page.$$eval('#hjKpis .kpi .k-l, #hjDono .kpi .k-l', (xs) => xs.map((x) => x.innerText.trim()));
  ok(rotulos.filter((t) => t.toLowerCase() === 'atrasados').length === 1, '7: no tablet o mosaico «Atrasados» aparece uma só vez', rotulos);

  // 5 (técnico). O técnico não tem «Pagamento recebido» à vista.
  const Tec = await entrar(CONTAS.tecnico);
  await Tec.page.evaluate((id) => { location.hash = '#p/' + id; }, PED(5));
  await Tec.page.waitForSelector('#sheetBody', { state: 'visible' });
  await espera(300);
  bts = await Tec.page.$$eval('#sheetBody .passo-bar .trans > button.btn', (xs) => xs.map((x) => x.innerText.trim()));
  ok(!bts.includes('Pagamento recebido'), '5: o técnico não tem «Pagamento recebido» à vista', bts);

  // 4 (perdido). Quando o próximo da sequência é a perda automática, o relógio não lhe chama «próximo seguimento».
  await bd.sql(`delete from seguimentos where pedido_id = '${PED(3)}' and numero > 0;
    insert into seguimentos (pedido_id, sequencia, ciclo, numero, ancora, devido_em, estado, enviado_em)
    select pedido_id, sequencia, ciclo, n, ancora, devido_em, 'enviado', enviado_em from seguimentos, generate_series(1, 3) n
    where pedido_id = '${PED(3)}' and numero = 0`);
  const perda = await bd.json(`select tipo from seg_proximo('${PED(3)}')`);
  ok(perda.length === 1 && perda[0].tipo === 'perdido', 'preparação: o motor tem a perda como próximo passo do Gama', perda);
  await ep.reload();
  await ep.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await ep.waitForLoadState('networkidle');
  await espera(800);
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, PED(3));
  await ep.waitForSelector('#sheetBody .clock .big', { state: 'visible' });
  const relPerda = limpa(await ep.textContent('#sheetBody .clock'));
  ok(!/Próximo seguimento marcado/.test(relPerda), '4: a data da perda automática não aparece como «próximo seguimento»', relPerda);

  // 4 (fim do dia). No dia do seguimento, depois das 18:00, o relógio ainda diz «Vence hoje» (não «Atrasado»), como Números
  // e «Enviar hoje». O relógio do aparelho fica parado a uma data de outro dia, às 20:00 em Lisboa.
  await bd.sql(`delete from seguimentos where pedido_id = '${PED(3)}' and numero > 0;
    insert into seguimentos (pedido_id, sequencia, ciclo, numero, ancora, devido_em, estado, assunto, rascunho)
    select pedido_id, sequencia, ciclo, 1, ancora, date '2026-11-18', 'pendente', 'Orçamento', 'Rascunho de teste' from seguimentos where pedido_id = '${PED(3)}' and numero = 0`);
  const Noite = await aparelho({ antes });
  await Noite.clock.setFixedTime(new Date('2026-11-18T20:00:00Z'));
  const np = await abre(Noite, '#hoje');
  await entra(np, CONTAS.escritorio);
  await np.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await np.waitForLoadState('networkidle');
  await espera(800);
  await np.evaluate((id) => { location.hash = '#p/' + id; }, PED(3));
  await np.waitForSelector('#sheetBody .clock .big', { state: 'visible' });
  const relNoite = limpa(await np.textContent('#sheetBody .clock'));
  ok(/Vence hoje/.test(relNoite) && !/Atrasado/.test(relNoite), '4: no dia do seguimento, depois das 18:00, o relógio diz «Vence hoje»', relNoite);
  ok(/marcado para 18\/11/.test(relNoite), '4: e a data é a do motor (18/11)', relNoite);
  await np.click('#btnClose');
  await vista(np, 'hoje');
  const tilesNoite = await np.$$eval('#hjKpis .kpi', (xs) => xs.map((x) => [x.querySelector('.k-l').innerText.trim(), x.querySelector('.k-v').innerText.trim()]));
  ok((tilesNoite.find((t) => t[0].toLowerCase() === 'atrasados') || [])[1] === '0', '4: e «Atrasados» não conta esse pedido', tilesNoite);

  // Entrega 3 (Definições): o dono dos pedidos do site escolhe-se entre o escritório e o chefe (o técnico não aparece) e
  // fica na configuração dos seguimentos.
  await vista(cp, 'prazos');
  await cp.waitForSelector('#sgc-dono-site', { state: 'attached', timeout: 8000 }).catch(() => {});
  const opDono = await cp.$$eval('#sgc-dono-site option', (xs) => xs.map((x) => x.value)).catch(() => []);
  ok(opDono.includes('Escritório Teste') && opDono.includes('Chefe Teste') && !opDono.includes('Técnico Teste') && opDono.includes(''),
    '3: Definições › Seguimentos tem «Dono dos pedidos do site», com o escritório e o chefe (sem o técnico) e a opção vazia', opDono);
  if (opDono.length) {
    await cp.selectOption('#sgc-dono-site', 'Escritório Teste');
    await cp.click('button:has-text("Guardar seguimentos")');
  }
  const cfgDono = await ateQue(async () => { const c = await config('seguimentos'); return c && c.valor && c.valor.donoSite === 'Escritório Teste' ? c : null; });
  ok(!!cfgDono, '3: «Guardar seguimentos» grava o dono dos pedidos do site', (await config('seguimentos') || {}).valor && (await config('seguimentos')).valor.donoSite);

  // Entrega 3 (Painel): «Escalados hoje» mostra o pedido do site sem resposta depois do prazo, só para ler.
  await bd.sql(`insert into pedidos (id, dados, versao, atualizado, atualizado_por) values ('PED0090_${ANO}', jsonb_build_object(
      'cliente', 'Cliente Fictício Escalado', 'contacto', '900 000 090', 'tipo', 'reparacao', 'origem', 'site', 'referenciaSite', 'REF-ESC-1', 'canal', 'telefone',
      'prioridade', 'P1', 'prioridadeEntrada', 'P1', 'dono', null, 'estado', 'novo', 'porConfirmar', false,
      'entrouNoEstado', to_char((now() - interval '7 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'criado', to_char((now() - interval '7 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'dataPedido', to_char(now() - interval '7 days', 'YYYY-MM-DD'), 'proximaAcao', 'Responder ao cliente', 'dataProximaAcao', to_char(now() - interval '7 days', 'YYYY-MM-DD'),
      'acumuladoH', 0, 'historico', '[]'::jsonb), 1, now(), 'site');
    select public.seg_diario(public.seg_hoje());`);
  // Entrega 7 (preparação): o Gama fica com email, e o pedido do site fica marcado como possível duplicado do Alfa.
  await bd.sql(`update pedidos set dados = dados || '{"email": "Gama.Teste@Exemplo.invalid"}'::jsonb where id = '${PED(3)}';
    update pedidos set dados = dados || jsonb_build_object('possivelDuplicado', jsonb_build_object('de', '${PED(1)}', 'por', 'telefone')) where id = 'PED0090_${ANO}';`);
  const esc = await pedido(`PED0090_${ANO}`);
  ok(esc && /^Primeira resposta em atraso/.test(esc.dados.proximaAcao || '') && esc.dados.dono === 'Escritório Teste', 'preparação: a tarefa diária escalou o pedido do site e deu-lhe o dono escolhido', esc && [esc.dados.proximaAcao, esc.dados.dono]);
  const P = await entrar(CONTAS.escritorio);
  await vista(P.page, 'painel');
  const escTxt = await ateQue(async () => { const t = await texto(P.page, '#pnEscalados'); return t && /Escalado/.test(t) ? t : null; });
  ok(!!escTxt && /Primeira resposta em atraso|h úteis/.test(escTxt), '3: Números › «Escalados hoje» lista o pedido do site com a primeira resposta em atraso', await texto(P.page, '#pnEscalados'));
  ok((await P.page.$$('#pnEscalados button, #pnEscalados input, #pnEscalados select')).length <= (await P.page.$$('#pnEscalados .lp')).length,
    '3: o bloco é só de leitura (cada linha só abre o pedido)', null);

  // Entrega 7: «Já tem PEDxxxx aberto» no computador (não só no tablet), pelo telefone, pelo email e pelo nome.
  P.page.on('dialog', (d) => d.accept());
  await P.page.click('#railNovo');
  await formularioPronto(P.page, '#d-cliente');
  const avisoNovo = () => texto(P.page, '.ja-aberto');
  await P.page.fill('#d-cliente', 'Nome Inventado Diferente');
  await P.page.fill('#d-contacto', '+351 900 000 003');
  const porTel = await ateQue(async () => { const t = await avisoNovo(); return t && /Já tem/.test(t) ? t : null; });
  ok(!!porTel && porTel.includes(`Já tem ${PED(3)} aberto`) && /mesmo telefone/.test(porTel), '7: no computador, um telefone de um pedido aberto (noutro formato) mostra «Já tem … aberto»', porTel);
  await P.page.fill('#d-contacto', 'gama.teste@exemplo.invalid');
  const porMail = await ateQue(async () => { const t = await avisoNovo(); return t && /mesmo email/.test(t) ? t : null; });
  ok(!!porMail && porMail.includes(PED(3)), '7: e o email, sem contar maiúsculas', await avisoNovo());
  await P.page.fill('#d-contacto', '');
  await P.page.fill('#d-cliente', 'Cliente Fictício Alfa');
  const porNome = await ateQue(async () => { const t = await avisoNovo(); return t && t.includes(PED(1)) ? t : null; });
  ok(!!porNome, '7: e o nome, como antes', await avisoNovo());
  await P.page.fill('#d-cliente', 'Nome Inventado Diferente');
  await P.page.fill('#d-contacto', '900 000 777');
  await espera(300);
  ok(!/Já tem/.test((await avisoNovo()) || ''), '7: sem nada em comum, não há aviso', await avisoNovo());
  await P.page.click('#btnClose');
  await P.page.evaluate((id) => { location.hash = '#p/' + id; }, `PED0090_${ANO}`);
  await P.page.waitForSelector('#avisoDuplicado', { state: 'visible', timeout: 5000 }).catch(() => {});
  const avDup = await texto(P.page, '#avisoDuplicado');
  ok(!!avDup && avDup.includes(`Possível duplicado de ${PED(1)}`), '7: o pedido marcado como possível duplicado avisa na folha, com «Abrir»', avDup);
  await P.page.click('#btnClose');

  // Entrega 8: Números › «Primeiro contacto» mostra a mediana em horas úteis por canal.
  await bd.sql(`update pedidos set dados = dados || jsonb_build_object('ultimoContacto', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id = 'PED0090_${ANO}'`);
  ok(!!(await pedido(`PED0090_${ANO}`)).dados.primeiroContacto, 'preparação: o contacto grava o primeiro contacto do pedido do site', (await pedido(`PED0090_${ANO}`)).dados.primeiroContacto);
  await recarrega(P.page);
  await vista(P.page, 'painel');
  const linhaSite = await ateQue(async () => { const t = await texto(P.page, '#pnPrimeiro tr[data-canal="site"]'); return t && /h úteis/.test(t) ? t : null; });
  ok(!!linhaSite && /Site/.test(linhaSite) && /1 de 1/.test(linhaSite), '8: Números › «Primeiro contacto» mostra a mediana do site em horas úteis', await texto(P.page, '#pnPrimeiro'));
  ok(/Telefone/.test((await texto(P.page, '#pnPrimeiro')) || '') && /ainda sem dados/.test((await texto(P.page, '#pnPrimeiro')) || ''), '8: e os outros canais, com «ainda sem dados» onde não há primeiro contacto', await texto(P.page, '#pnPrimeiro'));

  // O único erro de rede esperado é o 409 do número repetido no ponto 8 (o navegador regista-o na consola do segundo aparelho).
  const erros = [E, C, T, Tec, P, { ctx: Noite }].flatMap((x) => x.ctx.erros), consola = [E, C, T, Tec, P, { ctx: Noite }].flatMap((x) => x.ctx.consola);
  const conflitos = consola.filter((m) => /status of 409/.test(m));
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  ok(conflitos.length === 1, '8: houve um só número repetido (409), e só esse', consola);
  ok(consola.length === conflitos.length, 'sem outros erros na consola', consola);
  await fim();
} catch (e) { await rebentou(e); }
