// POST /api/book: checks the time is still open, creates the calendar event with a Meet link, and
// lets Google email the invitation. A copy of the details is saved in Netlify Forms.
import { settings, openSlots, isFree, validate, icsFile, json } from '../lib/booking.mjs';
import { connect } from '../lib/google-calendar.mjs';
import { reportEmail } from '../lib/report-email.mjs';

const MAX_UPCOMING = 2; // per email address

async function saveCopy(req, v, meetUrl, eventId) {
  try {
    const r = await fetch(new URL('/', req.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        'form-name': 'consultation-booking', name: v.name, email: v.email, phone: v.phone, company: v.company,
        revenue: v.revenue, notes: v.notes, start_eastern: new Date(v.start).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'full', timeStyle: 'short' }),
        start_utc: new Date(v.start).toISOString(), visitor_timezone: v.timezone, language: v.language, meet_url: meetUrl || '', event_id: eventId,
      }).toString(),
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw new Error(String(r.status));
  } catch (e) { console.error('Booking made, but the Netlify Forms copy was not saved:', e.message); }
}

export default async (req) => {
  if (new URL(req.url).pathname === '/api/report-email') return reportEmail(req);
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return json({ error: 'forbidden' }, 403);
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return json({ error: 'invalid', fields: [] }, 415);
  const raw = await req.text();
  if (raw.length > 10_000) return json({ error: 'invalid', fields: ['notes'] }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'invalid', fields: [] }, 400); }
  if (body?.website) return json({ error: 'rejected' }, 400); // hidden field that only bots fill in

  const { value: v, fields } = validate(body);
  if (fields) return json({ error: 'invalid', fields }, 400);

  const link = connect(req);
  if (!link) return json({ error: 'unavailable' }, 503);
  const s = settings(), now = Date.now(), end = v.start + s.slot * 60_000;
  const confirmed = async (event) => {
    const meetUrl = await link.calendar.withMeetLink(event);
    return { meetUrl, body: {
      ok: true, start: new Date(v.start).toISOString(), end: new Date(end).toISOString(), meetUrl,
      ics: icsFile({ uid: event.iCalUID || event.id, start: v.start, end, meetUrl, language: v.language }),
      ...(link.isMock ? { mock: true } : {}),
    } };
  };

  try {
    const mine = await link.calendar.upcomingFor(v.email);
    // The same person sending the same time again (a lost connection, a double click) gets their confirmation back
    const same = mine.find((e) => e.startMs === v.start);
    if (same) return json((await confirmed(same)).body);

    if (!openSlots(now - 15 * 60_000, [], s).includes(v.start)) return json({ error: 'taken' }, 409); // outside hours, too soon (with 15 minutes to fill in the form), or off the grid
    if (mine.length >= MAX_UPCOMING) return json({ error: 'limit' }, 409);
    const pad = s.buffer * 60_000;
    if (!isFree(v.start, await link.calendar.busy(v.start - pad, end + pad), s)) return json({ error: 'taken' }, 409);

    const event = await link.calendar.create(v, end);
    if (!event) return json({ error: 'taken' }, 409);
    // From here on the booking exists, so nothing below may report a failure
    const done = await confirmed(event).catch(() => null);
    if (!link.isMock) await saveCopy(req, v, done?.meetUrl, event.id);
    return json(done?.body || { ok: true, start: new Date(v.start).toISOString(), end: new Date(end).toISOString(), meetUrl: null,
      ics: icsFile({ uid: event.iCalUID || event.id, start: v.start, end, meetUrl: null, language: v.language }) });
  } catch (e) {
    console.error('book:', e.message);
    return json({ error: 'unavailable' }, 503);
  }
};

// The Health Check report email shares this function because Netlify's free plan allows two rate-limit rules
// per project, and availability.mjs has the other. Five requests a minute covers both addresses together.
export const config = { path: ['/api/book', '/api/report-email'], method: 'POST', rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
