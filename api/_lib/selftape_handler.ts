import type { VercelRequest, VercelResponse } from '@vercel/node';

function collectKeys(base: string): string[] {
  const raw: (string | undefined)[] = [process.env[base]];
  for (let i = 2; i <= 10; i++) raw.push(process.env[`${base}_${i}`]);
  return [
    ...new Set(
      raw
        .filter(Boolean)
        .flatMap((k) => String(k).split(','))
        .map((k) => k.trim())
        .filter(Boolean)
    ),
  ];
}

function setStudioCors(req: VercelRequest, res: VercelResponse) {
  const origin = String(req.headers.origin || '');
  const allowed =
    !origin ||
    origin === 'https://studio.muvidb.com' ||
    origin === 'https://muvidb.com' ||
    origin === 'https://www.muvidb.com' ||
    /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin);
  if (allowed && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
}

const STYLE_PROMPTS: Record<string, string> = {
  sketch:
    'rough black and white film director pencil storyboard sketch on off-white drafting paper, expressive charcoal shading, framing marks, no text or letters',
  anime:
    'crisp Japanese anime manga panel illustration, dramatic ink linework, screentone shading, expressive cinematic composition, high contrast, no speech bubbles or text',
  comic:
    'rich graphic novel comic book panel, bold ink outlines, warm amber and deep indigo noir lighting, halftone texture, no text or letters',
  lookbook:
    'cinematic 35mm movie still color lookbook frame, African Nollywood cinema aesthetic, dramatic motivated lighting, shallow depth of field, no text or letters',
};

let cachedVoices: any[] | null = null;
let cachedVoicesAt = 0;

