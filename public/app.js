const STORAGE_MESSAGES_KEY = "akaki_interview_messages_v1";
const STORAGE_INTERVIEW_ID_KEY = "akaki_interview_id_v1";
const STORAGE_DRAFT_KEY = "akaki_interview_draft_v1";
const STORAGE_TEACHER_COUNT_KEY = "akaki_interview_teacher_count_v1";
const STORAGE_REPORT_KEY = "akaki_interview_report_v1";
const MAX_REGULAR_CHOICES = 3;

const elements = {
  welcomeView: document.getElementById("welcome-view"),
  startBtn: document.getElementById("start-btn"),
  messagesList: document.getElementById("messages-list"),
  chatForm: document.getElementById("chat-form"),
  messageInput: document.getElementById("message-input"),
  sendBtn: document.getElementById("send-btn"),
  newInterviewBtn: document.getElementById("new-interview-btn"),
  confirmResetBar: document.getElementById("confirm-reset-bar"),
  confirmResetCancel: document.getElementById("confirm-reset-cancel"),
  confirmResetYes: document.getElementById("confirm-reset-yes"),
  teacherStatusBanner: document.getElementById("teacher-status-banner"),
  teacherStatusText: document.getElementById("teacher-status-text"),
  dismissStatusBtn: document.getElementById("dismiss-status-btn"),
  errorBanner: document.getElementById("error-banner"),
  errorMessage: document.getElementById("error-message"),
  retryBtn: document.getElementById("retry-btn"),
  dismissErrorBtn: document.getElementById("dismiss-error-btn"),
  teacherPhotoBtn: document.getElementById("teacher-photo-btn"),
  teacherSavedBadge: document.getElementById("teacher-saved-badge"),
  teacherModal: document.getElementById("teacher-modal"),
  teacherCloseBtn: document.getElementById("teacher-close-btn"),
  teacherCameraInput: document.getElementById("teacher-camera-input"),
  teacherFileInput: document.getElementById("teacher-file-input"),
  teacherStepReminder: document.getElementById("teacher-step-reminder"),
  teacherReminderSaved: document.getElementById("teacher-reminder-saved"),
  teacherTakeBtn: document.getElementById("teacher-take-btn"),
  teacherChooseBtn: document.getElementById("teacher-choose-btn"),
  teacherReminderCancelBtn: document.getElementById("teacher-reminder-cancel-btn"),
  teacherStepReading: document.getElementById("teacher-step-reading"),
  teacherStepError: document.getElementById("teacher-step-error"),
  teacherExtractError: document.getElementById("teacher-extract-error"),
  teacherExtractRetryBtn: document.getElementById("teacher-extract-retry-btn"),
  teacherAnotherPhotoBtn: document.getElementById("teacher-another-photo-btn"),
  teacherManualBtn: document.getElementById("teacher-manual-btn"),
  teacherErrorCancelBtn: document.getElementById("teacher-error-cancel-btn"),
  teacherStepReview: document.getElementById("teacher-step-review"),
  teacherReviewSaved: document.getElementById("teacher-review-saved"),
  teacherExtractNotes: document.getElementById("teacher-extract-notes"),
  teacherUnreadableTip: document.getElementById("teacher-unreadable-tip"),
  teacherRowsList: document.getElementById("teacher-rows-list"),
  teacherAddRowBtn: document.getElementById("teacher-add-row-btn"),
  teacherSaveError: document.getElementById("teacher-save-error"),
  teacherSaveErrorText: document.getElementById("teacher-save-error-text"),
  teacherDiscardBtn: document.getElementById("teacher-discard-btn"),
  teacherConfirmSaveBtn: document.getElementById("teacher-confirm-save-btn"),
  createReportBtn: document.getElementById("create-report-btn"),
  viewReportBtn: document.getElementById("view-report-btn"),
  reportModal: document.getElementById("report-modal"),
  reportCloseBtn: document.getElementById("report-close-btn"),
  reportStepLoading: document.getElementById("report-step-loading"),
  reportStepError: document.getElementById("report-step-error"),
  reportErrorText: document.getElementById("report-error-text"),
  reportRetryBtn: document.getElementById("report-retry-btn"),
  reportErrorCloseBtn: document.getElementById("report-error-close-btn"),
  reportStepView: document.getElementById("report-step-view"),
  reportStatusBadge: document.getElementById("report-status-badge"),
  reportTimestamp: document.getElementById("report-timestamp"),
  reportMissingBox: document.getElementById("report-missing-box"),
  reportMissingList: document.getElementById("report-missing-list"),
  reportContent: document.getElementById("report-content"),
  reportRegenerateBtn: document.getElementById("report-regenerate-btn"),
  reportDoneBtn: document.getElementById("report-done-btn"),
};

