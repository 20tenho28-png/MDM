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
   Os pedidos da semente ficam com datas que não dependem da hora do dia (o relógio de cada pedido recomeça agora).
   Uso: node website/tests/registo-hoje-numeros.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const antes = () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } };
const pedido = async (id) => (await bd.json(`select id, versao, dados from pedidos where id = '${id}'`))[0] || null;
const config = async (chave) => (await bd.json(`select valor, versao from config where chave = '${chave}'`))[0] || null;
const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();

async function entrar(conta, opcoes) {
  const ctx = await aparelho({ antes, ...(opcoes || {}) });
  const page = await abre(ctx);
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

  // O único erro de rede esperado é o 409 do número repetido no ponto 8 (o navegador regista-o na consola do segundo aparelho).
  const erros = [E, C, T, Tec].flatMap((x) => x.ctx.erros), consola = [E, C, T, Tec].flatMap((x) => x.ctx.consola);
  const conflitos = consola.filter((m) => /status of 409/.test(m));
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  ok(conflitos.length === 1, '8: houve um só número repetido (409), e só esse', consola);
  ok(consola.length === conflitos.length, 'sem outros erros na consola', consola);
  await fim();
} catch (e) { await rebentou(e); }
