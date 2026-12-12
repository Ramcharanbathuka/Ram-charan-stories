export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});

    const topic = body.topic || body.videoTopic || body.video_topic || body.prompt;
    const name = body.name || body.clientName || body.client_name || 'Guest';
    const email = body.email || body.clientEmail || body.client_email || 'no-email@provided.com';

    if (!topic) {
      return res.status(400).json({ error: 'Please enter a video topic.' });
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!geminiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel' });
    }

    const prompt = `You are a high-retention YouTube documentary scriptwriter. Write a 5-second scroll-stopping hook blueprint for a video about: "${topic}". Include:
1) Opening Visual + First Spoken Line (0-5s)
2) Curiosity Gap / Stakes (5-15s)
3) Why This Hook Works (1-sentence critique)`;

    const aiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      }
    );

    const aiData = await aiRes.json();
    if (!aiRes.ok) {
      return res.status(500).json({ error: aiData?.error?.message || 'Gemini API request failed' });
    }

    const hookText =
      aiData?.candidates?.[0]?.content?.parts?.[0]?.text || 'No hook generated.';

    if (supabaseUrl && supabaseKey) {
      await fetch(`${supabaseUrl}/rest/v1/hook_leads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          client_name: name,
          client_email: email,
          video_topic: topic,
          generated_hook: hookText
        })
      });
    }

    return res.status(200).json({
      hook: hookText,
      result: hookText,
      blueprint: hookText,
      output: hookText,
      text: hookText
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
