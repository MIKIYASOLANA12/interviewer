import interviewerPrompt from "../interviewer-prompt.md";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 45000;
const MAX_MESSAGES = 200;
const MAX_REGULAR_CHOICES = 3;
const MAX_ID_LENGTH = 128;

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
 * Normalize and validate incoming client messages, preserving clientMsgId, saved flag, and timestamp.
 */
function normalizeIncomingMessages(rawMessages) {
  if (!Array.isArray(rawMessages)) {
    return { error: "Request body must include a messages array." };
  }

  if (rawMessages.length > MAX_MESSAGES) {
    return { error: `Conversation exceeds the ${MAX_MESSAGES}-message limit.` };
  }

  const normalized = [];
  const fallbackTime = new Date().toISOString();

  for (let index = 0; index < rawMessages.length; index++) {
    const item = rawMessages[index];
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

    const rawId =
      typeof item.clientMsgId === "string" ? item.clientMsgId.trim() : "";
    const clientMsgId =
      rawId && rawId.length <= MAX_ID_LENGTH ? rawId : `msg-${index}`;

    const rawTime =
      typeof item.createdAt === "string" ? item.createdAt.trim() : "";
    const createdAt = rawTime && !Number.isNaN(Date.parse(rawTime))
      ? rawTime
      : fallbackTime;

    normalized.push({
      role,
      text,
      choices: role === "model" ? sanitizeChoices(item.choices) : [],
      clientMsgId,
      saved: item.saved === true,
      createdAt,
    });
  }

  return { messages: normalized };
}

/**
 * Build Gemini `contents` turns from normalized messages.
 * Ensures the sequence always starts with a `user` turn and merges adjacent same-role turns.
 */
function buildGeminiContents(messages) {
  const contents = [];

  for (const item of messages) {
    const partText =
      item.role === "model"
        ? JSON.stringify({
            message: item.text,
            choices: item.choices,
          })
        : item.text;

    const last = contents[contents.length - 1];
    if (last && last.role === item.role) {
      last.parts.push({ text: partText });
    } else {
      contents.push({ role: item.role, parts: [{ text: partText }] });
    }
  }

  // Gemini requires multi-turn contents to begin with a user turn.
  if (contents.length === 0 || contents[0].role !== "user") {
    contents.unshift({
      role: "user",
      parts: [{ text: "Start the interview." }],
    });
  }

  return contents;
}

/**
 * Ensure the interview row exists and insert any unsaved messages atomically without duplicates.
 */
async function saveMessagesToD1(db, interviewId, messagesToSave) {
  if (messagesToSave.length === 0) {
    return [];
  }

  const interviewCreatedAt = messagesToSave[0].createdAt || new Date().toISOString();
  const statements = [
    db
      .prepare("INSERT OR IGNORE INTO interviews (id, created_at) VALUES (?, ?)")
      .bind(interviewId, interviewCreatedAt),
    ...messagesToSave.map((msg) =>
      db
        .prepare(
          "INSERT INTO messages (interview_id, client_msg_id, role, text, choices_json, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(interview_id, client_msg_id) DO NOTHING",
        )
        .bind(
          interviewId,
          msg.clientMsgId,
          msg.role,
          msg.text,
          JSON.stringify(msg.choices),
          msg.createdAt,
        ),
    ),
  ];

  await db.batch(statements);
  return messagesToSave.map((msg) => msg.clientMsgId);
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

  if (!env.DB) {
    return jsonResponse(
      {
        error: "D1 database binding (DB) is missing in wrangler.jsonc.",
        savedMessageIds: [],
      },
      500,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { error: "Invalid JSON request body.", savedMessageIds: [] },
      400,
    );
  }

  const interviewId =
    typeof body?.interviewId === "string" ? body.interviewId.trim() : "";
  if (!interviewId || interviewId.length > MAX_ID_LENGTH) {
    return jsonResponse(
      { error: "Request body must include a valid interviewId.", savedMessageIds: [] },
      400,
    );
  }

  const { messages, error: validationError } = normalizeIncomingMessages(
    body?.messages,
  );
  if (validationError) {
    return jsonResponse(
      { error: validationError, savedMessageIds: [] },
      400,
    );
  }

  // Save any unsaved messages (e.g., new user answer or legacy browser backfill) before calling Gemini.
  const unsavedMessages = messages.filter((msg) => !msg.saved);
  let savedMessageIds = [];
  if (unsavedMessages.length > 0) {
    try {
      savedMessageIds = await saveMessagesToD1(
        env.DB,
        interviewId,
        unsavedMessages,
      );
    } catch {
      return jsonResponse(
        {
          error:
            "Could not save your message to the local D1 database. Your message was kept—please try again.",
          savedMessageIds: [],
        },
        500,
      );
    }
  }

  if (body?.saveOnly === true) {
    return jsonResponse({ savedMessageIds });
  }

  const apiKey =
    typeof env.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "";
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return jsonResponse(
      {
        error:
          "GEMINI_API_KEY is missing. Add your key to .dev.vars and restart the local server.",
        savedMessageIds,
      },
      500,
    );
  }

  const model =
    typeof env.GEMINI_MODEL === "string" ? env.GEMINI_MODEL.trim() : "";
  if (!model) {
    return jsonResponse(
      {
        error: "GEMINI_MODEL is not configured in wrangler.jsonc.",
        savedMessageIds,
      },
      500,
    );
  }

  const contents = buildGeminiContents(messages);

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
        savedMessageIds,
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
      {
        error: formatGeminiHttpError(geminiResponse.status, data, model),
        savedMessageIds,
      },
      status,
    );
  }

  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    return jsonResponse(
      {
        error: `The message was blocked by Gemini safety filters (${blockReason}).`,
        savedMessageIds,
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
        savedMessageIds,
      },
      502,
    );
  }

  const structured = parseStructuredGeminiReply(rawReply);
  if (structured.error) {
    return jsonResponse(
      { error: structured.error, savedMessageIds },
      502,
    );
  }

  const modelMsgId = crypto.randomUUID();
  const modelCreatedAt = new Date().toISOString();

  try {
    await saveMessagesToD1(env.DB, interviewId, [
      {
        clientMsgId: modelMsgId,
        role: "model",
        text: structured.reply,
        choices: structured.choices,
        createdAt: modelCreatedAt,
      },
    ]);
  } catch {
    return jsonResponse(
      {
        error:
          "The AI replied, but saving the reply to the local D1 database failed. Tap Retry to save it.",
        savedMessageIds,
        unsavedReply: {
          clientMsgId: modelMsgId,
          role: "model",
          text: structured.reply,
          choices: structured.choices,
          createdAt: modelCreatedAt,
        },
      },
      500,
    );
  }

  return jsonResponse({
    reply: structured.reply,
    choices: structured.choices,
    modelMessageId: modelMsgId,
    modelCreatedAt,
    savedMessageIds: [...savedMessageIds, modelMsgId],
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
