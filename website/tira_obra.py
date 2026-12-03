import re,pathlib
SITE=pathlib.Path('site'); SLUG='tubagem-a-prumo-no-terraco'
card=lambda pre:re.compile(r'<a class="project-card"[^>]*href="'+pre+r'/obras/'+SLUG+r'\.html">.*?</a>',re.S)
def get_card(lista,pre,slug): return re.search(r'<a class="project-card"[^>]*href="'+pre+r'/obras/'+slug+r'\.html">.*?</a>',lista,re.S).group(0)
for lang,pre,base in (('pt','',SITE),('en','/en',SITE/'en')):
    (base/'obras'/f'{SLUG}.html').unlink()
    lista=(base/'obras.html').read_text()
    subst=[get_card(lista,pre,'bomba-de-calor-para-moradia'),get_card(lista,pre,'chiller-e-deposito-na-varanda')]
    # lista geral e página de ar condicionado: sai o cartão
    for f in (base/'obras.html',base/'servicos/ar-condicionado.html'):
        s=f.read_text(); s,k=card(pre).subn('',s); assert k==1,(f,k); f.write_text(s)
    # páginas de obra que a mostravam em «outras intervenções»: entra outra obra de fachadas e terraços
    for f in (base/'obras').glob('*.html'):
        s=f.read_text()
        if SLUG not in s: continue
        rel=s[s.index('<section class="section wrap related">'):]
        novo=next(c for c in subst if 'class="project-card"' in c and ('href="'+re.search(r'href="([^"]+)"',c).group(1)+'"><div class="project-image"') not in rel and re.search(r'/obras/([\w-]+)\.html',c).group(1)!=f.stem)
        s,k=card(pre).subn(lambda m:novo,s); assert k==1 and SLUG not in s,(f,k); f.write_text(s)
# contagens e menu, em todas as páginas
T=[('Ver as 24 obras','Ver as 23 obras'),('See all 24 projects','See all 23 projects'),('Ver as 15 obras de ar condicionado','Ver as 14 obras de ar condicionado'),('See all 15 air conditioning projects','See all 14 air conditioning projects'),
   ('15 obras<br>de ar condicionado.','14 obras<br>de ar condicionado.'),('15 air conditioning<br>projects.','14 air conditioning<br>projects.'),('Explorar as 24 obras','Explorar as 23 obras'),('Explore all 24 projects','Explore all 23 projects')]
CALC={'pt':('/calculadora.html','Calculadora de potência'),'en':('/en/calculadora.html','Output calculator')}
n=0
for f in SITE.rglob('*.html'):
    s=f.read_text(); o=s
    for a,b in T: s=s.replace(a,b)
    if f.name=='obras.html' and f.parent.name in ('site','en'):
        s=re.sub(r'\b24 (obras|projects|instalações|registos|MDM installations|installation)',r'23 \1',s)
    lang='en' if f.relative_to(SITE).parts[0]=='en' else 'pt'; href,txt=CALC[lang]
    m=re.search(r'<a class="nav-plain" href="[^"]*contactos\.html"',s)
    if m and f'class="nav-plain" href="{href}"' not in s:
        atual=' aria-current="page"' if f.name=='calculadora.html' else ''
        s=s[:m.start()]+f'<a class="nav-plain" href="{href}"{atual}>{txt}</a>'+s[m.start():]
    if s!=o: f.write_text(s); n+=1
print('paginas alteradas',n)
sm=SITE/'sitemap.xml'; x=sm.read_text()
x,k=re.subn(r'<url><loc>https://www\.mdmassist\.pt(?:/en)?/obras/'+SLUG+r'\.html</loc>.*?</url>','',x,flags=re.S); assert k==2; sm.write_text(x)
