/* Registo (website/registo/index.html), entrada e saída, no Chromium, com o Supabase simulado por um Postgres local
   (website/tests/registo/: base de dados com os SQL de produção e dados inventados, stub do supabase-js):
   - palavra-passe errada: a página diz «Nome ou palavra-passe errados.» e não entra;
   - entra-se pelo nome (pedido do dono, 28/12/2026), com ou sem acentos, maiúsculas e espaços a mais; quem tem email continua a
     entrar com ele; quando a sessão acaba, o campo traz o nome, e o endereço interno nunca aparece no ecrã;
   - uma conta que existe mas não está em colaboradores não entra («ainda não tem acesso») e a sessão sai do aparelho;
   - o chefe entra: o nome aparece em cima, o tempo real liga, a lista de pedidos mostra os pedidos abertos da semente e
     «Todos os pedidos» mostra também o resolvido; cada leitura vai à base de dados com a sessão dele (papel
     authenticated e o email dele nas claims), nenhuma como anon;
   - o endereço sem a barra no fim (mdmassist.pt/registo) entra na mesma: o site serve a página aí sem reencaminhar;
   - recarregar a página entra sozinho com a sessão guardada no aparelho;
   - «Sair» (em «Mais», no modo simples) pede confirmação, avisa o servidor, tira a sessão do aparelho e volta à entrada; recarregar já não entra;
   - nenhum erro de JavaScript nem erro na consola.
   Uso, a partir da raiz do repositório: node website/tests/registo-entrada.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED } from './registo/comum.mjs';

try {
  await prepara('registo-entrada');
  const ctx = await aparelho();
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept());

  // 1. A entrada aparece; a app não.
  await page.waitForSelector('#login', { state: 'visible' });
  ok(await page.isHidden('#app'), '1: antes de entrar, a app está escondida');

  // 2. Palavra-passe errada.
  await entra(page, { email: CONTAS.chefe.email, senha: 'errada' });
  await page.waitForSelector('#l-err:not([hidden])');
  ok((await page.textContent('#l-err')).includes('Nome ou palavra-passe errados.'), '2: palavra-passe errada dá a mensagem certa', await page.textContent('#l-err'));
  ok(await page.isHidden('#app'), '2: com a palavra-passe errada não entra');
  // O browser escreve na consola a resposta 400 do «entrar» recusado: é a única que se aceita, e só aqui.
  ok(ctx.consola.every((m) => /status of 400/.test(m)), '2: na consola só a recusa da entrada', ctx.consola);
  ctx.consola.length = 0;

  // 3. Conta sem acesso (não está em colaboradores): não entra e a sessão sai do aparelho.
  stub.limpa();
  await entra(page, CONTAS.intruso);
  await page.waitForFunction(() => /ainda não tem acesso/.test(document.getElementById('l-err').textContent));
  ok(await page.isHidden('#app'), '3: a conta sem acesso não entra');
  ok(stub.registo.some((r) => r.caminho.startsWith('/rest/v1/colaboradores') && r.email === CONTAS.intruso.email && r.status === 200),
    '3: a verificação da conta foi à base de dados com a sessão dessa conta', stub.registo);
  ok(!stub.registo.some((r) => /^\/rest\/v1\/(v_)?pedidos/.test(r.caminho)), '3: sem acesso, a página nem pede os pedidos');
  const sessaoIntruso = await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token/.test(k)).length);
  ok(sessaoIntruso === 0, '3: a sessão da conta sem acesso sai do aparelho', sessaoIntruso);

  // 4. O chefe entra e vê a lista.
  stub.limpa();
  await entra(page, CONTAS.chefe);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  ok(await page.isHidden('#login'), '4: depois de entrar, a entrada fica escondida');
  await page.waitForFunction(() => /\bok\b/.test(document.getElementById('liveDot').className), null, { timeout: 5000 }).catch(() => {});
  ok(/\bok\b/.test(await page.getAttribute('#liveDot', 'class')), '4: o tempo real liga (canal subscrito no stub)');
  await page.click('#rail-gerir');
  await page.waitForSelector('tr.tb-r[data-id]');
  const abertos = await page.$$eval('tr.tb-r[data-id]', (xs) => xs.map((x) => x.dataset.id).sort());
  ok(JSON.stringify(abertos) === JSON.stringify([1, 2, 3, 4, 5].map(PED)), '4: a lista mostra os 5 pedidos abertos da semente', abertos);
  const nomes = await page.$$eval('tr.tb-r[data-id] .tb-cli button', (xs) => xs.map((x) => x.textContent));
  ok(nomes.includes('Cliente Fictício Alfa') && nomes.includes('Empresa Fictícia Épsilon'), '4: os nomes dos clientes aparecem na lista', nomes);
  await page.selectOption('#fEstado', 'todos');
  await page.waitForSelector(`tr.tb-r[data-id="${PED(6)}"]`);
  ok((await page.$$('tr.tb-r[data-id]')).length === 6, '4: «Todos os pedidos» mostra também o resolvido');
  const rest = stub.registo.filter((r) => r.caminho.startsWith('/rest/v1/'));
  ok(rest.length > 10 && rest.every((r) => r.papel === 'authenticated' && r.email === CONTAS.chefe.email), '4: todas as leituras foram com a sessão do chefe',
    rest.filter((r) => r.papel !== 'authenticated').slice(0, 3));
  ok(rest.every((r) => r.status < 400), '4: nenhuma leitura falhou', rest.filter((r) => r.status >= 400));

  // 5. Recarregar entra sozinho com a sessão guardada.
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  ok(await page.isHidden('#login'), '5: recarregar entra com a sessão guardada no aparelho');

  // 6. Sair.
  stub.limpa();
  // No modo simples (o de omissão), «Sair» está em «Mais».
  await page.click('#rail-mais');
  await page.click('[role="menuitem"]:has-text("Sair")');
  await page.waitForSelector('#login', { state: 'visible' });
  await espera(300);
  ok(await page.isHidden('#app'), '6: depois de sair, a app fica escondida');
  ok(stub.registo.some((r) => r.caminho.startsWith('/auth/v1/logout')), '6: «Sair» avisa o servidor', stub.registo.map((r) => r.caminho));
  const resto = await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token|registo-cache|registo-eu/.test(k)));
  ok(resto.length === 0, '6: a sessão e a cópia dos dados saem do aparelho', resto);
  await page.reload();
  await page.waitForSelector('#login', { state: 'visible' });
  ok(await page.isHidden('#app'), '6: depois de sair, recarregar mostra a entrada');

  // 7. Entrar pelo nome.
  const NOME = 'Zé Fictício', CONTA = 'ze.ficticio@registo.mdmassist.pt';
  await bd.sql(`insert into auth.users (id, email, senha) values (gen_random_uuid(), '${CONTA}', 'teste-ze'); insert into public.colaboradores (email, nome, papel) values ('${CONTA}', '${NOME}', 'tecnico')`);
  ok(await page.$eval('label[for="l-email"]', (x) => x.textContent) === 'Nome' && await page.getAttribute('#l-email', 'type') === 'text', '7: a entrada pede o nome');
  for (const escrito of ['Zé Fictício', 'ze ficticio', '  ZÉ   FICTÍCIO ', CONTA]) {
    await entra(page, { email: escrito, senha: 'teste-ze' });
    const la = await ateQue(async () => (await page.isHidden('#login')) && (await page.evaluate(() => document.getElementById('userTxt').textContent)) === NOME, 8000); await page.waitForLoadState('networkidle');
    ok(la && await page.isHidden('#login'), `7: «${escrito}» entra`, await page.textContent('#l-err'));
    ok(!(await page.evaluate(() => document.body.innerText)).includes('registo.mdmassist.pt'), '7: e o endereço interno não aparece no ecrã');
    if (escrito === 'Zé Fictício') {
      // A sessão acaba no servidor: volta-se à entrada com o nome já escrito, e não com o endereço.
      await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x)); localStorage.removeItem(k); }); await page.reload(); await page.waitForSelector('#login', { state: 'visible' });
      ok(/^Z[eé] Fict[ií]cio$/i.test(await page.inputValue('#l-email')), '7: na entrada seguinte, o campo traz o nome', await page.inputValue('#l-email'));
    } else { await page.evaluate(() => document.getElementById('btnSair').click()); await page.waitForSelector('#login', { state: 'visible' }); await espera(300); }
  }
  await entra(page, { email: 'Zé', senha: 'teste-ze' }); await page.waitForSelector('#l-err:not([hidden])');
  ok(/Nome ou palavra-passe errados.*primeiro e o último nome/.test(await page.textContent('#l-err')) && await page.isHidden('#app'), '7: só com o primeiro nome não entra, e diz como se escreve', await page.textContent('#l-err'));
  stub.limpa(); await entra(page, { email: ' ... ', senha: 'x' }); await espera(300);
  ok(!stub.registo.some((r) => /token/.test(r.caminho)) && /Escreve o teu nome/.test(await page.textContent('#l-err')), '7: sem nome nenhum, nem pergunta ao servidor', await page.textContent('#l-err'));
  ctx.consola.splice(0, ctx.consola.length, ...ctx.consola.filter((m) => !/status of 400/.test(m)));

  ok(ctx.erros.length === 0, 'sem erros de JavaScript', ctx.erros);
  ok(ctx.consola.length === 0, 'sem erros na consola', ctx.consola);

  // 8. O endereço escrito sem a barra no fim. O servidor de teste faz como o site desde 23/12/2026: dá a página em /registo, sem
  // passar para /registo/, e os ficheiros ao lado dela só existem em /registo/. (O browser adianta-se a pedir os da raiz: dá 404.)
  for (const resto of ['', '?x=1#agenda']) {
    const c = await aparelho(), p = await c.newPage(), url = new URL(page.url());
    await p.goto(`${url.origin}/registo${resto}`); await p.waitForSelector('#login', { state: 'visible' });
    ok(new URL(p.url()).pathname === '/registo/' && (!resto || p.url().endsWith(resto)), `8: /registo${resto} passa para o endereço com a barra, com o que vinha a seguir`, p.url());
    ok(await p.isHidden('#l-err'), '8: e a entrada abre sem nenhum erro', await p.textContent('#l-err'));
    await entra(p, CONTAS.tecnico);
    ok(await ateQue(async () => (await p.isHidden('#login')) && (await p.textContent('#userTxt')) === CONTAS.tecnico.nome, 8000), '8: e entra-se', await p.textContent('#l-err'));
    ok((await p.evaluate(() => ['sw.js', 'versao.txt', 'logo-ri.jpg'].map((f) => new URL(f, document.baseURI).pathname).join())) === '/registo/sw.js,/registo/versao.txt,/registo/logo-ri.jpg', '8: e os outros ficheiros (sem rede, versão nova, logótipos) pedem-se no sítio certo');
    ok(c.erros.length === 0, '8: sem erros de JavaScript', c.erros);
    await c.close();
  }
  await fim();
} catch (e) { await rebentou(e); }
