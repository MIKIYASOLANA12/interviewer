Build version 1 of an AI interview website in this repo.

- Use a Cloudflare Worker with static assets, plain HTML, CSS and
  JavaScript. No frameworks.
- One chat page, easy to use on a phone and a computer.
- The page sends the conversation to the Worker. The Worker calls the
  Gemini API, using interviewer-prompt.md as the system instruction.
- Read the key from GEMINI_API_KEY in .dev.vars. Never put the key in
  browser code.
- Put the model name in one setting, GEMINI_MODEL, default
  gemini-3.5-flash-lite.
- Add .dev.vars and node_modules to .gitignore before anything else.
- Show a clear error message if the AI request fails.
- No database, photo upload or login yet.
- First show me your plan and wait. After building, tell me how to run
  it on my computer.