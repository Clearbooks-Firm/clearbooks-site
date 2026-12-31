// Consultation scheduler for /book/. Talks to /api/availability and /api/book.
(function(){
  var root = document.getElementById('booking');
  if (!root) return;
  // Each step (time, details, done, fail) is kept outside the page and added only while it is showing,
  // so search engines never read text for a state the visitor isn't in.
  var views = {}, parts = {};
  [].forEach.call(root.querySelectorAll('template[data-view]'), function(tp){
    var v = document.importNode(tp.content, true).firstElementChild;
    views[tp.getAttribute('data-view')] = parts[v.id] = v;
    [].forEach.call(v.querySelectorAll('[id]'), function(e){ parts[e.id] = e; });
    root.removeChild(tp);
  });
  var $ = function(id){ return parts[id] || document.getElementById(id); };

  var T = {
    en: {
      eyebrow: 'Free consultation', h1: 'Book a free consultation with Cristina Duran',
      lede: 'Pick a time for a 30-minute video call. No pressure and no obligation, in English or Spanish.',
      s1: 'Pick a time', s2: 'Your details', s3: 'Confirmed',
      pick: 'Choose a day and time', tz: 'Time zone', tzCommon: 'Common', tzAll: 'All time zones', loading: 'Loading open times…',
      days: 'Days with open times', timesFor: 'Open times on {d}',
      details: 'Your details', change: 'Change time', name: 'Full name', email: 'Work email', phone: 'Phone', company: 'Company name',
      revenue: 'Annual revenue range', choose: 'Choose one', notes: 'Notes or QuickBooks setup', opt: '(optional)',
      notesHint: 'Please don\'t include bank details, tax IDs, or passwords.',
      submit: 'Confirm my consultation', sending: 'Booking…', legal: 'We use your details to schedule and prepare for this call. Google Calendar will email your invitation. See our', privacy: 'Privacy Policy',
      done: 'You\'re booked', sent: 'Google Calendar is sending an invitation to {e}. If you don\'t see it, check your spam folder.',
      when: 'When', where: 'Where', length: '30 minutes, with Cristina Duran', join: 'Join with Google Meet', meetLater: 'Google Meet. The link is in your invitation.', ics: 'Download calendar file (.ics)',
      resch: 'Need to reschedule or cancel? Reply to the invitation, email', or: 'or call', another: 'Back to the homepage',
      failT: 'Online booking isn\'t available right now', failB: 'Please call us or send a message, and we\'ll set up a time with you.', call: 'Call (941) 564-9068', msg: 'Send a message', retry: 'Try again',
      taken: 'That time was just taken. Please choose another one. Your details are saved.',
      limit: 'You already have two upcoming consultations with this email. To change one, reply to its invitation or call (941) 564-9068.',
      rate: 'Too many tries in a short time. Please wait a minute and try again.',
      unsure: 'We couldn\'t confirm your booking. Please press the button again. If it already went through, you won\'t be booked twice.',
      down: 'We couldn\'t book this time. Please try again, call (941) 564-9068, or email alex@clearbooksfirm.com.',
      c1h: 'What we\'ll cover', c1p: 'Where your bookkeeping stands today, what reports you need, and which service fits.', c2h: 'Prefer to talk or write?',
      c3h: 'Check your books first', c3p: 'Get a score and your top risks in a few minutes, free.', c3a: 'Free Books Health Check →',
      fix: 'Please check the highlighted fields.',
      e_name: 'Enter your full name.', e_email: 'Enter a valid email address.', e_phone: 'Enter a valid phone number or leave this blank.', e_company: 'Please shorten this.', e_notes: 'Please shorten this to 1,500 characters.', e_revenue: 'Choose one of the options.'
    },
    es: {
      eyebrow: 'Consulta gratuita', h1: 'Agende una consulta gratuita con Cristina Duran',
      lede: 'Elija un horario para una videollamada de 30 minutos. Sin presión y sin compromiso, en inglés o español.',
      s1: 'Elija un horario', s2: 'Sus datos', s3: 'Confirmada',
      pick: 'Elija un día y una hora', tz: 'Zona horaria', tzCommon: 'Comunes', tzAll: 'Todas las zonas horarias', loading: 'Cargando horarios disponibles…',
      days: 'Días con horarios disponibles', timesFor: 'Horarios disponibles el {d}',
      details: 'Sus datos', change: 'Cambiar horario', name: 'Nombre completo', email: 'Correo de trabajo', phone: 'Teléfono', company: 'Nombre de la empresa',
      revenue: 'Ingresos anuales', choose: 'Elija uno', notes: 'Notas o configuración de QuickBooks', opt: '(opcional)',
      notesHint: 'No incluya datos bancarios, números de impuestos ni contraseñas.',
      submit: 'Confirmar mi consulta', sending: 'Agendando…', legal: 'Usamos sus datos para agendar y preparar esta llamada. Google Calendar le enviará la invitación por correo. Vea nuestra', privacy: 'Política de privacidad (en inglés)',
      done: 'Su consulta está agendada', sent: 'Google Calendar está enviando una invitación a {e}. Si no la ve, revise su carpeta de spam.',
      when: 'Cuándo', where: 'Dónde', length: '30 minutos, con Cristina Duran', join: 'Entrar con Google Meet', meetLater: 'Google Meet. El enlace está en su invitación.', ics: 'Descargar archivo de calendario (.ics)',
      resch: '¿Necesita cambiar o cancelar? Responda a la invitación, escriba a', or: 'o llame al', another: 'Volver al inicio (en inglés)',
      failT: 'La reserva en línea no está disponible en este momento', failB: 'Llámenos o envíenos un mensaje y acordaremos un horario con usted.', call: 'Llamar al (941) 564-9068', msg: 'Enviar un mensaje', retry: 'Intentar de nuevo',
      taken: 'Ese horario se acaba de ocupar. Elija otro. Sus datos están guardados.',
      limit: 'Ya tiene dos consultas próximas con este correo. Para cambiar una, responda a su invitación o llame al (941) 564-9068.',
      rate: 'Demasiados intentos en poco tiempo. Espere un minuto e intente de nuevo.',
      unsure: 'No pudimos confirmar su consulta. Presione el botón otra vez. Si ya se había agendado, no se agendará dos veces.',
      down: 'No pudimos agendar este horario. Intente de nuevo, llame al (941) 564-9068 o escriba a alex@clearbooksfirm.com.',
      c1h: 'De qué hablaremos', c1p: 'Cómo está su contabilidad hoy, qué reportes necesita y qué servicio le conviene.', c2h: '¿Prefiere llamar o escribir?',
      c3h: 'Revise sus libros primero', c3p: 'Reciba una calificación y sus riesgos principales en pocos minutos, gratis.', c3a: 'Revisión de libros gratis →',
      fix: 'Revise los campos marcados.',
      e_name: 'Escriba su nombre completo.', e_email: 'Escriba un correo válido.', e_phone: 'Escriba un teléfono válido o déjelo en blanco.', e_company: 'Escriba un texto más corto.', e_notes: 'Use un máximo de 1,500 caracteres.', e_revenue: 'Elija una de las opciones.'
    }
  };
  var COMMON = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Puerto_Rico'];

  var lang = new URLSearchParams(location.search).get('lang') === 'es' ? 'es' : 'en';
  var tz = 'America/New_York';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (e) {}
  var slots = [], day = null, start = null, booked = null, icsUrl = null, message = '', errors = [];

  function t(k, v){ var s = T[lang][k]; if (v) for (var x in v) s = s.replace('{' + x + '}', v[x]); return s; }
  function fmt(iso, o){ o.timeZone = tz; return new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', o).format(new Date(iso)); }
  function key(iso){ return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); }
  function timeOf(iso){ return fmt(iso, { hour: 'numeric', minute: '2-digit' }); }
  function fullWhen(iso){ return fmt(iso, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + ', ' + fmt(iso, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); }
  function offset(zone){
    try { return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(new Date()).filter(function(p){ return p.type === 'timeZoneName'; })[0].value; } catch (e) { return ''; }
  }

  function fillZones(){
    var sel = $('bk-tz'), all = [];
    try { all = Intl.supportedValuesOf('timeZone'); } catch (e) {}
    var top = COMMON.indexOf(tz) < 0 ? [tz].concat(COMMON) : COMMON;
    sel.textContent = '';
    [[t('tzCommon'), top], [t('tzAll'), all.filter(function(z){ return top.indexOf(z) < 0; })]].forEach(function(g){
      if (!g[1].length) return;
      var og = document.createElement('optgroup'); og.label = g[0];
      g[1].forEach(function(z){ var o = document.createElement('option'); o.value = z; o.textContent = z.replace(/_/g, ' ') + ' (' + offset(z) + ')'; og.appendChild(o); });
      sel.appendChild(og);
    });
    sel.value = tz;
  }

  function button(cls, pressed, onclick){
    var b = document.createElement('button'); b.type = 'button'; b.className = cls;
    if (pressed !== null) b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    b.addEventListener('click', onclick); return b;
  }

  function drawTimes(){
    var byDay = {}, order = [];
    slots.forEach(function(s){ var k = key(s); if (!byDay[k]){ byDay[k] = []; order.push(k); } byDay[k].push(s); });
    if (!byDay[day]) day = order[0] || null;
    var days = $('bk-days'), times = $('bk-times'); days.textContent = ''; times.textContent = '';
    order.forEach(function(k){
      var s = byDay[k][0], b = button('bk-day', k === day, function(){ day = k; drawTimes(); $('bk-days').querySelector('[aria-pressed="true"]').focus(); });
      [['bk-dow', fmt(s, { weekday: 'short' })], ['bk-num', fmt(s, { day: 'numeric' })], ['bk-mon', fmt(s, { month: 'short' })]].forEach(function(p){
        var e = document.createElement('span'); e.className = p[0]; e.textContent = p[1]; b.appendChild(e);
      });
      b.setAttribute('aria-label', fmt(s, { weekday: 'long', month: 'long', day: 'numeric' }));
      days.appendChild(b);
    });
    if (!day) return;
    $('bk-times-h').textContent = t('timesFor', { d: fmt(byDay[day][0], { weekday: 'long', month: 'long', day: 'numeric' }) });
    byDay[day].forEach(function(s){
      var b = button('bk-time', s === start, function(){ start = s; message = ''; show('details'); });
      b.textContent = timeOf(s); times.appendChild(b);
    });
  }

  function drawErrors(){
    ['name', 'email', 'phone', 'company', 'revenue', 'notes'].forEach(function(f){
      var bad = errors.indexOf(f) > -1, i = $('b-' + f), e = $('e-' + f);
      if (bad) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      e.hidden = !bad; e.textContent = bad ? t('e_' + f) : '';
    });
  }

  function drawMessage(){
    [['bk-msg-time', 'time'], ['bk-msg-form', 'details']].forEach(function(m){
      var on = message && view === m[1]; $(m[0]).hidden = !on; $(m[0]).textContent = on ? t(message) : '';
    });
  }

  var view = 'loading';
  function draw(){
    for (var v in views){
      var shown = views[v].parentNode === root;
      if (v === view && !shown) root.appendChild(views[v]);
      if (v !== view && shown) root.removeChild(views[v]);
    }
    $('bk-loading').textContent = view === 'loading' ? t('loading') : '';
    root.lang = lang; $('book-hero').lang = lang; document.querySelector('.contact-side').lang = lang;
    $('bk-hc').href = lang === 'es' ? '/health-check/?lang=es' : '/health-check/';
    document.querySelectorAll('[data-t]').forEach(function(e){ e.textContent = t(e.getAttribute('data-t')); });
    [].forEach.call(root.querySelectorAll('[data-lang]'), function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang ? 'true' : 'false'); });
    var step = view === 'done' ? 3 : view === 'details' ? 2 : 1;
    [].forEach.call($('bk-steps').children, function(li, i){ if (i + 1 === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
    fillZones(); drawTimes(); drawErrors(); drawMessage();
    if (start) $('bk-chosen').textContent = fullWhen(start);
    if (booked){
      $('bk-when').textContent = fullWhen(booked.start);
      $('bk-sent').textContent = t('sent', { e: booked.email });
      $('bk-meet').hidden = !booked.meetUrl; $('bk-meet-later').hidden = !!booked.meetUrl;
      if (booked.meetUrl){ $('bk-meet').href = booked.meetUrl; $('bk-meet-url').textContent = booked.meetUrl.replace('https://', ''); }
    }
  }
  function show(v){
    view = v; draw();
    var h = $('bk-' + v).querySelector('h2');
    if (h){ h.focus({ preventScroll: true }); root.scrollIntoView({ block: 'start' }); }
  }

  function load(then){
    return fetch('/api/availability', { headers: { Accept: 'application/json' } }).then(function(r){ if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function(d){ if (!Array.isArray(d.slots)) throw new Error('bad reply'); slots = d.slots; if (slots.indexOf(start) < 0) start = null; if (slots.length) then(); else show('fail'); })
      .catch(function(){ show('fail'); });
  }
  function first(){ view = 'loading'; draw(); load(function(){ view = 'time'; draw(); }); }

  $('bk-tz').addEventListener('change', function(){ tz = this.value; day = start ? key(start) : null; draw(); });
  [].forEach.call(root.querySelectorAll('[data-lang]'), function(b){ b.addEventListener('click', function(){ lang = b.getAttribute('data-lang'); draw(); }); });
  $('bk-change').addEventListener('click', function(){ message = ''; day = start ? key(start) : day; show('time'); });
  $('bk-retry').addEventListener('click', first);

  var form = $('bk-form');
  form.addEventListener('submit', function(e){
    e.preventDefault();
    var btn = $('bk-submit'), f = function(n){ return form.elements[n].value.trim(); };
    errors = []; message = '';
    if (f('name').length < 2) errors.push('name');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f('email'))) errors.push('email');
    if (errors.length) return bad();
    drawErrors(); drawMessage();
    btn.disabled = true; btn.textContent = t('sending');
    var email = f('email');
    fetch('/api/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      start: start, timezone: tz, language: lang, name: f('name'), email: email, phone: f('phone'), company: f('company'),
      revenue: form.elements.revenue.value, notes: f('notes'), website: form.elements.website.value
    }) }).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { s: r.status, d: d }; }); }, function(){ return { s: 0, d: {} }; })
      .then(function(r){
        var d = r.d; btn.disabled = false; btn.textContent = t('submit');
        if (r.s === 200 && d.ok){
          booked = d; booked.email = email;
          if (icsUrl) URL.revokeObjectURL(icsUrl);
          icsUrl = URL.createObjectURL(new Blob([d.ics], { type: 'text/calendar;charset=utf-8' })); $('bk-ics').href = icsUrl;
          form.reset(); if (window.cbTrack) cbTrack('consultation_booked'); return show('done');
        }
        if (d.error === 'taken'){ message = 'taken'; day = key(start); start = null; return load(function(){ show('time'); }); }
        if (d.error === 'invalid' && d.fields && d.fields.length){ errors = d.fields; return bad(); }
        message = d.error === 'limit' ? 'limit' : r.s === 429 ? 'rate' : (r.s === 0 || r.s === 502 || r.s === 504) ? 'unsure' : 'down';
        drawMessage();
      });
    function bad(){ message = 'fix'; drawErrors(); drawMessage(); var i = $('b-' + errors[0]); if (i) i.focus(); }
  });

  first();
})();
