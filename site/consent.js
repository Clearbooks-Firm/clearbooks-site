// Cookie consent for the Meta Pixel.
// The pixel (page views, plus one "Lead" event when a Health Check is finished) loads only after
// the visitor clicks Allow. Automatic button and form tracking stays off. The choice is saved in
// this browser, and any element with data-cookie-settings reopens the banner.
(function () {
  var KEY = 'cb_consent';
  var PIXEL = '1336311145128041';
  var T = {
    en: {
      label: 'Cookie preferences',
      msg: 'We use Meta cookies to measure how our ads perform. They only load if you allow them.',
      more: 'Privacy Policy',
      allow: 'Allow',
      decline: 'Decline'
    },
    es: {
      label: 'Preferencias de cookies',
      msg: 'Usamos cookies de Meta para medir el rendimiento de nuestros anuncios. Solo se cargan si usted lo permite.',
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
      '@media print{#cb-consent{display:none}}' +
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
      var hadAllowed = getChoice() === 'granted';
      setChoice('denied');
      hide();
      if (hadAllowed) location.reload(); // stop a pixel that already loaded on this page
    });
    yes.addEventListener('click', function () {
      setChoice('granted');
      hide();
      loadPixel();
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
    if (trigger) { e.preventDefault(); show(); }
  });

  var choice = getChoice();
  if (choice === 'granted') loadPixel();
  else if (choice !== 'denied') show();
})();
