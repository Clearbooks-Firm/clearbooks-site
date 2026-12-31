import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { settings, openSlots, isFree, zonedToUtc, validate, icsFile, inviteText } from '../netlify/lib/booking.mjs';
import { forgetToken } from '../netlify/lib/google-calendar.mjs';
import availability from '../netlify/functions/availability.mjs';
import book from '../netlify/functions/book.mjs';

const S = settings({});
const at = (iso) => Date.parse(iso);
const iso = (ms) => new Date(ms).toISOString();
const ny = (ms, o = { hour: 'numeric', minute: '2-digit', weekday: 'short' }) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o }).format(ms);

test('offers half-hour times from 9:00 to 4:30 Eastern, Monday to Friday, for 21 days', () => {
  const now = at('2027-01-04T05:00:00Z'); // Monday, midnight Eastern
  const out = openSlots(now, [], S);
  assert.equal(iso(out[0]), '2027-01-04T14:00:00.000Z');
  assert.equal(out.length, 15 * 16);
  for (const t of out) assert.match(ny(t), /^(Mon|Tue|Wed|Thu|Fri).*(9|10|11):[03]0 AM|(12|1|2|3|4):[03]0 PM/);
  assert.ok(out.at(-1) <= now + 21 * 86_400_000);
});

test('keeps Eastern hours across both clock changes', () => {
  for (const [now, before, after] of [['2027-03-12T05:00:00Z', '2027-03-12T14:00:00.000Z', '2027-03-15T13:00:00.000Z'], ['2027-11-05T04:00:00Z', '2027-11-05T13:00:00.000Z', '2027-11-08T14:00:00.000Z']]) {
    const out = openSlots(at(now), [], S).map(iso);
    assert.ok(out.includes(before)); assert.ok(out.includes(after));
    assert.ok(out.every((t) => +ny(at(t), { hour: 'numeric', hourCycle: 'h23' }) >= 9));
  }
  assert.equal(iso(zonedToUtc(2027, 3, 15, 540, 'America/New_York')), '2027-03-15T13:00:00.000Z');
});

test('needs 4 hours of notice', () => {
  const out = openSlots(at('2027-01-04T15:10:00Z'), [], S);
  assert.equal(iso(out[0]), '2027-01-04T19:30:00.000Z');
});

test('keeps 15 minutes clear on both sides of existing events', () => {
  const start = at('2027-01-05T15:00:00Z'), m = 60_000;
  const ev = (a, b) => [{ start: start + a * m, end: start + b * m }];
  assert.equal(isFree(start, ev(-60, -15), S), true);
  assert.equal(isFree(start, ev(-60, -14), S), false);
  assert.equal(isFree(start, ev(45, 60), S), true);
  assert.equal(isFree(start, ev(44, 60), S), false);
  assert.equal(isFree(start, ev(-600, 600), S), false);
});

test('business hours can be changed with environment variables, and bad values are ignored', () => {
  const s = settings({ BOOKING_DAYS: '2,4', BOOKING_START: '10:00', BOOKING_END: '12:00', BOOKING_TIMEZONE: 'America/Chicago' });
  assert.deepEqual(openSlots(at('2027-01-04T05:00:00Z'), [], s).slice(0, 4).map(iso), ['2027-01-05T16:00:00.000Z', '2027-01-05T16:30:00.000Z', '2027-01-05T17:00:00.000Z', '2027-01-05T17:30:00.000Z']);
  assert.deepEqual(settings({ BOOKING_DAYS: 'x', BOOKING_START: 'soon', BOOKING_TIMEZONE: 'Mars/Base' }), S);
});

const good = { start: '2027-01-05T15:00:00.000Z', name: 'Test Person', email: 'Test@Example.com', phone: '(941) 555-0100', company: 'Test Co', revenue: '$2M–$10M', notes: 'QuickBooks Online\nTwo entities', timezone: 'America/Denver' };

test('checks every field on the server', () => {
  assert.equal(validate(good).value.email, 'test@example.com');
  const bad = (o) => validate({ ...good, ...o }).fields;
  assert.deepEqual(bad({ name: 'A' }), ['name']);
  for (let i = 0; i < 3; i++) assert.deepEqual(bad({ name: 'Win at https://spam.example' }), ['name']);
  for (const email of ['', 'nope', 'a@b', 'a@b.com,c@d.com', 'a@b.com\nBcc: c@d.com']) assert.deepEqual(bad({ email }), ['email'], email);
  assert.deepEqual(bad({ phone: 'call me' }), ['phone']);
  assert.deepEqual(bad({ revenue: '$5' }), ['revenue']);
  assert.deepEqual(bad({ notes: 'x'.repeat(1501) }), ['notes']);
  assert.deepEqual(bad({ start: 'tomorrow' }), ['start']);
  assert.ok(validate(null).fields.length);
  assert.match(inviteText(validate({ ...good, notes: 'see www.spam.example/x now' }).value), /Notes: see \[link removed\] now/);
});

