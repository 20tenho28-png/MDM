# Website MDM

Public website of MDM Assistência Técnica: air conditioning, heat pumps,
ventilation, electrical work and maintenance in Greater Lisbon.

Static HTML/CSS/JS. Portuguese pages at the root, English pages under `en/`.

## Source

Imported on 10 Oct 2026 from the published site
<https://www.mdmassist.pt/>, exactly as
served (137 files). The first commit on this folder is that untouched copy, so
`git diff` against it shows every change made here.

## Run locally

```bash
cd website/site
python3 -m http.server 8080
# open http://localhost:8080/
```

Paths are absolute (`/assets/...`), so open the site through a server, not by
double-clicking `index.html`.

## Structure

| Path | What it is |
| --- | --- |
| `index.html`, `en/index.html` | Home page (PT / EN) |
| `obras.html`, `obras/*.html` | Gallery and 24 project pages |
| `servicos/*.html` | 5 service pages |
| `calculadora.html` | Air-conditioning sizing calculator (kW / BTU per room) |
| `privacidade.html` | Privacy page |
| `assets/site.js`, `assets/site.css` | Navigation, quote form, gallery |
| `assets/i18n.js` | PT → EN strings for text created by scripts |
| `assets/calculator*.{js,mjs,css}` | Calculator UI, sizing model and quote text |
| `assets/assistant.*` | Sends both quote forms through Netlify Forms (also holds the AI chat and visit booking of the old host, both off) |
| `assets/img/`, `assets/brands/`, `assets/fonts/` | Photos, brand logos, self-hosted fonts |

English pages are separate static files: a text change on a PT page must be
made on the matching `en/` page too.

## Visitor statistics

`assets/analytics.js` loads the owner's Google Tag Manager container
(`GTM-N96C2ZDF`) only after the visitor accepts the consent banner. Google
Analytics 4 and Microsoft Clarity stay off until their IDs are filled in at the
top of the file. Declining, or changing the choice on the privacy page, stops
the measurement and deletes the statistics cookies. If the tools change, update
`privacidade.html` and `en/privacidade.html` too.

Events sent: `call_click`, `whatsapp_click`, `email_click`, `quote_open`,
`quote_sent`, `quote_whatsapp`, `quote_email`, `calculator_open`.

## Quote forms

Both forms post to Netlify Forms (`orcamento` and `orcamento-comercial`,
declared in `formularios.html`), so they only send from the published site. The
WhatsApp, email and copy buttons work anywhere.

The AI assistant (`/api/chat`) and visit booking (`/api/availability`,
`/api/bookings`) belonged to the old host and are off. The old `/gestao` admin
area is not part of this copy.

## Before moving to a new domain

- Replace `https://www.mdmassist.pt` in
  canonical, Open Graph, hreflang and `sitemap.xml` with the new domain.
- Links, canonical URLs, hreflang, `og:url` and `sitemap.xml` all use the
  `.html` form (`/obras.html`), so the site works on any static host. The
  original host served `/obras` and redirected `.html`; this copy no longer
  depends on that.
