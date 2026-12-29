import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  geminiTextToSpeech,
  validateApiKeyGemini,
  geminiCallTextToSpeech,
  GEMINI_FLASH_LITE_TTS,
  GEMINI_RETIREMENT_DATE,
} from "./gemini";
import { openAICompatCallTextToSpeech } from "./openai";
import { TTSErrorInfo } from "./tts-model";
import {
  DEFAULT_SETTINGS,
  pluginSettingsStore,
} from "../player/TTSPluginSettings";

const wav = "UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

function legacyAudioResponse(data = wav): Response {
  return Response.json({
    candidates: [
      {
        content: {
          parts: [{ inlineData: { data } }],
        },
      },
    ],
  });
}

describe("Gemini Model", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("convertToOptions", () => {
    it("converts settings to options", () => {
      const options = geminiTextToSpeech.convertToOptions({
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "test-api-key",
        gemini_ttsModel: "gemini-2.5-flash",
        gemini_ttsVoice: "Zephyr",
        gemini_ttsInstructions: "Speak naturally",
      });

      expect(options).toEqual({
        apiKey: "test-api-key",
        model: "gemini-2.5-flash",
        voice: "Zephyr",
        instructions: "Speak naturally",
      });
    });

    it("requires API key for validation without calling fetch", async () => {
      const fetchMock = vi.fn<typeof fetch>();
      vi.stubGlobal("fetch", fetchMock);

      const result = await geminiTextToSpeech.validateConnection({
        ...DEFAULT_SETTINGS,
        gemini_apiKey: "",
      });

      expect(result).toContain("API key");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("validateApiKeyGemini", () => {
    it("validates API key via models endpoint", async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ models: [] }));
      vi.stubGlobal("fetch", fetchMock);

      const result = await validateApiKeyGemini("test-key");

      expect(result).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledWith(
        "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
        {
          method: "GET",
          redirect: "error",
          headers: { "x-goog-api-key": "test-key" },
        },
      );
    });

    it.each([
      [
        400,
        {
          error: {
            message: "API key not valid.",
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        "Invalid API key",
      ],
      [
        403,
        {
          error: {
            message: "PERMISSION_DENIED",
            status: "PERMISSION_DENIED",
          },
        },
        "HTTP error code 403: Request failed 'PERMISSION_DENIED'",
      ],
      [
        429,
        {
          error: {
            message: "RESOURCE_EXHAUSTED",
            status: "RESOURCE_EXHAUSTED",
          },
        },
        "HTTP error code 429: Request failed 'RESOURCE_EXHAUSTED'",
      ],
    ])(
      "maps validation HTTP %i response",
      async (status, payload, expected) => {
        const fetchMock = vi
          .fn<typeof fetch>()
          .mockResolvedValue(Response.json(payload, { status }));
        vi.stubGlobal("fetch", fetchMock);

        expect(await validateApiKeyGemini("bad-key")).toBe(expected);
      },
    );
  });

  describe("legacy generateContent transport (Gemini 2.5)", () => {
    it("sends generateContent REST request with prompt, voice, and AbortSignal and returns PCM", async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(legacyAudioResponse());
      vi.stubGlobal("fetch", fetchMock);
      const { signal } = new AbortController();

      const result = await geminiCallTextToSpeech(
        "Hello world",
        {
          apiKey: "test-key",
          model: "gemini-2.5-flash",
          voice: "Echo",
          instructions: "Speak with emotion",
        },
        DEFAULT_SETTINGS,
        { textBefore: "Previous text" },
        signal,
      );

      const [url, request] = fetchMock.mock.calls[0];
      expect(url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      );
      expect(request).toMatchObject({
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": "test-key",
        },
        signal,
      });

      const body = JSON.parse(String(request?.body));
      const promptText = body.contents[0].parts[0].text;
      expect(promptText).toContain("Speak with emotion");
      expect(promptText).toContain("Previous text");
      expect(promptText).toContain("Content: Hello world");
      expect(body.generationConfig).toEqual({
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Echo" },
          },
        },
      });

      expect(result.data).toBeInstanceOf(ArrayBuffer);
      expect(result.format).toBe("pcm");
      expect(result.pcmMetadata).toEqual({
        sampleRate: 24000,
        channels: 1,
        bitDepth: 16,
      });
    });

    it("omits speechConfig when voice is empty and maps HTTP 500 errors", async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json(
            { error: { message: "INTERNAL", status: "INTERNAL" } },
            { status: 500 },
          ),
        );
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        geminiCallTextToSpeech(
          "Test",
          {
            apiKey: "test-key",
            model: "gemini-2.5-flash",
            voice: "",
            instructions: "",
          },
          DEFAULT_SETTINGS,
          {},
        ),
      ).rejects.toThrow("Request failed 'INTERNAL'");

      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body.generationConfig).toEqual({ responseModalities: ["AUDIO"] });
    });
  });
});

