// FREE Cloudflare Worker Proxy for 1-Click Gemini Real Interior Renders (NO API key needed by visitors!)
// Deploy free at dash.cloudflare.com -> Workers & Pages -> Create Worker
// Add Secret Environment Variable: GEMINI_API_KEY (from aistudio.google.com)
// Then paste your Worker URL into MANAGED_RENDER_PROXY_URL in js/ai-render.js!

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: cors });

    try {
      const { prompt, images = [] } = await request.json();
      if (!env.GEMINI_API_KEY) {
        return new Response(JSON.stringify({ error: 'Server missing GEMINI_API_KEY secret' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      const parts = [{ text: prompt }];
      for (const img of images.slice(0, 4)) {
        if (img?.base64) {
          parts.push({ inline_data: { mime_type: img.mime || 'image/jpeg', data: img.base64 } });
        }
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        })
      });

      const json = await res.json();
      if (!res.ok) {
        return new Response(JSON.stringify({ error: json.error?.message || 'Gemini API error' }), { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      const candParts = json.candidates?.[0]?.content?.parts || [];
      const found = candParts.find(p => p.inlineData || p.inline_data);
      const inline = found?.inlineData || found?.inline_data;
      if (!inline?.data) {
        return new Response(JSON.stringify({ error: 'No image returned by model' }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      const imageDataUrl = `data:${inline.mimeType || inline.mime_type || 'image/png'};base64,${inline.data}`;
      return new Response(JSON.stringify({ imageDataUrl }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message || 'Server error' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
  }
};
