// Vercel Serverless Function — Free AI Interior Render Proxy for Home Studio 3D
// Uses GEMINI_API_KEY from Vercel Environment Variables (100% hidden from users!)
// 1) Tries native Gemini Image-to-Image models (gemini-3.1-flash-lite-image, gemini-2.5-flash-image, ...)
// 2) If Google Free Tier returns quota limit:0 on image models, automatically falls back to:
//    Gemini 2.5 Flash Vision (FREE!) analyzing the exact 3D snapshot + reference photos -> FLUX photoreal render!

const IMAGE_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image'
];

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

async function analyzeWithGeminiVision(apiKey, parts) {
  const visionPrompt = `You are an expert architectural interior photography prompt engineer.
Look carefully at the FIRST image (the user's exact 3D room layout snapshot) and the remaining reference photos (their real furniture, rug, and kitchen).
Write ONE concise, ultra-specific English photography prompt (max 110 words) that recreates the EXACT camera viewpoint, spatial layout, left-to-right furniture positions, rug placement, TV wall, open kitchen island, and terrace windows from the 3D snapshot, rendered with the exact materials and colors from the reference photos.
Output ONLY the English image-generation prompt, nothing else.`;

  const visionParts = [{ text: visionPrompt }, ...parts.slice(1)];
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: visionParts }] })
  });
  if (!r.ok) return null;
  const json = await r.json().catch(() => ({}));
  const text = json?.candidates?.[0]?.content?.parts?.find(p => p.text)?.text;
  return text ? text.trim().replace(/\s+/g, ' ') : null;
}

async function fetchFluxFallback(scenePrompt) {
  const seed = Math.floor(Math.random() * 999999);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(scenePrompt)}?width=1280&height=720&model=flux&nologo=true&enhance=true&seed=${seed}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Fallback image server HTTP ${r.status}`);
  const contentType = r.headers.get('content-type') || 'image/jpeg';
  const buf = Buffer.from(await r.arrayBuffer());
  return `data:${contentType};base64,${buf.toString('base64')}`;
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    return res.status(200).json({
      ok: true,
      service: 'Home Studio 3D Render Proxy (Vercel)',
      configured: Boolean(apiKey)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(500).json({
        error: 'کلید GEMINI_API_KEY در Environment Variables پروژه Vercel تنظیم نشده است.'
      });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    if (!body || typeof body !== 'object') {
      body = {};
    }

    const prompt = String(body.prompt || '').slice(0, 4000);
    const images = Array.isArray(body.images) ? body.images.slice(0, 4) : [];

    if (!prompt) {
      return res.status(400).json({ error: 'متن پرامپت خالی است.' });
    }

    const parts = [{ text: prompt }];
    for (const img of images) {
      if (img && img.base64) {
        parts.push({
          inline_data: {
            mime_type: img.mime || 'image/jpeg',
            data: img.base64
          }
        });
      }
    }

    const errors = [];

    // 1) Try native Gemini image-to-image models first
    for (const model of IMAGE_MODELS) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        })
      });

      const json = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const msg = (json && json.error && json.error.message) || `HTTP ${upstream.status}`;
        errors.push(`${model}: ${msg}`);
        continue;
      }

      const cParts = json?.candidates?.[0]?.content?.parts || [];
      const found = cParts.find(p => p.inlineData || p.inline_data);
      const inline = found && (found.inlineData || found.inline_data);

      if (inline && inline.data) {
        const mime = inline.mimeType || inline.mime_type || 'image/png';
        return res.status(200).json({
          imageDataUrl: `data:${mime};base64,${inline.data}`,
          model,
          engine: 'gemini-image'
        });
      }

      const textPart = cParts.find(p => p.text);
      errors.push(`${model}: ${(textPart && textPart.text ? textPart.text.slice(0, 120) : 'No image returned')}`);
    }

    // 2) Free-tier fallback: Gemini 2.5 Flash Vision (reads exact 3D snapshot + refs) -> FLUX render
    try {
      const visionScene = await analyzeWithGeminiVision(apiKey, parts);
      const finalPrompt = visionScene
        ? `Photorealistic 24mm architectural interior photograph, ${visionScene}, natural daylight, ultra-detailed fabrics and marble floor reflections, magazine photography`
        : prompt.slice(0, 700);
      const imageDataUrl = await fetchFluxFallback(finalPrompt);
      return res.status(200).json({
        imageDataUrl,
        model: 'gemini-2.5-flash-vision+flux',
        engine: 'gemini-vision-flux',
        visionUsed: Boolean(visionScene)
      });
    } catch (fbErr) {
      errors.push(`vision-flux: ${fbErr && fbErr.message ? fbErr.message : String(fbErr)}`);
    }

    return res.status(502).json({ error: errors.join(' | ') || 'مدل تصویری برنگرداند.' });
  } catch (err) {
    return res.status(500).json({
      error: err && err.message ? err.message : String(err)
    });
  }
};
