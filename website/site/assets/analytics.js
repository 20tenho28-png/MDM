'use strict';
/*
 * Visitor statistics for the MDM website: Google Tag Manager (GTM-N96C2ZDF, the owner's container, 07/12/2026),
 * and, if ever filled in, Google Analytics 4 and Microsoft Clarity.
 *
 * With no IDs, this file does nothing: no banner, no cookies, no requests.
 * With an ID, visitors see a consent banner. Nothing loads until they accept (RGPD). The privacy page
 * («Cookies e estatísticas», text approved by the owner on 07/12/2026) explains it and has a button to
 * change the choice (#cookies-mudar).
 * Google consent mode: statistics granted on accept; advertising storage, ad user data and ad
 * personalisation stay denied (the banner only asks for statistics).
 * GTM receives the events below as dataLayer events ({event: name, ...params}).
 *
 * Events sent (both tools): call_click, whatsapp_click, email_click,
 * quote_open, quote_sent, quote_whatsapp, quote_email, calculator_open.
 */
(function () {
  const GTM_ID = 'GTM-N96C2ZDF';
  const GA4_ID = '';      // e.g. 'G-XXXXXXXXXX'
  const CLARITY_ID = '';  // e.g. 'abcd1234ef'
  if (!GTM_ID && !GA4_ID && !CLARITY_ID) return;

  const KEY = 'mdm-consent-v1';
  const en = document.documentElement.lang.startsWith('en');
  const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const set = v => { try { localStorage.setItem(KEY, v); } catch {} };

  let ready = false;
  function track(name, params) {
    if (!ready) return;
    if (GTM_ID) window.dataLayer.push(Object.assign({ event: name }, params || {}));
    if (GA4_ID && window.gtag) window.gtag('event', name, params || {});
    if (window.clarity) window.clarity('event', name);
  }
  window.mdmTrack = track;

  function load() {
    if (ready) return;
    ready = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    if (GTM_ID) {
      // etiqueta Google do contentor GTM, como o Gestor de Etiquetas a dá («Instale manualmente»)
      const g = document.createElement('script');
      g.async = true;
      g.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(GTM_ID);
      document.head.appendChild(g);
      window.gtag('js', new Date());
    }
    if (GA4_ID) {
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_ID);
      document.head.appendChild(s);
      if (!GTM_ID) window.gtag('js', new Date());
      window.gtag('config', GA4_ID, { anonymize_ip: true });
    }
    if (CLARITY_ID) {
      window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
      const c = document.createElement('script');
      c.async = true;
      c.src = 'https://www.clarity.ms/tag/' + encodeURIComponent(CLARITY_ID);
      document.head.appendChild(c);
    }
    if (/\/calculadora(\.html)?$/.test(location.pathname)) track('calculator_open');
  }

  function banner() {
    const box = document.createElement('div');
    box.className = 'consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', en ? 'Cookies' : 'Cookies');
    const privacy = en ? '/en/privacidade.html' : '/privacidade.html';
    box.innerHTML = (en
      ? '<p>We use statistics cookies to understand how the site is used and improve it. <a href="' + privacy + '">Privacy</a></p><div><button type="button" data-consent="no">Decline</button><button type="button" data-consent="yes">Accept</button></div>'
      : '<p>Usamos cookies de estatística para perceber como o site é usado e melhorá-lo. <a href="' + privacy + '">Privacidade</a></p><div><button type="button" data-consent="no">Recusar</button><button type="button" data-consent="yes">Aceitar</button></div>');
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-consent]');
      if (!b) return;
      set(b.dataset.consent);
      box.remove();
      if (b.dataset.consent === 'yes') load(); else clearCookies();
    });
    document.body.appendChild(box);
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('a, button');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (href.startsWith('tel:')) track('call_click', { location: a.closest('header, footer, .mobile-actions, main')?.tagName?.toLowerCase() || '' });
    // os botões do pedido também são ligações wa.me e mailto: têm de vir antes das regras gerais
    else if (a.id === 'send-whatsapp') track('quote_whatsapp');
    else if (a.id === 'send-email') track('quote_email');
    else if (href.includes('wa.me')) track('whatsapp_click');
    else if (href.startsWith('mailto:')) track('email_click');
    else if (a.hasAttribute('data-quote')) track('quote_open');
  }, true);

  const result = document.getElementById('delivery-result');
  if (result) {
    new MutationObserver(() => { if (!result.hidden) track('quote_sent'); })
      .observe(result, { attributes: true, attributeFilter: ['hidden'] });
  }

  // Política de privacidade: «Mudar a escolha» apaga a escolha guardada e volta a perguntar.
  document.addEventListener('click', e => {
    if (!e.target.closest('#cookies-mudar')) return;
    try { localStorage.removeItem(KEY); } catch {}
    stop();
    location.reload();
  });

  // Recusar, ou mudar a escolha, desliga a medição e apaga os cookies de estatística já criados neste domínio.
  function clearCookies() {
    const parts = location.hostname.split('.');
    const domains = [''].concat(parts.map((_, i) => '; domain=.' + parts.slice(i).join('.')).filter(d => d.split('.').length > 2));
    document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => /^(_ga|_gid|_gat|_clck|_clsk)/.test(n))
      .forEach(n => domains.forEach(d => { document.cookie = n + '=; Max-Age=0; path=/' + d; }));
  }
  function stop() {
    if (ready) window.gtag('consent', 'update', { analytics_storage: 'denied' });
    ready = false;
    clearCookies();
  }
  // A escolha mudou noutro separador: este também pára (e = null quando se apaga tudo).
  window.addEventListener('storage', e => {
    if ((e.key === KEY || e.key === null) && e.newValue !== 'yes') stop();
  });

  const choice = get();
  if (choice !== 'yes') clearCookies();
  if (choice === 'yes') load();
  else if (choice !== 'no') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner);
    else banner();
  }
})();
