import interviewerPrompt from "../interviewer-prompt.md";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 45000;
const MAX_MESSAGES = 200;
const MAX_REGULAR_CHOICES = 3;
const MAX_ID_LENGTH = 128;
const MAX_IMAGE_BASE64_LENGTH = 6_000_000;
const MAX_TEACHER_ROWS = 300;
const REPORT_LABEL = "AI draft - to be checked by the Principal";
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const TEACHER_LIST_INSTRUCTIONS = `You read a photo of a school teacher list.
Extract ONLY teacher names and the subjects they teach.

STRICT RULES:
1. Extract ONLY teacher names and subjects. Completely ignore and NEVER transcribe phone numbers, ID numbers, salaries, addresses, student names, student grades, or any other details.
2. Preserve exact script and spelling: write every teacher name and subject in the EXACT script and spelling shown on the list. If it is written in Amharic/Ethiopic script, keep it in Amharic/Ethiopic script. NEVER translate Amharic into English (or English into Amharic), and NEVER convert or transliterate Amharic letters into English/Latin letters.
3. Never guess unreadable text: if a teacher name or subject (or part of it) is blurry, cut off, covered, or unclear, write "[unreadable]" for that part. Never invent or guess unclear characters.
4. If the photo is too blurry to read or does not show a teacher list, return an empty "rows" array and explain briefly in "notes".`;

const TEACHER_LIST_SCHEMA = {
  type: "OBJECT",
  properties: {
    rows: {
      type: "ARRAY",
      description: "Teachers listed in the image (only name and subjects).",
      items: {
        type: "OBJECT",
        properties: {
          name: {
            type: "STRING",
            description:
              "Teacher name exactly as written in the original script, or [unreadable] if unclear.",
          },
          subjects: {
            type: "STRING",
            description:
              "Subjects taught exactly as written in the original script, or [unreadable] if unclear.",
          },
        },
        required: ["name", "subjects"],
      },
    },
    notes: {
      type: "STRING",
      description:
        "Brief note if parts were unreadable or no teacher list was visible.",
    },
  },
  required: ["rows"],
};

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

const REPORT_INSTRUCTIONS = `You are writing the FINAL REPORT for the Akaki Adventist School requirements interview.
Follow the FINAL REPORT, TAGS, and topic rules in the interviewer instructions strictly.

STRICT REPORT RULES:
1. English prose, exact names: Write the report in English. Keep every teacher name, person name, and subject EXACTLY as saved in the conversation and confirmed teacher list. If a name or subject is in Amharic/Ethiopic script, keep that exact Amharic spelling and script—NEVER translate or transliterate names or subjects into English letters.
2. Original Amharic beside English: Whenever an important fact, problem, cause, wish, access rule, or disputed point came from an Amharic answer by the Principal, put his exact original Amharic words in parentheses right beside the English statement (for example: Attendance is tracked on paper ("በየቀኑ በወረቀት ይመዘገባል")) so any translation mistake can be checked.
3. Never invent facts: Use ONLY what is in the saved messages and confirmed teacher list below. Put anything missing, unclear, or unverified under "Open questions". Never fill gaps or smooth over disputed items; mark anything the Principal disputed.
4. Partial vs Complete check: Compare the saved messages against all 13 topics across the 3 sessions:
   - Session 1: 1. Biggest problems, 2. Principal's daily, weekly and yearly work and decisions, 3. First screen after login
   - Session 2: 4. Teachers, subjects and sections, 6. Attendance, 7. Marks and report cards, 8. Online tutorial classes
   - Session 3: 5. Vice Principal's work, 9. Parents, 10. Clubs, material requests and budget, 11. Who sees and changes what, 12. What the AI must never do, 13. Computers, internet and electricity
   If ANY of the 13 topics or 3 sessions were not completed, set "isPartial": true and list every missing or unfinished topic in "missingTopics". Only set "isPartial": false and "missingTopics": [] when all 13 topics across all 3 sessions were completed.
5. Required Markdown sections inside "reportMarkdown":
   - ## Confirmed facts (tag each fact with [said by Principal], [shown in document], or [your inference, needs confirmation], include who really knows it, and mark anything disputed)
   - ## Wishes
   - ## Problems (include the cause found, or note if the cause is still open)
   - ## Access table (Markdown table for ONLY marks, attendance, budget showing view / edit / none from his answers; if Topic 11 was not asked yet, put "Not yet asked" in the cells and list uncovered data types under Open questions)
   - ## Documents collected (list the confirmed teacher list with exact saved names and subjects, or state none collected)
   - ## Open questions (include uncovered data types, unclear items, and missing information)
   - ## Confirm with others (what to check with the Vice Principal and teachers—mention a registrar ONLY if the Principal confirmed the school has one—and what test to run, e.g., reproducing last term's report card for 5 anonymized students)`;

