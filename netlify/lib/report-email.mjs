// Emails a visitor their Health Check summary from Cristina's Gmail, and saves the lead in Netlify Forms.
// The page sends only a score and check names with counts. All wording is here, so nobody can use this
// to send their own text to someone else, and a request with anything extra in it is refused.
import { json } from './booking.mjs';

const FROM = 'cristina@clearbooksfirm.com';
const NEEDED = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_MAIL_REFRESH_TOKEN'];
const FIELDS = ['email', 'company', 'website', 'language', 'kind', 'score', 'tier', 'flags', 'skipped', 'limited'];

// Same names as the results page (tested)
export const FLAGS = {
  deep: {
    u: ['Transactions without a category', 'Transacciones sin categoría'],
    r: ['Account-months not reconciled', 'Meses de cuenta sin conciliar'],
    d: ['Possible duplicate entries', 'Posibles registros duplicados'],
    p: ['Expenses that look personal', 'Gastos que parecen personales'],
    n: ['Transactions with no payee', 'Transacciones sin beneficiario'],
  },
  quick: {
    rec: ['Accounts not reconciled recently', 'Cuentas sin conciliar recientemente'],
    sys: ['Books are behind or informal', 'Libros atrasados o informales'],
    job: ['No clear margin by job or product', 'Sin margen claro por trabajo o producto'],
    inv: ['Inventory may not match the books', 'El inventario podría no coincidir con los libros'],
    age: ['Receivables and payables not tracked', 'Cuentas por cobrar y por pagar sin seguimiento'],
    ent: ["Entities don't tie together", 'Las entidades no cuadran entre sí'],
    ai: ['Automated categories without review', 'Categorías automáticas sin revisión'],
    pl: ['Reports late or not trusted', 'Reportes tardíos o poco confiables'],
    cash: ['No cash forecast', 'Sin pronóstico de efectivo'],
  },
};

const TEXT = {
  en: {
    subject: (s) => `Your Bookkeeping Health Check: ${s} out of 100`, title: 'Your Bookkeeping Health Check', of: 'out of 100',
    grade: { A: 'Needs cleanup', B: 'Needs attention', C: 'In good shape', E: 'Incomplete score' },
    kind: { quick: 'Quick check, based on your answers to 9 questions', deep: 'Deep check, based on your transactions' },
    flagged: 'Top items flagged', none: 'No items were flagged.',
    partial: (k) => `${k} of the 5 checks could not run on this data, so this score is incomplete.`,
    limited: 'There was not enough data for a full score, so treat this result as incomplete.',
    next: {
      A: 'Book a free 30-minute diagnostic review with Cristina Duran to walk through these findings and map a clean fix.',
      B: 'Book a free 30-minute consultation with Cristina Duran to tighten margin and cash-flow visibility.',
      C: 'Want a second set of eyes as you scale? Book a free 30-minute consultation with Cristina Duran.',
      E: 'Book a free 30-minute consultation with Cristina Duran to look at your books together.',
    },
    button: 'Book a free consultation', book: 'https://clearbooksfirm.com/book/',
    note: 'This is an automated starting point, not an audit or tax advice. You can forward it to your CPA or business partner.',
    why: 'You received this because this address was entered at clearbooksfirm.com/health-check/. If that was not you, please ignore this email.',
  },
  es: {
    subject: (s) => `Su revisión de libros: ${s} de 100`, title: 'Su revisión de libros', of: 'de 100',
    grade: { A: 'Requieren limpieza', B: 'Requieren atención', C: 'En buen estado', E: 'Calificación incompleta' },
    kind: { quick: 'Revisión rápida, según sus respuestas a 9 preguntas', deep: 'Revisión completa, según sus transacciones' },
    flagged: 'Principales puntos señalados', none: 'No se señaló ningún punto.',
    partial: (k) => `${k} de las 5 revisiones no se pudieron hacer con estos datos, así que esta calificación está incompleta.`,
    limited: 'No hubo suficientes datos para una calificación completa, así que considere este resultado incompleto.',
    next: {
      A: 'Agende una revisión gratuita de 30 minutos con Cristina Duran para repasar estos hallazgos y definir cómo corregirlos.',
      B: 'Agende una consulta gratuita de 30 minutos con Cristina Duran para tener más claridad sobre sus márgenes y su flujo de efectivo.',
      C: '¿Quiere una segunda opinión mientras crece? Agende una consulta gratuita de 30 minutos con Cristina Duran.',
      E: 'Agende una consulta gratuita de 30 minutos con Cristina Duran para ver sus libros juntos.',
    },
    button: 'Agende una consulta gratuita', book: 'https://clearbooksfirm.com/book/?lang=es',
    note: 'Este es un punto de partida automático, no una auditoría ni asesoría fiscal. Puede reenviarlo a su contador o socio.',
    why: 'Recibió este correo porque alguien escribió esta dirección en clearbooksfirm.com/health-check/. Si no fue usted, ignore este mensaje.',
  },
};

