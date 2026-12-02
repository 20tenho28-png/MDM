import re,json,pathlib,shutil,html,collections,subprocess,sys
ROOT=pathlib.Path('.'); SITE=ROOT/'site'; IMG=SITE/'assets/img'; SRC=ROOT/'assets/img/obras'; BASE='https://www.mdmassist.pt'
pages=[p for p in SITE.rglob('*.html') if p.name not in ('formularios.html','404.html')]
IMGTAG=re.compile(r'<img\b[^>]*>')
def attr(t,n):
    m=re.search(r'\b'+n+r'="([^"]*)"',t); return m.group(1) if m else None
stats=collections.Counter(); og_needed={}
# dicionário foto -> alt por língua
alts={'pt':{}, 'en':{}}
for p in pages:
    lang='en' if 'en' in p.relative_to(SITE).parts[:1] else 'pt'
    for t in IMGTAG.findall(p.read_text()):
        m=re.search(r'/assets/img/(foto-\d+)-\d+\.webp',attr(t,'src') or '')
        if m and attr(t,'alt'): alts[lang].setdefault(m.group(1),html.unescape(attr(t,'alt')))
def avif_wrap(s):
    def rep(m):
        pre,t=m.group(1),m.group(2)
        src=attr(t,'src') or ''; ss=attr(t,'srcset')
        if not re.search(r'/assets/img/foto-\d+-\d+\.webp$',src): return m.group(0)
        if pre.endswith('>') and re.search(r'<source[^>]*>$',pre): return m.group(0)
        urls=[u.strip() for u in (ss or src+' 1x').split(',')]
        new=[]
        for u in urls:
            path,_,d=u.partition(' '); name=pathlib.Path(path).name.replace('.webp','.avif')
            if not (SRC/name).exists(): return m.group(0)
            if not (IMG/name).exists(): shutil.copy2(SRC/name,IMG/name); stats['avif copiados']+=1
            new.append('/assets/img/'+name+(' '+d if d else ''))
        sizes=attr(t,'sizes'); stats['imgs com avif']+=1
        return pre+'<picture><source type="image/avif" srcset="'+', '.join(new)+'"'+(' sizes="'+sizes+'"' if sizes else '')+'>'+t+'</picture>'
    return re.sub(r'((?:<source[^>]*>)?)(<img\b[^>]*>)',rep,s)
for p in pages:
    s=p.read_text(); o=s
    lang='en' if p.relative_to(SITE).parts[0]=='en' else 'pt'
    if 'image/avif" srcset="/assets/img/foto-' not in s: s=avif_wrap(s)
    fotos=[]
    for t in IMGTAG.findall(s):
        m=re.search(r'/assets/img/(foto-\d+)-\d+\.webp',attr(t,'src') or '')
        if m and m.group(1) not in fotos: fotos.append(m.group(1))
    # og
    m=re.search(r'<meta property="og:image" content="'+re.escape(BASE)+r'/assets/img/(foto-\d+)-1600\.webp">',s)
    if m:
        foto=m.group(1)
        is_obra='obras' in p.relative_to(SITE).parts
        if is_obra and fotos: foto=fotos[0]
        elif foto=='foto-28' and fotos and p.name!='index.html': foto=fotos[0]
        og_needed[foto]=1
        url=f'{BASE}/assets/img/partilha-{foto}-1200x630.jpg'
        t=re.search(r'<meta property="og:title" content="([^"]*)"',s)
        alt=html.escape(alts[lang].get(foto) or (html.unescape(t.group(1)) if t else 'MDM'),quote=True)
        s=s.replace(m.group(0),f'<meta property="og:image" content="{url}"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="{alt}"><meta name="twitter:image" content="{url}"><meta name="twitter:image:alt" content="{alt}">')
        stats['og']+=1
    # ImageObject nas páginas de obra
    if 'obras' in p.relative_to(SITE).parts and fotos and '"ImageObject"' not in s:
        f=fotos[0]; d={"@context":"https://schema.org","@type":"ImageObject","contentUrl":f"{BASE}/assets/img/{f}-1600.webp","caption":alts[lang].get(f,''),"creator":{"@type":"Organization","name":"MDM Assistência Técnica","url":BASE+"/"},"creditText":"MDM Assistência Técnica","copyrightNotice":"MDM Assistência Técnica","inLanguage":"pt-PT" if lang=='pt' else "en"}
        s=s.replace('</head>','<script type="application/ld+json">'+json.dumps(d,ensure_ascii=False)+'</script></head>',1); stats['ImageObject']+=1
    if s!=o: p.write_text(s)
# sitemap com imagens
sm=SITE/'sitemap.xml'; x=sm.read_text()
if 'xmlns:image' not in x:
    x=x.replace('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">')
    def addimgs(m):
        loc=m.group(1); rel=loc[len(BASE):].lstrip('/'); f=SITE/(rel+'index.html' if rel=='' or rel.endswith('/') else rel)
        if not f.exists(): print('sem ficheiro',loc); return m.group(0)
        fotos=[]
        for t in IMGTAG.findall(f.read_text()):
            mm=re.search(r'/assets/img/(foto-\d+)-\d+\.webp',attr(t,'src') or '')
            if mm and mm.group(1) not in fotos: fotos.append(mm.group(1))
        stats['imagens no mapa']+=len(fotos)
        return m.group(0)+''.join(f'<image:image><image:loc>{BASE}/assets/img/{g}-1600.webp</image:loc></image:image>' for g in fotos)
    x=re.sub(r'<loc>([^<]+)</loc>(?:<lastmod>[^<]*</lastmod>)?',addimgs,x)
    sm.write_text(x)
css=SITE/'assets/site.css'; c=css.read_text()
if 'picture{display:contents}' not in c: css.write_text(c+'\n/* <picture> (AVIF com reserva WebP) não muda o desenho: as regras continuam a apanhar o <img> */\npicture{display:contents}\n')
json.dump(sorted(og_needed),open(sys.argv[1],'w'))
print(dict(stats),sorted(og_needed))
