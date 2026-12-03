import re,pathlib
exec(open('agrupa_obras.py').read().split("L={'pt'")[0].split('G={')[0])  # só os imports e caminhos
G={ 'ar-condicionado':['escritorio-com-vista-para-a-ponte','unidade-midea-sobre-moscavide','par-de-unidades-em-cobertura','vrf-ao-lado-do-solar-termico','central-de-sete-unidades','cozinha-em-acabamento-escuro','sala-com-mobiliario-protegido','quarto-com-cortinados-claros','mural-em-parede-lisa','unidade-de-condutas-em-teto','montagem-em-consola','substituicao-em-rua-comercial','tubagem-a-prumo-no-terraco','tres-unidades-em-pavilhao','parque-de-unidades-em-pavilhao'],
 'bombas-de-calor':['bomba-de-calor-para-moradia','chiller-e-deposito-na-varanda','termoacumulador-em-armario'],
 'ventilacao':['condutas-espiraladas-em-fachada','grupo-de-aspiracao-em-cave','revisao-de-conduta-em-teto-falso','parque-de-unidades-em-pavilhao'],
 'eletricidade':['unidade-suspensa-quadro-aberto'],
 'manutencao':['diagnostico-com-a-maquina-aberta','reparacao-no-telhado','revisao-de-conduta-em-teto-falso']}
TODAS={'pt':lambda n,s:f'Ver as {n} obras de {s}','en':lambda n,s:f'See all {n} {s} projects'}
NOME={'pt':{'ar-condicionado':'ar condicionado'},'en':{'ar-condicionado':'air conditioning'}}
MAX=6
tit={}
for lang,pre in (('pt',''),('en','/en')):
    lista=(pathlib.Path('site')/('en' if lang=='en' else '.')/'obras.html').read_text()
    tit[lang]={m.group(1):m.group(2) for m in re.finditer(r'<a class="project-card"[^>]*href="'+pre+r'/obras/([\w-]+)\.html">.*?<h3>([^<]*)</h3>',lista,re.S)}
    assert len(tit[lang])==24
n=0
for f in pathlib.Path('site').rglob('*.html'):
    s=f.read_text()
    m=re.search(r'<div class="nav-panel" id="nav-p1">(.*?)</div>',s,re.S)
    if not m or 'mega-works' in s: continue
    lang='en' if f.relative_to('site').parts[0]=='en' else 'pt'; pre='/en' if lang=='en' else ''
    painel=m.group(1)
    p2=re.search(r'<div class="nav-item"><button type="button" class="nav-drop" aria-expanded="false" aria-controls="nav-p2">[^<]*</button><div class="nav-panel" id="nav-p2">(.*?)</div></div>',s,re.S); assert p2,f
    todas=re.match(r'<a href="'+pre+r'/obras\.html"[^>]*>[^<]*</a>',p2.group(1)); assert todas,f
    for sv,obras in G.items():
        a=re.search(r'<a href="'+pre+r'/servicos/'+sv+r'\.html"((?: aria-current="page")?)>([^<]*)</a>',painel); assert a,(f,sv)
        sub=re.search(r'<a class="nav-sub" href="'+pre+r'/servicos/'+sv+r'\.html#obras-servico">([^<]*)</a>',painel); assert sub,(f,sv)
        linhas=''.join(f'<a href="{pre}/obras/{o}.html">{tit[lang][o]}</a>' for o in obras[:MAX])
        if len(obras)>MAX: linhas+=f'<a class="mega-all" href="{pre}/servicos/{sv}.html#obras-servico">'+TODAS[lang](len(obras),NOME[lang][sv])+'</a>'
        novo=f'<a href="{pre}/servicos/{sv}.html"{a.group(1)} data-mega="{sv}">{a.group(2)}</a>'+sub.group(0)+f'<div class="mega-works" data-mega-panel="{sv}"><p>{sub.group(1)}</p>{linhas}</div>'
        painel=painel.replace(a.group(0)+sub.group(0),novo)
    painel+=todas.group(0)
    s=s[:m.start(1)]+painel+s[m.end(1):]
    s=s.replace(p2.group(0),'')
    f.write_text(s); n+=1
print('paginas',n)
