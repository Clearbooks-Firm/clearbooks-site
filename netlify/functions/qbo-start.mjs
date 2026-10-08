// Step 1 of "Connect QuickBooks": send the visitor to Intuit's approval screen.
import { cfg, redirectUri } from '../lib/qbo.mjs';

export default async (req) => {
  const c = cfg();
  if (!c.id || !c.secret) return Response.redirect(new URL('/health-check/?qbo=1&qbo_error=setup', req.url), 302);
  const state = crypto.randomUUID();
  const u = new URL('https://appcenter.intuit.com/connect/oauth2');
  u.searchParams.set('client_id', c.id);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'com.intuit.quickbooks.accounting');
  u.searchParams.set('redirect_uri', redirectUri(req));
  u.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: {
      Location: u.toString(),
      // Remembered for ten minutes so the callback can confirm the reply belongs to this visitor.
      'Set-Cookie': `qbo_state=${state}; Path=/api/qbo; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      'Cache-Control': 'no-store',
    },
  });
};

export const config = { path: '/api/qbo/start' };
