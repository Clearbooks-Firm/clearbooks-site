// GET /api/report-email/status: tells the results page whether to offer "email me my report".
import { json } from '../lib/booking.mjs';
import { mailStatus } from '../lib/report-email.mjs';

export default async (req) => json({ ready: mailStatus(req) !== 'off' });

export const config = { path: '/api/report-email/status', method: 'GET' };