const REPORT_SCHEMA = {
  type: "OBJECT",
  properties: {
    isPartial: {
      type: "BOOLEAN",
      description:
        "True if any of the 3 sessions or 13 topics were not finished; false only when all 13 topics were completed.",
    },
    missingTopics: {
      type: "ARRAY",
      description:
        "List of missing or unfinished topics from Topics 1-13 when isPartial is true.",
      items: { type: "STRING" },
    },
    reportMarkdown: {
      type: "STRING",
      description:
        "The full final report in English Markdown containing all required sections.",
    },
  },
  required: ["isPartial", "missingTopics", "reportMarkdown"],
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
    return "Gemini is busy or rate-limited right now (HTTP 429). Please wait a moment and tap Retry.";
  }

  if (status >= 500) {
    return `Gemini AI service is temporarily busy or unavailable (HTTP ${status}). Please tap Retry.`;
  }

  return apiMessage
    ? `Gemini request failed (HTTP ${status}): ${apiMessage}`
    : `Gemini request failed (HTTP ${status}).`;
}

/**
 * Shared Gemini generateContent request wrapper with API key validation, timeout, and error formatting.
 */
async function callGemini(env, payload) {
  const apiKey =
    typeof env.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "";
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return {
      ok: false,
      status: 500,
      error:
        "GEMINI_API_KEY is missing. Add your key to .dev.vars and restart the local server.",
    };
  }

  const model =
    typeof env.GEMINI_MODEL === "string" ? env.GEMINI_MODEL.trim() : "";
  if (!model) {
    return {
      ok: false,
      status: 500,
      error: "GEMINI_MODEL is not configured in wrangler.jsonc.",
    };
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
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = err?.name === "AbortError";
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      error: isTimeout
        ? "The Gemini AI request timed out. Please tap Retry."
        : "Could not reach the Gemini AI service. Check your internet connection and tap Retry.",
    };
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
    const status =
      geminiResponse.status >= 400 && geminiResponse.status < 500
        ? geminiResponse.status
        : 502;
    return {
      ok: false,
      status,
      error: formatGeminiHttpError(geminiResponse.status, data, model),
    };
  }

  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    return {
      ok: false,
      status: 422,
      error: `The request was blocked by Gemini safety filters (${blockReason}).`,
    };
  }

  const candidate = data?.candidates?.[0];
  const parts = Array.isArray(candidate?.content?.parts)
    ? candidate.content.parts
    : [];
  const rawText = parts
    .filter((part) => typeof part?.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();

  if (!rawText) {
    const finishReason = candidate?.finishReason || "EMPTY";
    return {
      ok: false,
      status: 502,
      error: `Gemini returned an empty reply (${finishReason}). Please tap Retry.`,
    };
  }

  return {
    ok: true,
    rawText,
    finishReason: candidate?.finishReason || "STOP",
  };
}

function normalizeCellText(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function makeTeacherKey(name, subjects) {
  return `${normalizeCellText(name)}\u0000${normalizeCellText(subjects)}`;
}

function parseTeacherExtraction(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      error:
        "Could not read the teacher list from this photo. Please tap Retry or try a clearer photo.",
    };
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.rows)) {
    return {
      error:
        "Could not read the teacher list from this photo. Please tap Retry or try a clearer photo.",
    };
  }

  const rows = [];
  for (const item of parsed.rows) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const name = normalizeCellText(item.name);
    const subjects = normalizeCellText(item.subjects);
    if (!name && !subjects) {
      continue;
    }
    rows.push({
      name: name || "[unreadable]",
      subjects: subjects || "[unreadable]",
    });
    if (rows.length >= MAX_TEACHER_ROWS) {
      break;
    }
  }

  const notes = typeof parsed.notes === "string" ? parsed.notes.trim() : "";
  return { rows, notes };
}

/**
 * Handle POST /api/teacher-list/extract: send resized photo to Gemini without storing it.
 */
