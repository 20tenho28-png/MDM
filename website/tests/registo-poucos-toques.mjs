/* Registo: poucos toques, sem diálogos e sem ir a outro ecrã à procura (o teste da secretária cansada, pedido do dono de
   06/12/2026). Cada caso conduz a página como a pessoa certa (escritório ou técnico), conta os toques (toca) e as teclas
   (escreve) e verifica que chega ao destino (por exemplo a folha de obra aberta, do pedido certo) com o número de toques
   do plano ou menos, e sem diálogos do browser, salvo no caso que é mesmo sobre o aviso.
   O relógio do browser fica parado (page.clock.setFixedTime) num dia útil às 10:05 (o próximo dia útil a contar de hoje),
   e num domingo para a agenda ao fim de semana. Os dados são inventados e acrescentados aqui à semente.
   Casos, com os toques do plano:
   - S1 Hoje: «Folha de obra» em cada visita de hoje abre a folha da visita (executante e dia da marcação): 1 toque.
     A obra também diz a hora («14:00 · Obra»).
   - S7 Fechar uma folha só vista não pergunta nada (0 diálogos); com uma alteração, o aviso continua (1 diálogo).
   - S1 Na ficha, a folha vem logo a seguir à próxima ação e vê-se sem deslizar em 1366x768; com a visita daqui a dois
     dias não há «Fechar o trabalho» à vista.
   - S2 Agenda na barra do modo simples e «Folha» no cartão da grelha: 2 toques (Agenda, Folha), sem relatório escrito.
   - O escritório não cria relatórios sem querer: no detalhe, a ação principal é a folha e «Começar o relatório» pergunta
     na própria página antes de escrever.
   - A grelha mostra o domingo quando hoje é domingo (e a visita marcada para esse domingo).
   - S5 Marcar a visita numa sugestão: 1 toque; o aviso oferece «Avisar o cliente» (abre o WhatsApp com o número, sem
     texto: o texto para clientes é do dono) e «Desfazer».
   - S8 Uma mudança de estado tem «Desfazer» no aviso: 1 toque volta ao estado anterior.
   - S3 Pedidos: a pesquisa já tem o foco no computador e cada linha com visita tem «Folha»: 1 toque mais escrever.
   - A Tabela mostra a próxima ação inteira no title da célula.
   - Pesquisa por telefone sem espaços (e com +351), e um pedido fechado encontrado abre-se com 1 toque.
   - T1 Técnico: na folha (só para ler), o aviso «Só para ler» com os trabalhos, as observações e o executante está no
     cimo, à vista, a 16 px: abrir e fechar, 2 toques. («Folha: por preparar» no cartão espera pela decisão do dono sobre
     o que o técnico vê.)
   - S6 Faturar: «Preparar a folha» em Hoje abre a folha já preenchida a partir do RI (horas, material, dia, técnico, «Veio
     do RI»), e «Registar fatura» traz o valor da folha e avisa do RI por assinar: 6 toques ou menos, sem abrir o RI.
   - T2 Chegada às 19:49 numa instalação de um dia: «Cheguei», «Começar», «Preencher horas» sem erro: 3 toques.
   Depois da nova medição (06/12/2026, o que ainda fazia gritar):
   - F1 A folha a faturar abre em «Débito ao cliente»; guardar com uma linha sem preço avisa na página («1 linha sem
     preço: …», com o foco no preço) e não grava; «Guardar e imprimir» imprime sempre a versão do cliente.
   - F2 Com a folha guardada, a linha de Hoje mostra o valor da folha, não o valor antigo do pedido.
   - F3 Dar a visita por feita antes do dia dela diz-se no formulário; «Desfazer» fica no «⋯» do Próximo passo depois de
     o aviso desaparecer.
   - F8/TEC-06 «Fechar o trabalho» só depois de o técnico chegar ou começar (na ficha e no cartão), e com aspeto secundário.
   - TEC-01 «Fechar o trabalho» com o RI de hoje já assinado só pergunta como ficou e não cria um segundo RI.
   - TEC-02 O RI assinado com «Obra concluída: Sim» mostra «Entregar ao escritório» (no RI e no cartão): 1 toque.
   - TEC-03 A avaria do pedido no cartão de O meu dia e no aviso da folha, sem a visita escrita duas vezes.
   - TEC-04 Sem rede, a barra do RI diz «Guardado neste aparelho», e «Guardado a …» só depois de entrar.
   - TEC-05 Rede lenta: «Cheguei» e logo «Começar» espera pela primeira gravação e não perde o RI.
   - R1 Pesquisar um n.º de orçamento só com algarismos («0001_<ano>») encontra o pedido.
   - R2 «Registar fatura» mantém o valor da fatura já escrito (a folha só sugere quando não há valor).
   - F4 O pedido novo vem com a origem «Telefone», a ação «Marcar a visita», o pouco usado em «Mais dados» e «Registar
     pedido» à vista sem deslizar; F6 a ficha nova abre no cimo, com uma só ação principal e sem a folha; F5 em Hoje não
     aparece como mais uma lead por decidir. F7 O atalho da folha na agenda diz «Folha».
   - TEC-09 «Fechar o trabalho» tem «Precisa de orçamento» (passa a «Orçamento por fazer»).
   Uso: node website/tests/registo-poucos-toques.mjs (ou website/tests/registo/correr.sh). */
import { aparelho, stub, BASE, entra, ok, fim, rebentou, espera, ateQue, prepara, bd, CONTAS, PED, ANO, contaPassos, zeraPassos, toca, escreve, semDialogos, listasDeHoje } from './registo/comum.mjs';

