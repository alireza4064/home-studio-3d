// Photorealistic "Real" AI Interior Render Engine
// Supports BOTH Gemini API (Nano Banana / Gemini Image) AND OpenAI Images API (gpt-image-1)
// Keys are kept strictly in browser localStorage and never stored in Git.

const AI_SETTINGS_KEY = 'hs_ai_settings_v1';

export function getAISettings() {
  try {
    return JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || '{}');
  } catch { return {}; }
}

export function saveAISettings(cfg) {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(cfg));
}

export async function urlToBase64(url) {
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result;
      const mime = dataUrl.split(';')[0].split(':')[1] || 'image/jpeg';
      const base64 = dataUrl.split(',')[1];
      resolve({ mime, base64, dataUrl, blob });
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToParts(dataUrl) {
  const mime = dataUrl.split(';')[0].split(':')[1] || 'image/jpeg';
  const base64 = dataUrl.split(',')[1];
  return { mime, base64 };
}

export function buildArchitecturalPrompt(plan, userNote = '') {
  const rug = plan.items.find(i => i.type === 'rug' && i.visible !== false);
  const rugDesc = rug
    ? `a ${rug.w.toFixed(1)}m x ${rug.h.toFixed(1)}m vintage Persian rug (${rug.rugStyle || 'ivory cream with muted sage-green and terracotta accents'})`
    : 'bare glossy light gray marble-veined porcelain floor tiles';

  return `Create an ultra-realistic, natural daylight architectural interior photograph of this exact modern Iranian apartment (${plan.room.w.toFixed(1)}m wide x ${plan.room.h.toFixed(1)}m long) based strictly on the provided 3D camera layout snapshot and the real reference photos of the apartment, furniture, kitchen, and rug.

KEY DETAILS TO MATCH ACCURATELY:
- Follow the EXACT camera angle, wall placement, room proportions, and furniture layout shown in the 3D layout snapshot.
- Flooring: glossy large-format light gray marble-veined porcelain tiles. Ceiling: crisp white flat ceiling with recessed linear LED light tracks.
- Living Room Furniture: modern minimalist off-white/ivory textured woven sofas (one with an integrated warm walnut-tray middle console) with terracotta throw pillows, two curved warm-walnut-arm terracotta/brick-orange accent armchairs with off-white cushions, and a two-piece nested round coffee table (terracotta drum base with walnut tray top + taller open walnut frame table).
- Rug: ${rugDesc}, laid flat under the living room seating group.
- Kitchen: matte warm cream/beige handleless cabinetry, warm natural walnut upper cabinets, white marble backsplash, freestanding open-overhang wood-top island with terracotta-and-walnut bar stools, corner dark smoked-glass dirty-kitchen door, wood-framed fridge niche, and warm wood open-grid coffee bar.
- Natural bright daylight streaming through dark-gray-framed floor-to-ceiling terrace glass doors and sheer-curtained windows.
${userNote ? `\nUSER CUSTOM NOTE: ${userNote}` : ''}
Style: Magazine-grade photorealistic architectural interior photography, 24mm lens, crisp realistic fabric & rug weave, natural shadows, no text, no watermarks.`;
}

export async function generateRealRender({ provider, apiKey, snapshotDataUrl, refUrls, plan, userNote }) {
  if (!apiKey) throw new Error('لطفاً کلید API خود را در همین پنجره وارد کنید.');
  const prompt = buildArchitecturalPrompt(plan, userNote);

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
    const imgPart = candParts.find(p => p.inlineData || p.inline_data);
    const inline = imgPart?.inlineData || imgPart?.inline_data;
    if (!inline?.data) throw new Error('مدل Gemini تصویری برنگرداند. دوباره تلاش کنید یا کلید/مدل را چک کنید.');
    return `data:${inline.mimeType || inline.mime_type || 'image/png'};base64,${inline.data}`;
  }

  if (provider === 'openai') {
    const form = new FormData();
    form.append('model', 'gpt-image-1');
    form.append('prompt', prompt);
    form.append('size', '1536x1024');
    form.append('quality', 'high');

    if (snapshotDataUrl) {
      const snapBlob = await (await fetch(snapshotDataUrl)).blob();
      form.append('image[]', snapBlob, 'layout-3d.jpg');
    }
    for (let i = 0; i < Math.min(3, (refUrls || []).length); i++) {
      try {
        const b = await (await fetch(refUrls[i])).blob();
        form.append('image[]', b, `ref-${i + 1}.jpg`);
      } catch {}
    }

    const res = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'خطا در ارتباط با OpenAI API');
    const b64 = json.data?.[0]?.b64_json;
    if (b64) return `data:image/png;base64,${b64}`;
    if (json.data?.[0]?.url) return json.data[0].url;
    throw new Error('پاسخ تصویری از OpenAI دریافت نشد.');
  }

  throw new Error('سرویس انتخاب‌شده نامعتبر است.');
}