function generateId() {
  if (typeof window.crypto?.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof window.crypto?.getRandomValues === "function") {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function saveTeacherCount(count) {
  try {
    if (!count) {
      window.localStorage.removeItem(STORAGE_TEACHER_COUNT_KEY);
    } else {
      window.localStorage.setItem(STORAGE_TEACHER_COUNT_KEY, String(count));
    }
  } catch {
    // Ignore storage errors.
  }
}

function loadTeacherCount(hadMissingInterviewId) {
  if (hadMissingInterviewId) {
    saveTeacherCount(0);
    return 0;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_TEACHER_COUNT_KEY);
    const parsed = Number.parseInt(raw || "0", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveReportToStorage(report) {
  try {
    if (!report) {
      window.localStorage.removeItem(STORAGE_REPORT_KEY);
    } else {
      window.localStorage.setItem(STORAGE_REPORT_KEY, JSON.stringify(report));
    }
  } catch {
    // Ignore storage errors.
  }
}

function loadStoredReport(hadMissingInterviewId) {
  if (hadMissingInterviewId) {
    saveReportToStorage(null);
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_REPORT_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.reportText !== "string" ||
      !parsed.reportText.trim()
    ) {
      return null;
    }
    return {
      label:
        typeof parsed.label === "string" && parsed.label.trim()
          ? parsed.label.trim()
          : "AI draft - to be checked by the Principal",
      isPartial: Boolean(parsed.isPartial),
      missingTopics: Array.isArray(parsed.missingTopics)
        ? parsed.missingTopics.filter((t) => typeof t === "string" && t.trim())
        : [],
      reportText: parsed.reportText.trim(),
      createdAt:
        typeof parsed.createdAt === "string" ? parsed.createdAt : "",
      saved: Boolean(parsed.saved),
    };
  } catch {
    return null;
  }
}

function saveInterviewId(interviewId) {
  try {
    window.localStorage.setItem(STORAGE_INTERVIEW_ID_KEY, interviewId);
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Load active interviewId + messages from localStorage without calling the AI.
 * If a legacy chat exists without an interviewId, mint one so all its messages can be saved to D1.
 */
function loadInitialSession() {
  let messages = [];
  let needsPersistMessages = false;

  try {
    const raw = window.localStorage.getItem(STORAGE_MESSAGES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const now = new Date().toISOString();
        messages = parsed
          .filter(
            (item) =>
              item &&
              typeof item === "object" &&
              (item.role === "user" || item.role === "model") &&
              typeof item.text === "string" &&
              item.text.trim().length > 0,
          )
          .map((item) => {
            const hasClientId =
              typeof item.clientMsgId === "string" &&
              item.clientMsgId.trim().length > 0;
            if (!hasClientId) {
              needsPersistMessages = true;
            }
            return {
              role: item.role,
              text: item.text.trim(),
              choices:
                item.role === "model" ? normalizeChoices(item.choices) : undefined,
              clientMsgId: hasClientId ? item.clientMsgId.trim() : generateId(),
              saved: item.saved === true,
              createdAt:
                typeof item.createdAt === "string" &&
                !Number.isNaN(Date.parse(item.createdAt))
                  ? item.createdAt
                  : now,
            };
          });
      }
    }
  } catch {
    messages = [];
  }

  let storedId = "";
  try {
    storedId = (window.localStorage.getItem(STORAGE_INTERVIEW_ID_KEY) || "").trim();
  } catch {
    storedId = "";
  }

  const hadMissingInterviewId = !storedId;
  const interviewId = storedId || generateId();

  if (hadMissingInterviewId) {
    saveInterviewId(interviewId);
  }
  if (needsPersistMessages && messages.length > 0) {
    saveMessages(messages);
  }

  return {
    interviewId,
    messages,
    teacherSavedCount: loadTeacherCount(hadMissingInterviewId),
    report: loadStoredReport(hadMissingInterviewId),
    needsLegacyBackfill:
      messages.length > 0 &&
      (hadMissingInterviewId || messages.some((msg) => !msg.saved && msg.role === "model")),
  };
}

const initialSession = loadInitialSession();

const state = {
  interviewId: initialSession.interviewId,
  messages: initialSession.messages,
  teacherSavedCount: initialSession.teacherSavedCount,
  report: initialSession.report,
  needsLegacyBackfill: initialSession.needsLegacyBackfill,
  isLoading: false,
  isWaitingForAi: false,
  lastError: null,
  teacherStatus: null,
  teacherModal: {
    open: false,
    step: "reminder",
    pendingPhoto: null,
    extractError: "",
    notes: "",
    rows: [],
    submissionId: "",
    clientMsgId: "",
    createdAt: "",
    saveError: "",
    isSaving: false,
  },
  reportModal: {
    open: false,
    step: "view",
    error: "",
    unsavedReport: null,
  },
};

/**
 * Normalize a message's choice list cleanly (returns [] for old chats without choices).
 */
function normalizeChoices(rawChoices) {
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

// normalizeChoices helper stays below; loadInitialSession already loaded state.

function saveMessages(messages) {
  try {
    if (messages.length === 0) {
      window.localStorage.removeItem(STORAGE_MESSAGES_KEY);
    } else {
      window.localStorage.setItem(STORAGE_MESSAGES_KEY, JSON.stringify(messages));
    }
  } catch {
    // Ignore storage quota or privacy-mode write errors without breaking chat.
  }
}

function loadDraft() {
  try {
    return window.localStorage.getItem(STORAGE_DRAFT_KEY) || "";
  } catch {
    return "";
  }
}

function saveDraft(value) {
  try {
    if (!value) {
      window.localStorage.removeItem(STORAGE_DRAFT_KEY);
    } else {
      window.localStorage.setItem(STORAGE_DRAFT_KEY, value);
    }
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Render inline **bold** segments safely using DOM text nodes (no innerHTML).
 */
function appendFormattedInline(parent, text) {
  const pattern = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(
        document.createTextNode(text.slice(lastIndex, match.index)),
      );
    }
    const strong = document.createElement("strong");
    strong.textContent = match[1];
    parent.appendChild(strong);
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function splitMarkdownTableRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return null;
  }
  const inner = trimmed.slice(1, -1);
  return inner.split("|").map((cell) => cell.trim());
}

function isMarkdownTableSeparator(line) {
  const cells = splitMarkdownTableRow(line);
  return (
    Array.isArray(cells) &&
    cells.length > 0 &&
    cells.every((cell) => /^:?-{3,}:?$/.test(cell))
  );
}

/**
 * Render multi-paragraph, bullet-list, numbered-list, and (optionally) headings/tables safely via DOM nodes.
 */
function renderMessageContent(container, text, { allowMarkdownBlocks = false } = {}) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let activeList = null;
  let activeListTag = null;
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) {
      return;
    }
    const p = document.createElement("p");
    paragraphLines.forEach((line, index) => {
      if (index > 0) {
        p.appendChild(document.createElement("br"));
      }
      appendFormattedInline(p, line);
    });
    container.appendChild(p);
    paragraphLines = [];
  };

  const flushList = () => {
    if (activeList) {
      container.appendChild(activeList);
      activeList = null;
      activeListTag = null;
    }
  };

  const appendListItem = (tag, content, itemNumber = null) => {
    flushParagraph();
    if (!activeList || activeListTag !== tag) {
      flushList();
      activeList = document.createElement(tag);
      activeListTag = tag;
      if (tag === "ol" && itemNumber !== null && itemNumber !== 1) {
        activeList.start = itemNumber;
      }
    }
    const li = document.createElement("li");
    if (tag === "ol" && itemNumber !== null) {
      li.value = itemNumber;
    }
    appendFormattedInline(li, content);
    activeList.appendChild(li);
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    if (allowMarkdownBlocks) {
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        flushParagraph();
        flushList();
        const level = Math.min(4, Math.max(2, headingMatch[1].length));
        const heading = document.createElement(`h${level}`);
        appendFormattedInline(heading, headingMatch[2]);
        container.appendChild(heading);
        continue;
      }

      if (
        i + 1 < lines.length &&
        splitMarkdownTableRow(trimmed) &&
        isMarkdownTableSeparator(lines[i + 1])
      ) {
        flushParagraph();
        flushList();
        const headers = splitMarkdownTableRow(trimmed);
        i += 2;

        const wrap = document.createElement("div");
        wrap.className = "report-table-wrap";
        const table = document.createElement("table");
        table.className = "report-table";

        const thead = document.createElement("thead");
        const headRow = document.createElement("tr");
        for (const cell of headers) {
          const th = document.createElement("th");
          appendFormattedInline(th, cell);
          headRow.appendChild(th);
        }
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        while (i < lines.length) {
          const rowCells = splitMarkdownTableRow(lines[i]);
          if (!rowCells) {
            i -= 1;
            break;
          }
          const tr = document.createElement("tr");
          for (let col = 0; col < headers.length; col++) {
            const td = document.createElement("td");
            appendFormattedInline(td, rowCells[col] || "");
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
          i += 1;
        }
        table.appendChild(tbody);
        wrap.appendChild(table);
        container.appendChild(wrap);
        continue;
      }
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      appendListItem("ul", bulletMatch[1]);
      continue;
    }

    const numberedMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numberedMatch) {
      appendListItem("ol", numberedMatch[2], Number(numberedMatch[1]));
      continue;
    }

    flushList();
    paragraphLines.push(rawLine);
  }

  flushParagraph();
  flushList();
}

function focusComposerForOther() {
  elements.messageInput.focus();
  elements.messageInput.classList.remove("highlight-focus");
  // Trigger reflow so repeated taps replay the focus highlight cleanly.
  void elements.messageInput.offsetWidth;
  elements.messageInput.classList.add("highlight-focus");
  window.setTimeout(() => {
    elements.messageInput.classList.remove("highlight-focus");
  }, 900);
}

function createChoicesGroup(choices) {
  const group = document.createElement("div");
  group.className = "choices-group";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Suggested answers");

  for (const choice of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = choice.isOther
      ? "choice-btn choice-btn-other"
      : "choice-btn";
    button.textContent = choice.text;
    button.disabled = state.isLoading;

    button.addEventListener("click", () => {
      if (state.isLoading) {
        return;
      }
      if (choice.isOther) {
        focusComposerForOther();
      } else {
        submitUserAnswer(choice.text, { clearComposer: false });
      }
    });

    group.appendChild(button);
  }

  return group;
}

function createMessageElement(message, { showChoices = false } = {}) {
  const row = document.createElement("article");
  row.className = `message-row ${message.role}`;

  const sender = document.createElement("span");
  sender.className = "message-sender";
  sender.textContent = message.role === "user" ? "Principal" : "Interviewer";

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  renderMessageContent(bubble, message.text);

  row.appendChild(sender);
  row.appendChild(bubble);

  if (showChoices && Array.isArray(message.choices) && message.choices.length > 0) {
    row.appendChild(createChoicesGroup(message.choices));
  }

  return row;
}

function createTypingIndicator() {
  const row = document.createElement("div");
  row.className = "message-row model";
  row.setAttribute("aria-label", "Interviewer is thinking");

  const sender = document.createElement("span");
  sender.className = "message-sender";
  sender.textContent = "Interviewer";

  const bubble = document.createElement("div");
  bubble.className = "message-bubble typing-bubble";

  const label = document.createElement("span");
  label.textContent = "Thinking";

  const dots = document.createElement("span");
  dots.className = "typing-dots";
  dots.setAttribute("aria-hidden", "true");
  dots.append(
    document.createElement("span"),
    document.createElement("span"),
    document.createElement("span"),
  );

  bubble.append(label, dots);
  row.append(sender, bubble);
  return row;
}

function scrollMessagesToBottom() {
  const main = elements.messagesList.parentElement;
  if (main) {
    main.scrollTop = main.scrollHeight;
  }
}

function resizeTextarea() {
  const input = elements.messageInput;
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
}

function render() {
  const hasConversation = state.messages.length > 0;
  const showChatArea = hasConversation || state.isLoading;

  elements.welcomeView.hidden = showChatArea;
  elements.messagesList.hidden = !showChatArea;
  elements.chatForm.hidden = !hasConversation;
  elements.newInterviewBtn.hidden = !hasConversation;

  elements.messagesList.replaceChildren();
  const lastIndex = state.messages.length - 1;
  state.messages.forEach((message, index) => {
    const isLatestModelTurn =
      index === lastIndex && message.role === "model" && !state.isLoading;
    elements.messagesList.appendChild(
      createMessageElement(message, { showChoices: isLatestModelTurn }),
    );
  });
  if (state.isLoading && state.isWaitingForAi) {
    elements.messagesList.appendChild(createTypingIndicator());
  }

  elements.startBtn.disabled = state.isLoading;
  elements.sendBtn.disabled = state.isLoading || !elements.messageInput.value.trim();
  elements.newInterviewBtn.disabled = state.isLoading;
  elements.confirmResetYes.disabled = state.isLoading;
  elements.retryBtn.disabled = state.isLoading;
  elements.teacherPhotoBtn.disabled = state.isLoading;
  elements.createReportBtn.disabled = state.isLoading;
  elements.viewReportBtn.disabled = state.isLoading;
  elements.viewReportBtn.hidden = !state.report;

  if (state.teacherSavedCount > 0) {
    elements.teacherSavedBadge.textContent = `${state.teacherSavedCount} saved`;
    elements.teacherSavedBadge.hidden = false;
  } else {
    elements.teacherSavedBadge.textContent = "";
    elements.teacherSavedBadge.hidden = true;
  }

  if (state.teacherStatus) {
    elements.teacherStatusText.textContent = state.teacherStatus;
    elements.teacherStatusBanner.hidden = false;
  } else {
    elements.teacherStatusText.textContent = "";
    elements.teacherStatusBanner.hidden = true;
  }

  if (state.lastError) {
    elements.errorMessage.textContent = state.lastError;
    elements.errorBanner.hidden = false;
  } else {
    elements.errorMessage.textContent = "";
    elements.errorBanner.hidden = true;
  }

  renderTeacherModal();
  renderReportModal();

  if (showChatArea) {
    scrollMessagesToBottom();
  }
}

function hasUnreadableMarker(value) {
  return /\[unreadable\]/i.test(value || "");
}

function renderTeacherRows() {
  const modal = state.teacherModal;
  elements.teacherRowsList.replaceChildren();

  let hasUnreadable = false;

  modal.rows.forEach((row, index) => {
    const rowIsUnreadable =
      hasUnreadableMarker(row.name) || hasUnreadableMarker(row.subjects);
    if (rowIsUnreadable) {
      hasUnreadable = true;
    }

    const card = document.createElement("div");
    card.className = rowIsUnreadable
      ? "teacher-row-card has-unreadable"
      : "teacher-row-card";

    const nameField = document.createElement("div");
    nameField.className = "teacher-field";
    const nameId = `teacher-name-${index}`;
    const nameLabel = document.createElement("label");
    nameLabel.setAttribute("for", nameId);
    nameLabel.textContent = `Teacher #${index + 1}`;
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.id = nameId;
    nameInput.value = row.name;
    nameInput.placeholder = "Teacher name";
    nameInput.disabled = modal.isSaving;
    nameInput.addEventListener("input", (event) => {
      row.name = event.target.value;
      updateRowUnreadableState(card, row);
    });
    nameField.append(nameLabel, nameInput);

    const subjField = document.createElement("div");
    subjField.className = "teacher-field";
    const subjId = `teacher-subj-${index}`;
    const subjLabel = document.createElement("label");
    subjLabel.setAttribute("for", subjId);
    subjLabel.textContent = "Subjects";
    const subjInput = document.createElement("input");
    subjInput.type = "text";
    subjInput.id = subjId;
    subjInput.value = row.subjects;
    subjInput.placeholder = "Subjects taught";
    subjInput.disabled = modal.isSaving;
    subjInput.addEventListener("input", (event) => {
      row.subjects = event.target.value;
      updateRowUnreadableState(card, row);
    });
    subjField.append(subjLabel, subjInput);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-secondary btn-compact teacher-remove-btn";
    removeBtn.textContent = "Remove";
    removeBtn.disabled = modal.isSaving;
    removeBtn.addEventListener("click", () => {
      modal.rows.splice(index, 1);
      modal.saveError = "";
      renderTeacherModal();
    });

    card.append(nameField, subjField, removeBtn);
    elements.teacherRowsList.appendChild(card);
  });

  elements.teacherUnreadableTip.hidden = !hasUnreadable;
}

function updateRowUnreadableState(card, row) {
  const rowUnreadable =
    hasUnreadableMarker(row.name) || hasUnreadableMarker(row.subjects);
  card.classList.toggle("has-unreadable", rowUnreadable);
  const anyUnreadable = state.teacherModal.rows.some(
    (item) => hasUnreadableMarker(item.name) || hasUnreadableMarker(item.subjects),
  );
  elements.teacherUnreadableTip.hidden = !anyUnreadable;
}

function renderTeacherModal() {
  const modal = state.teacherModal;
  elements.teacherModal.hidden = !modal.open;
  if (!modal.open) {
    return;
  }

  elements.teacherStepReminder.hidden = modal.step !== "reminder";
  elements.teacherStepReading.hidden = modal.step !== "reading";
  elements.teacherStepError.hidden = modal.step !== "error";
  elements.teacherStepReview.hidden = modal.step !== "review";

  const isBusy = modal.step === "reading" || modal.isSaving;
  elements.teacherCloseBtn.disabled = isBusy;

  const savedSummary =
    state.teacherSavedCount > 0
      ? `Already saved in this interview: ${state.teacherSavedCount} teacher(s). New rows will be added and exact duplicates skipped.`
      : "";

  elements.teacherReminderSaved.textContent = savedSummary;
  elements.teacherReminderSaved.hidden = !savedSummary;

  elements.teacherReviewSaved.textContent = savedSummary;
  elements.teacherReviewSaved.hidden = !savedSummary;

  if (modal.step === "error") {
    elements.teacherExtractError.textContent = modal.extractError;
    elements.teacherExtractRetryBtn.hidden = !modal.pendingPhoto;
  }

  if (modal.step === "review") {
    elements.teacherExtractNotes.textContent = modal.notes;
    elements.teacherExtractNotes.hidden = !modal.notes;

    elements.teacherSaveErrorText.textContent = modal.saveError;
    elements.teacherSaveError.hidden = !modal.saveError;

    elements.teacherAddRowBtn.disabled = modal.isSaving;
    elements.teacherDiscardBtn.disabled = modal.isSaving;
    elements.teacherConfirmSaveBtn.disabled = modal.isSaving;
    elements.teacherConfirmSaveBtn.textContent = modal.isSaving
      ? "Saving..."
      : "Confirm & save";

    renderTeacherRows();
  }
}

function markMessagesSaved(savedIds) {
  if (!Array.isArray(savedIds) || savedIds.length === 0) {
    return;
  }
  const savedSet = new Set(savedIds);
  let changed = false;
  for (const msg of state.messages) {
    if (savedSet.has(msg.clientMsgId) && !msg.saved) {
      msg.saved = true;
      changed = true;
    }
  }
  if (changed) {
    saveMessages(state.messages);
  }
}

/**
 * Call POST /api/chat to persist unsaved messages in D1 and (unless saveOnly) fetch the AI reply.
 */
async function requestAssistantReply({ saveOnly = false } = {}) {
  state.isLoading = true;
  state.isWaitingForAi = !saveOnly;
  state.lastError = null;
  elements.confirmResetBar.hidden = true;
  render();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interviewId: state.interviewId,
        messages: state.messages,
        saveOnly,
      }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    markMessagesSaved(data?.savedMessageIds);

    if (
      !response.ok &&
      data?.unsavedReply &&
      typeof data.unsavedReply.text === "string" &&
      data.unsavedReply.text.trim()
    ) {
      const alreadyPresent = state.messages.some(
        (msg) => msg.clientMsgId === data.unsavedReply.clientMsgId,
      );
      if (!alreadyPresent) {
        state.messages.push({
          role: "model",
          text: data.unsavedReply.text.trim(),
          choices: normalizeChoices(data.unsavedReply.choices),
          clientMsgId: data.unsavedReply.clientMsgId || generateId(),
          createdAt: data.unsavedReply.createdAt || new Date().toISOString(),
          saved: false,
        });
        saveMessages(state.messages);
      }
    }

    if (!response.ok) {
      const serverMessage =
        typeof data?.error === "string" && data.error.trim()
          ? data.error.trim()
          : `Server returned HTTP ${response.status}.`;
      throw new Error(serverMessage);
    }

    if (saveOnly) {
      return;
    }

    const reply =
      typeof data?.reply === "string" ? data.reply.trim() : "";
    if (!reply) {
      throw new Error("The AI interviewer returned an empty response.");
    }

    const choices = normalizeChoices(data?.choices);
    state.messages.push({
      role: "model",
      text: reply,
      choices,
      clientMsgId: data?.modelMessageId || generateId(),
      createdAt: data?.modelCreatedAt || new Date().toISOString(),
      saved: true,
    });
    saveMessages(state.messages);
  } catch (err) {
    const isNetworkError =
      err instanceof TypeError && /fetch|network/i.test(err.message);
    state.lastError = isNetworkError
      ? "Cannot reach the local server. Make sure wrangler dev is running and try again."
      : err?.message || "Something went wrong while contacting the server.";
  } finally {
    state.isLoading = false;
    state.isWaitingForAi = false;
    render();
  }
}

