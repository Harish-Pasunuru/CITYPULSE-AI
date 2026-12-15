import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAiContext, formatAiContext } from "@/lib/ai/context";
import { completeChat } from "@/lib/ai/client";
import { describeAiStatus, type AiRuntimeConfig } from "@/lib/ai/config";
import { toAnalysisDataset } from "@/lib/ai/geographic-context";
import { findDifferentCityMention } from "@/lib/ai/location-guard";
import { resetAiUsage, recordAiCall, aiUsageSummary } from "@/lib/ai/usage";
import { validateChatPayload } from "@/lib/ai/validation";
import type { GeographicDataset } from "@/lib/types";
import { AiError } from "@/lib/ai/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownContent } from "@/components/ai/MarkdownContent";
import { POST as analyzePost } from "@/app/api/ai/analyze/route";
import { POST as chatPost } from "@/app/api/ai/chat/route";

const AI_ENV_KEYS = ["AI_ENABLED", "AICREDITS_API_KEY", "AICREDITS_BASE_URL", "AICREDITS_MODEL"] as const;
const originalAiEnv = Object.fromEntries(AI_ENV_KEYS.map((key) => [key, process.env[key]]));
const config: AiRuntimeConfig = {
  enabled: true,
  configured: true,
  apiKey: "test-secret-token",
  baseUrl: "https://provider.test/v1",
  model: "test-model",
  maxOutputTokens: 800,
  timeoutMs: 2_000,
  maxInputChars: 24_000,
  maxMessages: 24,
};

const scenario = {
  rainfallIntensityMmH: 30,
  rainfallDurationMin: 60,
  totalRainMm: 30,
  peakDepthM: 0.4,
  meanDepthM: 0.2,
  peakVolumeM3: 120,
  durationMin: 60,
  interventionSummary: "drainageCapacity=0.4",
};