describe("Gemini 3.8 text to speech", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const cutoff = Date.parse(`${GEMINI_RETIREMENT_DATE}T00:00:00Z`);

  it.each(["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"])(
    "preserves saved legacy model %s before cutoff without resetting voice/style",
    async (savedModel) => {
      vi.useFakeTimers();
      vi.setSystemTime(cutoff - 1);
      const store = await pluginSettingsStore(
        async () => ({
          version: DEFAULT_SETTINGS.version,
          gemini_ttsModel: savedModel,
          gemini_ttsVoice: "Kore",
          gemini_ttsInstructions: "Slow pace",
        }),
        vi.fn(),
      );
      expect(geminiTextToSpeech.convertToOptions(store.settings)).toMatchObject(
        {
          model: savedModel,
          voice: "Kore",
          instructions: "Slow pace",
        },
      );
      expect(store.settings.gemini_ttsModel).toBe(savedModel);
    },
  );

  it.each(["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"])(
    "allows legacy model %s via generateContent at 1ms before retirement cutoff",
    async (model) => {
      vi.useFakeTimers();
      vi.setSystemTime(cutoff - 1);
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(legacyAudioResponse());
      vi.stubGlobal("fetch", fetchMock);

      const result = await geminiCallTextToSpeech(
        "Hello",
        { apiKey: "test-key", model, voice: "Kore" },
        DEFAULT_SETTINGS,
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toContain(":generateContent");
      expect(result.format).toBe("pcm");
    },
  );

  it.each([
    ["gemini-2.5-flash-preview-tts", 0],
    ["gemini-2.5-pro-preview-tts", 0],
    ["gemini-2.5-flash-preview-tts", 1],
  ])(
    "auto-switches %s at cutoff+%dms to gemini-3.8-flash-lite-tts via interactions",
    async (model, offsetMs) => {
      vi.useFakeTimers();
      vi.setSystemTime(cutoff + offsetMs);
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          steps: [
            { type: "model_output", content: [{ type: "audio", data: wav }] },
          ],
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const result = await geminiCallTextToSpeech(
        "Hello",
        { apiKey: "test-key", model, voice: "Kore" },
        DEFAULT_SETTINGS,
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
      );
      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body.model).toBe(GEMINI_FLASH_LITE_TTS);
      expect(result.format).toBe("wav");
    },
  );

  it("maps early 404 NOT_FOUND on retiring Gemini model to concise non-retryable unavailable error", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff - 10_000);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          error: {
            code: 404,
            message: "Model not found",
            status: "NOT_FOUND",
          },
        },
        { status: 404 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const err = await geminiCallTextToSpeech(
      "Hello",
      {
        apiKey: "test-key",
        model: "gemini-2.5-pro-preview-tts",
        voice: "Kore",
      },
      DEFAULT_SETTINGS,
    ).catch((e) => e);

    expect(err).toBeInstanceOf(TTSErrorInfo);
    expect(err.httpErrorCode).toBe(404);
    expect(err.ttsErrorCode()).toBe("model_unavailable");
    expect(err.isRetryable).toBe(false);
    expect(err.message).toBe(
      "Request failed 'Model unavailable, switch in settings'",
    );
    expect(err.ttsJsonMessage()).toContain("unavailable");
    expect(err.ttsJsonMessage()).toContain(GEMINI_FLASH_LITE_TTS);
  });

  it("never gates openaicompat after Gemini retirement cutoff", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(cutoff + 60_000);
    const mockAudioBytes = new ArrayBuffer(64);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: vi.fn().mockResolvedValue(mockAudioBytes),
    } as any);
    vi.stubGlobal("fetch", fetchMock);

    const result = await openAICompatCallTextToSpeech(
      "Hello self-hosted",
      {
        apiKey: "",
        apiUri: "http://localhost:8000",
        voice: "alloy",
        model: "gemini-2.5-flash-preview-tts",
        responseFormat: "mp3",
      },
      DEFAULT_SETTINGS,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.data).toBe(mockAudioBytes);
  });

  it("sends only the transcript as text and returns WAV without a PCM wrapper", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: "ignored" }],
          },
          { type: "model_output", content: [{ type: "audio", data: wav }] },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const settings = {
      ...DEFAULT_SETTINGS,
      gemini_apiKey: "test-key",
      gemini_ttsVoice: "Kore",
      gemini_ttsInstructions: " Slow pace ",
    };
    const { signal } = new AbortController();
    const result = await geminiTextToSpeech.call(
      "Aloud reads this.",
      geminiTextToSpeech.convertToOptions(settings),
      settings,
      { textBefore: "Do not read the previous paragraph." },
      signal,
    );

    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
    expect(request).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { "x-goog-api-key": "test-key" },
      signal,
    });
    expect(JSON.parse(String(request?.body))).toEqual({
      model: GEMINI_FLASH_LITE_TTS,
      store: false,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: "Aloud reads this.",
              annotations: [{ type: "speech_metadata", style: "Slow pace" }],
            },
          ],
        },
      ],
      response_format: { type: "audio", mime_type: "audio/wav" },
      generation_config: { speech_config: [{ voice: "Kore" }] },
    });
    expect(result.format).toBe("wav");
    expect(new Uint8Array(result.data)).toEqual(
      Uint8Array.from(atob(wav), (char) => char.charCodeAt(0)),
    );
    expect(result.pcmMetadata).toBeUndefined();
  });

  it.each([
    [
      429,
      { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } },
      "RESOURCE_EXHAUSTED",
    ],
    [
      400,
      { error: { code: "invalid_request", message: "Unknown parameter" } },
      "invalid_request",
    ],
  ])(
    "maps Interactions HTTP %i errors cleanly",
    async (statusCode, payload, expectedStatus) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json(payload, { status: statusCode }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(
        geminiCallTextToSpeech(
          "Hello",
          { model: "gemini-3.9-flash-tts" },
          DEFAULT_SETTINGS,
        ),
      ).rejects.toMatchObject({
        name: "TTSErrorInfo",
        httpErrorCode: statusCode,
        status: expectedStatus,
      });
      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(body.input[0].content[0]).toEqual({ type: "text", text: "Hello" });
    },
  );
});
