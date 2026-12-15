// Review build guard: only ordinary authentication and explicitly read-only
// data endpoints. Production continues using the existing authenticated API.
const AUTH_POSTS = new Set(['/auth/v1/token', '/auth/v1/logout']);
const READ_RPCS = new Set(['parent_open_sessions', 'parent_coaches', 'parent_class_list']);
export function previewFetch(base, fetcher = globalThis.fetch.bind(globalThis)) {
  const origin = new URL(base).origin;
  return (input, options = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = (options.method || input.method || 'GET').toUpperCase();
    const path = url.pathname;
    const get = method === 'GET' || method === 'HEAD';
    const allowed = url.origin === origin && (
      get && (/^\/rest\/v1\/[a-z_]+$/.test(path) || path === '/auth/v1/user' || path.startsWith('/storage/v1/object/')) ||
      method === 'POST' && (AUTH_POSTS.has(path) || path.startsWith('/rest/v1/rpc/') && READ_RPCS.has(path.split('/').pop()))
    );
    if (allowed) return fetcher(input, { ...options, redirect: 'error' });
    return Promise.resolve(new Response(JSON.stringify({ message: 'Pratonton baca sahaja / read-only preview.' }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
  };
}
