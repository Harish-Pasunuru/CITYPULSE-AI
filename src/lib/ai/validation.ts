// Request validation for paid AI calls.
//
// Every limit is enforced server-side *before* the provider is contacted: an oversized or
// malformed request must never become a billable call. The same limits are mirrored in the
// UI so the user sees a refusal rather than a silent truncation.

import { z } from "zod";

import type { AiMessage } from "./types";

const MAX_MESSAGE_CHARS = 4_000;
export const MAX_ANALYSIS_ZONES = 40;

const locationSchema = z.object({
  city: z.string().trim().min(1).max(120),
  region: z.string().max(120).nullable().optional(),
  country: z.string().max(120).nullable().optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

const landCoverSchema = z.object({
  urbanPct: z.number(),
  forestPct: z.number(),
  wetlandPct: z.number(),
  cropPct: z.number(),
  barrenPct: z.number(),
  shrubPct: z.number(),
  unclassifiedPct: z.number(),
});

const datasetSchema = z
  .object({
    status: z.string().max(40),
    provider: z.string().max(120).optional(),
    release: z.string().max(80).nullable().optional(),
    counts: z
      .object({
        buildings: z.number().int().nonnegative().optional(),
        roads: z.number().int().nonnegative().optional(),
        waters: z.number().int().nonnegative().optional(),
        mappedHeights: z.number().int().nonnegative().optional(),
        estimatedHeights: z.number().int().nonnegative().optional(),
      })
      .optional(),
    landCover: landCoverSchema.nullable().optional(),
    elevation: z
      .object({
        minM: z.number().nullable().optional(),
        maxM: z.number().nullable().optional(),
        meanM: z.number().nullable().optional(),
        gridSize: z.number().optional(),
      })
      .nullable()
      .optional(),
  })
  .nullable()
  .optional();

const weatherSchema = z
  .object({
    temperatureC: z.number().nullable().optional(),
    relativeHumidityPct: z.number().nullable().optional(),
    precipitationMm: z.number().nullable().optional(),
    windSpeedKmh: z.number().nullable().optional(),
    source: z.string().max(120).nullable().optional(),
    observedAt: z.string().max(64).nullable().optional(),
  })
  .nullable()
  .optional();

const scenarioSchema = z.object({
    rainfallIntensityMmH: z.number().min(0).max(1_000),
    rainfallDurationMin: z.number().min(0).max(1_440),
    totalRainMm: z.number().min(0).max(10_000),
    peakDepthM: z.number().min(0).max(100),
    meanDepthM: z.number().min(0).max(100),
    peakVolumeM3: z.number().min(0).max(1e12),
    durationMin: z.number().min(0).max(1_440),
    interventionSummary: z.string().max(500).optional(),
  });

const zonesSchema = z.array(
  z.object({ id: z.string().max(40), depthM: z.number().min(0).max(100), riskLabel: z.string().max(40).nullable().optional() }),
).max(MAX_ANALYSIS_ZONES);

const chatContextSchema = z.object({
  location: locationSchema,
  dataset: datasetSchema,
  weather: weatherSchema,
  scenario: scenarioSchema,
  zones: zonesSchema,
});

const messageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1).max(MAX_MESSAGE_CHARS),
});

export const chatRequestSchema = z.object({
  messages: z.array(messageSchema).min(1),
  /** Optional focus for the analysis prompt; ignored for plain chat. */
  topic: z.enum(["chat", "analysis", "report", "mitigation"]).optional(),
  context: chatContextSchema,
});

export interface ValidatedChatRequest {
  messages: AiMessage[];
  topic: "chat" | "analysis" | "report" | "mitigation";
  chars: number;
  context: AiContextPayload;
}

export interface AiContextPayload {
  location: { city: string; region?: string | null; country?: string | null; lat: number; lon: number };
  dataset?: AnalysisInput["dataset"];
  weather?: AnalysisInput["weather"];
  scenario?: AnalysisInput["scenario"];
  zones?: AnalysisInput["zones"];
}

export class AiRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiRequestError";
  }
}

function normalise(value: string): string {
  // Strip control characters except newlines/tabs; keep user-visible content intact.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/** Validate and normalise a chat payload against the configured limits. */
export function validateChatPayload(payload: unknown, limits: { maxChars: number; maxMessages: number }): ValidatedChatRequest {
  const parsed = chatRequestSchema.safeParse(payload);
  if (!parsed.success) throw new AiRequestError("The AI request was malformed.");
  const messages = parsed.data.messages.map((message) => ({ role: message.role, content: normalise(message.content) }));
  if (messages.length === 0) throw new AiRequestError("The AI request contained no messages.");
  if (messages.length > limits.maxMessages) {
    throw new AiRequestError(`Too many messages (limit ${limits.maxMessages}).`);
  }
  for (const message of messages) {
    if (message.content.length === 0) throw new AiRequestError("A message was empty.");
    if (message.content.length > MAX_MESSAGE_CHARS) {
      throw new AiRequestError(`A message exceeded ${MAX_MESSAGE_CHARS} characters.`);
    }
  }
  const chars = messages.reduce((sum, message) => sum + message.content.length, 0);
  if (chars > limits.maxChars) {
    throw new AiRequestError(`The request exceeded the ${limits.maxChars}-character input limit.`);
  }
  // A system message is owned by the server; a client-supplied one is downgraded to a user
  // message so callers cannot replace the safety instructions.
  const sanitised: AiMessage[] = messages.map((message) =>
    message.role === "system" ? { ...message, role: "user" } : message,
  );
  return { messages: sanitised, topic: parsed.data.topic ?? "chat", chars, context: parsed.data.context };
}

export interface AnalysisInput {
  location: { city: string; region?: string | null; country?: string | null; lat: number; lon: number };
  dataset?: {
    status: string;
    release?: string | null;
    provider?: string;
    counts?: { buildings?: number; roads?: number; waters?: number; mappedHeights?: number; estimatedHeights?: number };
    landCover?: { urbanPct: number; forestPct: number; wetlandPct: number; cropPct: number; barrenPct: number; shrubPct: number; unclassifiedPct: number } | null;
    elevation?: { minM?: number | null; maxM?: number | null; meanM?: number | null; gridSize?: number } | null;
  } | null;
  weather?: {
    temperatureC?: number | null;
    relativeHumidityPct?: number | null;
    precipitationMm?: number | null;
    windSpeedKmh?: number | null;
    source?: string | null;
    observedAt?: string | null;
  } | null;
  scenario?: {
    rainfallIntensityMmH: number;
    rainfallDurationMin: number;
    totalRainMm: number;
    peakDepthM: number;
    meanDepthM: number;
    peakVolumeM3: number;
    durationMin: number;
    interventionSummary?: string;
  };
  zones?: Array<{ id: string; depthM: number; riskLabel?: string | null }>;
}

export function validateAnalysisPayload(payload: unknown): AnalysisInput {
  const schema = z.object({
    location: locationSchema,
    dataset: datasetSchema,
    weather: weatherSchema,
    scenario: scenarioSchema.optional(),
    zones: zonesSchema.optional(),
  });
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new AiRequestError("The analysis payload was malformed.");
  return parsed.data;
}