async function handleTeacherListExtract(request, env) {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed. Use POST." },
      405,
      { Allow: "POST" },
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const mimeType =
    typeof body?.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return jsonResponse(
      { error: "Unsupported image format. Please use a JPEG, PNG, or WebP image." },
      400,
    );
  }

  const imageBase64 =
    typeof body?.imageBase64 === "string" ? body.imageBase64.trim() : "";
  if (!imageBase64) {
    return jsonResponse({ error: "No image data was received." }, 400);
  }
  if (imageBase64.length > MAX_IMAGE_BASE64_LENGTH) {
    return jsonResponse(
      { error: "The resized image is still too large. Please try a smaller or closer photo." },
      400,
    );
  }

  const geminiResult = await callGemini(env, {
    system_instruction: {
      parts: [{ text: TEACHER_LIST_INSTRUCTIONS }],
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: "Extract only teacher names and subjects from this image. Keep exact original spelling and script, never translate or transliterate, and mark unreadable text as [unreadable].",
          },
          {
            inline_data: {
              mime_type: mimeType,
              data: imageBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: TEACHER_LIST_SCHEMA,
    },
  });

  if (!geminiResult.ok) {
    return jsonResponse({ error: geminiResult.error }, geminiResult.status);
  }

  const extracted = parseTeacherExtraction(geminiResult.rawText);
  if (extracted.error) {
    return jsonResponse({ error: extracted.error }, 502);
  }

  return jsonResponse({
    rows: extracted.rows,
    notes: extracted.notes,
  });
}

/**
 * Handle POST /api/teacher-list/save: save confirmed checked text rows (skipping exact duplicates) in D1.
 */
async function handleTeacherListSave(request, env) {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed. Use POST." },
      405,
      { Allow: "POST" },
    );
  }

  if (!env.DB) {
    return jsonResponse(
      { error: "D1 database binding (DB) is missing in wrangler.jsonc." },
      500,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const interviewId =
    typeof body?.interviewId === "string" ? body.interviewId.trim() : "";
  if (!interviewId || interviewId.length > MAX_ID_LENGTH) {
    return jsonResponse(
      { error: "Request body must include a valid interviewId." },
      400,
    );
  }

  const rawSubmissionId =
    typeof body?.submissionId === "string" ? body.submissionId.trim() : "";
  const submissionId =
    rawSubmissionId && rawSubmissionId.length <= MAX_ID_LENGTH
      ? rawSubmissionId
      : crypto.randomUUID();

  const rawClientMsgId =
    typeof body?.clientMsgId === "string" ? body.clientMsgId.trim() : "";
  const clientMsgId =
    rawClientMsgId && rawClientMsgId.length <= MAX_ID_LENGTH
      ? rawClientMsgId
      : crypto.randomUUID();

  if (!Array.isArray(body?.rows) || body.rows.length === 0) {
    return jsonResponse(
      { error: "Please include at least one teacher row before saving." },
      400,
    );
  }
  if (body.rows.length > MAX_TEACHER_ROWS) {
    return jsonResponse(
      { error: `A single upload cannot exceed ${MAX_TEACHER_ROWS} rows.` },
      400,
    );
  }

  const cleanedRows = [];
  for (const row of body.rows) {
    if (!row || typeof row !== "object") {
      return jsonResponse({ error: "Each teacher row must be an object." }, 400);
    }
    const name = normalizeCellText(row.name);
    const subjects = normalizeCellText(row.subjects);
    if (!name || !subjects) {
      return jsonResponse(
        { error: "Every teacher row must have both a name and subjects." },
        400,
      );
    }
    cleanedRows.push({ name, subjects });
  }

  const createdAt =
    typeof body?.createdAt === "string" && !Number.isNaN(Date.parse(body.createdAt))
      ? body.createdAt.trim()
      : new Date().toISOString();

  try {
    const existingResult = await env.DB.prepare(
      "SELECT teacher_name, subjects FROM teacher_list_entries WHERE interview_id = ?",
    )
      .bind(interviewId)
      .all();

    const existingRows = Array.isArray(existingResult?.results)
      ? existingResult.results
      : [];
    const seenKeys = new Set(
      existingRows.map((row) => makeTeacherKey(row.teacher_name, row.subjects)),
    );

    const newRows = [];
    let skippedDuplicates = 0;

    for (const row of cleanedRows) {
      const key = makeTeacherKey(row.name, row.subjects);
      if (seenKeys.has(key)) {
        skippedDuplicates += 1;
        continue;
      }
      seenKeys.add(key);
      newRows.push(row);
    }

    let chatMessage = null;
    if (newRows.length > 0) {
      const totalAfter = existingRows.length + newRows.length;
      const lines = newRows.map(
        (row, idx) => `${idx + 1}. ${row.name} — ${row.subjects}`,
      );
      const summaryText = `Confirmed teacher list (+${newRows.length} saved, ${totalAfter} total):\n${lines.join("\n")}`;

      const statements = [
        env.DB.prepare(
          "INSERT OR IGNORE INTO interviews (id, created_at) VALUES (?, ?)",
        ).bind(interviewId, createdAt),
        ...newRows.map((row, index) =>
          env.DB.prepare(
            "INSERT INTO teacher_list_entries (interview_id, submission_id, position, teacher_name, subjects, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(interview_id, teacher_name, subjects) DO NOTHING",
          ).bind(
            interviewId,
            submissionId,
            index,
            row.name,
            row.subjects,
            createdAt,
          ),
        ),
        env.DB.prepare(
          "INSERT INTO messages (interview_id, client_msg_id, role, text, choices_json, created_at) VALUES (?, ?, 'user', ?, '[]', ?) ON CONFLICT(interview_id, client_msg_id) DO NOTHING",
        ).bind(interviewId, clientMsgId, summaryText, createdAt),
      ];

      await env.DB.batch(statements);
      chatMessage = {
        clientMsgId,
        role: "user",
        text: summaryText,
        createdAt,
        saved: true,
      };
    }

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM teacher_list_entries WHERE interview_id = ?",
    )
      .bind(interviewId)
      .first();

    const totalSavedCount = Number(countRow?.total ?? existingRows.length + newRows.length);

    return jsonResponse({
      addedCount: newRows.length,
      skippedDuplicates,
      totalSavedCount,
      addedRows: newRows,
      chatMessage,
    });
  } catch {
    return jsonResponse(
      {
        error:
          "Could not save the teacher list to the local D1 database. Your edits are still on screen—please tap Confirm & save to retry.",
      },
      500,
    );
  }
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

  const contents = buildGeminiContents(messages);

  const geminiResult = await callGemini(env, {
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
  });

  if (!geminiResult.ok) {
    return jsonResponse(
      { error: geminiResult.error, savedMessageIds },
      geminiResult.status,
    );
  }

  const structured = parseStructuredGeminiReply(geminiResult.rawText);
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

function parseReportPayload(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      error: "The report output was cut off or invalid. Please tap Retry.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      error: "The report output had an unexpected format. Please tap Retry.",
    };
  }

  const reportText =
    typeof parsed.reportMarkdown === "string"
      ? parsed.reportMarkdown.trim()
      : "";
  if (!reportText) {
    return {
      error: "The generated report was empty. Please tap Retry.",
    };
  }

  const rawTopics = Array.isArray(parsed.missingTopics)
    ? parsed.missingTopics
    : [];
  const seen = new Set();
  const missingTopics = [];
  for (const item of rawTopics) {
    const cleaned = normalizeCellText(item);
    if (!cleaned) {
      continue;
    }
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      missingTopics.push(cleaned);
    }
  }

  const isPartial = Boolean(parsed.isPartial) || missingTopics.length > 0;
  return { isPartial, missingTopics, reportText };
}

