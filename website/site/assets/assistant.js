'use strict';
(()=>{
 const tr=s=>window.MDM?.t(s)||s,language=document.documentElement.lang.startsWith('en')?'en':'pt';
 const $=s=>document.querySelector(s);
 let capabilities=null,messages=[],draft=null,busy=false,controller=null,requestId=null,fingerprint='',reference=null,selectedSlot=null;
 async function api(path,data){const r=await fetch(path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(30000)});let value;try{value=await r.json()}catch{throw Error('service_unavailable')}if(!r.ok)throw Error(value.code||'service_unavailable');return value;}
 const statusReady=!$('#assistant-form')?Promise.resolve(null):api('/api/status').then(c=>{capabilities=c;const state=$('#assistant-state');if(state)state.textContent=tr(c.ai?'IA · Português e English':'Conversa com IA ainda indisponível');return c}).catch(()=>{const state=$('#assistant-state');if(state)state.textContent=tr('Ligação indisponível');return null});
 function say(role,content){const el=document.createElement('div');el.className='assistant-message '+(role==='user'?'assistant-question':'assistant-answer');const b=document.createElement('b'),p=document.createElement('p');b.textContent=role==='user'?tr('Você'):'MDM';p.textContent=content;el.append(b,p);$('#assistant-messages').append(el);el.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return el;}
 function setBusy(value){busy=value;$('#assistant-send').disabled=value;$('#assistant-input').disabled=value;document.querySelectorAll('[data-prompt]').forEach(b=>b.disabled=value);$('#assistant-state').textContent=tr(value?'A preparar a resposta…':capabilities?.ai?'IA · Português e English':'Conversa com IA ainda indisponível');}
 async function send(content){
  if(busy||!content.trim())return;const input=$('#assistant-input');$('#assistant-error').textContent='';await statusReady;
  if(!capabilities?.ai){$('#assistant-error').textContent=tr('A conversa com IA ainda não está disponível. Pode preparar e enviar o pedido pelo formulário.');input.value=content;return;}
  if(messages.length>=24){$('#assistant-error').textContent=tr('Para continuar, prepare o pedido ou comece uma nova conversa.');return;}
  const current={role:'user',content:content.trim().slice(0,2000)};say('user',current.content);messages.push(current);input.value='';setBusy(true);
  try{controller=new AbortController();const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,language,consent:true}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])});let value;try{value=await response.json()}catch{throw Error('service_unavailable')}if(!response.ok)throw Error(value.code||'service_unavailable');messages.push({role:'assistant',content:value.reply});draft=value.draft;say('assistant',value.reply);$('#assistant-prepare').textContent=tr(value.ready?'Rever e enviar o meu pedido':'Preparar pedido técnico');}
  catch(e){if(e.name!=='AbortError'){$('#assistant-error').textContent=tr(e.message==='rate_limited'?'Atingiu o limite de mensagens. Pode continuar pelo formulário.':'Não foi possível obter resposta. A sua mensagem ficou no campo para tentar de novo.');input.value=current.content;messages.pop();}}
  finally{controller=null;setBusy(false);input.focus();}
 }
 $('#assistant-form')?.addEventListener('submit',e=>{e.preventDefault();send($('#assistant-input').value)});
 $('#assistant-input')?.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send(e.currentTarget.value)}});
 document.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',()=>send(tr(b.dataset.prompt))));
 $('#assistant-reset')?.addEventListener('click',()=>{controller?.abort();messages=[];draft=null;$('#assistant-messages').replaceChildren();say('assistant',tr('Pretende instalar um sistema AVAC, programar manutenção ou solicitar diagnóstico de avaria?'));$('#assistant-error').textContent='';$('#assistant-input').value='';$('#assistant-input').focus()});
 $('#assistant-prepare')?.addEventListener('click',()=>{openQuote(draft?.purpose||'',draft?.service||'');if(draft?.location)field('location').value=draft.location;const context=draft?.details||$('#assistant-input')?.value||messages.filter(m=>m.role==='user').map(m=>m.content).join('\n');if(context)field('details').value=context.slice(0,1500);});
 const errors={invalid_request:'Verifique os dados e a autorização de envio.',session_expired:'A sessão expirou. Atualize a página antes de enviar.',rate_limited:'Recebemos vários pedidos. Aguarde antes de voltar a tentar.',slot_unavailable:'Este horário já não está disponível. Escolha outro.',service_unavailable:'Não foi possível concluir. Os seus dados continuam no formulário para tentar novamente.'};
 /* Envio direto pelo Netlify Forms (o site está alojado no Netlify): dois formulários, declarados em /formularios.html
    para o Netlify os registar, cada um com o seu aviso por email no painel do Netlify (Forms, Submission notifications).
    Avarias vão para «orcamento»; instalação, manutenção e avaliação técnica para «orcamento-comercial». Os nomes dos
    campos são os desses formulários. O email da equipa vai sempre em português. */
 const comercial=p=>p!=='Avaria';
 function triagem(p,s){
  if(p==='Avaria')return 'P4 · Avaria'+({'Ar condicionado':' AC','Bombas de calor':' bomba de calor','Eletricidade':' elétrica','Ventilação':' ventilação'}[s]||'');
  if(p==='Manutenção'||s==='Manutenção e assistência')return 'P2 · Manutenção preventiva';
  if(p==='Aconselhamento')return 'P5 · Avaliação técnica';
  return {'Ar condicionado':'P1 · Montagem AC','Bombas de calor':'P1 · Bomba de calor','Eletricidade':'P3 · Eletricista certificado','Ventilação':'P4 · Ventilação'}[s]||'P1 · Instalação';
 }
 /* a referência que o cliente vê e que vai no assunto: AAMMDD-HHMM-XXXX; o mesmo pedido enviado outra vez leva a mesma */
 function novaReferencia(){const d=new Date(),z=n=>String(n).padStart(2,'0');return String(d.getFullYear()).slice(2)+z(d.getMonth()+1)+z(d.getDate())+'-'+z(d.getHours())+z(d.getMinutes())+'-'+crypto.randomUUID().slice(0,4).toUpperCase();}
 /* isco para robôs: invisível, fora do ecrã; se vier preenchido, o Netlify marca o pedido como spam */
 const isco=document.createElement('p');isco.setAttribute('aria-hidden','true');isco.style.cssText='position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden';
 isco.innerHTML='<label>Não preencher <input name="bot-field" tabindex="-1" autocomplete="off"></label>';$('#quote-form')?.append(isco);
 $('#send-direct')?.addEventListener('click',async()=>{
  const button=$('#send-direct'),status=$('#request-status');status.textContent='';
  if(!$('#request-consent').checked){status.textContent=tr('Confirme que autoriza o envio do pedido à MDM.');$('#request-consent').focus();return;}
  const purpose=getValue('purpose'),service=getValue('service'),local=getValue('location');
  const next=JSON.stringify([purpose,service,local,getValue('space'),getValue('details'),getValue('name'),getValue('phone'),getValue('email'),projectContext]);
  if(next!==fingerprint){requestId=novaReferencia();fingerprint=next;reference=null;}
  const mensagem=['Referência: '+requestId,'Pedido: '+purpose,'Solução: '+service,'Espaço: '+getValue('space'),'Localidade: '+local,
   'Língua do site: '+(language==='en'?'inglês':'português')].concat(projectContext?['Obra de referência: '+projectContext]:[])
   .concat(getValue('details')?['','Detalhes:',getValue('details')]:[]).join('\n');
  const campos={'form-name':comercial(purpose)?'orcamento-comercial':'orcamento',subject:'['+triagem(purpose,service)+'] Pedido '+requestId+': '+purpose+', '+service+' · '+local,
   pagina:window.location.pathname,triagem:'['+triagem(purpose,service)+']',potencia:'',estimativa:'',nome:getValue('name'),email:getValue('email'),
   telefone:getValue('phone'),servico:purpose+': '+service,mensagem,'bot-field':isco.querySelector('input').value};
  const locked=[...$('#quote-form').querySelectorAll('input,select,textarea,button')].map(el=>[el,el.disabled]);locked.forEach(([el])=>el.disabled=true);$('#quote-form').dataset.sending='true';button.textContent=tr('A enviar…');
  try{
   const r=await fetch('/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(campos).toString(),signal:AbortSignal.timeout(30000)});
   if(!r.ok)throw Error('service_unavailable');
   reference=requestId;$('#delivery-result').hidden=false;$('#request-reference').textContent=reference;button.textContent=tr('Pedido recebido');
   $('#booking-note').textContent=tr('A MDM irá contactá-lo para avaliar o pedido e combinar uma visita, se necessária.');
   $('#booking-result').textContent='';$('#booking-slots').replaceChildren();$('#booking-address-label').hidden=true;$('#confirm-booking').hidden=true;
  }
  catch(e){status.textContent=tr(errors[e.message]||errors.service_unavailable);button.textContent=tr('Enviar pedido à MDM');button.disabled=false;}
  finally{locked.forEach(([el,disabled])=>el.disabled=disabled);button.disabled=!!reference;delete $('#quote-form').dataset.sending;}
  /* os campos estiveram desativados e o foco perdeu-se: vai para a confirmação, ou volta ao botão se falhou */
  const title=$('#delivery-result h3');if(reference&&title){title.tabIndex=-1;title.focus();}else button.focus();
 });
 $('#quote-form')?.addEventListener('input',()=>{if(reference){$('#delivery-result').hidden=true;$('#send-direct').disabled=false;$('#send-direct').textContent=tr('Enviar pedido à MDM');reference=null;}});
 $('#quote-form')?.addEventListener('mdm:quote-open',()=>{if(reference){$('#delivery-result').hidden=true;$('#send-direct').disabled=false;$('#send-direct').textContent=tr('Enviar pedido à MDM');reference=null;}$('#request-status').textContent='';$('#request-consent').checked=false;});
 async function loadSlots(){
  const note=$('#booking-note');try{const availability=await api('/api/availability');if(!availability.enabled){note.textContent=tr('A MDM irá contactá-lo para avaliar o pedido e combinar uma visita, se necessária.');return;}if(!availability.slots.length){note.textContent=tr('Não há horários disponíveis nos próximos dias. A MDM irá combinar a visita consigo.');return;}
   note.textContent=tr('Escolha uma visita. Horas de Lisboa.');selectedSlot=null;const format=new Intl.DateTimeFormat(language==='en'?'en-GB':'pt-PT',{timeZone:availability.timezone,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
   availability.slots.forEach(slot=>{const b=document.createElement('button');b.type='button';b.textContent=format.format(slot.start);b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>{document.querySelectorAll('#booking-slots button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));selectedSlot=slot;$('#booking-address-label').hidden=false;$('#confirm-booking').hidden=false;$('#confirm-booking').disabled=false;});$('#booking-slots').append(b);});
  }catch{note.textContent=tr('Não foi possível consultar os horários. O seu pedido foi recebido e a MDM irá contactá-lo.');}
 }
 $('#confirm-booking')?.addEventListener('click',async()=>{if(!reference||!selectedSlot)return;if($('#booking-address').value.trim().length<8){$('#booking-result').textContent=tr('Indique a morada e o código postal da visita.');$('#booking-address').focus();return;}const button=$('#confirm-booking');button.disabled=true;try{const result=await api('/api/bookings',{requestId:reference,id:crypto.randomUUID(),start:selectedSlot.start,address:$('#booking-address').value.trim(),consent:true});$('#booking-result').textContent=tr('Visita confirmada para ')+new Intl.DateTimeFormat(language==='en'?'en-GB':'pt-PT',{timeZone:'Europe/Lisbon',dateStyle:'medium',timeStyle:'short'}).format(result.booking.start)+tr(' (hora de Lisboa).');$('#booking-slots').replaceChildren();button.hidden=true;}catch(e){$('#booking-result').textContent=tr(errors[e.message]||errors.service_unavailable);$('#booking-slots').replaceChildren();await loadSlots();}});
 /* Pedido curto da página inicial (#short-dialog): o que precisa, nome e telefone, num só ecrã. Vai para os mesmos
    formulários do Netlify, com os mesmos campos; avaria → «orcamento», o resto → «orcamento-comercial».
    Nada vem escolhido, a não ser que o botão da página já o diga («Pedir manutenção»); quem não escolhe segue como
    avaliação técnica, com uma nota na mensagem. Com «Avaria» escolhida aparece o botão de ligar, com o horário ao lado. */
 const sheet=$('#short-dialog'),shortForm=$('#short-form');
 if(sheet&&shortForm){
  const needs=[...shortForm.querySelectorAll('[data-need]')],call=$('#short-call'),erro=$('#short-error'),send=$('#short-send'),chosen=$('#short-service');
  const nome=shortForm.elements['short-name'],tel=shortForm.elements['short-phone'];
  let service='',project='',tocou=false,opener=null,ref=null,print='',sent=false;
  const need=()=>needs.find(b=>b.getAttribute('aria-pressed')==='true')?.dataset.need||'';
  const setNeed=v=>{needs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.need===v)));call.hidden=v!=='Avaria';};
  needs.forEach(b=>b.addEventListener('click',()=>{tocou=true;setNeed(b.dataset.need);}));
  setNeed('');
  const isco2=document.createElement('p');isco2.setAttribute('aria-hidden','true');isco2.style.cssText='position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden';
  isco2.innerHTML='<label>Não preencher <input name="bot-field" tabindex="-1" autocomplete="off"></label>';shortForm.append(isco2);
  window.mdmShort={open(purpose,svc,proj){
   opener=document.activeElement;
   if(sent){sent=false;$('#short-done').hidden=true;$('#short-fields').hidden=false;}
   if(needs.some(b=>b.dataset.need===purpose))setNeed(purpose);else if(!tocou)setNeed('');
   service=svc||'';project=proj||'';chosen.textContent=tr(service);chosen.hidden=!service;erro.textContent='';
   if(!sheet.open)sheet.showModal();
   sheet.scrollTop=0;$('#short-title').focus();
  }};
  shortForm.querySelector('.short-close').addEventListener('click',()=>sheet.close());
  $('#short-ok').addEventListener('click',()=>sheet.close());
  sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close();});
  sheet.addEventListener('close',()=>opener?.focus?.());
  shortForm.addEventListener('submit',async e=>{
   e.preventDefault();erro.textContent='';[nome,tel].forEach(el=>{el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');});
   const falha=(m,el)=>{erro.textContent=tr(m);el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby','short-error');el.focus();};
   if(nome.value.trim().length<2)return falha('Indique o seu nome.',nome);
   if(!/^[+\d\s().-]{9,24}$/.test(tel.value.trim())||tel.value.replace(/\D/g,'').length<9)return falha('Indique um telefone com pelo menos 9 dígitos.',tel);
   const escolha=need(),purpose=escolha||'Aconselhamento',svc=service||'Ainda não sei',tag=triagem(purpose,svc);
   const next=JSON.stringify([purpose,svc,nome.value.trim(),tel.value.trim(),project]);
   if(next!==print){ref=novaReferencia();print=next;}
   const mensagem=['Referência: '+ref,'Pedido: '+purpose,'Solução: '+svc,'Pedido curto pelo site: ligar ao cliente','Língua do site: '+(language==='en'?'inglês':'português')]
    .concat(escolha?[]:['Nota: o cliente não escolheu o que precisa'],project?['Obra de referência: '+project]:[]).join('\n');
   const campos={'form-name':comercial(purpose)?'orcamento-comercial':'orcamento',subject:'['+tag+'] Pedido '+ref+': '+purpose+', '+svc+' · ligar '+tel.value.trim(),
    pagina:window.location.pathname,triagem:'['+tag+']',potencia:'',estimativa:'',nome:nome.value.trim(),email:'',telefone:tel.value.trim(),
    servico:purpose+': '+svc,mensagem,'bot-field':isco2.querySelector('input').value};
   send.disabled=true;send.textContent=tr('A enviar…');
   try{
    const r=await fetch('/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(campos).toString(),signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw Error('service_unavailable');
    sent=true;$('#short-reference').textContent=ref;$('#short-fields').hidden=true;$('#short-done').hidden=false;$('#short-done-title').focus();
    window.mdmTrack?.('quote_sent');
   }
   catch{erro.textContent=tr('Não foi possível enviar. Ligue 218 935 050 ou tente de novo.');}
   finally{send.disabled=false;send.textContent=tr('Pedir contacto');}
   if(!sent)send.focus();
  });
 }
 document.querySelectorAll('.language-switch a').forEach(a=>a.addEventListener('click',()=>{const url=new URL(a.href);url.hash=location.hash;a.href=url.href;try{localStorage.setItem('mdm-language',a.lang)}catch{}}));
})();