export async function handleSelfTapeOp(req: VercelRequest, res: VercelResponse, op: string) {
  setStudioCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const cohereKeys = collectKeys('COHERE_API_KEY');
  const groqKeys = collectKeys('GROQ_API_KEY');
  const geminiKeys = collectKeys('GEMINI_API_KEY');
  const elevenKey = process.env.ELEVENLABS_API_KEY || '';
  const openaiKey = process.env.OPENAI_API_KEY || '';

  // 1. Safe runtime config (never exposes secrets)
  if (op === 'selftape-config') {
    return res.status(200).json({
      hasCohere: cohereKeys.length > 0,
      hasElevenLabs: Boolean(elevenKey),
      hasGroq: groqKeys.length > 0,
      hasGeminiImage: geminiKeys.length > 0,
      hasOpenAI: Boolean(openaiKey),
      supabaseUrl: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '',
      supabaseAnonKey: process.env.VITE_SUPABASE_ANON_KEY || '',
    });
  }

  // 2. Cohere PDF/Text -> editable characters & blocks
  if (op === 'selftape-parse') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!cohereKeys.length) {
      return res.status(503).json({ error: 'COHERE_API_KEY is not configured in Vercel environment.' });
    }
    const cleanText = String(req.body?.text || '').trim().slice(0, 28000);
    if (!cleanText) return res.status(400).json({ error: 'Script text is empty.' });

    const model = process.env.COHERE_CHAT_MODEL || 'command-r-08-2024';
    for (const key of cohereKeys) {
      try {
        const coRes = await fetch('https://api.cohere.com/v2/chat', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [
              {
                role: 'system',
                content:
                  'You are a screenplay parser. Return STRICT JSON ONLY (no markdown fences). Schema: {"title":"string or null","characters":["NAME"],"blocks":[{"type":"heading"|"action"|"dialogue","character":"NAME or null","parenthetical":"(note) or null","text":"exact line text"}]}. Keep character names UPPERCASE. Preserve dialogue verbatim. Strip page numbers & watermarks.',
              },
              { role: 'user', content: `Parse this script:\n\n${cleanText}` },
            ],
          }),
        });
        const coJson: any = await coRes.json();
        if (!coRes.ok) continue;
        const raw = (coJson?.message?.content || []).map((c: any) => c.text || '').join('').trim();
        const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const a = stripped.indexOf('{');
        const b = stripped.lastIndexOf('}');
        if (a < 0 || b <= a) continue;
        const parsed = JSON.parse(stripped.slice(a, b + 1));
        const blocks = (Array.isArray(parsed.blocks) ? parsed.blocks : [])
          .filter((blk: any) => blk && blk.text)
          .map((blk: any, i: number) => ({
            id: `ai-${i}`,
            type: blk.type === 'heading' || blk.type === 'action' ? blk.type : 'dialogue',
            character: blk.character ? String(blk.character).trim().toUpperCase() : null,
            parenthetical: blk.parenthetical ? String(blk.parenthetical).trim() : null,
            text: String(blk.text).trim(),
          }));
        const counts = new Map<string, number>();
        for (const blk of blocks) {
          if (blk.type === 'dialogue' && blk.character) {
            counts.set(blk.character, (counts.get(blk.character) || 0) + 1);
          }
        }
        const characters = Array.from(counts.entries())
          .sort((x, y) => y[1] - x[1])
          .map(([name, count]) => ({ name, count }));
        return res.status(200).json({ title: parsed.title || null, characters, blocks });
      } catch {
        // try next key
      }
    }
    return res.status(502).json({ error: 'Cohere parsing failed across configured keys.' });
  }

  // 3. SetSnitch-style AI Script Breakdown + Shot List (Cohere v2)
  if (op === 'selftape-breakdown') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!cohereKeys.length) {
      return res.status(200).json({ scenes: null, engine: 'local-fallback', error: 'COHERE_API_KEY not configured' });
    }
    const cleanText = String(req.body?.text || '').trim().slice(0, 24000);
    if (!cleanText) return res.status(400).json({ error: 'Script text is empty.' });

    const model = process.env.COHERE_CHAT_MODEL || 'command-r-08-2024';
    for (const key of cohereKeys) {
      try {
        const coRes = await fetch('https://api.cohere.com/v2/chat', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            temperature: 0.15,
            messages: [
              {
                role: 'system',
                content:
                  'You are a film 1st AD and storyboard artist. Return STRICT JSON ONLY (no markdown fences). Schema: {"scenes":[{"number":1,"heading":"INT. LOCATION - DAY","intExt":"INT","location":"LOCATION","timeOfDay":"DAY","summary":"1 sentence","elements":{"cast":["NAME"],"props":["Prop"],"wardrobe":["Item"],"vehicles":["Vehicle"],"sfx":["Effect"],"locations":["Location"]},"shots":[{"shotNumber":"1A","shotType":"WS|MS|MCU|CU|OTS|ECU","lens":"24mm|35mm|50mm|85mm","cameraMove":"short move","character":"NAME or null","dialogue":"short quote or empty","action":"visual beat","emotion":"neutral|quiet|warm|sad|angry|fearful|excited|sarcastic","visualPrompt":"anonymized visual prompt with NO real people or character names, describing framing, setting, lighting and mood"}]}]}. Limit to 8 shots per scene.',
              },
              { role: 'user', content: `Break down this script:\n\n${cleanText}` },
            ],
          }),
        });
        const coJson: any = await coRes.json();
        if (!coRes.ok) continue;
        const raw = (coJson?.message?.content || []).map((c: any) => c.text || '').join('').trim();
        const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const a = stripped.indexOf('{');
        const b = stripped.lastIndexOf('}');
        if (a < 0 || b <= a) continue;
        const parsed = JSON.parse(stripped.slice(a, b + 1));
        const scenes = (Array.isArray(parsed.scenes) ? parsed.scenes : []).map((sc: any, sIdx: number) => ({
          id: `ai-sc-${sIdx + 1}`,
          number: Number(sc.number) || sIdx + 1,
          heading: String(sc.heading || `SCENE ${sIdx + 1}`),
          intExt: String(sc.intExt || 'INT').toUpperCase(),
          location: String(sc.location || 'LOCATION'),
          timeOfDay: String(sc.timeOfDay || 'DAY').toUpperCase(),
          summary: String(sc.summary || ''),
          elements: {
            cast: Array.isArray(sc.elements?.cast) ? sc.elements.cast : [],
            props: Array.isArray(sc.elements?.props) ? sc.elements.props : [],
            wardrobe: Array.isArray(sc.elements?.wardrobe) ? sc.elements.wardrobe : [],
            vehicles: Array.isArray(sc.elements?.vehicles) ? sc.elements.vehicles : [],
            sfx: Array.isArray(sc.elements?.sfx) ? sc.elements.sfx : [],
            locations: Array.isArray(sc.elements?.locations) ? sc.elements.locations : [],
          },
          shots: (Array.isArray(sc.shots) ? sc.shots : []).map((sh: any, i: number) => ({
            id: `ai-sc-${sIdx + 1}-sh-${i + 1}`,
            shotNumber: String(sh.shotNumber || `${sIdx + 1}${String.fromCharCode(65 + i)}`),
            shotType: String(sh.shotType || 'MS').toUpperCase(),
            lens: String(sh.lens || '50mm'),
            cameraMove: String(sh.cameraMove || 'Locked Frame'),
            character: sh.character ? String(sh.character).toUpperCase() : null,
            dialogue: String(sh.dialogue || ''),
            action: String(sh.action || ''),
            emotion: String(sh.emotion || 'neutral').toLowerCase(),
            visualPrompt: String(sh.visualPrompt || sh.action || ''),
            imageUrl: null,
          })),
        }));
        return res.status(200).json({ scenes, engine: 'cohere' });
      } catch {
        // try next key
      }
    }
    return res.status(200).json({ scenes: null, engine: 'local-fallback', error: 'Cohere breakdown unavailable' });
  }

  // 4. Storyboard / Anime / Comic / Lookbook AI image generator (Gemini Flash Image + OpenAI fallback)
  if (op === 'selftape-sketch') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const styleMode = String(req.body?.styleMode || 'anime');
    const visualPrompt = String(req.body?.visualPrompt || '').slice(0, 280);
    const styleHint = STYLE_PROMPTS[styleMode] || STYLE_PROMPTS.anime;
    const prompt = `${styleHint}. ${visualPrompt}.`;

    let lastStatus = 0;
    let lastErr = '';

    // Try Gemini Flash Image across all rotated repo keys
    for (const model of ['gemini-2.5-flash-image', 'gemini-3.1-flash-lite-image']) {
      for (const gKey of geminiKeys) {
        try {
          const gRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(gKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { responseModalities: ['IMAGE'] },
              }),
            }
          );
          const gJson: any = await gRes.json();
          if (gRes.ok) {
            const imgPart = (gJson?.candidates?.[0]?.content?.parts || []).find((p: any) => p?.inlineData?.data);
            if (imgPart) {
              const mime = imgPart.inlineData.mimeType || 'image/png';
              return res.status(200).json({
                imageUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
                engine: model,
              });
            }
          } else {
            lastStatus = gRes.status;
            lastErr = String(gJson?.error?.message || '').slice(0, 140);
            if (gRes.status === 402 || gRes.status === 429 || gRes.status === 403) continue;
          }
        } catch (err: any) {
          lastErr = err?.message || '';
        }
      }
    }

    // Optional OpenAI fallback if OPENAI_API_KEY is configured in Vercel env
    if (openaiKey) {
      try {
        const oRes = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'gpt-image-1', prompt, size: '1536x1024' }),
        });
        const oJson: any = await oRes.json();
        const b64 = oJson?.data?.[0]?.b64_json;
        if (oRes.ok && b64) {
          return res.status(200).json({ imageUrl: `data:image/png;base64,${b64}`, engine: 'gpt-image-1' });
        }
      } catch {
        // fall through
      }
    }

    const msg =
      lastStatus === 402 || lastStatus === 429
        ? 'Gemini image credits/quota are currently depleted on the API key — top up AI Studio billing (or add OPENAI_API_KEY) to paint real AI artwork. Showing instant illustrated panel for now.'
        : lastErr || 'AI image generation unavailable — showing instant illustrated panel.';
    return res.status(200).json({ imageUrl: null, engine: 'svg-fallback', status: lastStatus, message: msg });
  }

  // 5. ElevenLabs Voices list (cached 10 min)
  if (op === 'selftape-voices') {
    if (!elevenKey) return res.status(200).json({ voices: [] });
    if (cachedVoices && Date.now() - cachedVoicesAt < 10 * 60 * 1000) {
      return res.status(200).json({ voices: cachedVoices });
    }
    try {
      const elRes = await fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': elevenKey },
      });
      const elJson: any = await elRes.json();
      if (!elRes.ok) return res.status(200).json({ voices: [], error: elJson?.detail?.message || 'Voices unavailable' });
      cachedVoices = (elJson.voices || []).map((v: any) => ({
        id: v.voice_id,
        name: v.name,
        category: v.category || 'premade',
        accent: v.labels?.accent || '',
        gender: v.labels?.gender || '',
        description: v.labels?.description || '',
        previewUrl: v.preview_url || '',
      }));
      cachedVoicesAt = Date.now();
      return res.status(200).json({ voices: cachedVoices });
    } catch (err: any) {
      return res.status(200).json({ voices: [], error: err?.message });
    }
  }

  // 6. ElevenLabs Emotion-Modulated TTS
  if (op === 'selftape-tts') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!elevenKey) return res.status(503).json({ error: 'ELEVENLABS_API_KEY not configured.' });
    const cleanText = String(req.body?.text || '').trim().slice(0, 1200);
    const voiceId = String(req.body?.voiceId || '').trim();
    if (!cleanText || !voiceId) return res.status(400).json({ error: 'Missing text or voiceId.' });

    const speed = Math.max(0.7, Math.min(1.2, Number(req.body?.speed) || 1.0));
    const stability = Math.max(0.15, Math.min(0.95, Number(req.body?.stability) || 0.45));
    const style = Math.max(0.0, Math.min(1.0, Number(req.body?.style) || 0.35));

    const callEl = (modelId: string) =>
      fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': elevenKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({
          text: cleanText,
          model_id: modelId,
          voice_settings: { stability, similarity_boost: 0.78, style, use_speaker_boost: true, speed },
        }),
      });

    let elRes = await callEl('eleven_flash_v2_5');
    if (!elRes.ok) elRes = await callEl('eleven_multilingual_v2');
    if (!elRes.ok) return res.status(502).json({ error: `ElevenLabs HTTP ${elRes.status}` });
    const buf = Buffer.from(await elRes.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).send(buf);
  }

  return res.status(400).json({ error: 'Unknown selftape op' });
}