async function handleStartInterview() {
  if (state.isLoading || state.messages.length > 0) {
    return;
  }
  await requestAssistantReply({ saveOnly: false });
}

async function submitUserAnswer(rawText, { clearComposer = false } = {}) {
  if (state.isLoading) {
    return;
  }

  const text = rawText.trim();
  if (!text) {
    return;
  }

  state.messages.push({
    role: "user",
    text,
    clientMsgId: generateId(),
    createdAt: new Date().toISOString(),
    saved: false,
  });
  saveMessages(state.messages);

  if (clearComposer) {
    elements.messageInput.value = "";
    saveDraft("");
    resizeTextarea();
  }

  await requestAssistantReply({ saveOnly: false });
}

async function handleSendMessage(event) {
  event.preventDefault();
  await submitUserAnswer(elements.messageInput.value, { clearComposer: true });
}

function handleRetry() {
  if (state.isLoading) {
    return;
  }
  const lastMessage = state.messages[state.messages.length - 1];
  const needsSaveOnly =
    Boolean(lastMessage && lastMessage.role === "model" && !lastMessage.saved);
  requestAssistantReply({ saveOnly: needsSaveOnly });
}

function openResetConfirmation() {
  if (state.isLoading) {
    return;
  }
  elements.confirmResetBar.hidden = false;
  elements.confirmResetCancel.focus();
}

