/* Registo: nenhum valor em euros nem dado de faturação para o técnico, na base de dados (supabase/valores.sql, tarefa 1.5 do
   plano). Postgres local com os SQL de produção; a página do técnico só serve para pedir coisas à API com a sessão dele. O
   percurso na página, sem rede e em tempo real, está em registo-valores-pagina.mjs.
   0. Os textos: as regras da página (semValores, COBRANCA_TXT, histTexto, histVisivel, acaoTxt) e as de valores.sql dão o mesmo.
   1. A prova principal. A base leva, em todos os campos de dinheiro e faturação de todas as tabelas, valores inventados e
      únicos (7001,01; 7002,02; FT TESTE/9001...). Com a sessão do técnico lê-se tudo: a lista de tabelas, vistas e funções sai do
      catálogo da base, para apanhar o que alguém acrescentar amanhã. Procura-se cada valor com ponto, vírgula e separador de
      milhares: zero ocorrências. O escritório e o Admin, pelo mesmo caminho, encontram-nos todos (a prova não é vazia).
   2. Quem quer roubar: filtrar, ordenar e pedir colunas e caminhos JSON pela API, contar linhas por um valor, colunas calculadas,
      nomes com {fatura} para o motor de seguimentos os preencher, e adivinhar o texto escondido com gravações repetidas.
   3. Gravar: o técnico não escreve nas tabelas; o que ele manda num campo de dinheiro não conta; gravar o que leu não muda nada;
      o que ele muda entra e o resto fica igual, campo a campo (materiais que mudam de linha, relatório desbloqueado, histórico
      escondido pela ordem, relatórios de antes sem id, próxima ação da cobrança); aceitar uma opção dá o valor certo.
   4. O escritório e o Admin gravam e leem como antes.
   5. O ficheiro corre duas vezes, depois de papeis.sql e apagar.sql volta a fechar, e o bloco «VOLTAR» repõe as regras de antes.
   6. Ler 500 pedidos como técnico demora menos de um segundo.
   Uso: node website/tests/registo-valores.mjs (ou website/tests/registo/correr.sh). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, bd, CONTAS, ANO, PED, REGISTO } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

const SQL = (f) => path.join(REGISTO, 'supabase', f);
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const j = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const como = (quem, q) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: CONTAS[quem].email })}'; ${q}; commit;`);
const ler = async (quem, consulta) => JSON.parse((await como(quem, `select coalesce(json_agg(t), '[]'::json) from (${consulta}) t`)).trim() || '[]');
const tenta = async (quem, q) => { try { return { v: (await como(quem, q)).trim() }; } catch (e) { return { erro: e.code, msg: e.message, det: e.details }; } };
const inteiro = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = ${lit(id)}`))[0];
const doTec = async (id) => (await ler('tecnico', `select dados, versao from public.v_pedidos where id = ${lit(id)}`))[0];
const guarda = (quem, id, dados, versao, evento) => tenta(quem, `select public.guardar_pedido(${lit(id)}, ${j(dados)}, ${versao}, ${evento == null ? 'null' : lit(evento)})`);
const ord = (v) => (Array.isArray(v) ? v.map(ord) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = ord(v[k]); return o; }, {}) : v);
const igual = (a, b) => JSON.stringify(ord(a)) === JSON.stringify(ord(b));
// Os caminhos onde dois documentos são diferentes («folha.linhas.0.custo»).
function difere(a, b, c = '') {
  if (igual(a, b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b))
    return [...new Set(Object.keys(a).concat(Object.keys(b)))].flatMap((k) => difere(a[k], b[k], c ? `${c}.${k}` : k));
  return [c];
}
const copia = (o) => JSON.parse(JSON.stringify(o));
let marcaT = Date.now();
const parte = (n) => { if (process.env.MDM_TEMPOS) console.log(`TEMPO ${n}: ${((Date.now() - marcaT) / 1000).toFixed(1)} s`); marcaT = Date.now(); };

// ---------- Os valores inventados: 7001.01, 7002.02, 7003.03... cada um usado uma vez ----------
const usados = [];
const v = (onde) => { const k = usados.length + 1; const n = Number((7000 + k + k / 100).toFixed(2)); usados.push({ onde, n }); return n; };
const eur = (n, sep = ' ') => `${n.toFixed(2).replace('.', ',').replace(/^(\d)(\d{3})/, `$1${sep}$2`)}${sep}€`;
const teur = (onde, sep) => eur(v(onde), sep);
// O número escrito de qualquer maneira: 7001.01, 7001,01, 7 001,01, 7.001,01, 7,001.01, 700101 (cêntimos).
const reDe = (n) => { const [a, b] = n.toFixed(2).split('.'); return new RegExp(`(?<!\\d)${a[0]}[ .,\\u00a0\\u202f]?${a.slice(1)}[.,]?${b.replace(/0$/, '0?')}(?!\\d)`); };
const FATURACAO = [/TESTE\/900/, /2025-03-17/, /17\/03\/2025/, /2025-04-19/, /19\/04\/2025/, /2025-05-21/, /segredo-da-faturacao/, /Cobrança em atraso/, /Aguardar o pagamento/, /\(Pago\)/, /"Pago"/, /hash-do-pdf/];
// As frações de segundo de uma hora («04:05:50.700321») parecem um valor inventado, conforme a hora a que a base nasceu: saem antes de
// procurar. O dia e a hora ficam, porque a data de uma fatura também se procura.
const FRACAO = '(\\d\\d:\\d\\d:\\d\\d)\\.\\d+', semFracao = (t) => String(t).replace(new RegExp(FRACAO, 'g'), '$1');
const fugas = (texto) => { const t = semFracao(texto); return usados.filter((x) => reDe(x.n).test(t)).map((x) => `${x.onde} (${x.n})`).concat(FATURACAO.filter((r) => r.test(t)).map(String)); };

const P1 = PED(1), P3 = PED(3), P4 = PED(4), P5 = PED(5), P6 = PED(6), P8 = PED(8), P9 = PED(9);
const EM = (n) => `2026-0${n}-10T09:00:00.000Z`;
const linhasOrc = (onde) => [{ ref: 'A1', desc: 'Aparelho inventado', qtd: 1, un: 'un', preco: v(onde + ' linha 1'), iva: 23 }, { ref: '', desc: 'Suporte inventado', qtd: 2, un: 'un', preco: v(onde + ' linha 2'), iva: 23 }];
const material = (desc, qtd, onde) => ({ desc, adq: true, stk: false, cli: false, qtd, vun: onde ? eur(v(onde + ' vun')).replace(' €', '') : '', vtot: onde ? eur(v(onde + ' vtot')).replace(' €', '') : '' });
const relatorio = (id, onde, extra) => ({ id, grupo: id, num: `160/${ANO}`, pag: '1', de: '1', dataInicio: '2026-05-10', tecResp: 'Técnico Teste', tipo: { contrato: true },
  linhas: [{ desc: 'Montagem', tec: 'Técnico Teste', data: '2026-05-10', ini: '09:00', fim: '11:00' }], materiais: [material('Tubo de cobre', '3', onde), material('Cabo', '5', onde), material('Fita', '1', null), material('', '', null)],
  obs: ['Tudo a funcionar', '', ''], concluidaSim: true, assTec: 'data:image/png;base64,QUJDREVGRw==', assCli: '', guardadoEm: EM(5), ...extra });

async function semente() {
  const folha = { num: `160/${ANO}`, numProv: false, estado: 'faturada', fatura: 'FT TESTE/9002', emissao: '2026-05-02', cliente: 'Condomínio Fictício Delta', morada: 'Rua Inventada 4', refInterna: P4, pedidoPor: 'Contacto 4',
    local: 'Lisboa', instalacao: '', pat: 'PAT1', orcamento: `ORC0002_${ANO}`, dataExecucao: '2026-05-10', trabalhos: `Montar o aparelho inventado\n- Tubo novo (custa ${teur('folha trabalhos')})`, observacoes: `Levar escadote, ${teur('folha observações')} + IVA`,
    executante: 'Técnico Teste', tipo: 'outros', tipoOutro: 'x', taxaDeslocacao: true, marcacao: 9, guardadaEm: EM(5), garantiaSemCobranca: false, totais: { mo: v('folha totais') },
    linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 3, custo: v('folha custo'), venda: v('folha venda') }, { g: 'mat', ref: 'M1', desc: `Material inventado (${teur('folha descrição')})`, qtd: 2, custo: v('folha custo 2'), venda: null }],
    totalCustos: v('folha totalCustos'), totalDebito: v('folha totalDebito') };
  const opcoes = (onde) => [{ k: 'A', titulo: 'Gama económica', marca: 'Midea', linhas: linhasOrc(onde + ' A'), motor: { id: 'm1', alvo: v(onde + ' motor'), extraMO: [{ desc: 'x', custo: v(onde + ' extraMO') }] }, o68txt: `Total ${teur(onde + ' o68')}` },
    { k: 'B', titulo: 'Gama superior', marca: 'Daikin', linhas: linhasOrc(onde + ' B') }];
  const conteudo = (onde) => ({ titulo: 'Orçamento', recomendada: 'A', cliente: { nome: 'Condomínio Fictício Delta', nif: '123456789', tipo: 'empresa' }, autoliquidacao: false, opcoes: opcoes(onde), comuns: [{ desc: 'Deslocação', qtd: 1, un: 'un', preco: v(onde + ' comum'), iva: 23 }], notas: [`Sinal de ${teur(onde + ' notas')}`], condicoes: [`Pagar ${teur(onde + ' condições')} no início`] });
  const orcamento = { v: 4, num: `ORC0002_${ANO}`, rev: 2, revBase: 0, data: '2026-04-20', emitidoEm: EM(4), emitidoPor: 'Escritório Teste', hash: 'hash-do-pdf', enviadoRev: 2, enviadoEm: '2026-04-21', titulo: 'Orçamento', validadeDias: 30, recomendada: 'A',
    cliente: { nome: 'Condomínio Fictício Delta', tipo: 'empresa' }, divisoes: [{ tipo: 'Sala', area: 20 }], pagamento: `50% (${teur('orçamento pagamento')})`, inclui: `Desconto de ${teur('orçamento inclui')}`, ...conteudo('orçamento'),
    aceite: { rev: 2, k: 'A', titulo: 'Gama económica', marca: 'Midea', base: Math.round(v('aceite base em cêntimos') * 100), unico: true },
    ultimoPdf: { rev: 2, data: '2026-04-20', emitidoEm: EM(4), conteudo: conteudo('PDF 2') }, anteriores: [{ rev: 1, data: '2026-04-10', emitidoEm: EM(4), conteudo: conteudo('PDF 1') }] };
  const nota = (em, texto, por) => ({ em, texto, por: por || 'Escritório Teste' });
  const faturacao = () => ({ valor: v('valor'), valorFatura: v('valorFatura'), faturaIva: 23, faturaTotal: v('total da fatura com IVA'), fatura: 'FT TESTE/9001', dataFatura: '2025-03-17', dataPagamento: null, adiantamento: true, probabilidade: 73, garantiaSemCobranca: false });
  const p4 = { ...faturacao(), estado: 'em_execucao', dataPagamento: '2025-04-19', cobrancaEscalada: '2025-05-21', prioridadeAntesCobranca: 'P2', folha, orcamento, obra: { equipa: 'Técnico Teste', adjudicadoEm: '2026-04-25' },
    ris: [relatorio('riX1', 'relatório', { assinados: [{ assinadoEm: EM(4), nome: 'Contacto 4', desbloqueadoEm: EM(5), por: 'Técnico Teste', ri: relatorio('riX1', 'relatório assinado') }], pdf: { caminho: `${P4}/x.pdf`, por: 'Escritório Teste', de: EM(5) } }), relatorio('riX2', 'segundo relatório')],
    proximaAcao: `Ligar ao cliente por causa dos ${teur('próxima ação')} do sinal`,
    historico: [nota(EM(1), 'Pedido de teste registado'), nota(EM(2), `Orçamento ORC0002_${ANO} emitido (rev. 1, 1 opção: ${teur('histórico, parênteses')} s/IVA)`), nota(EM(3), `Valor: ${teur('histórico, antes', '\u00a0')} → ${teur('histórico, depois', '\u00a0')}`),
      nota(EM(4), `Folha de obra 160/${ANO} atualizada (${teur('histórico, folha')} a debitar)`), nota(EM(5), 'Visita feita, tudo bem', 'Técnico Teste'), nota(EM(6), 'Enviar Pagamento 1/3 por WhatsApp'), nota(EM(7), 'Próxima ação: Responder no WhatsApp (hoje); antes: Cobrança em atraso: fatura FT TESTE/9001 com 70 dias', 'whatsapp'), nota(EM(8), 'Próxima ação: Aguardar o pagamento; passa à gerência a 01/02 (Escritório Teste, 01/02)')],
    // O que já estava fechado quando o pedido reabriu: a folha, a fatura e o pagamento de então.
    fechosAnteriores: [{ guardadoEm: EM(3), por: 'Escritório Teste', dataFecho: '2025-04-19', motivo: 'Pago', ris: ['riX1'], fatura: 'FT TESTE/9006', dataFatura: '2025-03-17', valorFatura: v('fecho anterior, fatura'), faturaTotal: v('fecho anterior, com IVA'), dataPagamento: '2025-04-19',
      aceite: { dataAceite: '2025-03-01', num: `ORC0002_${ANO}`, valor: v('fecho anterior, orçamento') },
      folha: { num: `150/${ANO}`, estado: 'faturada', fatura: 'FT TESTE/9006', trabalhos: `Trabalho de antes (${teur('fecho anterior, trabalhos')})`, linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 2, custo: v('fecho anterior, custo'), venda: v('fecho anterior, venda') }], totalCustos: v('fecho anterior, total de custos'), totalDebito: v('fecho anterior, débito') } }],
    // Um sítio que ainda não existe: um campo de dinheiro dentro de qualquer coisa que alguém junte ao pedido.
    coisaNova: { dentro: [{ nome: 'peça', custo: v('campo novo, custo') }, { id: 'z', margem: v('campo novo, margem'), nota: 'fica' }], total: 1 } };
  await bd.sql(`update public.pedidos set dados = dados || ${j(p4)} where id = ${lit(P4)};`);
  // O orçamento enviado (sequência C) e as faturas por pagar (D): os rascunhos escreve-os o motor.
  await bd.sql(`update public.pedidos set dados = dados || ${j({ valor: v('valor do orçamento enviado'), dataEnvio: '2026-01-05', esperaMotivo: 'decisao' })} where id = ${lit(P3)};
    update public.pedidos set dados = dados || ${j({ ...faturacao(), estado: 'faturado', prioridade: 'P2', entrouNoEstado: '2025-03-20T09:00:00.000Z' })} where id = ${lit(P5)};
    insert into public.pedidos (id, dados) select '${P8}', dados || ${j({ cliente: 'Cliente Fictício Oito', valorFatura: v('fatura do lembrete'), faturaTotal: v('fatura do lembrete, com IVA'), entrouNoEstado: '2025-03-22T09:00:00.000Z', fatura: 'FT TESTE/9003' })} from public.pedidos where id = ${lit(P5)};
    update public.seguimentos set ancora = '2025-03-17', devido_em = '2025-03-17' where sequencia = 'D' and numero = 0;`);
  // O lembrete de um dos faturados fica por enviar; o outro já passou à gerência.
  await bd.sql(`update public.pedidos set dados = dados || '{"dataFatura": null}' where id = ${lit(P8)};
    update public.seguimentos set ancora = current_date - 31, devido_em = current_date - 31 where pedido_id = ${lit(P8)} and sequencia = 'D' and numero = 0; select public.seg_diario(current_date);
    update public.pedidos set dados = dados || '{"dataFatura": "2025-03-17"}' where id = ${lit(P8)};`);
  await bd.sql(`update public.pedidos set dados = dados || ${j({ ...faturacao(), dataPagamento: '2025-04-19', dataFecho: '2025-04-19', motivo: 'Pago', folha: { ...folha, totalDebito: v('folha paga') },
    historico: [nota(EM(6), 'Faturado, à espera do pagamento → Resolvido (Pago)')] })} where id = ${lit(P6)};`);
  // Uma ficha do cliente com o valor do contrato, e as fichas de antes, em config.
  await bd.sql(`update public.clientes set dados = dados || ${j({ contrato: { tipo: 'preventiva', periodicidade: 6, inicio: '2026-01-01', valor: v('contrato na ficha') }, notas: 'Portaria até às 18h', equipamentos: [{ id: 'eq1', marca: 'Marca Inventada', modelo: 'X1' }],
    historico: [{ em: EM(1), texto: `Valor anual: ${teur('histórico da ficha')}`, por: 'x' }, { em: EM(2), texto: 'Ficha: Telefone', por: 'x' }] })} where id = 'cliente ficticio alfa';
    insert into public.config (chave, valor) values ('clientes', ${j({ 'cliente antigo': { nome: 'Cliente Antigo', contrato: { tipo: 'completo', valor: v('contrato em config') } } })}), ('orcamento', ${j({ iva: 23, itens: [{ ref: 'T1', desc: 'x', preco: v('tabela de preços') }] })}),
      ('orcamento_motor', ${j({ CONFIG: { margemMaterial: v('motor') } })}), ('tarifas', ${j({ mo: [['Hora_Técnico', 'Técnico', v('tarifa')]], ultimaFolha: 159 })}), ('tabela_nova', ${j({ linhas: [{ nome: 'x', precos: [v('chave nova em config')] }] })})
      on conflict (chave) do update set valor = excluded.valor;
    update public.config set valor = ${j({ anual: v('objetivo anual'), mensal: {} })} where chave = 'objetivos';
    update public.config set atualizado = date_trunc('second', now()) + case when chave = 'agenda' then interval '0.700101 s' else interval '0.700321 s' end;
    update public.faturacao set dados = jsonb_set(dados, '{docs,0}', (dados #> '{docs,0}') || ${j({ n: 'FT TESTE/9004', liquido: v('SAF-T líquido'), bruto: v('SAF-T bruto') })});
    insert into public.orcamento_calculo (pedido_id, dados) values (${lit(P4)}, ${j({ motores: { m1: { extraMat: [{ desc: 'x', custo: v('cálculo privado') }] } } })});
    insert into public.faturacao_ligacao (id, access_token, refresh_token) values (1, 'segredo-da-faturacao', 'segredo-da-faturacao');
    insert into public.faturacao_pedidos (chave, acao, resultado) values ('c1', 'faturar', ${j({ numero: 'FT TESTE/9005', total: v('documento do TOConline') })});
    insert into public.mensagens_whatsapp (id_mensagem, pedido_id, telefone, tipo, texto, quando) values ('m1', ${lit(P4)}, '900000004', 'texto', ${lit(`Já paguei os ${teur('mensagem do cliente')}`)}, now());
    insert into public.eventos (pedido_id, por, texto, estado) values (${lit(P4)}, 'x', ${lit(`Folha de obra atualizada (${teur('evento')} a debitar), fatura FT TESTE/9001`)}, 'em_execucao');
    insert into public.contratos (id, cliente_id, dados) values ('CT1', 'cliente ficticio alfa', ${j({ inicio: `${ANO}-01-01`, visitasAno: 2, renovaAnual: true, nota: `Combinado por ${teur('nota do contrato')}` })});`);
  await como('escritorio', `select public.contrato_gerar('CT1', ${ANO}, '${ANO}-01-01')`);
  // Um primeiro contacto (sequência A) onde o escritório escreveu um preço, e marcações para a agenda ter linhas.
  await bd.sql(`update public.seguimentos set rascunho = ${lit(`Olá, a visita custa ${teur('rascunho A à mão')}`)} where pedido_id = ${lit(P1)} and sequencia = 'A';
    insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, zona) select x.p, x.t, array[t.id], now() + x.d, now() + x.d + interval '1 hour', 'marcada', 'Lisboa'
      from public.tecnicos t cross join (values (${lit(P4)}, 'instalacao', interval '1 day'), (${lit(P5)}, 'visita', interval '2 days'), (${lit(P6)}, 'visita', interval '3 days')) x(p, t, d) where t.nome = 'Técnico Teste';`);
}

// Tudo o que uma sessão lê, pelo catálogo: {nome: texto}. As tabelas e vistas de qualquer esquema onde authenticated entra.
const CATALOGO = `select c.oid, format('%I.%I', n.nspname, c.relname) as nome, c.relkind::text as tipo from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'v', 'm', 'p', 'f') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', 'prova') and has_schema_privilege('authenticated', n.oid, 'usage')
    and (has_table_privilege('authenticated', c.oid, 'select') or has_any_column_privilege('authenticated', c.oid, 'select')) order by 2`;
async function leTudo(quem) {
  const out = {};
  for (const r of await bd.json(CATALOGO)) out[r.nome] = JSON.stringify(await ler(quem, `select * from ${r.nome}`));
  return out;
}
// Todas as funções que a sessão pode correr, também pelo catálogo, com argumentos a sério: cada pedido, cada seguimento, cada
// marcação. O que cada chamada faz desfaz-se logo a seguir; guarda-se o que devolveu ou o erro inteiro (com os pormenores).
async function correTudo(quem) {
  const fs = await bd.json(`select p.oid::regprocedure::text as nome, format('%I.%I', n.nspname, p.proname) as f, p.prokind::text as especie,
      (select coalesce(json_agg(json_build_object('n', coalesce(p.proargnames[i], ''), 't', format_type(p.proargtypes[i - 1], null)) order by i), '[]'::json) from generate_series(1, p.pronargs) i) as args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname not in ('pg_catalog', 'information_schema', 'extensions', 'prova') and p.prorettype <> 'trigger'::regtype
      and has_schema_privilege('authenticated', n.oid, 'usage') and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
  const peds = await bd.json('select id from public.pedidos order by id'), segs = await bd.json('select id from public.seguimentos order by id'), marcs = await bd.json('select id from public.marcacoes order by id');
  const tec = (await bd.json(`select id from public.tecnicos limit 1`))[0].id, ical = (await bd.json('select ical_token from public.tecnicos limit 1'))[0].ical_token;
  const chamadas = [], semArgumento = [];
  for (const f of fs) {
    const alvos = f.args.some((a) => a.t === 'bigint') ? segs.concat(marcs).map((x) => x.id) : [null];
    for (const p of f.args.length ? peds : [peds[0]]) for (const b of alvos) {
      if (b !== null && p !== peds[0]) continue;
      let falta = false;
      const val = (a) => {
        if (/token/.test(a.n)) return lit(ical);
        switch (a.t) {
          case 'text': return /canal/.test(a.n) ? `'telefone'` : /estado/.test(a.n) ? `'marcada'` : /tipo/.test(a.n) ? `'visita'` : lit(p.id);
          case 'jsonb': return `(select x.dados from public.v_pedidos x where x.id = ${lit(p.id)})`;
          case 'integer': return /versao/.test(a.n) ? `(select x.versao from public.v_pedidos x where x.id = ${lit(p.id)})` : /ano/.test(a.n) ? String(ANO) : '3';
          case 'bigint': return String(b);
          case 'numeric': return '1';
          case 'boolean': return 'true';
          case 'date': return 'current_date';
          case 'timestamp with time zone': return 'now()';
          case 'uuid': return `${lit(tec)}::uuid`;
          case 'uuid[]': return `array[${lit(tec)}]::uuid[]`;
          case 'text[]': return `array[${peds.map((x) => lit(x.id)).join(',')}]::text[]`;
          case 'integer[]': return `'{1,2}'::int[]`;
          default: falta = true; return `null::${a.t}`;
        }
      };
      const args = f.args.map(val).join(', ');
      if (falta) semArgumento.push(f.nome);
      chamadas.push({ nome: f.nome, q: `select * from ${f.f}(${args})` });
    }
  }
  const res = await ler(quem, chamadas.map((c, i) => `select ${i} as i, prova.chama(${lit(c.q)}) as r`).join(' union all '));
  return { fs, semArgumento, res: res.map((x) => ({ nome: chamadas[x.i].nome, q: chamadas[x.i].q, r: x.r })) };
}

try {
  await prepara('registo-valores');

  // ---------- 0. Os textos, na página e na base de dados ----------
  {
    const html = readFileSync(path.join(REGISTO, 'index.html'), 'utf8');
    const bloco = (ini, fimB) => { const a = html.indexOf(ini), b = html.indexOf(fimB, a); if (a < 0 || b < 0) throw new Error(`0: não encontro na página: ${ini}`); return html.slice(a, b + fimB.length); };
    const pagina = new Function('souTecnico', `${bloco('function histTexto(t)', '}\n')}
      ${bloco('const semValores = t =>', "/\\s+·\\s*$/, '');")} ${bloco('const COBRANCA_TXT = ', '/;\n')} ${bloco('const acaoTxt = t =>', '};\n')} ${bloco('const histVisivel = lista =>', '(lista || []);\n')}
      return {histTexto, semValores, acaoTxt, histVisivel};`)(() => true);
    const nb = '\u00a0', fino = '\u202f';
    const textos = ['', 'Sem nada', 'Custa 500 €', `Custa 1${nb}250,50${nb}€ + IVA`, `Custa 1${fino}250,50${fino}€ s/IVA`, 'no valor de 1 000,00 € + IVA. Conseguiu ver?', 'Orçamento (rev. 1, 1 opção: 2 500,00 € s/IVA)', 'Folha 1/2026 atualizada (200,00 € a debitar); número igual',
      'Valor: 100 € → 200 €', '12,5 k€ de total', 'Total -30,00 € com IVA', 'Passou a Faturado · 300 €', 'Fica assim · ', '€ sozinho', 'de 10 a 20 €', '(a (b 5 €) c)', '1.250,00 € sem IVA e 3 c/ IVA', 'Aceite · 1 opção: 5 €c/IVA', 'Linha 1\n500 €\nLinha 2', 'Resolvido (Pago)', 'Resolvido  (Pago) (Pago) fim', `x${nb}(Pago)`,
      'Cobrança em atraso: fatura FT 1/2026 com 70 dias', 'Próxima ação: Cobrança em atraso (x, 01/01)', 'Aguardar o pagamento; passa à gerência a 01/02', 'Próxima ação: Ligar → Aguardar o pagamento (desfeito)', 'Enviar Pagamento 1/3 por WhatsApp', 'Pagamento: fatura emitida', 'Pagamento 2/3: enviado', 'éPagamento 1/3', 'xPagamento 1/3', 'O Pagamento 1 de 3', 'Pagamento combinado',
      'Próxima ação: Responder no WhatsApp (hoje); antes: Cobrança em atraso: fatura FT 1/2026', 'Próxima ação: Com o escritório (Ana, 01/02)', 'Próxima ação: Com o escritório → Ligar', 'Com o escritório', 'Emitir a fatura e registar o número', 'Emitir a fatura de 300 €', 'Próxima ação: Emitir a fatura e registar o número (Ana, 01/02)', 'Falta Emitir a fatura', 'Ligar: proposta de 1 500 € + IVA', '700 € de sinal', 'Mudou\t(300 €)\tja', '1 2 3 €', '1  000   €', 'a, 5 €, b', '5€+IVA', '5 € + IVA + 6 €'];
    const bdTextos = await bd.json(textos.map((t, i) => `select ${i} as i, public.val_texto(t) as texto, public.val_nota(t) as nota, public.val_acao(t) as acao, public.val_cobranca(t) as cobranca from (select ${lit(t)}::text as t) x`).join(' union all ') + ' order by i');
    for (const [i, t] of textos.entries()) {
      const b = bdTextos[i], p = { texto: pagina.semValores(t), nota: pagina.histTexto(t), acao: pagina.acaoTxt(t), cobranca: pagina.histVisivel([{ texto: t }]).length === 0 };
      ok(b.texto === p.texto && b.nota === p.nota && b.acao === p.acao && b.cobranca === p.cobranca, `0: a página e a base de dados tratam o texto da mesma maneira: ${JSON.stringify(t)}`, { base: b, pagina: p });
    }
    ok(['Emitir a fatura e registar o número', 'Emitir a fatura de 300 €'].every((t) => pagina.acaoTxt(t) === 'Com o escritório' && bdTextos[textos.indexOf(t)].acao === 'Com o escritório'), '0: «Emitir a fatura e registar o número» é «Com o escritório» para o técnico, nos dois lados');
    const hist = textos.map((t, i) => ({ em: String(i), texto: t })).concat([{ em: 'x' }]);
    const b = (await bd.json(`select public.val_hist(${j(hist)}) as h`))[0].h, p = pagina.histVisivel(hist).map((x) => (x.texto === undefined ? x : { ...x, texto: pagina.histTexto(x.texto) }));
    ok(igual(b, p), '0: o histórico inteiro sai igual da página e da base de dados', difere(b, p));
    ok(textos.filter((t) => pagina.semValores(t).includes('€')).length <= 2, '0: os textos de prova têm valores que as regras tiram');
  }

  parte('até 1');
  // ---------- 1. A prova principal ----------
  await semente();
  await bd.sql(`create schema prova; grant usage on schema prova to authenticated;
    create function prova.chama(q text) returns text language plpgsql as $f$
    declare r text; m text; d text; h text;
    begin
      begin
        execute 'select coalesce(string_agg(to_jsonb(t)::text, E''\\n''), '''') from (' || q || ') t' into r;
        raise exception 'desfaz';
      exception when others then
        get stacked diagnostics m = message_text, d = pg_exception_detail, h = pg_exception_hint;
        return coalesce(r, '') || case when m = 'desfaz' then '' else ' ERRO ' || m || ' ' || coalesce(d, '') || ' ' || coalesce(h, '') end;
      end;
    end $f$;`);
  const inicio = {};
  for (const p of await bd.json('select id, dados from public.pedidos')) inicio[p.id] = p.dados;
  {
    const T = await leTudo('tecnico'), E = await leTudo('escritorio'), A = await leTudo('chefe');
    ok(Object.keys(T).length > 40 && T['public.v_pedidos'] && T['public.pedidos_sinal'] && T['storage.objects'], '1: o catálogo dá todas as tabelas e vistas', Object.keys(T).length);
    for (const [nome, txt] of Object.entries(T)) ok(fugas(txt).length === 0, `1: o técnico não lê nenhum valor em ${nome}`, fugas(txt).slice(0, 12));
    const soServidor = /TOConline/;
    for (const [quem, X] of [['o escritório', E], ['o Admin', A]]) {
      const junto = Object.values(X).join('\n'), faltam = usados.filter((x) => !soServidor.test(x.onde) && !reDe(x.n).test(junto)).map((x) => x.onde);
      ok(faltam.length === 0 && usados.length > 60, `1: ${quem} lê cada um dos ${usados.length} valores (a prova não é vazia)`, faltam);
    }
    { const txt = Object.values(E).join('\n'), f = FATURACAO.filter((r) => !/segredo|04\\\/2025/.test(String(r)) && !r.test(txt)).map(String); ok(f.length === 0, '1: e os números, as datas e as ações da cobrança', f); }
    // O técnico continua a ter o trabalho dele.
    const n = (await bd.json('select count(*)::int as n from public.pedidos'))[0].n;
    ok(JSON.parse(T['public.v_pedidos']).length === n && JSON.parse(T['public.pedidos']).length === 0, '1: o técnico lê todos os pedidos pela vista e nenhum pela tabela', n);
    ok(JSON.parse(T['public.v_clientes']).length === 1 && JSON.parse(T['public.clientes']).length === 0, '1: e as fichas de cliente');
    for (const vista of ['v_agenda', 'v_agenda_conflitos', 'v_por_marcar']) ok(igual(JSON.parse(T['public.' + vista]), JSON.parse(E['public.' + vista])), `1: ${vista} dá ao técnico o mesmo que ao escritório`);
    ok(JSON.parse(T['public.v_agenda']).length === 3, '1: as três marcações da agenda', T['public.v_agenda']);
    const segT = JSON.parse(T['public.seguimentos']);
    ok(segT.length > 0 && segT.every((x) => ['A', 'B'].includes(x.sequencia)) && !segT.some((x) => x.pedido_id === P1), '1: dos seguimentos, só o primeiro contacto e a informação em falta, sem o que leva um preço', segT.map((x) => [x.pedido_id, x.sequencia]));
    ok(JSON.parse(E['public.seguimentos']).some((x) => x.sequencia === 'D' && /TESTE\/9003/.test(x.rascunho || '')), '1: o rascunho da cobrança existe (o escritório lê-o)');
    ok(JSON.parse(T['public.config']).some((x) => x.chave === 'agenda') && !JSON.parse(T['public.config']).some((x) => ['clientes', 'tabela_nova', 'tarifas', 'orcamento'].includes(x.chave)), '1: da configuração, só as chaves sem dinheiro');

    const F = await correTudo('tecnico');
    const nomes = F.fs.map((f) => f.nome);
    ok(F.semArgumento.length === 0, '1: todas as funções foram chamadas com argumentos a sério', F.semArgumento);
    ok(F.fs.length > 50 && ['guardar_pedido', 'seg_enviar', 'agenda_sugerir', 'agenda_ical', 'seg_proximo', 'sem_valores'].every((f) => nomes.some((x) => x.startsWith(f + '('))), '1: o catálogo dá todas as funções que o técnico corre', nomes.length);
    const mas = F.res.filter((x) => fugas(x.r).length);
    ok(mas.length === 0, '1: nenhuma função devolve um valor ao técnico, nem no erro', mas.slice(0, 5).map((x) => [x.q, x.r.slice(0, 300)]));
    ok(F.res.some((x) => x.nome.startsWith('agenda_sugerir') && /inicio/.test(x.r)), '1: a sugestão de horas continua a funcionar para o técnico');
    ok(F.res.some((x) => x.nome.startsWith('seg_enviar') && /acao/.test(x.r)) && F.res.some((x) => x.nome.startsWith('seg_enviar') && /é do escritório/.test(x.r)), '1: o técnico envia o primeiro contacto e não a cobrança', F.res.filter((x) => x.nome.startsWith('seg_enviar')).map((x) => x.r));
    const intruso = await leTudo('intruso');
    ok(Object.entries(intruso).every(([, t]) => !/Fictíci|PED0/i.test(t)), '1: quem tem sessão e não é da equipa não lê nada', Object.entries(intruso).filter(([, t]) => /Fictíci|PED0/i.test(t)).map(([k]) => k));
  }

  parte('até 2');
  // ---------- 2. Quem quer roubar ----------
  {
    // Um filtro por qualquer coluna de qualquer tabela ou vista: nenhuma linha se deixa encontrar por um valor.
    const padrao = '7[ .,\u00a0\u202f]?0[0-9]{2}[.,]?[0-9]{2}|TESTE/900|2025-0[345]-(17|19|21)|(17|19|21)/0[345]/2025', campos = (await bd.json('select unnest(public.val_campos()) as c')).map((x) => x.c);
    const cols = await bd.json(`select format('%I.%I', n.nspname, c.relname) as rel, quote_ident(a.attname) as col, format_type(a.atttypid, null) as tipo from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      where c.oid in (select oid from (${CATALOGO}) k) and a.attnum > 0 and not a.attisdropped`)
      // O endereço secreto do calendário é ao acaso e dá de vez em quando um «701234»; a parte 1 já procurou nele os valores exatos.
      .then((xs) => xs.filter((x) => x.col !== 'ical_token'));
    const semF = (col) => `regexp_replace((${col})::text, ${lit(FRACAO)}, '\\1', 'g')`; // sem as frações de segundo, como em fugas()
    // Um filtro por coluna nas que têm documentos e textos; nas outras contam-se todas as colunas numa só passagem.
    const alvo = /\.(v_)?(pedidos|clientes|pedidos_leve|seguimentos|eventos|config)$/;
    const cont = await ler('tecnico', cols.filter((x) => alvo.test(x.rel)).map((x) => `select ${lit(x.rel + '.' + x.col)} as onde, count(*)::int as n from ${x.rel} where ${semF(x.col)} ~ ${lit(padrao)}`).join(' union all '));
    for (const rel of new Set(cols.filter((x) => !alvo.test(x.rel)).map((x) => x.rel))) {
      const cs = cols.filter((x) => x.rel === rel);
      const r = (await ler('tecnico', `select ${cs.map((x, i) => `count(*) filter (where ${semF(x.col)} ~ ${lit(padrao)})::int as c${i}`).join(', ')} from ${rel}`))[0];
      cs.forEach((x, i) => cont.push({ onde: `${rel}.${x.col}`, n: r['c' + i] }));
    }
    ok(cont.length > 250 && cont.every((x) => x.n === 0), '2: nenhum filtro por uma coluna encontra um valor', cont.filter((x) => x.n));
    const json = cols.filter((x) => x.tipo === 'jsonb');
    const cont2 = await ler('tecnico', json.map((x) => `select ${lit(x.rel + '.' + x.col)} as onde, count(*)::int as n from ${x.rel} where ${campos.filter((c) => !['vun', 'vtot'].includes(c)).map((c) => `jsonb_path_exists(${x.col}, '$.**.${c}')`).join(' or ')} or jsonb_path_exists(${x.col}, '$.** ? (@.vun != "" || @.vtot != "")')`).join(' union all '));
    ok(json.length > 5 && cont2.every((x) => x.n === 0), '2: nem se nota se um pedido tem valor, fatura ou preço (o campo não vem)', cont2.filter((x) => x.n));
    parte('2, filtros');

    // Pela API, como o PostgREST a deixa usar.
    const ctx = await aparelho(); const page = await abre(ctx); await entra(page, CONTAS.tecnico);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome); await page.waitForLoadState('networkidle');
    const api = (metodo, caminho, corpo, prefer) => page.evaluate(async ({ metodo, caminho, corpo, prefer, host }) => {
      const s = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => /-auth-token$/.test(x))));
      const r = await fetch(`https://${host}${caminho}`, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, headers: { apikey: 'x', authorization: 'Bearer ' + s.access_token, 'content-type': 'application/json', prefer: prefer || 'return=representation' } });
      const t = await r.text(); let c = null; try { c = JSON.parse(t); } catch (e) { c = t; } return { status: r.status, corpo: c };
    }, { metodo, caminho, corpo, prefer, host: SUPABASE_HOST });
    for (const c of ['pedidos?select=dados->>valor', 'pedidos?select=id,fatura_num,fatura_valor,fatura_data,pagamento_data', 'pedidos?select=id&fatura_num=eq.FT TESTE/9001', 'pedidos?select=id&fatura_valor=gt.1', 'v_pedidos?select=id&dados->>valor=gt.0', 'v_pedidos?select=id&dados->>fatura=not.is.null',
      'v_pedidos?select=id&dados->>probabilidade=eq.73', 'v_pedidos_leve?select=id&dados->>valorFatura=not.is.null', 'v_clientes?select=id&dados->contrato->>valor=not.is.null', 'v_dias_pagamento?select=*', 'v_itens?select=id,valor', 'v_followups?select=id,valor', 'eventos?select=texto', 'mensagens_whatsapp?select=texto', 'seguimentos?select=id&sequencia=eq.D', 'seguimentos?select=id&rascunho=like.*€*',
      'config?select=valor&chave=in.(orcamento,tarifas,clientes,tabela_nova,orcamento_motor,objetivos)', 'orcamento_calculo?select=*', 'faturacao?select=*', 'contratos?select=*', 'v_contrato_visitas?select=*']) {
      const r = await api('GET', '/rest/v1/' + c);
      ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, `2: GET ${c} não devolve nada ao técnico`, r);
    }
    for (const c of ['v_pedidos?select=id,a:dados->folha->linhas->0->>custo,b:dados->orcamento->ultimoPdf->conteudo->opcoes->0->linhas,c:dados->ris->0->materiais->0->>vun,d:dados->>motivo&order=dados->>valor.desc', 'v_pedidos?select=*&order=dados->folha->>totalDebito', 'v_pedidos_leve?select=*']) {
      const r = await api('GET', '/rest/v1/' + c);
      ok(r.status === 200 && r.corpo.length === 7 && fugas(JSON.stringify(r.corpo)).length === 0, `2: GET ${c} não mostra valores`, [r.status, r.corpo.length, fugas(JSON.stringify(r.corpo))]);
    }
    const o1 = (await api('GET', '/rest/v1/v_pedidos?select=id&order=dados->>valor.desc,id')).corpo, o2 = (await api('GET', '/rest/v1/v_pedidos?select=id&order=dados->>valor.asc,id')).corpo;
    ok(igual(o1, o2), '2: ordenar pelo valor não diz qual é maior');

    // 3 (primeira parte). Escrever pela API.
    const antes = await bd.json('select id, dados, versao from public.pedidos order by id');
    for (const [m, c, corpo, prefer] of [['PATCH', `pedidos?id=eq.${P4}`, { dados: { valor: 1 } }], ['PATCH', 'pedidos?id=neq.x', { versao: 99 }], ['DELETE', `pedidos?id=eq.${P4}`], ['PATCH', 'clientes?id=neq.x', { dados: {} }], ['PATCH', 'seguimentos?id=gt.0', { rascunho: 'x' }], ['PATCH', 'eventos?id=gt.0', { texto: 'x' }], ['PATCH', 'v_pedidos?id=neq.x', { dados: {} }],
      ['POST', 'pedidos', { id: 'PED9999_2026', dados: { valor: 1 } }], ['POST', 'pedidos', { id: P4, dados: { valor: 1 } }, 'resolution=merge-duplicates,return=representation'], ['POST', 'clientes', { id: 'x', dados: {} }], ['POST', 'eventos', { pedido_id: P4, texto: 'x' }], ['POST', 'seguimentos', { pedido_id: P4, sequencia: 'A', numero: 9, devido_em: '2026-01-01' }], ['POST', 'pedidos_sinal', { id: 'x' }]]) {
      const r = await api(m, '/rest/v1/' + c, corpo, prefer);
      ok(r.status >= 400 || (Array.isArray(r.corpo) && r.corpo.length === 0), `3: ${m} ${c} do técnico não escreve`, r);
    }
    ok(igual(antes, await bd.json('select id, dados, versao from public.pedidos order by id')) && !(await bd.json(`select 1 from public.eventos where texto = 'x'`)).length, '3: e nada mudou nas tabelas');
    ok((await tenta('tecnico', `select public.apagar_pedido(${lit(P4)})`)).erro === '42501', '3: o técnico continua a não apagar pedidos');
    ok((await tenta('tecnico', `select public.repoe_valores('{}', '{}')`)).erro === '42501', '3: a função que repõe os valores está-lhe fechada');
    ok(ctx.erros.length === 0, '2: sem erros de JavaScript', ctx.erros);
    await ctx.close();

    parte('2, API');
    // O motor de seguimentos preenche {fatura} e {valor_fatura} nos rascunhos com os dados do pedido: um nome com essas chavetas
    // punha os valores num rascunho que o técnico lê.
    for (const ataque of ['{valor_fatura} {fatura} {data_fatura} {valor}', '{{fatura}}', '{fat{orc}ura}']) {
      // Reaberto pelo escritório com a fatura lá dentro: de faturado, o técnico já não o tira.
      await bd.sql(`update public.pedidos set dados = dados || '{"estado": "em_execucao"}' where id = ${lit(P5)}`);
      const d = await doTec(P5), novo = { ...d.dados, estado: 'novo', entrouNoEstado: new Date().toISOString(), contactoNome: ataque, cliente: ataque, num: '', falta: [ataque] };
      const r = await guarda('tecnico', P5, novo, d.versao);
      ok(Number(r.v) === d.versao + 1, '2: a gravação com chavetas entra', r);
      await bd.sql(`select public.seg_diario(current_date)`);
      const visto = JSON.stringify(await ler('tecnico', 'select * from public.seguimentos')) + JSON.stringify(await ler('tecnico', 'select * from public.v_seguimentos_hoje')) + JSON.stringify(await doTec(P5));
      ok(fugas(visto).length === 0 && /fat/.test(visto), `2: o nome «${ataque}» não traz os valores para um rascunho`, fugas(visto));
      await bd.sql(`update public.pedidos set dados = ${j(inicio[P5])}, versao = 1 where id = ${lit(P5)}; delete from public.seguimentos where pedido_id = ${lit(P5)} and sequencia = 'A'`);
    }
    // Adivinhar: a mesma resposta com o texto certo e com o errado, na versão certa e numa versão velha.
    {
      await bd.sql(`update public.pedidos set versao = versao + 5 where id = ${lit(P4)}`);
      const d = await doTec(P4), certo = inicio[P4].historico[1], certoC = inicio[P4].historico[5];
      const respostas = [];
      for (const [h, acao] of [[certo, inicio[P4].proximaAcao], [{ ...certo, texto: certo.texto.replace(/7 0\d\d/, '9 999') }, 'Ligar ao cliente por causa dos 1 € do sinal']]) {
        const doc = { ...copia(d.dados), proximaAcao: acao, valor: 1, historico: d.dados.historico.filter((x) => x.em !== h.em).concat([h]) };
        const velho = await tenta('tecnico', `select public.guardar_pedido(${lit(P4)}, ${j(doc)}, ${d.versao - 1}, null)`);
        respostas.push(velho);
      }
      ok(igual(respostas[0], respostas[1]) && respostas[0].v === String(d.versao), '2: a resposta de uma gravação repetida é igual com o texto certo e com o errado', respostas);
      const hs = [];
      for (const cc of [certoC, { ...certoC, texto: 'Enviar Pagamento 3/3 por email' }]) hs.push(await tenta('tecnico', `select public.guardar_pedido(${lit(P4)}, ${j({ ...copia(d.dados), historico: d.dados.historico.concat([cc]) })}, ${d.versao - 1}, null)`));
      ok(igual(hs[0], hs[1]), '2: também com uma nota da cobrança', hs);
      ok(igual((await inteiro(P4)).dados, inicio[P4]), '2: e nenhuma destas tentativas mudou o pedido');
    }
  }

  parte('até 3');
  // ---------- 3. Gravar ----------
  {
    for (const p of await bd.json('select id, dados from public.pedidos')) inicio[p.id] = p.dados; // o motor correu outra vez, acima
    // Gravar o que leu, sem mexer: fica tudo igual.
    for (const id of Object.keys(inicio)) {
      const d = await doTec(id), r = await guarda('tecnico', id, d.dados, d.versao, 'Gravou sem mudar nada');
      const f = await inteiro(id);
      ok(Number(r.v) === d.versao + 1 && igual(f.dados, inicio[id]), `3: ${id}: o técnico grava o que leu e o documento completo fica igual`, [r, difere(f.dados, inicio[id])]);
    }
    // Tudo o que ele mande num campo de dinheiro não conta: outros números, nulos, em branco ou em falta.
    const campos = (await bd.json('select unnest(public.val_campos()) as c')).map((x) => x.c);
    const estraga = (o, como) => { if (Array.isArray(o)) o.forEach((x) => estraga(x, como)); else if (o && typeof o === 'object') { Object.values(o).forEach((x) => estraga(x, como)); for (const c of campos) { if (como === undefined) delete o[c]; else o[c] = como; } } return o; };
    for (const [nome, com] of [['outros números', 1], ['nulos', null], ['em branco', ''], ['objetos', { valor: 5 }], ['nada', undefined]]) {
      const d = await doTec(P4), doc = estraga(copia(d.dados), com);
      if (com !== undefined) { doc.folha = { linhas: [{ desc: 'inventada', custo: 1, venda: 1 }], totalDebito: 1 }; doc.orcamento.opcoes = []; doc.orcamento.hash = 'x'; }
      await guarda('tecnico', P4, doc, d.versao);
      const f = await inteiro(P4), dif = difere(f.dados, inicio[P4]);
      // Um campo de dinheiro posto onde não havia nenhum: só fica o vazio que ele mandou, nunca um número.
      const novos = dif.filter((c) => { const x = c.split('.').reduce((o, k) => (o == null ? o : o[k]), f.dados); return x !== null && x !== ''; });
      ok(novos.length === 0, `3: campos de dinheiro enviados com ${nome} não mudam nada`, novos);
      await bd.sql(`update public.pedidos set dados = ${j(inicio[P4])} where id = ${lit(P4)}`);
    }
    // Um pedido novo do técnico nasce sem valores.
    let r = await guarda('tecnico', P9, { cliente: 'Cliente Fictício Nove', estado: 'novo', prioridade: 'P2', valor: 500, fatura: 'FT X', folha: { totalDebito: 5 }, orcamento: { opcoes: [] }, ris: [{ id: 'r1', materiais: [{ desc: 'Tubo', vun: '5', vtot: '5' }] }], extra: { c1: 'x', custo: 3 }, historico: [{ em: EM(1), texto: 'Pedido registado' }] }, 0, 'Pedido registado');
    let f = await inteiro(P9);
    ok(r.v === '1' && igual(f.dados, { cliente: 'Cliente Fictício Nove', estado: 'novo', prioridade: 'P2', ris: [{ id: 'r1', materiais: [{ desc: 'Tubo' }] }], extra: { c1: 'x' }, historico: [{ em: EM(1), texto: 'Pedido registado', por: 'Técnico Teste' }] }), '3: um pedido novo do técnico nasce sem os valores que ele lhe pôs', [r, f && f.dados]);
    r = await guarda('tecnico', P9, { cliente: 'Cliente Fictício Nove', estado: 'novo', prioridade: 'P2', valor: 500, ris: [{ id: 'r1', materiais: [{ desc: 'Tubo', vun: '5' }] }], extra: { c1: 'x' }, historico: [{ em: EM(1), texto: 'Pedido registado' }] }, 0, 'Pedido registado');
    ok(r.v === '1' && (await bd.json(`select count(*)::int as n from public.eventos where pedido_id = ${lit(P9)}`))[0].n === 1, '3: reenviado depois de a resposta se perder, não dá «número repetido»', r);
    r = await guarda('tecnico', P9, { cliente: 'Outro cliente', estado: 'novo' }, 0);
    ok(r.erro === '23505' && /duplicate key/.test(r.msg) && !/Nove/.test(JSON.stringify(r)), '3: outro pedido com o mesmo número continua a ser recusado', r);
    ok((await tenta('tecnico', `select public.guardar_pedido(${lit(P9)}, null, 1, null)`)).erro === '22023' && (await tenta('tecnico', `select public.guardar_pedido(${lit(P9)}, '[1]', 1, null)`)).erro === '22023', '3: um documento que não é um pedido é recusado, sem mostrar a linha');

    // O que ele muda entra, e só isso.
    const muda = async (id, faz, evento) => { const d = await doTec(id), a = await inteiro(id), doc = copia(d.dados); faz(doc); const res = await guarda('tecnico', id, doc, d.versao, evento); const b = await inteiro(id); return { res, a: a.dados, b: b.dados, dif: difere(a.dados, b.dados), visto: (await doTec(id)).dados }; };
    let x = await muda(P4, (d) => { d.notas = 'Nota do técnico'; d.descricao = 'Outra descrição'; d.obra = { ...d.obra, riNum: '160' }; d.estado = 'espera_fornecedor'; d.chegadas = { 9: EM(6) }; });
    ok(igual(x.dif.sort(), ['chegadas', 'descricao', 'estado', 'notas', 'obra.riNum'].sort()), '3: o que o técnico muda entra e mais nada', [x.res, x.dif]);
    // Histórico: a linha nova entra no fim e as escondidas ficam pela ordem.
    const nova = { em: new Date().toISOString(), texto: 'Cheguei ao cliente às 10:00', por: 'Técnico Teste' };
    x = await muda(P4, (d) => { d.historico = d.historico.slice(-60).concat([nova]); });
    ok(igual(x.b.historico, x.a.historico.concat([nova])) && x.dif.every((c) => c.startsWith('historico')), '3: no histórico, o escondido fica pela ordem e a linha nova entra no fim', x.dif);
    // Mais de 60 linhas: corta-se como na página, a partir do histórico inteiro.
    await bd.sql(`update public.pedidos set dados = jsonb_set(dados, '{historico}', (select jsonb_agg(jsonb_build_object('em', 'h' || n, 'texto', case when n % 3 = 0 then 'Pagamento 1/3: enviado' else 'Linha ' || n end) order by n) from generate_series(1, 70) n)) where id = ${lit(P4)}`);
    x = await muda(P4, (d) => { d.historico = d.historico.slice(-60).concat([nova]); });
    ok(x.b.historico.length === 61 && igual(x.b.historico, x.a.historico.slice(-60).concat([nova])), '3: com mais de 60 linhas ficam as últimas 60 do histórico inteiro e a nova', x.b.historico.length);
    await bd.sql(`update public.pedidos set dados = ${j(inicio[P4])} where id = ${lit(P4)}`);

    // A próxima ação da cobrança (P5 está em «Cobrança em atraso»): mudar só a data deixa-a, e a nota leva a ação verdadeira.
    const nota = { em: new Date().toISOString(), texto: 'Próxima ação: Com o escritório (Chefe Teste, 05/01)', por: 'Técnico Teste' };
    ok(/^Cobrança em atraso/.test(inicio[P5].proximaAcao) && (await doTec(P5)).dados.proximaAcao === 'Com o escritório', '3: a ação da cobrança chega ao técnico como «Com o escritório»', inicio[P5].proximaAcao);
    x = await muda(P5, (d) => { d.dataProximaAcao = '2027-01-05'; d.historico = d.historico.concat([nota]); }, nota.texto);
    ok(x.b.proximaAcao === inicio[P5].proximaAcao && x.b.dataProximaAcao === '2027-01-05' && x.b.historico.at(-1).texto === `Próxima ação: ${inicio[P5].proximaAcao} (Chefe Teste, 05/01)` && !JSON.stringify(x.visto.historico).includes(nota.em), '3: mudar só a data deixa a ação da cobrança, com a nota verdadeira escondida ao técnico', [x.dif, x.b.historico.at(-1)]);
    ok((await bd.json(`select texto from public.eventos where pedido_id = ${lit(P5)} order by id desc limit 1`))[0].texto === x.b.historico.at(-1).texto, '3: e o evento também');
    // A página dele ainda tem a nota antiga no ecrã: gravar outra vez não a repete.
    let d5 = x; x = await muda(P5, (d) => { d.historico = d.historico.concat([nota, { ...nota, em: 'z', texto: 'Contacto com o cliente' }]); });
    ok(x.b.historico.length === d5.b.historico.length + 1 && x.b.historico.at(-1).texto === 'Contacto com o cliente', '3: a nota já gravada não entra duas vezes', x.b.historico.slice(-3));
    x = await muda(P5, (d) => { d.proximaAcao = 'Ligar ao cliente'; d.dataProximaAcao = '2027-01-05'; }); // com a data, que ele não lê e a página lhe pede
    ok(x.b.proximaAcao === 'Ligar ao cliente' && x.dif.length === 1, '3: uma ação nova do técnico entra', x.dif);
    x = await muda(P4, (d) => { d.dataProximaAcao = '2027-01-06'; d.proximaAcao = d.proximaAcao.trim(); });
    ok(x.b.proximaAcao === inicio[P4].proximaAcao, '3: uma ação com um valor escondido não o perde quando ele muda só a data', x.b.proximaAcao);
    // Uma ação e um histórico completos, de uma fila antiga do aparelho: não repetem nem apagam nada.
    { const d = await inteiro(P4), res = await guarda('tecnico', P4, { ...copia(d.dados), notas: 'Da fila antiga', valor: 3 }, d.versao), b = await inteiro(P4);
      ok(Number(res.v) === d.versao + 1 && igual(difere(d.dados, b.dados), ['notas']), '3: um documento completo que estava na fila do aparelho entra sem repetir o histórico', [res, difere(d.dados, b.dados)]); }

    // O relatório: os preços ficam com o relatório e a linha certos.
    const mats = (d, k = 0) => d.ris[k].materiais;
    x = await muda(P4, (d) => { mats(d)[0].qtd = '4'; mats(d)[1].desc = 'Cabo mais grosso'; mats(d)[3] = { desc: 'Abraçadeira', adq: false, stk: true, cli: false, qtd: '9', vun: '', vtot: '' }; d.ris[0].obs[1] = 'Falta afinar'; });
    ok(igual(x.dif.sort(), ['ris.0.materiais.0.qtd', 'ris.0.materiais.1.desc', 'ris.0.materiais.3.adq', 'ris.0.materiais.3.desc', 'ris.0.materiais.3.qtd', 'ris.0.materiais.3.stk', 'ris.0.obs.1'].sort()), '3: mudar o relatório não mexe nos preços dos materiais', x.dif);
    const a0 = mats(x.b);
    x = await muda(P4, (d) => { const m = mats(d); d.ris[0].materiais = [m[1], m[3], m[0]]; });
    let m0 = mats(x.b);
    ok(m0.length === 3 && m0[0].desc === a0[1].desc && m0[0].vun === a0[1].vun && m0[2].desc === a0[0].desc && m0[2].vtot === a0[0].vtot && !m0[1].vun, '3: um material que mudou de linha leva o preço atrás', m0);
    x = await muda(P4, (d) => { d.ris[0].materiais = mats(d).filter((m) => m.desc !== 'Tubo de cobre'); });
    ok(mats(x.b).some((m) => m.vun === a0[0].vun && m.vtot === a0[0].vtot), '3: tirar um material com preço não apaga o preço que o escritório escreveu', mats(x.b));
    x = await muda(P4, (d) => { d.ris = [d.ris[1]]; });
    ok(x.b.ris.length === 2 && x.b.ris.some((r1) => r1.id === 'riX1'), '3: um relatório com preços não desaparece', x.b.ris.map((r1) => r1.id));
    x = await muda(P4, (d) => { d.ris.reverse(); d.ris.push({ id: 'riN', materiais: [{ desc: 'Novo', vun: '99', vtot: '99' }], obs: [] }); });
    ok(['riX1', 'riX2'].every((id) => { const g = (o) => o.ris.find((r1) => r1.id === id); return igual(g(x.a), g(x.b)); }) && !x.b.ris.find((r1) => r1.id === 'riN').materiais[0].vun, '3: os relatórios emparelham-se pelo id, e um novo do técnico não traz preços', x.dif);
    await bd.sql(`update public.pedidos set dados = ${j(inicio[P4])} where id = ${lit(P4)}`);
    // «Desbloquear»: a versão assinada que fica guardada leva os preços que o relatório tinha.
    x = await muda(P4, (d) => { const g = copia(d.ris[1]); delete g.assinados; d.ris[1].assinados = [{ assinadoEm: null, nome: 'C', desbloqueadoEm: EM(6), por: 'Técnico Teste', ri: g }]; d.ris[1].assTec = ''; mats(d, 1)[0].desc = 'Tubo de outra medida'; });
    ok(igual(x.b.ris[1].assinados[0].ri, inicio[P4].ris[1]) && x.b.ris[1].materiais[0].vun === inicio[P4].ris[1].materiais[0].vun && igual(x.b.ris[0], inicio[P4].ris[0]), '3: a versão assinada guardada ao desbloquear leva os preços', x.dif);
    // Um relatório de antes (dados.ri, sem id) passa para a lista com o preço.
    { const velho = relatorio(undefined, 'relatório de antes'); delete velho.id; delete velho.grupo;
      await bd.sql(`update public.pedidos set dados = (dados - 'ris') || ${j({ ri: velho })} where id = ${lit(P1)}`);
      x = await muda(P1, (d) => { d.ris = [{ ...d.ri, id: 'riL0', grupo: 'riL0' }]; delete d.ri; });
      ok(x.b.ris.length === 1 && !('ri' in x.b) && igual(x.b.ris[0], { ...velho, id: 'riL0', grupo: 'riL0' }), '3: um relatório de antes passa para a lista com os preços', x.dif);
      await bd.sql(`update public.pedidos set dados = ${j(inicio[P1])} where id = ${lit(P1)}`); }

    // Pedido pago: o motivo e a data do fecho ficam.
    x = await muda(P6, (d) => { d.notas = 'x'; d.motivo = 'Outro'; d.dataFecho = '2026-01-01'; });
    ok(igual(x.dif, ['notas']) && !('motivo' in x.visto) && !('dataFecho' in x.visto), '3: num pedido pago o técnico não lê nem muda o motivo e a data do fecho', x.dif);

    // «Desfazer» de um fecho que o técnico fez (sem pagamento): o motivo e a data do fecho saem, como saíam.
    { const antesF = (await doTec(P1)).dados; x = await muda(P1, (d) => { Object.assign(d, { estado: 'perdido', motivo: 'Resolvido ao telefone (sem fatura)', dataFecho: '2026-06-01' }); });
      ok(x.b.motivo === 'Resolvido ao telefone (sem fatura)', '3: o técnico fecha um pedido com o motivo («Resolvido ao telefone, sem fatura»)', x.dif);
      x = await muda(P1, (d) => { for (const k of Object.keys(d)) if (k !== 'historico') delete d[k]; Object.assign(d, antesF); });
      ok(x.b.estado === inicio[P1].estado && !x.b.motivo && !x.b.dataFecho && x.b.valor === inicio[P1].valor, '3: e desfaz esse fecho sem deixar restos', [x.b.motivo, x.b.dataFecho]);
      await bd.sql(`update public.pedidos set dados = ${j(inicio[P1])} where id = ${lit(P1)}`); }

    // Aceitar uma opção: o técnico diz qual, o valor sai do PDF guardado.
    { const pdf = inicio[P4].orcamento.ultimoPdf.conteudo, base = (op) => op.linhas.concat(pdf.comuns).reduce((t, l) => t + Math.floor((Math.round(l.qtd * 1000) * Math.round(l.preco * 100) + 500) / 1000), 0);
      const vB = base(pdf.opcoes[1]);
      await bd.sql(`update public.pedidos set dados = dados || ${j({ estado: 'espera_cliente', dataAceite: null })} || jsonb_build_object('orcamento', (dados -> 'orcamento') || '{"aceite": null}') where id = ${lit(P4)}`);
      x = await muda(P4, (d) => { d.orcamento.aceite = { rev: 2, k: 'B', titulo: 'inventado', marca: '', base: 1, unico: false }; d.valor = 0; d.estado = 'em_execucao'; d.dataAceite = '2026-06-01'; });
      ok(x.b.valor === vB / 100 && igual(x.b.orcamento.aceite, { rev: 2, k: 'B', titulo: 'Gama superior', marca: 'Daikin', base: vB, unico: true }) && x.b.orcamento.v === 5, '3: a opção aceite pelo técnico dá o valor dela, que ele não vê nem escreve', [x.b.valor, vB / 100, x.b.orcamento.aceite]);
      ok(igual(difere({ ...x.a.orcamento, aceite: 0, v: 0 }, { ...x.b.orcamento, aceite: 0, v: 0 }), []) && fugas(JSON.stringify(x.visto)).length === 0 && x.visto.orcamento.aceite.k === 'B', '3: e o resto do orçamento fica igual');
      x = await muda(P4, (d) => { d.orcamento.aceite = { rev: 2, k: 'Z', base: 1 }; d.valor = 9; });
      ok(x.dif.length === 0, '3: uma opção que não existe não muda nada', x.dif);
      await bd.sql(`update public.pedidos set dados = ${j(inicio[P4])} where id = ${lit(P4)}`); }

    // A resposta perdida e o conflito.
    { const d = await doTec(P4), doc = { ...copia(d.dados), notas: 'Sem resposta', ultimoContacto: EM(7), historico: d.dados.historico.concat([{ em: EM(8), texto: 'Cliente quer gastar até 300 €', por: 'Técnico Teste' }]) };
      const r1 = await guarda('tecnico', P4, doc, d.versao, 'evento único'), r2 = await guarda('tecnico', P4, doc, d.versao, 'evento único');
      ok(r1.v === r2.v && Number(r1.v) === d.versao + 1 && (await bd.json(`select count(*)::int as n from public.eventos where texto = 'evento único'`))[0].n === 1, '3: o que já entrou e volta a ser enviado não dá conflito nem se repete', [r1, r2]);
      const e = await inteiro(P4); await guarda('escritorio', P4, { ...e.dados, notas: 'Do escritório' }, e.versao);
      const r3 = await guarda('tecnico', P4, doc, d.versao, 'evento único');
      ok(r3.erro === 'P0001' && /^conflito: o pedido/.test(r3.msg), '3: se o escritório mudou o pedido entretanto, é conflito', r3);
      ok((await inteiro(P4)).dados.notas === 'Do escritório' && (await guarda('tecnico', 'PED7777_2026', {}, 3)).erro === 'P0001', '3: e nada se perde');
      await bd.sql(`update public.pedidos set dados = ${j(inicio[P4])} where id = ${lit(P4)}`); }

    // As fichas de cliente.
    const fa = (await bd.json(`select dados, versao from public.clientes where id = 'cliente ficticio alfa'`))[0], ft = (await ler('tecnico', `select dados, versao from public.v_clientes`))[0];
    ok(ft.dados.contrato.tipo === 'preventiva' && !('valor' in ft.dados.contrato) && ft.dados.equipamentos.length === 1 && ft.dados.telefone === fa.dados.telefone, '3: o técnico lê a ficha com o contrato, sem o valor', ft.dados);
    r = await tenta('tecnico', `select public.guardar_cliente('cliente ficticio alfa', ${j({ ...ft.dados, telefone: '900 000 099', contrato: { ...ft.dados.contrato, periodicidade: 3, valor: 1 }, historico: ft.dados.historico.concat([{ em: 'n', texto: 'Ficha: Telefone', por: 'tec' }]) })}, ${ft.versao})`);
    const fd = (await bd.json(`select dados, versao from public.clientes where id = 'cliente ficticio alfa'`))[0];
    ok(Number(r.v) === fa.versao + 1 && igual(difere(fa.dados, fd.dados).sort(), ['contrato.periodicidade', 'historico.2', 'telefone']), '3: e grava-a sem mexer no valor do contrato', [r, difere(fa.dados, fd.dados)]);
    ok((await tenta('tecnico', `select public.guardar_cliente('cliente ficticio alfa', '{}', ${fa.versao})`)).v === '' && (await tenta('intruso', `select public.guardar_cliente('x', '{}', 0)`)).erro === '42501', '3: com uma versão velha não grava; quem não é da equipa é recusado');
    ok((await tenta('tecnico', `select public.guardar_cliente('ficha nova', '{"nome": "Ficha Nova", "contrato": {"valor": 3}}', 0)`)).v === '1' && !JSON.stringify((await bd.json(`select dados from public.clientes where id = 'ficha nova'`))[0]).includes('valor'), '3: uma ficha nova do técnico nasce sem valor');
  }

  parte('até 4');
  // ---------- 4. O escritório e o Admin, como antes ----------
  for (const quem of ['escritorio', 'chefe']) {
    inicio[P4] = (await inteiro(P4)).dados;
    const a = (await ler(quem, `select dados, versao from public.pedidos where id = ${lit(P4)}`))[0];
    ok(igual(a.dados, inicio[P4]), `4: ${quem} lê o documento completo`);
    const doc = { ...a.dados, valor: 1234.5, fatura: 'FT NOVA', folha: { ...a.dados.folha, totalDebito: 9 }, historico: [], contactoNome: 'Sr. {x}' };
    const r = await guarda(quem, P4, doc, a.versao, 'Do ' + quem);
    ok(Number(r.v) === a.versao + 1 && igual((await inteiro(P4)).dados, doc), `4: ${quem} grava tal e qual o que enviou`, [r, difere((await inteiro(P4)).dados, doc)]);
    ok(/^conflito/.test((await guarda(quem, P4, doc, a.versao)).msg || ''), `4: ${quem} continua a ter o controlo de versão`);
    ok((await tenta(quem, `update public.pedidos set dados = ${j(inicio[P4])} where id = ${lit(P4)} returning id`)).v === P4, `4: ${quem} continua a poder escrever na tabela`);
    ok(igual((await ler(quem, `select dados from public.v_pedidos where id = ${lit(P4)}`))[0].dados, inicio[P4]) && (await ler(quem, 'select * from public.eventos')).length > 5 && (await ler(quem, 'select * from public.v_dias_pagamento')).length > 0, `4: ${quem} lê os eventos e os dias de pagamento`);
  }
  // A ligação do cliente (sem sessão) continua a oferecer horas: a função dela corre com os direitos do dono.
  { await bd.sql(`update public.pedidos set dados = dados || '{"estado": "novo"}' where id = ${lit(PED(2))}`);
    const token = (await ler('tecnico', `select * from public.agenda_links_para(array[${lit(PED(2))}])`))[0].token;
    const l = JSON.parse((await bd.sql(`begin; set local role anon; set local request.jwt.claims to '{"role":"anon"}'; select public.agenda_link_ver(${lit(token)}); commit;`)).trim());
    ok(l.estado === 'ativa' && l.opcoes.length > 0, '4: a ligação do cliente continua a mostrar horas', l); }

  parte('até 5');
  // ---------- 5. Correr outra vez, e voltar atrás ----------
  {
    const regras = () => bd.json(`select tablename, policyname, cmd, qual, with_check from pg_policies order by 1, 2`);
    const r0 = await regras();
    bd.sqlFicheiro(SQL('valores.sql'), 'registo');
    ok(igual(r0, await regras()) && igual((await doTec(P4)).dados, (await doTec(P4)).dados), '5: valores.sql corre outra vez e as regras ficam iguais');
    for (const f of ['papeis.sql', 'apagar.sql', 'seguimentos.sql', 'agenda.sql', 'agenda-provisoria.sql', 'whatsapp.sql', 'migracao.sql', 'apagar.sql', 'papeis.sql', 'fluxo.sql']) bd.sqlFicheiro(SQL(f), 'registo');
    ok((await ler('tecnico', 'select id from public.pedidos')).length > 0, '5: os ficheiros antigos, corridos outra vez, reabrem a tabela (o cabeçalho de valores.sql diz para o correr a seguir)');
    bd.sqlFicheiro(SQL('valores.sql'), 'registo');
    const T = await leTudo('tecnico');
    ok(Object.values(T).every((t) => fugas(t).length === 0) && (await tenta('tecnico', `select public.seg_enviar((select id from public.seguimentos where sequencia = 'D' limit 1))`)).erro === 'P0001', '5: valores.sql a seguir volta a fechar tudo', Object.entries(T).filter(([, t]) => fugas(t).length).map(([k, t]) => [k, fugas(t).slice(0, 3)]));
    ok(JSON.parse(T['public.v_agenda']).length === 3 && Number((await guarda('tecnico', P4, (await doTec(P4)).dados, (await doTec(P4)).versao)).v) > 0, '5: e o técnico continua a ler a agenda e a gravar');
    // Nenhuma função nova fica aberta a quem não entrou, e as que gravam ou repõem só correm por onde devem.
    const novas = [...new Set([...readFileSync(SQL('valores.sql'), 'utf8').matchAll(/create or replace function public\.(\w+)\(/g)].map((x) => x[1]))];
    const abertas = await bd.json(`select p.proname as f, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as aut, p.proconfig is not null as fixo from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any(array[${novas.map(lit).join(',')}])`);
    ok(novas.length > 30 && abertas.length === novas.length && abertas.every((x) => !x.anon && x.fixo), '5: as funções novas estão fechadas a quem não entrou e têm o search_path fixo', abertas.filter((x) => x.anon || !x.fixo));
    ok(abertas.filter((x) => /repoe|aceite|opcao_base|sinal|guarda_seg/.test(x.f)).every((x) => !x.aut), '5: e as internas, a toda a API', abertas.filter((x) => /repoe|aceite|opcao_base|sinal|guarda_seg/.test(x.f) && x.aut));
    // O bloco «VOLTAR» do fim do ficheiro.
    const m = /-- VOLTAR \(início\)\n([\s\S]*?)-- VOLTAR \(fim\)/.exec(readFileSync(SQL('valores.sql'), 'utf8'));
    ok(!!m, '5: o ficheiro traz o bloco para voltar atrás');
    await bd.sql(m[1]);
    ok(igual((await ler('tecnico', `select dados from public.pedidos where id = ${lit(P4)}`))[0].dados, (await inteiro(P4)).dados) && (await ler('tecnico', 'select * from public.seguimentos')).some((s) => s.sequencia === 'D') && (await ler('tecnico', 'select * from public.clientes')).length > 0 && (await ler('tecnico', 'select * from public.eventos')).length > 0, '5: depois de «VOLTAR», o técnico lê as tabelas como antes');
    ok((await tenta('tecnico', 'select 1 from public.v_pedidos')).erro === '42P01' && (await tenta('tecnico', `update public.pedidos set versao = versao where id = ${lit(P4)} returning id`)).v === P4, '5: escreve nelas, e a vista já não existe (a página volta às tabelas)');
    ok((await ler('tecnico', 'select * from public.v_agenda')).length === 3 && (await tenta('tecnico', `insert into public.faturacao (mes, dados) values ('2000-01', '{}')`)).erro === '42501', '5: a agenda continua e a faturação continua fechada');
    bd.sqlFicheiro(SQL('valores.sql'), 'registo');
    ok((await ler('tecnico', 'select id from public.pedidos')).length === 0 && (await ler('tecnico', 'select id from public.v_pedidos')).length > 0, '5: e pode voltar a fechar-se');
  }

  parte('até 6');
  // ---------- 6. O tempo de ler 500 pedidos ----------
  {
    const grande = { ...inicio[P4], ris: [relatorio('riG', 'medida', { assTec: 'data:image/png;base64,' + 'QUJD'.repeat(4000), assCli: 'data:image/png;base64,' + 'QUJD'.repeat(4000) })] };
    grande.historico = Array.from({ length: 45 }, (_, i) => ({ em: `m${i}`, por: 'Escritório Teste', texto: i % 9 ? `Visita marcada para o dia ${i} às 10:00 com o técnico` : `Folha de obra atualizada (${eur(900 + i)} a debitar)` }));
    await bd.sql(`alter table public.pedidos disable trigger user; delete from public.pedidos;
      insert into public.pedidos (id, dados) select 'PED' || lpad(n::text, 4, '0') || '_2020', case when n % 3 = 0 then ${j(grande)} else ${j({ ...grande, ris: [], folha: null, orcamento: null })} end || jsonb_build_object('valor', n) from generate_series(1, 500) n;
      alter table public.pedidos enable trigger user; analyze public.pedidos;`);
    const tempos = [];
    // A máquina pode estar carregada com outros testes: conta a melhor de até oito leituras, e pára na primeira que chega.
    for (let i = 0; i < 8 && !tempos.some((t) => t < 1000); i++) { const t0 = Date.now(); const l = await ler('tecnico', 'select id, dados, versao from public.v_pedidos order by id'); tempos.push(Date.now() - t0); if (!i) ok(l.length === 500 && !l.some((p) => 'valor' in p.dados), '6: os 500 pedidos chegam, sem valores'); }
    ok(Math.min(...tempos) < 1000, '6: ler 500 pedidos como técnico demora menos de um segundo', tempos);
    console.log(`MEDIDA 500 pedidos como técnico: ${tempos.join(', ')} ms`);
  }
  await fim();
} catch (e) { await rebentou(e); }