afterEach(() => {
  vi.unstubAllGlobals();
  resetAiUsage();
  for (const key of AI_ENV_KEYS) {
    const value = originalAiEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function enableTestProvider(): void {
  process.env.AI_ENABLED = "true";
  process.env.AICREDITS_API_KEY = "test-secret-token";
  process.env.AICREDITS_BASE_URL = "https://provider.test/v1";
  process.env.AICREDITS_MODEL = "test-model";
}

describe("Phase 4F AI context and safeguards", () => {
  it("labels procedural synthetic context and simulated values", () => {
    const context = buildAiContext({
      location: { city: "Delhi", lat: 28.61, lon: 77.20 },
      scenario,
      zones: [{ id: "zone-1", depthM: 0.4 }],
    });

    expect(context.dataStatus).toBe("procedural-representative");
    const formatted = formatAiContext(context);
    expect(formatted).toContain("synthetic procedural geometry");
    expect(formatted).toContain("SIMULATION OUTPUT (calculated, not observed)");
    expect(formatted).toContain("drainageCapacity=0.4");
  });

  it("keeps mapped geographic features separate from estimated heights", () => {
    const context = buildAiContext({
      location: { city: "Mumbai", lat: 19.076, lon: 72.8777 },
      dataset: {
        status: "partial",
        provider: "OpenStreetMap",
        counts: { buildings: 4, roads: 12, waters: 1, mappedHeights: 1, estimatedHeights: 3 },
      },
      scenario,
    });

    expect(context.dataStatus).toBe("real-geographic");
    expect(formatAiContext(context)).toContain("1 mapped; 3 estimated");
    expect(formatAiContext(context)).toContain("OpenStreetMap");
  });

  it("validates chat context and binds it to a selected city and simulation", () => {
    const validated = validateChatPayload(
      {
        messages: [{ role: "user", content: "Explain the current simulation" }],
        context: {
          location: { city: "Hyderabad", lat: 17.385, lon: 78.4867 },
          scenario,
          zones: [],
        },
      },
      { maxChars: 24_000, maxMessages: 24 },
    );
    expect(validated.context.location.city).toBe("Hyderabad");
    expect(validated.context.scenario?.interventionSummary).toBe("drainageCapacity=0.4");
    expect(() =>
      validateChatPayload(
        { messages: [{ role: "user", content: "Explain this" }], context: { location: { city: "Hyderabad", lat: 17, lon: 78 } } },
        { maxChars: 24_000, maxMessages: 24 },
      ),
    ).toThrow("malformed");
  });

  it("detects a different known city without confusing the selected city", () => {
    expect(findDifferentCityMention("Compare Mumbai flood risk", "Delhi")).toBe("Mumbai");
    expect(findDifferentCityMention("Explain the selected Delhi scenario", "Delhi")).toBeNull();
  });

  it("renders GFM Markdown while omitting raw HTML", () => {
    const markup = renderToStaticMarkup(
      createElement(MarkdownContent, null, "## Summary\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n<script>alert(1)</script>"),
    );
    expect(markup).toContain("<h2");
    expect(markup).toContain("<table");
    expect(markup).not.toContain("<script");
  });

  it("maps real geographic sources and height provenance into analysis context", () => {
    const geographic: GeographicDataset = {
      locationId: "test",
      bounds: { minLat: 0, minLon: 0, maxLat: 1, maxLon: 1 },
      buildings: [
        { id: "mapped", ring: [], heightM: 20, levels: 6, footprintAreaM2: 100, heightSource: "mapped", geometrySource: "osm" },
        { id: "estimated", ring: [], heightM: 8, levels: null, footprintAreaM2: 50, heightSource: "estimated", geometrySource: "osm" },
      ],
      roads: [],
      waters: [],
      elevation: { originLat: 0, originLon: 0, cellSizeM: 10, cols: 2, rows: 1, values: [10, 20] },
      provider: "OpenStreetMap",
      fetchedAt: "2025-01-01T00:00:00.000Z",
      partial: false,
      status: "ok",
      release: null,
      attribution: null,
      counts: { buildings: 2, roads: 1, waters: 0 },
      landCover: null,
      notes: null,
    };

    expect(toAnalysisDataset(geographic)).toMatchObject({
      provider: "OpenStreetMap",
      counts: { mappedHeights: 1, estimatedHeights: 1 },
      elevation: { minM: 10, maxM: 20, meanM: 15 },
    });
  });

  it("runs analysis with synthetic and real geographic context while accounting for usage", async () => {
      enableTestProvider();
      const providerFetch = vi.fn().mockImplementation(
        () => new Response(
          JSON.stringify({
            choices: [{ message: { content: "# Analysis\n\nSimulated output only." }, finish_reason: "stop" }],
            usage: { prompt_tokens: 17, completion_tokens: 8, total_tokens: 25 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", providerFetch);

      const baseInput = {
        location: { city: "Delhi", lat: 28.6139, lon: 77.209 },
        scenario,
        zones: [{ id: "zone-1", depthM: 0.4, riskLabel: "High" }],
      };
      const syntheticResponse = await analyzePost(
        new Request("http://localhost/api/ai/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "synthetic-test" },
          body: JSON.stringify(baseInput),
        }),
      );
      const syntheticResult = await syntheticResponse.json();
      expect(syntheticResponse.status).toBe(200);
      expect(syntheticResult.context.dataStatus).toBe("procedural-representative");
      expect(syntheticResult.usage.totalTokens).toBe(25);
      const syntheticPrompt = JSON.parse(String(providerFetch.mock.calls[0][1]?.body)) as {
        messages: Array<{ content: string }>;
      };
      expect(syntheticPrompt.messages[1].content).toContain("synthetic procedural geometry");

      const geographicResponse = await analyzePost(
        new Request("http://localhost/api/ai/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "geographic-test" },
          body: JSON.stringify({
            ...baseInput,
            dataset: {
              status: "ok",
              provider: "OpenStreetMap",
              counts: { buildings: 2, roads: 1, waters: 0, mappedHeights: 1, estimatedHeights: 1 },
            },
          }),
        }),
      );
      const geographicResult = await geographicResponse.json();
      expect(geographicResponse.status).toBe(200);
      expect(geographicResult.context.dataStatus).toBe("real-geographic");
      const geographicPrompt = JSON.parse(String(providerFetch.mock.calls[1][1]?.body)) as {
        messages: Array<{ content: string }>;
      };
      expect(geographicPrompt.messages[1].content).toContain("OpenStreetMap");
      expect(geographicPrompt.messages[1].content).toContain("1 mapped; 1 estimated");
      expect(aiUsageSummary().requests).toBe(2);
    });

  it("returns a different-city clarification without contacting the provider", async () => {
      enableTestProvider();
      const providerFetch = vi.fn();
      vi.stubGlobal("fetch", providerFetch);
      const response = await chatPost(
        new Request("http://localhost/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "city-mismatch-test" },
          body: JSON.stringify({
            messages: [{ role: "user", content: "What is the flood risk in Mumbai?" }],
            context: {
              location: { city: "Delhi", lat: 28.6139, lon: 77.209 },
              scenario,
              zones: [],
            },
          }),
        }),
      );
      const result = await response.json();
      expect(response.status).toBe(200);
      expect(result.contextMismatch).toBe(true);
      expect(result.reply).toContain("Select Mumbai");
      expect(providerFetch).not.toHaveBeenCalled();
    });
});

describe("Phase 4F provider status and error handling", () => {
  it("reports configured until a provider call has succeeded", () => {
    expect(describeAiStatus(config).message).toContain("Configured");
    expect(describeAiStatus(config).message).toContain("not yet verified");
    expect(describeAiStatus(config).message).not.toContain("Connected");
    expect(describeAiStatus(config, true).providerVerified).toBe(true);
    expect(describeAiStatus({ ...config, baseUrl: "https://user:password@provider.test/v1?token=secret" }).baseUrl).toBe(
      "https://provider.test/v1",
    );
  });

  it("tracks successful usage for provider verification", () => {
    recordAiCall({
      at: "2025-01-01T00:00:00.000Z",
      model: "test-model",
      promptChars: 10,
      completionChars: 12,
      promptTokens: 4,
      completionTokens: 5,
    });
    expect(aiUsageSummary().lastSuccessfulRequestAt).toBe("2025-01-01T00:00:00.000Z");
  });

  it("does not expose the credential in a provider response or failure message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ choices: [{ message: { content: "Echo test-secret-token" } }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const completion = await completeChat(config, { messages: [{ role: "user", content: "hello" }] });
    expect(completion.text).toBe("Echo [redacted]");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "test-secret-token rejected" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const error = await completeChat(config, { messages: [{ role: "user", content: "hello again" }] }).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(AiError);
    expect((error as Error).message).not.toContain("test-secret-token");
  });
});