function closeResetConfirmation() {
  elements.confirmResetBar.hidden = true;
}

function confirmResetInterview() {
  if (state.isLoading) {
    return;
  }
  closeTeacherModal();
  closeReportModal();
  state.interviewId = generateId();
  saveInterviewId(state.interviewId);
  state.messages = [];
  state.teacherSavedCount = 0;
  saveTeacherCount(0);
  state.report = null;
  saveReportToStorage(null);
  state.needsLegacyBackfill = false;
  state.lastError = null;
  state.teacherStatus = null;
  saveMessages([]);
  elements.messageInput.value = "";
  saveDraft("");
  resizeTextarea();
  elements.confirmResetBar.hidden = true;
  render();
}

function renderReportModal() {
  const modal = state.reportModal;
  elements.reportModal.hidden = !modal.open;
  if (!modal.open) {
    return;
  }

  elements.reportStepLoading.hidden = modal.step !== "loading";
  elements.reportStepError.hidden = modal.step !== "error";
  elements.reportStepView.hidden = modal.step !== "view";

  const isBusy = modal.step === "loading";
  elements.reportCloseBtn.disabled = isBusy;
  elements.reportRetryBtn.disabled = isBusy;
  elements.reportRegenerateBtn.disabled = isBusy;

  if (modal.step === "error") {
    elements.reportErrorText.textContent = modal.error;
  }

  if (modal.step === "view" && state.report) {
    const report = state.report;
    elements.reportStatusBadge.textContent = report.isPartial
      ? "Partial Report (sessions not finished)"
      : "Complete Report";
    elements.reportStatusBadge.className = report.isPartial
      ? "report-badge report-badge-partial"
      : "report-badge report-badge-complete";

    elements.reportTimestamp.textContent = report.createdAt
      ? `Generated ${new Date(report.createdAt).toLocaleString()} · Saved locally`
      : "Saved locally";

    if (report.isPartial && report.missingTopics.length > 0) {
      elements.reportMissingList.replaceChildren();
      for (const topic of report.missingTopics) {
        const li = document.createElement("li");
        li.textContent = topic;
        elements.reportMissingList.appendChild(li);
      }
      elements.reportMissingBox.hidden = false;
    } else {
      elements.reportMissingList.replaceChildren();
      elements.reportMissingBox.hidden = true;
    }

    elements.reportContent.replaceChildren();
    renderMessageContent(elements.reportContent, report.reportText, {
      allowMarkdownBlocks: true,
    });
  }
}

