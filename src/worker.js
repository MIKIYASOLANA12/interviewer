import interviewerPrompt from "../interviewer-prompt.md";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 45000;
const MAX_MESSAGES = 200;

/**
 * Create a JSON HTTP response with no-store caching for API endpoints.
 */
function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

/**
 * Validate incoming client messages and convert them into Gemini `contents` turns.
 * Ensures the sequence always starts with a `user` turn and merges adjacent same-role turns.
 */
function buildGeminiContents(rawMessages) {
  if (!Array.isArray(rawMessages)) {
    return { error: "Request body must include a messages array." };
  }

  if (rawMessages.length > MAX_MESSAGES) {
    return { error: `Conversation exceeds the ${MAX_MESSAGES}-message limit.` };
  }

  const contents = [];

  for (const item of rawMessages) {
    if (!item || typeof item !== "object") {
      return { error: "Each message must be an object." };
    }

    const role = item.role;
    const text = typeof item.text === "string" ? item.text.trim() : "";

    if (role !== "user" && role !== "model") {
      return { error: "Each message role must be 'user' or 'model'." };
    }

    if (!text) {
      return { error: "Messages cannot be empty." };
    }

    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  // Gemini requires multi-turn contents to begin with a user turn.
  if (contents.length === 0 || contents[0].role !== "user") {
    contents.unshift({
      role: "user",
      parts: [{ text: "Start the interview." }],
    });
  }

  return { contents };
}

/**
 * Extract a human-readable error message from a failed Gemini REST API response.
 */
function formatGeminiHttpError(status, data, model) {
  const apiMessage =
    typeof data?.error?.message === "string" ? data.error.message.trim() : "";

  if (status === 400 && /api key/i.test(apiMessage)) {
    return "The Gemini API key in .dev.vars was rejected as invalid. Check GEMINI_API_KEY and try again.";
  }

  if (status === 401 || status === 403) {
    return `Gemini API authentication failed (HTTP ${status}). Verify GEMINI_API_KEY in .dev.vars.`;
  }

  if (status === 404) {
    return `Gemini model "${model}" was not found (HTTP 404). Check GEMINI_MODEL in wrangler.jsonc.`;
  }

  if (status === 429) {
    return "Gemini API rate limit or quota reached (HTTP 429). Please wait a moment and try again.";
  }

  if (status >= 500) {
    return `Gemini AI service returned an error (HTTP ${status}). Please try again shortly.`;
  }

  return apiMessage
    ? `Gemini request failed (HTTP ${status}): ${apiMessage}`
    : `Gemini request failed (HTTP ${status}).`;
}

/**
 * Handle POST /api/chat by forwarding the conversation to Gemini with the system instruction.
 */
async function handleChatRequest(request, env) {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed. Use POST." },
      405,
      { Allow: "POST" },
    );
  }

  const apiKey =
    typeof env.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "";
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return jsonResponse(
      {
        error:
          "GEMINI_API_KEY is missing. Add your key to .dev.vars and restart the local server.",
      },
      500,
    );
  }

  const model =
    typeof env.GEMINI_MODEL === "string" ? env.GEMINI_MODEL.trim() : "";
  if (!model) {
    return jsonResponse(
      { error: "GEMINI_MODEL is not configured in wrangler.jsonc." },
      500,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const { contents, error: validationError } = buildGeminiContents(
    body?.messages,
  );
  if (validationError) {
    return jsonResponse({ error: validationError }, 400);
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let geminiResponse;
  try {
    geminiResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: interviewerPrompt }],
        },
        contents,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = err?.name === "AbortError";
    return jsonResponse(
      {
        error: isTimeout
          ? "The Gemini AI request timed out. Please try again."
          : "Could not reach the Gemini AI service. Check your internet connection and try again.",
      },
      isTimeout ? 504 : 502,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let data = null;
  try {
    data = await geminiResponse.json();
  } catch {
    data = null;
  }

  if (!geminiResponse.ok) {
    const status = geminiResponse.status >= 400 && geminiResponse.status < 500
      ? geminiResponse.status
      : 502;
    return jsonResponse(
      { error: formatGeminiHttpError(geminiResponse.status, data, model) },
      status,
    );
  }

  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    return jsonResponse(
      {
        error: `The message was blocked by Gemini safety filters (${blockReason}).`,
      },
      422,
    );
  }

  const candidate = data?.candidates?.[0];
  const parts = Array.isArray(candidate?.content?.parts)
    ? candidate.content.parts
    : [];
  const reply = parts
    .filter((part) => typeof part?.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();

  if (!reply) {
    const finishReason = candidate?.finishReason || "EMPTY";
    return jsonResponse(
      {
        error: `Gemini returned an empty reply (${finishReason}). Please try again.`,
      },
      502,
    );
  }

  return jsonResponse({ reply });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/chat") {
      return handleChatRequest(request, env);
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "API route not found." }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