const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const dow = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();
const segunda = (iso) => soma(iso, -((dow(iso) + 6) % 7));
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const pedido = async (id) => (await bd.json(`select dados from public.pedidos where id = '${id}'`))[0].dados;
const HA = (dia, hh) => `public.ag_hora('${dia}', '${hh}')`;
const instante = async (dia, hh) => (await bd.sql(`select to_char(${HA(dia, hh)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)).trim();
const TRAV = /[\u2014\u2013]/;

// Um aparelho com o relógio parado e a pessoa já dentro, com os passos a contar.
async function entrar(conta, quando, disp = {}, simples = true) {
  const ctx = await aparelho({ ...disp, antes: simples ? undefined : () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date(quando));
  await page.goto(`${BASE}/registo/index.html`);
  contaPassos(page);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  await espera(400);
  zeraPassos(page);
  return { ctx, page };
}
const hoje = async (page) => { await page.evaluate(() => { location.hash = '#hoje'; }); await espera(400); };
const folhaAberta = (page) => page.evaluate(() => !document.getElementById('folhaWrap').hidden);
const fechaFolhaJa = async (page) => { page.once('dialog', () => {}); await page.evaluate(() => { if (!document.getElementById('folhaWrap').hidden) document.getElementById('folhaFechar').click(); }); await espera(250); };
const fechaFicha = async (page) => { await page.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); }); await espera(250); };
const nRis = async (id) => ((await pedido(id)).ris || []).length;
const marcEstado = async (id) => (await bd.sql(`select estado from public.marcacoes where id = ${id}`)).trim();
const visivel = (page, sel) => page.locator(sel).locator('visible=true').count().then((n) => n > 0);

try {
  await prepara('registo-poucos-toques');
  stub.validade = 10 * 86400; // o relógio do browser fica parado noutro dia: a sessão não pode expirar por isso
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":159,"ultimaFolhaAno":${ANO}}')`);
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  // O dia dos testes: o próximo dia útil (segunda a sexta) a contar de hoje, e o domingo antes dessa semana.
  let DIA = hojeLx(); while (dow(DIA) === 0 || dow(DIA) === 6) DIA = soma(DIA, 1);
  const DOM = soma(segunda(DIA), -1);
  const FUT = (await bd.sql(`select to_char(d, 'YYYY-MM-DD') from generate_series('${DIA}'::date + 2, '${DIA}'::date + 20, interval '1 day') d
    where public.ag_util(d::date, public.ag_cfg()) order by d limit 1`)).trim();
  const DM = DIA.slice(8, 10) + '/' + DIA.slice(5, 7);
  const poe = (p, extra) => bd.sql(`update public.pedidos set dados = dados || $j$${JSON.stringify(extra)}$j$::jsonb where id = '${p}'`);
  const marca = async (p, tipo, ini, fimM) => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${p}', '${tipo}', array['${TEC}']::uuid[], ${ini}, ${fimM}, 'marcada', 'escritorio') returning id`)).trim().split('\n')[0]);
  const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4), P5 = PED(5), P6 = PED(6);
  // Uma reparação às 10:00 e uma instalação de um dia às 14:00, hoje; uma visita daqui a dois dias úteis; uma manutenção ao domingo.
  await poe(P2, { estado: 'visita_marcada', dataVisita: DIA, horaVisita: '10:00' });
  const mRep = await marca(P2, 'reparacao', HA(DIA, '10:00'), HA(DIA, '11:00'));
  const mObra = await marca(P4, 'instalacao', HA(DIA, '14:00'), HA(DIA, '17:00'));
  await poe(P3, { estado: 'visita_marcada', dataVisita: FUT, horaVisita: '10:00' });
  const mFut = await marca(P3, 'visita', HA(FUT, '10:00'), HA(FUT, '11:00'));
  const mDom = await marca(P5, 'manutencao', HA(DOM, '11:00'), HA(DOM, '12:00'));
  // A instalação já tem a folha preparada pelo escritório (sem preços: o técnico lê-a).
  await poe(P4, { folha: { num: `160/${ANO}`, estado: 'aberta', fatura: '', emissao: DIA, cliente: 'Condomínio Fictício Delta', morada: 'Rua Inventada 4', refInterna: P4,
    pedidoPor: 'Contacto 4', local: 'Lisboa', instalacao: '', pat: '', orcamento: '', dataExecucao: DIA, trabalhos: 'Execução dos seguintes trabalhos de teste:\n- Montar aparelho inventado',
    observacoes: 'Levar escadote', executante: 'Técnico Teste', tipo: '', tipoOutro: '', taxaDeslocacao: true, linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 3, custo: 25, venda: null }],
    guardadaEm: new Date().toISOString() } });
  // Um trabalho por faturar com o RI do técnico (1:15 h e um material inventado), sem folha e sem a assinatura do cliente.
  const vazias = (n, o) => Array.from({ length: n }, () => ({ ...o }));
  const riP1 = { id: 'riUx1', grupo: 'riUx1', num: '', numProv: false, pag: '1', de: '1', dataInicio: DIA, tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '',
    cliente: 'Cliente Fictício Alfa', morada: 'Rua Inventada 1', contacto: '900 000 001', tipo: {}, tipoOutro: '',
    linhas: [{ desc: '', tec: 'Técnico Teste', data: DIA, ini: '10:00', fim: '11:15' }].concat(vazias(9, { desc: '', tec: '', data: '', ini: '', fim: '' })), horasNormais: '', horasExtras: '',
    materiais: [{ desc: 'Condensador fictício', adq: true, stk: false, cli: false, qtd: '1', vun: '', vtot: '' }].concat(vazias(11, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })),
    orcSim: false, orcNao: false, orcNum: '', obs: ['Trocado o condensador fictício', '', '', '', '', ''], taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
    concluidaNao: false, concluidaSim: true, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'Pedido de teste n.º 1', equip: [], guardadoEm: new Date().toISOString() };
  await poe(P1, { estado: 'por_faturar', valor: 100, ris: [riP1] });
  const AS_1005 = await instante(DIA, '10:05');
  // Um pedido por marcar (visita), para marcar numa sugestão e avisar o cliente.
  const P7 = `PED0007_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${P7}', dados || '{"cliente":"Cliente Fictício Eta","contacto":"900 000 007","estado":"visita_por_marcar","tipo":"reparacao","localidade":"Rua Inventada 7, 1000-007 Lisboa"}'::jsonb, 1, now(), atualizado_por
    from public.pedidos where id = '${P2}'`);
  await poe(P2, { descricao: 'Ar condicionado fictício pinga água\nNa sala' });
  // Um pedido por faturar com a fatura já registada (corrigida) e uma folha com outro débito (R2).
  const P8 = `PED0008_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${P8}', dados || '{"cliente":"Cliente Fictício Teta","contacto":"900 000 018","estado":"por_faturar","valorFatura":80,"fatura":"FT 7/TESTE","folha":{"num":"150/${ANO}","totalDebito":56.25,"totalCustos":40,"linhas":[],"guardadaEm":"2026-01-01T10:00:00Z"}}'::jsonb, 1, now(), atualizado_por
    from public.pedidos where id = '${P2}'`);
  // Uma reparação de hoje às 08:00, já feita pelo técnico: o RI de hoje assinado pelo cliente, «Obra concluída: Sim» (TEC-01).
  const P9 = `PED0009_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${P9}', dados || '{"cliente":"Cliente Fictício Iota","contacto":"900 000 019","estado":"visita_marcada"}'::jsonb, 1, now(), atualizado_por
    from public.pedidos where id = '${P2}'`);
  const mIota = await marca(P9, 'reparacao', HA(DIA, '08:00'), HA(DIA, '09:00'));
  const riIota = { ...riP1, id: 'riUx9', grupo: 'riUx9', cliente: 'Cliente Fictício Iota', marcacao: mIota, assCli: 'data:image/png;base64,iVBORw0KGgo=', cliNome: 'Cliente Iota',
    linhas: [{ desc: '', tec: 'Técnico Teste', data: DIA, ini: '08:05', fim: '09:00' }].concat(vazias(9, { desc: '', tec: '', data: '', ini: '', fim: '' })),
    obs: ['Limpeza fictícia dos filtros', '', '', '', '', ''], guardadoEm: '2026-01-01T09:00:00.000Z' };
  await poe(P9, { ris: [riIota] });
  // Uma visita sem marcação na agenda, para fechar como «Precisa de orçamento» (TEC-09).
  const P10 = `PED0010_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${P10}', dados || '{"cliente":"Cliente Fictício Lambda","contacto":"900 000 021","estado":"visita_marcada"}'::jsonb, 1, now(), atualizado_por
    from public.pedidos where id = '${P2}'`);

  // ---------- S1 Hoje: a folha de uma visita num toque ----------
  const E = await entrar(CONTAS.escritorio, AS_1005, { largura: 1366, altura: 768 });
  await hoje(E.page);
  await E.page.waitForSelector('#hjVis .hj-l', { timeout: 8000 });
  const linhasVis = await E.page.$$eval('#hjVis .hj-l', (ls) => ls.map((l) => l.innerText.replace(/\s+/g, ' ').trim()));
  ok(linhasVis.some((t) => /^14:00 · Obra · Condomínio Fictício Delta/.test(t)), 'S1: a obra de hoje diz a hora («14:00 · Obra · cliente»)', linhasVis);
  ok(await E.page.locator('#hjVis .hj-l').filter({ hasText: '10:00' }).locator('.hj-folha').count() === 1, 'S1: a visita das 10:00 tem «Folha de obra» à vista', linhasVis);
  await toca(E.page, '#hjVis .hj-l:has-text("10:00 · Cliente Fictício Beta") .hj-folha');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const f1 = await E.page.evaluate(() => ({ tit: document.getElementById('folhaBarTitulo').textContent,
    exec: document.querySelector('#folha input[aria-label="Executante"]').value, data: document.getElementById('f-dataExecucao').value }));
  ok(/Cliente Fictício Beta/.test(f1.tit) && f1.exec === 'Técnico Teste' && f1.data === DIA, 'S1: abre a folha do pedido certo, com o técnico e o dia da visita', f1);
  ok(E.page.__toques === 1, 'S1: Hoje até à folha de obra: 1 toque', E.page.__toques);

  // ---------- S7 Fechar a folha só vista não pergunta nada; com alterações, o aviso continua ----------
  zeraPassos(E.page);
  await toca(E.page, '#folhaFechar');
  await espera(250);
  ok(!(await folhaAberta(E.page)) && semDialogos(E.page), 'S7: fechar uma folha nova só vista fecha sem diálogo', E.page.__dialogos);
  ok(((await pedido(P2)).folha || null) === null, 'S7: e não grava nada');
  await toca(E.page, '#hjVis .hj-l:has-text("10:00 · Cliente Fictício Beta") .hj-folha');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  await escreve(E.page, '#folha textarea[aria-label="Observações"]', 'Levar escadote');
  zeraPassos(E.page);
  await toca(E.page, '#folhaFechar');
  await espera(250);
  ok(E.page.__dialogos.length === 1 && /alterações por guardar/.test(E.page.__dialogos[0]), 'S7: com uma alteração, fechar avisa (o aviso verdadeiro fica)', E.page.__dialogos);
  await fechaFolhaJa(E.page);

  // ---------- S1 Na ficha: a folha logo a seguir à próxima ação, à vista sem deslizar ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P2);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .acao', { timeout: 6000 });
  await espera(300);
  const fb = await E.page.evaluate(() => {
    const blocos = [...document.querySelectorAll('#sheetBody > *')];
    const iAcao = blocos.findIndex((b) => b.classList.contains('ficha-topo') && !!b.querySelector('#fichaFalta'));
    const iFolha = blocos.findIndex((b) => b.classList.contains('folha-bloco'));
    const f = blocos[iFolha], bt = f && f.querySelector('button'), r = bt && bt.getBoundingClientRect();
    return { iAcao, iFolha, entre: blocos.slice(iAcao + 1, iFolha).map((b) => b.className), tit: f ? f.querySelector('.what').textContent : '', fundo: r ? r.bottom : 9999, alto: window.innerHeight };
  });
  ok(fb.iFolha > fb.iAcao && fb.entre.every((c) => /^(status|clock|contacto-rapido)\b/.test(c)), 'S1: na ficha, a folha vem logo a seguir ao cabeçalho com a próxima ação (só a linha do estado, o relógio e os contactos pelo meio, nenhum outro cartão)', fb);
  ok(/Visita hoje às 10:00 · Folha de obra/.test(fb.tit), 'S1: o título da folha diz a visita de hoje', fb.tit);
  ok(fb.fundo <= fb.alto, 'S1: o botão da folha vê-se sem deslizar em 1366x768', fb);
  ok(!(await visivel(E.page, '#btnFecharT')), 'F8: às 10:05, sem «Cheguei» do técnico, a ficha não tem «Fechar o trabalho» à vista');
  zeraPassos(E.page);
  await toca(E.page, '#sheetBody .folha-bloco button');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  ok(E.page.__toques === 1, 'S1: da ficha até à folha: 1 toque');
  await fechaFolhaJa(E.page);
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P3);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .acao', { timeout: 6000 });
  await espera(300);
  ok(!(await visivel(E.page, '#btnFecharT')), 'S5: com a visita daqui a dois dias, a ficha não tem «Fechar o trabalho» à vista');
  await fechaFicha(E.page);
  ok(semDialogos(E.page), 'S1: sem diálogos', E.page.__dialogos);

  // ---------- S2 Agenda na barra do modo simples, «Folha» no cartão: 2 toques, sem relatório ----------
  await hoje(E.page);
  ok(await E.page.evaluate(() => document.documentElement.classList.contains('simples')), 'S2: o escritório está no modo simples');
  ok(await visivel(E.page, '#rail-agenda'), 'S2: a Agenda está na barra do modo simples');
  const ris2 = await nRis(P2);
  zeraPassos(E.page);
  await toca(E.page, '#rail-agenda');
  await E.page.waitForSelector(`#agSemana .ag-c[data-id="${mRep}"] .ag-folha`, { timeout: 8000 });
  ok((await E.page.$eval(`#agSemana .ag-c[data-id="${mRep}"] .ag-folha`, (x) => x.innerText)).trim() === 'Folha', 'F7: o atalho da folha no cartão da agenda diz «Folha», não é só um ícone');
  await toca(E.page, `#agSemana .ag-c[data-id="${mRep}"] .ag-folha`);
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const f2 = await E.page.evaluate(() => ({ tit: document.getElementById('folhaBarTitulo').textContent, exec: document.querySelector('#folha input[aria-label="Executante"]').value }));
  ok(/Cliente Fictício Beta/.test(f2.tit) && f2.exec === 'Técnico Teste', 'S2: o cartão da agenda abre a folha da visita, com o técnico', f2);
  ok(E.page.__toques === 2, 'S2: Hoje, Agenda, folha: 2 toques', E.page.__toques);
  await fechaFolhaJa(E.page);
  await espera(400);
  ok(await nRis(P2) === ris2 && (await marcEstado(mRep)) === 'marcada', 'S2: abrir a folha não escreve relatório nem muda a marcação');

  // ---------- S5 Marcar numa sugestão: 1 toque, e «Avisar o cliente» abre o WhatsApp com o número, sem enviar nada ----------
  await E.page.evaluate(() => { window.__abertos = []; window.open = (u) => { window.__abertos.push(String(u)); return { opener: null }; }; });
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Eta") button:has-text("Sugerir")');
  await E.page.waitForSelector('#agPor .ag-s', { timeout: 6000 });
  zeraPassos(E.page);
  const nM5 = Number((await bd.sql(`select count(*) from public.marcacoes where pedido_id = '${P7}'`)).trim());
  await toca(E.page, '#agPor .ag-s');
  await ateQue(async () => Number((await bd.sql(`select count(*) from public.marcacoes where pedido_id = '${P7}'`)).trim()) > nM5, 6000);
  await E.page.waitForSelector('#toast:not([hidden]) button:has-text("Avisar o cliente")', { timeout: 6000 });
  const t5 = await E.page.$eval('#toast', (x) => x.innerText);
  ok(/^Marcado: /.test(t5) && /Avisar o cliente/.test(t5) && /Desfazer/.test(t5), 'S5: depois de marcar, o aviso tem «Avisar o cliente» e «Desfazer»', t5);
  ok(E.page.__toques === 1, 'S5: marcar numa sugestão: 1 toque', E.page.__toques);
  await toca(E.page, '#toast button:has-text("Avisar o cliente")');
  const ab5 = await E.page.evaluate(() => window.__abertos);
  ok(ab5.length === 1 && ab5[0] === 'https://wa.me/351900000007', 'S5: «Avisar o cliente» abre a conversa do WhatsApp com o número, sem texto e sem enviar nada', ab5);
  ok(semDialogos(E.page), 'S5: sem diálogos', E.page.__dialogos);

  // ---------- O escritório não cria relatórios sem querer ----------
  await E.page.click(`#agSemana .ag-c[data-id="${mRep}"] .ag-cb`);
  await E.page.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  const bts = await E.page.$$eval('#agDet .sg-b > button.btn', (xs) => xs.map((x) => ({ t: x.textContent.trim(), cheio: !x.classList.contains('btn-ghost') })));
  ok(bts.length && bts[0].t === 'Folha de obra' && bts[0].cheio, 'S2: no detalhe, a ação principal do escritório é a folha de obra', bts);
  ok(!bts.some((b) => b.t === 'Começar'), 'S2: «Começar» já não está à vista para o escritório', bts);
  await E.page.click('#agDet .sg-b .mais-b');
  await E.page.click('[role="menuitem"]:has-text("Começar o relatório")');
  await E.page.waitForSelector('#agDet .ag-conf-ri', { timeout: 4000 });
  const conf = await E.page.$eval('#agDet .ag-conf-ri', (x) => x.innerText);
  ok(/relatório de intervenção/.test(conf) && /Em curso/.test(conf), 'S2: «Começar o relatório» pergunta na página antes de escrever', conf);
  await E.page.click('#agDet .ag-conf-ri button:has-text("Cancelar")');
  await espera(500);
  ok(await nRis(P2) === ris2 && (await marcEstado(mRep)) === 'marcada' && await E.page.$('#agDet .ag-conf-ri') === null, 'S2: cancelar não escreve nada');
  ok(semDialogos(E.page), 'S2: sem diálogos', E.page.__dialogos);

  // ---------- S3 Pedidos: foco na pesquisa e «Folha» na linha ----------
  await E.page.click('#rail-gerir');
  await espera(500);
  ok(await E.page.evaluate(() => document.activeElement && document.activeElement.id === 'q'), 'S3: no computador, abrir Pedidos põe o foco na pesquisa');
  zeraPassos(E.page);
  await escreve(E.page, '#q', 'beta');
  await espera(400);
  // Em qualquer letra e largura, o «Folha» de cada linha tem de ficar à vista dentro da célula (a célula corta o que passa).
  // Com uma letra mais larga (a DejaVu Sans dos servidores Linux, que já tapou o botão nos testes do GitHub), também.
  const largas = await E.page.addStyleTag({ content: '.tb *{font-family:"DejaVu Sans",sans-serif !important}' });
  await espera(200);
  const tapadosLarga = await E.page.evaluate(() => [...document.querySelectorAll('.tb .tb-folha')].filter(b => b.offsetParent).filter(b => {
    const q = b.getBoundingClientRect(), el = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return !(el && b.contains(el)) || q.right > b.closest('td').getBoundingClientRect().right + 0.5;
  }).length);
  await largas.evaluate((n) => n.remove());
  await espera(200);
  ok(tapadosLarga === 0, 'S3: com uma letra mais larga, o «Folha» da linha continua inteiro e à vista', tapadosLarga);
  const tapados = await E.page.evaluate(() => [...document.querySelectorAll('.tb .tb-folha')].filter(b => b.offsetParent).filter(b => {
    const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, el = document.elementFromPoint(x, y);
    const cel = b.closest('td').getBoundingClientRect();
    return !(el && b.contains(el)) || q.right > cel.right + 0.5;
  }).length);
  ok(tapados === 0, 'S3: o «Folha» da linha fica à vista na célula do cliente, sem nada por cima', tapados);
  await toca(E.page, '.tb-folha');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const f3 = await E.page.evaluate(() => ({ tit: document.getElementById('folhaBarTitulo').textContent, exec: document.querySelector('#folha input[aria-label="Executante"]').value,
    ficha: !document.getElementById('sheetWrap').hidden }));
  ok(/Cliente Fictício Beta/.test(f3.tit) && f3.exec === 'Técnico Teste' && !f3.ficha, 'S3: «Folha» na linha abre a folha da visita, sem abrir a ficha', f3);
  ok(E.page.__toques === 1 && E.page.__teclas === 4, 'S3: 1 toque e 4 letras', [E.page.__toques, E.page.__teclas]);
  await fechaFolhaJa(E.page);
  ok(await E.page.locator('.tb-folha').locator('visible=true').count() === 1, 'S3: só as linhas com visita têm «Folha»');

  const tit = await E.page.$$eval('#tbWrap td[title], .tb td[title]', (xs) => xs.map((x) => x.title));
  ok(tit.includes('Ligar ao cliente de teste'), 'Tabela: a próxima ação inteira lê-se no title da célula, sem abrir o pedido', tit);
  // ---------- Pesquisa: telefone sem espaços, com +351, e os pedidos fechados ----------
  const conta = () => E.page.$eval('#listaCount', (x) => x.textContent.trim());
  await escreve(E.page, '#q', '900000002'); await espera(400);
  ok(await conta() === '1 pedido', 'Pesquisa: «900000002» encontra o pedido do 900 000 002', await conta());
  await escreve(E.page, '#q', '+351900000002'); await espera(400);
  ok(await conta() === '1 pedido', 'Pesquisa: «+351900000002» também', await conta());
  await escreve(E.page, '#q', `0001_${ANO}`); await espera(400);
  const r1 = await E.page.$$eval('.tb .tb-cli button:not(.tb-folha):not(.tb-pega)', (xs) => xs.filter((x) => x.offsetParent).map((x) => x.textContent));
  ok(r1.includes('Cliente Fictício Gama'), 'R1: «0001_<ano>» (o n.º do orçamento sem «ORC») encontra o pedido', [await conta(), r1]);
  await escreve(E.page, '#q', 'zeta'); await espera(400);
  const vz = await E.page.locator('.vazio-fechados').locator('visible=true').first().textContent().catch(() => '');
  ok(/1 pedido fechado/.test(vz) && /Cliente Fictício Zeta/.test(vz), 'Pesquisa: sem pedidos abertos, diz que há um fechado', vz);
  zeraPassos(E.page);
  await toca(E.page, '.vazio-fechados');
  await E.page.waitForSelector('#sheetWrap:not([hidden])', { timeout: 5000 });
  ok(/Cliente Fictício Zeta/.test(await E.page.$eval('#sheetTitle', (x) => x.textContent)) && E.page.__toques === 1, 'Pesquisa: o pedido fechado abre-se com 1 toque');
  await fechaFicha(E.page);
  await escreve(E.page, '#q', '');
  ok(semDialogos(E.page), 'Pesquisa: sem diálogos', E.page.__dialogos);

  // ---------- S6 Faturar a partir do RI: Hoje, folha preenchida, fatura com o valor da folha ----------
  // Desde 31/12/2026 os passos fazem-se logo em «Para tratar»; a lista «Por faturar», com o valor e o «RI por assinar», está em «Ver todas».
  await hoje(E.page);
  await E.page.waitForSelector('#hsTr .hj-l', { timeout: 6000 }); await listasDeHoje(E.page);
  await E.page.waitForSelector('#hsFat .hj-l', { timeout: 6000 });
  const linhaAlfa = '#hsTr .hj-l:has-text("Cliente Fictício Alfa")';
  const lf = E.page.locator('#hsFat .hj-l', { hasText: 'Cliente Fictício Alfa' });
  const lfT = await lf.innerText();
  ok(/RI por assinar/.test(lfT) && /Preparar a folha/.test(lfT), 'S6: a linha por faturar diz que o RI está por assinar e o botão é «Preparar a folha»', lfT);
  zeraPassos(E.page);
  let riAbriu = false;
  await E.page.exposeFunction('__riAbriu', () => { riAbriu = true; });
  await E.page.evaluate(() => { new MutationObserver(() => { if (!document.getElementById('riWrap').hidden) window.__riAbriu(); }).observe(document.getElementById('riWrap'), { attributes: true }); });
  if (!(await E.page.isVisible(linhaAlfa))) await toca(E.page, '#hsOutros');
  ok(/falta a folha de obra/.test(await E.page.innerText(linhaAlfa)), 'S6: «Para tratar» diz que falta a folha de obra', await E.page.innerText(linhaAlfa));
  await toca(E.page, `${linhaAlfa} button:has-text("Preparar")`);
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  await espera(300);
  const f6 = await E.page.evaluate(() => {
    const linhas = [...document.querySelectorAll('#folha tr[data-g]')].map((tr) => ({ g: tr.dataset.g, desc: (tr.querySelector('input[aria-label="Designação"]') || {}).value,
      qtd: (tr.querySelector('input[aria-label="Quantidade"]') || {}).value }));
    return { linhas, exec: document.querySelector('#folha input[aria-label="Executante"]').value, data: document.getElementById('f-dataExecucao').value,
      trab: document.querySelector('#folha textarea[aria-label="Trabalhos"]').value, bar: document.getElementById('folhaBarEstado').textContent };
  });
  ok(f6.linhas.some((l) => l.g === 'mo' && l.qtd === '1,25'), 'S6: a mão de obra vem do RI (1,25 h)', f6.linhas);
  ok(f6.linhas.some((l) => l.g === 'mat' && /Condensador fictício/.test(l.desc) && l.qtd === '1'), 'S6: o material vem do RI, sem preço', f6.linhas);
  ok(f6.exec === 'Técnico Teste' && f6.data === DIA, 'S6: o executante e o dia de execução vêm do RI', f6);
  ok(/Trocado o condensador fictício/.test(f6.trab), 'S6: os trabalhos levam o que foi feito', f6.trab);
  ok(/Veio do RI/.test(f6.bar), 'S6: a barra diz que veio do RI', f6.bar);
  ok(await E.page.$eval('#folhaModoDebito', (x) => x.getAttribute('aria-pressed')) === 'true', 'F1: a folha a faturar abre em «Débito ao cliente»');
  await E.page.click('#folhaGuardar');
  await E.page.waitForSelector('#folhaAviso:not([hidden])', { timeout: 4000 }).catch(() => {});
  const av1 = await E.page.evaluate(() => ({ t: (document.getElementById('folhaAviso') || { hidden: true }).hidden ? '' : document.getElementById('folhaAviso').innerText,
    foco: document.activeElement && document.activeElement.getAttribute('aria-label'), linha: document.activeElement && document.activeElement.closest('tr') && document.activeElement.closest('tr').dataset.g }));
  ok(/1 linha sem preço: Condensador fictício/.test(av1.t), 'F1: guardar com uma linha sem preço avisa na própria página', av1);
  ok(av1.foco === 'Preço unitário' && av1.linha === 'mat', 'F1: e põe o foco no preço dessa linha', av1);
  await espera(500);
  ok(!(((await pedido(P1)).folha || {}).guardadaEm), 'F1: o aviso não grava nada');
  ok(semDialogos(E.page), 'F1: sem diálogos do browser', E.page.__dialogos);
  await escreve(E.page, '#folha tr[data-g="mat"] input[aria-label="Preço unitário"]', '50');
  ok(await E.page.evaluate(() => !!document.getElementById('folhaAviso') && document.getElementById('folhaAviso').hidden), 'F1: com o preço posto, o aviso sai');
  await toca(E.page, '#folhaGuardar');
  const g6 = await ateQue(async () => { const d = await pedido(P1); return d.folha && d.folha.guardadaEm ? d : null; }, 8000);
  ok(g6 && g6.folha.totalDebito > 0, 'S6: «Guardar» grava a folha com o total', g6 && g6.folha);
  // «Guardar e imprimir» na vista de custos imprime a versão do cliente.
  await E.page.evaluate(() => { window.__impr = []; window.print = () => { window.__impr.push(document.getElementById('folhaModoDebito').getAttribute('aria-pressed')); }; });
  await E.page.click('#folhaModoCustos');
  await E.page.click('#folhaImprimir');
  await ateQue(() => E.page.evaluate(() => window.__impr.length > 0), 4000);
  ok((await E.page.evaluate(() => window.__impr)).join() === 'true', 'F1: «Guardar e imprimir» imprime sempre «Débito ao cliente»', await E.page.evaluate(() => window.__impr));
  await toca(E.page, '#folhaFechar');
  await espera(400);
  const lf2 = await E.page.locator('#hsFat .hj-l', { hasText: 'Cliente Fictício Alfa' }).innerText();
  ok(/Folha \d+\/\d{4}: /.test(lf2) && !/100,00/.test(lf2), 'F2: com a folha guardada, Hoje mostra o valor da folha e não o valor antigo', lf2);
  await E.page.waitForSelector('#hsFat .hj-l:has-text("Cliente Fictício Alfa") button:has-text("Registar fatura")', { timeout: 6000 });
  if (!(await E.page.isVisible(linhaAlfa))) await toca(E.page, '#hsOutros');
  await toca(E.page, `${linhaAlfa} button:has-text("Já faturei")`);
  await E.page.waitForSelector('#t-fat-v', { timeout: 5000 });
  const v6 = await E.page.$eval('#t-fat-v', (x) => x.value);
  ok(g6 && v6 === String(g6.folha.totalDebito).replace('.', ','), 'S6: «Registar fatura» traz o valor da folha', [v6, g6 && g6.folha.totalDebito]);
  ok(/Da folha/.test(await E.page.$eval('#sheetBody', (x) => x.innerText)), 'S6: e diz de onde veio o valor');
  const nota6 = await E.page.$eval('#t-fat-nota', (x) => x.textContent).catch(() => '');
  ok(/ainda não assinou o RI/.test(nota6), 'S6: avisa, sem bloquear, que o cliente ainda não assinou o RI', nota6);
  await escreve(E.page, '#t-fat-n', 'FT 9/TESTE');
  await toca(E.page, '#t-ok');
  const d6 = await ateQue(async () => { const d = await pedido(P1); return d.estado === 'faturado' ? d : null; }, 8000);
  ok(d6 && d6.fatura === 'FT 9/TESTE' && g6 && d6.valorFatura === g6.folha.totalDebito, 'S6: a fatura fica registada com o valor da folha', d6 && [d6.fatura, d6.valorFatura]);
  ok(E.page.__toques <= 6, 'S6: do Hoje à fatura registada: 6 toques ou menos', E.page.__toques);
  ok(!riAbriu, 'S6: sem abrir o RI (nada a ir ver a outro ecrã)');
  ok(semDialogos(E.page), 'S6: sem diálogos', E.page.__dialogos);

  // ---------- S8 Uma mudança de estado tem «Desfazer» no aviso: 1 toque para voltar atrás ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P3);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar .trans > button.btn', { timeout: 6000 });
  await E.page.click('#sheetBody .passo-bar .trans > button.btn >> nth=0');
  await E.page.waitForSelector('#t-ok', { timeout: 5000 });
  const fut = await E.page.$eval('#t-vis-futura', (x) => x.textContent).catch(() => '');
  ok(/A visita é só a .* ainda não aconteceu/.test(fut), 'F3: dar a visita de daqui a dois dias por feita diz-se no próprio formulário', fut);
  await E.page.click('#t-ok');
  const d8 = await ateQue(async () => { const d = await pedido(P3); return d.estado !== 'visita_marcada' ? d : null; }, 8000);
  ok(d8, 'S8: a mudança de estado grava', d8 && d8.estado);
  zeraPassos(E.page);
  await toca(E.page, '#toast button:has-text("Desfazer")');
  const d8b = await ateQue(async () => { const d = await pedido(P3); return d.estado === 'visita_marcada' ? d : null; }, 8000);
  ok(d8b && /^Desfeito: voltou a Visita marcada/.test(d8b.historico.slice(-1)[0].texto), 'S8: «Desfazer» volta ao estado anterior, com uma linha no histórico', d8b && d8b.historico.slice(-1)[0]);
  ok(E.page.__toques === 1 && semDialogos(E.page), 'S8: 1 toque, sem diálogos', [E.page.__toques, E.page.__dialogos]);
  // Depois de o aviso desaparecer, «Desfazer» continua no «⋯» do Próximo passo.
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar .trans > button.btn', { timeout: 6000 });
  await E.page.click('#sheetBody .passo-bar .trans > button.btn >> nth=0');
  await E.page.waitForSelector('#t-ok', { timeout: 5000 });
  await E.page.click('#t-ok');
  await ateQue(async () => (await pedido(P3)).estado !== 'visita_marcada', 8000);
  await E.page.evaluate(() => { document.getElementById('toast').hidden = true; });
  await espera(300);
  await E.page.click('#sheetAcoes .mais-b');
  const it3 = E.page.locator('[role="menuitem"]', { hasText: 'Desfazer: voltar a Visita marcada' });
  ok(await it3.count() === 1, 'F3: sem o aviso, «Desfazer» está no menu «Mais» da ficha');
  if (await it3.count()) await it3.click();
  const d3 = await ateQue(async () => { const d = await pedido(P3); return d.estado === 'visita_marcada' ? d : null; }, 8000);
  ok(!!d3, 'F3: e volta ao estado anterior', d3 && d3.estado);
  await fechaFicha(E.page);

  // ---------- R2 «Registar fatura» mantém o valor da fatura já escrito ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P8);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar .trans > button.btn', { timeout: 6000 });
  await E.page.click('#sheetBody .passo-bar .trans > button.btn:has-text("Fatura emitida")');
  await E.page.waitForSelector('#t-fat-v', { timeout: 5000 });
  ok(await E.page.$eval('#t-fat-v', (x) => x.value) === '80', 'R2: o valor da fatura já registado fica (80), não é trocado pelo débito da folha', await E.page.$eval('#t-fat-v', (x) => x.value));
  ok(!/Da folha/.test(await E.page.$eval('#sheetBody', (x) => x.innerText)), 'R2: e não diz que veio da folha');
  await fechaFicha(E.page);

  // ---------- TEC-01 «Fechar o trabalho» com o RI de hoje assinado: só o estado, sem segundo RI ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P9);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) #btnFecharT', { timeout: 6000 }).catch(() => {});
  const bF = await E.page.$eval('#btnFecharT', (x) => x.className).catch(() => '');
  ok(/btn-ghost/.test(bF), 'F8: com o técnico já a trabalhar, «Fechar o trabalho» está à vista, com aspeto secundário', bF);
  await E.page.click('#btnFecharT');
  await E.page.waitForSelector('#fcForm', { timeout: 5000 });
  const fc = await E.page.evaluate(() => ({ ri: !!document.getElementById('fc-ri'), feito: !!document.getElementById('fc-feito'), mats: !!document.getElementById('fc-mats') }));
  ok(fc.ri && !fc.feito && !fc.mats, 'TEC-01: com o RI de hoje assinado, o formulário só pergunta como ficou', fc);
  await E.page.check('input[name="fc-estado"][value="concluido"]');
  await E.page.click('#t-ok');
  const d9 = await ateQue(async () => { const d = await pedido(P9); return d.estado !== 'visita_marcada' ? d : null; }, 8000);
  ok(d9 && d9.estado === 'por_faturar' && d9.ris.length === 1 && d9.ris[0].guardadoEm === riIota.guardadoEm && d9.ris[0].assCli, 'TEC-01: passa a «Por faturar» com o mesmo RI, sem criar outro nem mexer no assinado', d9 && [d9.estado, d9.ris.length]);
  await fechaFicha(E.page);

  // ---------- TEC-09 «Fechar o trabalho» também diz «Precisa de orçamento» ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P10);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) #btnFecharT', { timeout: 6000 });
  await E.page.click('#btnFecharT');
  await E.page.waitForSelector('#fcForm', { timeout: 5000 });
  ok(await E.page.$('input[name="fc-estado"][value="orcamento"]') !== null, 'TEC-09: «Fechar o trabalho» tem a opção «Precisa de orçamento»');
  await E.page.fill('#fc-feito', 'Visita fictícia: o aparelho precisa de ser trocado');
  await E.page.check('input[name="fc-estado"][value="orcamento"]').catch(() => {});
  await E.page.click('#t-ok');
  const d10 = await ateQue(async () => { const d = await pedido(P10); return d.estado !== 'visita_marcada' ? d : null; }, 8000);
  ok(d10 && d10.estado === 'orcamento_por_fazer' && /orçamento/.test(d10.proximaAcao), 'TEC-09: e o pedido passa a «Orçamento por fazer»', d10 && [d10.estado, d10.proximaAcao]);
  await fechaFicha(E.page);

  // ---------- S4 Um telefonema: o pedido novo com o mínimo à vista e uma só ação principal ----------
  await hoje(E.page);
  const ldAntes = await E.page.evaluate(() => { const b = document.getElementById('hjLeads'); return b.hidden ? '' : b.innerText; });
  await E.page.click('#railNovo');
  await E.page.waitForSelector('#sheetWrap:not([hidden]) #t-ok', { timeout: 6000 });
  await espera(150); // o formulário põe o foco no primeiro campo 40 ms depois
  const n4 = await E.page.evaluate(() => {
    const b = document.getElementById('t-ok').getBoundingClientRect(), s = document.getElementById('sheet').getBoundingClientRect();
    return { origem: document.getElementById('d-origem') && document.getElementById('d-origem').value, acao: document.getElementById('n-acao').value,
      fundo: Math.round(b.bottom), alto: Math.round(Math.min(window.innerHeight, s.bottom)), mais: !!document.querySelector('#sheetBody details.mais-dados') };
  });
  ok(n4.origem === 'telefone', 'F4: a origem já vem «Telefone»', n4);
  ok(n4.fundo <= n4.alto, 'F4: «Registar pedido» vê-se sem deslizar em 1366x768', n4);
  ok(n4.mais, 'F4: o que se usa pouco fica em «Mais dados», também no computador', n4);
  ok(n4.acao === 'Marcar a visita', 'F4: depois de um telefonema, a próxima ação por omissão é «Marcar a visita»', n4.acao);
  await E.page.fill('#d-cliente', 'Cliente Fictício Kapa');
  await E.page.fill('#d-localidade','Rua de Teste 20, Lisboa');
  await E.page.fill('#d-desc','Visita de teste');
  await E.page.fill('#d-contacto', '900 000 020');
  await E.page.click('#t-ok');
  // Falhou uma vez no CI sem se perceber porquê: se voltar a acontecer, diz o que está no ecrã.
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar', { timeout: 8000 }).catch(async (e) => { console.log('ECRÃ', JSON.stringify(await E.page.evaluate(() => ['toast', 't-err', 'sheetTitle', 'sheetSub', 'offBar'].map((k) => [k, (document.getElementById(k) || {}).innerText]).concat([['folha', document.getElementById('sheetWrap').hidden], ['corpo', document.getElementById('sheetBody').innerText.slice(0, 400)]])))); throw e; });
  await espera(300);
  const fn6 = await E.page.evaluate(() => ({ topo: document.getElementById('sheet').scrollTop,
    // Os botões cheios no primeiro ecrã (sem deslizar).
    cheios: [...document.querySelectorAll('#sheetBody button.btn')].filter((b) => b.offsetParent && !b.classList.contains('btn-ghost') && !b.classList.contains('btn-sm') && b.getBoundingClientRect().top < window.innerHeight).map((b) => b.textContent.trim()),
    folha: !!document.querySelector('#sheetBody .folha-bloco') }));
  ok(fn6.topo === 0, 'F6: a ficha nova abre no cimo', fn6);
  ok(fn6.cheios.length <= 1, 'F6: num pedido Novo há uma só ação principal à vista', fn6.cheios);
  ok(!fn6.folha, 'F6: sem a folha de obra num pedido que ainda não tem visita', fn6);
  await fechaFicha(E.page);
  await hoje(E.page);
  const ldDepois = await E.page.evaluate(() => { const b = document.getElementById('hjLeads'); return b.hidden ? '' : b.innerText; });
  ok(ldDepois === ldAntes, 'F5: o pedido acabado de registar não aparece em Hoje como mais uma lead por decidir', [ldAntes, ldDepois]);
  const kapa = await E.page.$$eval('#hsTr .hj-l:not(.hs-dep)', (ls) => ls.map((l) => l.innerText.replace(/\s+/g, ' ')).filter((t) => /Kapa/.test(t)));
  ok(kapa.length === 0, 'F5: nem em «Para tratar» como se estivesse à espera de resposta: quem telefonou já falou com alguém', kapa);

  ok(!TRAV.test(await E.page.evaluate(() => document.body.innerText)), 'sem travessões no que se vê');
  ok(E.ctx.erros.length === 0, 'escritório: nenhum erro de JavaScript', E.ctx.erros);
  await E.ctx.close();

  // ---------- Agenda ao domingo: a coluna aparece com a visita desse dia ----------
  const D = await entrar(CONTAS.escritorio, await instante(DOM, '10:05'), { largura: 1366, altura: 768 });
  await D.page.click('#rail-agenda');
  await D.page.waitForSelector('#agSemana .ag-grid', { timeout: 8000 });
  await espera(400);
  ok(await D.page.$(`#agSemana .ag-c[data-id="${mDom}"]`) !== null, 'Agenda: ao domingo, a grelha mostra o domingo e a visita desse dia');
  ok(D.ctx.erros.length === 0, 'domingo: nenhum erro de JavaScript', D.ctx.erros);
  await D.ctx.close();

  // ---------- T1 Técnico: a folha por preparar não abre em branco; com folha, o aviso no cimo ----------
  const T = await entrar(CONTAS.tecnico, AS_1005, { largura: 820, altura: 1180, tatil: true });
  await hoje(T.page);
  await T.page.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 8000 });
  const cDelta = T.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Condomínio Fictício Delta' });
  zeraPassos(T.page);
  await cDelta.locator('.td-b button:has-text("Folha de obra")').click(); T.page.__toques++;
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha', { timeout: 6000 });
  await espera(300);
  const av = await T.page.evaluate(() => { const a = document.querySelector('#folhaWrap .f-aviso-topo'); if (!a) return null; const r = a.getBoundingClientRect();
    return { y: r.y, h: r.height, px: parseFloat(getComputedStyle(a).fontSize), t: a.innerText }; });
  ok(av && av.y >= 0 && av.y < 900 && av.h > 0 && av.px >= 16, 'T1: o aviso «Só para ler» está no cimo da folha, à vista, a 16 px', av);
  ok(av && /Só para ler/.test(av.t) && /Montar aparelho inventado/.test(av.t) && /Técnico Teste/.test(av.t), 'T1: com os trabalhos e o executante', av && av.t);
  await toca(T.page, '#folhaFechar');
  ok(T.page.__toques === 2 && semDialogos(T.page), 'T1: abrir e fechar a folha: 2 toques, sem diálogos', [T.page.__toques, T.page.__dialogos]);
  const cBeta = T.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Cliente Fictício Beta' });
  const tBeta = await cBeta.innerText();
  ok(/Ar condicionado fictício pinga água/.test(tBeta), 'TEC-03: o cartão de O meu dia diz o que está avariado', tBeta);
  ok(!/Fechar o trabalho/.test(tBeta) && /Cheguei/.test(tBeta), 'TEC-06: antes de chegar, o cartão tem «Cheguei» e não «Fechar o trabalho»', tBeta);
  await cBeta.locator('.td-b button:has-text("Folha de obra")').click();
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha', { timeout: 6000 });
  const avB = await T.page.$eval('#folhaWrap .f-aviso-topo', (x) => x.innerText).catch(() => '');
  ok(/O que se passa: Ar condicionado fictício pinga água/.test(avB), 'TEC-03: a folha por preparar diz no aviso o que está avariado', avB);
  ok(!(/Visita a /.test(avB) && /Reparação a /.test(avB)), 'TEC-03: sem a mesma visita escrita duas vezes', avB);
  await fechaFolhaJa(T.page);
  // TEC-05 Rede lenta: «Cheguei» e logo «Começar» não perde o RI.
  stub.atraso = 2500;
  await cBeta.locator('.td-b button:has-text("Cheguei")').click();
  await espera(500);
  await cBeta.locator('.td-b button:has-text("Começar")').click();
  const n5 = await ateQue(async () => (await nRis(P2)) === 1, 15000);
  stub.atraso = 0;
  ok(n5, 'TEC-05: com a rede lenta, «Cheguei» e logo «Começar» grava o RI na mesma', await nRis(P2));
  await T.page.waitForSelector('#riWrap:not([hidden])', { timeout: 6000 }).catch(() => {});
  await ateQue(async () => /Guardado/.test(await T.page.$eval('#riBarEstado', (x) => x.textContent)), 8000);
  await T.page.evaluate(() => { if (!document.getElementById('riWrap').hidden) document.getElementById('riFechar').click(); });
  await espera(300);
  ok(T.ctx.erros.length === 0, 'técnico: nenhum erro de JavaScript', T.ctx.erros);
  await T.ctx.close();

  // ---------- T2 Chegada às 19:49 numa instalação de um dia: «Preencher horas» aceita ----------
  const T2 = await entrar(CONTAS.tecnico, await instante(DIA, '19:49'), { largura: 820, altura: 1180, tatil: true });
  await hoje(T2.page);
  await T2.page.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 8000 });
  const c2 = () => T2.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Condomínio Fictício Delta' });
  zeraPassos(T2.page);
  await c2().locator('.td-b button:has-text("Cheguei")').click(); T2.page.__toques++;
  await ateQue(async () => /Chegou/.test(await c2().innerText()), 6000);
  await c2().locator('.td-b button:has-text("Começar")').click(); T2.page.__toques++;
  await T2.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(300);
  const as0 = await T2.page.inputValue('#riFim');
  await toca(T2.page, '#riAgora');
  await espera(300);
  const h2 = await T2.page.evaluate(() => ({ das: document.getElementById('riIni').value, as: document.getElementById('riFim').value,
    info: document.getElementById('riDasInfo').textContent, toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }));
  ok(h2.das === '19:45' && as0 === '' && h2.as === '19:49', 'T2: «Das» é a chegada (19:45), «às» está por preencher e «Agora» põe a hora', [as0, h2]);
  ok(/Duração 0:04/.test(h2.info) && !/antes do início|Escolhe/.test(h2.toast), 'T2: sem erro', h2);
  ok(T2.page.__toques === 3, 'T2: Cheguei, Começar, Agora: 3 toques', T2.page.__toques);
  // TEC-04 Sem rede, a barra do RI diz que está só no aparelho; com rede, «Guardado a …».
  await T2.ctx.setOffline(true);
  await T2.page.click('#riGuardar');
  await espera(500);
  const bo = await T2.page.$eval('#riBarEstado', (x) => x.textContent);
  const l2 = await T2.page.$$eval('#riPg .ri-tp', (xs) => xs.slice(0, 2).map((x) => x.textContent));
  ok(l2.join('-') === '19:45-19:49', 'T2: e ao guardar a hora fica na linha', l2);
  ok(/neste aparelho/.test(bo) && !/^Guardado a/.test(bo), 'TEC-04: sem rede, o RI diz «Guardado neste aparelho»', bo);
  await T2.ctx.setOffline(false);
  await T2.page.evaluate(() => window.dispatchEvent(new Event('online')));
  const bn = await ateQue(async () => { const t = await T2.page.$eval('#riBarEstado', (x) => x.textContent); return /^Guardado a/.test(t) ? t : null; }, 10000);
  ok(!!bn, 'TEC-04: com rede, passa a «Guardado a …»', await T2.page.$eval('#riBarEstado', (x) => x.textContent));
  ok(T2.ctx.erros.length === 0, 'T2: nenhum erro de JavaScript', T2.ctx.erros);
  await T2.ctx.close();

  // ---------- TEC-02 RI assinado com «Obra concluída: Sim»: «Entregar ao escritório» num toque ----------
  await ateQue(async () => ((await pedido(P4)).ris || []).length === 1, 8000);
  await bd.sql(`update public.pedidos set dados = jsonb_set(dados, '{ris,0}', (dados->'ris'->0) || '{"assTec":"data:image/png;base64,iVBORw0KGgo=","assCli":"data:image/png;base64,iVBORw0KGgo=","cliNome":"Cliente Delta","concluidaSim":true,"concluidaNao":false,"obs":["Montagem fictícia","","","","",""]}'::jsonb)
    || '{"estado":"em_execucao"}'::jsonb where id = '${P4}'`);
  const T3 = await entrar(CONTAS.tecnico, await instante(DIA, '19:55'), { largura: 820, altura: 1180, tatil: true });
  await hoje(T3.page);
  await T3.page.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 8000 });
  const c3 = T3.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Condomínio Fictício Delta' });
  const t3 = await c3.innerText();
  ok(/Falta entregar ao escritório/.test(t3) && /Entregar ao escritório/.test(t3), 'TEC-02: o cartão diz que falta entregar e tem o botão', t3);
  await c3.locator('.td-b button:has-text("Continuar")').click();
  await T3.page.waitForSelector('#riWrap:not([hidden]) #riEntregar', { timeout: 6000 }).catch(() => {});
  zeraPassos(T3.page);
  ok(await visivel(T3.page, '#riEntregar'), 'TEC-02: no RI assinado e concluído, «Entregar ao escritório» à vista');
  await toca(T3.page, '#riEntregar');
  const d4 = await ateQue(async () => { const d = await pedido(P4); return d.estado === 'por_faturar' ? d : null; }, 8000);
  ok(d4 && d4.ris.length === 1, 'TEC-02: 1 toque entrega ao escritório («Por faturar»), com o mesmo RI', d4 && [d4.estado, d4.ris.length]);
  ok(T3.page.__toques === 1 && semDialogos(T3.page), 'TEC-02: 1 toque, sem diálogos', [T3.page.__toques, T3.page.__dialogos]);
  ok(T3.ctx.erros.length === 0, 'TEC-02: nenhum erro de JavaScript', T3.ctx.erros);
  await T3.ctx.close();

  // ---------- S9 Menos toques entre estados (pedido do dono, 07/12/2026) ----------
  // Cada mudança de estado que não pede nada que a página não saiba faz-se num toque («Passar já», com «Desfazer») a partir da
  // Tabela, do cartão do Quadro e da ficha. A medição «antes» é a do caminho que já existia (abrir o pedido, o botão do passo,
  // «Confirmar») e fica aqui escrita; o limite «depois» falha se alguma vez voltar a subir. Toques por transição:
  //   transição                       antes (ficha)   Tabela/Quadro antes   depois (Tabela / Quadro / ficha)
  //   Novo -> Visita por marcar            3                  4                   1 / 1 / 2
  //   Visita marcada -> Orçamento por fazer 3                  4                   1 / 1 / 2
  //   Em execução -> Por faturar           3                  4                   1 / 1 / 2   (com o RI do técnico já assinado)
  //   Faturado -> Resolvido                3                  4                   pelo formulário (3): decisão de 28/12/2026,
  //                                        um toque sem dizer o quê não dá uma fatura por paga nem fecha o pedido
  const LIMITE_DEPOIS = { tabela: 1, quadro: 1, ficha: 2 }, MEDIDO_ANTES = { ficha: 3, tabela: 4 };
  const novoS9 = async (n, extra) => {
    const id = `PED${String(90 + n).padStart(4, '0')}_${ANO}`;
    await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
      select '${id}', dados || $j$${JSON.stringify({ cliente: `Cliente Fictício S9-${n}`, contacto: `900 000 9${n}${n}`, tipo: 'reparacao', localidade: `Rua Inventada 9${n}, 1000-09${n} Lisboa`, prioridade: 'P3',
        dono: CONTAS.escritorio.nome, proximaAcao: 'Seguir o pedido', dataProximaAcao: DIA, historico: [], ...extra })}$j$::jsonb, 1, now(), atualizado_por
      from public.pedidos where id = '${P2}'`);
    return id;
  };
  const ONTEM = soma(DIA, -3);
  const casos9 = [
    ['novo', 'visita_por_marcar', { estado: 'novo' }],
    ['visita_marcada', 'orcamento_por_fazer', { estado: 'visita_marcada', tipo: 'instalacao', dataVisita: ONTEM, horaVisita: '10:00' }], // numa avaria o passo é outro (registo-escritorio-casos, K)
    ['em_execucao', 'por_faturar', { estado: 'em_execucao', ris: [{ ...riP1, id: 'riS9', grupo: 'riS9' }] }],
    ['faturado', 'resolvido', { estado: 'faturado', fatura: 'FT 1/TESTE', dataFatura: ONTEM, valorFatura: 90, valor: 90 }],
  ];
  // Com «Passar já»: todos menos o pagamento, que é dinheiro.
  const comJa9 = casos9.map((x, i) => i).filter((i) => casos9[i][0] !== 'faturado');
  const ids9 = [];
  for (let i = 0; i < casos9.length; i++) ids9.push(await novoS9(i + 1, casos9[i][2]));
  // Três pedidos de cada, um por via (ficha, Tabela, Quadro), para medir cada uma sem mexer nas outras.
  const via9 = { ficha: [], tabela: [], quadro: [] };
  for (const v of Object.keys(via9)) for (let i = 0; i < casos9.length; i++) via9[v].push(await novoS9(10 * (['ficha', 'tabela', 'quadro'].indexOf(v) + 1) + i + 1 + 3, casos9[i][2]));
  const semJa = [await novoS9(50, { estado: 'visita_por_marcar' }), await novoS9(51, { estado: 'orcamento_por_fazer' }), await novoS9(52, { estado: 'por_faturar' }),
    await novoS9(53, { estado: 'visita_marcada', dataVisita: FUT, horaVisita: '10:00' }), await novoS9(54, { estado: 'em_execucao', ris: [] })];
  const S9 = await entrar(CONTAS.escritorio, AS_1005, { largura: 1366, altura: 768 }, false);
  // Ficha, caminho antigo: abrir o pedido (1), o botão do passo (2), «Confirmar» (3).
  for (let i = 0; i < casos9.length; i++) {
    const id = via9.ficha[i], [de, para] = casos9[i];
    await S9.page.evaluate((x) => { location.hash = '#p/' + x; }, id);
    await S9.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar .trans', { timeout: 6000 });
    await espera(250);
    zeraPassos(S9.page);
    S9.page.__toques = 1; // abrir o pedido na lista conta como um toque
    // Em «Novo» o botão principal passou a ser «Marcar a visita» (a agenda): o formulário de «Precisa de visita» abre-se
    // pelo menu «Mais» (um toque a mais do que antes; o caminho curto é «Fica por marcar», medido a seguir).
    const peloMenu = de === 'novo' && !(await S9.page.$('#sheetBody .passo-bar .trans > button.btn:has-text("Precisa de visita")'));
    if (peloMenu) { await toca(S9.page, '#sheetAcoes .mais-b'); await toca(S9.page, '.pop [role="menuitem"]:has-text("Precisa de visita")'); }
    else await toca(S9.page, '#sheetBody .passo-bar .trans > button.btn >> nth=0');
    await S9.page.waitForSelector('#t-ok', { timeout: 5000 });
    await toca(S9.page, '#t-ok');
    const d = await ateQue(async () => { const x = await pedido(id); return x.estado !== de ? x : null; }, 8000);
    ok(d && d.estado === para, `S9 antes (${de}): o caminho pelo formulário grava`, d && d.estado);
    const lim9 = MEDIDO_ANTES.ficha + (peloMenu ? 1 : 0);
    ok(S9.page.__toques <= lim9, `S9 antes (${de}): abrir, o passo${peloMenu ? ' (pelo menu «Mais»)' : ''}, Confirmar: ${lim9} toques`, S9.page.__toques);
    await fechaFicha(S9.page);
  }
  // Ficha, depois: abrir (1) e «Passar já» (2), com «Desfazer».
  for (const i of comJa9) {
    const id = ids9[i], [de, para] = casos9[i];
    await S9.page.evaluate(() => { document.getElementById('toast').hidden = true; });
    await S9.page.evaluate((x) => { location.hash = '#p/' + x; }, id);
    await S9.page.waitForSelector(`#sheetWrap:not([hidden]) .passo-bar [data-ja="${id}"]`, { timeout: 6000 });
    await espera(250);
    zeraPassos(S9.page);
    S9.page.__toques = 1;
    await toca(S9.page, `#sheetBody .passo-bar [data-ja="${id}"]`);
    const d = await ateQue(async () => { const x = await pedido(id); return x.estado !== de ? x : null; }, 8000);
    ok(d && d.estado === para, `S9 ficha (${de}): «Passar já» passa a ${para}`, d && d.estado);
    ok(S9.page.__toques <= LIMITE_DEPOIS.ficha && semDialogos(S9.page), `S9 ficha (${de}): ${LIMITE_DEPOIS.ficha} toques ou menos e sem diálogos`, [S9.page.__toques, S9.page.__dialogos]);
    ok(d && /^[^→]+ → /.test(d.historico.slice(-1)[0].texto) && (para === 'resolvido' || (d.dono && d.proximaAcao && d.dataProximaAcao)), `S9 ficha (${de}): com dono, ação e data propostos pela página`, d && [d.dono, d.proximaAcao, d.dataProximaAcao]);
    if (de === 'novo') {
      zeraPassos(S9.page);
      await toca(S9.page, '#toast button:has-text("Desfazer")');
      const u = await ateQue(async () => { const x = await pedido(id); return x.estado === de ? x : null; }, 8000);
      ok(u && S9.page.__toques === 1, 'S9 ficha: «Desfazer» repõe o estado num toque', u && [u.estado, S9.page.__toques]);
      await S9.page.evaluate(() => { document.getElementById('toast').hidden = true; });
      await espera(300);
      await S9.page.waitForSelector(`#sheetWrap:not([hidden]) .passo-bar [data-ja="${id}"]`, { timeout: 6000 });
      await toca(S9.page, `#sheetBody .passo-bar [data-ja="${id}"]`);
      await ateQue(async () => (await pedido(id)).estado !== de, 8000);
    }
    await fechaFicha(S9.page);
  }
  semJa.push(ids9[3]); // o pagamento
  // O passo que precisa de dados continua a pedi-los: sem «Passar já» onde falta a data da visita, o número ou o valor.
  await S9.page.evaluate(() => { location.hash = '#hoje'; });
  for (const id of semJa) {
    await S9.page.evaluate((x) => { location.hash = '#p/' + x; }, id);
    await S9.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar .trans', { timeout: 6000 });
    await espera(200);
    ok(await S9.page.locator(`#sheetBody [data-ja="${id}"]`).count() === 0, `S9: sem «Passar já» onde o passo pede dados (${id})`);
    await fechaFicha(S9.page);
  }
  // Tabela e Quadro: 1 toque.
  await S9.page.evaluate(() => { location.hash = '#gerir'; });
  await S9.page.waitForSelector('#tabela .tb-r', { state: 'visible', timeout: 8000 });
  await espera(400);
  ok(await S9.page.locator(`[data-ja="${via9.tabela[3]}"]`).count() === 0, 'S9 Tabela: sem «Passar já» no pagamento');
  for (const i of comJa9) {
    const id = via9.tabela[i], [de, para] = casos9[i];
    await S9.page.evaluate(() => { document.getElementById('toast').hidden = true; });
    zeraPassos(S9.page);
    await S9.page.locator(`#tabela .tb-r[data-id="${id}"] [data-ja]`).scrollIntoViewIfNeeded();
    await toca(S9.page, `#tabela .tb-r[data-id="${id}"] [data-ja]`);
    const d = await ateQue(async () => { const x = await pedido(id); return x.estado !== de ? x : null; }, 8000);
    ok(d && d.estado === para, `S9 Tabela (${de}): «Passar já» passa a ${para}`, d && d.estado);
    ok(S9.page.__toques <= LIMITE_DEPOIS.tabela && semDialogos(S9.page), `S9 Tabela (${de}): ${LIMITE_DEPOIS.tabela} toque e sem diálogos`, [S9.page.__toques, S9.page.__dialogos]);
    ok(!(await visivel(S9.page, '#sheetWrap:not([hidden]) #sheetBody')), `S9 Tabela (${de}): não abriu a ficha`);
  }
  await S9.page.evaluate(() => { location.hash = '#pipeline'; });
  await S9.page.waitForSelector('#board .kcard', { state: 'visible', timeout: 8000 });
  await espera(400);
  ok(await S9.page.locator(`[data-ja="${via9.quadro[3]}"]`).count() === 0, 'S9 Quadro: sem «Passar já» no pagamento');
  for (const i of comJa9) {
    const id = via9.quadro[i], [de, para] = casos9[i];
    await S9.page.evaluate(() => { document.getElementById('toast').hidden = true; });
    zeraPassos(S9.page);
    await S9.page.locator(`#board .kwrap:has(.kcard[data-id="${id}"]) [data-ja]`).scrollIntoViewIfNeeded();
    await toca(S9.page, `#board .kwrap:has(.kcard[data-id="${id}"]) [data-ja]`);
    const d = await ateQue(async () => { const x = await pedido(id); return x.estado !== de ? x : null; }, 8000);
    ok(d && d.estado === para, `S9 Quadro (${de}): «Passar já» passa a ${para}`, d && d.estado);
    ok(S9.page.__toques <= LIMITE_DEPOIS.quadro && semDialogos(S9.page), `S9 Quadro (${de}): ${LIMITE_DEPOIS.quadro} toque e sem diálogos`, [S9.page.__toques, S9.page.__dialogos]);
  }
  ok(S9.ctx.erros.length === 0, 'S9: nenhum erro de JavaScript', S9.ctx.erros);
  await S9.ctx.close();
  // A lista do iPad (e do telemóvel): o ✓ de cada linha passa o passo num toque, sem abrir a ficha, com «Desfazer».
  const lista9 = [await novoS9(60, { estado: 'novo' })];
  const fat9 = await novoS9(61, { estado: 'faturado', fatura: 'FT 2/TESTE', dataFatura: ONTEM, valorFatura: 90, valor: 90 });
  const S9i = await entrar(CONTAS.escritorio, AS_1005, { largura: 1024, altura: 768, tatil: true }, false);
  await S9i.page.evaluate(() => { location.hash = '#gerir'; });
  await S9i.page.waitForSelector(`#lista .t-row[data-id="${lista9[0]}"]`, { state: 'visible', timeout: 8000 });
  await espera(400);
  zeraPassos(S9i.page);
  const tit9 = await S9i.page.$eval(`#lista .t-row[data-id="${lista9[0]}"] .seg button`, (b) => b.title);
  ok(/^Passar já: /.test(tit9), 'S9 lista (iPad): o ✓ diz «Passar já» e o passo', tit9);
  await S9i.page.locator(`#lista .t-row[data-id="${lista9[0]}"] .seg button`).scrollIntoViewIfNeeded();
  await toca(S9i.page, `#lista .t-row[data-id="${lista9[0]}"] .seg button`);
  const dl = await ateQue(async () => { const x = await pedido(lista9[0]); return x.estado !== 'novo' ? x : null; }, 8000);
  ok(dl && dl.estado === 'visita_por_marcar', 'S9 lista (iPad): o ✓ passa a «Visita por marcar»', dl && dl.estado);
  ok(S9i.page.__toques === 1 && semDialogos(S9i.page), 'S9 lista (iPad): 1 toque (eram 3) e sem diálogos', [S9i.page.__toques, S9i.page.__dialogos]);
  ok(await S9i.page.$eval('#toast', (x) => !x.hidden && /Desfazer/.test(x.innerText)), 'S9 lista (iPad): o aviso tem «Desfazer»');
  ok(S9i.ctx.erros.length === 0, 'S9 lista (iPad): nenhum erro de JavaScript', S9i.ctx.erros);
  await S9i.ctx.close();
  // O técnico não recebe o «Passar já» do pagamento (não vê faturação), e o do passo normal continua só para quem pode.
  const S9t = await entrar(CONTAS.tecnico, AS_1005, { largura: 1366, altura: 768 }, false);
  await S9t.page.evaluate((x) => { location.hash = '#p/' + x; }, fat9);
  await S9t.page.waitForSelector('#sheetWrap:not([hidden]) #sheetBody', { timeout: 6000 }).catch(() => {});
  await espera(500);
  ok(await S9t.page.locator(`[data-ja="${fat9}"]`).count() === 0, 'S9 técnico: sem «Passar já» no pagamento de um pedido faturado');
  ok(S9t.ctx.erros.length === 0, 'S9 técnico: nenhum erro de JavaScript', S9t.ctx.erros);
  await S9t.ctx.close();

  await fim();
} catch (e) { await rebentou(e); }