test('the calendar file uses UTC times, escaped text and short lines', () => {
  const f = icsFile({ uid: 'u@google.com', start: at(good.start), end: at(good.start) + 1_800_000, meetUrl: 'https://meet.google.com/abc-defg-hij', language: 'es', now: 0 });
  assert.match(f, /DTSTART:20270105T150000Z\r\nDTEND:20270105T153000Z\r\n/);
  assert.match(f.replace(/\r\n /g, ''), /Google Meet: https:\/\/meet\.google\.com\/abc-defg-hij\\n\\n/);
  for (const l of f.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
});

// ---- The functions, against a stand-in for Google that keeps events in memory
let events, calls, broken;
const KEYS = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sec', GOOGLE_REFRESH_TOKEN: 'ref', GOOGLE_CALENDAR_ID: 'cal@example.com' };
const reply = (o, status = 200) => new Response(JSON.stringify(o), { status });
beforeEach(() => {
  Object.assign(process.env, KEYS); forgetToken(); events = new Map(); calls = []; broken = {};
  globalThis.fetch = async (url, init = {}) => {
    url = new URL(url); const body = init.body && url.host === 'www.googleapis.com' ? JSON.parse(init.body) : init.body;
    calls.push({ url, method: init.method || 'GET', body });
    await new Promise((r) => setTimeout(r, 1));
    if (url.host === 'oauth2.googleapis.com') return broken.token ? reply({ error: 'invalid_grant' }, 400) : reply({ access_token: 'AT', expires_in: 3600 });
    if (url.pathname.endsWith('/freeBusy')) {
      if (broken.calendar) return reply({ calendars: { 'cal@example.com': { errors: [{ reason: 'notFound' }], busy: [] } } });
      return reply({ calendars: { 'cal@example.com': { busy: [...events.values()].filter((e) => e.status !== 'cancelled').map((e) => ({ start: e.start.dateTime, end: e.end.dateTime })) } } });
    }
    if (url.host === 'clearbooksfirm.com') return new Response('', { status: broken.form ? 500 : 200 });
    const id = url.pathname.split('/events/')[1];
    if (init.method === 'POST') {
      assert.match(body.id, /^[a-v0-9]{5,}$/);
      if (events.has(body.id)) return reply({ error: { errors: [{ reason: 'duplicate' }] } }, 409);
      const e = { ...body, status: 'confirmed', iCalUID: body.id + '@google.com' }; events.set(body.id, e);
      return reply(broken.slowMeet ? e : { ...e, hangoutLink: 'https://meet.google.com/abc-defg-hij' });
    }
    if (id) return reply({ ...events.get(id), ...(broken.slowMeet ? { hangoutLink: 'https://meet.google.com/late' } : {}) });
    const who = url.searchParams.get('privateExtendedProperty').split('=')[1];
    return reply({ items: [...events.values()].filter((e) => e.extendedProperties?.private.cbEmail === who) });
  };
});
const HOST = 'https://clearbooksfirm.com';
const slot = async (n = 3) => (await (await availability(new Request(HOST + '/api/availability'))).json()).slots[n];
const post = (o, headers = {}) => book(new Request(HOST + '/api/book', { method: 'POST', headers: { 'Content-Type': 'application/json', origin: HOST, ...headers }, body: JSON.stringify({ ...good, ...o }) }));
const inserts = () => calls.filter((c) => c.method === 'POST' && c.url.pathname.endsWith('/events'));

test('books: creates the event with a Meet link, invites everyone, and saves a copy', async () => {
  const start = await slot(), r = await post({ start }), d = await r.json();
  assert.equal(r.status, 200); assert.equal(d.start, start); assert.equal(d.meetUrl, 'https://meet.google.com/abc-defg-hij'); assert.match(d.ics, /BEGIN:VEVENT/);
  const { url, body } = inserts()[0];
  assert.equal(url.searchParams.get('sendUpdates'), 'all'); assert.equal(url.searchParams.get('conferenceDataVersion'), '1');
  assert.deepEqual(body.attendees.map((a) => a.email), ['test@example.com', 'cristina@clearbooksfirm.com', 'alex@clearbooksfirm.com']);
  assert.deepEqual([body.start, body.end], [{ dateTime: start, timeZone: 'America/Denver' }, { dateTime: iso(at(start) + 1_800_000), timeZone: 'America/Denver' }]);
  assert.deepEqual(body.attendees.filter((a) => a.responseStatus === 'accepted').map((a) => a.email), ['cristina@clearbooksfirm.com']);
  assert.match(body.description, /with Cristina Duran, ClearBooks Firm/);
  const form = new URLSearchParams(calls.find((c) => c.url.host === 'clearbooksfirm.com').body);
  assert.equal(form.get('form-name'), 'consultation-booking'); assert.equal(form.get('start_utc'), start);
  assert.ok(!(await (await availability(new Request(HOST + '/api/availability'))).json()).slots.includes(start));
});

test('two people booking the same time at the same moment: only one gets it', async () => {
  const start = await slot();
  const all = await Promise.all(['a', 'b', 'c', 'd'].map((n) => post({ start, email: `${n}@example.com` })));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409, 409]);
  assert.equal(events.size, 1);
});

