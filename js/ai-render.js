// Photorealistic "Real" AI Interior Render Engine
// Supports 3 zero-friction modes:
// 1. Managed Proxy (Cloudflare Worker holding your free Gemini key safely server-side -> 1-click for all users!)
// 2. Instant Free Render (zero-key Pollinations.ai preview when no proxy/key is configured)
// 3. Optional Advanced User Key (Gemini or OpenAI stored locally in browser)

const AI_SETTINGS_KEY = 'hs_ai_settings_v2';

// Paste your Telegram username (without @) or WhatsApp number (e.g. 98912...) to receive free render requests directly!
export const DESIGNER_TELEGRAM = '';
export const DESIGNER_EMAIL = 'farshchi78@gmail.com';

// Auto-detects Vercel same-origin '/api/render', or falls back to your Vercel deployment URL from GitHub Pages!
export const MANAGED_RENDER_PROXY_URL =
  typeof window !== 'undefined' && !window.location.hostname.endsWith('github.io') && window.location.protocol !== 'file:'
    ? '/api/render'
    : 'https://home-studio-3d.vercel.app/api/render';

export function getAISettings() {
  try {
    return JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || '{}');
  } catch { return {}; }
}

export function saveAISettings(cfg) {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(cfg));
}

// Compress/resize any image (dataURL or URL) to lightweight JPEG (max 768px) for fast mobile uploads
export async function compressImageToBase64(src, maxDim = 768, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * ratio));
      c.height = Math.max(1, Math.round(img.height * ratio));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', quality);
      resolve({ mime: 'image/jpeg', base64: dataUrl.split(',')[1], dataUrl });
    };
    img.onerror = reject;
    img.src = src;
  });
}

export async function urlToBase64(url) {
  return compressImageToBase64(url, 768, 0.78);
}

export function dataUrlToParts(dataUrl) {
  const mime = dataUrl.split(';')[0].split(':')[1] || 'image/jpeg';
  const base64 = dataUrl.split(',')[1];
  return { mime, base64 };
}

export function buildArchitecturalPrompt(plan, userNote = '') {
  if (plan.spaceType === 'garden') {
    const area = plan.geoMeta?.areaSqm ? ` (~${plan.geoMeta.areaSqm} sqm)` : '';
    return `Create an ultra-realistic daytime drone architectural landscape photograph of this modern Iranian garden villa property (${plan.room.w.toFixed(0)}m x ${plan.room.h.toFixed(0)}m${area}) matching the exact 3D layout snapshot, perimeter stone walls, turquoise swimming pool, wooden gazebo, modern minimalist villa structure, stone pathways, and lush green trees.${userNote ? `\nCustom details: ${userNote}` : ''}
Style: Magazine-grade real architectural landscape photography, crisp sunlight, realistic foliage and water reflections, no text, no watermarks.`;
  }

  const rug = plan.items.find(i => i.type === 'rug' && i.visible !== false);
  const rugDesc = rug
    ? `a ${rug.w.toFixed(1)}m x ${rug.h.toFixed(1)}m vintage Persian rug (${rug.rugStyle || 'ivory cream with muted sage-green and terracotta accents'})`
    : 'bare glossy light gray marble-veined porcelain floor tiles';

  return `Edit and recreate an ultra-realistic, natural daylight architectural interior photograph strictly following the exact composition, lighting, camera angle, and visual style of our golden base-room reference photograph (modern Iranian apartment ${plan.room.w.toFixed(1)}m x ${plan.room.h.toFixed(1)}m) while reflecting the user's current 3D layout snapshot and selected rug/reference photos:
- Flooring & Ceiling: glossy large-format light gray marble-veined porcelain tiles; crisp white ceiling with recessed linear LED light tracks.
- Living Room Furniture: minimalist off-white textured woven sofas (one with an integrated warm walnut-tray middle console) with terracotta throw pillows, two curved warm-walnut-arm terracotta accent armchairs with off-white cushions, and a two-piece nested round coffee table (terracotta drum base with walnut tray top + open walnut frame table).
- Rug: ${rugDesc}, laid flat in natural perspective under the seating group with realistic weave and soft contact shadows.
- Open Kitchen: matte warm cream handleless cabinets, warm walnut upper cabinets, white marble backsplash, freestanding open-overhang wood-top island with terracotta bar stools, smoked-glass dirty-kitchen door, stainless fridge, and warm wood open-grid coffee bar.
- Bright natural daylight streaming through dark-gray-framed floor-to-ceiling terrace glass doors and sheer white curtains on the left.${userNote ? `\nCustom details: ${userNote}` : ''}
Style: Magazine-grade 24mm architectural interior photography matching our golden base render, realistic fabrics and rug weave, natural shadows, no text, no watermarks.`;
}

