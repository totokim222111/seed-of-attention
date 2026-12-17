interface Env {
  DB: D1Database;
}

const ID_RE = /^[a-zA-Z0-9_-]{6,48}$/;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const id = String(context.params.id ?? '');
  if (!ID_RE.test(id)) {
    return new Response(JSON.stringify({ ok: false, error: 'invalid id' }), {
      status: 400,
      headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
    });
  }

  // Immutable 24h Edge Cache -> 1,000 downloads of Champion #1's .brain hits D1 ONCE!
  const cache = caches.default;
  const cacheKey = new Request(context.request.url, { method: 'GET' });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const row = await context.env.DB.prepare(
      `SELECT data_gz, checksum, byte_len FROM shared_brains WHERE run_id = ? LIMIT 1`
    )
      .bind(id)
      .first<{ data_gz: ArrayBuffer | number[]; checksum: string; byte_len: number }>();

    if (!row || !row.data_gz) {
      return new Response(JSON.stringify({ ok: false, error: 'not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
      });
    }

    const bytes = row.data_gz instanceof ArrayBuffer ? new Uint8Array(row.data_gz) : new Uint8Array(row.data_gz);
    const isGz = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

    const resp = new Response(bytes, {
      status: 200,
      headers: {
        'content-type': 'application/octet-stream',
        'access-control-allow-origin': '*',
        'cache-control': 'public, max-age=86400, immutable',
        'x-brain-checksum': row.checksum,
        'x-brain-encoding': isGz ? 'gzip' : 'raw',
      },
    });
    context.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
    });
  }
};