function openExistingReport() {
  if (!state.report || state.isLoading) {
    return;
  }
  state.reportModal = {
    open: true,
    step: "view",
    error: "",
    unsavedReport: null,
  };
  renderReportModal();
}

function closeReportModal() {
  if (state.reportModal.step === "loading") {
    return;
  }
  state.reportModal = {
    open: false,
    step: "view",
    error: "",
    unsavedReport: null,
  };
  renderReportModal();
}

async function generateFinalReport({ useUnsavedRetry = false } = {}) {
  if (state.isLoading) {
    return;
  }

  state.reportModal.open = true;
  state.reportModal.step = "loading";
  state.reportModal.error = "";
  elements.confirmResetBar.hidden = true;
  renderReportModal();

  // Flush any unsaved chat turns to D1 before generating the report from D1.
  if (!useUnsavedRetry && state.messages.some((msg) => !msg.saved)) {
    await requestAssistantReply({ saveOnly: true });
    if (state.lastError) {
      state.reportModal.step = "error";
      state.reportModal.error = state.lastError;
      renderReportModal();
      return;
    }
  }

  try {
    const payload =
      useUnsavedRetry && state.reportModal.unsavedReport
        ? {
            interviewId: state.interviewId,
            unsavedReport: state.reportModal.unsavedReport,
          }
        : { interviewId: state.interviewId };

    const response = await fetch("/api/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      if (data?.unsavedReport) {
        state.reportModal.unsavedReport = data.unsavedReport;
      }
      const serverMsg =
        typeof data?.error === "string" && data.error.trim()
          ? data.error.trim()
          : `Server returned HTTP ${response.status}.`;
      throw new Error(serverMsg);
    }

    if (!data?.report || typeof data.report.reportText !== "string") {
      throw new Error("The server returned an empty final report. Please tap Retry.");
    }

    state.reportModal.unsavedReport = null;
    state.report = data.report;
    saveReportToStorage(state.report);
    state.reportModal.step = "view";
    render();
  } catch (err) {
    const isNetworkError =
      err instanceof TypeError && /fetch|network/i.test(err.message);
    state.reportModal.step = "error";
    state.reportModal.error = isNetworkError
      ? "Cannot reach the local server to create the report. Check your connection and tap Retry."
      : err?.message || "Could not generate the final report. Tap Retry to try again.";
    renderReportModal();
  }
}

