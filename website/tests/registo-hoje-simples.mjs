/* Registo: Hoje no modo simples, com uma lista só (31/12/2026). Postgres local com os SQL de produção e dados inventados
   (website/tests/registo/), stub do Supabase, Chromium.
   O dono disse que o ecrã era «supercomplexo» e que não dava vontade de o usar: num telemóvel tinha três ecrãs de altura, 41 botões, seis
   listas, quatro números e três avisos, e o mesmo pedido aparecia em quatro ou cinco sítios. Agora:
   - A: à vista só ficam as visitas de hoje (se as houver), «Para tratar», os antigos por arrumar e «Ver todas as listas e números».
   - B: cada pedido aparece uma só vez, com a razão por palavras e um só botão à vista; cinco linhas no máximo; «Ver os outros N» abre os
     restantes no mesmo sítio, e o número da barra é o de «Para tratar».
   - C: a ordem: primeiro os urgentes e quem espera uma resposta; depois o trabalho feito que falta faturar; depois o resto.
   - D: os que estão por confirmar (vieram do Excel) não contam como atrasados e saem da lista, a não ser que o cliente tenha escrito ou que
     falte faturar.
   - E: cada botão leva ao passo certo; feito o passo, a linha sai logo da lista. «Passar para» o dia útil seguinte tira-a até lá.
   - F: com menos de cinco para hoje, «Depois» mostra os que se seguem, sem contarem; sem nada para hoje, diz-se.
   - G: «Arrumar os antigos» mostra-os um de cada vez: sim (e para quando), já não (e porquê) ou não sei. Grava um a um, com «Desfazer».
   - H: nada se perde: as listas, os avisos e os números de sempre abrem com um toque, e o aviso das cópias fica por baixo da lista.
   - I: com o modo simples desligado, o ecrã é o de sempre; o técnico não vê nada disto.
   - J: no telemóvel, no tablet e no computador nada sai do ecrã e os botões têm 44 px ou mais no toque. O que já está nas visitas de hoje
     não se repete na lista, e só se diz de quem é o pedido quando não é de quem está a ver.
   - K: sem rede, a lista continua e «Passar para» fica guardado no aparelho.
   - L: é o primeiro ecrã: quem abre o endereço cai aqui (desde 27/12/2026 caía na Agenda, com 35 botões no telemóvel). Com o ecrã completo
     continua a abrir na Agenda, e um endereço com a vista (#gerir) abre nessa vista.
   - M: todos os estados de um pedido, com a data passada: cada um aparece uma vez, com a razão certa e um botão que leva ao passo certo.
   - N, O, P: os defeitos que duas revisões independentes apanharam antes de publicar (uma à procura deles, outra a usar o ecrã como o dono):
     a mensagem aberta em branco ou com o texto antigo, a decisão que caía no pedido seguinte com a rede lenta, o painel que passava para o
     técnico, o dia escolhido que não se respeitava, o «Já está feito» sem saída, a pergunta da chamada que desaparecia, e os textos.
   Uso: node website/tests/registo-hoje-simples.mjs [A B ...] (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, ANO } from './registo/comum.mjs';

const PARTES = process.argv.slice(2).filter((x) => /^[A-P]$/.test(x));
const corre = (l) => !PARTES.length || PARTES.includes(l);
const TELEFONE = { largura: 390, altura: 844, tatil: true };
const TABLET = { largura: 1024, altura: 768, tatil: true };
const COMPUTADOR = { largura: 1366, altura: 768 };
const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const HOJE = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const dia = (n) => soma(HOJE, n);
const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const ID = (n) => `PED${String(n).padStart(4, '0')}_${ANO}`;
const pedido = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const TRAV = /[\u2014\u2013]/;

/* Os pedidos de cada caso. «dias» é a data da próxima ação (contada de hoje); o relógio de cada um recomeça agora, para o atraso vir só
   dessa data e não da hora a que a suite corre. */
const pessoa = 'Chefe Teste';
const base = (n, cliente, estado, dias, extra = {}) => ({ id: ID(n), dados: {
  cliente, contacto: `900 000 ${String(100 + n)}`, contactoNome: null, localidade: `Rua Inventada ${n}, 1000-001 Lisboa`, tipo: 'reparacao', origem: 'telefone', canal: 'whatsapp', unidades: 1,
  prioridade: 'P3', prioridadeEntrada: 'P3', descricao: `Trabalho inventado n.º ${n}`, dataPedido: dia(-20), porConfirmar: false, estado,
  entrouNoEstado: new Date(Date.now() - 600000).toISOString(), criado: new Date(Date.now() - 20 * 86400000).toISOString(), ultimoContacto: new Date(Date.now() - 19 * 86400000).toISOString(),
  dono: pessoa, proximaAcao: { novo: 'Responder ao cliente', visita_por_marcar: 'Combinar a data da visita', orcamento_por_fazer: 'Fazer e enviar o orçamento', em_execucao: 'Abrir a folha de obra e encomendar o equipamento',
    por_faturar: 'Emitir a fatura e registar o número', espera_cliente: 'Ligar ao cliente se não responder', visita_marcada: 'Fazer a visita', faturado: 'Confirmar o pagamento', espera_fornecedor: 'Perguntar ao fornecedor pela peça' }[estado],
  dataProximaAcao: dias == null ? null : dia(dias), acumuladoH: 0, seguimentos: 0, escalado: false, historico: [{ em: new Date().toISOString(), texto: 'Pedido de teste registado' }], ...extra } });
const semContacto = { origem: 'site', canal: 'email', ultimoContacto: null };
const DIA = () => [
  base(1, 'Urgente Fictício', 'visita_por_marcar', -2, { prioridade: 'P1' }),
  base(2, 'Site Fictício', 'novo', -3, { ...semContacto, contacto: 'site@exemplo.invalid' }),
  base(3, 'Folha Fictícia', 'por_faturar', 2),
  base(4, 'Fatura Fictícia', 'por_faturar', 2, { folha: { num: 'FO 1', totalDebito: 100, totalCustos: 40, linhas: [] } }),
  base(5, 'Orçamento Fictício', 'orcamento_por_fazer', -5, { prioridade: 'P2' }),
  base(6, 'Visita Fictícia', 'visita_por_marcar', 0),
  base(7, 'Manual Fictício', 'orcamento_por_fazer', -1, { proximaAcao: 'Telefonar à administração do prédio' }),
  base(8, 'Depois Fictício', 'orcamento_por_fazer', 3),
  base(9, 'Sem Dono Fictício', 'visita_por_marcar', -1, { dono: null }),
  base(20, 'Antigo Um Fictício', 'visita_por_marcar', -60, { porConfirmar: true }),
  base(21, 'Antigo Dois Fictício', 'orcamento_por_fazer', -61, { porConfirmar: true, num: `ORC0050_${ANO}`, notas: 'Falar primeiro com o porteiro' }),
  base(22, 'Antigo Obra Fictício', 'em_execucao', -62, { porConfirmar: true }),
  base(23, 'Antigo Escreveu Fictício', 'visita_por_marcar', -63, { porConfirmar: true, whatsappNovo: { em: new Date().toISOString(), texto: 'Bom dia' } }),
];
async function semeia(pedidos) {
  await bd.sql('truncate public.pedidos cascade; truncate public.eventos;');
  await bd.sql(`insert into public.pedidos (id, dados, versao) values ${pedidos.map((p) => `('${p.id}', '${JSON.stringify(p.dados).replace(/'/g, "''")}'::jsonb, 1)`).join(',\n')};`);
}
// As ligações que a página abre (WhatsApp, email, telefone) ficam guardadas em vez de saírem da página.
const prendeLigacoes = () => {
  window.__ligacoes = [];
  window.open = (u) => { window.__ligacoes.push(String(u)); return {}; };
  const clique = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (/^(mailto|tel|https?):/.test(this.href) && !/127\.0\.0\.1/.test(this.href)) { window.__ligacoes.push(this.href); return; } return clique.call(this); };
};
// A página lê os pedidos e, a seguir, os textos preparados, a agenda e os contratos: só se mede depois de tudo chegar e de o ecrã parar de mudar.
// Com a máquina carregada isso demora, e medir antes dava falhas que não o eram.
async function quieto(page) {
  let antes = '';
  for (let i = 0, iguais = 0; i < 100 && iguais < 3; i++) { const t = await page.evaluate(() => document.getElementById('v-hoje').textContent + document.getElementById('kpis').textContent); iguais = t === antes && !/A carregar/.test(t) ? iguais + 1 : 0; antes = t; await espera(120); }
}
async function entrar(conta = CONTAS.chefe, disp = TELEFONE, completo = false) {
  const ctx = await aparelho({ ...disp, antes: completo ? () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } : undefined });
  await ctx.addInitScript(prendeLigacoes);
  const page = await abre(ctx, '#hoje');
  page.setDefaultTimeout(8000);
  page.avisos = []; page.on('dialog', (d) => { page.avisos.push(d.message()); d.accept(); });
  const leituras = Promise.all(['seguimentos', 'v_agenda', ...(conta === CONTAS.tecnico ? [] : ['v_contrato_visitas'])].map((x) => page.waitForResponse((r) => r.url().includes(`/rest/v1/${x}?`), { timeout: 20000 }).catch(() => null)));
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await leituras; await page.waitForLoadState('networkidle'); await quieto(page);
  return { ctx, page };
}
// «Para tratar» como a pessoa o vê: só o que tem tamanho no ecrã.
const lista = (page) => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0, t = (e) => (e ? e.innerText.replace(/\s+/g, ' ').trim() : ''), caixa = document.getElementById('hsTr');
  const linhas = [...caixa.querySelectorAll('.hj-l')].filter(vis).map((l) => ({ id: l.dataset.id, nome: t(l.querySelector('.hj-n')), porque: t(l.querySelector('.hj-s')), bts: [...l.querySelectorAll('button.btn')].filter(vis).map(t),
    cheio: [...l.querySelectorAll('button.btn')].filter(vis).some((b) => !b.classList.contains('btn-ghost')), mais: vis(l.querySelector('.mais-b')), depois: l.classList.contains('hs-dep') }));
  return { linhas: linhas.filter((l) => !l.depois), depois: linhas.filter((l) => l.depois), conta: t(document.getElementById('hsTrCount')), vazio: t(caixa.querySelector('.hs-feito')),
    outros: t([...caixa.querySelectorAll('.hj-mais')].filter(vis)[0]), antigos: vis(document.getElementById('hsAnt')) ? t(document.getElementById('hsAnt')) : '', barra: document.getElementById('hjBadge').textContent };
});
// O que há no ecrã: títulos, números, avisos e botões à vista.
const ecra = (page) => page.evaluate(() => {
  const v = document.getElementById('v-hoje'), vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  return { titulos: [...v.querySelectorAll('h2')].filter(vis).map((e) => e.childNodes[0].textContent.trim()), numeros: [...v.querySelectorAll('.kpi')].filter(vis).length, botoes: [...v.querySelectorAll('button, a')].filter(vis).length,
    avisos: [...v.querySelectorAll('.cop-av, .hj-leads')].filter(vis).length, ecras: +(document.documentElement.scrollHeight / innerHeight).toFixed(2), largura: document.documentElement.scrollWidth, janela: innerWidth, texto: v.innerText };
});
const linha = (page, n) => page.locator(`#hsTr .hj-l[data-id="${ID(n)}"]`);
const tocaLinha = async (page, n) => { await linha(page, n).locator('button.btn').first().click(); };
const menuLinha = async (page, n) => { await linha(page, n).locator('.mais-b').click(); await page.waitForSelector('.pop.menu [role=menuitem]'); return page.$$eval('.pop.menu [role=menuitem]', (xs) => xs.map((x) => x.innerText.trim())); };
const escolhe = (page, texto) => page.locator('.pop.menu [role=menuitem]', { hasText: texto }).first().click();
const abreTodos = async (page) => { if (await page.locator('#hsOutros[aria-expanded=false]').count()) { await page.click('#hsOutros'); await espera(150); } };
const fecha = async (page) => { if (await page.isVisible('#btnClose')) { await page.click('#btnClose'); await espera(250); } };
const hoje = async (page) => { await page.evaluate(() => { location.hash = '#hoje'; }); await espera(350); };
const ligacoes = (page) => page.evaluate(() => { const l = window.__ligacoes.slice(); window.__ligacoes.length = 0; return l; });
const aviso = (page) => page.$eval('#toast', (t) => (t.hidden ? '' : t.innerText.replace(/\s+/g, ' ')));
// Um toque no cartão dos antigos, ao ritmo de uma pessoa: nos primeiros instantes o cartão novo não responde (toques a dobrar).
const tocaAnt = async (page, sel) => { await espera(380); await page.click(sel); };
const semErros = (ctx, onde) => ok(ctx.erros.length === 0, `${onde}: sem erros de JavaScript`, ctx.erros);

