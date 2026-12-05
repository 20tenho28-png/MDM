/* Ponte do site para o registo (netlify/functions/submission-created.mjs): o Netlify chama a função em cada submissão
   verificada de um formulário e ela entrega o pedido à função pedido_do_site do registo (registo/supabase/site.sql).
   Aqui não há rede nem base de dados: o fetch é simulado e as respostas escritas à mão. O caso com a base de dados de
   teste (o pedido criado a sério, reparação e P1, sem duplicar) está em tests/registo-ponte-site.mjs.
   Uso, da raiz do repositório: node --test 'website/tests/ponte-site/*.test.mjs' */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handler, entrega, traduz, VARIAVEL_CHAVE } from '../../netlify/functions/submission-created.mjs';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CHAVE = 'chave-de-teste-inventada';

/* Uma submissão como o site a envia (site/assets/assistant.js), com dados inventados. */
function submissao(mudancas = {}, dados = {}) {
  return {
    id: 'idinventado0001', form_name: 'orcamento', created_at: '2026-01-02T10:00:00.000Z',
    data: {
      subject: '[P4 · Avaria AC] Pedido 260102-1000-AB12: Avaria, Ar condicionado · Lisboa', pagina: '/', triagem: '[P4 · Avaria AC]',
      potencia: '', estimativa: '', nome: 'Cliente Inventado', email: 'inventado@exemplo.invalid', telefone: '910 000 000',
      servico: 'Avaria: Ar condicionado',
      mensagem: ['Referência: 260102-1000-AB12', 'Pedido: Avaria', 'Solução: Ar condicionado', 'Espaço: Casa / apartamento', 'Localidade: Lisboa',
        'Língua do site: português', '', 'Detalhes:', 'A máquina inventada não arrefece.'].join('\n'),
      'bot-field': '', ip: '192.0.2.1', user_agent: 'teste', ...dados,
    },
    ...mudancas,
  };
}

