// Shared rules for the consultation scheduler: which times are offered, what a valid request looks like,
// and the calendar file. Nothing in this file talks to Google (see google-calendar.mjs).

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
export const REVENUE = ['Under $1M', '$1M–$2M', '$2M–$10M', '$10M+'];

const hhmm = (v, fallback) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
  return m && +m[1] <= 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : fallback;
};

export function settings(env = process.env) {
  const days = (env.BOOKING_DAYS || '').split(',').map((d) => d.trim()).filter((d) => /^[0-6]$/.test(d)).map(Number);
  return {
    timezone: validZone(env.BOOKING_TIMEZONE) ? env.BOOKING_TIMEZONE : 'America/New_York',
    days: days.length ? days : [1, 2, 3, 4, 5], // 0 = Sunday
    open: hhmm(env.BOOKING_START, 9 * 60),
    close: hhmm(env.BOOKING_END, 17 * 60),
    slot: 30, buffer: 15, noticeHours: 4, windowDays: 21,
  };
}

export function validZone(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

// Clock reading in a time zone for a moment in time
function zoned(ms, tz) {
  const p = {};
  for (const { type, value } of new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(ms)) p[type] = +value;
  return p;
}

// The moment when the clock in `tz` shows this date and time. Runs twice so days with a clock change are right.
export function zonedToUtc(y, mo, d, minutes, tz) {
  const target = Date.UTC(y, mo - 1, d, 0, minutes);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = zoned(guess, tz);
    guess += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return guess;
}

// Open start times (ms). `busy` is a list of { start, end } in ms.
export function openSlots(now, busy, s = settings()) {
  const first = now + s.noticeHours * 60 * MIN;
  const last = now + s.windowDays * DAY;
  const today = zoned(now, s.timezone);
  const out = [];
  for (let i = 0; i <= s.windowDays; i++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    if (!s.days.includes(day.getUTCDay())) continue;
    for (let m = s.open; m + s.slot <= s.close; m += s.slot) {
      const start = zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), m, s.timezone);
      if (start >= first && start <= last && isFree(start, busy, s)) out.push(start);
    }
  }
  return out;
}

export function isFree(start, busy, s = settings()) {
  const from = start - s.buffer * MIN;
  const to = start + (s.slot + s.buffer) * MIN;
  return !busy.some((b) => b.start < to && b.end > from);
}

const clean = (v, max, multiline) => {
  let t = typeof v === 'string' ? v.replace(/\r\n?/g, '\n') : '';
  t = t.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g : /[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim();
  return t.length > max ? null : t;
};
const LINK = /(?:https?:\/\/|www\.)\S+/gi;
// Google emails the invitation to whatever address was typed in, so links are taken out of the text it repeats.
export const withoutLinks = (t) => t.replace(LINK, '[link removed]');

// Returns { value } or { fields: [names of the fields to fix] }
export function validate(body) {
  const b = body && typeof body === 'object' ? body : {};
  const v = {
    name: clean(b.name, 100), email: clean(b.email, 200), phone: clean(b.phone, 40), company: clean(b.company, 120),
    revenue: clean(b.revenue, 20), notes: clean(b.notes, 1500, true),
    timezone: validZone(b.timezone) ? b.timezone : 'America/New_York',
    language: b.language === 'es' ? 'es' : 'en',
    start: typeof b.start === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:00(\.000)?Z$/.test(b.start) ? Date.parse(b.start) : NaN,
  };
  const fields = [];
  if (!v.name || v.name.length < 2 || LINK.test(v.name)) fields.push('name');
  LINK.lastIndex = 0;
  if (!v.email || !/^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"().]{2,}$/.test(v.email)) fields.push('email');
  if (v.phone === null || (v.phone && !/^[\d\s()+.\-x#ext]*$/i.test(v.phone))) fields.push('phone');
  if (v.company === null) fields.push('company');
  if (v.revenue === null || (v.revenue && !REVENUE.includes(v.revenue))) fields.push('revenue');
  if (v.notes === null) fields.push('notes');
  if (Number.isNaN(v.start)) fields.push('start');
  if (fields.length) return { fields };
  v.email = v.email.toLowerCase();
  return { value: v };
}

export function inviteText(v) {
  const rows = [['Name', v.name], ['Company', v.company], ['Phone', v.phone], ['Annual revenue', v.revenue],
    ['Language', v.language === 'es' ? 'Spanish' : 'English'], ['Notes', v.notes]].filter(([, t]) => t);
  const es = v.language === 'es';
  return [
    es ? 'Consulta gratuita de 30 minutos con Cristina Duran, ClearBooks Firm.' : 'Free 30-minute consultation with Cristina Duran, ClearBooks Firm.',
    rows.map(([k, t]) => `${k}: ${withoutLinks(t)}`).join('\n'),
    es ? 'Para cambiar o cancelar, responda a esta invitación, escriba a alex@clearbooksfirm.com o llame al (941) 564-9068.'
      : 'To reschedule or cancel, reply to this invitation, email alex@clearbooksfirm.com, or call (941) 564-9068.',
  ].join('\n\n');
}

export function icsFile({ uid, start, end, meetUrl, language, now = Date.now() }) {
  const es = language === 'es';
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const esc = (t) => t.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  const help = es ? 'Para cambiar o cancelar: alex@clearbooksfirm.com o (941) 564-9068.' : 'To reschedule or cancel: alex@clearbooksfirm.com or (941) 564-9068.';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ClearBooks Firm//Consultation//EN', 'BEGIN:VEVENT',
    `UID:${uid}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(es ? 'Consulta con ClearBooks Firm' : 'ClearBooks Firm consultation')}`,
    `DESCRIPTION:${esc((meetUrl ? `Google Meet: ${meetUrl}\n\n` : '') + help)}`,
    `LOCATION:${esc(meetUrl || 'Google Meet')}`, 'END:VEVENT', 'END:VCALENDAR',
  ];
  // Calendar files wrap long lines at 75 bytes
  return lines.map((l) => {
    let out = '', width = 0;
    for (const ch of l) {
      const n = Buffer.byteLength(ch);
      if (width + n > 74) { out += '\r\n '; width = 1; }
      out += ch; width += n;
    }
    return out;
  }).join('\r\n') + '\r\n';
}

export const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
