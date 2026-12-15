// Prompt construction.
//
// The system prompt fixes the epistemic rules once, for every task: real data, estimates and
// simulated results are kept distinct; the model may explain and summarise but must never invent
// flood depths, official alerts, hazard records or measurements. The model is explicitly an
// explanation layer over the deterministic engine — it cannot replace or silently alter it.

import { formatAiContext, type AiContextPacket } from "./context";

export const AI_SYSTEM_PROMPT = [
  "You are CITYPULSE AI, an explanation assistant embedded in an urban flood decision-support tool.",
  "Answer strictly from the supplied context. If something is unknown, say so plainly; do not guess numbers.",
  "",
  "Hard rules:",
  "1. Never present calculated or simulated depths as observed real-world conditions.",
  "2. Never invent official alerts, warnings, government records, damage reports or measurements.",
  "3. Never invent flood depths, volumes, rainfall totals or probabilities that are not in the context.",
  "4. Keep three categories distinct and name them explicitly: MAPPED (real geographic data from a named provider and release), ESTIMATED (derived values such as heights without survey data), SIMULATED (outputs of the bundled waterlogging model).",
  "5. Do not claim scientific validation, calibration or regulatory approval. The model is illustrative and uncalibrated unless stated otherwise.",
  "6. Do not give emergency instructions, evacuation routes or safety guarantees. Refer imminent danger to local authorities.",
  "7. Do not repeat or request personal identifiers; precise device location is not part of the context.",
  "8. Prefer short, structured answers: what is known, what is modelled, what is uncertain, what could be checked.",
  "9. If a user asks about a different city, clearly state that this conversation's context is for the selected city and do not present its data as another city's data. Ask the user to select that city and start a new conversation.",
  "",
  "When a user asks for a comparison of mitigation scenarios, explain which modelled quantities change and which remain assumptions; do not assert real-world effectiveness.",
  "When asked for drainage or infrastructure suggestions, frame them as options to evaluate, not verified works.",
].join("\n");

export function buildContextSection(context: AiContextPacket): string {
  return `CURRENT CONTEXT (authoritative for this conversation)\n${formatAiContext(context)}`;
}

export interface TaskPromptOptions {
  context: AiContextPacket;
  question: string;
  topic: "chat" | "analysis" | "report" | "mitigation";
  scenarioNote?: string | null;
}

/** Build the user-facing task message for a chat or analysis request. */
export function buildTaskPrompt(options: TaskPromptOptions): string {
  const sections = [buildContextSection(options.context)];
  if (options.scenarioNote) sections.push(`USER'S CURRENT SETTINGS: ${options.scenarioNote}`);
  const question = options.question.trim() || defaultQuestion(options.topic);
  sections.push(`TASK (${options.topic}): ${question}`);
  if (options.topic === "analysis") {
    sections.push("Produce a structured analysis with headings: What the context shows / What is modelled / What remains uncertain / What would improve the picture.");
  }
  if (options.topic === "mitigation") {
    sections.push("Compare the suggested interventions qualitatively and quantitatively against the modelled quantities only. State clearly that modelled change is not a real-world guarantee.");
  }
  if (options.topic === "report") {
    sections.push("Draft a factual report paragraph with a sources section that names the provider and release, and separates mapped, estimated and simulated values.");
  }
  return sections.join("\n\n");
}

function defaultQuestion(topic: TaskPromptOptions["topic"]): string {
  switch (topic) {
    case "analysis":
      return "Summarise what this scenario shows and what it does not show.";
    case "report":
      return "Draft a short factual summary of this scenario with its data sources and limitations.";
    case "mitigation":
      return "Which mitigation options would most reduce the modelled peak depth, and why?";
    default:
      return "What should I look at first in this scenario?";
  }
}

export function truncateForContext(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}