function openTeacherReminder() {
  if (state.isLoading) {
    return;
  }
  state.teacherModal = {
    open: true,
    step: "reminder",
    pendingPhoto: null,
    extractError: "",
    notes: "",
    rows: [],
    submissionId: "",
    clientMsgId: "",
    createdAt: "",
    saveError: "",
    isSaving: false,
  };
  elements.confirmResetBar.hidden = true;
  renderTeacherModal();
}

function closeTeacherModal() {
  if (state.teacherModal.step === "reading" || state.teacherModal.isSaving) {
    return;
  }
  elements.teacherCameraInput.value = "";
  elements.teacherFileInput.value = "";
  state.teacherModal = {
    open: false,
    step: "reminder",
    pendingPhoto: null,
    extractError: "",
    notes: "",
    rows: [],
    submissionId: "",
    clientMsgId: "",
    createdAt: "",
    saveError: "",
    isSaving: false,
  };
  renderTeacherModal();
}

/**
 * Resize the selected image in the browser before uploading (max 1600px, JPEG 0.85).
 */
async function resizeImageForUpload(file) {
  const isImageType =
    (file.type && file.type.startsWith("image/")) ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || "");
  if (!isImageType) {
    throw new Error("Please select one image file (JPEG, PNG, or WebP).");
  }

  let bitmap = null;
  let objectUrl = "";

  try {
    let source;
    let width;
    let height;

    if (typeof window.createImageBitmap === "function") {
      bitmap = await window.createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const imageEl = new Image();
        imageEl.onload = () => resolve(imageEl);
        imageEl.onerror = () =>
          reject(new Error("This photo could not be read in your browser."));
        imageEl.src = objectUrl;
      });
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    }

    if (!width || !height) {
      throw new Error("This photo could not be read.");
    }

    const encodeAtSize = async (maxDim, quality) => {
      const scale = Math.min(1, maxDim / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Your browser could not process this photo.");
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (!blob) {
        throw new Error("Your browser could not compress this photo.");
      }
      return blob;
    };

    let blob = await encodeAtSize(1600, 0.85);
    if (blob.size > 3_500_000) {
      blob = await encodeAtSize(1200, 0.75);
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () =>
        reject(new Error("Could not read the resized photo."));
      reader.readAsDataURL(blob);
    });

    const commaIndex = dataUrl.indexOf(",");
    const imageBase64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
    if (!imageBase64) {
      throw new Error("Could not encode the resized photo.");
    }

    return { imageBase64, mimeType: "image/jpeg" };
  } catch (err) {
    throw new Error(
      err?.message ||
        "This photo could not be read. Try taking another photo or choosing a JPEG/PNG image.",
    );
  } finally {
    if (bitmap && typeof bitmap.close === "function") {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

async function runTeacherPhotoExtraction() {
  const photo = state.teacherModal.pendingPhoto;
  if (!photo) {
    return;
  }

  state.teacherModal.step = "reading";
  state.teacherModal.extractError = "";
  renderTeacherModal();

  try {
    const response = await fetch("/api/teacher-list/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: photo.imageBase64,
        mimeType: photo.mimeType,
      }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const serverMsg =
        typeof data?.error === "string" && data.error.trim()
          ? data.error.trim()
          : `Server returned HTTP ${response.status}.`;
      throw new Error(serverMsg);
    }

    const rows = Array.isArray(data?.rows)
      ? data.rows.map((row) => ({
          name: typeof row?.name === "string" ? row.name : "",
          subjects: typeof row?.subjects === "string" ? row.subjects : "",
        }))
      : [];

    const notes = typeof data?.notes === "string" ? data.notes.trim() : "";

    if (rows.length === 0) {
      state.teacherModal.step = "error";
      state.teacherModal.extractError = notes
        ? `${notes} Try taking a clearer photo, tap Retry, or type rows manually.`
        : "No readable teacher names or subjects were found in this photo. Try taking a clearer photo, tap Retry, or type rows manually.";
      renderTeacherModal();
      return;
    }

    // Photo bytes are discarded immediately once extraction succeeds.
    state.teacherModal.pendingPhoto = null;
    state.teacherModal.step = "review";
    state.teacherModal.notes = notes;
    state.teacherModal.rows = rows;
    state.teacherModal.submissionId = generateId();
    state.teacherModal.clientMsgId = generateId();
    state.teacherModal.createdAt = new Date().toISOString();
    state.teacherModal.saveError = "";
    renderTeacherModal();
  } catch (err) {
    const isNetworkError =
      err instanceof TypeError && /fetch|network/i.test(err.message);
    state.teacherModal.step = "error";
    state.teacherModal.extractError = isNetworkError
      ? "Cannot reach the local server while reading the photo. Check your connection and tap Retry."
      : err?.message || "Could not read the teacher list photo. Tap Retry to try again.";
    renderTeacherModal();
  }
}

async function handleTeacherFileInputChange(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) {
    return;
  }

  state.teacherModal.step = "reading";
  state.teacherModal.extractError = "";
  state.teacherModal.pendingPhoto = null;
  renderTeacherModal();

  try {
    const resized = await resizeImageForUpload(file);
    state.teacherModal.pendingPhoto = resized;
    await runTeacherPhotoExtraction();
  } catch (err) {
    state.teacherModal.pendingPhoto = null;
    state.teacherModal.step = "error";
    state.teacherModal.extractError =
      err?.message ||
      "This photo could not be read. Try taking another photo or choosing a JPEG/PNG file.";
    renderTeacherModal();
  }
}

