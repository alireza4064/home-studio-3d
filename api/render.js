// Vercel Serverless Function — 100% Free True Image-to-Image Render Proxy for Home Studio 3D
// Uses:
// 1) Gemini 2.5 Flash Vision (FREE on GEMINI_API_KEY) to analyze the exact 3D snapshot + reference photos
// 2) AI Horde (100% FREE, no credit card, true img2img!) with dynamic online-worker model selection
//    + instant async jobId response so Vercel NEVER hits serverless timeouts!

const HORDE_API = 'https://aihorde.net/api/v2';
const HORDE_HEADERS = {
  'Content-Type': 'application/json',
  'apikey': process.env.HORDE_API_KEY || '0000000000',
  'Client-Agent': 'HomeStudio3D:1.0:alireza4064'
};

const REALISTIC_HINT = /juggernaut|albedo|realistic|icbinp|deliberate|epicrealism|absolutereality|cyberrealistic|dreamshaper|realvis|photon|protovision|sdxl|flux|architecture|interior|analog/i;
const AVOID_HINT = /anime|hentai|waifu|pony|furry|cartoon|manga|nsfw|anything|counterfeit|meina|abyss|pastel|pixel|toon|comic|3d/i;

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

async function pickFastestPhotorealModels() {
  try {
    const r = await fetch(`${HORDE_API}/status/models?type=image`, { headers: HORDE_HEADERS });
    if (!r.ok) return ['ICBINP - I Can\'t Believe It\'s Not Photography', 'Deliberate', 'Realistic Vision'];
    const list = await r.json();
    const online = (Array.isArray(list) ? list : [])
      .filter(m => m && m.count > 0 && m.name && !AVOID_HINT.test(m.name));

    const preferred = online
      .filter(m => REALISTIC_HINT.test(m.name))
      .sort((a, b) => (a.eta - b.eta) || (b.count - a.count));

    const pool = preferred.length >= 2 ? preferred : online.sort((a, b) => (a.eta - b.eta) || (b.count - a.count));
    const names = pool.slice(0, 6).map(m => m.name);
    return names.length ? names : ['Deliberate', 'Realistic Vision'];
  } catch {
    return ['Deliberate', 'Realistic Vision'];
  }
}

async function analyzeWithGeminiVision(apiKey, parts) {
  const visionPrompt = `Look closely at the FIRST image (the user's exact 3D living room & kitchen layout) and the remaining reference photos (their real off-white woven sofas, terracotta curved-arm armchairs, nested round coffee table, vintage ivory Persian rug, matte cream & walnut open kitchen).
Write ONE concise English architectural interior photography prompt (max 70 words) describing this exact room, camera angle, furniture colors, rug, kitchen island, and natural daylight so an img2img model turns the 3D render into a real photograph.
Output ONLY the English prompt, no markdown.`;

  const visionParts = [{ text: visionPrompt }, ...parts.slice(1)];
  for (const vModel of ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest']) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${vModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: visionParts }] })
    });
    if (!r.ok) continue;
    const json = await r.json().catch(() => ({}));
    const text = json?.candidates?.[0]?.content?.parts?.find(p => p.text)?.text;
    if (text) return text.trim().replace(/\s+/g, ' ');
  }
  return null;
}

