// Vercel Serverless Function — Ultra-HD Google Earth / Satellite Tile Proxy (scale=2 -> 512x512 Retina tiles!)
// Proxies Google Earth high-res satellite imagery (lyrs=s&scale=2) with multi-subdomain load balancing & Esri fallback.

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const z = parseInt(req.query.z, 10);
  const x = parseInt(req.query.x, 10);
  const y = parseInt(req.query.y, 10);
  const src = String(req.query.src || 'google');
  const sub = Math.abs(x + y) % 4; // mt0..mt3 load balancing

  if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y) || z < 0 || z > 21) {
    return res.status(400).send('Invalid tile coordinates');
  }

  // Google Earth Ultra-HD (scale=2 returns crisp 512x512 aerial tiles = 4x pixels!)
  const urls = src === 'esri'
    ? [
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
        `https://mt${sub}.google.com/vt/lyrs=s&scale=2&x=${x}&y=${y}&z=${z}`
      ]
    : [
        `https://mt${sub}.google.com/vt/lyrs=s&scale=2&x=${x}&y=${y}&z=${z}`,
        `https://mt${sub}.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${z}`,
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
      ];

  for (const url of urls) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
          'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      });
      if (!upstream.ok) continue;
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length < 400) continue; // skip empty/blank tiles at extreme zoom
      const ct = upstream.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      return res.status(200).send(buf);
    } catch {}
  }

  return res.status(502).send('Tile fetch failed');
};