async function saveReportToD1(db, interviewId, report) {
  const statements = [
    db
      .prepare("INSERT OR IGNORE INTO interviews (id, created_at) VALUES (?, ?)")
      .bind(interviewId, report.createdAt),
    db
      .prepare(
        "INSERT INTO interview_reports (interview_id, is_partial, missing_topics_json, report_text, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        interviewId,
        report.isPartial ? 1 : 0,
        JSON.stringify(report.missingTopics),
        report.reportText,
        report.createdAt,
      ),
  ];
  await db.batch(statements);
}

/**
 * Handle POST /api/report: generate the final report from saved D1 messages + confirmed teacher list.
 */
async function handleCreateReport(request, env) {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed. Use POST." },
      405,
      { Allow: "POST" },
    );
  }

  if (!env.DB) {
    return jsonResponse(
      { error: "D1 database binding (DB) is missing in wrangler.jsonc." },
      500,
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const interviewId =
    typeof body?.interviewId === "string" ? body.interviewId.trim() : "";
  if (!interviewId || interviewId.length > MAX_ID_LENGTH) {
    return jsonResponse(
      { error: "Request body must include a valid interviewId." },
      400,
    );
  }

  // If a previous generation succeeded but saving failed, allow retrying the save directly.
  if (body?.unsavedReport && typeof body.unsavedReport === "object") {
    const u = body.unsavedReport;
    const reportText = typeof u.reportText === "string" ? u.reportText.trim() : "";
    const missingTopics = Array.isArray(u.missingTopics)
      ? u.missingTopics.map((t) => normalizeCellText(t)).filter(Boolean)
      : [];
    const isPartial = Boolean(u.isPartial) || missingTopics.length > 0;
    const createdAt =
      typeof u.createdAt === "string" && !Number.isNaN(Date.parse(u.createdAt))
        ? u.createdAt.trim()
        : new Date().toISOString();

    if (reportText) {
      const report = {
        label: REPORT_LABEL,
        isPartial,
        missingTopics,
        reportText,
        createdAt,
        saved: true,
      };
      try {
        await saveReportToD1(env.DB, interviewId, report);
        return jsonResponse({ report });
      } catch {
        return jsonResponse(
          {
            error:
              "Could not save the report to the local D1 database. Tap Retry to save it.",
            unsavedReport: { ...report, saved: false },
          },
          500,
        );
      }
    }
  }

  let savedMessages = [];
  let savedTeachers = [];
  try {
    const msgRes = await env.DB.prepare(
      "SELECT role, text, created_at FROM messages WHERE interview_id = ? ORDER BY id ASC",
    )
      .bind(interviewId)
      .all();
    const teacherRes = await env.DB.prepare(
      "SELECT teacher_name, subjects FROM teacher_list_entries WHERE interview_id = ? ORDER BY id ASC",
    )
      .bind(interviewId)
      .all();
    savedMessages = Array.isArray(msgRes?.results) ? msgRes.results : [];
    savedTeachers = Array.isArray(teacherRes?.results)
      ? teacherRes.results
      : [];
  } catch {
    return jsonResponse(
      {
        error:
          "Could not read saved interview data from the local D1 database. Please tap Retry.",
      },
      500,
    );
  }

  if (savedMessages.length === 0 && savedTeachers.length === 0) {
    return jsonResponse(
      {
        error:
          "There are no saved messages or confirmed teachers yet. Answer at least one question before creating a report.",
      },
      400,
    );
  }

  const transcriptLines = savedMessages.map((m) => {
    const speaker = m.role === "user" ? "Principal" : "Interviewer";
    return `[${m.created_at}] ${speaker}: ${m.text}`;
  });

  const teacherLines =
    savedTeachers.length > 0
      ? savedTeachers.map(
          (t, i) => `${i + 1}. ${t.teacher_name} — ${t.subjects}`,
        )
      : ["(No teacher list confirmed yet)"];

  const sourcePrompt = [
    "Create the FINAL REPORT strictly from the saved data below.",
    "",
    "CONFIRMED TEACHER LIST (keep exact spelling and script):",
    ...teacherLines,
    "",
    "SAVED INTERVIEW MESSAGES (chronological):",
    ...(transcriptLines.length > 0
      ? transcriptLines
      : ["(No conversation messages saved yet)"]),
  ].join("\n");

  const geminiResult = await callGemini(env, {
    system_instruction: {
      parts: [
        { text: interviewerPrompt },
        { text: REPORT_INSTRUCTIONS },
      ],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: sourcePrompt }],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: REPORT_SCHEMA,
      maxOutputTokens: 8192,
    },
  });

  if (!geminiResult.ok) {
    return jsonResponse({ error: geminiResult.error }, geminiResult.status);
  }

  if (geminiResult.finishReason && geminiResult.finishReason !== "STOP") {
    return jsonResponse(
      {
        error: `The report was cut off before finishing (${geminiResult.finishReason}). Please tap Retry.`,
      },
      502,
    );
  }

  const parsedReport = parseReportPayload(geminiResult.rawText);
  if (parsedReport.error) {
    return jsonResponse({ error: parsedReport.error }, 502);
  }

  const createdAt = new Date().toISOString();
  const report = {
    label: REPORT_LABEL,
    isPartial: parsedReport.isPartial,
    missingTopics: parsedReport.missingTopics,
    reportText: parsedReport.reportText,
    createdAt,
    saved: true,
  };

  try {
    await saveReportToD1(env.DB, interviewId, report);
  } catch {
    return jsonResponse(
      {
        error:
          "The report was generated, but saving it to the local D1 database failed. Tap Retry to save it.",
        unsavedReport: { ...report, saved: false },
      },
      500,
    );
  }

  return jsonResponse({ report });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/chat") {
      return handleChatRequest(request, env);
    }

    if (url.pathname === "/api/teacher-list/extract") {
      return handleTeacherListExtract(request, env);
    }

    if (url.pathname === "/api/teacher-list/save") {
      return handleTeacherListSave(request, env);
    }

    if (url.pathname === "/api/report") {
      return handleCreateReport(request, env);
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "API route not found." }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
