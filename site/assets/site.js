// ClearBooks Firm: shared scripts for the marketing pages.
// Each block only runs when its elements are on the page.
(function(){
  // Copyright year
  document.querySelectorAll('.js-year').forEach(function(e){ e.textContent = new Date().getFullYear(); });

  // Old homepage links (/#calculator, /#about, ...) now live on their own pages
  var p = location.pathname;
  if ((p === '/' || p === '/index.html') && location.hash){
    var moved = {
      '#calculator': '/pricing/',
      '#monthly-bookkeeping': '/services/monthly-bookkeeping/',
      '#cleanup': '/services/cleanup-catch-up/',
      '#problem': '/services/cleanup-catch-up/#problem',
      '#fixes': '/services/cleanup-catch-up/#fixes',
      '#process': '/services/cleanup-catch-up/#process',
      '#advanced': '/services/advanced-bookkeeping/',
      '#who-we-help': '/who-we-help/',
      '#about': '/about/'
    };
    if (moved[location.hash]) location.replace(moved[location.hash]);
  }

  // Header dropdowns (desktop)
  document.querySelectorAll('.nav-dd').forEach(function(dd){
    var ddBtn = dd.querySelector('.nav-dd-btn'), ddMenu = dd.querySelector('.nav-dd-menu');
    function setDd(open){ ddMenu.hidden = !open; ddBtn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    ddBtn.addEventListener('click', function(e){ e.stopPropagation(); setDd(ddMenu.hidden); });
    document.addEventListener('click', function(e){ if (!dd.contains(e.target)) setDd(false); });
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && !ddMenu.hidden){ setDd(false); ddBtn.focus(); } });
    dd.addEventListener('focusout', function(e){ if (!dd.contains(e.relatedTarget)) setDd(false); });
  });
})();

  // Phone menu: open, close, and close again after a link is tapped
  (function(){
    var btn = document.getElementById('navToggle'), menu = document.getElementById('mobileMenu');
    function set(open){ menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    btn.addEventListener('click', function(){ set(menu.hidden); });
    menu.addEventListener('click', function(e){ if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape') set(false); });
  })();

  // Ledger reconciliation micro-animation: cycles between mismatched and reconciled states.
  (function(){
    var status = document.getElementById('ledgerStatus');
    if (!status) return;
    var v1 = document.getElementById('val1');
    var v2 = document.getElementById('val2');
    var v3 = document.getElementById('val3');
    var diff = document.getElementById('valDiff');
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    var matched = false;
    function toggle(){
      matched = !matched;
      if (matched){
        status.textContent = 'Reconciled';
        status.classList.add('ok');
        v1.textContent = '$11,987.42';
        v1.classList.remove('mismatch'); v1.classList.add('match');
        v2.textContent = '$11,987.42';
        v2.classList.add('match');
        v3.textContent = '$418.76';
        v3.classList.add('match');
        diff.textContent = '$0.00';
        diff.style.color = 'var(--emerald)';
      } else {
        status.textContent = 'Mismatch';
        status.classList.remove('ok');
        v1.textContent = '$12,406.18';
        v1.classList.remove('match'); v1.classList.add('mismatch');
        v2.textContent = '$11,987.42';
        v2.classList.remove('match');
        v3.textContent = '— missing';
        v3.classList.remove('match');
        diff.textContent = '$418.76';
        diff.style.color = 'var(--brick)';
      }
    }
    setInterval(toggle, 3200);
  })();

  // Contact form (Netlify Forms). Sends in place, and says so plainly if the message did not go through.
  (function(){
    var form = document.getElementById('contact-form');
    if (!form) return;
    if (new URLSearchParams(location.search).get('topic') === 'cpa') form.querySelector('[data-topic="cpa"]').selected = true;
    var status = document.getElementById('contact-status'), btn = form.querySelector('button[type="submit"]');
    function say(msg, bad){ status.textContent = msg; status.classList.toggle('is-bad', !!bad); status.hidden = false; }
    form.addEventListener('submit', function(e){
      e.preventDefault();
      btn.disabled = true;
      fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString() })
        .then(function(r){
          if (!r.ok) throw new Error('HTTP ' + r.status);
          form.reset();
          if (window.cbTrack) cbTrack('contact_message_sent');
          say("Thank you. Your message was sent, and we'll reply by email.");
        })
        .catch(function(){ say("Your message didn't go through. Please try again, or call (941) 564-9068 or email alex@clearbooksfirm.com.", true); })
        .then(function(){ btn.disabled = false; });
    });
  })();
  // Bookkeeping fit calculator.
  // Straightforward books: estimated monthly range from the unchanged pricing formula
  // (low end = formula; high end = formula with the top of the account range, plus about 25%, rounded up to $50).
  // Complex operations (payroll, AP/AR, 6+ accounts, 750+ transactions, multiple entities,
  // project tracking, or $1M+ revenue): personalized proposal, no calculated price.
  (function(){
    var PRICE_PER_TXN = 4;
    var MINIMUM = 200;
    var PRICE_PER_EXTRA_ACCOUNT = 40;
    var PRICE_PER_EXTRA_PLATFORM = 15;

    function formula(txns, accounts, platforms){
      var base = Math.max(MINIMUM, txns * PRICE_PER_TXN);
      var extraAccounts = Math.max(0, accounts - 1) * PRICE_PER_EXTRA_ACCOUNT;
      var extraPlatforms = Math.max(0, platforms - 1) * PRICE_PER_EXTRA_PLATFORM;
      return base + extraAccounts + extraPlatforms;
    }

    var form = document.getElementById('calcForm');
    if (!form) return;
    var slider = document.getElementById('txnSlider');
    var txnDisplay = document.getElementById('txnDisplay');
    var el = {
      label: document.getElementById('calcLabel'), total: document.getElementById('calcTotal'),
      sub: document.getElementById('calcSub'), why: document.getElementById('calcWhy'),
      cleanup: document.getElementById('calcCleanup'), cta: document.getElementById('calcCta'),
      more: document.getElementById('calcMore'), note: document.getElementById('calcNote')
    };
    var touched = false;

    function val(name){ var c = form.querySelector('input[name="' + name + '"]:checked'); return c ? c.value : null; }
    function needs(){ return [].map.call(form.querySelectorAll('input[name="needs"]:checked'), function(c){ return c.value; }); }
    function fmt(n){ return '$' + n.toLocaleString('en-US'); }

    function render(){
      var txns = parseInt(slider.value, 10);
      var accounts = val('accounts'), payroll = val('payroll'), books = val('books'), revenue = val('revenue');
      var n = needs();

      el.why.hidden = true; el.why.innerHTML = '';
      if (books === 'few' || books === '6plus'){
        el.cleanup.hidden = false;
        el.cleanup.textContent = 'Plus a one-time cleanup quote to bring your books current first.';
      } else if (books === 'unsure'){
        el.cleanup.hidden = false;
        el.cleanup.textContent = 'If your books turn out to be behind, we\'ll also quote a one-time cleanup.';
      } else { el.cleanup.hidden = true; }

      if (!touched || !accounts || !payroll){
        el.label.textContent = 'Your best fit';
        el.total.className = 'calc-result-value is-text';
        el.total.textContent = 'Answer questions 1–3';
        el.sub.textContent = 'Move the transaction slider, then choose your accounts and payroll to see your result.';
        el.cta.firstChild.nodeValue = 'Book a free consultation';
        el.more.hidden = true;
        el.note.textContent = 'You can book a free consultation at any time. No questions required.';
        return;
      }

      var reasons = [];
      if (payroll !== 'none') reasons.push('Payroll for ' + payroll.replace('-', '–') + ' employees');
      if (n.indexOf('apar') > -1) reasons.push('Bill pay and invoicing (AP/AR)');
      if (accounts === '6+') reasons.push('6+ bank and credit card accounts');
      if (txns >= 750) reasons.push(txns.toLocaleString('en-US') + ' monthly transactions');
      if (n.indexOf('entities') > -1) reasons.push('More than one business entity');
      if (n.indexOf('projects') > -1) reasons.push('Tracking income and costs by project');
      if (revenue === '1-5m' || revenue === '5m+') reasons.push('Annual revenue of ' + (revenue === '1-5m' ? '$1M–$5M' : '$5M+'));

      if (reasons.length){
        if (n.indexOf('reports') > -1) reasons.push('Custom reports');
        el.label.textContent = 'Outsourced Bookkeeping & Fractional CFO';
        el.total.className = 'calc-result-value is-text';
        el.total.textContent = 'Personalized proposal';
        el.sub.textContent = 'Priced by proposal, based on the scope of your business.';
        el.why.innerHTML = reasons.map(function(r){ return '<li>' + r + '</li>'; }).join('');
        el.why.hidden = false;
        el.why.setAttribute('aria-label', 'Why a personalized proposal');
        el.cta.firstChild.nodeValue = 'Book a free consultation';
        el.more.href = '/services/advanced-bookkeeping/'; el.more.hidden = false;
        el.note.textContent = 'Bring these answers to your free 30-minute consultation.';
        return;
      }

      var platforms = n.indexOf('platforms') > -1 ? 1 : 0;
      var aLow = accounts === '1-2' ? 1 : 3, aHigh = accounts === '1-2' ? 2 : 5;
      var low = formula(txns, aLow, platforms);
      var high = Math.ceil(formula(txns, aHigh, platforms) * 1.25 / 50) * 50;
      el.label.textContent = 'Monthly Bookkeeping';
      el.total.className = 'calc-result-value';
      el.total.textContent = fmt(low) + '–' + fmt(high) + '/mo';
      el.sub.textContent = 'Estimated range · Billed monthly · Reconciliation + reporting included';
      el.cta.firstChild.nodeValue = 'Get my personalized quote';
      el.more.href = '/services/monthly-bookkeeping/'; el.more.hidden = false;
      el.note.textContent = 'Estimate only — your exact price is confirmed in a free consultation, based on your actual books.';
    }

    slider.addEventListener('input', function(){
      touched = true;
      var t = parseInt(slider.value, 10);
      txnDisplay.textContent = (t >= 1000 ? '1,000+' : t.toLocaleString('en-US'));
      slider.setAttribute('aria-valuetext', txnDisplay.textContent + ' transactions per month');
      render();
    });
    form.addEventListener('change', render);
    slider.setAttribute('aria-valuetext', 'Not set');
    render();
  })();

// Floating "Free consultation" button on every page except the booking page itself
(function(){
  if (document.getElementById('booking')) return;
  var a = document.createElement('a');
  a.className = 'float-book'; a.href = '/book/';
  a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Free consultation';
  // Step aside while one of the page's own booking buttons is on screen, so the two never overlap
  var own = document.querySelectorAll('main a[href="/book/"], .hero-ctas a');
  if (own.length && 'IntersectionObserver' in window) a.classList.add('is-away');
  document.body.appendChild(a);
  if (!a.classList.contains('is-away')) return;
  var onScreen = new Set();
  var io = new IntersectionObserver(function(list){
    list.forEach(function(e){ if (e.isIntersecting) onScreen.add(e.target); else onScreen.delete(e.target); });
    a.classList.toggle('is-away', onScreen.size > 0);
  });
  own.forEach(function(l){ io.observe(l); });
})();
