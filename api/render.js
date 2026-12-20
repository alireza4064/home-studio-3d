// Vercel Serverless Function — 100% Free True Image-to-Image Render Proxy for Home Studio 3D
// Pipeline:
// 1) Tries native Gemini Image-to-Image (works automatically if billing is enabled on GEMINI_API_KEY)
// 2) Free Tier Zero-Cost Pipeline:
//    - Gemini 2.5 Flash Vision (100% FREE on GEMINI_API_KEY) inspects the exact 3D snapshot + reference photos
//    - AI Horde (100% FREE, no credit card, true img2img!) transforms the ACTUAL 3D snapshot into a photorealistic interior photo!

const IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-lite-image'
];

const HORDE_API = 'https://aihorde.net/api/v2';
const HORDE_HEADERS = {
  'Content-Type': 'application/json',
  'apikey': process.env.HORDE_API_KEY || '0000000000',
  'Client-Agent': 'HomeStudio3D:1.0:alireza4064'
};

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function analyzeWithGeminiVision(apiKey, parts) {
  const visionPrompt = `Look closely at the FIRST image (the user's exact 3D living room & kitchen layout) and the remaining reference photos (their real off-white woven sofas, terracotta curved-arm armchairs, nested round coffee table, vintage ivory Persian rug, matte cream & walnut open kitchen).
Write ONE concise English architectural photography prompt (max 75 words) describing this exact interior scene, camera angle, materials, warm natural daylight, and realistic textures so an img2img model transforms the 3D render into a magazine-grade real photograph.
Output ONLY the English prompt, no markdown, no bullets.`;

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

async function generateWithAiHordeImg2Img(scenePrompt, snapshotBase64) {
  const negative = 'cartoon, 3d render, lowpoly, plastic, cgi, blurry, deformed, warped walls, text, watermark, logo, dark, noisy';
  const payload = {
    prompt: `Ultra-realistic 24mm architectural interior photograph, ${scenePrompt}, natural daylight, realistic woven sofa fabric, veined light gray porcelain floor reflections, crisp shadows ### ${negative}`,
    nsfw: false,
    censor_nsfw: false,
    trusted_workers: false,
    slow_workers: true,
    r2: true,
    models: ['Realistic Vision', 'Deliberate', 'AbsoluteReality', 'DreamShaper', 'ICBINP - I Can\'t Believe It\'s Not Photography'],
    params: {
      sampler_name: 'k_euler_a',
      cfg_scale: 7,
      width: 512,
      height: 512,
      steps: 24,
      karras: true,
      n: 1
    }
  };

  if (snapshotBase64) {
    payload.source_image = snapshotBase64;
    payload.source_processing = 'img2img';
    payload.params.denoising_strength = 0.62;
  }

  const submitRes = await fetch(`${HORDE_API}/generate/async`, {
    method: 'POST',
    headers: HORDE_HEADERS,
    body: JSON.stringify(payload)
  });

  const submitJson = await submitRes.json().catch(() => ({}));
  if (!submitRes.ok || !submitJson.id) {
    throw new Error(submitJson.message || `AI Horde submit HTTP ${submitRes.status}`);
  }

  const jobId = submitJson.id;
  const deadline = Date.now() + 44000;

  while (Date.now() < deadline) {
    await sleep(2500);
    const checkRes = await fetch(`${HORDE_API}/generate/check/${jobId}`, { headers: HORDE_HEADERS });
    const checkJson = await checkRes.json().catch(() => ({}));
    if (checkJson.faulted) {
      throw new Error('AI Horde worker faulted while rendering');
    }
    if (checkJson.done) {
      break;
    }
  }

  const statusRes = await fetch(`${HORDE_API}/generate/status/${jobId}`, { headers: HORDE_HEADERS });
  const statusJson = await statusRes.json().catch(() => ({}));
  const gen = statusJson?.generations?.[0];
  if (!gen || !gen.img) {
    throw new Error('صف رندر رایگان الان شلوغ است (زمان تمام شد). لطفاً یک بار دیگر دکمه را بزنید.');
  }

  if (gen.img.startsWith('http')) {
    const imgRes = await fetch(gen.img);
    if (!imgRes.ok) throw new Error(`Failed downloading generated image (${imgRes.status})`);
    const mime = imgRes.headers.get('content-type') || 'image/webp';
    const buf = Buffer.from(await imgRes.arrayBuffer());
    return {
      imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
      model: gen.model || 'AI Horde img2img'
    };
  }

  return {
    imageDataUrl: `data:image/webp;base64,${gen.img}`,
    model: gen.model || 'AI Horde img2img'
  };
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

    // 1) Try native Gemini Image-to-Image if API key is present
    if (apiKey) {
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
          errors.push(`${model}: ${msg.slice(0, 140)}`);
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
      }
    }

    // 2) 100% Free Pipeline: Gemini 2.5 Flash Vision + AI Horde True Image-to-Image (transforms actual 3D snapshot!)
    try {
      const visionScene = apiKey ? await analyzeWithGeminiVision(apiKey, parts) : null;
      const scenePrompt = visionScene || 'bright modern Iranian apartment living room and open kitchen, glossy light gray marble floor, off-white textured sofas with terracotta cushions, two curved walnut-arm terracotta armchairs, vintage ivory Persian rug, matte cream and warm walnut kitchen island';
      const snapshotBase64 = images[0] && images[0].base64 ? images[0].base64 : null;
      const hordeOut = await generateWithAiHordeImg2Img(scenePrompt, snapshotBase64);

      return res.status(200).json({
        imageDataUrl: hordeOut.imageDataUrl,
        model: hordeOut.model,
        engine: 'gemini-vision-horde-img2img',
        visionUsed: Boolean(visionScene)
      });
    } catch (hordeErr) {
      errors.push(`horde-img2img: ${hordeErr && hordeErr.message ? hordeErr.message : String(hordeErr)}`);
    }

    return res.status(502).json({ error: errors.join(' | ') || 'خطا در تولید تصویر.' });
  } catch (err) {
    return res.status(500).json({
      error: err && err.message ? err.message : String(err)
    });
  }
};
