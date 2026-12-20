// Vercel Serverless Function — CORS-safe Satellite Tile Proxy for Garden/Land Aerial Import
// Proxies Google Satellite (lyrs=s) or Esri World Imagery tiles so 2D/3D canvas stitching never taints!

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const z = parseInt(req.query.z, 10);
  const x = parseInt(req.query.x, 10);
  const y = parseInt(req.query.y, 10);
  const src = String(req.query.src || 'google');

  if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y) || z < 0 || z > 21) {
    return res.status(400).send('Invalid tile coordinates');
  }

  const urls = src === 'esri'
    ? [
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
        `https://mt1.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${z}`
      ]
    : [
        `https://mt1.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${z}`,
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
      ];

  for (const url of urls) {
    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; HomeStudio3D/1.0)',
          'Accept': 'image/*'
        }
      });
      if (!upstream.ok) continue;
      const buf = Buffer.from(await upstream.arrayBuffer());
      const ct = upstream.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(buf);
    } catch {}
  }

  return res.status(502).send('Tile fetch failed');
};