const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

// Returns the clean values, or null when anything is missing, wrong or unexpected
export function validateReport(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some((k) => !FIELDS.includes(k))) return null;
  const email = typeof b.email === 'string' ? b.email.trim() : '';
  // One plain address only: no spaces, commas or line breaks that could add recipients or headers
  if (email.length > 254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email)) return null;
  if (b.company != null && (typeof b.company !== 'string' || b.company.length > 120)) return null;
  const kind = b.kind, names = Object.hasOwn(FLAGS, kind) ? FLAGS[kind] : null;
  if (!names || !whole(b.score, 0, 100) || !['A', 'B', 'C'].includes(b.tier) || !['en', 'es'].includes(b.language)) return null;
  const skipped = b.skipped ?? 0;
  if (!whole(skipped, 0, 5) || !Array.isArray(b.flags) || b.flags.length > 5) return null;
  const flags = [];
  for (const f of b.flags) {
    if (!f || typeof f !== 'object' || Object.keys(f).some((k) => k !== 'k' && k !== 'n') || !Object.hasOwn(names, f.k)) return null;
    if (kind === 'deep' ? !whole(f.n, 1, 1_000_000) : f.n !== undefined) return null;
    flags.push(kind === 'deep' ? { k: f.k, n: f.n } : { k: f.k });
  }
  const limited = b.limited === true;
  const tier = limited ? 'E' : b.score < 65 || b.tier === 'A' ? 'A' : b.score < 85 ? 'B' : 'C';
  return { email, company: (b.company || '').replace(/\s+/g, ' ').trim(), language: b.language, kind, score: b.score, tier, flags, skipped, limited };
}

const html = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function composeReport(v) {
  const t = TEXT[v.language], i = v.language === 'es' ? 1 : 0;
  const items = v.flags.map((f) => (f.n ? `${f.n.toLocaleString('en-US')}: ` : '') + FLAGS[v.kind][f.k][i]);
  const gap = v.limited ? t.limited : v.skipped ? t.partial(v.skipped) : '';
  const sign = ['Cristina Duran', 'ClearBooks Firm', '(941) 564-9068', FROM];
  const text = [t.title, `${v.score} ${t.of} (${t.grade[v.tier]})`, t.kind[v.kind], ...(gap ? [gap] : []), '',
    ...(items.length ? [`${t.flagged}:`, ...items.map((x) => `- ${x}`)] : [t.none]), '',
    t.next[v.tier], `${t.button}: ${t.book}`, '', ...sign, '', t.note, t.why].join('\n');
  const p = (s, css = '') => `<p style="margin:0 0 14px;${css}">${html(s)}</p>`;
  const body = `<!doctype html><html lang="${v.language}"><body style="margin:0;padding:24px;background:#EEF1EA;font:16px/1.5 Arial,sans-serif;color:#16241F">`
    + `<div style="max-width:560px;margin:0 auto;padding:28px;background:#FBFCF9;border:1px solid #D5DBD2;border-radius:8px">`
    + `<h1 style="margin:0 0 14px;font:600 24px/1.25 Georgia,serif">${html(t.title)}</h1>`
    + `<p style="margin:0 0 4px"><b style="font-size:34px">${v.score}</b> ${html(t.of)} &nbsp;<b>${html(t.grade[v.tier])}</b></p>`
    + p(t.kind[v.kind], 'color:#4A5750;font-size:14px') + (gap ? p(gap) : '')
    + (items.length ? `<h2 style="margin:20px 0 8px;font-size:17px">${html(t.flagged)}</h2><ul style="margin:0 0 20px;padding-left:20px">${items.map((x) => `<li>${html(x)}</li>`).join('')}</ul>` : p(t.none))
    + p(t.next[v.tier]) + `<p style="margin:0 0 22px"><a href="${t.book}" style="display:inline-block;padding:12px 20px;background:#2F5D50;color:#FFFFFF;border-radius:4px;text-decoration:none;font-weight:bold">${html(t.button)}</a></p>`
    + `<p style="margin:0 0 18px">${sign.map(html).join('<br>')}</p>` + p(t.note, 'color:#4A5750;font-size:13px') + p(t.why, 'color:#4A5750;font-size:13px') + '</div></body></html>';
  return { subject: t.subject(v.score), text, html: body };
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
export function mimeMessage(to, m) {
  const edge = 'clearbooks-report';
  const part = (type, s) => `--${edge}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(s)}\r\n`;
  return `From: "Cristina Duran, ClearBooks Firm" <${FROM}>\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${Buffer.from(m.subject).toString('base64')}?=\r\n`
    + `MIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary="${edge}"\r\n\r\n`
    + part('text/plain', m.text) + part('text/html', m.html) + `--${edge}--\r\n`;
}

async function sendGmail(to, message) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_MAIL_REFRESH_TOKEN, grant_type: 'refresh_token',
    }).toString(),
    signal: AbortSignal.timeout(4000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`Google sign-in failed: ${r.status} ${d.error || ''}`);
  const s = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${d.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: Buffer.from(mimeMessage(to, message)).toString('base64url') }),
    signal: AbortSignal.timeout(5000),
  });
  if (!s.ok) throw new Error(`Gmail send failed: ${s.status}`);
}

