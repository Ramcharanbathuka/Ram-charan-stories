export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const topic = (body.topic || '').trim();
    const clientName = (body.clientName || 'Guest').trim();
    const clientEmail = (body.clientEmail || '').trim();

    if (!topic) {
      return res.status(400).json({ error: 'Please enter a video topic.' });
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!geminiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel' });
    }

    const prompt = `You are a high-retention YouTube tech & business documentary producer.
Create a self-critiqued hook blueprint for a video about: "${topic}".
Return ONLY valid JSON (no markdown fences) matching this exact schema:
{
  "retentionScore": 9.3,
  "coldOpenHook": "A punchy, scroll-stopping 45-second spoken cold open hook with a visual opening cue and curiosity gap.",
  "titleAngles": [
    "Curiosity-gap YouTube title angle",
    "Contrarian / counter-intuitive YouTube title angle",
    "Data-driven / high-stakes YouTube title angle"
  ],
  "thumbnailConcept": "Specific high-CTR visual composition and 3-word bold thumbnail text."
}`;

    const aiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );

    const aiData = await aiRes.json();
    if (!aiRes.ok) {
      return res.status(500).json({ error: aiData?.error?.message || 'Gemini API request failed' });
    }

    const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {
        retentionScore: 9.1,
        coldOpenHook: rawText,
        titleAngles: [
          `The Hidden Truth Behind ${topic}`,
          `Why Everyone Got ${topic} Wrong`,
          `How ${topic} Actually Works`
        ],
        thumbnailConcept: `High-contrast visual breakdown of ${topic} with 3-word bold hook text.`
      };
    }

    const blueprint = {
      retentionScore: parsed.retentionScore || 9.2,
      coldOpenHook: parsed.coldOpenHook || rawText,
      titleAngles: Array.isArray(parsed.titleAngles) && parsed.titleAngles.length > 0
        ? parsed.titleAngles
        : [`The Untold Story of ${topic}`, `Why ${topic} Changes Everything`, `Inside ${topic}`],
      thumbnailConcept: parsed.thumbnailConcept || `Split-screen high-contrast visual of ${topic}.`
    };

    let savedToDb = false;
    if (supabaseUrl && supabaseKey && clientEmail) {
      const dbRes = await fetch(`${supabaseUrl}/rest/v1/hook_leads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          client_name: clientName || 'Guest',
          client_email: clientEmail,
          video_topic: topic,
          generated_hook: blueprint.coldOpenHook
        })
      });
      savedToDb = dbRes.ok;
    }

    return res.status(200).json({
      savedToDb,
      blueprint
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
