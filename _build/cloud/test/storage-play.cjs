// Plays Supabase Storage for the tests: private bucket "photos", own folder only, files never overwritten. It answers errors the way Storage does: http 400, the real status in the text.
const files = new Map(), S = { files, max: 0, answer: async (method, url, headers, body, uid) => {
  const f = decodeURIComponent(url.replace(/^\/storage\/v1\/object\/(authenticated\/)?photos\//, '')), no = (statusCode, error, message) => new Response(JSON.stringify({ statusCode, error, message }), { status: 400 });
  if (method === 'POST' && url.endsWith('/object/list/photos')) { const q = JSON.parse(Buffer.from(body)); return new Response(JSON.stringify(q.prefix !== uid ? [] : [...files.keys()].filter((k) => k.startsWith(uid + '/')).sort().slice(q.offset, q.offset + q.limit).map((k) => ({ name: k.slice(uid.length + 1), id: k })))); }
  if (method === 'DELETE' && url.endsWith('/object/photos')) { const gone = JSON.parse(Buffer.from(body)).prefixes.filter((k) => k.startsWith(uid + '/') && files.delete(k)); return new Response(JSON.stringify(gone.map((name) => ({ name })))); }
  if (method === 'POST') { if (!f.startsWith(uid + '/')) return no('403', 'Unauthorized', 'new row violates row-level security policy'); if (files.has(f)) return no('409', 'Duplicate', 'The resource already exists'); const b = Buffer.from(body); if (S.max && b.length > S.max) return no('413', 'Payload too large', 'The object exceeded the maximum allowed size'); files.set(f, { type: headers['Content-Type'] || headers['content-type'], b }); return new Response('{"Key":"photos/' + f + '"}'); }
  if (!files.has(f) || !f.startsWith(uid + '/')) return no('404', 'not_found', 'Object not found');
  if (method === 'DELETE') { files.delete(f); return new Response('{"message":"Successfully deleted"}'); }
  return new Response(files.get(f).b, { headers: { 'content-type': files.get(f).type } });
} };
module.exports = S;
