// Vercel Serverless Function — AI Satellite Aerial Land Analyzer (Gemini 2.5 Flash Vision — FREE!)
// Analyzes a satellite aerial image with an orange land boundary and extracts exact normalized [0..1] coordinates
// for existing buildings/villas, swimming pools, gazebos, trees, paved paths, internal walls, and ground type!

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(200).json({ ok: false, reason: 'no_api_key', items: [], walls: [], groundType: 'grass' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const imageBase64 = body && body.imageBase64 ? String(body.imageBase64) : '';
    const widthM = Number(body && body.widthM) || 30;
    const heightM = Number(body && body.heightM) || 30;

    if (!imageBase64) {
      return res.status(400).json({ error: 'Missing aerial image' });
    }

    const prompt = `You are a precision architectural & landscape surveyor analyzing a top-down satellite aerial photograph of a real land plot (${widthM.toFixed(1)}m wide x ${heightM.toFixed(1)}m tall).
The user's property boundary is drawn as a bright ORANGE polygon outline on the image.

Carefully inspect EVERYTHING visible INSIDE the orange polygon and return ONLY valid JSON with this exact schema:
{
  "groundType": "grass" | "courtyard" | "orchard",
  "items": [
    {
      "type": "villa" | "pool" | "gazebo" | "tree" | "path",
      "name": "short Persian label",
      "nx": 0.0 to 1.0 (horizontal center, 0=left edge of image, 1=right edge),
      "ny": 0.0 to 1.0 (vertical center, 0=top edge of image, 1=bottom edge),
      "nw": 0.03 to 0.7 (width fraction of image),
      "nh": 0.03 to 0.7 (height fraction of image),
      "angle": -90 to 90 (rotation degrees if tilted)
    }
  ],
  "walls": [
    {
      "name": "دیوار داخلی",
      "nx1": 0.0 to 1.0, "ny1": 0.0 to 1.0,
      "nx2": 0.0 to 1.0, "ny2": 0.0 to 1.0
    }
  ]
}

Rules:
- Detect ONLY real features clearly visible INSIDE the orange boundary (buildings/roofs -> "villa", blue/turquoise rectangles -> "pool", small square roofs/pergolas -> "gazebo", green circular tree canopies -> "tree" up to 18 main trees, gray/beige driveways/walkways -> "path").
- Do NOT include the outer orange boundary itself in "walls" (we already have it); only include internal dividing walls if clearly visible.
- Keep coordinates super accurate to the pixel positions in the image.`;

    const VISION_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'];
    let upstream = null;
    let json = {};
    let lastReason = '';

    for (const model of VISION_MODELS) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: imageBase64 } }
            ]
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.15
          }
        })
      });
      json = await upstream.json().catch(() => ({}));
      if (upstream.ok) break;
      lastReason = json?.error?.message || `HTTP ${upstream.status} (${model})`;
    }

    if (!upstream || !upstream.ok) {
      return res.status(200).json({ ok: false, reason: lastReason || 'Vision failed', items: [], walls: [], groundType: 'grass' });
    }

    const rawText = json?.candidates?.[0]?.content?.parts?.find(p => p.text)?.text || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawText.replace(/^```json\s*|\s*```$/g, '').trim());
    } catch {
      parsed = {};
    }

    const validTypes = new Set(['villa', 'pool', 'gazebo', 'tree', 'path']);
    const items = (Array.isArray(parsed.items) ? parsed.items : [])
      .filter(it => it && validTypes.has(it.type) && Number.isFinite(it.nx) && Number.isFinite(it.ny))
      .slice(0, 28)
      .map(it => ({
        type: it.type,
        name: String(it.name || ''),
        nx: Math.min(0.95, Math.max(0.05, Number(it.nx))),
        ny: Math.min(0.95, Math.max(0.05, Number(it.ny))),
        nw: Math.min(0.75, Math.max(0.03, Number(it.nw) || 0.08)),
        nh: Math.min(0.75, Math.max(0.03, Number(it.nh) || 0.08)),
        angle: Math.max(-90, Math.min(90, Number(it.angle) || 0))
      }));

    const walls = (Array.isArray(parsed.walls) ? parsed.walls : [])
      .filter(w => w && Number.isFinite(w.nx1) && Number.isFinite(w.ny1) && Number.isFinite(w.nx2) && Number.isFinite(w.ny2))
      .slice(0, 12);

    return res.status(200).json({
      ok: true,
      groundType: ['grass', 'courtyard', 'orchard'].includes(parsed.groundType) ? parsed.groundType : 'grass',
      items,
      walls
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      reason: err && err.message ? err.message : String(err),
      items: [],
      walls: [],
      groundType: 'grass'
    });
  }
};
