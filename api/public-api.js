// Curated public API smoke tests. Never accepts arbitrary URLs or request methods.
const PROVIDERS = {
  'nekos-best-neko': { url: 'https://nekos.best/api/v2/neko', label: 'nekos.best / neko' },
  'nekos-best-waifu': { url: 'https://nekos.best/api/v2/waifu', label: 'nekos.best / waifu' },
  'nekos-best-kitsune': { url: 'https://nekos.best/api/v2/kitsune', label: 'nekos.best / kitsune' }
};
const MAX_BODY_BYTES = 500000;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Only GET is supported.' });
  const provider = typeof req.query?.provider === 'string' ? req.query.provider : '';
  const target = PROVIDERS[provider];
  if (!target) return res.status(400).json({ ok: false, error: 'Unknown provider. Choose nekos-best-neko, nekos-best-waifu, or nekos-best-kitsune.' });
  try {
    const response = await fetch(target.url, { method: 'GET', headers: { Accept: 'application/json', 'User-Agent': 'Discord-Bot-Lab-API-Check/1.0' }, redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (response.status >= 300 && response.status < 400) return res.status(502).json({ ok: false, provider, error: 'The public API returned a redirect; redirects are blocked for safety.' });
    if (!response.ok) return res.status(502).json({ ok: false, provider, error: 'Public API returned HTTP ' + response.status + '.' });
    const length = Number(response.headers.get('content-length') || 0);
    if (length > MAX_BODY_BYTES) return res.status(502).json({ ok: false, provider, error: 'API response exceeded the 500 KB limit.' });
    const raw = await response.text();
    if (raw.length > MAX_BODY_BYTES) return res.status(502).json({ ok: false, provider, error: 'API response exceeded the 500 KB limit.' });
    let data;
    try { data = JSON.parse(raw); } catch (_) { return res.status(502).json({ ok: false, provider, error: 'Public API did not return valid JSON.' }); }
    return res.status(200).json({ ok: true, mode: 'live', provider, label: target.label, source: target.url, checkedAt: new Date().toISOString(), data });
  } catch (err) {
    const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return res.status(502).json({ ok: false, provider, error: timedOut ? 'Public API request timed out after 5 seconds.' : 'Public API request failed: ' + String(err && err.message || err).slice(0, 180) });
  }
};
