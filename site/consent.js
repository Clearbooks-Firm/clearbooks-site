// Cookie consent for the Meta Pixel and Google Analytics.
// Both load only after the visitor clicks Allow. The choice is saved in this browser, and any
// element with data-cookie-settings reopens the banner.
// - Meta Pixel: page views, one "Lead" event when a Health Check is finished, and one
//   "health_check_report_emailed" event when a visitor emails themselves the report.
// - Google Analytics: page views, plus the six actions in EVENTS, sent by name only through
//   window.cbTrack(). Never names, emails, messages, answers, scores or anything from the books.
//   It runs only on clearbooksfirm.com. Anywhere else a small "Test mode" note shows instead.
(function () {
  var KEY = 'cb_consent';
  // 'granted' is the older choice, given when only Meta was used: those visitors are asked again.
  var ALLOWED = 'granted2', META_ONLY = 'granted';
  var PIXEL = '1336311145128041';
  var GA = 'G-4Z47ZCP706'; // Google Analytics measurement ID. Empty = Google Analytics stays off.
  var LIVE = location.hostname === 'clearbooksfirm.com';
  var EVENTS = {
    consultation_booked: 'Consultation booked',
    contact_message_sent: 'Contact message sent',
    health_check_finished: 'Health Check finished',
    health_check_report_emailed: 'Health Check report emailed',
    phone_tap: 'Phone number tapped',
    email_tap: 'Email address tapped'
  };
  var T = {
    en: {
      label: 'Cookie preferences',
      msg: 'We use Google and Meta cookies to see how people find and use this site and how our ads perform. They only load if you allow them.',
      more: 'Privacy Policy',
      allow: 'Allow',
      decline: 'Decline'
    },
    es: {
      label: 'Preferencias de cookies',
      msg: 'Usamos cookies de Google y Meta para saber cómo las personas encuentran y usan este sitio y cómo funcionan nuestros anuncios. Solo se cargan si usted lo permite.',
      more: 'Política de privacidad (en inglés)',
      allow: 'Permitir',
      decline: 'Rechazar'
    }
  };

  function getChoice() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function setChoice(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function lang() { return (document.documentElement.lang || 'en').slice(0, 2).toLowerCase() === 'es' ? 'es' : 'en'; }

  function loadPixel() {
    if (window.fbq) return;
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('set', 'autoConfig', false, PIXEL);
    fbq('init', PIXEL);
    fbq('track', 'PageView');
  }

  // Page address without its query string, except the tags that say which ad or link brought the visit
  function cleanUrl(url) {
    try {
      var u = new URL(url), keep = new URLSearchParams();
      u.searchParams.forEach(function (v, k) { if (/^(utm_[a-z_]+|gclid|fbclid)$/.test(k)) keep.append(k, v); });
      var q = keep.toString();
      return u.origin + u.pathname + (q ? '?' + q : '');
    } catch (e) { return ''; }
  }

  function loadAnalytics() {
    if (!GA || !LIVE || window.gtag) return;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    // These must come first and use "set". Google starts the tag by itself and then ignores
    // anything passed with "config", so settings placed there have no effect.
    gtag('consent', 'default', {
      ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted'
    });
    gtag('set', {
      page_location: cleanUrl(location.href),
      page_referrer: cleanUrl(document.referrer),
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    gtag('js', new Date());
    gtag('config', GA);
    var sc = document.createElement('script');
    sc.async = true;
    sc.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA;
    document.head.appendChild(sc);
  }

  // Clears the cookies Google Analytics set, when someone changes their mind
  function clearAnalytics() {
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!/^_ga(_|$)/.test(name)) return;
      ['', '; domain=' + location.hostname, '; domain=.' + location.hostname].forEach(function (d) {
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d;
      });
    });
  }

  function loadAll() { loadPixel(); loadAnalytics(); }

  function testNote(text) {
    var old = document.getElementById('cb-test-note');
    if (old) old.parentNode.removeChild(old);
    var n = document.createElement('div');
    n.id = 'cb-test-note';
    n.setAttribute('role', 'status');
    n.textContent = text;
    document.body.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 6000);
  }

  // Counts one action by name. Takes no details on purpose.
  window.cbTrack = function (name) {
    try {
      if (!EVENTS.hasOwnProperty(name) || getChoice() !== ALLOWED) return;
      if (!LIVE) testNote('Test mode: would count "' + EVENTS[name] + '"');
      else if (window.gtag) gtag('event', name);
    } catch (e) {}
  };

  function addStyles() {
    if (document.getElementById('cb-consent-style')) return;
    var css =
      '#cb-consent{position:fixed;left:16px;bottom:16px;z-index:2147483646;max-width:420px;' +
      'background:#FBFCF9;color:#16241F;border:1px solid rgba(22,36,31,.18);border-radius:8px;' +
      'box-shadow:0 18px 40px -16px rgba(22,36,31,.35);padding:16px 18px;' +
      'font:400 .88rem/1.5 "IBM Plex Sans",-apple-system,BlinkMacSystemFont,sans-serif}' +
      '#cb-consent p{margin:0 0 12px;color:#4A5750}' +
      '#cb-consent a{color:#2F5D50;font-weight:600}' +
      '#cb-consent .cb-actions{display:flex;gap:10px}' +
      '#cb-consent button{flex:1;min-height:44px;padding:10px 16px;border-radius:4px;cursor:pointer;' +
      'font:600 .9rem "IBM Plex Sans",-apple-system,BlinkMacSystemFont,sans-serif;border:1px solid transparent}' +
      '#cb-consent .cb-decline{background:#16241F;color:#F6FAF7}' +
      '#cb-consent .cb-allow{background:#2F5D50;color:#F6FAF7}' +
      '#cb-consent button:focus-visible,#cb-consent a:focus-visible{outline:2px solid #2F5D50;outline-offset:2px}' +
      '@media(max-width:520px){#cb-consent{left:12px;right:12px;bottom:12px;max-width:none}}' +
      '#cb-test-note{position:fixed;left:50%;top:84px;transform:translateX(-50%);z-index:2147483647;' +
      'background:#16241F;color:#F6FAF7;border-radius:4px;padding:10px 16px;max-width:90vw;' +
      'font:500 .88rem/1.4 "IBM Plex Sans",-apple-system,BlinkMacSystemFont,sans-serif}' +
      '@media print{#cb-consent,#cb-test-note{display:none}}' +
      '[data-cookie-settings]{background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer;text-decoration:none}' +
      '[data-cookie-settings]:hover{text-decoration:underline}';
    var st = document.createElement('style');
    st.id = 'cb-consent-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function hide() {
    var el = document.getElementById('cb-consent');
    if (el) el.parentNode.removeChild(el);
  }

  function show() {
    hide();
    var t = T[lang()];
    var el = document.createElement('div');
    el.id = 'cb-consent';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', t.label);
    var p = document.createElement('p');
    p.appendChild(document.createTextNode(t.msg + ' '));
    var a = document.createElement('a');
    a.href = '/privacy/';
    a.textContent = t.more;
    p.appendChild(a);
    var row = document.createElement('div');
    row.className = 'cb-actions';
    var no = document.createElement('button');
    no.type = 'button'; no.className = 'cb-decline'; no.textContent = t.decline;
    var yes = document.createElement('button');
    yes.type = 'button'; yes.className = 'cb-allow'; yes.textContent = t.allow;
    no.addEventListener('click', function () {
      var before = getChoice();
      setChoice('denied');
      clearAnalytics();
      hide();
      if (before === ALLOWED || before === META_ONLY) location.reload(); // stop what already loaded on this page
    });
    yes.addEventListener('click', function () {
      setChoice(ALLOWED);
      hide();
      loadAll();
    });
    row.appendChild(no);
    row.appendChild(yes);
    el.appendChild(p);
    el.appendChild(row);
    document.body.appendChild(el);
  }

  addStyles();
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest && e.target.closest('[data-cookie-settings]');
    if (trigger) { e.preventDefault(); show(); return; }
    var link = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="mailto:"]');
    if (link) cbTrack(link.getAttribute('href').indexOf('tel:') === 0 ? 'phone_tap' : 'email_tap');
  });

  var choice = getChoice();
  if (choice === ALLOWED) loadAll();
  else if (choice !== 'denied') {
    if (choice === META_ONLY) loadPixel();
    show();
  }
})();