function openManualTeacherEntry() {
  state.teacherModal.pendingPhoto = null;
  state.teacherModal.step = "review";
  state.teacherModal.notes = "";
  state.teacherModal.rows = [{ name: "", subjects: "" }];
  state.teacherModal.submissionId = generateId();
  state.teacherModal.clientMsgId = generateId();
  state.teacherModal.createdAt = new Date().toISOString();
  state.teacherModal.saveError = "";
  renderTeacherModal();
}

async function handleConfirmSaveTeacherList() {
  const modal = state.teacherModal;
  if (modal.isSaving) {
    return;
  }

  const nonEmptyRows = [];
  for (let i = 0; i < modal.rows.length; i++) {
    const name = (modal.rows[i].name || "").trim();
    const subjects = (modal.rows[i].subjects || "").trim();
    if (!name && !subjects) {
      continue;
    }
    if (!name || !subjects) {
      modal.saveError = `Row #${i + 1} needs both a teacher name and subjects (or remove the row).`;
      renderTeacherModal();
      return;
    }
    nonEmptyRows.push({ name, subjects });
  }

  if (nonEmptyRows.length === 0) {
    modal.saveError =
      "Add at least one teacher row with both a name and subjects, or tap Discard.";
    renderTeacherModal();
    return;
  }

  modal.isSaving = true;
  modal.saveError = "";
  renderTeacherModal();

  try {
    const response = await fetch("/api/teacher-list/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interviewId: state.interviewId,
        submissionId: modal.submissionId || generateId(),
        clientMsgId: modal.clientMsgId || generateId(),
        createdAt: modal.createdAt || new Date().toISOString(),
        rows: nonEmptyRows,
      }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const serverMsg =
        typeof data?.error === "string" && data.error.trim()
          ? data.error.trim()
          : `Server returned HTTP ${response.status}.`;
      throw new Error(serverMsg);
    }

    const totalSaved = Number(data?.totalSavedCount ?? state.teacherSavedCount);
    const addedCount = Number(data?.addedCount ?? 0);
    const skippedDuplicates = Number(data?.skippedDuplicates ?? 0);

    state.teacherSavedCount = totalSaved;
    saveTeacherCount(totalSaved);

    modal.isSaving = false;
    modal.open = false;
    modal.pendingPhoto = null;
    modal.rows = [];

    if (addedCount === 0) {
      state.teacherStatus = `All ${skippedDuplicates} row(s) were already saved (duplicates skipped). Total saved: ${totalSaved}.`;
      render();
      return;
    }

    state.teacherStatus =
      skippedDuplicates > 0
        ? `Added ${addedCount} teacher(s) (${skippedDuplicates} exact duplicate(s) skipped). Total saved: ${totalSaved}.`
        : `Saved ${addedCount} teacher(s). Total saved: ${totalSaved}.`;

    if (data?.chatMessage) {
      state.messages.push({
        role: "user",
        text: data.chatMessage.text,
        clientMsgId: data.chatMessage.clientMsgId,
        createdAt: data.chatMessage.createdAt,
        saved: true,
      });
      saveMessages(state.messages);
      await requestAssistantReply({ saveOnly: false });
    } else {
      render();
    }
  } catch (err) {
    const isNetworkError =
      err instanceof TypeError && /fetch|network/i.test(err.message);
    modal.isSaving = false;
    modal.saveError = isNetworkError
      ? "Cannot reach the local server to save the teacher list. Your edits are kept—tap Confirm & save to retry."
      : err?.message || "Could not save the teacher list. Tap Confirm & save to retry.";
    renderTeacherModal();
  }
}

