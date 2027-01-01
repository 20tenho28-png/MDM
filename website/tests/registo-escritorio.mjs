/* Chamada, escolha da hora, entrega e conferência. Só dados inventados. */
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, CONTAS, ok, bd, fim, rebentou, stub } from './registo/comum.mjs';
async function sessao(papel, hash = '', movel = false) {
  const ctx = await aparelho(movel ? {largura:390, altura:844, tatil:true} : {largura:1366, altura:800});
  const p = await abre(ctx, hash);
  p.setDefaultTimeout(7500);
  p.on('dialog', d => d.accept());
  await entra(p, CONTAS[papel]); await esperaPronto(p);
  return p;
}
async function desenha(p, sel) {
  const el = p.locator(sel); await el.scrollIntoViewIfNeeded(); await espera(200);
  const b = await el.boundingBox();
  await p.mouse.move(b.x+12,b.y+12); await p.mouse.down();
  await p.mouse.move(b.x+b.width*0.5,b.y+b.height*0.7,{steps:5});
  await p.mouse.move(b.x+b.width*0.8,b.y+8,{steps:5}); await p.mouse.up(); await espera(200);
}
const foto = async (p,n) => {if (process.env.MDM_CAPTURAS) await p.screenshot({path:process.env.MDM_CAPTURAS+'/'+n+'.png'});};
try {
  await prepara('registo-escritorio');
  stub.validade=90*86400;
  const p = await sessao('escritorio');
  // Desde 31/12/2026 o modo simples abre em «Hoje», no que há para tratar; a agenda está a um toque.
  ok(await p.isVisible('#v-hoje') && await p.isVisible('#hsTr'), 'Abre em «Hoje», no que há para tratar');
  await p.click('#rail-agenda');
  ok(await p.isVisible('#v-agenda'), 'A agenda abre com um toque');
  await p.click('#mapaAbrir');
  ok(await p.isVisible('#mapaJanela [data-no="pedido"]'), 'O fluxograma abre na agenda');
  await p.click('#mapaVoltar');
  ok(!await p.isVisible('#regrasEditor'), 'O escritório não altera as regras da empresa');
  await p.click('#btnNovoTab'); await espera(200);
  for(const [id,txt] of [['cliente','Cliente Simulado Oficina'],['contacto','900 000 099'],['localidade','Rua de Teste 90, Lisboa'],['desc','O aparelho não liga']]) {
    // Um email passa sozinho a origem para «Email»; dito à mão que foi uma chamada, continua a faltar o telefone.
    if(id==='contacto'){await p.fill('#d-contacto','email@exemplo.invalid');await p.click('.origem-novo [data-origem=telefone]');}
    await p.click('#t-ok'); await espera(160);
    ok(await p.getAttribute('#d-'+id,'aria-invalid')==='true','Não deixa passar sem '+id);
    await p.fill('#d-'+id,txt);
  }
  await p.selectOption('#d-tipo','reparacao'); await foto(p,'chamada');
  await p.press('#d-desc','Control+Enter');
  await p.waitForSelector('.bloco-agenda .ag-s'); await espera(400);
  const ped = async () => (await bd.json("select id,dados from pedidos where dados->>'cliente'='Cliente Simulado Oficina'"));
  const [rec] = await ped();
  const como = (papel,sql) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({role:'authenticated',email:CONTAS[papel].email})}'; ${sql}; rollback;`);
  // O técnico não chega à tabela (valores.sql): lê a vista sem valores e grava por guardar_pedido, como a página.
  const grava = (papel,expr) => papel==='tecnico' ? `select public.guardar_pedido(id, ${expr}, versao) from public.v_pedidos where id='${rec.id}'`
    : `update public.pedidos set dados=${expr} where id='${rec.id}'`;
  const rejeita = async (papel,expr,razao) => {
    try { await como(papel,grava(papel,expr)); return false; }
    catch(e){return razao.test(e.message);}
  };
  ok((await ped()).length===1 && rec.dados.estado==='novo','Guardou uma única vez antes de marcar');
  ok(await p.locator('.bloco-agenda .ag-s').count()>=1,'Oferece horas na ficha sem mais toques');
  await foto(p,'sugestoes');
  await p.getByRole('button',{name:'Escolher à mão',exact:true}).click();
  await p.waitForSelector('#ag-f-tec');
  await p.getByRole('button',{name:'Ver sugestões'}).click();
  await p.locator('.bloco-agenda .ag-s').first().click();
  ok(await ateQue(async()=> (await ped())[0].dados.estado==='visita_marcada'), 'A hora escolhida muda o estado');
  await p.click('.mapa-ficha');
  ok(await p.getAttribute('#mapaModal [aria-current="step"]','data-no')==='obra','Mostra a intervenção na ficha após marcar');
  await p.keyboard.press('Escape');
  ok(!await p.isVisible('#mapaModal') && await p.isVisible('.mapa-ficha'),'Volta ao mesmo pedido sem fechar a ficha');
  const agenda=async()=>bd.json("select * from marcacoes where pedido_id='"+rec.id+"'");
  const [m] = await agenda();
  ok((await agenda()).length===1 && m.tipo==='reparacao' && m.tecnicos.length===1,'Uma intervenção atribuída ao técnico');
  ok(await rejeita('tecnico',`dados || '{"estado":"por_faturar","entregaTecnica":{"ri":"ri1","em":"2027-01-04T10:00:00.000Z"}}'`,/assinatura/),'A base recusa a entrega sem assinatura');
  // Um fecho de uma página antiga (sem dizer que relatório entrega) entra, mas por conferir e a dizer que falta a assinatura.
  const antigo=JSON.parse((await como('tecnico',grava('tecnico',`dados || '{"estado":"por_faturar"}'`)+`; select dados->'entregaTecnica' from public.v_pedidos where id='${rec.id}'`)).trim().split('\n').pop());
  ok(antigo.semAssinatura===true && !antigo.conferidaEm,'Sem assinatura, o fecho fica por conferir e assinalado',antigo);
  const t = await sessao('tecnico','',true);
  const c=t.context();
  await c.clock.setFixedTime(new Date(new Date(m.inicio).getTime()+60000));
  await t.reload(); await esperaPronto(t);
  const card='#hjFila .td-c[data-marc="'+m.id+'"]';
  await t.locator(card+' button').filter({hasText:'Começar'}).first().click();
  // No telemóvel abre o registo rápido, mesmo sem «Cheguei» (28/12/2026): este percurso é o do relatório completo.
  await t.waitForSelector('#tmFeito'); await espera(500); await t.click('#tmModo');
  await t.waitForSelector('#riPg canvas');
  const ini=t.locator('#ri-hora-0-texto'),orig=await ini.inputValue();
  await ini.fill('2460');await ini.press('Enter');
  ok(await t.isVisible('#ri-hora-0-aviso'),'Uma hora impossível no relatório é assinalada na linha');
  await ini.press('Escape');
  ok(await ini.isVisible() && (await ini.inputValue())===orig && !(await t.isVisible('#ri-hora-0-aviso')),'Esc repõe a hora e mantém o relatório em edição');
  await t.locator('#riPg input[aria-label="Observações 1"]').first().fill('Reparação de teste concluída');
  await t.locator('#riPg input[aria-label="Obra concluída: sim"]').check();
  await desenha(t,'#riPg canvas[aria-label="Assinatura do cliente"]');
  ok(!await t.isVisible('#riEntregar') && await t.isVisible('#riIrAssinar'),'Sem assinatura do técnico não se entrega');
  await foto(t,'falta-assinar');
  await t.click('#riGuardar'); await espera(600); await t.click('#riFechar');
  ok(!await t.locator(card+' button').filter({hasText:'Entregar ao escritório'}).count(),'Cartão não contorna a assinatura');
  await t.locator(card+' button').filter({hasText:'Continuar'}).first().click();
  await t.click('#riIrAssinar');
  const canvas='#riPg canvas[aria-label="Assinatura do técnico"]';
  await t.locator(canvas).click();
  ok(!await t.isVisible('#riEntregar'),'Um toque sem traço não conta como assinatura');
  await t.click('#riTelaTec');
  await t.locator('#assinaturaTela').tap();
  ok(await t.isDisabled('#assinaturaAplicar'),'A área ampliada recusa um toque isolado');
  await desenha(t,'#assinaturaTela');
  ok(await t.isEnabled('#assinaturaAplicar'),'O traço pode ser aplicado');
  await t.click('#assinaturaLimpar');
  ok(await t.isDisabled('#assinaturaAplicar'),'Limpar remove o traço');
  await desenha(t,'#assinaturaTela');
  await t.click('#assinaturaCancelar');
  ok(!await t.isVisible('#riEntregar'),'Cancelar não assina o trabalho');
  await t.click('#riTelaTec');
  await desenha(t,'#assinaturaTela');
  await t.click('#assinaturaAplicar');
  ok(await t.isVisible('#riEntregar'),'A assinatura ampliada permite a entrega');
  await t.click('#riEntregar');
  ok(await ateQue(async()=> (await ped())[0].dados.estado==='por_faturar'), 'O escritório recebeu o trabalho');
  const d=(await ped())[0].dados;
  ok(d.ris.length===1 && d.ris[0].assCli && d.ris[0].assTec && d.entregaTecnica?.ri===d.ris[0].id,'As assinaturas ficam no mesmo relatório');
  ok(await rejeita('tecnico',`dados #- '{ris,0,assTec}'`,/assinatura/),'Preserva a assinatura na entrega');
  ok(await rejeita('tecnico',`jsonb_set(dados,'{entregaTecnica,conferidaEm}',to_jsonb(now()))`,/escritório/),'O técnico não se pode conferir a si próprio');
  ok(await rejeita('escritorio',`dados || '{"estado":"faturado"}'`,/Confere/),'A base recusa faturar antes da conferência');
  await p.goto(p.url().split('#')[0]+'#agenda'); await p.reload(); await esperaPronto(p);
  await p.click('#agConferir');
  await foto(p,'por-conferir');
  await p.locator('#agEntregas button').filter({hasText:'Conferir relatório'}).first().click();
  await p.waitForSelector('#riPrepararFolha');
  ok(await p.isVisible('#mdRelato') && (await p.innerText('#mdRelato')).includes('Técnico assinou') && (await p.innerText('#mdRelato')).includes('Reparação de teste concluída'),'O escritório lê o trabalho e confirma a assinatura no resumo do relatório');
  ok(!await p.isVisible('#riGuardar') && await p.locator('#riPg input[aria-label="Observações 1"]').first().evaluate(x=>x.readOnly),'O relatório entregue fica só para leitura');
  await foto(p,'conferir');
  await p.click('#riPrepararFolha');
  ok(await p.isVisible('#folhaWrap'),'Do relatório para a folha sem repetir o cliente');
  ok(await p.isVisible('#mdGarantia') && await p.isVisible('#mdFatura'),'As duas saídas estão disponíveis antes da primeira gravação');
  ok(await p.locator('#f-dataExecucao-texto').evaluate(e=>e.clientWidth>=e.scrollWidth),'O ano completo cabe no campo da folha');
  await p.fill('#f-dataExecucao-texto','31022027'); await p.click('#mdGarantia');
  await p.waitForSelector('#f-dataExecucao-aviso');
  ok(await p.isVisible('#f-dataExecucao-aviso') && !(await ped())[0].dados.folha,'A data inválida bloqueia também a saída para garantia');
  await p.press('#f-dataExecucao-texto','Escape');
  ok(await p.inputValue('#f-dataExecucao')!=='','Escape repõe a data de execução recebida do técnico');
  ok(!(await ped())[0].dados.folha,'Abrir não grava nem fatura');
  const numero=p.locator('#folha input[aria-label="Número da folha"]');
  const primeira=!(await numero.inputValue()), anoF=new Date().getFullYear();
  if(primeira) await numero.fill('111');
  await p.click('#folhaGuardar');
  await espera(350);
  if(await p.isVisible('#folhaSemPrecoOk')) await p.click('#folhaSemPrecoOk');
  await espera(700); await foto(p,'folha');
  ok(await ateQue(async()=> (await ped())[0].dados.entregaTecnica?.conferidaEm), 'Guardar a folha confirma a conferência');
  ok(primeira && (await ped())[0].dados.folha?.num==='111/'+anoF && await numero.inputValue()==='111/'+anoF,'Na primeira folha do ano basta escrever o número: a página junta o ano',[primeira,(await ped())[0].dados.folha?.num]);
  ok((await ped())[0].dados.folha?.trabalhos.includes('Reparação de teste concluída'),'Notas transferidas mesmo sem horas ou materiais');
  ok(await rejeita('escritorio',`dados || '{"estado":"resolvido"}'`,/pagamento/),'Sem garantia ou pagamento o pedido continua aberto');
  const garantia='PED0879_'+new Date().getFullYear();
  const dCustos=(await ped())[0].dados.folha.totalCustos;
  await bd.sql(`insert into public.pedidos(id,dados,versao,atualizado,atualizado_por) select '${garantia}',dados || '{"cliente":"Pedido em garantia"}',1,now(),atualizado_por from public.pedidos where id='${rec.id}'`);
  await p.click('#folhaFaturar');
  const visivel=async seletor=>p.locator(seletor).evaluate(el=>{
    const b=el.getBoundingClientRect(),cab=document.querySelector('.ficha-topo').getBoundingClientRect();
    return b.top>=cab.bottom-1 && b.bottom<=innerHeight+1;
  });
  await espera(200);
  ok(await visivel('#t-fat-n')&&await visivel('#t-fat-d-texto'),'Número e data da fatura abaixo do cabeçalho');
  await p.fill('#t-fat-n','TESTE 01/123'); await p.fill('#t-fat-v','21,23,4');await p.click('#t-ok');
  ok(await p.isVisible('#t-fat-v-feedback') && (await ped())[0].dados.estado==='por_faturar','Um valor mal formado não altera o estado');
  await p.fill('#t-fat-v','1.200,50');await p.press('#t-fat-v','Tab');
  await p.fill('#t-fat-d-texto','31022027');await p.click('#t-ok');
  ok(await p.isVisible('#t-fat-d-aviso') && await p.inputValue('#t-fat-v')==='1200,50','Interpreta milhares e cêntimos com a data ainda por corrigir');
  await p.press('#t-fat-d-texto','Escape');
  await p.fill('#t-fat-n','TESTE 01/123'); await p.fill('#t-fat-v','49'); await p.click('#t-ok');
  ok(await ateQue(async()=>{const x=(await ped())[0].dados;return x.estado==='faturado' && !x.dataFecho && !x.dataPagamento;}),'Registar a fatura deixa o pedido em aberto');
  if (!await p.isVisible('#sheetWrap')) {await p.evaluate(id=>location.hash='#p/'+id,rec.id);}
  ok((await p.innerText('.md-fecho')).includes('A aguardar pagamento')&&(await p.innerText('.md-fecho')).includes('TESTE 01/123'),'O valor e referência ficam no pedido aberto');
  await p.locator('#sheetBody .passo-bar button').filter({hasText:'Pagamento recebido'}).first().click(); await p.waitForSelector('#t-pag');await espera(250);
  ok(await visivel('#t-pag-texto'),'A data do recebimento fica abaixo do cabeçalho');
  await p.click('#t-ok');
  ok(await ateQue(async()=>{const x=(await ped())[0].dados;return x.estado==='resolvido' && x.dataFecho && x.dataPagamento;}),'Com pagamento fica resolvido');
  ok(await ateQue(async()=>await p.isVisible('.md-fecho')&&(await p.innerText('.md-fecho')).includes('Pedido fechado')),'O escritório vê a confirmação do fecho');
  if (await p.isVisible('#sheetWrap')) await p.click('#btnClose'); await espera(400);
  ok(!await p.isVisible('#agConferir'),'A fila deixa de mostrar o trabalho conferido');
  await p.reload();await esperaPronto(p);await p.waitForSelector('#agSemana .ag-grid');
  await p.click('#mapaAbrir');
  await p.click('#mapaJanela [data-no="fatura"]');
  await p.click('#mapaQuadroIr');
  ok(await p.isVisible('#mapaQuadro [data-no="fatura"][aria-pressed=true]'),'O quadro conserva a etapa escolhida na agenda');
  ok(await p.isVisible('#mapaQuadro .mapa-lista button:has-text("Pedido em garantia")'),'O quadro permite abrir pedidos da etapa');
  await p.click('#modoColunas');
  ok(await p.isVisible('#board') && !await p.isVisible('#mapaQuadro'),'Pode voltar à vista por colunas');
  await p.click('#rail-agenda');
  await p.waitForSelector('#agSemana .ag-grid');
  await p.evaluate(id=>location.hash='#p/'+id,garantia);
  await p.waitForSelector('#sheetBody .passo-bar');
  await foto(p,'garantia');
  await p.click('#sheetBody .folha-bloco button');
  await p.click('#folhaGarantia');await espera(200);
  ok((await p.innerText('#sheetBody')).includes('0,00 € a cobrar')&&!(await p.innerText('#sheetBody')).includes('a debitar'),'A confirmação da garantia não indica uma cobrança em simultâneo');
  await p.click('#t-ok');
  ok(await ateQue(async()=>{const x=(await bd.json(`select dados from pedidos where id='${garantia}'`))[0].dados;return x.estado==='resolvido' && x.garantiaSemCobranca && x.dataFecho && !x.dataPagamento && !x.fatura && x.folha.totalDebito===0 && x.folha.totalCustos===dCustos;}),'Garantia fica resolvida sem pagamento e sem perda');
  if (await p.isVisible('#sheetWrap')) await p.click('#btnClose');
  const a=await sessao('chefe','#prazos');
  await a.click('#regrasEditor summary');
  await a.fill('#regra-estado-novo','Recebido');
  await a.fill('#regra-tipo-reparacao','Assistência');
  await a.check('#regra-exigir-tipo');
  await a.click('#regrasGuardar');
  ok(await ateQue(async()=> (await bd.json("select valor from config where chave='registo_fluxo'"))[0]?.valor.estados.novo==='Recebido'),'Admin guarda configuração partilhada');
  const tentativa=await como('escritorio',"update public.config set valor='{}' where chave='registo_fluxo' returning chave");
  ok(!tentativa.trim(),'Nem pela base de dados o escritório consegue substituir as regras do Admin');
  await p.reload(); await esperaPronto(p); await p.click('#btnNovoTab'); await espera(200);
  ok(await p.locator('#d-tipo option[value="reparacao"]').textContent()==='Assistência','Alteração recebida pelo escritório');
  ok(await p.getAttribute('#d-tipo','aria-required')==='true','Tipo passa a obrigatório por configuração');
  for(const page of [a,p,t]) ok(page.context().erros.length===0,'Sem erros do navegador',page.context().erros);
  await fim();
} catch(e){await rebentou(e);}
