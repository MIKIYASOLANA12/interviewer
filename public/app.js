const STORAGE_MESSAGES_KEY = "akaki_interview_messages_v1";
const STORAGE_DRAFT_KEY = "akaki_interview_draft_v1";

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
  errorBanner: document.getElementById("error-banner"),
  errorMessage: document.getElementById("error-message"),
  retryBtn: document.getElementById("retry-btn"),
  dismissErrorBtn: document.getElementById("dismiss-error-btn"),
};

const state = {
  messages: loadStoredMessages(),
  isLoading: false,
  lastError: null,
};

/**
 * Safely read persisted chat messages from localStorage without making any AI call.
 */
function loadStoredMessages() {
  try {
    const raw = window.localStorage.getItem(STORAGE_MESSAGES_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        (item.role === "user" || item.role === "model") &&
        typeof item.text === "string" &&
        item.text.trim().length > 0,
    );
  } catch {
    return [];
  }
}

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

/**
 * Render multi-paragraph and bullet-list text safely into a message bubble.
 */
function renderMessageContent(container, text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let activeList = null;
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
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      if (!activeList) {
        activeList = document.createElement("ul");
      }
      const li = document.createElement("li");
      appendFormattedInline(li, bulletMatch[1]);
      activeList.appendChild(li);
      continue;
    }

    flushList();
    paragraphLines.push(rawLine);
  }

  flushParagraph();
  flushList();
}

function createMessageElement(message) {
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
  for (const message of state.messages) {
    elements.messagesList.appendChild(createMessageElement(message));
  }
  if (state.isLoading) {
    elements.messagesList.appendChild(createTypingIndicator());
  }

  elements.startBtn.disabled = state.isLoading;
  elements.sendBtn.disabled = state.isLoading || !elements.messageInput.value.trim();
  elements.newInterviewBtn.disabled = state.isLoading;
  elements.confirmResetYes.disabled = state.isLoading;
  elements.retryBtn.disabled = state.isLoading;

  if (state.lastError) {
    elements.errorMessage.textContent = state.lastError;
    elements.errorBanner.hidden = false;
  } else {
    elements.errorMessage.textContent = "";
    elements.errorBanner.hidden = true;
  }

  if (showChatArea) {
    scrollMessagesToBottom();
  }
}

/**
 * Call the Worker /api/chat endpoint and append the AI reply to state + localStorage.
 */
async function requestAssistantReply() {
  state.isLoading = true;
  state.lastError = null;
  elements.confirmResetBar.hidden = true;
  render();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: state.messages }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const serverMessage =
        typeof data?.error === "string" && data.error.trim()
          ? data.error.trim()
          : `Server returned HTTP ${response.status}.`;
      throw new Error(serverMessage);
    }

    const reply =
      typeof data?.reply === "string" ? data.reply.trim() : "";
    if (!reply) {
      throw new Error("The AI interviewer returned an empty response.");
    }

    state.messages.push({ role: "model", text: reply });
    saveMessages(state.messages);
  } catch (err) {
    const isNetworkError =
      err instanceof TypeError && /fetch|network/i.test(err.message);
    state.lastError = isNetworkError
      ? "Cannot reach the local server. Make sure wrangler dev is running and try again."
      : err?.message || "Something went wrong while calling the AI interviewer.";
  } finally {
    state.isLoading = false;
    render();
  }
}

async function handleStartInterview() {
  if (state.isLoading || state.messages.length > 0) {
    return;
  }
  await requestAssistantReply();
}

async function handleSendMessage(event) {
  event.preventDefault();
  if (state.isLoading) {
    return;
  }

  const text = elements.messageInput.value.trim();
  if (!text) {
    return;
  }

  state.messages.push({ role: "user", text });
  saveMessages(state.messages);

  elements.messageInput.value = "";
  saveDraft("");
  resizeTextarea();

  await requestAssistantReply();
}

function handleRetry() {
  if (state.isLoading) {
    return;
  }
  requestAssistantReply();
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
  state.messages = [];
  state.lastError = null;
  saveMessages([]);
  elements.messageInput.value = "";
  saveDraft("");
  resizeTextarea();
  elements.confirmResetBar.hidden = true;
  render();
}

function init() {
  elements.messageInput.value = loadDraft();
  resizeTextarea();

  // If the user refreshed after a failed send (last saved turn is from user),
  // prompt them with a retry notice without calling the AI automatically on load.
  const lastMessage = state.messages[state.messages.length - 1];
  if (lastMessage && lastMessage.role === "user") {
    state.lastError =
      "Your last answer did not receive an AI reply yet. Tap Retry to ask again.";
  }

  elements.startBtn.addEventListener("click", handleStartInterview);
  elements.chatForm.addEventListener("submit", handleSendMessage);
  elements.retryBtn.addEventListener("click", handleRetry);
  elements.dismissErrorBtn.addEventListener("click", () => {
    state.lastError = null;
    render();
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
    if (event.key === "Escape" && !elements.confirmResetBar.hidden) {
      closeResetConfirmation();
    }
  });

  render();
}

init();
