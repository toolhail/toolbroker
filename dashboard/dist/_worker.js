// Cloudflare Pages advanced-mode Worker: a Basic-Auth gate in front of the dashboard.
// Fail-closed — if DASH_PASS is not set, the dashboard stays locked and is never
// served publicly. Set it with:
//   npx wrangler pages secret put DASH_PASS --project-name toolhail-dashboard
//
// SECURITY NOTE: advanced mode (this _worker.js) — do NOT add a _routes.json with
// `exclude` rules, or those paths would serve statically with NO auth.
// Brute-force resistance relies on a long, random DASH_PASS; for stronger controls
// (rate limiting, SSO, audit logs) put Cloudflare Access in front of app.toolhail.com.

async function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(new Uint8Array(ha), new Uint8Array(hb));
}

export default {
  async fetch(request, env) {
    if (!env.DASH_PASS) {
      // Bare message — don't disclose project/secret names to visitors.
      return new Response('Service Unavailable', { status: 503 });
    }
    const auth = request.headers.get('Authorization') || '';
    // Build the expected header UTF-8-safely (btoa alone throws on non-Latin1 chars).
    const enc = new TextEncoder();
    const expected = 'Basic ' + btoa(String.fromCharCode(...enc.encode('admin:' + env.DASH_PASS)));
    if (!(await timingSafeEqualStr(auth, expected))) {
      return new Response('Authentication required.', {
        status: 401,
        headers: { 'WWW-Authenticate': 'Basic realm="ToolHail Dashboard"' },
      });
    }
    // Authenticated: serve the asset with hardening headers.
    const upstream = await env.ASSETS.fetch(request);
    const res = new Response(upstream.body, upstream);
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('X-Frame-Options', 'DENY');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'"
    );
    return res;
  },
};
