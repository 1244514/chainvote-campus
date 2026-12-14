// Same-origin entry for the profile API. The public site is served from
// *.pages.dev, which stays reachable where *.workers.dev is not, so browsers
// talk to this function and it relays to the Worker over Cloudflare's own
// network instead of the visitor's route.
const TARGET = 'https://chainvote-host-api.1163557278.workers.dev';
const FRONTEND_ORIGIN = 'https://chainvote-campus-2026.pages.dev';
// CF-Connecting-IP keeps per-visitor rate limiting end to end: with the
// HOST_API_WORKER service binding the edge writes the real client address,
// the Worker forwards it, and the host backend trusts it only from loopback.
const FORWARD = ['accept', 'content-type', 'authorization', 'cf-connecting-ip'];
const MAX_BODY = 8192;

const reply = (status, data) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const incomingOrigin = request.headers.get('Origin');
  // Same policy as the Worker gateway: a browser Origin must match the
  // official site, and no-Origin callers keep working like the gateway's
  // non-browser clients.
  if (incomingOrigin && incomingOrigin !== FRONTEND_ORIGIN) {
    return reply(403, { error: 'Origin not allowed' });
  }
  const headers = new Headers();
  for (const name of FORWARD) if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  // Keep the frontend origin so the Worker's FRONTEND_ORIGIN check still passes.
  headers.set('Origin', FRONTEND_ORIGIN);

  let body;
  if (!['GET', 'HEAD'].includes(method)) {
    const declared = Number(request.headers.get('Content-Length') || 0);
    if (declared > MAX_BODY) return reply(413, { error: 'Request too large' });
    body = request.body;
  }

  const target = new URL(url.pathname + url.search, TARGET);
  // workerd relays stream bodies without an explicit duplex mode; Node's
  // undici (tests, local runs) requires 'half', and workerd ignores the
  // unknown dictionary member per Web IDL, so set it only for real bodies.
  const outgoing = new Request(target, { method, headers, body, redirect: 'manual', ...(body ? { duplex: 'half' } : {}) });
  try {
    const upstream = env?.HOST_API_WORKER
      ? await env.HOST_API_WORKER.fetch(outgoing)
      : await fetch(outgoing);
    const relayed = new Headers(upstream.headers);
    relayed.set('Cache-Control', 'no-store');
    relayed.set('X-Content-Type-Options', 'nosniff');
    return new Response(upstream.body, { status: upstream.status, headers: relayed });
  } catch {
    return reply(503, { error: 'Administrator host is temporarily unavailable' });
  }
}
