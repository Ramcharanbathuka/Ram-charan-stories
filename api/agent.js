import { generateText, generateObject, tool, stepCountIs } from "ai";
import { google } from "@ai-sdk/google";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

// 1. Connect to your private Supabase database using Vercel environment variables
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// 2. Define the exact JSON shape the AI must return to your webpage
const BlueprintSchema = z.object({
  coldOpenHook: z.string().describe("Punchy 35-45 word cold open hook with zero clichés."),
  titleAngles: z.array(z.string()).length(3).describe("3 high-CTR YouTube titles."),
  thumbnailConcept: z.string().describe("Concrete visual thumbnail idea."),
  retentionScore: z.number().min(1).max(10).describe("Self-critique retention score out of 10.")
});

// 3. Give the AI Agent a real database tool to save client requests
const saveLeadTool = tool({
  description: "Save a creator's name, email, and video topic to Ram's database when they want their free 45s hook delivered.",
  parameters: z.object({
    client_name: z.string(),
    client_email: z.string(),
    video_topic: z.string(),
    generated_hook: z.string()
  }),
  execute: async (lead) => {
    const { data, error } = await supabase.from("hook_leads").insert([lead]).select();
    if (error) return { saved: false, error: error.message };
    return { saved: true, leadId: data[0].id };
  }
});

// 4. Main Vercel Serverless Function (runs whenever your webpage calls /api/agent)
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { topic, clientName, clientEmail } = req.body;
    if (!topic || topic.trim().length < 3) {
      return res.status(400).json({ error: "Please enter a valid video topic." });
    }

    const model = google("gemini-2.5-flash");

    // PHASE 1: Agent drafts the hook & saves the lead to Supabase if name + email were provided
    const draft = await generateText({
      model,
      tools: { saveLead: saveLeadTool },
      stopWhen: stepCountIs(3),
      system: `You are Ram Charan, a B.Tech ECE student and high-retention YouTube documentary scriptwriter.
        Write a gripping 40-word cold open hook using a curiosity gap or paradox. Avoid starting with "Hey guys".
        If the user included both their name and email, call 'saveLead' to store their request in the database.`,
      prompt: `Topic: ${topic}\nName: ${clientName || "Anonymous"}\nEmail: ${clientEmail || "Not provided"}`
    });

    // PHASE 2: Critic pass polishes the draft and forces it into the clean BlueprintSchema JSON
    const structured = await generateObject({
      model,
      schema: BlueprintSchema,
      system: "You are a YouTube Retention Editor. Polish the draft hook, generate 3 CTR title angles, a thumbnail concept, and rate it 1-10.",
      prompt: `Topic: ${topic}\nDraft:\n${draft.text}`
    });

    // Send the structured result back to index.html
    return res.status(200).json({
      blueprint: structured.object,
      savedToDb: draft.steps.some(s => s.toolCalls.some(tc => tc.toolName === "saveLead"))
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
