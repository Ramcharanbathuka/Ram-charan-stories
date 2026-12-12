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

    const prompt = `You are a high-retention YouTube documentary scriptwriter. Write a 5-second scroll-stopping hook blueprint for a video about: "${topic}".
Return ONLY valid JSON (no markdown fences) with this exact structure:
{
  "critique": "1-sentence retention critique of why this hook stops the scroll",
  "hooks": [
    {
      "title": "0-5s Opening Visual + First Spoken Line",
      "script": "Exact spoken line and visual direction",
      "retentionScore": "9.4/10",
      "critique": "Why this beats average intros"
    },
    {
      "title": "5-15s Curiosity Gap & Stakes",
      "script": "Exact escalation line that locks in watch time",
      "retentionScore": "9.2/10",
      "critique": "How this builds open loops"
    },
    {
      "title": "15-30s Thesis Payoff Setup",
      "script": "Transition into the core documentary story",
      "retentionScore": "9.1/10",
      "critique": "Maintains narrative momentum"
    }
  ]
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
        critique: 'High-retention hook generated.',
        hooks: [{ title: '5-Second Hook', script: rawText, retentionScore: '9.3/10', critique: 'Stops the scroll immediately.' }]
      };
    }

    const hookArray = Array.isArray(parsed.hooks) ? parsed.hooks : [];
    const formattedText = hookArray.map(h => `${h.title}: ${h.script}`).join('\n\n') || rawText;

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
          generated_hook: formattedText
        })
      });
    }

    return res.status(200).json({
      hooks: hookArray,
      blueprints: hookArray,
      steps: hookArray,
      items: hookArray,
      variants: hookArray,
      data: hookArray,
      critique: parsed.critique || 'Optimized for 5-second scroll retention.',
      hook: formattedText,
      result: formattedText
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