test('refuses a time that became busy, is off the schedule, or is too soon', async () => {
  const start = await slot();
  events.set('x', { status: 'confirmed', start: { dateTime: start }, end: { dateTime: iso(at(start) + 60_000) } });
  for (const s of [start, iso(at(start) + 7 * 60_000), '2020-01-06T15:00:00.000Z', '2099-01-05T15:00:00.000Z']) assert.equal((await post({ start: s })).status, 409, s);
  assert.equal(inserts().length, 0);
});

test('the same person sending twice gets the same booking back, and a cancelled time can be booked again', async () => {
  const start = await slot();
  await post({ start }); assert.equal((await post({ start })).status, 200); assert.equal(events.size, 1);
  [...events.values()][0].status = 'cancelled';
  // Google leaves cancelled events out of this list
  const r = await post({ start, email: 'other@example.com' });
  assert.equal(r.status, 200); assert.equal(events.size, 2);
});

test('one email address can hold two upcoming consultations at most', async () => {
  assert.equal((await post({ start: await slot(0) })).status, 200);
  assert.equal((await post({ start: await slot(6) })).status, 200);
  const r = await post({ start: await slot(9) });
  assert.equal(r.status, 409); assert.equal((await r.json()).error, 'limit');
});

test('turns away bots, other websites, bad fields and wrong formats before contacting Google', async () => {
  assert.equal((await post({ website: 'x' })).status, 400);
  assert.equal((await post({}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.deepEqual((await (await post({ email: 'x' })).json()).fields, ['email']);
  assert.equal(calls.length, 0);
});

test('Google problems give a clean error, never a wide-open calendar', async () => {
  const quiet = console.error; console.error = () => {};
  try {
    broken.calendar = true;
    assert.equal((await availability(new Request(HOST + '/api/availability'))).status, 503);
    broken = { token: true }; forgetToken();
    assert.equal((await availability(new Request(HOST + '/api/availability'))).status, 503);
    broken = {}; const start = await slot(); broken = { calendar: true };
    assert.equal((await post({ start })).status, 503); assert.equal(events.size, 0);
    broken = { form: true, slowMeet: true }; const r = await post({ start });
    assert.equal(r.status, 200); assert.equal((await r.json()).meetUrl, 'https://meet.google.com/late');
  } finally { console.error = quiet; }
});

test('without setup: pretend calendar on localhost only, an error everywhere else', async () => {
  for (const k in KEYS) delete process.env[k];
  const quiet = console.error; console.error = () => {};
  try {
    const local = await (await availability(new Request('http://localhost:8766/api/availability'))).json();
    assert.equal(local.mock, true); assert.ok(local.slots.length);
    assert.equal((await availability(new Request(HOST + '/api/availability'))).status, 503);
    assert.equal((await availability(new Request('https://deploy-preview-1--clearbooksfirm.netlify.app/api/availability'))).status, 503);
    process.env.GOOGLE_CLIENT_ID = 'id';
    assert.equal((await availability(new Request('http://localhost:8766/api/availability'))).status, 503);
  } finally { console.error = quiet; for (const k in KEYS) delete process.env[k]; }
});