async function handleJobPoll(jobId, res) {
  const checkRes = await fetch(`${HORDE_API}/generate/check/${encodeURIComponent(jobId)}`, { headers: HORDE_HEADERS });
  const checkJson = await checkRes.json().catch(() => ({}));

  if (!checkRes.ok) {
    return res.status(502).json({ error: checkJson.message || `Status check HTTP ${checkRes.status}` });
  }
  if (checkJson.faulted) {
    return res.status(502).json({ error: 'رندر در سرور رایگان با خطا مواجه شد. لطفاً دوباره امتحان کنید.' });
  }
  if (!checkJson.done) {
    return res.status(200).json({
      done: false,
      wait_time: checkJson.wait_time || 15,
      queue_position: checkJson.queue_position || 0,
      processing: checkJson.processing || 0
    });
  }

  const statusRes = await fetch(`${HORDE_API}/generate/status/${encodeURIComponent(jobId)}`, { headers: HORDE_HEADERS });
  const statusJson = await statusRes.json().catch(() => ({}));
  const gen = statusJson?.generations?.[0];
  if (!gen || !gen.img) {
    return res.status(502).json({ error: 'تصویری در خروجی یافت نشد. دوباره تلاش کنید.' });
  }

  if (gen.img.startsWith('http')) {
    const imgRes = await fetch(gen.img);
    if (!imgRes.ok) {
      return res.status(502).json({ error: `خطا در دانلود تصویر خروجی (${imgRes.status})` });
    }
    const mime = imgRes.headers.get('content-type') || 'image/webp';
    const buf = Buffer.from(await imgRes.arrayBuffer());
    return res.status(200).json({
      done: true,
      imageDataUrl: `data:${mime};base64,${buf.toString('base64')}`,
      model: gen.model || 'AI Horde img2img'
    });
  }

  return res.status(200).json({
    done: true,
    imageDataUrl: `data:image/webp;base64,${gen.img}`,
    model: gen.model || 'AI Horde img2img'
  });
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    if (req.query && req.query.jobId) {
      try {
        return await handleJobPoll(String(req.query.jobId), res);
      } catch (err) {
        return res.status(500).json({ error: err && err.message ? err.message : String(err) });
      }
    }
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
    const images = Array.isArray(body.images) ? body.images.slice(0, 5) : [];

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

    // === PRIORITY 1: Native Google Gemini Multimodal Image-to-Image (Magazine-Grade Real!) ===
    // Runs server-side on Vercel (US/EU IP) -> works seamlessly for users in Iran without geo-blocks!
    if (apiKey) {
      const GEMINI_IMAGE_MODELS = [
        'gemini-2.5-flash-image',
        'gemini-3.1-flash-image-preview',
        'gemini-3-pro-image-preview'
      ];
      for (const model of GEMINI_IMAGE_MODELS) {
        try {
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
          if (upstream.ok) {
            const cParts = json?.candidates?.[0]?.content?.parts || [];
            const found = cParts.find(p => p.inlineData || p.inline_data);
            const inline = found && (found.inlineData || found.inline_data);
            if (inline && inline.data) {
              const mime = inline.mimeType || inline.mime_type || 'image/png';
              return res.status(200).json({
                imageDataUrl: `data:${mime};base64,${inline.data}`,
                model,
                engine: 'gemini-native-image'
              });
            }
          }
        } catch {}
      }
    }

    // === FALLBACK (when GEMINI_API_KEY is Free Tier with limit:0 on image models) ===
    // Run Gemini 2.5 Flash Vision (FREE) + AI Horde active model lookup in parallel (~2s total!)
    const [visionScene, activeModels] = await Promise.all([
      apiKey ? analyzeWithGeminiVision(apiKey, parts).catch(() => null) : Promise.resolve(null),
      pickFastestPhotorealModels()
    ]);

    const scenePrompt = visionScene || 'bright modern Iranian apartment living room and open kitchen, glossy light gray marble floor, off-white textured sofas with terracotta cushions, two curved walnut-arm terracotta armchairs, vintage ivory Persian rug, matte cream and warm walnut kitchen island';
    const negative = 'cartoon, 3d render, lowpoly, plastic, cgi, blurry, deformed, warped walls, text, watermark, logo, dark, noisy';

    const payload = {
      prompt: `RAW DSLR architectural interior photograph, shot on Canon EOS R5 24mm lens, ${scenePrompt}, real sunlight casting soft shadows, realistic woven linen sofa fabric, glossy veined light gray marble porcelain floor reflections, photorealistic textures ### ${negative}, flat illustration, vector art, painting, smooth shading`,
      nsfw: false,
      censor_nsfw: false,
      trusted_workers: false,
      slow_workers: true,
      r2: true,
      models: activeModels,
      params: {
        sampler_name: 'k_euler_a',
        cfg_scale: 7.5,
        width: 512,
        height: 512,
        steps: 26,
        karras: true,
        n: 1
      }
    };

    const snapshotBase64 = images[0] && images[0].base64 ? images[0].base64 : null;
    if (snapshotBase64) {
      payload.source_image = snapshotBase64;
      payload.source_processing = 'img2img';
      payload.params.denoising_strength = 0.68;
    }

    const submitRes = await fetch(`${HORDE_API}/generate/async`, {
      method: 'POST',
      headers: HORDE_HEADERS,
      body: JSON.stringify(payload)
    });
    const submitJson = await submitRes.json().catch(() => ({}));
    if (!submitRes.ok || !submitJson.id) {
      return res.status(502).json({
        error: submitJson.message || `خطا در ارسال درخواست رندر (${submitRes.status})`
      });
    }

    return res.status(200).json({
      pending: true,
      jobId: submitJson.id,
      models: activeModels,
      visionUsed: Boolean(visionScene)
    });
  } catch (err) {
    return res.status(500).json({
      error: err && err.message ? err.message : String(err)
    });
  }
};
