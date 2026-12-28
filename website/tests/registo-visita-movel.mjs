/* Visita no telemóvel. Usa o ambiente local fictício do projeto.
   Não depende da hora do computador. Cliente ausente, regresso no mesmo dia. */
import {prepara,aparelho,abre,entra,ok,fim,rebentou,espera,ateQue,stub,bd,CONTAS,PED} from './registo/comum.mjs';

const dia='2028-03-06', id=PED(2);
const hora=v=>new Date(dia+'T'+v+':00Z');
const ler=async()=>(await bd.json("select dados from public.pedidos where id='"+id+"'"))[0].dados;
const estado=async n=>(await bd.sql('select estado from public.marcacoes where id='+n)).trim();
const visita=async(a,b)=>Number((await bd.sql("insert into public.marcacoes (pedido_id,tipo,tecnicos,inicio,fim,estado,origem) select '"+id+"','reparacao',array[t.id],'"+dia+" "+a+"+00','"+dia+" "+b+"+00','confirmada','escritorio' from public.tecnicos t where nome='Técnico Teste' returning id")).trim().split('\n')[0]);
const marcar=async()=>bd.sql("update public.pedidos set dados=dados||jsonb_build_object('estado','visita_marcada','tipo','reparacao','descricao','O quarto não arrefece','esperaDe',null,'esperaMotivo',null,'proximaAcao','Fazer a visita') where id='"+id+"'");
async function entrar(h){
  const ctx=await aparelho({largura:390,altura:844,tatil:true});
  await ctx.clock.setFixedTime(hora(h));
  const p=await abre(ctx);
  p.dlg=[];p.aceita=true;
  p.on('dialog',d=>{p.dlg.push(d.message());(p.aceita?d.accept():d.dismiss()).catch(()=>{});});
  await entra(p,CONTAS.tecnico);
  await p.waitForSelector('#hjFila .td-agora');
  await espera(350);
  return {ctx,p};
}
const card=n=>'#hjFila .td-c[data-marc="'+n+'"]';
async function chegada(p,n){
  const bt=card(n)+' .tm-chegar';
  await p.tap(bt);
  ok(await ateQue(async()=>!!(await ler()).chegadas?.[n]),'Uma chegada registada na marcação '+n);
  await p.waitForSelector(card(n)+' .td-cheg');
  await p.tap(card(n)+' button:has-text("Começar relatório")');
  await p.waitForSelector('#tmFeito');
  await ateQue(async()=> (await ler()).ris?.some(x=>Number(x.marcacao)===n));
  await espera(350);
}
try{
  await prepara('registo-visita-movel');
  stub.validade=3*366*86400;
  await marcar();
  const primeira=await visita('14:00','15:00');
  const {p,ctx}=await entrar('14:00');
  ok((await p.innerText(card(primeira))).includes(id),'O cartão identifica o pedido antes da primeira visita');
  await chegada(p,primeira);
  for(const [width,height] of [[320,568],[360,740],[412,915],[667,375],[390,844]]){
    await p.setViewportSize({width,height});await espera(120);
    const largura=await p.evaluate(()=>{
      const lista=['#riWrap .folha-palco','#riWrap .folha-bar','#tmVisita','.tm-form'];
      return lista.every(s=>{const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1;});
    });
    ok(largura,'O formulário da visita cabe em '+width+' × '+height);
    ok(await p.locator('#tmModo').isVisible() && await p.locator('#tmPendente').isVisible(),'O acesso à pausa e ao formulário completo mantém-se em '+width);
  }
  ok(await p.inputValue('#tmIni-texto')==='14:00'&&!await p.inputValue('#tmFim-texto'),'A chegada propõe o início, sem assumir o fim previsto');
  await p.fill('#tmFim-texto','2461');await p.tap('#tmAssinar');
  ok(!await p.isVisible('#assinaturaGrande')&&await p.isVisible('#tmFim-aviso'),'Uma hora impossível bloqueia a assinatura');
  // Um fim antes do início é do dia seguinte (a visita que passa da meia-noite): aqui daria 22:59 sem o almoço, e pergunta antes de assinar.
  await p.fill('#tmFim-texto','1359');p.aceita=false;await p.tap('#tmAssinar');
  ok(!await p.isVisible('#assinaturaGrande')&&await p.isVisible('#tmErro')&&/22:59/.test(p.dlg.join()),'Fim antes do início tem aviso',p.dlg);p.aceita=true;
  await p.fill('#tmFim-texto','1400');await p.tap('#tmAssinar');
  ok(!await p.isVisible('#assinaturaGrande')&&await p.isVisible('#tmErro'),'Fim igual ao início também');
  await p.fill('#tmFim-texto','1430');await p.tap('#tmAssinar');
  ok(!await p.isVisible('#assinaturaGrande')&&await p.isVisible('#tmErro'),'Sem descrição não se assina');
  await p.fill('#tmFeito','Diagnóstico da sonda.');
  await p.tap('#tmPendente');await p.tap('#tmConfirmar');
  ok(await p.isVisible('#tmErro')&&(await ler()).estado==='visita_marcada','Uma peça vazia não suspende a visita');
  await p.fill('#tmFalta','Sonda de temperatura');
  await p.tap('#riGuardar');
  ok(await ateQue(async()=>(await ler()).ris?.[0]?.pecaRascunho==='Sonda de temperatura'),'Guardar como rascunho preserva o texto da peça');
  ok((await ler()).estado==='visita_marcada','O rascunho não pede a peça ao fornecedor');
  await espera(400);await p.tap('#riFechar');
  await p.tap(card(primeira)+' button:has-text("Continuar")');
  await p.waitForSelector('#tmConfirmar');
  ok(await p.inputValue('#tmFim-texto')==='14:30'&&await p.inputValue('#tmFalta')==='Sonda de temperatura','A retoma mantém as horas e a peça');
  await ctx.clock.setFixedTime(hora('14:30'));
  await p.tap('#tmConfirmar');
  await p.waitForSelector('#riWrap',{state:'hidden'});
  const pausa=await ler(),um=pausa.ris[0];
  ok(pausa.estado==='espera_fornecedor'&&pausa.esperaDe==='visita_marcada'&&!pausa.entregaTecnica&&!pausa.dataFecho,'Pedido em pausa sem entrega ou fecho');
  ok(/sonda/i.test(pausa.proximaAcao)&&um.pecaPendente==='Sonda de temperatura','O escritório recebe a peça em falta');
  ok(pausa.ris.length===1&&um.totalMin===30&&um.concluidaNao&&!um.assTec&&!um.assCli,'Uma visita de 30 minutos, sem assinatura');
  ok(um.materiais.every(x=>!x.desc),'O material em falta não aparece como consumido');
  ok(await ateQue(async()=>await estado(primeira)==='feita'),'Primeira marcação concluída');
  ok(!ctx.erros.length,'Sem erros na primeira visita',ctx.erros);
  await ctx.close();
  await marcar();
  const segunda=await visita('16:00','17:00');
  const T=await entrar('16:00'),q=T.p;
  ok(/Regresso.*Sonda/i.test(await q.innerText(card(segunda))),'A nova marcação mostra a peça anterior');
  await chegada(q,segunda);
  ok(/14:00 a 14:30/.test(await q.innerText('#tmVisita summary'))&&!await q.inputValue('#tmFeito'),'O regresso mostra as horas anteriores e inicia uma descrição própria');
  await T.ctx.clock.setFixedTime(hora('17:00'));
  await q.tap('#tmAgora');await q.fill('#tmFeito','Sonda substituída e arrefecimento confirmado.');
  await q.tap('#tmUsar');
  ok(await q.inputValue('#tmMaterial')==='Sonda de temperatura','A peça anterior só é registada se usada');
  await q.tap('#tmAssinar');
  ok(await q.isVisible('#tmErro')&&!await q.isVisible('#assinaturaGrande'),'A origem do material exige escolha explícita');
  await q.tap('#tmMateriais input[value=stk]');
  await q.fill('#tmQtd','0');await q.tap('#tmAssinar');
  ok(await q.isVisible('#tmErro')&&!await q.isVisible('#assinaturaGrande'),'Quantidade zero não passa');
  await q.fill('#tmQtd','1');await q.tap('#tmAssinar');
  ok(await q.isDisabled('#assinaturaAplicar'),'Um espaço de assinatura vazio não é aceite');
  await q.tap('#assinaturaCancelar');
  ok(!await q.isVisible('#riEntregar')&&!(await ler()).entregaTecnica,'Cancelar a assinatura não entrega');
  await q.tap('#tmAssinar');
  const c=await q.locator('#assinaturaTela').boundingBox(),canal=await T.ctx.newCDPSession(q);
  for(const [type,dx,dy] of [['touchStart',.1,.4],['touchMove',.32,.67],['touchMove',.45,.18],['touchMove',.7,.75],['touchEnd',0,0]]){
    await canal.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:c.x+c.width*dx,y:c.y+c.height*dy}]});
  }
  await espera(220);await q.tap('#assinaturaAplicar');
  await q.waitForSelector('#riEntregar');
  ok(!await q.isVisible('#tmFeito')&&await q.isVisible('.tm-resumo img'),'A assinatura apresenta o resumo e impede edições acidentais');
  await q.tap('#riEntregar');await q.waitForSelector('#riWrap',{state:'hidden'});
  const r=await ler(),dois=r.ris[1];
  ok(r.ris.length===2&&r.entregaTecnica?.ri===dois.id&&r.estado==='por_faturar'&&!r.dataFecho,'Apenas o relatório do regresso segue para conferência');
  ok(JSON.stringify(r.ris[0])===JSON.stringify(um),'O regresso no mesmo dia preserva integralmente o primeiro relatório');
  ok(dois.marcacao===segunda&&dois.totalMin===60&&dois.concluidaSim&&dois.assTec?.length>120&&!dois.assCli,'Intervenção de uma hora com a assinatura tátil do técnico');
  ok(dois.materiais.filter(x=>x.desc).length===1&&dois.materiais[0].stk&&dois.materiais[0].qtd==='1','Uma só unidade de stock');
  ok(await ateQue(async()=>await estado(segunda)==='feita'),'A segunda marcação foi dada por feita');
  ok(!T.ctx.erros.length,'Sem erros na segunda visita',T.ctx.erros);
  await T.ctx.close();
  // O caminho de preenchimento na folha completa também impede repetir o mesmo intervalo.
  const outro=PED(3);
  await bd.sql("update public.pedidos set dados=dados||jsonb_build_object('estado','visita_marcada','tipo','reparacao') where id='"+outro+"';insert into public.marcacoes(pedido_id,tipo,tecnicos,inicio,fim,estado,origem) select '"+outro+"','reparacao',array[id],'"+dia+" 17:00+00','"+dia+" 18:00+00','confirmada','escritorio' from public.tecnicos where nome='Técnico Teste'");
  const full=await entrar('17:00'),w=full.p;
  // Começar sem «Cheguei» também abre o registo rápido (28/12/2026): daí passa-se ao completo.
  await w.tap('#hjFila .td-agora button:has-text("Começar")');
  await w.waitForSelector('#tmFeito');await espera(700);await w.tap('#tmModo');
  await w.waitForSelector('#riIni-texto');await espera(700);
  await w.fill('#riFim-texto','1730');
  await w.tap('#riAjuda button:has-text("Preencher horas")');
  ok(await w.inputValue('#riFim-texto')==='17:30','Ao aplicar meia hora a caixa não volta à hora prevista');
  await w.tap('#riAjuda button:has-text("Preencher horas")');
  ok(await w.inputValue('#riDurTotal')==='0:30','Dois toques em Preencher horas não duplicam os minutos');
  ok(!full.ctx.erros.length,'Sem erros no formulário completo',full.ctx.erros);
  await full.ctx.close();
  await fim();
}catch(e){await rebentou(e);}
