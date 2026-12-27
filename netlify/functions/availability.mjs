// GET /api/availability: open 30-minute consultation times for the next 21 days.
import { settings, openSlots, json } from '../lib/booking.mjs';
import { connect } from '../lib/google-calendar.mjs';

export default async (req) => {
  const link = connect(req);
  if (!link) return json({ error: 'unavailable' }, 503);
  const s = settings(), now = Date.now(), pad = 86_400_000;
  try {
    const busy = await link.calendar.busy(now, now + s.windowDays * pad + pad);
    return json({
      slots: openSlots(now, busy, s).map((t) => new Date(t).toISOString()),
      durationMinutes: s.slot, timezone: s.timezone, ...(link.isMock ? { mock: true } : {}),
    });
  } catch (e) {
    console.error('availability:', e.message);
    return json({ error: 'unavailable' }, 503);
  }
};

export const config = { path: '/api/availability', method: 'GET', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
