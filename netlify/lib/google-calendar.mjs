// Google Calendar calls for the consultation scheduler, plus the pretend calendar used in local development.
import { inviteText, withoutLinks } from './booking.mjs';

const API = 'https://www.googleapis.com/calendar/v3';
// The first person hosts the call: it's their calendar, so their invitation is already accepted.
const TEAM = ['alex@clearbooksfirm.com', 'cristina@clearbooksfirm.com'];
const NEEDED = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'GOOGLE_CALENDAR_ID'];

let cached = null; // access token, reused until shortly before it expires

async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token',
    }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`Google sign-in failed: ${r.status} ${d.error || ''}`);
  cached = { token: d.access_token, until: Date.now() + ((d.expires_in || 3600) - 120) * 1000 };
  return cached.token;
}
export const forgetToken = () => { cached = null; };

async function call(method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) forgetToken();
    const e = new Error(`Google Calendar ${method} failed: ${r.status} ${d.error?.errors?.[0]?.reason || ''}`);
    e.status = r.status;
    throw e;
  }
  return d;
}

const google = () => {
  const id = process.env.GOOGLE_CALENDAR_ID;
  const events = `/calendars/${encodeURIComponent(id)}/events`;
  const startOf = (e) => Date.parse(e.start?.dateTime || '');

  // The event id is built from the start time, so two people booking the same time at once ask Google for the
  // same id and only one succeeds. An id stays used after an event is cancelled or moved; then the next one is tried.
  const eventId = (start, n) => `cbf${start / 1000}v${n}`;

  return {
    async busy(from, to) {
      const d = await call('POST', '/freeBusy', { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id }] });
      const cal = d.calendars?.[id];
      // Google answers 200 even when it can't read the calendar. Never treat that as "wide open".
      if (!cal || cal.errors?.length || !Array.isArray(cal.busy)) throw new Error(`Calendar not readable: ${cal?.errors?.[0]?.reason || 'missing'}`);
      return cal.busy.map((b) => ({ start: Date.parse(b.start), end: Date.parse(b.end) }));
    },

    async upcomingFor(email) {
      const q = new URLSearchParams({ privateExtendedProperty: `cbEmail=${email}`, timeMin: new Date().toISOString(), singleEvents: 'true', maxResults: '10' });
      return ((await call('GET', `${events}?${q}`)).items || []).filter((e) => e.status !== 'cancelled')
        .map((e) => ({ ...e, startMs: startOf(e) }));
    },

    // Returns the event, or null when someone else has just taken the time.
    async create(v, end) {
      const attendees = [...new Set([v.email, ...TEAM])].map((email) => ({
        email, ...(email === v.email ? { displayName: v.name } : {}), ...(email === TEAM[0] ? { responseStatus: 'accepted' } : {}),
      }));
      for (let n = 0; n < 8; n++) {
        const eid = eventId(v.start, n);
        try {
          return await call('POST', `${events}?conferenceDataVersion=1&sendUpdates=all`, {
            id: eid,
            summary: `ClearBooks consultation: ${withoutLinks(v.name)}`,
            description: inviteText(v),
            // Without a time zone, Google uses the calendar's own, and the invitation email can show the wrong local time
            start: { dateTime: new Date(v.start).toISOString(), timeZone: v.timezone },
            end: { dateTime: new Date(end).toISOString(), timeZone: v.timezone },
            attendees,
            guestsCanInviteOthers: false,
            reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 1440 }, { method: 'popup', minutes: 15 }] },
            conferenceData: { createRequest: { requestId: eid, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
            extendedProperties: { private: { cbEmail: v.email, cbSource: 'website' } },
          });
        } catch (e) {
          if (e.status !== 409) throw e;
          const old = await call('GET', `${events}/${eid}`);
          if (old.status !== 'cancelled' && startOf(old) === v.start) return null;
        }
      }
      return null;
    },

    // Google sometimes needs a moment to create the Meet link
    async withMeetLink(event) {
      const link = (e) => e.hangoutLink || e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri || null;
      let meetUrl = link(event);
      for (let i = 0; !meetUrl && i < 3; i++) {
        await new Promise((r) => setTimeout(r, 700));
        meetUrl = link(await call('GET', `${events}/${event.id}`).catch(() => ({})));
      }
      return meetUrl;
    },
  };
};

// Local development only. Keeps bookings in memory and sends nothing.
const mockEvents = [];
const mock = {
  async busy(from) {
    // A few invented meetings so the page has gaps to show
    const day = 86_400_000, first = Math.floor(from / day);
    const fake = Array.from({ length: 23 }, (_, i) => first + i).map((d) => ({ start: d * day + (15 + (d % 4)) * 3_600_000, end: d * day + (16.5 + (d % 4)) * 3_600_000 }));
    return [...fake, ...mockEvents.map((e) => ({ start: e.startMs, end: e.startMs + 1_800_000 }))];
  },
  async upcomingFor(email) { return mockEvents.filter((e) => e.email === email); },
  async create(v) {
    if (mockEvents.some((e) => e.startMs === v.start)) return null;
    const e = { id: `mock${v.start}`, iCalUID: `mock${v.start}@localhost`, startMs: v.start, email: v.email, hangoutLink: 'https://meet.google.com/test-only-link' };
    mockEvents.push(e);
    return e;
  },
  async withMeetLink(e) { return e.hangoutLink; },
};

// { calendar, isMock }, or null when the site isn't connected to Google yet
export function connect(req) {
  if (NEEDED.every((k) => process.env[k])) return { calendar: google(), isMock: false };
  const host = new URL(req.url).hostname;
  if (['localhost', '127.0.0.1'].includes(host) && !NEEDED.some((k) => process.env[k])) return { calendar: mock, isMock: true };
  console.error('Booking is not set up. Missing:', NEEDED.filter((k) => !process.env[k]).join(', '));
  return null;
}