try {
  await prepara('registo-hoje-simples');

  // ---------- A, B, C, D: o que se vê ao abrir ----------
  if (corre('A') || corre('B') || corre('C') || corre('D')) for (const [papel, conta] of [['Admin', CONTAS.chefe], ['escritório', CONTAS.escritorio]]) {
    await semeia(DIA());
    const { ctx, page } = await entrar(conta);
    let e = await ecra(page), l = await lista(page);
    ok(e.titulos.join('|') === 'Para tratar' && e.numeros === 0, `A: ${papel}: sem visitas hoje, o único título é «Para tratar», sem mosaicos de números`, [e.titulos, e.numeros]);
    ok(!/Enviar hoje|Alertas|leads sem decisão|Por faturar e por receber|Contratos este mês/.test(e.texto), `A: ${papel}: as listas antigas não estão à vista`, e.texto.slice(0, 400));
    ok(/Sem visitas hoje/.test(e.texto), `A: ${papel}: as visitas dizem-se numa frase quando não há nenhuma`);
    ok(e.ecras <= 1.4 && e.botoes <= 20, `A: ${papel}: no telemóvel cabe quase num ecrã, mesmo com o aviso das cópias, e com 20 botões ou menos (eram três ecrãs e 41)`, [e.ecras, e.botoes]);
    // O que interessa vê-se sem deslizar: as cinco linhas e os antigos por arrumar, por cima da barra de baixo.
    const cabe = await page.evaluate(() => ({ fundo: Math.round(document.getElementById('hsAnt').getBoundingClientRect().bottom), barra: Math.round(document.querySelector('.rail').getBoundingClientRect().top) }));
    ok(cabe.fundo <= cabe.barra, `A: ${papel}: as cinco linhas e os antigos veem-se sem deslizar`, cabe);
    // A letra da página vem da Google; sem ela, cada aparelho usa a sua. Com uma das mais largas, continua a caber e nada se corta.
    const larga = await page.evaluate(async () => { const d = document.documentElement, l = ['--font-body', '--font-display']; l.forEach((k) => d.style.setProperty(k, '"DejaVu Sans"')); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const m = { fundo: Math.round(document.getElementById('hsAnt').getBoundingClientRect().bottom), barra: Math.round(document.querySelector('.rail').getBoundingClientRect().top), cortado: [...document.querySelectorAll('#hsTr .hj-n, #hsTr .hj-s, #hsTr .btn, #hsAnt b, #hsAnt .btn')].filter((x) => x.getClientRects().length && x.scrollWidth > x.clientWidth + 1).map((x) => x.innerText) }; l.forEach((k) => d.style.removeProperty(k)); return m; });
    ok(larga.fundo <= larga.barra && !larga.cortado.length, `A: ${papel}: também com uma letra mais larga`, larga);
    ok(!TRAV.test(e.texto) && !/undefined|NaN|\[object/.test(e.texto), `A: ${papel}: o texto não tem travessões nem restos de programação`);
    ok(l.linhas.length === 5 && l.depois.length === 0, `B: ${papel}: à vista ficam cinco linhas`, l.linhas.map((x) => x.nome));
    ok(l.linhas.every((x) => x.bts.length === 1 && x.porque.length > 8 && x.mais), `B: ${papel}: cada linha tem a razão, um só botão e o resto no «⋯»`, l.linhas);
    ok(l.linhas.filter((x) => x.cheio).length === 1 && l.linhas[0].cheio, `B: ${papel}: só o primeiro botão é cheio: é por ali que se começa`, l.linhas.map((x) => x.cheio));
    ok(l.conta === '9 para hoje' && l.barra === '9', `B: ${papel}: o número do título e o da barra são o mesmo`, [l.conta, l.barra]);
    ok(l.outros === 'Ver os outros 4', `B: ${papel}: e diz-se quantos faltam ver`, l.outros);
    await page.click('#hsTr .hj-mais'); await espera(150);
    l = await lista(page);
    ok(l.linhas.length === 9 && new Set(l.linhas.map((x) => x.id)).size === 9, `B: ${papel}: «Ver os outros» abre-os no mesmo sítio, cada pedido uma só vez`, l.linhas.map((x) => x.nome));
    // C: a ordem
    const nomes = l.linhas.map((x) => x.nome), pos = (n) => nomes.findIndex((x) => x.startsWith(n));
    ok(Math.max(pos('Urgente'), pos('Antigo Escreveu')) === 1, `C: ${papel}: primeiro o urgente e quem escreveu no WhatsApp`, nomes);
    ok(pos('Site') > 1 && pos('Site') < pos('Folha') && pos('Sem Dono') < pos('Folha'), `C: ${papel}: depois quem espera a primeira resposta e o que está sem dono`, nomes);
    ok(pos('Folha') < pos('Orçamento') && pos('Fatura') < pos('Orçamento'), `C: ${papel}: o trabalho feito por faturar vem antes do que falta fazer`, nomes);
    ok(pos('Orçamento') < pos('Manual') && pos('Manual') < pos('Visita'), `C: ${papel}: o resto pela prioridade e pelo atraso`, nomes);
    const de = (n) => l.linhas[pos(n)] || {};
    ok(/^Visita por marcar .*Urgente · 2 dias de atraso$/.test(de('Urgente').porque), `B: ${papel}: a razão diz o que falta, que é urgente e há quanto tempo`, de('Urgente'));
    ok(l.linhas.filter((x) => /Urgente/.test(x.porque)).length === 1, `B: ${papel}: «Urgente» só no que é urgente`, l.linhas.map((x) => x.porque));
    ok(/^Pedido novo do site, sem resposta há 20 dias$/.test(de('Site').porque), `B: ${papel}: um pedido do site por responder diz há quanto tempo espera`, de('Site'));
    ok(/falta a folha de obra/.test(de('Folha').porque) && /falta passar a fatura/.test(de('Fatura').porque), `B: ${papel}: por faturar diz qual é o passo que falta`, [de('Folha'), de('Fatura')]);
    ok(/Telefonar à administração do prédio/.test(de('Manual').porque), `B: ${papel}: quando alguém escreveu a próxima ação à mão, é ela que se lê`, de('Manual'));
    ok(/para hoje/.test(de('Visita').porque) && !/atraso/.test(de('Visita').porque), `B: ${papel}: o que é de hoje não se diz atrasado`, de('Visita'));
    ok(/Falta dizer quem trata/.test(de('Sem Dono').porque) && de('Sem Dono').bts[0] === 'Definir', `B: ${papel}: sem dono pede para o definir`, de('Sem Dono'));
    ok(!/€/.test(l.linhas.map((x) => x.porque).join()), `B: ${papel}: a lista não traz valores em euros`);
    // A cor é a da prioridade: com tudo a vermelho, o vermelho não dizia nada.
    const cores = await page.$$eval('#hsTr .hj-l', (ls) => ls.map((x) => [x.querySelector('.hj-n').innerText.split(' ')[0], x.style.getPropertyValue('--stripe')]));
    ok(cores.filter(([, c]) => /bad/.test(c)).length === 2 && cores.every(([n, c]) => !/bad/.test(c) || /Urgente|Antigo/.test(n)), `B: ${papel}: a barra vermelha só no urgente e em quem espera resposta`, cores);
    ok(!(await page.isVisible('#mapaAbrir')), `A: ${papel}: o «Fluxograma» não ocupa o cimo de Hoje`);
    // D: os antigos
    ok(pos('Antigo Um') < 0 && pos('Antigo Dois') < 0 && pos('Antigo Obra') < 0, `D: ${papel}: os que estão por confirmar não entram na lista`, nomes);
    ok(pos('Antigo Escreveu') >= 0 && /WhatsApp/.test(de('Antigo Escreveu').porque), `D: ${papel}: a não ser que o cliente tenha escrito`, de('Antigo Escreveu'));
    ok(/^4 pedidos antigos por arrumar/.test(l.antigos) && /Arrumar$/.test(l.antigos), `D: ${papel}: ficam numa linha à parte, com quantos são`, l.antigos);
    await page.click('#hsTr .hj-mais'); await espera(150);
    ok((await lista(page)).linhas.length === 5, `B: ${papel}: e volta a mostrar só os primeiros cinco`);
    semErros(ctx, `A a D, ${papel}`);
    await ctx.close();
  }

  // ---------- E: cada botão leva ao passo certo, e a linha sai quando o passo fica feito ----------
  if (corre('E')) {
    await semeia(DIA());
    const { ctx, page } = await entrar(CONTAS.chefe, COMPUTADOR);
    await abreTodos(page);
    await tocaLinha(page, 2); await espera(250);
    let g = await ligacoes(page);
    ok(g.length === 1 && /^mailto:site@exemplo\.invalid/.test(g[0]), 'E: «Responder» abre o email com o rascunho já escrito', g);
    ok(await page.isVisible('#enviei') && /Enviaste a mensagem a Site Fictício/.test(await page.innerText('#envieiTxt')), 'E: e pergunta se a mensagem saiu');
    await page.click('#envieiSim');
    ok(await ateQue(async () => !(await lista(page)).linhas.some((x) => x.id === ID(2)), 6000), 'E: respondido, sai logo da lista', await lista(page));
    ok((await lista(page)).conta === '8 para hoje', 'E: e o número desce', (await lista(page)).conta);
    await tocaLinha(page, 5); await page.waitForSelector('#t-ok');
    ok(await page.isVisible('#t-num') && /Orçamento enviado/.test(await page.innerText('#sheetBody')), 'E: «Já enviei» abre o registo do envio do orçamento');
    await fecha(page); await abreTodos(page);
    await tocaLinha(page, 4); await page.waitForSelector('#t-fat-n');
    ok(true, 'E: «Já faturei» abre o número da fatura');
    await fecha(page); await abreTodos(page);
    await tocaLinha(page, 3); await page.waitForFunction(() => !document.getElementById('folhaWrap').hidden);
    ok(/Folha Fictícia/.test(await page.evaluate(() => document.getElementById('folhaWrap').textContent + [...document.querySelectorAll('#folhaWrap input')].map((x) => x.value).join(' '))), 'E: «Preparar» abre a folha de obra deste pedido');
    await page.keyboard.press('Escape'); await espera(400); if (await page.isVisible('#folhaFechar')) await page.click('#folhaFechar');
    await hoje(page); await fecha(page); await abreTodos(page);
    await tocaLinha(page, 9); await page.waitForSelector('#mr-acao');
    ok(true, 'E: «Definir» abre o dono, a ação e a data ali mesmo');
    await page.locator('.pop.mudar .chip', { hasText: 'Hoje' }).click(); await page.locator('.pop.mudar button', { hasText: 'Guardar' }).click();
    ok(await ateQue(async () => ((await pedido(ID(9))).dados.dono || '') !== '', 6000), 'E: e grava quem trata');
    ok(await ateQue(async () => /Visita por marcar/.test(((await lista(page)).linhas.find((x) => x.id === ID(9)) || {}).porque || ''), 5000), 'E: definido, a linha passa a dizer o que falta', await lista(page));
    // WhatsApp
    await tocaLinha(page, 23); await espera(200); g = await ligacoes(page);
    ok(g.length === 1 && /wa\.me\/351900000123/.test(g[0]), 'E: quem escreveu no WhatsApp responde-se no WhatsApp', g);
    const m = await menuLinha(page, 23);
    ok(m.includes('Já vi a mensagem'), 'E: e pode dizer-se que a mensagem já foi vista', m);
    await escolhe(page, 'Já vi a mensagem');
    ok(await ateQue(async () => !(await lista(page)).linhas.some((x) => x.id === ID(23)), 6000), 'E: vista, o antigo volta a sair da lista');
    // «Passar para» o dia útil seguinte, com «Desfazer»
    const m7 = await menuLinha(page, 7), passar = m7.find((x) => /^Passar para /.test(x));
    ok(!!passar && m7.some((x) => /Mudar o que falta, quem trata ou o dia/.test(x)) && m7.includes('Já enviei'), 'E: o «⋯» tem adiar, mudar e o passo do orçamento', m7);
    const antes = (await pedido(ID(7))).dados.dataProximaAcao;
    await escolhe(page, 'Passar para ');
    ok(await ateQue(async () => (await pedido(ID(7))).dados.dataProximaAcao > HOJE, 6000), 'E: adiar passa a data para o dia útil seguinte', (await pedido(ID(7))).dados.dataProximaAcao);
    ok(await ateQue(async () => !(await lista(page)).linhas.some((x) => x.id === ID(7)), 5000), 'E: e a linha sai até lá');
    ok(/Manual Fictício/.test(await aviso(page)) && /Desfazer/.test(await aviso(page)), 'E: com «Desfazer» no aviso', await aviso(page));
    await page.click('#toast button');
    ok(await ateQue(async () => (await pedido(ID(7))).dados.dataProximaAcao === antes, 6000) && await ateQue(async () => (await lista(page)).linhas.some((x) => x.id === ID(7)), 5000), 'E: desfazer volta a pô-la na lista');
    // «Marcar»: no computador, a agenda com o pedido já escolhido
    await tocaLinha(page, 1); await page.waitForSelector('#agEscolha:not([hidden])');
    ok(await page.isVisible('#v-agenda') && /Urgente Fictício/.test(await page.innerText('#agEscolha')), 'E: «Marcar» abre a agenda com o pedido escolhido');
    ok(await ateQue(async () => (await page.$$('#agSemana .ag-vaga.sug')).length > 0, 6000), 'E: e a semana que se vê tem as vagas sugeridas, mesmo quando esta já não tem nenhuma');
    await hoje(page); await abreTodos(page);
    await linha(page, 6).locator('.hj-n').click(); await espera(300);
    ok(await page.isVisible('#sheetWrap') && (await page.innerText('#sheetTitle')) === 'Visita Fictícia', 'E: tocar no nome abre o pedido');
    await fecha(page);
    ok(await page.evaluate((id) => { const l = document.activeElement && document.activeElement.closest('.hj-l'); return !!l && l.dataset.id === id; }, ID(6)), 'E: e ao fechar o foco volta a essa linha');
    ok(page.avisos.length === 0, 'E: sem perguntas do navegador pelo caminho', page.avisos);
    semErros(ctx, 'E');
    await ctx.close();
    // No telemóvel, «Marcar» propõe as horas na própria ficha: um toque marca.
    await semeia(DIA());
    const T = await entrar(CONTAS.chefe, TELEFONE);
    await tocaLinha(T.page, 1);
    ok(await T.page.waitForSelector('#sheetWrap .bloco-agenda .ag-acao button', { timeout: 6000 }).then(() => true, () => false), 'E: no telemóvel, «Marcar» mostra as horas livres na ficha');
    ok(/Urgente Fictício/.test(await T.page.innerText('#sheetTitle')), 'E: do pedido certo');
    semErros(T.ctx, 'E, telemóvel');
    await T.ctx.close();
  }

  // ---------- F: «Depois», e o dia tratado ----------
  if (corre('F')) {
    await semeia([base(5, 'Orçamento Fictício', 'orcamento_por_fazer', -1), base(8, 'Depois Fictício', 'orcamento_por_fazer', 3), base(10, 'Mais Tarde Fictício', 'visita_por_marcar', 5), base(15, 'Obra Marcada Fictícia', 'em_execucao', 2, { proximaAcao: 'Instalar e trazer o RI assinado' }),
      base(20, 'Antigo Um Fictício', 'visita_por_marcar', -60, { porConfirmar: true })]);
    await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado) select '${ID(15)}', 'instalacao', array[id], public.ag_hora('${dia(2)}', '08:00'), public.ag_hora('${dia(2)}', '17:00'), 'marcada' from public.tecnicos limit 1`);
    const { ctx, page } = await entrar();
    let l = await lista(page);
    ok(l.linhas.length === 1 && l.conta === '1 para hoje' && l.barra === '1', 'F: só um para hoje', l);
    ok(l.depois.map((x) => x.nome).join() === 'Depois Fictício,Mais Tarde Fictício' && l.depois.every((x) => /para \d/.test(x.porque) && !x.cheio), 'F: «Depois» mostra os que se seguem, por ordem de data, sem contarem e sem os que já têm dia na agenda', l.depois);
    ok(!/com /.test(l.linhas[0].porque), 'F: quando os pedidos são todos da mesma pessoa, não se repete o nome', l.linhas[0].porque);
    ok(/Sem visitas hoje; a próxima é /.test((await ecra(page)).texto), 'F: e diz quando é a próxima visita ou obra', (await ecra(page)).texto.slice(0, 160));
    ok(l.outros === '' && /Depois/.test((await ecra(page)).texto), 'F: sem «Ver os outros», que não há');
    await menuLinha(page, 5); await escolhe(page, 'Passar para ');
    ok(await ateQue(async () => (await lista(page)).linhas.length === 0, 6000), 'F: tratado o último, não fica nada para hoje');
    l = await lista(page);
    ok(/tratado/i.test(l.vazio) && l.conta === '' && l.barra === '', 'F: e o ecrã di-lo, sem número na barra', l);
    ok(l.depois.length === 3, 'F: com o que vem a seguir por baixo', l.depois.map((x) => x.nome));
    semErros(ctx, 'F');
    await ctx.close();
  }

  // ---------- G: arrumar os antigos, um de cada vez ----------
  if (corre('G')) {
    await semeia(DIA());
    const { ctx, page } = await entrar();
    const cartao = () => page.evaluate(() => { const c = document.getElementById('antCartao'); return c ? { id: c.dataset.id, t: c.innerText.replace(/\s+/g, ' ').trim(), faltam: document.getElementById('sheetSub').textContent, bts: [...c.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => b.innerText.trim()) } : null; });
    await page.click('#hsAnt button'); await page.waitForSelector('#antCartao');
    let c = await cartao();
    ok(/Arrumar os antigos/.test(await page.innerText('#sheetTitle')) && /4/.test(c.faltam), 'G: abre o primeiro e diz quantos faltam', c);
    ok(c.id === ID(22) && /Antigo Obra Fictício/.test(c.t), 'G: começa pelo que já é trabalho aceite', c);
    ok(/Trabalho inventado n\.º 22/.test(c.t) && /há 20 dias/.test(c.t), 'G: mostra o que se sabe do pedido: o trabalho e há quanto tempo entrou', c.t);
    ok(!/Já não/.test(c.bts.join()) && c.bts.some((b) => /Já está feito/.test(b)), 'G: num trabalho aceite pergunta se já está feito, não o dá por perdido', c.bts);
    ok(/Ficou por fazer: Abrir a folha de obra/.test(c.t), 'G: e o que ficou por fazer, que é o que mais ajuda a lembrar', c.t);
    await tocaAnt(page, '#antCartao [data-ant=saltar]'); await espera(200);
    c = await cartao();
    ok(c.id !== ID(22) && /3/.test(c.faltam) && (await pedido(ID(22))).versao === 1, 'G: «Não sei» passa ao seguinte sem gravar nada', c);
    // O orçamento antigo: ainda é para fazer, para a semana
    while ((await cartao()).id !== ID(21)) { await tocaAnt(page, '#antCartao [data-ant=saltar]'); await espera(150); }
    c = await cartao();
    ok(new RegExp(`ORC0050_${ANO}`).test(c.t) && /Falar primeiro com o porteiro/.test(c.t), 'G: com o número do orçamento e as notas', c.t);
    await tocaAnt(page, '#antCartao [data-ant=sim]'); await espera(100);
    const quando = await page.$$eval('#antCartao [data-quando]', (xs) => xs.map((x) => [x.innerText.trim(), x.dataset.quando]));
    ok(quando.length >= 3 && quando[0][0] === 'Hoje' && quando.every(([, d]) => d >= HOJE) && new Set(quando.map((x) => x[1])).size === quando.length, 'G: «Sim» pergunta para quando, com dias todos diferentes', quando);
    const escolhido = quando[quando.length - 1][1];
    // Com a rede lenta, o toque vê-se logo: o botão diz que está a guardar e os outros param, para um segundo toque não decidir outra coisa.
    await page.route(/\/rpc\/guardar_pedido/, async (r) => { await espera(900); return r.fallback(); });
    await tocaAnt(page, `#antCartao [data-quando="${escolhido}"]`); await espera(150);
    const aGuardar = await page.$$eval('#antCartao button', (xs) => xs.map((x) => [x.innerText.trim(), x.disabled]));
    ok(aGuardar.some(([t]) => t === 'A guardar…') && aGuardar.every(([, d]) => d), 'G: enquanto grava, di-lo e não deixa tocar outra vez', aGuardar);
    ok(await ateQue(async () => (await pedido(ID(21))).dados.porConfirmar === false, 6000), 'G: fica confirmado na base de dados');
    let d = (await pedido(ID(21))).dados;
    ok(d.dataProximaAcao === escolhido && d.dono === pessoa && d.estado === 'orcamento_por_fazer' && Date.now() - Date.parse(d.entrouNoEstado) < 60000, 'G: com a data escolhida, no mesmo passo, e o relógio a contar a partir de agora', [d.dataProximaAcao, d.entrouNoEstado]);
    ok(d.historico.some((x) => /Dados confirmados/.test(x.texto)) && d.historico.some((x) => /Próxima ação: /.test(x.texto)), 'G: o histórico conta o que se decidiu', d.historico.slice(-3));
    ok(/Antigo Dois Fictício/.test(await aviso(page)) && /Desfazer/.test(await aviso(page)), 'G: com «Desfazer»', await aviso(page));
    const tapa = await page.evaluate(() => { const t = document.getElementById('toast').getBoundingClientRect(), b = [...document.querySelectorAll('#antCartao button, #antFim button')].filter((x) => x.getClientRects().length).map((x) => x.getBoundingClientRect()); return b.some((r) => r.top < t.bottom && r.bottom > t.top && r.left < t.right && r.right > t.left); });
    ok(!tapa, 'G: o aviso não tapa os botões do pedido seguinte');
    // Passar os que faltam, já não é preciso
    c = await cartao();
    if (!c) { await tocaAnt(page, '#antFim [data-ant=outra]'); await espera(150); }
    while ((await cartao()).id !== ID(20)) { await tocaAnt(page, '#antCartao [data-ant=saltar]'); await espera(150); if (!(await cartao())) { await tocaAnt(page, '#antFim [data-ant=outra]'); await espera(150); } }
    await tocaAnt(page, '#antCartao [data-ant=nao]'); await espera(100);
    const motivos = await page.$$eval('#antCartao [data-motivo]', (xs) => xs.map((x) => x.dataset.motivo));
    ok(motivos.length >= 4 && motivos.includes('Desistiu ou adiou') && motivos.includes('Sem resposta'), 'G: «Já não é» pergunta porquê, com os motivos de sempre', motivos);
    await tocaAnt(page, '#antCartao [data-motivo="Desistiu ou adiou"]');
    ok(await ateQue(async () => (await pedido(ID(20))).dados.estado === 'perdido', 6000), 'G: fecha o pedido');
    d = (await pedido(ID(20))).dados;
    ok(d.motivo === 'Desistiu ou adiou' && d.dataFecho === HOJE && !d.porConfirmar && !d.proximaAcao, 'G: com o motivo e a data', [d.motivo, d.dataFecho]);
    await page.click('#toast button');
    ok(await ateQue(async () => { const x = (await pedido(ID(20))).dados; return x.estado === 'visita_por_marcar' && x.porConfirmar === true; }, 6000), 'G: «Desfazer» repõe o pedido como estava');
    ok(await ateQue(async () => /^3 pedidos antigos por arrumar/.test((await lista(page)).antigos), 4000) && await page.isVisible('#sheetWrap'), 'G: volta a contar como por arrumar, e continua-se', (await lista(page)).antigos);
    // O telemóvel volta atrás com o gesto de sempre
    await page.goBack(); await espera(400);
    ok(!(await page.isVisible('#sheetWrap')) && await page.isVisible('#v-hoje'), 'G: voltar atrás no telemóvel fecha e fica em Hoje');
    ok(/^3 pedidos antigos por arrumar/.test((await lista(page)).antigos), 'G: em Hoje, o número acompanha', (await lista(page)).antigos);
    // Todos vistos: diz-se, e fecha-se
    await page.click('#hsAnt button'); await page.waitForSelector('#antCartao');
    for (let i = 0; i < 5 && await cartao(); i++) { await tocaAnt(page, '#antCartao [data-ant=saltar]'); await espera(120); }
    const f = await page.innerText('#antFim').catch(() => '');
    ok(/3/.test(f) && /Ver outra vez/.test(f), 'G: no fim diz quantos ficaram por decidir', f);
    await tocaAnt(page, '#antFim [data-ant=fechar]'); await espera(300);
    ok(!(await page.isVisible('#sheetWrap')), 'G: e fecha');
    ok(page.avisos.length === 0, 'G: sem perguntas do navegador', page.avisos);
    semErros(ctx, 'G');
    await ctx.close();
    // Com uma descrição comprida e notas (como as do Excel), num telemóvel pequeno, as quatro respostas veem-se sem deslizar, e o texto lê-se todo.
    await semeia([base(21, 'Antigo Comprido Fictício', 'orcamento_por_fazer', -61, { porConfirmar: true, descricao: 'Trabalho inventado com muitos pormenores. '.repeat(7) + 'Fim da descrição.', notas: 'Notas inventadas. '.repeat(6) + 'Fim das notas.' })]);
    const Q = await entrar(CONTAS.chefe, { largura: 360, altura: 640, tatil: true });
    await Q.page.click('#hsAnt button'); await Q.page.waitForSelector('#antCartao'); await espera(200);
    const veem = () => Q.page.evaluate(() => { const alto = (e) => e.getBoundingClientRect(), s = alto(document.getElementById('sheet')), t = [...document.querySelectorAll('#antCartao .ant-t')].pop();
      const bts = ['sim', 'feito', 'nao', 'saltar'].map((k) => document.querySelector(`#antCartao [data-ant=${k}]`)).map((b) => { const r = alto(b), c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.bottom <= Math.min(s.bottom, innerHeight) + 1 && b.contains(c); });
      const f = document.createRange(); f.selectNodeContents(t); const u = [...f.getClientRects()].pop(), por = document.querySelector('#antCartao .ant-p').getBoundingClientRect(); return { bts, fimLe: u.bottom <= por.top + 1 }; });
    let q = await veem();
    ok(q.bts.every(Boolean), 'G: com um texto comprido, as quatro respostas estão à vista sem deslizar', q);
    await Q.page.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = s.scrollHeight; }); await espera(150); q = await veem();
    ok(q.bts.every(Boolean) && q.fimLe, 'G: e deslizando lê-se o texto até ao fim', q);
    semErros(Q.ctx, 'G, telemóvel pequeno'); await Q.ctx.close();
    // A ordem: as obras já aceites, depois os urgentes, e só depois os outros.
    await semeia([base(31, 'Visita Normal Fictícia', 'visita_por_marcar', -70, { porConfirmar: true }), base(32, 'Orçamento Normal Fictício', 'orcamento_por_fazer', -70, { porConfirmar: true }), base(33, 'Visita Urgente Fictícia', 'visita_por_marcar', -70, { porConfirmar: true, prioridade: 'P1' }), base(34, 'Obra Fictícia', 'em_execucao', -70, { porConfirmar: true })]);
    const O = await entrar(), vistos = []; await O.page.click('#hsAntBt'); await O.page.waitForSelector('#antCartao');
    for (let i = 0; i < 4; i++) { const x = await O.page.$eval('#antCartao', (e) => [Number(e.dataset.id.slice(3, 7)), /Urgente/.test(e.querySelector('.ant-i').textContent)]); vistos.push(x); await tocaAnt(O.page, '#antCartao [data-ant=saltar]'); await espera(100); }
    ok(vistos.map((x) => x[0]).join() === '34,33,32,31' && vistos.filter((x) => x[1]).map((x) => x[0]).join() === '33', 'G: primeiro as obras aceites, depois os urgentes (e di-lo), depois os outros', vistos);
    semErros(O.ctx, 'G, ordem'); await O.ctx.close();
    // Sem nenhum por confirmar, a linha não existe.
    await semeia([base(5, 'Orçamento Fictício', 'orcamento_por_fazer', -1)]);
    const Z = await entrar();
    ok((await lista(Z.page)).antigos === '', 'G: sem antigos por confirmar, a linha desaparece');
    await Z.ctx.close();
  }

  // ---------- H: nada se perde ----------
  if (corre('H')) {
    await semeia(DIA());
    const { ctx, page } = await entrar(CONTAS.chefe, COMPUTADOR);
    ok(await page.isVisible('#hjTudoBt') && await page.getAttribute('#hjTudoBt', 'aria-expanded') === 'false', 'H: «Ver todas as listas e números» está no fundo, fechado');
    await page.click('#hjTudoBt'); await espera(250);
    let e = await ecra(page);
    ok(['Orçamentos', 'Por faturar e por receber', 'Contratos este mês', 'Enviar hoje', 'Alertas'].every((t) => e.titulos.includes(t)) && e.numeros >= 4, 'H: um toque mostra as listas e os números de sempre', [e.titulos, e.numeros]);
    ok(await page.isVisible('#hjLeads'), 'H: e as leads por decidir');
    ok(await page.getAttribute('#hjTudoBt', 'aria-expanded') === 'true' && /Esconder/.test(await page.innerText('#hjTudoBt')), 'H: o mesmo botão volta a escondê-las');
    await page.evaluate(() => { location.hash = '#gerir'; }); await espera(300); await hoje(page);
    ok(await page.isVisible('#hjEnv'), 'H: ir a outro ecrã e voltar deixa-as abertas');
    await page.click('#hjTudoBt'); await espera(200);
    ok(!(await page.isVisible('#hjEnv')), 'H: e fecham-se com outro toque');
    await page.click('#hjTudoBt'); await page.reload(); await page.waitForSelector('#hsTr .hj-l'); await espera(400);
    ok(!(await page.isVisible('#hjEnv')), 'H: ao abrir a app outra vez, começa sempre simples');
    // O aviso das cópias existe (não há nenhuma cópia nesta base), mas por baixo da lista.
    const o = await page.evaluate(() => { const y = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return b.height ? Math.round(b.top) : null; }; return { lista: y('hsTr'), copia: y('hjCopia') }; });
    ok(o.copia != null && o.copia > o.lista, 'H: o aviso das cópias fica por baixo da lista, não antes dela', o);
    ok(await page.isVisible('#hjCopia .btn'), 'H: com o botão para a guardar');
    semErros(ctx, 'H');
    await ctx.close();
  }

  // ---------- I: o ecrã completo e o técnico, como sempre ----------
  if (corre('I')) {
    await semeia(DIA());
    const C = await entrar(CONTAS.chefe, COMPUTADOR, true);
    let e = await ecra(C.page);
    ok(!(await C.page.isVisible('#hsTr')) && !(await C.page.isVisible('#hjTudoBt')) && e.titulos.join('|') === 'Enviar hoje|Visitas de hoje|Alertas' && e.numeros === 4, 'I: com o modo simples desligado, o ecrã é o de sempre', [e.titulos, e.numeros]);
    const ordem = await C.page.evaluate(() => [...document.getElementById('v-hoje').children].filter((x) => !['hjFoco', 'hjTudoBt'].includes(x.id)).map((x) => x.id || x.className.split(' ')[0]).join(' '));
    ok(ordem === 'hjOla hjLeads hjCopia hjCopiaSem hjSimples hjKpis hjDono hj-fila hj-grid', 'I: pela ordem de sempre', ordem);
    // Ligar e desligar o modo simples na mesma página: as peças voltam ao seu lugar.
    const muda = async (sim) => { await C.page.evaluate((v) => { const c = document.getElementById('chkSimples'); c.checked = v; c.dispatchEvent(new Event('change', { bubbles: true })); }, sim); await espera(300); };
    await muda(true);
    ok(await C.page.isVisible('#hsTr') && !(await C.page.isVisible('#hjAl')), 'I: ligar o modo simples mostra a lista nova');
    await muda(false);
    e = await ecra(C.page);
    ok(!(await C.page.isVisible('#hsTr')) && e.titulos.join('|') === 'Enviar hoje|Visitas de hoje|Alertas', 'I: e desligá-lo volta a pôr tudo onde estava', e.titulos);
    semErros(C.ctx, 'I, completo');
    await C.ctx.close();
    const T = await entrar(CONTAS.tecnico, TELEFONE);
    e = await ecra(T.page);
    ok(!(await T.page.isVisible('#hsTr')) && !(await T.page.isVisible('#hjTudoBt')) && !(await T.page.isVisible('#hsAnt')) && /O meu dia/.test(e.titulos[0] || ''), 'I: o técnico continua com «O meu dia», e mais nada disto', e.titulos);
    ok(!/antigos por confirmar|Para tratar/.test(e.texto), 'I: nem no texto');
    semErros(T.ctx, 'I, técnico');
    await T.ctx.close();
  }

  // ---------- J: em todos os aparelhos, com visitas hoje ----------
  if (corre('J')) {
    // Uma visita e uma obra de hoje, uma visita de hoje já feita (o pedido seguiu para «Por faturar») e uma obra com dia para daqui a uns dias.
    await semeia(DIA().concat([base(12, 'Visita de Hoje Fictícia com um nome bastante comprido para o telemóvel', 'visita_marcada', 0, { dataVisita: HOJE, horaVisita: '10:00' }),
      base(13, 'Obra de Hoje Fictícia', 'em_execucao', 0, { proximaAcao: 'Instalar e trazer o RI assinado', dono: 'Escritório Teste' }), base(14, 'Já Feita Fictícia', 'por_faturar', 1),
      base(15, 'Obra Marcada Fictícia', 'em_execucao', 6, { proximaAcao: 'Instalar e trazer o RI assinado' }), base(16, 'Do Escritório Fictício', 'orcamento_por_fazer', -1, { dono: 'Escritório Teste' })]));
    const tec = (await bd.json('select id from public.tecnicos limit 1'))[0].id;
    for (const [n, tipo, d, a, b, est] of [[12, 'visita', HOJE, '10:00', '11:00', 'marcada'], [13, 'instalacao', HOJE, '13:00', '17:00', 'marcada'], [14, 'visita', HOJE, '08:00', '09:00', 'feita'], [15, 'instalacao', dia(6), '08:00', '17:00', 'marcada']])
      await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado) values ('${ID(n)}', '${tipo}', array['${tec}']::uuid[], public.ag_hora('${d}', '${a}'), public.ag_hora('${d}', '${b}'), '${est}')`);
    for (const [nome, disp] of [['telemóvel', TELEFONE], ['telemóvel pequeno', { largura: 320, altura: 568, tatil: true }], ['tablet ao alto', { largura: 820, altura: 1180, tatil: true }], ['tablet deitado', TABLET], ['computador', COMPUTADOR]]) {
      const { ctx, page } = await entrar(CONTAS.escritorio, disp);
      await abreTodos(page);
      const e = await ecra(page);
      ok(e.titulos.slice().sort().join('|') === 'Para tratar|Visitas de hoje', `J: ${nome}: com visitas hoje, há dois títulos e mais nada`, e.titulos);
      ok(e.largura <= e.janela, `J: ${nome}: nada sai do ecrã para o lado`, [e.largura, e.janela]);
      const g = await page.evaluate(() => { const vis = (x) => x.getClientRects().length > 0, r = (x) => x.getBoundingClientRect(), v = document.getElementById('v-hoje');
        return { alvos: [...v.querySelectorAll('.btn, .mais-b, .hj-mais, #hjTudoBt')].filter(vis).map((x) => [x.innerText.trim() || '⋯', Math.round(Math.min(r(x).height, x.classList.contains('mais-b') ? r(x).width : 999))]), vis: r(document.getElementById('hjVis')).top, tr: r(document.getElementById('hsTr')).top,
          cheios: [...v.querySelectorAll('.btn')].filter(vis).filter((x) => { const c = getComputedStyle(x).backgroundColor; return !/rgba\(0, 0, 0, 0\)|transparent/.test(c); }).length,
          cortado: [...v.querySelectorAll('#hsTr .hj-n, #hsTr .hj-s, #hsTr .btn')].filter(vis).filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.innerText) }; });
      if (disp.tatil) ok(g.alvos.every(([, a]) => a >= 44), `J: ${nome}: os botões têm 44 px ou mais`, g.alvos.filter(([, a]) => a < 44));
      ok(g.cortado.length === 0, `J: ${nome}: as razões e os nomes leem-se inteiros`, g.cortado);
      ok(g.cheios === 1, `J: ${nome}: há um só botão cheio no ecrã`, g.cheios);
      if (disp.largura < 980) ok(g.vis < g.tr, `J: ${nome}: as visitas de hoje vêm primeiro`, g); else ok(Math.abs(g.vis - g.tr) < 12, `J: ${nome}: as visitas ficam ao lado da lista, no cimo`, g);
      const tr = (await lista(page)).linhas;
      ok(!tr.some((x) => x.id === ID(12) || x.id === ID(13)), `J: ${nome}: a visita e a obra de hoje não se repetem em «Para tratar»`, tr.filter((x) => x.id === ID(12) || x.id === ID(13)));
      ok(tr.some((x) => x.id === ID(14) && /falta a folha de obra/.test(x.porque)), `J: ${nome}: a visita já feita não esconde o passo seguinte`, tr.map((x) => x.nome));
      ok(tr.filter((x) => ![ID(9), ID(16)].includes(x.id)).every((x) => /com Chefe$/.test(x.porque)) && !/com /.test(tr.find((x) => x.id === ID(16)).porque), `J: ${nome}: com pedidos de mais de uma pessoa, diz-se de quem é o que não é meu`, tr.map((x) => x.porque));
      semErros(ctx, `J, ${nome}`);
      await ctx.close();
    }
    // Tema escuro: os textos leem-se (4,5 para 1).
    const N = await aparelho(TELEFONE); const np = await N.newPage(); await np.emulateMedia({ colorScheme: 'dark' });
    await np.goto((await import('./registo/comum.mjs')).BASE + '/registo/index.html#hoje'); await entra(np, CONTAS.chefe); await np.waitForSelector('#hsTr .hj-l'); await espera(300);
    const contraste = await np.evaluate(() => { const cor = (s) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
      const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const fundo = (e) => { for (let x = e; x; x = x.parentElement) { const c = cor(getComputedStyle(x).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255]; };
      return [...document.querySelectorAll('#hsTr .hj-n, #hsTr .hj-s, #hsTr .hj-s *, #hsTr .btn, #hsAnt *, #hjTudoBt')].filter((e) => e.getClientRects().length && e.innerText && e.innerText.trim()).map((e) => { const a = lum(cor(getComputedStyle(e).color)), b = lum(fundo(e)); return [e.innerText.trim().slice(0, 30), +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2)]; }).filter(([, c]) => c < 4.5); });
    ok(contraste.length === 0, 'J: no tema escuro, tudo se lê', contraste);
    await N.close();
  }

  // ---------- K: sem rede ----------
  if (corre('K')) {
    await semeia(DIA());
    const { ctx, page } = await entrar();
    await ctx.setOffline(true); await espera(300);
    ok((await lista(page)).linhas.length === 5, 'K: sem rede, a lista continua');
    await abreTodos(page);
    await menuLinha(page, 7); await escolhe(page, 'Passar para ');
    ok(await ateQue(async () => !(await lista(page)).linhas.some((x) => x.id === ID(7)), 5000), 'K: adiar sem rede tira a linha');
    ok(/Sem rede/.test(await aviso(page)), 'K: e diz que fica guardado neste aparelho', await aviso(page));
    ok((await pedido(ID(7))).versao === 1, 'K: ainda não está na base de dados');
    await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    ok(await ateQue(async () => (await pedido(ID(7))).dados.dataProximaAcao > HOJE, 9000), 'K: com a rede de volta, grava-se');
    semErros(ctx, 'K');
    await ctx.close();
  }

  // ---------- M: todos os estados ----------
  if (corre('M')) {
    const E = (n, nome, estado, extra) => base(n, nome + ' Fictício', estado, -1, extra), conf = new Date(Date.now() - 86400000).toISOString();
    const orc = (n) => ({ num: `ORC00${n}_${ANO}`, seq: n, ano: Number(ANO), valor: 500, dataEnvio: dia(-10), enviadoPorOnde: 'whatsapp', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao' });
    await semeia([
      E(31, 'Marcada Passada', 'visita_marcada', { dataVisita: dia(-1) }), E(32, 'Marcada Sem Data', 'visita_marcada', { dataVisita: null }), E(33, 'Rever', 'orcamento_por_fazer', { revisaoPendente: true }),
      E(34, 'Espera Decisão', 'espera_cliente', orc(34)), E(35, 'Espera Falta', 'espera_cliente', { esperaDe: 'orcamento_por_fazer', esperaMotivo: 'pausa', falta: ['fotos do local'], proximaAcao: 'Voltar a pedir ao cliente o que falta' }),
      E(36, 'Fornecedor', 'espera_fornecedor', { esperaDe: 'em_execucao', esperaMotivo: 'pausa' }), E(37, 'Obra Aceite', 'em_execucao', { tipo: 'instalacao', dataAceite: dia(-8), num: `ORC0037_${ANO}`, valor: 900 }),
      E(38, 'Por Receber', 'faturado', { fatura: 'FT TESTE/38', dataFatura: dia(-40), valorFatura: 100 }), E(39, 'Entregue', 'por_faturar', { entregaTecnica: { ri: 'riX', em: conf, por: 'Técnico Teste' }, ris: [{ id: 'riX', dataInicio: dia(-1), assTec: 'x', linhas: [], materiais: [] }] }),
      E(40, 'Respondeu', 'espera_cliente', { ...orc(40), proximaAcao: 'Definir a próxima ação: o cliente respondeu' }), E(41, 'Telefonou', 'novo', { proximaAcao: 'Marcar a visita' }), E(42, 'Sem Contacto', 'novo', { origem: 'site', canal: 'email', contacto: '', ultimoContacto: null }),
      E(43, 'Aceite Por Marcar', 'visita_por_marcar', { dataAceite: dia(-3) }), E(44, 'Devolvido', 'em_execucao', { relatorioDevolvido: { ri: 'riY', motivo: 'faltam as horas', em: conf, por: 'Escritório Teste' }, ris: [{ id: 'riY', dataInicio: dia(-1), linhas: [], materiais: [] }] }),
    ]);
    await bd.sql('select public.seg_diario(null)');
    // O 40 já respondeu: o ciclo dos lembretes está fechado, como o deixa «O cliente respondeu».
    await bd.sql(`update public.seguimentos set fechado_em = now(), fecho = 'respondeu', estado = case when estado = 'pendente' then 'cancelado' else estado end where pedido_id = '${ID(40)}';
      update public.pedidos set dados = dados || '{"proximaAcao":"Definir a próxima ação: o cliente respondeu","dataProximaAcao":"${HOJE}"}'::jsonb where id = '${ID(40)}'`);
    const { ctx, page } = await entrar(CONTAS.chefe, COMPUTADOR);
    await abreTodos(page);
    const l = (await lista(page)).linhas, de = (n) => l.find((x) => x.id === ID(n)) || { porque: 'não aparece', bts: [] };
    const espero = [[31, /^A visita foi a \d+ \S+: falta dizer como correu$/, 'Abrir'], [32, /^Falta a data da visita$/, 'Marcar'], [33, /^Orçamento por rever: o cliente pediu alterações/, 'Já enviei'], [34, /^Orçamento enviado há 10 dias, sem resposta$/, 'Insistir'],
      [35, /^À espera do cliente: fotos do local$/, 'Pedir'], [36, /^À espera do fornecedor: perguntar se já chegou/, 'Já perguntei'], [37, /^Obra aceite: falta marcar o dia/, 'Marcar'], [38, /^Fatura de \d+ \S+ por receber, há 40 dias$/, 'Insistir'],
      [39, /^Trabalho feito hoje: falta conferir o relatório do técnico$/, 'Conferir'], [40, /^O cliente respondeu: falta decidir o passo seguinte/, 'Abrir'], [41, /^Já falaste com o cliente: falta marcar a visita/, 'Marcar'], [42, /^Pedido novo do site, sem resposta há 20 dias \(falta o contacto\)$/, 'Abrir'],
      [43, /^Obra aceite: falta marcar o dia/, 'Marcar'], [44, /^Com o técnico, a corrigir o relatório: faltam as horas/, 'Abrir']];
    for (const [n, re, bt] of espero) ok(re.test(de(n).porque) && de(n).bts.join() === bt, `M: ${de(n).nome || ID(n)}: a razão e o botão`, [de(n).porque, de(n).bts]);
    ok(l.length === espero.length && new Set(l.map((x) => x.id)).size === l.length, 'M: cada um uma só vez, e mais nenhum', l.map((x) => x.nome));
    // Cada botão leva ao seu passo.
    const vai = async (n, sel, onde) => { await tocaLinha(page, n); ok(await page.waitForSelector(sel, { state: 'visible', timeout: 6000 }).then(() => true, () => false), `M: ${de(n).nome}: «${de(n).bts[0]}» ${onde}`); await fecha(page); await hoje(page); await abreTodos(page); };
    await vai(31, '#btnPrincipal', 'abre o pedido no passo seguinte'); await vai(33, '#t-num', 'abre o registo do envio'); await vai(36, '#t-data', 'pede a data da próxima pergunta'); await vai(37, '#agEscolha:not([hidden])', 'abre a agenda com a obra escolhida');
    await ligacoes(page);
    for (const [n, re] of [[34, /wa\.me\/351900000134/], [38, /wa\.me\/351900000138/]]) { await tocaLinha(page, n); await espera(200); const g = await ligacoes(page); ok(g.length === 1 && re.test(g[0]), `M: ${de(n).nome}: «Insistir» abre a conversa do cliente`, g); }
    // «Já pagou» está no «⋯» da fatura por receber, e «O cliente já respondeu» no do orçamento.
    ok((await menuLinha(page, 38)).includes('Já pagou'), 'M: na fatura por receber, «Já pagou» está no «⋯»'); await escolhe(page, 'Já pagou');
    ok(await page.waitForSelector('#t-pag', { state: 'attached', timeout: 5000 }).then(() => true, () => false), 'M: e abre a data do pagamento'); await fecha(page); await hoje(page); await abreTodos(page);
    ok((await menuLinha(page, 34)).includes('O cliente já respondeu'), 'M: no orçamento sem resposta, dizer que o cliente respondeu está no «⋯»'); await page.keyboard.press('Escape');
    semErros(ctx, 'M'); await ctx.close();
  }

  // ---------- N: falar com o cliente ----------
  if (corre('N')) {
    const lead = (n, nome, extra) => base(n, nome + ' Fictício', 'novo', 0, { ...semContacto, contacto: `lead${n}@exemplo.invalid`, criado: new Date(Date.now() - n * 3600000).toISOString(), ...extra });
    // Só pedidos do site: a lista desenha-se antes de os rascunhos chegarem, e o texto da linha não muda quando eles chegam.
    await semeia([lead(51, 'Primeiro'), lead(99, 'Mais Antigo'), lead(53, 'Ao Telefone', { contacto: '210 000 053', canal: 'telefone' })]);
    const { ctx, page } = await entrar(CONTAS.chefe, COMPUTADOR);
    let l = (await lista(page)).linhas;
    ok(l.map((x) => x.nome).join() === 'Mais Antigo Fictício,Ao Telefone Fictício,Primeiro Fictício', 'N: entre os que esperam a primeira resposta, primeiro quem espera há mais tempo', l.map((x) => x.nome));
    await tocaLinha(page, 51); await espera(200);
    let g = await ligacoes(page);
    ok(g.length === 1 && /^mailto:lead51@/.test(g[0]) && /subject=\S/.test(g[0]) && /body=\S{30}/.test(g[0]), 'N: «Responder» leva sempre o texto preparado, nunca uma mensagem em branco', g);
    ok(await page.isVisible('#enviei') && /Enviaste a mensagem a Primeiro Fictício\?/.test(await page.innerText('#envieiTxt')), 'N: e pergunta se saiu, sem palavras de dentro da casa', await page.innerText('#envieiTxt'));
    await page.click('#envieiNao'); await espera(500);
    // Um pedido que chega com a página aberta.
    await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado_por) values ${[lead(54, 'Acabado de Chegar', { criado: new Date().toISOString(), atualizadoPor: 'site' })].map((p) => `('${p.id}', '${JSON.stringify(p.dados).replace(/'/g, "''")}'::jsonb, 1, 'site')`)}`);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    ok(await ateQue(async () => (await lista(page)).linhas.some((x) => x.id === ID(54)), 8000), 'N: um pedido que chega com a página aberta entra na lista');
    ok(/chegou hoje$/.test(((await lista(page)).linhas.find((x) => x.id === ID(54)) || {}).porque || ''), 'N: e diz que chegou hoje');
    await espera(600); await tocaLinha(page, 54); await espera(200); g = await ligacoes(page);
    ok(g.length === 1 && /subject=\S/.test(g[0]) && /body=\S{30}/.test(g[0]), 'N: também com o texto preparado', g);
    await page.click('#envieiNao'); await espera(500);
    // O texto corrigido à mão é o que segue.
    await bd.sql(`update public.seguimentos set rascunho = 'Texto corrigido por alguém' where pedido_id = '${ID(51)}' and estado = 'pendente'`);
    await page.evaluate(() => window.dispatchEvent(new Event('online'))); await espera(1200);
    await tocaLinha(page, 51); await espera(200); g = await ligacoes(page);
    ok(/Texto%20corrigido/.test(g[0] || ''), 'N: se alguém corrigiu o texto, é o corrigido que segue', g);
    await page.click('#envieiNao'); await espera(500);
    // Ligar: o número lê-se, e a pergunta fica até se responder, mesmo que a página se recarregue.
    await tocaLinha(page, 53); await espera(200); g = await ligacoes(page);
    ok(g.length === 1 && /^tel:\+?351210000053/.test(g[0]), 'N: «Ligar» abre a chamada', g);
    ok(/Falaste com Ao Telefone Fictício \(210\s000\s053\)\?/.test(await page.innerText('#envieiTxt')), 'N: e mostra o número, para quem liga de outro telefone', await page.innerText('#envieiTxt'));
    await page.reload(); await page.waitForSelector('#hsTr .hj-l'); await espera(900);
    ok(await page.isVisible('#enviei') && /Falaste com Ao Telefone/.test(await page.innerText('#envieiTxt')), 'N: a pergunta não desaparece, nem ao recarregar: a chamada pode ter sido comprida');
    ok(await page.isVisible('#envieiFora'), 'N: e quem não chegou a ligar pode dizê-lo');
    await page.click('#envieiNao');
    ok(await ateQue(async () => /Não atendeu\. Volta a aparecer (amanhã|n[ao] )/.test(await aviso(page)), 8000), 'N: «Não atendeu» diz quando volta a aparecer', await aviso(page));
    ok(await ateQue(async () => !(await lista(page)).linhas.some((x) => x.id === ID(53)), 6000), 'N: e a linha sai até lá');
    ok(await ateQue(async () => /ligaste e não atendeu/.test(((await lista(page)).depois.find((x) => x.id === ID(53)) || {}).porque || ''), 6000), 'N: em «Depois» lembra que já se ligou', (await lista(page)).depois);
    // «Já falei com o cliente»: a linha passa a dizer o que falta, com o botão certo, e pode desfazer-se.
    await menuLinha(page, 99); await escolhe(page, 'Já falei com o cliente');
    ok(await ateQue(async () => /^Já falaste com o cliente: falta marcar a visita/.test(((await lista(page)).linhas.find((x) => x.id === ID(99)) || {}).porque || ''), 6000), 'N: depois de falar, a linha diz que falta marcar a visita', await lista(page));
    ok((await lista(page)).linhas.find((x) => x.id === ID(99)).bts[0] === 'Marcar' && !page.url().includes('#p/'), 'N: com o botão para a marcar, sem abrir a ficha');
    ok(/Falta marcar a visita/.test(await aviso(page)) && /Desfazer/.test(await aviso(page)), 'N: e com «Desfazer»', await aviso(page));
    await page.click('#toast button');
    ok(await ateQue(async () => /sem resposta/.test(((await lista(page)).linhas.find((x) => x.id === ID(99)) || {}).porque || ''), 6000), 'N: desfeito, volta a esperar resposta', await lista(page));
    await espera(700); await tocaLinha(page, 99); await espera(200); g = await ligacoes(page);
    ok(g.length === 1 && /subject=\S/.test(g[0]) && /body=\S{30}/.test(g[0]), 'N: e «Responder» continua a levar o texto preparado', g); await page.click('#envieiNao'); await espera(500);
    semErros(ctx, 'N, escrever'); await ctx.close();

    // A rede lenta: os pedidos já se veem, mas os textos e a agenda ainda não chegaram. O toque espera por eles.
    await semeia([lead(58, 'Apressado'), base(59, 'Marcar Já Fictício', 'visita_por_marcar', 0)]);
    const R = await aparelho({ ...TELEFONE }); await R.addInitScript(prendeLigacoes); const rp = await abre(R, '#hoje'); rp.setDefaultTimeout(8000);
    await rp.route(/\/rest\/v1\/(seguimentos|v_agenda)\?/, async (r) => { await espera(2200); return r.fallback(); });
    await entra(rp, CONTAS.chefe); await rp.waitForSelector(`#hsTr .hj-l[data-id="${ID(58)}"]`); await tocaLinha(rp, 58); await espera(250);
    ok((await ligacoes(rp)).length === 0 && /a ir buscar o texto/.test(await aviso(rp)), 'N: com a rede lenta, «Responder» espera pelo texto, e di-lo', await aviso(rp));
    await ateQue(async () => await rp.evaluate(() => window.__ligacoes.length > 0), 6000); g = await ligacoes(rp);
    ok(g.length === 1 && /subject=\S/.test(g[0]) && /body=\S{30}/.test(g[0]) && await aviso(rp) === '', 'N: e abre a mensagem com ele', g);
    await rp.reload(); await rp.waitForSelector(`#hsTr .hj-l[data-id="${ID(59)}"]`); await tocaLinha(rp, 59); await espera(250);
    ok(!(await rp.isVisible('#sheetWrap')) && /a ir buscar a agenda/.test(await aviso(rp)), 'N: «Marcar» espera pela agenda', await aviso(rp));
    ok(await rp.waitForSelector('#sheetWrap .bloco-agenda .ag-acao button', { timeout: 9000 }).then(() => true, () => false), 'N: e mostra as horas livres, em vez da data escrita à mão');
    semErros(R, 'N, rede lenta'); await R.close();

    // A chamada atendida fica registada, fecha os lembretes e a linha pede a visita. Num telemóvel pequeno, as três respostas cabem.
    const tel = (n) => ({ contacto: `210 000 0${n}`, canal: 'telefone' });
    await semeia([lead(55, 'Atendeu', tel(55)), lead(56, 'Sem Ligar', tel(56)), base(57, 'Fatura ao Telefone Fictício', 'faturado', -1, { ...tel(57), fatura: 'FT TESTE/57', dataFatura: dia(-40), valorFatura: 100, faturaIva: 23, faturaTotal: 123, proximaAcao: 'Confirmar o pagamento' })]);
    await bd.sql('select public.seg_diario(null)');
    const C = await entrar(CONTAS.chefe, { largura: 320, altura: 568, tatil: true }), cp = C.page;
    await tocaLinha(cp, 56); await espera(300);
    const caixa = await cp.evaluate(() => { const r = (e) => e.getBoundingClientRect(), b = [...document.querySelectorAll('#enviei .enviei-b button')].filter((x) => x.getClientRects().length), rail = r(document.querySelector('.rail'));
      return { nomes: b.map((x) => x.innerText.trim()), dentro: b.every((x) => r(x).left >= 0 && r(x).right <= innerWidth && r(x).bottom <= rail.top + 1 && r(x).height >= 40), sobre: b.some((x, i) => b.slice(i + 1).some((y) => r(x).left < r(y).right && r(y).left < r(x).right && r(x).top < r(y).bottom && r(y).top < r(x).bottom)), alto: Math.round(r(document.getElementById('enviei')).height) }; });
    ok(caixa.nomes.join() === 'Não liguei,Não atendeu,Sim, falei' && caixa.dentro && !caixa.sobre && caixa.alto <= 170, 'N: num telemóvel de 320, as três respostas da chamada cabem, sem se taparem', caixa);
    await cp.click('#envieiFora'); await espera(500);
    ok(!(await cp.isVisible('#enviei')) && (await bd.json(`select count(*)::int n from public.seguimentos where pedido_id = '${ID(56)}' and estado = 'pendente'`))[0].n === 1 && /sem resposta|chegou hoje/.test((await lista(cp)).linhas.find((x) => x.id === ID(56)).porque), 'N: «Não liguei» não regista nada, e a linha continua lá', await lista(cp));
    await tocaLinha(cp, 55); await espera(300); await cp.click('#envieiSim');
    ok(await ateQue(async () => /^Já falaste com o cliente: falta marcar a visita/.test(((await lista(cp)).linhas.find((x) => x.id === ID(55)) || {}).porque || ''), 8000), 'N: «Sim, falei»: a linha passa a pedir a visita', await lista(cp));
    const s55 = (await bd.json(`select estado, fecho, fechado_em is not null as fechado from public.seguimentos where pedido_id = '${ID(55)}' and numero = 0`))[0], d55 = (await pedido(ID(55))).dados;
    ok(s55.fechado && s55.fecho === 'respondeu' && d55.contactoCliente && d55.proximaAcao === 'Marcar a visita' && d55.dataProximaAcao === HOJE && d55.historico.some((x) => /por telefone/.test(x.texto)), 'N: fica no histórico, e os lembretes param', [s55, d55.proximaAcao, d55.historico.slice(-3)]);
    ok(!(await cp.isVisible('#enviei')) && !cp.url().includes('#p/') && cp.avisos.length === 0, 'N: sem abrir a ficha, sem mais perguntas');
    await espera(600); await tocaLinha(cp, 57); await espera(300);
    ok(/Falaste com Fatura ao Telefone Fictício \(210\s000\s057\)\?/.test(await cp.innerText('#envieiTxt')), 'N: numa fatura com um lembrete por telefone, a mesma pergunta', await cp.innerText('#envieiTxt'));
    await cp.click('#envieiSim'); await cp.waitForSelector('#sheetBody .ficha-topo');
    ok(await ateQue(async () => /respondeu/.test((await pedido(ID(57))).dados.proximaAcao), 6000), 'N: e abre o pedido, para dizer o que se combinou');
    semErros(C.ctx, 'N, chamadas'); await C.ctx.close();

    // Um orçamento sem valor não deixa um buraco na mensagem; insistir sem lembrete preparado não conta como resposta; e o texto antigo confere-se.
    const orc = (n, x) => ({ num: `ORC00${n}_${ANO}`, seq: n, ano: Number(ANO), dataEnvio: dia(-10), enviadoPorOnde: 'whatsapp', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', valor: null, ...x });
    await semeia([base(61, 'Sem Valor Fictício', 'espera_cliente', -1, orc(61)), base(62, 'Dez Dias Fictício', 'faturado', -1, { fatura: 'FT TESTE/62', dataFatura: dia(-10), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' }),
      base(63, 'Quarenta Dias Fictício', 'faturado', -1, { fatura: 'FT TESTE/63', dataFatura: dia(-40), valorFatura: 100, faturaIva: 23, faturaTotal: 123, proximaAcao: 'Confirmar o pagamento' }), base(64, 'Já Fechado Ciclo Fictício', 'espera_cliente', -1, orc(64, { valor: 300 }))]);
    await bd.sql('select public.seg_diario(null)');
    await bd.sql(`update public.seguimentos set fechado_em = now(), fecho = 'respondeu', estado = case when estado = 'pendente' then 'cancelado' else estado end where pedido_id = '${ID(64)}';
      update public.pedidos set dados = dados || '{"proximaAcao":"Ligar ao cliente se não responder","dataProximaAcao":"${HOJE}"}'::jsonb where id = '${ID(64)}';
      update public.seguimentos set rascunho = 'Texto escrito à mão com 100 €', estado = 'pendente', resultado = 'dados mudaram' where pedido_id = '${ID(63)}' and numero > 0`);
    const V = await entrar(CONTAS.chefe, COMPUTADOR), vp = V.page;
    await tocaLinha(vp, 61); await espera(200); g = await ligacoes(vp);
    const txt = decodeURIComponent((g[0] || '').split('text=')[1] || '');
    ok(/enviámos o orçamento ORC0061/i.test(txt) && !/no valor de/.test(txt) && !/\+ IVA/.test(txt), 'N: um orçamento sem valor não deixa «no valor de  + IVA» na mensagem', txt);
    await vp.click('#envieiNao'); await espera(500);
    const q63 = (await lista(vp)).linhas.find((x) => x.id === ID(63));
    ok(/os dados mudaram: confere o texto/.test(q63.porque) && q63.bts[0] === 'Conferir', 'N: um texto escrito à mão com os dados já mudados confere-se primeiro', q63);
    await tocaLinha(vp, 63); await espera(400);
    ok((await ligacoes(vp)).length === 0 && await vp.isVisible('#sheetWrap'), 'N: e não abre logo a mensagem com o valor antigo'); await fecha(vp); await hoje(vp);
    // A fatura de dez dias: insistir não pára a cobrança.
    await menuLinha(vp, 62); await escolhe(vp, 'Ligar'); await espera(300);
    ok((await ligacoes(vp)).length === 1 && /Falaste com Dez Dias Fictício \(900\s000\s162\)\?/.test(await vp.innerText('#envieiTxt')), 'N: insistir numa fatura abre a chamada e pergunta', await vp.innerText('#envieiTxt'));
    await vp.click('#envieiSim');
    ok(await ateQue(async () => (await pedido(ID(62))).dados.dataProximaAcao > HOJE, 6000), 'N: fica à espera uns dias'); const d62 = (await pedido(ID(62))).dados;
    ok(!d62.contactoCliente && !/respondeu/.test(d62.proximaAcao) && (await bd.json(`select count(*)::int n from public.seguimentos where pedido_id = '${ID(62)}' and fechado_em is null`))[0].n > 0, 'N: e os lembretes do pagamento continuam', d62.proximaAcao);
    // O cliente respondeu, num orçamento já sem lembretes: a linha muda na mesma.
    await menuLinha(vp, 64); await escolhe(vp, 'O cliente já respondeu');
    ok(await ateQue(async () => /respondeu/.test((await pedido(ID(64))).dados.proximaAcao), 6000), 'N: «O cliente já respondeu» fica registado mesmo sem lembretes ativos'); await fecha(vp); await hoje(vp);
    ok(await ateQue(async () => /^O cliente respondeu: falta decidir/.test(((await lista(vp)).linhas.find((x) => x.id === ID(64)) || {}).porque || ''), 5000), 'N: e a linha pede o passo seguinte', await lista(vp));
    semErros(V.ctx, 'N, insistir'); await V.ctx.close();
  }

  // ---------- O: o dia que se escolhe vale ----------
  if (corre('O')) {
    await semeia(DIA().concat([base(71, 'Fatura Velha Fictícia', 'faturado', -1, { fatura: 'FT TESTE/71', dataFatura: dia(-40), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' }), base(72, 'Orçamento Enviado Fictício', 'espera_cliente', -1, { num: `ORC0072_${ANO}`, valor: 200, dataEnvio: dia(-10), esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao' })]));
    await bd.sql('select public.seg_diario(null)');
    const { ctx, page } = await entrar(CONTAS.chefe, COMPUTADOR);
    await abreTodos(page);
    // «Passar para» está em todas as linhas em que faz sentido, e tira-as mesmo da lista.
    const sem = []; for (const x of (await lista(page)).linhas) { const n = Number(x.id.slice(3, 7)); const m = await menuLinha(page, n); await page.keyboard.press('Escape'); if (!m.some((i) => /^Passar para /.test(i))) sem.push(n); }
    ok(sem.sort((a, b) => a - b).join() === '3,4,9,23', 'O: adiar está em todas as linhas, menos no que falta faturar, no que está sem dono e em quem escreveu', sem);
    for (const [n, nome] of [[2, 'pedido do site por responder'], [71, 'fatura de 40 dias'], [72, 'orçamento com um lembrete por enviar']]) {
      await abreTodos(page); await menuLinha(page, n); await escolhe(page, 'Passar para ');
      ok(await ateQue(async () => { await abreTodos(page); return !(await lista(page)).linhas.some((x) => x.id === ID(n)); }, 6000), `O: ${nome}: adiado, sai da lista até esse dia`);
    }
    // «Mudar»: a janela cabe no ecrã, oferece dias úteis, e tem «Desfazer».
    semErros(ctx, 'O'); await ctx.close();
    const T = await entrar(CONTAS.chefe, TELEFONE), tp = T.page;
    await abreTodos(tp); const ult = (await lista(tp)).linhas.slice(-1)[0], nU = Number(ult.id.slice(3, 7));
    await menuLinha(tp, nU); await escolhe(tp, 'Mudar o que falta'); await tp.waitForSelector('#mr-acao'); await espera(200);
    const pop = await tp.evaluate(() => { const b = [...document.querySelectorAll('.pop.mudar .row-end .btn')].pop(), r = b.getBoundingClientRect(), c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { vê: b.contains(c), fundo: Math.round(r.bottom), alto: innerHeight, chips: [...document.querySelectorAll('.pop.mudar .chips')].pop().innerText, quem: /Quem trata/.test(document.querySelector('.pop.mudar').innerText) }; });
    ok(pop.vê, 'O: aberto a partir da última linha, o «Guardar» de «Mudar» está à vista no telemóvel', pop);
    ok(pop.quem, 'O: e diz que as pessoas são quem trata');
    await tp.locator('.pop.mudar .chips').last().locator('.chip').nth(1).click(); const esc = await tp.inputValue('#mr-data');
    const util = (await bd.json(`select public.seg_util('${esc}'::date, true) as u`))[0].u;
    ok(esc > HOJE && util === true, 'O: o segundo dia oferecido é o dia útil seguinte, nunca um feriado', [pop.chips, esc]);
    await tp.locator('.pop.mudar button', { hasText: 'Guardar' }).click();
    ok(await ateQue(async () => /fica para/.test(await aviso(tp)) && /Desfazer/.test(await aviso(tp)), 6000), 'O: guardado, diz para que dia ficou e pode desfazer-se', await aviso(tp));
    semErros(T.ctx, 'O, telemóvel'); await T.ctx.close();
    // Ficou por marcar sem ninguém ter respondido ao cliente: continua à vista.
    await semeia([base(73, 'Sem Resposta Fictício', 'visita_por_marcar', 4, { ...semContacto, contacto: 'espera@exemplo.invalid' }), base(74, 'Visita Feita Fictícia', 'visita_marcada', 0, { dataVisita: HOJE }), base(75, 'Com Relatório Fictício', 'em_execucao', -1, { tipo: 'instalacao', ris: [{ id: 'riZ', dataInicio: dia(-1), linhas: [], materiais: [] }] }),
      base(76, 'Escrita Parecida Fictícia', 'orcamento_por_fazer', -1, { proximaAcao: 'Fazer e enviar o orçamento da máquina do 2.º andar' }), base(77, 'Adiantamento Fictício', 'em_execucao', 9, { fatura: 'FT TESTE/77', dataFatura: dia(-45), valorFatura: 50, adiantamento: true, proximaAcao: 'Encomendar a máquina' }),
      base(78, 'Administração Fictícia', 'visita_por_marcar', -1, { proximaAcao: 'Telefonar ao administrador do prédio' })]);
    await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado) select '${ID(74)}', 'visita', array[id], public.ag_hora('${HOJE}', '08:00'), public.ag_hora('${HOJE}', '08:30'), 'feita' from public.tecnicos limit 1`);
    const W = await entrar(CONTAS.chefe, COMPUTADOR); await abreTodos(W.page); const w = (await lista(W.page)).linhas, de = (n) => w.find((x) => x.id === ID(n)) || { porque: 'não aparece', bts: [] };
    ok(/^Visita por marcar: o cliente ainda não teve resposta$/.test(de(73).porque) && de(73).bts[0] === 'Responder', 'O: quem ficou por marcar sem ter tido resposta continua à vista', de(73));
    ok(/^A visita foi hoje: falta dizer como correu$/.test(de(74).porque), 'O: uma visita de hoje já feita não se diz «marcada para hoje»', de(74));
    ok(/^Obra em curso: ver se já acabou/.test(de(75).porque) && de(75).bts[0] === 'Abrir', 'O: com o relatório escrito, não falta marcar o dia', de(75));
    ok(/^Fazer e enviar o orçamento da máquina do 2\.º andar/.test(de(76).porque), 'O: uma ação escrita à mão lê-se, mesmo quando começa como as do sistema', de(76));
    ok(/^Adiantamento de .* por receber, há 45 dias$/.test(de(77).porque), 'O: uma fatura velha por receber aparece, mesmo com o pedido noutro passo', de(77));
    const m78 = await menuLinha(W.page, 78);
    ok(/^Telefonar ao administrador do prédio/.test(de(78).porque) && de(78).bts[0] === 'Abrir' && m78.includes('Marcar visita'), 'O: uma ação escrita à mão que fala de outra coisa não leva o botão do passo, que fica no «⋯»', [de(78), m78]);
    semErros(W.ctx, 'O, razões'); await W.ctx.close();
  }

  // ---------- P: arrumar os antigos, sem enganos ----------
  if (corre('P')) {
    const A = (n, nome, estado, extra) => base(n, nome + ' Fictício', estado, -60, { porConfirmar: true, ...extra });
    await semeia([A(81, 'Um', 'orcamento_por_fazer'), A(82, 'Dois', 'visita_por_marcar'), A(83, 'Três', 'visita_por_marcar', { dataPedido: dia(-30) }), A(84, 'Por Email', 'novo', { origem: 'email', canal: 'email', contacto: 'velho@exemplo.invalid', ultimoContacto: null }),
      A(85, 'Em Pausa', 'espera_cliente', { esperaDe: 'orcamento_por_fazer', esperaMotivo: 'pausa', proximaAcao: 'Falar sobre o ponto de situação' })]);
    const { ctx, page } = await entrar();
    const cartao = () => page.evaluate(() => { const c = document.getElementById('antCartao'); return c ? c.dataset.id : null; });
    const ate = async (n) => { for (let i = 0; i < 12 && await cartao() !== ID(n); i++) { if (!(await cartao())) await tocaAnt(page, '#antFim [data-ant=outra]'); else await tocaAnt(page, '#antCartao [data-ant=saltar]'); await espera(80); } };
    // Rede lenta: decidir um pedido, fechar, voltar e decidir outra vez não toca no seguinte.
    await page.click('#hsAntBt'); await page.waitForSelector('#antCartao'); await ate(82);
    let lento = true; await page.route(/\/rpc\/guardar_pedido/, async (r) => { if (lento) await espera(2500); return r.fallback(); });
    await tocaAnt(page, '#antCartao [data-ant=sim]'); await tocaAnt(page, `#antCartao [data-quando="${HOJE}"]`); await espera(150);
    await page.click('#btnClose'); await espera(200); await page.click('#hsAntBt'); await page.waitForSelector('#antCartao');
    if (await cartao() === ID(82)) { await tocaAnt(page, '#antCartao [data-ant=nao]'); await tocaAnt(page, '#antCartao [data-motivo="Sem resposta"]'); }
    await espera(3500); lento = false;
    ok(await ateQue(async () => (await pedido(ID(82))).dados.porConfirmar === false, 6000) && (await pedido(ID(82))).dados.estado === 'visita_por_marcar', 'P: com a rede lenta, vale a primeira decisão', (await pedido(ID(82))).dados.estado);
    const outros = await bd.json(`select id, versao, dados->>'estado' e from public.pedidos where id <> '${ID(82)}' order by id`);
    ok(outros.every((x) => x.versao === 1 && x.e !== 'perdido'), 'P: e nenhum outro pedido se mexe', outros);
    // Um toque a dobrar não responde à pergunta seguinte.
    await ate(83); await espera(400); await page.dblclick('#antCartao [data-ant=nao]'); await espera(700);
    ok((await pedido(ID(83))).versao === 1 && await page.isVisible('#antCartao [data-motivo]'), 'P: um toque a dobrar não escolhe o motivo');
    await tocaAnt(page, '#antCartao [data-ant=voltar]');
    // Já está feito, com a fatura tratada: fecha, e não conta como perdido.
    await tocaAnt(page, '#antCartao [data-ant=feito]'); await espera(100);
    ok(/E a fatura\?/.test(await page.innerText('#antCartao')), 'P: «Já está feito» pergunta pela fatura, para nada ficar por cobrar');
    await tocaAnt(page, '#antCartao [data-fatura=tratada]');
    ok(await ateQue(async () => (await pedido(ID(83))).dados.estado === 'perdido', 6000), 'P: já tratada, fecha o pedido'); let d = (await pedido(ID(83))).dados;
    ok(d.motivo === 'Já estava feito (antes do registo)', 'P: com o motivo que o diz', d.motivo);
    // Já está feito, mas falta a fatura.
    await ate(81); await tocaAnt(page, '#antCartao [data-ant=feito]'); await tocaAnt(page, '#antCartao [data-fatura=falta]');
    ok(await ateQue(async () => (await pedido(ID(81))).dados.estado === 'por_faturar', 6000), 'P: se falta a fatura, passa a «Por faturar»'); d = (await pedido(ID(81))).dados;
    ok(d.porConfirmar === false && d.historico.some((x) => /Orçamento por fazer → Por faturar/.test(x.texto)), 'P: confirmado, e com a mudança no histórico', d.historico.slice(-2));
    ok(await ateQue(async () => /^Trabalho feito: falta a folha de obra/.test(((await lista(page)).linhas.find((x) => x.id === ID(81)) || {}).porque || ''), 5000), 'P: e fica em «Para tratar», sem inventar há quantos dias foi', await lista(page));
    // O dia escolhido vale, também para quem escreveu por email e para uma pausa.
    for (const n of [84, 85]) {
      await ate(n); await tocaAnt(page, '#antCartao [data-ant=sim]'); await espera(100); const q = await page.$$eval('#antCartao [data-quando]', (xs) => xs.map((x) => x.dataset.quando)); await tocaAnt(page, `#antCartao [data-quando="${q[q.length - 1]}"]`);
      ok(await ateQue(async () => (await pedido(ID(n))).dados.dataProximaAcao === q[q.length - 1], 6000), `P: ${n}: fica para o dia escolhido`); await espera(700);
      ok(!(await lista(page)).linhas.some((x) => x.id === ID(n)), `P: ${n}: e não aparece antes dele`, (await lista(page)).linhas);
    }
    await espera(200); if (await page.isVisible('#btnClose')) await page.click('#btnClose'); semErros(ctx, 'P'); await ctx.close();

    // «Já está feito» chega ao fim em todos os passos: com a fatura tratada fecha, sem ela fica por faturar. E não estraga a taxa de aceitação.
    const PASSOS = { novo: {}, visita_por_marcar: {}, visita_marcada: { dataVisita: dia(-30) }, orcamento_por_fazer: { num: `ORC0201_${ANO}`, valor: 300 }, espera_cliente: { num: `ORC0202_${ANO}`, valor: 400, dataEnvio: dia(-40), esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao' }, espera_fornecedor: { esperaDe: 'em_execucao', esperaMotivo: 'pausa' }, em_execucao: {} }, nomes = Object.keys(PASSOS);
    await semeia(nomes.flatMap((e, i) => [A(200 + i, `Tratada ${i}`, e, PASSOS[e]), A(220 + i, `Falta ${i}`, e, PASSOS[e])]).concat([
      base(240, 'Ganho Fictício', 'em_execucao', 9, { num: `ORC0240_${ANO}`, valor: 500, dataEnvio: dia(-20), dataAceite: dia(-5) }), base(241, 'Perdido Fictício', 'perdido', null, { num: `ORC0241_${ANO}`, valor: 500, dataEnvio: dia(-20), dataFecho: dia(-3), motivo: 'Preço', proximaAcao: null })]));
    const F = await entrar(), fp = F.page, cf = () => fp.evaluate(() => (document.getElementById('antCartao') || { dataset: {} }).dataset.id || null), taxa = () => fp.evaluate(() => [...document.querySelectorAll('#kpis .kpi')].map((x) => x.textContent).find((x) => /Taxa de aceitação/.test(x)) || '');
    const taxaAntes = await taxa(); ok(/50%/.test(taxaAntes) && /1 aceites, 1 perdidos/.test(taxaAntes), 'P: a taxa de aceitação de partida', taxaAntes);
    await fp.click('#hsAntBt'); await fp.waitForSelector('#antCartao'); const presos = [];
    for (let i = 0; i < 14 && await cf(); i++) {
      const id = await cf(), n = Number(id.slice(3, 7)); await tocaAnt(fp, '#antCartao [data-ant=feito]'); await tocaAnt(fp, `#antCartao [data-fatura=${n < 220 ? 'tratada' : 'falta'}]`);
      if (!(await ateQue(async () => (await pedido(id)).versao > 1 && await cf() !== id, 6000))) { presos.push([id, await aviso(fp)]); break; }
    }
    const fim = await bd.json(`select id, dados->>'estado' e, dados->>'motivo' m, dados->>'porConfirmar' c from public.pedidos where id between '${ID(200)}' and '${ID(239)}' order by id`);
    ok(!presos.length && fim.length === 14 && fim.every((x) => x.c === 'false' && (Number(x.id.slice(3, 7)) < 220 ? x.e === 'perdido' && x.m === 'Já estava feito (antes do registo)' : x.e === 'por_faturar')), 'P: «Já está feito» chega ao fim em todos os passos, com a fatura tratada ou por passar', [presos, fim]);
    ok(/Está tudo arrumado/.test(await fp.innerText('#antFim')), 'P: e no fim diz que está tudo arrumado'); await tocaAnt(fp, '#antFim [data-ant=fechar]'); await espera(300);
    ok((await lista(fp)).conta === '7 para hoje' && (await lista(fp)).linhas.every((x) => /^Trabalho feito: falta a folha de obra$/.test(x.porque)), 'P: os sete por faturar ficam em «Para tratar»', await lista(fp));
    ok(await taxa() === taxaAntes, 'P: o que já estava feito não baixa a taxa de aceitação', await taxa());
    semErros(F.ctx, 'P, já feito'); await F.ctx.close();

    // O dia escolhido vale mesmo: a rotina das 07:00 corre todas as manhãs até lá, e não o muda.
    const LONGE = { novo: { origem: 'email', canal: 'email', contacto: 'longe@exemplo.invalid', ultimoContacto: null }, visita_por_marcar: {}, orcamento_por_fazer: {}, espera_cliente: { esperaDe: 'orcamento_por_fazer', esperaMotivo: 'pausa', falta: ['fotos do local'] }, espera_fornecedor: PASSOS.espera_fornecedor, em_execucao: {} };
    await semeia(Object.keys(LONGE).map((e, i) => A(250 + i, `Longe ${i}`, e, LONGE[e])));
    const M = await entrar(), mp = M.page; await mp.click('#hsAntBt'); await mp.waitForSelector('#antCartao'); let ultimo = '';
    for (let i = 0; i < 6; i++) { const id = await mp.evaluate(() => document.getElementById('antCartao').dataset.id); await tocaAnt(mp, '#antCartao [data-ant=sim]'); await espera(80); const q = await mp.$$eval('#antCartao [data-quando]', (xs) => xs.map((x) => x.dataset.quando)); ultimo = q[q.length - 1]; await tocaAnt(mp, `#antCartao [data-quando="${ultimo}"]`); await ateQue(async () => (await pedido(id)).versao > 1, 6000); await espera(150); }
    await bd.sql(`do $$ declare d date := '${HOJE}'; begin while d < '${ultimo}'::date - 1 loop d := d + 1; perform public.seg_diario(d); end loop; end $$;`);
    const longe = await bd.json(`select id, dados->>'estado' e, dados->>'dataProximaAcao' d, dados->>'porConfirmar' c from public.pedidos order by id`);
    ok(longe.length === 6 && longe.every((x, i) => x.e === Object.keys(LONGE)[i] && x.d === ultimo && x.c === 'false'), 'P: confirmados para daqui a um mês, nenhum volta antes, com a rotina da manhã a correr todos os dias', [ultimo, longe]);
    semErros(M.ctx, 'P, um mês'); await M.ctx.close();

    // Os que se deixaram para depois não voltam logo ao princípio; abrir o pedido a partir do cartão volta ao cartão; o aviso não tapa o «×».
    const comprido = 'Descrição inventada muito comprida. '.repeat(14);
    await semeia([A(91, 'Primeiro', 'visita_por_marcar', { descricao: comprido }), A(92, 'Segundo', 'visita_por_marcar', { dataPedido: dia(-40), descricao: comprido }), A(93, 'Terceiro', 'visita_por_marcar', { dataPedido: dia(-50), descricao: comprido })]);
    const B = await entrar(), bp = B.page, cb = () => bp.evaluate(() => (document.getElementById('antCartao') || { dataset: {} }).dataset.id || null);
    await bp.click('#hsAntBt'); await bp.waitForSelector('#antCartao'); const c1 = await cb();
    await tocaAnt(bp, '#antCartao [data-ant=saltar]'); await espera(100); const c2 = await cb(); await bp.click('#btnClose'); await espera(250);
    await bp.click('#hsAntBt'); await bp.waitForSelector('#antCartao');
    ok(await cb() === c2 && c1 !== c2, 'P: ao voltar, continua onde se ia, e não no que se deixou para depois', [c1, c2, await cb()]);
    await tocaAnt(bp, '#antCartao [data-ant=abrir]'); await bp.waitForSelector('#sheetBody .ficha-topo'); await espera(200); await bp.click('#btnClose');
    ok(await ateQue(async () => await cb() === c2, 4000), 'P: fechar o pedido aberto a partir do cartão volta ao cartão', await cb());
    // Também com o «voltar» do telemóvel: do pedido para o cartão, e do cartão para Hoje.
    await tocaAnt(bp, '#antCartao [data-ant=abrir]'); await bp.waitForSelector('#sheetBody .ficha-topo'); await espera(200); await bp.goBack();
    ok(await ateQue(async () => await cb() === c2, 4000), 'P: o «voltar» do telemóvel também', await cb());
    await bp.goBack(); await espera(400); ok(!(await bp.isVisible('#sheetWrap')) && await bp.isVisible('#v-hoje'), 'P: e outra vez, volta a Hoje');
    await bp.click('#hsAntBt'); await bp.waitForSelector('#antCartao');
    await tocaAnt(bp, '#antCartao [data-ant=sim]'); await tocaAnt(bp, `#antCartao [data-quando="${HOJE}"]`); await bp.waitForFunction(() => !document.getElementById('toast').hidden); await espera(500);
    const tapa = await bp.evaluate(() => { const t = document.getElementById('toast').getBoundingClientRect(), b = [document.getElementById('btnClose'), ...document.querySelectorAll('#antCartao button')].filter((x) => x.getClientRects().length).map((x) => [x.innerText.trim().slice(0, 12), x.getBoundingClientRect()]); return b.filter(([, r]) => r.top < t.bottom && r.bottom > t.top && r.left < t.right && r.right > t.left).map(([n]) => n); });
    ok(tapa.length === 0, 'P: com um texto comprido, o aviso não tapa nenhum botão, nem o «×»', tapa);
    // Sair com o painel aberto: não passa para o técnico que entra a seguir no mesmo aparelho.
    await bp.evaluate(() => document.getElementById('btnSair').click()); await bp.waitForSelector('#l-email', { state: 'visible' }); await entra(bp, CONTAS.tecnico);
    await bp.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome); await espera(1500);
    ok(!(await bp.isVisible('#sheetWrap')) && !(await bp.$('#antCartao')) && !(await bp.isVisible('#hsTr')) && (await bp.$$('#hsTr .hj-l')).length === 0, 'P: ao sair, o painel fecha-se e não fica nada para o técnico');
    semErros(B.ctx, 'P, painel'); await B.ctx.close();
    // Um só: no singular.
    await semeia([A(94, 'Único', 'em_execucao')]); const S = await entrar();
    ok(/^1 pedido antigo por arrumar Não conta como atrasado até alguém o ver\. Arrumar$/.test((await lista(S.page)).antigos), 'P: com um só, no singular', (await lista(S.page)).antigos);
    // No telemóvel não se pede para guardar um ficheiro, e a procura está no cimo.
    ok(!(await S.page.isVisible('#hjCopia')), 'P: no telemóvel não aparece o aviso da cópia, que se guarda num computador');
    await S.page.click('#hjProcurar'); await S.page.waitForSelector('#procQ', { state: 'visible' }); await S.page.fill('#procQ', 'Único'); await espera(500);
    ok(/Único Fictício/.test(await S.page.innerText('#procura')), 'P: e procura-se um cliente que não está na lista a partir daqui');
    semErros(S.ctx, 'P, telemóvel'); await S.ctx.close();
  }

  // ---------- L: o primeiro ecrã ----------
  if (corre('L')) {
    await semeia(DIA());
    const ondeAbre = async (conta, hash = '', completo = false) => {
      const ctx = await aparelho({ ...TELEFONE, antes: completo ? () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } : undefined });
      const page = await abre(ctx, hash); await entra(page, conta);
      await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome); await espera(700);
      const vista = () => page.evaluate(() => [...document.querySelectorAll('[role=tabpanel]')].filter((v) => v.getClientRects().length).map((v) => v.id).join());
      return { ctx, page, vista };
    };
    for (const [papel, conta] of [['Admin', CONTAS.chefe], ['escritório', CONTAS.escritorio]]) {
      const A = await ondeAbre(conta);
      ok(await A.vista() === 'v-hoje' && await A.page.isVisible('#hsTr .hj-l'), `L: ${papel}: ao abrir o endereço, cai em «Para tratar»`, await A.vista());
      await A.page.click('#rail-agenda'); await espera(300);
      ok(await A.vista() === 'v-agenda', `L: ${papel}: a Agenda está a um toque`);
      // Abrir outra vez o endereço, já com a sessão: não fica na última vista.
      await A.page.goto(A.page.url().replace(/#.*$/, '')); await A.page.waitForSelector('#hsTr .hj-l'); await espera(300);
      ok(await A.vista() === 'v-hoje', `L: ${papel}: e ao abrir outra vez volta a começar aqui`, await A.vista());
      semErros(A.ctx, `L, ${papel}`); await A.ctx.close();
    }
    const G = await ondeAbre(CONTAS.chefe, '#gerir');
    ok(await G.vista() === 'v-gerir', 'L: um endereço com a vista abre nessa vista', await G.vista()); await G.ctx.close();
    const C = await ondeAbre(CONTAS.chefe, '', true);
    ok(await C.vista() === 'v-agenda', 'L: com o ecrã completo, continua a abrir na Agenda', await C.vista()); await C.ctx.close();
    const T = await ondeAbre(CONTAS.tecnico);
    ok(await T.vista() === 'v-hoje' && await T.page.isVisible('#hjFila'), 'L: o técnico continua a abrir em «O meu dia»', await T.vista()); await T.ctx.close();
  }

  await fim();
} catch (e) { await rebentou(e); }