export async function generateRealRender({ mode, provider, apiKey, proxyUrl, snapshotDataUrl, refUrls, plan, userNote, onStatus }) {
  const prompt = buildArchitecturalPrompt(plan, userNote);
  const effectiveProxy = (proxyUrl || MANAGED_RENDER_PROXY_URL || '').trim();

  // MODE 1: Managed Serverless Proxy (Vercel /api/render — 100% Free Vision + True Img2Img!)
  if (mode === 'auto' && effectiveProxy) {
    // 1. Quick lightweight GET ping to check proxy health
    try {
      const ping = await fetch(effectiveProxy, { method: 'GET' });
      if (!ping.ok) throw new Error(`HTTP ${ping.status}`);
    } catch (pingErr) {
      throw new Error(`سرور رندر در دسترس نیست (${pingErr.message}).`);
    }

    // 2. Compress 3D snapshot (HD 1024px) + up to 4 reference photos for crisp Gemini Image-to-Image!
    const images = [];
    if (snapshotDataUrl) {
      try { images.push(await compressImageToBase64(snapshotDataUrl, 1024, 0.86)); }
      catch { images.push(dataUrlToParts(snapshotDataUrl)); }
    }
    for (const u of (refUrls || []).slice(0, 4)) {
      try { images.push(await compressImageToBase64(u, 768, 0.82)); } catch {}
    }

    if (onStatus) onStatus('در حال تحلیل نمای سه‌بعدی و عکس‌های واقعی شما...');

    let res;
    try {
      res = await fetch(effectiveProxy, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, images })
      });
    } catch (postErr) {
      throw new Error(`درخواست به سرور رندر قطع شد (${postErr.message}).`);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `خطای سرور رندر (${res.status})`);
    if (json.imageDataUrl) return json.imageDataUrl;

    // 3. Async job polling (never hits serverless timeouts!)
    if (json.pending && json.jobId) {
      const sep = effectiveProxy.includes('?') ? '&' : '?';
      const pollUrl = `${effectiveProxy}${sep}jobId=${encodeURIComponent(json.jobId)}`;
      const deadline = Date.now() + 180000;

      while (Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 3000));
        const pRes = await fetch(pollUrl, { method: 'GET' });
        const pJson = await pRes.json().catch(() => ({}));
        if (!pRes.ok) throw new Error(pJson.error || `خطا در بررسی وضعیت رندر (${pRes.status})`);
        if (pJson.done && pJson.imageDataUrl) {
          return pJson.imageDataUrl;
        }
        if (onStatus) {
          const elapsed = Math.round((Date.now() - (deadline - 180000)) / 1000);
          const q = pJson.processing ? 'در حال رندر نهایی تصویر...' : 'در حال پردازش روی سرور رایگان...';
          onStatus(`در حال تبدیل نمای ۳بعدی شما به عکس واقعی — ${q} (${elapsed} ثانیه)`);
        }
      }
      throw new Error('صف رندر رایگان بیش از حد شلوغ بود. لطفاً دوباره امتحان کنید.');
    }

    throw new Error('تصویری از سرور دریافت نشد.');
  }

  // MODE 2: Zero-Key Free Instant Preview (no API key needed!)
  if (mode === 'free' || (mode === 'auto' && !apiKey)) {
    const shortPrompt = `Photorealistic 24mm architectural interior photograph of a bright modern ${plan.room.w.toFixed(0)}x${plan.room.h.toFixed(0)}m luxury Iranian apartment living room and open kitchen, glossy light gray marble tile floor, off-white modern sofas with terracotta cushions, two curved walnut-arm terracotta accent armchairs, nested terracotta and walnut round coffee table, vintage ivory Persian rug with muted sage-green motifs, matte cream and warm walnut open kitchen with wood-top island and terracotta bar stools, floor-to-ceiling dark-framed terrace glass doors, soft natural daylight, ${userNote || 'clean minimalist styling'}`;
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(shortPrompt)}?width=1280&height=720&nologo=true&enhance=true&seed=${seed}`;
    // Pre-fetch to verify image loads cleanly
    const res = await fetch(url);
    if (!res.ok) throw new Error('سرویس رندر رایگان موقتاً شلوغ است. دوباره تلاش کنید.');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  // MODE 3: Direct User API Key (Gemini or OpenAI)
  if (!apiKey) throw new Error('لطفاً کلید API را در تنظیمات پیشرفته وارد کنید یا از حالت رایگان استفاده کنید.');

  if (provider === 'gemini') {
    const parts = [{ text: prompt }];
    if (snapshotDataUrl) {
      const snap = dataUrlToParts(snapshotDataUrl);
      parts.push({ inline_data: { mime_type: snap.mime, data: snap.base64 } });
    }
    for (const u of (refUrls || []).slice(0, 4)) {
      try {
        const img = u.startsWith('data:') ? dataUrlToParts(u) : await urlToBase64(u);
        parts.push({ inline_data: { mime_type: img.mime, data: img.base64 } });
      } catch {}
    }
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
      })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'خطا در ارتباط با Gemini API');
    const candParts = json.candidates?.[0]?.content?.parts || [];
    const inline = (candParts.find(p => p.inlineData || p.inline_data) || {}).inlineData || (candParts.find(p => p.inline_data) || {}).inline_data;
    if (!inline?.data) throw new Error('مدل Gemini تصویری برنگرداند.');
    return `data:${inline.mimeType || inline.mime_type || 'image/png'};base64,${inline.data}`;
  }

  if (provider === 'openai') {
    const form = new FormData();
    form.append('model', 'gpt-image-1');
    form.append('prompt', prompt);
    form.append('size', '1536x1024');
    form.append('quality', 'high');
    if (snapshotDataUrl) form.append('image[]', await (await fetch(snapshotDataUrl)).blob(), 'layout-3d.jpg');
    for (let i = 0; i < Math.min(3, (refUrls || []).length); i++) {
      try { form.append('image[]', await (await fetch(refUrls[i])).blob(), `ref-${i + 1}.jpg`); } catch {}
    }
    const res = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'خطا در ارتباط با OpenAI API');
    if (json.data?.[0]?.b64_json) return `data:image/png;base64,${json.data[0].b64_json}`;
    if (json.data?.[0]?.url) return json.data[0].url;
    throw new Error('تصویری از OpenAI دریافت نشد.');
  }

  throw new Error('سرویس نامعتبر است.');
}
