import interviewerPrompt from "../interviewer-prompt.md";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 45000;
const MAX_MESSAGES = 200;
const MAX_REGULAR_CHOICES = 3;

const STRUCTURED_OUTPUT_INSTRUCTIONS = `RESPONSE FORMAT (JSON)
You must always reply with a JSON object matching the schema:
- "message": string shown in the chat bubble.
- "choices": array of { "text": string, "isOther": boolean } for clickable buttons.

PRIORITY RULE:
- The interviewer instructions above always take precedence for interview flow, topic rules, pacing, and how questions are presented. These JSON rules control only the output format and must never override the interviewer instructions.
- For the First Screen topic (topic 3): show ONLY 3 numbered items per message, one group at a time (1-3, then 4-6, then 7-9), waiting for the Principal between groups. Only after all 3 groups have been shown, ask him to pick his top 3 by typing the numbers.

RULES FOR "choices":
1. Language: Once the user picks English or Amharic, write both "message" and every item in "choices" (including "Other" / "ሌላ") strictly in that chosen language. On the first turn before a language is picked, offer "English" and "አማርኛ (Amharic)" (both with isOther: false).
2. Single-answer buttons only: Include "choices" ONLY when asking a question with a single quick answer (such as language selection, readiness/confirmation, moving to the next group, or up to 3 concrete choices plus an optional "Other").
3. Limit: Never include more than 3 non-Other choices plus at most 1 "Other" choice (4 buttons max). Mark the "Other" choice with isOther: true and place it last.
4. Empty choices for open or multi-answer questions: Return "choices": [] whenever:
   - The question is open-ended (problems, wishes, opinions, explanations, "why?" follow-ups, recent event walkthroughs).
   - The question needs MORE THAN ONE answer (for example, "pick your top 3" or selecting multiple items). Keep any numbered list in "message" (still following any one-group-at-a-time rule in the interviewer instructions), ask the user to type the numbers, and return "choices": [].
   - You are giving the final report.
5. No duplicate lists: When "choices" is non-empty, keep "message" natural and do NOT repeat the clickable options as a bulleted or numbered list inside "message".`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    message: {
      type: "STRING",
      description: "The interviewer message to show in the chat.",
    },
    choices: {
      type: "ARRAY",
      description:
        "Clickable single-answer choices (max 3 regular choices plus optional Other). Must be [] for open-ended or multi-answer questions.",
      items: {
        type: "OBJECT",
        properties: {
          text: {
            type: "STRING",
            description: "Button label in the user's chosen language.",
          },
          isOther: {
            type: "BOOLEAN",
            description:
              "True only for the 'Other' button that focuses the text box.",
          },
        },
        required: ["text", "isOther"],
      },
    },
  },
  required: ["message", "choices"],
};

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
 * Normalize a choice list to at most 3 regular choices plus at most 1 "Other" choice at the end.
 */
function sanitizeChoices(rawChoices) {
  if (!Array.isArray(rawChoices)) {
    return [];
  }

  const regular = [];
  let otherChoice = null;
  const seen = new Set();

  for (const item of rawChoices) {
    let text = "";
    let isOther = false;

    if (typeof item === "string") {
      text = item.trim();
    } else if (item && typeof item === "object" && typeof item.text === "string") {
      text = item.text.trim();
      isOther = Boolean(item.isOther);
    }

    if (!text) {
      continue;
    }

    const dedupeKey = text.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    if (isOther) {
      if (!otherChoice) {
        otherChoice = { text, isOther: true };
      }
    } else if (regular.length < MAX_REGULAR_CHOICES) {
      regular.push({ text, isOther: false });
    }
  }

  return otherChoice ? [...regular, otherChoice] : regular;
}

/**
 * Parse and validate Gemini's JSON structured output into { reply, choices }.
 */
function parseStructuredGeminiReply(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      error: "Gemini returned an invalid structured response. Please try again.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      error: "Gemini returned an unexpected response format. Please try again.",
    };
  }

  const reply = typeof parsed.message === "string" ? parsed.message.trim() : "";
  if (!reply || !Array.isArray(parsed.choices)) {
    return {
      error: "Gemini response was missing required message or choices fields.",
    };
  }

  return {
    reply,
    choices: sanitizeChoices(parsed.choices),
  };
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

    const partText =
      role === "model"
        ? JSON.stringify({
            message: text,
            choices: sanitizeChoices(item.choices),
          })
        : text;

    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text: partText });
    } else {
      contents.push({ role, parts: [{ text: partText }] });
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
          parts: [
            { text: interviewerPrompt },
            { text: STRUCTURED_OUTPUT_INSTRUCTIONS },
          ],
        },
        contents,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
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
  const rawReply = parts
    .filter((part) => typeof part?.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();

  if (!rawReply) {
    const finishReason = candidate?.finishReason || "EMPTY";
    return jsonResponse(
      {
        error: `Gemini returned an empty reply (${finishReason}). Please try again.`,
      },
      502,
    );
  }

  const structured = parseStructuredGeminiReply(rawReply);
  if (structured.error) {
    return jsonResponse({ error: structured.error }, 502);
  }

  return jsonResponse({
    reply: structured.reply,
    choices: structured.choices,
  });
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