async function init() {
  elements.messageInput.value = loadDraft();
  resizeTextarea();

  elements.startBtn.addEventListener("click", handleStartInterview);
  elements.chatForm.addEventListener("submit", handleSendMessage);
  elements.retryBtn.addEventListener("click", handleRetry);
  elements.dismissErrorBtn.addEventListener("click", () => {
    state.lastError = null;
    render();
  });
  elements.dismissStatusBtn.addEventListener("click", () => {
    state.teacherStatus = null;
    render();
  });

  elements.teacherPhotoBtn.addEventListener("click", openTeacherReminder);
  elements.teacherCloseBtn.addEventListener("click", closeTeacherModal);
  elements.teacherReminderCancelBtn.addEventListener("click", closeTeacherModal);
  elements.teacherErrorCancelBtn.addEventListener("click", closeTeacherModal);
  elements.teacherDiscardBtn.addEventListener("click", closeTeacherModal);

  elements.teacherTakeBtn.addEventListener("click", () => {
    elements.teacherCameraInput.click();
  });
  elements.teacherChooseBtn.addEventListener("click", () => {
    elements.teacherFileInput.click();
  });
  elements.teacherAnotherPhotoBtn.addEventListener("click", () => {
    state.teacherModal.pendingPhoto = null;
    state.teacherModal.step = "reminder";
    state.teacherModal.extractError = "";
    renderTeacherModal();
  });
  elements.teacherExtractRetryBtn.addEventListener(
    "click",
    runTeacherPhotoExtraction,
  );
  elements.teacherManualBtn.addEventListener("click", openManualTeacherEntry);

  elements.teacherCameraInput.addEventListener(
    "change",
    handleTeacherFileInputChange,
  );
  elements.teacherFileInput.addEventListener(
    "change",
    handleTeacherFileInputChange,
  );

  elements.teacherAddRowBtn.addEventListener("click", () => {
    if (state.teacherModal.isSaving) {
      return;
    }
    state.teacherModal.rows.push({ name: "", subjects: "" });
    state.teacherModal.saveError = "";
    renderTeacherModal();
    const lastIndex = state.teacherModal.rows.length - 1;
    const newInput = document.getElementById(`teacher-name-${lastIndex}`);
    if (newInput) {
      newInput.focus();
    }
  });
  elements.teacherConfirmSaveBtn.addEventListener(
    "click",
    handleConfirmSaveTeacherList,
  );

  elements.createReportBtn.addEventListener("click", () => {
    state.reportModal.unsavedReport = null;
    generateFinalReport({ useUnsavedRetry: false });
  });
  elements.viewReportBtn.addEventListener("click", openExistingReport);
  elements.reportCloseBtn.addEventListener("click", closeReportModal);
  elements.reportErrorCloseBtn.addEventListener("click", closeReportModal);
  elements.reportDoneBtn.addEventListener("click", closeReportModal);
  elements.reportRetryBtn.addEventListener("click", () => {
    generateFinalReport({
      useUnsavedRetry: Boolean(state.reportModal.unsavedReport),
    });
  });
  elements.reportRegenerateBtn.addEventListener("click", () => {
    state.reportModal.unsavedReport = null;
    generateFinalReport({ useUnsavedRetry: false });
  });

  elements.newInterviewBtn.addEventListener("click", openResetConfirmation);
  elements.confirmResetCancel.addEventListener("click", closeResetConfirmation);
  elements.confirmResetYes.addEventListener("click", confirmResetInterview);

  elements.messageInput.addEventListener("input", () => {
    saveDraft(elements.messageInput.value);
    resizeTextarea();
    elements.sendBtn.disabled =
      state.isLoading || !elements.messageInput.value.trim();
  });

  // On desktop pointers, Enter submits and Shift+Enter inserts a newline.
  // On coarse touch pointers, Enter inserts a newline and the Send button submits.
  const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;
  elements.messageInput.addEventListener("keydown", (event) => {
    if (
      !isTouchDevice &&
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      if (!state.isLoading && elements.messageInput.value.trim()) {
        elements.chatForm.requestSubmit();
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (state.reportModal.open) {
        closeReportModal();
      } else if (state.teacherModal.open) {
        closeTeacherModal();
      } else if (!elements.confirmResetBar.hidden) {
        closeResetConfirmation();
      }
    }
  });

  render();

  // If a chat already existed in localStorage without an interviewId (or had an unsaved model reply),
  // persist those messages to D1 right away without calling the AI.
  if (state.needsLegacyBackfill) {
    await requestAssistantReply({ saveOnly: true });
    state.needsLegacyBackfill = false;
  }

  // If the last saved turn is still from the user (e.g. refreshed after an error),
  // prompt to retry without auto-calling the AI on page load.
  const lastMessage = state.messages[state.messages.length - 1];
  if (lastMessage && lastMessage.role === "user" && !state.lastError) {
    state.lastError = lastMessage.saved
      ? "Your last answer did not receive an AI reply yet. Tap Retry to ask again."
      : "Your last answer has not been saved to the database yet. Tap Retry to save and send it.";
    render();
  }
}

init();