// The lead goes to the same "health-check" form as the other results, with a summary in English
async function saveLead(req, v, sent) {
  try {
    const r = await fetch(new URL('/', req.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        'form-name': 'health-check', name: '', email: v.email, phone: '', business: v.company, business_type: '', language: v.language,
        stage: sent ? 'report_emailed' : 'report_email_failed', score: String(v.score), grade: TEXT.en.grade[v.tier],
        summary: `${v.kind === 'quick' ? 'Quick' : 'Deep'} check. Flagged: ${v.flags.map((f) => FLAGS[v.kind][f.k][0] + (f.n ? ` (${f.n})` : '')).join('; ') || 'none'}.`
          + (v.skipped ? ` Checks not run: ${v.skipped}.` : '') + (sent ? '' : ' The email could not be sent to the visitor.'),
        cleanup_estimate_hours: '', page: new URL('/health-check/', req.url).href,
      }).toString(),
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw new Error(String(r.status));
  } catch (e) { console.error('Report email: the Netlify Forms copy was not saved:', e.message); }
}

// 'on' sends for real. 'mock' sends nothing: this computer, or a preview before the mail connection is set up.
// 'off' is the live site before that, where the page doesn't show the form at all.
export function mailStatus(req) {
  if (NEEDED.every((k) => process.env[k])) return 'on';
  return /^(localhost|127\.0\.0\.1|deploy-preview-\d+--clearbooksfirm\.netlify\.app)$/.test(new URL(req.url).hostname) ? 'mock' : 'off';
}

// POST /api/report-email
export async function reportEmail(req) {
  if (req.headers.get('origin') !== new URL(req.url).origin) return json({ error: 'forbidden' }, 403);
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return json({ error: 'invalid' }, 415);
  const raw = await req.text();
  if (raw.length > 2000) return json({ error: 'invalid' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'invalid' }, 400); }
  if (body?.website) return json({ error: 'rejected' }, 400); // hidden field that only bots fill in
  const v = validateReport(body);
  if (!v) return json({ error: 'invalid' }, 400);

  const status = mailStatus(req);
  if (status === 'off') return json({ error: 'unavailable' }, 503);
  if (status === 'mock') return json({ ok: true, mock: true });
  let sent = true;
  try { await sendGmail(v.email, composeReport(v)); } catch (e) { sent = false; console.error('report-email:', e.message); }
  await saveLead(req, v, sent);
  return sent ? json({ ok: true }) : json({ error: 'unavailable' }, 503);
}
