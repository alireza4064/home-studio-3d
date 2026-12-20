// Vercel Serverless Function — Free Gemini Image-to-Image Proxy for Home Studio 3D
// Set GEMINI_API_KEY in Vercel Project Settings -> Environment Variables (100% hidden from users!)

const MODELS = [
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-image-preview',
  'gemini-3.1-flash-image-preview',
  'gemini-3-pro-image-preview'
];

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (req.query && req.query.models === '1' && apiKey) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
        const data = await r.json().catch(() => ({}));
        const list = (data.models || [])
          .filter(m => /image|imagen|flash/i.test(m.name || ''))
          .map(m => ({ name: m.name, methods: m.supportedGenerationMethods }));
        return res.status(200).json({ ok: true, configured: true, count: list.length, models: list });
      } catch (e) {
        return res.status(500).json({ ok: false, error: String(e && e.message ? e.message : e) });
      }
    }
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

    for (const model of MODELS) {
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

      const cParts = (json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
      const found = cParts.find(p => p.inlineData || p.inline_data);
      const inline = found && (found.inlineData || found.inline_data);

      if (inline && inline.data) {
        const mime = inline.mimeType || inline.mime_type || 'image/png';
        return res.status(200).json({
          imageDataUrl: `data:${mime};base64,${inline.data}`,
          model
        });
      }

      const textPart = cParts.find(p => p.text);
      errors.push(`${model}: ${(textPart && textPart.text ? textPart.text.slice(0, 140) : 'No image returned')}`);
    }

    return res.status(502).json({ error: errors.join(' | ') || 'مدل Gemini تصویری برنگرداند.' });
  } catch (err) {
    return res.status(500).json({
      error: err && err.message ? err.message : String(err)
    });
  }
};
