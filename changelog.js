// CHANGELOG — the ONE source of truth for "What's new" content, loaded as a
// plain script before sidepanel.js. Data-only: the feature tour renders one
// slide per highlight; the All-Settings view's About section lists them all.
//
// To ship a new release note: add an entry at the TOP (newest first) — no UI
// edits needed. `icon` is a SUGG_ICONS name (code/braces/search/check/image;
// unknown → sparkle). `version: ""` falls back to the manifest version.
const CHANGELOG = [
  {
    version: "", // blank = manifest version
    highlights: [
      {
        icon: "braces",
        title: "One panel, every model",
        body: "Claude, GPT, Gemini, and DeepSeek all live in the dropdown — switch any time, or pick Smart Select and the panel routes each question to the right model by how hard it looks."
      },
      {
        icon: "search",
        title: "Quick actions that fit the page",
        body: "Open the panel on a GitHub PR and it offers Review for bugs, Suggest tests, Explain the diff… On a stack trace: Diagnose it, Find the root cause. One tap, tuned to whatever you highlighted."
      },
      {
        icon: "image",
        title: "Snip anything on screen",
        body: "Hit the crop button, drag a box around an error dialog or a chart, and ask about it — the shot goes straight to a vision model. Pasting an image works too."
      },
      {
        icon: "check",
        title: "See your token usage",
        body: "Every answer now shows the tokens it used, and All settings → Usage breaks it down per model for today, this month, and this year — so there are no surprises on your own API bill."
      },
      {
        icon: "check",
        title: "Your keys never leave your machine",
        body: "API keys are encrypted on disk and only ever decrypted inside the extension's background worker — never handed to a web page, written to a log, or sent anywhere but the provider you picked."
      }
    ],
    cta: { label: "Got it", insert: "" }
  },
  {
    version: "0.3.0", // previous release — explicit so About doesn't render two identical version pills
    highlights: [
      {
        icon: "image",
        title: "Just ask for an image",
        body: "No command needed — type “draw a watercolor fox at dawn” and the picture lands right in the chat. Uses DALL·E 3 or Imagen, whichever key you've added. (/image still works too.)"
      },
      {
        icon: "code",
        title: "Slash commands",
        body: "Type / in the composer for quick actions — capture part of the page, jump to your snippets, clear the chat, or call /image explicitly."
      },
      {
        icon: "check",
        title: "Pinned snippets",
        body: "Pin up to six saved highlights so the ones you reach for stay at the top of the list."
      },
      {
        icon: "search",
        title: "Smarter answers",
        body: "Replies now adapt to where you are — code review on GitHub PRs, root-cause analysis on stack traces — plus the task, stack, and tone you pick below the composer."
      }
    ],
    cta: { label: "Try it now", insert: "/" }
  }
];