/* O fetch simulado: guarda cada pedido e responde com a próxima resposta da fila (um Error na fila é uma falha de rede). */
function rede(...fila) {
  const pedidos = [];
  const fetch = async (url, init) => {
    pedidos.push({ url: String(url), headers: init.headers, corpo: JSON.parse(init.body) });
    const r = fila.shift();
    if (r instanceof Error) throw r;
    if (!r) throw new Error('resposta por definir no teste');
    return new Response(JSON.stringify(r.corpo ?? null), { status: r.status || 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, pedidos };
}
function meios(r, env = { [VARIAVEL_CHAVE]: CHAVE }) {
  const linhas = [], esperas = [];
  return { linhas, esperas, opcoes: { env, fetch: r.fetch, espera: async (ms) => { esperas.push(ms); }, log: (t) => linhas.push(String(t)) } };
}
const evento = (payload) => ({ httpMethod: 'POST', body: JSON.stringify({ payload, site: { name: 'sitio-de-teste' } }) });

test('a variável de ambiente tem o nome combinado', () => {
  assert.equal(VARIAVEL_CHAVE, 'SITE_ENTRADA_CHAVE');
});

test('uma avaria entra como reparação (a base dá-lhe a prioridade alta), com os campos do site traduzidos', async () => {
  const r = rede({ corpo: 'PED0001_2026' });
  const m = meios(r);
  const res = await entrega(submissao(), m.opcoes);
  assert.deepEqual({ estado: res.estado, id: res.id, referencia: res.referencia, tentativas: res.tentativas },
    { estado: 'entrou', id: 'PED0001_2026', referencia: '260102-1000-AB12', tentativas: 1 });
  assert.equal(r.pedidos.length, 1);
  const p = r.pedidos[0];
  assert.match(p.url, /^https:\/\/[a-z0-9]+\.supabase\.co\/rest\/v1\/rpc\/pedido_do_site$/);
  assert.ok(p.headers.apikey, 'leva a chave publicável do registo');
  assert.notEqual(p.headers.apikey, CHAVE, 'a chave da entrada não vai no cabeçalho');
  assert.equal(p.corpo.p_chave, CHAVE);
  assert.equal(p.corpo.p_tipo, 'reparacao');
  assert.equal(p.corpo.p_referencia, '260102-1000-AB12');
  assert.equal(p.corpo.p_formulario, 'orcamento');
  assert.equal(p.corpo.p_cliente, 'Cliente Inventado');
  assert.equal(p.corpo.p_telefone, '910 000 000');
  assert.equal(p.corpo.p_email, 'inventado@exemplo.invalid');
  assert.equal(p.corpo.p_localidade, 'Lisboa');
  assert.match(p.corpo.p_descricao, /A máquina inventada não arrefece\./);
  assert.match(p.corpo.p_descricao, /Solução: Ar condicionado/);
  assert.deepEqual(Object.keys(p.corpo).sort(), ['p_chave', 'p_cliente', 'p_descricao', 'p_email', 'p_formulario', 'p_localidade', 'p_referencia', 'p_telefone', 'p_tipo']);
});

test('a tradução do serviço: os valores que o site envia dão os tipos que o registo aceita', () => {
  const tipo = (servico, triagem = '') => traduz(submissao({}, { servico, triagem })).tipo;
  assert.equal(tipo('Avaria: Ar condicionado'), 'reparacao');
  assert.equal(tipo('Avaria: Bombas de calor'), 'reparacao');
  assert.equal(tipo('Avaria: Ainda não sei'), 'reparacao');
  assert.equal(tipo('Manutenção: Ar condicionado'), 'manutencao');
  assert.equal(tipo('Manutenção'), 'manutencao');
  assert.equal(tipo('Instalação: Manutenção e assistência'), 'manutencao', 'a triagem do site trata este caso como manutenção');
  assert.equal(tipo('Instalação: Ar condicionado'), 'instalacao');
  assert.equal(tipo('Instalação'), 'instalacao');
  assert.equal(tipo('Instalação: Ainda não sei'), 'instalacao');
  assert.equal(tipo('Aconselhamento: Ar condicionado'), null, 'a avaliação técnica entra sem tipo, para o escritório decidir');
  assert.equal(tipo('', '[P4 · Avaria AC]'), 'reparacao', 'sem serviço, vale a triagem');
  assert.equal(tipo('', '[P2 · Manutenção preventiva]'), 'manutencao');
  assert.equal(tipo('qualquer coisa inventada'), null);
  for (const s of ['Avaria: Ar condicionado', 'Manutenção', 'Instalação', 'Aconselhamento: x', '']) {
    assert.ok([null, 'instalacao', 'manutencao', 'reparacao', 'obra'].includes(tipo(s)), 'só tipos que pedido_do_site aceita');
  }
});

test('o pedido comercial leva o nome do seu formulário', () => {
  const t = traduz(submissao({ form_name: 'orcamento-comercial' }, { servico: 'Instalação: Ar condicionado' }));
  assert.equal(t.formulario, 'orcamento-comercial');
  assert.equal(t.tipo, 'instalacao');
});

test('a base falha à primeira (503) e a segunda tentativa entra, com a mesma referência', async () => {
  const r = rede({ status: 503, corpo: { message: 'indisponível' } }, { corpo: 'PED0002_2026' });
  const m = meios(r);
  const res = await entrega(submissao(), m.opcoes);
  assert.equal(res.estado, 'entrou');
  assert.equal(res.tentativas, 2);
  assert.equal(r.pedidos.length, 2);
  assert.equal(r.pedidos[0].corpo.p_referencia, r.pedidos[1].corpo.p_referencia, 'a mesma referência nas duas tentativas: a base não duplica');
  assert.equal(m.esperas.length, 1, 'uma espera entre as duas tentativas');
  assert.ok(m.esperas[0] > 0 && m.esperas[0] <= 2000, 'e curta');
});

test('uma falha de rede também se repete; ao fim de três tentativas desiste e diz que falhou', async () => {
  const r = rede(new Error('sem rede'), new Error('sem rede'), { status: 502, corpo: null });
  const m = meios(r);
  const res = await entrega(submissao(), m.opcoes);
  assert.equal(res.estado, 'falhou');
  assert.equal(r.pedidos.length, 3);
  assert.equal(m.esperas.length, 2);
  const h = await handler(evento(submissao()), {}, meios(rede(new Error('x'), new Error('x'), new Error('x'))).opcoes);
  assert.equal(h.statusCode, 502, 'o Netlify fica com a falha registada');
});

test('a chave errada (401) não se repete e fica dita no registo de execução', async () => {
  const r = rede({ status: 401, corpo: { code: '42501', message: 'sem permissão' } });
  const m = meios(r);
  const res = await entrega(submissao(), m.opcoes);
  assert.equal(res.estado, 'recusado');
  assert.equal(r.pedidos.length, 1);
  assert.match(m.linhas.join('\n'), /SITE_ENTRADA_CHAVE/);
});

test('sem a variável de ambiente não rebenta nem chama a base: termina bem e deixa o aviso no registo de execução', async () => {
  for (const env of [{}, { [VARIAVEL_CHAVE]: '' }, { [VARIAVEL_CHAVE]: '   ' }]) {
    const r = rede();
    const m = meios(r, env);
    const h = await handler(evento(submissao()), {}, m.opcoes);
    assert.equal(h.statusCode, 200);
    assert.equal(r.pedidos.length, 0);
    assert.match(m.linhas.join('\n'), /SITE_ENTRADA_CHAVE/);
    assert.match(m.linhas.join('\n'), /260102-1000-AB12/, 'diz que pedido ficou por entrar, pela referência');
  }
});

test('sem as opções de teste, a função lê o ambiente verdadeiro e continua a não rebentar sem a variável', async () => {
  const antes = process.env[VARIAVEL_CHAVE];
  delete process.env[VARIAVEL_CHAVE];
  const avisos = [];
  const original = console.warn;
  console.warn = (t) => avisos.push(String(t));
  try {
    const h = await handler(evento(submissao()), {});
    assert.equal(h.statusCode, 200);
    assert.match(avisos.join('\n'), /SITE_ENTRADA_CHAVE/);
  } finally {
    console.warn = original;
    if (antes !== undefined) process.env[VARIAVEL_CHAVE] = antes;
  }
});

test('o handler entrega a submissão que o Netlify lhe passa e responde 200', async () => {
  const r = rede({ corpo: 'PED0003_2026' });
  const m = meios(r);
  const h = await handler(evento(submissao()), {}, m.opcoes);
  assert.equal(h.statusCode, 200);
  assert.equal(r.pedidos.length, 1);
  assert.match(m.linhas.join('\n'), /PED0003_2026/);
});

test('um corpo que não é uma submissão, ou de outro formulário, não rebenta nem cria nada', async () => {
  for (const ev of [{ body: 'isto não é JSON' }, { body: '' }, {}, { body: JSON.stringify({}) }, evento(submissao({ form_name: 'outro-formulario' }))]) {
    const r = rede();
    const h = await handler(ev, {}, meios(r).opcoes);
    assert.equal(h.statusCode, 200);
    assert.equal(r.pedidos.length, 0);
  }
});

test('o isco para robôs preenchido não entra no registo', async () => {
  const r = rede();
  const res = await entrega(submissao({}, { 'bot-field': 'sou um robô' }), meios(r).opcoes);
  assert.equal(res.estado, 'ignorado');
  assert.equal(r.pedidos.length, 0);
});

test('sem referência na mensagem: vem do assunto; sem nenhuma, é estável a partir do id da submissão do Netlify', () => {
  const semLinha = (dados) => submissao({}, { mensagem: 'Pedido: Avaria\nLocalidade: Lisboa', ...dados });
  assert.equal(traduz(semLinha()).referencia, '260102-1000-AB12', 'do assunto');
  const a = traduz(semLinha({ subject: 'Pedido sem referência' }));
  const b = traduz(semLinha({ subject: 'Pedido sem referência' }));
  assert.equal(a.referencia, 'NF-idinventado0001');
  assert.equal(a.referencia, b.referencia, 'a mesma submissão dá sempre a mesma referência');
  const outra = traduz({ ...semLinha({ subject: '' }), id: 'idinventado0002' });
  assert.notEqual(outra.referencia, a.referencia, 'outra submissão, outra referência');
  const semId = (nome) => { const s = semLinha({ subject: '', nome }); delete s.id; return traduz(s).referencia; };
  assert.match(semId('Um'), /^NF-[0-9a-f]{16}$/, 'sem id, um resumo do conteúdo');
  assert.equal(semId('Um'), semId('Um'));
  assert.notEqual(semId('Um'), semId('Outro'));
  assert.ok(a.referencia.length <= 60 && semId('Um').length <= 60, 'cabe no limite da base');
});

test('o registo de execução nunca leva a chave nem dados do cliente', async () => {
  const r = rede({ status: 500, corpo: null }, { corpo: 'PED0004_2026' });
  const m = meios(r);
  await handler(evento(submissao()), {}, m.opcoes);
  const tudo = m.linhas.join('\n');
  assert.doesNotMatch(tudo, new RegExp(CHAVE));
  assert.doesNotMatch(tudo, /Cliente Inventado|910 000 000|inventado@exemplo\.invalid|não arrefece/);
});

test('o ficheiro da função não traz segredos: a chave só vem do ambiente', () => {
  const texto = fs.readFileSync(path.join(W, 'netlify/functions/submission-created.mjs'), 'utf8');
  assert.match(texto, /SITE_ENTRADA_CHAVE/);
  assert.doesNotMatch(texto, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'nenhum JWT');
  assert.doesNotMatch(texto, /\b[A-Fa-f0-9]{32,}\b/, 'nenhuma chave em hexadecimal');
  assert.doesNotMatch(texto, /sb_secret_|service_role/i, 'nenhuma chave de serviço');
  assert.doesNotMatch(texto, /[\u2013\u2014]/, 'sem travessões');
});
