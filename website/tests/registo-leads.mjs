/* Registo: caixa única de leads (tarefa 4.3). Postgres local com os SQL de produção e dados inventados
   (website/tests/registo/), stub do Supabase, Chromium.
   - Hoje › Leads mostra ao chefe e ao escritório todas as leads ainda sem decisão (Novo, Visita por marcar, orçamento
     enviado à espera de resposta, pausa à espera do cliente) e nenhuma fechada, aceite, de contrato ou em obra.
   - Uma linha por lead: cliente, origem e canal, há quanto tempo entrou, último contacto e por que canal, dono, próxima
     ação e data, e os sinais (novo do site, possível duplicado, primeira resposta em atraso, cliente sem resposta há N
     dias, sem dono, sem próxima ação, ação atrasada).
   - Ordem por urgência: sem dono ou sem próxima ação, depois a primeira resposta em atraso, depois a ação atrasada,
     depois o cliente sem resposta, e no fim por antiguidade (a mais antiga primeiro).
   - Contador por sinal no topo, que também filtra; filtros rápidos por origem e por dono.
   - Uma ação principal por linha, conforme a situação («Definir próxima ação», «Responder» com o rascunho do canal certo,
     «Marcar visita» abre a agenda com o pedido escolhido, «Enviar seguimento»), e as outras no «⋯». Nada é enviado:
     só se abre o rascunho ou a ligação.
   - O técnico não vê o ecrã (nem pelo endereço). Sem rede, a lista continua com os dados em cache e «Definir próxima
     ação» fica na fila do aparelho até a rede voltar.
   - No modo simples, Hoje tem a entrada para as leads; o iPhone e o iPad mostram a lista sem deslizar para o lado.
   Os prazos da página dependem do relógio; os pedidos de teste entraram no estado há menos de uma hora, ou levam a marca
   da base de dados, para a ordem não depender da hora a que corre.
   Uso: node website/tests/registo-leads.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, ANO, listasDeHoje } from './registo/comum.mjs';

const IPHONE = { largura: 390, altura: 844, tatil: true };
const IPAD = { largura: 820, altura: 1180, tatil: true };
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const diaLx = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const isoHa = (horas) => new Date(Date.now() - horas * 3600000).toISOString();
const pedido = async (id) => (await bd.json(`select dados from public.pedidos where id = '${id}'`))[0].dados;
const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// O orçamento de L5 foi enviado há 10 dias completos, seja que hora for: a página conta o dia do envio a partir do meio-dia
// (hora de Lisboa), por isso antes do meio-dia o envio é de há 11 dias de calendário. O último contacto é esse meio-dia.
// (Antes, com o envio sempre há 10 dias de calendário, a suite dizia «há 9 dias» de manhã: AGENTES.md, secção 15.)
const meioDiaLx = (d) => [12, 11, 13].map((h) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00Z`))
  .find((t) => t.toLocaleTimeString('en-GB', { timeZone: 'Europe/Lisbon', hour12: false }).startsWith('12:')).toISOString();
const ENVIO_L5 = Date.now() - new Date(meioDiaLx(diaLx(-10))).getTime() >= 10 * 86400000 ? diaLx(-10) : diaLx(-11);
const MEIO_DIA_L5 = meioDiaLx(ENVIO_L5);

// As ligações que a página abre (WhatsApp, email, telefone) ficam guardadas em vez de saírem da página.
const prendeLigacoes = () => {
  window.__ligacoes = [];
  window.open = (u) => { window.__ligacoes.push(String(u)); return {}; };
  const clique = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (/^(mailto|tel|https?):/.test(this.href) && !/127\.0\.0\.1/.test(this.href)) { window.__ligacoes.push(this.href); return; } return clique.call(this); };
};
async function entrar(conta, disp = {}, simples = false) {
  // O modo simples é o que vem ligado: só o ecrã completo precisa de o desligar. (Antes a marca «simples» chegava depois de já se ter
  // desligado, e a parte 6 corria sempre no ecrã completo.)
  const ctx = await aparelho({ ...disp, antes: simples ? undefined : () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  await ctx.addInitScript(prendeLigacoes);
  const page = await abre(ctx, '#hoje');
  page.on('dialog', (d) => d.accept());
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function leads(page) {
  await page.evaluate(() => { location.hash = '#leads'; });
  await page.waitForSelector('#v-leads:not([hidden]) .ld-l', { timeout: 10000 });
  await espera(300);
}
const linhas = (page) => page.$$eval('#ldLista .ld-l', (ls) => ls.map((l) => ({
  id: l.dataset.id, t: l.innerText.replace(/\s+/g, ' ').trim(),
  sinais: [...l.querySelectorAll('.ld-sinal')].map((s) => s.innerText.replace(/\s+/g, ' ').trim()),
  bts: [...l.querySelectorAll('.ld-b > button:not(.mais-b)')].filter((b) => b.offsetParent !== null).map((b) => b.innerText.trim()),
  mais: !!l.querySelector('.ld-b .mais-b'),
})));
const linha = (page, id) => page.locator(`#ldLista .ld-l[data-id="${id}"]`);
const contador = (page) => page.$$eval('#ldSinais button', (bs) => Object.fromEntries(bs.map((b) => [b.dataset.sinal || 'todas', Number((b.querySelector('.n') || {}).textContent || 'NaN')])));
const ligacoes = (page) => page.evaluate(() => window.__ligacoes.slice());
const limpaLigacoes = (page) => page.evaluate(() => { window.__ligacoes.length = 0; });
async function menuDe(page, id) {
  await linha(page, id).locator('.ld-b .mais-b').click();
  await page.waitForSelector('.pop.menu [role=menuitem]');
  return page.$$eval('.pop.menu [role=menuitem]', (xs) => xs.map((x) => x.innerText.trim()));
}

// Os pedidos de teste: inventados, sem preços.
const L1 = PED(101), L2 = PED(102), L3 = PED(103), L4 = PED(104), L5 = PED(105), L6 = PED(106), L7 = PED(111);
const X1 = PED(107), X2 = PED(108), X3 = PED(109), X4 = PED(110);
const ALFA = PED(1), BETA = PED(2), GAMA = PED(3);
const FORA = [X1, X2, X3, X4, PED(4), PED(5), PED(6)];

try {
  await prepara('registo-leads');
  const HOJE = hojeLx();
  const base = (cliente, horasEntrou, extra) => Object.assign({
    cliente, contactoNome: 'Contacto inventado', localidade: 'Rua Inventada, 1000-000 Lisboa', tipo: 'instalacao', unidades: 1, dataImposta: false,
    prioridade: 'P3', prioridadeEntrada: 'P3', descricao: 'Lead de teste (dados inventados)', dataPedido: diaLx(-horasEntrou / 24),
    pasta: null, notas: null, num: null, seq: null, ano: null, valor: null, dataEnvio: null, porConfirmar: false,
    criado: isoHa(horasEntrou), entrouNoEstado: isoHa(0.5), acumuladoH: 0, seguimentos: 0, escalado: false,
    dono: 'Escritório Teste', proximaAcao: 'Responder ao cliente', dataProximaAcao: diaLx(1),
    historico: [{ em: isoHa(horasEntrou), texto: 'Lead de teste registada' }],
  }, extra);
  const poe = (id, d) => `insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values ('${id}', '${JSON.stringify(d)}'::jsonb, 1, now(), 'chefe@registo-teste.invalid');`;
  await bd.sql([
    poe(L1, base('Cliente Inventado Site Atrasado', 48, { estado: 'novo', origem: 'site', canal: 'email', contacto: 'site.atrasado@exemplo.invalid', atualizadoPor: 'site',
      entrouNoEstado: isoHa(48), primeiraRespostaAtraso: { em: HOJE, horas: 20, prazo: 18 } })),
    poe(L2, base('Cliente Inventado Site Repetido', 1, { estado: 'novo', origem: 'site', canal: 'email', contacto: 'site.atrasado@exemplo.invalid', atualizadoPor: 'site',
      possivelDuplicado: { de: L1, por: 'email' } })),
    poe(L3, base('Cliente Inventado Sem Dono', 2, { estado: 'novo', origem: 'whatsapp', canal: 'whatsapp', contacto: '900 000 103', dono: null, proximaAcao: null, dataProximaAcao: null })),
    poe(L4, base('Cliente Inventado Visita', 72, { estado: 'visita_por_marcar', origem: 'telefone', canal: 'telefone', contacto: '900 000 104', dono: 'Chefe Teste',
      proximaAcao: 'Combinar a data da visita', ultimoContacto: isoHa(24), contactoCliente: isoHa(24), primeiroContacto: isoHa(24) })),
    poe(L5, base('Cliente Inventado Orçamento', 288, { estado: 'espera_cliente', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', origem: 'email', canal: 'email',
      contacto: 'orcamento.inventado@exemplo.invalid', num: `ORC0105_${ANO}`, ano: ANO, dataEnvio: ENVIO_L5, enviadoPorOnde: 'email', ultimoContacto: MEIO_DIA_L5,
      entrouNoEstado: isoHa(240), dono: 'Chefe Teste', proximaAcao: 'Ligar ao cliente se não responder' })),
    poe(L6, base('Cliente Inventado Pausa', 120, { estado: 'espera_cliente', esperaDe: 'visita_por_marcar', esperaMotivo: 'pausa', falta: ['fotos do local'], origem: 'telefone',
      canal: 'whatsapp', contacto: '900 000 106', ultimoContacto: isoHa(24), contactoCliente: isoHa(24), entrouNoEstado: isoHa(24),
      proximaAcao: 'Voltar a pedir as fotos', dataProximaAcao: diaLx(-2) })),
    // Pausa à espera do cliente, em silêncio há 9 dias (o prazo P3 é de 7), com a próxima ação em dia.
    poe(L7, base('Cliente Inventado Silêncio', 360, { estado: 'espera_cliente', esperaDe: 'novo', esperaMotivo: 'pausa', falta: ['NIF'], origem: 'email', canal: 'email',
      contacto: 'silencio.inventado@exemplo.invalid', ultimoContacto: isoHa(216), contactoCliente: isoHa(216), entrouNoEstado: isoHa(216), proximaAcao: 'Esperar pelo NIF' })),
    // Fora da caixa: obra aceite por marcar, visita de contrato, perdido, pausa de uma obra em execução.
    poe(X1, base('Cliente Inventado Obra Aceite', 200, { estado: 'visita_por_marcar', origem: 'telefone', canal: 'telefone', contacto: '900 000 107', dataAceite: diaLx(-1) })),
    poe(X2, base('Cliente Inventado Contrato', 30, { estado: 'visita_por_marcar', origem: 'contrato', canal: 'telefone', contacto: '900 000 108', contrato: { id: 999 } })),
    poe(X3, base('Cliente Inventado Perdido', 300, { estado: 'perdido', origem: 'site', canal: 'email', contacto: 'perdido@exemplo.invalid', motivo: 'Preço' })),
    poe(X4, base('Cliente Inventado Pausa Obra', 400, { estado: 'espera_cliente', esperaDe: 'em_execucao', esperaMotivo: 'pausa', origem: 'telefone', canal: 'telefone', contacto: '900 000 110' })),
    // Os da semente que são leads entraram no estado há meia hora, em P3: nenhum prazo passou, seja que hora for.
    `update public.pedidos set dados = dados || jsonb_build_object('prioridade', 'P3', 'entrouNoEstado', '${isoHa(0.5)}') where id in ('${ALFA}', '${BETA}');`,
  ].join('\n'));
  // A tarefa diária corre antes de abrir (a página não a corre outra vez no mesmo dia): os rascunhos do dia ficam prontos e
  // os orçamentos com o seguimento devido (L5 e Gama) ficam com a próxima ação do motor, com a data do seguimento (passada).
  // O envio do Gama fica a 10 dias (na semente são 6): o seguimento do 3.º dia passa para o dia útil seguinte, e a seguir a um
  // fim de semana com feriado calhava no próprio dia, sem atraso (segunda-feira, 28/12/2026).
  await bd.sql(`update public.seguimentos set ancora = public.seg_hoje() - 10, devido_em = public.seg_hoje() - 10, enviado_em = now() - interval '10 days'
    where pedido_id = '${GAMA}' and sequencia = 'C' and numero = 0`);
  await bd.sql(`select public.seg_diario(public.seg_hoje())`);
  const ESPERADA = [L3, L1, L5, GAMA, L6, L7, L4, BETA, ALFA, L2];

  // ---------- 1. O ecrã: só as leads sem decisão, uma linha cada ----------
  const E = await entrar(CONTAS.escritorio);
  const ep = E.page;
  ok(await ep.$('#sub-leads') !== null, '1: Hoje tem a vista «Leads»');
  await leads(ep);
  let ls = await linhas(ep);
  const ids = ls.map((l) => l.id);
  ok([L1, L2, L3, L4, L5, L6, L7, ALFA, BETA, GAMA].every((id) => ids.includes(id)), '1: estão todas as leads sem decisão (Novo, Visita por marcar, orçamento à espera, pausa do cliente)', ids);
  ok(FORA.every((id) => !ids.includes(id)), '1: e nenhuma fechada, aceite, de contrato ou em obra', ids.filter((id) => FORA.includes(id)));
  ok(ids.length === 10, '1: dez leads ao todo', ids);
  const tDe = (id) => (ls.find((l) => l.id === id) || {}).t || '';
  const sDe = (id) => (ls.find((l) => l.id === id) || {}).sinais || [];
  ok(/Cliente Inventado Orçamento/.test(tDe(L5)) && /Email/.test(tDe(L5)) && /Chefe Teste/.test(tDe(L5)), '1: a linha tem o cliente, a origem e o dono', tDe(L5));
  ok(/há 12 dias/.test(tDe(L5)), '1: há quanto tempo entrou', tDe(L5));
  ok(/há 10 dias · Email/.test(tDe(L5)), '1: o último contacto e por que canal', tDe(L5));
  ok(/Combinar a data da visita · /.test(tDe(L4)) && new RegExp(diaLx(1).slice(8, 10) + '/' + diaLx(1).slice(5, 7)).test(tDe(L4)), '1: a próxima ação e a data', tDe(L4));
  ok(/há 9 dias/.test(tDe(L7)) && sDe(L7).includes('Cliente sem resposta: o cliente não respondeu há 9 dias'), '4: a pausa em silêncio há 9 dias também tem o alerta', [tDe(L7), sDe(L7)]);
  ok(/Sem contacto/.test(tDe(L1)), '1: sem contacto ainda, di-lo', tDe(L1));
  ok(sDe(L1).includes('Novo do site') && sDe(L1).includes('Primeira resposta em atraso'), '1: sinais do site e da primeira resposta em atraso', sDe(L1));
  ok(sDe(L2).includes('Novo do site') && sDe(L2).some((s) => s === `Possível duplicado de ${L1}`), '1: sinal de possível duplicado, com o outro pedido', sDe(L2));
  ok(sDe(L3).includes('Sem dono') && sDe(L3).includes('Sem próxima ação'), '1: sinais sem dono e sem próxima ação', sDe(L3));
  ok(sDe(L6).includes('Ação atrasada'), '1: sinal de ação atrasada', sDe(L6));
  ok(sDe(L5).some((s) => /^Cliente sem resposta: o cliente não respondeu há 10 dias$/.test(s)), '4: alerta «Cliente sem resposta» com o número de dias', sDe(L5));
  ok(!sDe(GAMA).some((s) => /sem resposta/.test(s)), '4: dentro do prazo da prioridade não há alerta', sDe(GAMA));
  ok(!sDe(L4).length, '1: a lead em dia não tem sinais', sDe(L4));
  ok(sDe(L5).includes('Ação atrasada') && sDe(GAMA).includes('Ação atrasada'), '1: o seguimento devido do orçamento conta como ação atrasada', [sDe(L5), sDe(GAMA)]);

  // ---------- 2. Ordem por urgência, contadores e filtros ----------
  ok(JSON.stringify(ids) === JSON.stringify(ESPERADA), '2: a ordem é por urgência e depois por antiguidade', { ids, ESPERADA });
  const c = await contador(ep);
  ok(c.todas === 10 && c.site === 2 && c.dup === 1 && c.atraso === 1 && c.semresp === 2 && c.semdono === 1 && c.semacao === 1 && c.vencida === 3, '2: o contador por sinal no topo', c);
  await ep.click('#ldSinais button[data-sinal="site"]');
  await espera(200);
  ok(JSON.stringify((await linhas(ep)).map((l) => l.id)) === JSON.stringify([L1, L2]), '2: tocar num sinal filtra por ele', (await linhas(ep)).map((l) => l.id));
  await ep.click('#ldSinais button[data-sinal="site"]');
  await espera(200);
  ok((await linhas(ep)).length === 10, '2: tocar outra vez tira o filtro');
  await ep.click('#ldCanais button[data-canal="whatsapp"]');
  await espera(200);
  ok(JSON.stringify((await linhas(ep)).map((l) => l.id)) === JSON.stringify([L3]), '2: filtro por origem (WhatsApp)', (await linhas(ep)).map((l) => l.id));
  await ep.click('#ldCanais button[data-canal=""]');
  await ep.selectOption('#ldDono', 'Chefe Teste');
  await espera(200);
  ok(JSON.stringify((await linhas(ep)).map((l) => l.id).sort()) === JSON.stringify([ALFA, GAMA, L4, L5].sort()), '2: filtro por dono', (await linhas(ep)).map((l) => l.id));
  await ep.selectOption('#ldDono', '-');
  await espera(200);
  ok(JSON.stringify((await linhas(ep)).map((l) => l.id)) === JSON.stringify([L3]), '2: filtro «Sem dono»', (await linhas(ep)).map((l) => l.id));
  await ep.selectOption('#ldDono', '');
  await espera(200);

  // ---------- 3. Uma ação principal por linha, conforme a situação ----------
  ls = await linhas(ep);
  ok(ls.every((l) => l.bts.length === 1 && l.mais), '3: cada linha tem um só botão à vista e o «⋯»', ls.map((l) => [l.id, l.bts]));
  const bt = (id) => ((ls.find((l) => l.id === id) || {}).bts || [])[0];
  ok(bt(L3) === 'Definir próxima ação', '3: sem dono: «Definir próxima ação»', bt(L3));
  ok(bt(L1) === 'Responder' && bt(L2) === 'Responder' && bt(ALFA) === 'Responder', '3: lead nova: «Responder»', [bt(L1), bt(L2), bt(ALFA)]);
  ok(bt(L4) === 'Marcar visita' && bt(BETA) === 'Marcar visita', '3: visita por marcar: «Marcar visita»', [bt(L4), bt(BETA)]);
  ok(bt(L5) === 'Enviar seguimento', '3: orçamento sem resposta com o seguimento devido: «Enviar seguimento»', bt(L5));
  // Responder: o rascunho do primeiro contacto, no canal de origem (email), e a pergunta «Enviaste?»; nada é enviado.
  await limpaLigacoes(ep);
  await linha(ep, L1).locator('.ld-b > button:not(.mais-b)').click();
  await espera(300);
  let lg = await ligacoes(ep);
  ok(lg.length === 1 && lg[0].startsWith('mailto:site.atrasado@exemplo.invalid') && /body=/.test(lg[0]), '3: «Responder» abre o rascunho no email do cliente (canal de origem)', lg);
  ok(await ep.isVisible('#enviei'), '3: e pergunta se a mensagem foi enviada (o registo não envia)');
  await ep.click('#envieiNao');
  // As outras ações estão no «⋯»: o WhatsApp da lead sem dono abre a ligação wa.me já existente.
  const m3 = await menuDe(ep, L3);
  ok(m3.includes('Abrir o pedido') && m3.includes('Responder por WhatsApp') && m3.includes('Registar contacto com o cliente'), '3: o «⋯» tem as outras ações', m3);
  await limpaLigacoes(ep);
  await ep.click('.pop.menu [role=menuitem]:has-text("Responder por WhatsApp")');
  await espera(200);
  lg = await ligacoes(ep);
  ok(lg.length === 1 && lg[0] === 'https://wa.me/351900000103', '3: «Responder por WhatsApp» abre a ligação wa.me do cliente, sem texto novo', lg);
  // Marcar visita: a agenda com o pedido já escolhido (o arrastar e as vagas da 4.1).
  await linha(ep, L4).locator('.ld-b > button:not(.mais-b)').click();
  const naAgenda = await ep.waitForSelector(`#v-agenda:not([hidden]) .ag-pega[data-pega="p:${L4}"][aria-pressed="true"]`, { timeout: 8000 }).then(() => true, () => false);
  ok(naAgenda, '3: «Marcar visita» abre a agenda com o pedido escolhido, pronto a largar numa vaga');
  ok(await ep.$('.ag-vaga') !== null, '3: e com as vagas à vista', null);
  await ep.keyboard.press('Escape');
  // Definir próxima ação: o «Mudar» rápido, gravado com versão e histórico.
  await leads(ep);
  await linha(ep, L3).locator('.ld-b > button:not(.mais-b)').click();
  await ep.waitForSelector('.pop.mudar #mr-acao');
  await ep.fill('#mr-dono', 'Escritório Teste');
  await ep.fill('#mr-acao', 'Responder pelo WhatsApp');
  await ep.fill('#mr-data', HOJE);
  await ep.click('.pop.mudar .row-end .btn:not(.btn-ghost)');
  const d3 = await ateQue(async () => { const d = await pedido(L3); return d.dono ? d : null; });
  ok(d3 && d3.dono === 'Escritório Teste' && d3.proximaAcao === 'Responder pelo WhatsApp' && d3.dataProximaAcao === HOJE, '3: «Definir próxima ação» grava o dono, a ação e a data', d3 && [d3.dono, d3.proximaAcao, d3.dataProximaAcao]);
  await ateQue(async () => (await linhas(ep)).find((l) => l.id === L3 && l.bts[0] === 'Responder'), 5000);
  ls = await linhas(ep);
  const l3 = ls.find((l) => l.id === L3) || {};
  ok(!l3.sinais.includes('Sem dono') && l3.bts[0] === 'Responder', '3: a lead deixa de estar sem dono e passa a «Responder»', l3);
  ok(ls.map((l) => l.id).indexOf(L3) > ls.map((l) => l.id).indexOf(L5), '2: e desce na ordem', ls.map((l) => l.id));

  // ---------- 5. Sem rede: a lista fica com a cópia e a ação vai para a fila ----------
  await E.ctx.setOffline(true);
  await ep.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await espera(1500);
  ls = await linhas(ep);
  ok(ls.length === 10, '5: sem rede, a caixa continua com as leads da cópia', ls.map((l) => l.id));
  await linha(ep, L6).locator('.ld-b .mais-b').click();
  await ep.click('.pop.menu [role=menuitem]:has-text("Definir próxima ação")');
  await ep.waitForSelector('.pop.mudar #mr-acao');
  await ep.fill('#mr-acao', 'Ligar a pedir as fotos');
  await ep.fill('#mr-data', diaLx(1));
  await ep.click('.pop.mudar .row-end .btn:not(.btn-ghost)');
  await espera(800);
  ok((await pedido(L6)).proximaAcao === 'Voltar a pedir as fotos', '5: sem rede nada chega ainda à base de dados');
  ok(!(await linhas(ep)).find((l) => l.id === L6).sinais.includes('Ação atrasada'), '5: mas a linha já mostra a ação nova (fica na fila do aparelho)');
  await E.ctx.setOffline(false);
  await ep.evaluate(() => window.dispatchEvent(new Event('online')));
  const d6 = await ateQue(async () => { const d = await pedido(L6); return d.proximaAcao === 'Ligar a pedir as fotos' ? d : null; }, 15000);
  ok(!!d6, '5: com a rede de volta, a ação grava-se', d6 && d6.proximaAcao);

  // ---------- 6. Modo simples, iPhone e iPad ----------
  for (const [nome, disp] of [['iPhone', IPHONE], ['iPad', IPAD]]) {
    const S = await entrar(CONTAS.chefe, disp, true);
    const sp = S.page;
    await sp.evaluate(() => { location.hash = '#hoje'; });
    // A entrada para as leads está com as outras listas, em «Ver todas as listas e números» (e em «Mais»); o que é para hoje já está à vista.
    await sp.waitForSelector('#hsTr .hj-l', { timeout: 8000 }); await listasDeHoje(sp);
    const entrada = await sp.waitForSelector('#hjLeads:not([hidden])', { timeout: 8000 }).then(() => true, () => false);
    ok(entrada, `6: ${nome}, modo simples: Hoje tem a entrada para as leads`);
    if (entrada) {
      ok(/10 leads sem decisão/.test(limpa(await sp.textContent('#hjLeads'))), `6: ${nome}: com o número de leads`, limpa(await sp.textContent('#hjLeads')));
      await sp.click('#hjLeads');
      await sp.waitForSelector('#v-leads:not([hidden]) .ld-l', { timeout: 8000 });
    }
    await espera(300);
    const med = await sp.evaluate(() => ({ largura: document.documentElement.scrollWidth, janela: window.innerWidth,
      baixos: [...document.querySelectorAll('#v-leads button:not(.i), #v-leads select')].filter((b) => b.offsetParent !== null).map((b) => { const r = b.getBoundingClientRect(); return [b.innerText.trim().slice(0, 20), Math.round(r.height)]; }).filter((x) => x[1] < 40) }));
    ok(med.largura <= med.janela, `6: ${nome}: a lista cabe na largura, sem deslizar para o lado`, med);
    ok(med.baixos.length === 0, `6: ${nome}: botões e filtros com 40 px de altura ou mais`, med.baixos);
    ok((await linhas(sp)).length === 10, `6: ${nome}: as dez leads`);
    ok(!S.ctx.erros.length, `6: ${nome}: sem erros de JavaScript`, S.ctx.erros);
    await S.ctx.close();
  }

  // ---------- 7. O técnico não vê a caixa ----------
  // Desde o primeiro instante: o menu desenha-se logo que se sabe o papel, sem esperar que os pedidos cheguem.
  const L0 = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } }), lp = await abre(L0, '#hoje');
  await lp.evaluate(() => { new MutationObserver(() => { if (document.getElementById('userTxt').textContent && window.__leads === undefined) requestAnimationFrame(() => { window.__leads = !!document.getElementById('sub-leads'); }); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await entra(lp, CONTAS.tecnico); await lp.waitForFunction(() => window.__leads !== undefined, null, { timeout: 10000 });
  ok(await lp.evaluate(() => window.__leads) === false, '7: o técnico não vê «Leads» nem por um instante, ao entrar');
  await L0.close();
  const T = await entrar(CONTAS.tecnico);
  ok(await T.page.$('#sub-leads') === null, '7: o técnico não tem a vista «Leads»');
  await T.page.evaluate(() => { location.hash = '#leads'; });
  await espera(500);
  ok(await T.page.$eval('#v-leads', (x) => x.hidden), '7: nem pelo endereço');
  ok(await T.page.$eval('#hjLeads', (x) => x.hidden), '7: nem a entrada em Hoje');
  await T.ctx.close();

  // ---------- 8. Texto ----------
  const textoTodo = await ep.evaluate(() => { location.hash = '#leads'; return document.getElementById('v-leads').innerText; });
  ok(!/[\u2014\u2013]/.test(textoTodo), '8: sem travessões no ecrã');
  ok(!E.ctx.erros.length, '8: sem erros de JavaScript', E.ctx.erros);
  await E.ctx.close();
  await fim();
} catch (e) { await rebentou(e); }
