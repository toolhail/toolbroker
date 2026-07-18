// Cloudflare Pages advanced-mode Worker: a Basic-Auth gate in front of the dashboard.
// Fail-closed — if DASH_PASS is not set as a secret, the dashboard stays locked and
// is never served publicly. Set it with:
//   npx wrangler pages secret put DASH_PASS --project-name toolhail-dashboard
export default {
  async fetch(request, env) {
    if (!env.DASH_PASS) {
      return new Response(
        'Dashboard locked. Set the password secret:\n' +
          '  npx wrangler pages secret put DASH_PASS --project-name toolhail-dashboard',
        { status: 503, headers: { 'content-type': 'text/plain' } }
      );
    }
    const auth = request.headers.get('Authorization') || '';
    const expected = 'Basic ' + btoa('admin:' + env.DASH_PASS);
    if (auth !== expected) {
      return new Response('Authentication required.', {
        status: 401,
        headers: { 'WWW-Authenticate': 'Basic realm="ToolHail Dashboard"' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
