// sidepanel.js — Dev Companion panel controller.
//
//   • Theme (dark default / light), persisted to localStorage (no FOUC).
//   • Settings: four provider API keys -> chrome.storage.local.
//   • Custom dropdowns (model + 3 task selectors) -> ANALYZE payload.
//   • Streaming over the persistent AI_STREAM port; typed ERROR -> error cards.
//   • Connectivity monitor (navigator.onLine + online/offline events).
//   • Voice: dictation (SpeechRecognition, with an explicit mic-permission
//     prompt) + read-aloud (speechSynthesis).
//
// SECURITY: model output is rendered via createElement + textContent (never
// innerHTML), so a hostile page/response cannot inject markup.

// ---- Theme applied ASAP (before first paint) to avoid a flash --------------
// Single source of truth: the data-theme attribute on <html> always holds exactly
// ONE explicit value ("dark", "light", or "mono") — never absent, never both — so the
// palettes can't co-exist. Default is DARK when nothing is saved yet. "mono" is the
// black-and-white skin; BASE_THEME_KEY remembers the dark/light base to revert to.
const THEME_KEY = "companion-theme"; // localStorage — FOUC-free first paint
const BASE_THEME_KEY = "companion-base-theme"; // localStorage — dark/light to restore when mono turns off
const THEME_SYNC_KEY = "ui_theme"; // chrome.storage.sync — cross-device theme
const THEMES = new Set(["dark", "light", "mono"]);
(function () {
  let t = "dark"; // first-run default
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light" || saved === "mono") t = saved;
  } catch (_) {}
  document.documentElement.dataset.theme = t; // explicit, mutually-exclusive
})();

const els = {
  thread: byId("thread"),
  empty: byId("empty"),
  brand: byId("brand"), // clickable header logo → back to chat

  themeBtn: byId("themeBtn"),
  clearBtn: byId("clearBtn"),
  settingsBtn: byId("settingsBtn"),
  settings: byId("settings"),
  closeSettings: byId("closeSettings"),
  themeSwitch: byId("themeSwitch"),
  saveSettings: byId("saveSettings"),
  saveStatus: byId("saveStatus"),
  sideSwitch: byId("sideSwitch"),
  sideHint: byId("sideHint"),
  config: byId("config"),
  composer: byId("composer"),
  chip: byId("chip"),
  chipMode: byId("chipMode"),
  chipText: byId("chipText"),
  chipExpand: byId("chipExpand"),
  chipFull: byId("chipFull"),
  chipClear: byId("chipClear"),
  hint: byId("hint"),
  micBtn: byId("micBtn"),
  prompt: byId("prompt"),
  sendBtn: byId("sendBtn"),
  imageTray: byId("imageTray"),
  pasteTray: byId("pasteTray"), // SMART PASTE: staged large-text chips
  scrollLatest: byId("scrollLatest"),
  backToTop: byId("backToTop"),
  confirmDialog: byId("confirmDialog"),
  confirmTitle: byId("confirmTitle"),
  confirmSub: byId("confirmSub"),
  confirmCancel: byId("confirmCancel"),
  confirmDelete: byId("confirmDelete"),
  micPrompt: byId("micPrompt"),
  micAllowAlways: byId("micAllowAlways"),
  micAllowOnce: byId("micAllowOnce"),
  micDeny: byId("micDeny"),
  changeShortcut: byId("changeShortcut"),
  openFullSettings: byId("openFullSettings"), // SETTINGS-SPLIT: dialog row → the full-panel settings VIEW
  settingsView: byId("settingsView"), // SETTINGS-VIEW: all settings, inside the panel (like snippets)
  closeSettingsView: byId("closeSettingsView"), // × → back to the chat (state/scroll untouched)
  fullThemeSwitch: byId("fullThemeSwitch"),
  fullMonoSwitch: byId("fullMonoSwitch"), // MONO: black-and-white skin toggle (full settings only)
  fullSideSwitch: byId("fullSideSwitch"),
  fullChangeShortcut: byId("fullChangeShortcut"),
  fullGoogleSignIn: byId("fullGoogleSignIn"),
  fullGoogleBtnLabel: byId("fullGoogleBtnLabel"),
  fullGoogleStatus: byId("fullGoogleStatus"),
  gmailConnectRow: byId("gmailConnectRow"), // SUPPORT: Gmail-permission control
  grantGmail: byId("grantGmail"),
  grantGmailLabel: byId("grantGmailLabel"),
  grantGmailStatus: byId("grantGmailStatus"),
  appsSwitch: byId("appsSwitch"), // CONNECTIONS: master toggle for app actions (tool use)
  appsList: byId("appsList"),
  appsNote: byId("appsNote"),
  fullSaveSettings: byId("fullSaveSettings"),
  fullSaveStatus: byId("fullSaveStatus"),
  supportText: byId("supportText"), // support form (lives in the settings view)
  supportTextLabel: byId("supportTextLabel"), // heading above the box — reflects the picked topic chip
  supportEmail: byId("supportEmail"),
  sendSupport: byId("sendSupport"),
  sendSupportLabel: byId("sendSupportLabel"), // label span — the icon + spinner live beside it
  supportStatus: byId("supportStatus"),
  supportCount: byId("supportCount"),
  supportTopics: byId("supportTopics"), // Bug / Idea / Question chips
  usageList: byId("usageList"),   // All-Settings → Usage: per-provider token rows
  usageEmpty: byId("usageEmpty"), // "no usage yet" hint
  shortcutKeys: byId("shortcutKeys"),         // keycap chips (settings dialog)
  fullShortcutKeys: byId("fullShortcutKeys"), // keycap chips (all-settings view)
  aboutVersion: byId("aboutVersion"),
  changelogList: byId("changelogList"),
  replayTour: byId("replayTour"),
  companionPreviewBtn: byId("companionPreviewBtn"), // COMPANION PREVIEW: opens the 3D intro overlay
  snippetsBtn: byId("snippetsBtn"),
  snippetCount: byId("snippetCount"),
  snippets: byId("snippets"),
  snippetList: byId("snippetList"),
  snippetsEmpty: byId("snippetsEmpty"),
  clearSnippets: byId("clearSnippets"),
  pinnedSection: byId("pinnedSection"), // Feature 2: Pinned subsection container
  pinnedList: byId("pinnedList"),
  pinnedCount: byId("pinnedCount"),
  toast: byId("toast"), // UI-POLISH: the one shared transient-notice toast
  captureBtn: byId("captureBtn"),
  capture: byId("capture"),
  captureImg: byId("captureImg"),
  captureDiscard: byId("captureDiscard"),
  capturePrompt: byId("capturePrompt"),
  captureSend: byId("captureSend"),
  onboarding: byId("onboarding"),
  onboardKey: byId("onboardKey"),
  onboardSave: byId("onboardSave"),
  onboardSkip: byId("onboardSkip"),
  onboardError: byId("onboardError"),
  onboardMore: byId("onboardMore"),
  onboardExtra: byId("onboardExtra"),
  onboardOpenai: byId("onboardOpenai"),
  onboardGemini: byId("onboardGemini"),
  onboardDeepseek: byId("onboardDeepseek"),
  onboardGoogleSignIn: byId("onboardGoogleSignIn"), // GOOGLE-SIGNIN: onboarding OAuth option
  onboardGoogleLabel: byId("onboardGoogleLabel"),
  googleSignIn: byId("googleSignIn"),
  googleBtnLabel: byId("googleBtnLabel"),
  googleStatus: byId("googleStatus"),
  appShell: byId("appShell"),
  retryBanner: byId("retryBanner"),
  retryText: byId("retryText"),
  retryCancel: byId("retryCancel"),
  changelogModal: byId("changelogModal"), // CHANGELOG: the "What's new" feature tour
  closeChangelog: byId("closeChangelog"),
  changelogVersion: byId("changelogVersion"),
  changelogSlide: byId("changelogSlide"),
  changelogBack: byId("changelogBack"),
  changelogDots: byId("changelogDots"),
  changelogNext: byId("changelogNext")
};

const MAX_AUTO_RETRY = 3; // panel-level auto-retries on a network drop
const NETWORK_RETRY_CODES = new Set(["OFFLINE", "SERVER"]); // transient → worth retrying
let autoRetryCount = 0;
let retryTimer = null;

const KEY_FIELDS = ["key_anthropic", "key_openai", "key_gemini", "key_deepseek"];
const UI_KEYS = { model: "ui_model", task: "ui_task", stack: "ui_stack", tone: "ui_tone" };
const PANEL_SIDE_KEY = "ui_panel_side";
const CHAT_KEY = "chat_log"; // chrome.storage.local — the conversation, persisted across exits
const CHAT_SCROLL_KEY = "chat_scroll"; // chrome.storage.session — remembers scroll position across panel close
let scrollSaveTimer = null;
let draftSaveTimer = null; // PERF (#2): debounce the un-sent-draft backup (was once per keystroke)
const MAX_CHAT = 200; // cap stored turns (keeps storage bounded incl. snip images)

// Feature 2: pinned snippets. Defined HERE (before init() runs) because PINNED_KEY is read
// in init()'s synchronous storage.get prefix — declaring it lower would hit the TDZ.
const PINNED_KEY = "pinned_snippets"; // chrome.storage.local — survives panel close / reload
const MAX_PINNED = 6;                 // hard cap, enforced at the data layer
let pinnedSnippets = [];              // SINGLE SOURCE OF TRUTH: [{ id, label, text, createdAt }]
let lastSnippetList = [];             // most recent live snippet list — for re-render after pin/unpin

// In-memory mirror of the persisted conversation. Each record is one of:
//   { role:"user", text }              · { role:"user", image:dataUrl, text }
//   { role:"assistant", text }         (text = the raw markdown the model returned)
let chatLog = [];
// Bumped whenever the chat is structurally reset/restructured (clear, edit-resend
// truncate). Async one-shots (image gen) capture it before their await and bail on
// recording if it changed — otherwise a result resolving after a clear/truncate
// writes an orphan record into a chatLog it no longer belongs to. The streaming
// path has its own guard (stopAnalysis nulls currentAssistant); this covers the rest.
let chatEpoch = 0;

const MODE_LABELS = {
  "github-pr": "GitHub PR",
  "github-code": "GitHub Code",
  logs: "Logs",
  ticket: "Ticket",
  generic: "General"
};

// Dropdown option sources.
const MODELS = [
  // Auto Mode — the worker picks provider (by saved key) + model (by complexity).
  // Selecting it persists like any model via the dropdown → chrome.storage.local.
  {
    label: "Smart",
    options: [["auto:auto", "Auto — Smart Select", "Auto"]]
  },
  {
    label: "Anthropic",
    options: [
      // Fable 5 — Anthropic's most capable model, PREMIUM-priced (above Opus tier). Selectable
      // as a deliberate opt-in; Opus 4.8 stays the default and Auto (Smart Select) never routes
      // to Fable (selectOptimalModel only picks Opus/Haiku). buildBody sends its API shape:
      // adaptive thinking + display:"summarized" + effort — same as Opus, minus the retired flag.
      ["anthropic:claude-fable-5", "Claude Fable 5", "Fable 5"],
      ["anthropic:claude-opus-4-8", "Claude Opus 4.8", "Opus 4.8"],
      ["anthropic:claude-sonnet-4-6", "Claude Sonnet 4.6", "Sonnet 4.6"],
      ["anthropic:claude-haiku-4-5", "Claude Haiku 4.5", "Haiku 4.5"]
    ]
  },
  {
    label: "OpenAI",
    options: [
      ["openai:gpt-5.5", "GPT-5.5"],
      ["openai:gpt-5.5-pro", "GPT-5.5 Pro"],
      ["openai:gpt-5.4-mini", "GPT-5.4 mini"],
      ["openai:gpt-4o", "GPT-4o"],
      ["openai:gpt-4o-mini", "GPT-4o mini"]
    ]
  },
  {
    label: "Google Gemini",
    options: [
      ["gemini:gemini-3.5-pro", "Gemini 3.5 Pro"],
      ["gemini:gemini-3.5-flash", "Gemini 3.5 Flash"],
      ["gemini:gemini-2.0-flash", "Gemini 2.0 Flash"],
      ["gemini:gemini-1.5-pro", "Gemini 1.5 Pro"]
    ]
  },
  { label: "DeepSeek", options: [["deepseek:deepseek-chat", "DeepSeek Chat", "DeepSeek"], ["deepseek:deepseek-coder", "DeepSeek Coder", "DS Coder"]] }
];
// Each option is [value, menuLabel, triggerLabel?]. The descriptive menuLabel shows in the
// dropdown; the compact triggerLabel (when present) shows on the closed selector so the narrow
// composer row reads cleanly instead of truncating ("Auto-Detect …", "Senior Engin…").
// TASK CATEGORY → a Cursor-style MODE menu (Ask / Plan / Debug / …): short labels +
// an icon per option (TASK_ICONS), rendered in the menu AND on the closed pill. The
// VALUES are the persisted prefs + worker TASK_PROMPTS keys — never rename those.
const TASKS = [
  ["explainer", "Ask"],
  ["multitask", "Multitask"], // MULTITASK: fan out multiple agents on the task, then synthesize
  ["plan", "Plan"],
  ["bug-finder", "Debug"],
  ["code-optimization", "Optimize"],
  ["architecture-review", "Architecture", "Arch"],
  ["unit-tests", "Unit Tests", "Tests"],
  ["cicd", "CI/CD"],
  ["docs", "Docs"]
];
// Inline feather-style glyphs (static, trusted SVG — same innerHTML rule as the other icons).
const TASK_ICONS = {
  explainer:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-9 8.35 8.5 8.5 0 0 1-3.4-.7L3 21l1.85-5.55A8.38 8.38 0 0 1 4 11.5a8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5z"/></svg>',
  plan:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6h11M10 12h11M10 18h11"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/></svg>',
  // MULTITASK: a small "parallel agents" glyph (three connected nodes).
  multitask:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="12" cy="18" r="2.4"/><path d="M8.4 6h7.2M7.3 7.9l3.4 8.2M16.7 7.9l-3.4 8.2"/></svg>',
  "bug-finder":
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="6" width="8" height="14" rx="4"/><path d="M19 7l-3 2M5 7l3 2M19 19l-3-2M5 19l3-2M12 20v-8M3 13h5M16 13h5M10 4l2 2 2-2"/></svg>',
  "code-optimization":
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  "architecture-review":
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  "unit-tests":
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  cicd:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
  docs:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'
};
const STACKS = [
  ["auto", "Auto-Detect Stack", "Auto"],
  ["frontend", "Frontend (React/Vue/TS)", "Frontend"],
  ["backend", "Backend (Node/Python/Go/Java)", "Backend"],
  ["systems", "Systems (C++/Rust)", "Systems"],
  ["devops", "Cloud/DevOps (Docker/AWS/K8s)", "DevOps"],
  ["database", "Database (SQL/NoSQL)", "Database"]
];
const TONES = [
  ["detailed", "Senior Engineer Detail", "Detailed"],
  ["minimal", "Ultra-Minimal Code Only", "Minimal"],
  ["tutor", "Step-by-Step Tutor", "Tutor"],
  ["uiux", "Principal UI/UX Architect", "UI/UX"],
  ["security", "Systems & Security Engineer", "Security"]
];

const CHEVRON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
// MODE CHIP: the × that clears a clearable pill (Mode) back to its default value.
const CLEAR_X_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
const CHECK_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
// WEB SEARCH: globe glyph for the "Searching the web…" activity rows (static, trusted SVG).
const GLOBE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
// MULTITASK: a single-agent glyph for the per-agent activity rows (static, trusted SVG).
const AGENT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M6 20a6 6 0 0 1 12 0"/></svg>';
const BRAND_SVG =
  '<svg viewBox="0 0 28 28" fill="none" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#D97757"/><path d="M14 3.7 Q14 14 24.3 14 Q14 14 14 24.3 Q14 14 3.7 14 Q14 14 14 3.7 Z" fill="#FAF9F5"/></svg>';
// Show/hide-password icons (inline; no external files). currentColor → theme-matched.
const EYE_OFF_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20C5 20 1 12 1 12a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
const EYE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';

let currentContext = null;
let keysLoadedOk = false; // did the worker's GET_KEYS actually return the key set at boot?
let booted = false;       // true after init settles — gates the placeholder fade (no fade on first paint)
let streamPort = null;
let streaming = false;
let currentAssistant = null;
let lastAnalyze = null;
let restoringChat = false; // true only while restoreChat() rebuilds saved bubbles → scroll instantly, not smoothly
let recognition = null;
let micStream = null; // live getUserMedia stream HELD open during dictation → keeps mic permission active
let wantRecording = false;
let micGranted = false;
let micChoice = null; // persisted mic-permission choice: "always" | null
let dictationText = "";
let restartTimes = [];
let voiceFbTimer = null;
let speaking = null;
const dd = {}; // custom dropdown instances
let openDropdown = null;
let capturing = false;
let captureData = null; // { dataUrl, mediaType, data } for a pending visual capture
let pendingImages = []; // pasted images staged for the next send: [{ id, dataUrl, mediaType, data }]
let imgSeq = 0; // monotonic id per staged image — lets the tray animate only NEW thumbs
const animatedThumbs = new Set(); // ids of thumbs whose entry animation has already played
let pendingPastes = []; // SMART PASTE: large text pastes staged as chips: [{ id, text }]
let pasteSeq = 0;       // monotonic id per staged paste
// Full pasted text per sent user bubble, OFF-DOM (the chip only previews ~600 chars). Lets
// edit-&-resend recover the complete paste without bloating the DOM. GC's with the node.
const fullPasteByMsg = new WeakMap();

init();

async function init() {
  const PREF_KEYS = [...Object.values(UI_KEYS), PANEL_SIDE_KEY];
  // Keys + chat history + mic choice stay LOCAL (secrets/large data must not leave
  // the device); small preferences live in storage.SYNC so they follow the account.
  const [stored, synced, omni, keyRes] = await Promise.all([
    chrome.storage.local
      .get([...PREF_KEYS, CHAT_KEY, PINNED_KEY, "gemini_oauth", "mic_permission", "changelog_seen"])
      .catch(() => ({})),
    chrome.storage.sync.get([...PREF_KEYS, THEME_SYNC_KEY]).catch(() => ({})),
    chrome.storage.session.get(["pendingOmniboxPrompt", "activePromptDraft"]).catch(() => ({})),
    chrome.runtime.sendMessage({ type: "GET_KEYS" }).catch(() => null) // SEC: keys decrypted by the worker
  ]);
  keysLoadedOk = !!(keyRes && keyRes.ok); // distinguish "genuinely no keys" from "load failed"
  const keys = (keyRes && keyRes.keys) || {}; // panel never reads key ciphertext directly

  // Omnibox prompt (if any) is consumed once. Reading it now lets us SKIP the scroll
  // restore below, so the auto-run response isn't scrolled out of view.
  const omniPrompt = omni.pendingOmniboxPrompt || "";
  if (omniPrompt) chrome.storage.session.remove("pendingOmniboxPrompt").catch(() => {});
  const draft = omni.activePromptDraft || ""; // un-sent typing recovered after a panel close

  // Prefer the synced value; fall back to any legacy local value and migrate it up
  // (batched into ONE sync write rather than one per key).
  const prefs = {};
  const migrated = {};
  for (const k of PREF_KEYS) {
    prefs[k] = synced[k] ?? stored[k];
    if (synced[k] === undefined && stored[k] !== undefined) migrated[k] = stored[k];
  }
  if (Object.keys(migrated).length) chrome.storage.sync.set(migrated).catch(() => {});

  micChoice = stored.mic_permission || null; // skip the mic popup if "always" was chosen
  for (const f of KEY_FIELDS) {
    if (!keys[f]) continue;
    byId(f).value = keys[f]; // decrypted values from the worker
    byId("full_" + f).value = keys[f]; // SETTINGS-VIEW: the full-panel copy too
  }
  // (the legacy anthropicApiKey slot is folded into key_anthropic by the worker's GET_KEYS)

  buildDropdowns(prefs);
  updateThemeUI();
  // Theme: localStorage drives the FOUC-free first paint; reconcile (instantly,
  // pre-transition) with the synced value set on another device.
  const syncedTheme = synced[THEME_SYNC_KEY];
  if (THEMES.has(syncedTheme) && syncedTheme !== currentTheme()) {
    setTheme(syncedTheme);
  }
  initPanelSide(prefs[PANEL_SIDE_KEY] === "left" ? "left" : "right");

  const res = await chrome.runtime.sendMessage({ type: "GET_LATEST_CONTEXT" }).catch(() => null);
  if (res?.context) setContext(res.context);

  wireEvents();
  setupTooltips(); // themed hover/focus tooltips for [data-tooltip] action buttons
  setupImageViewer(); // IMG-VIEWER: click any image → full-screen overlay
  setupSlashMenu();   // "/" command menu in the composer
  refreshEmpty(); // empty-state greeting + cards, tuned to any restored selection (removed once the chat starts)
  setupPasswordToggles();
  setupKeyValidation(); // inline API-key validation in settings
  setupVoice();
  restoreSupportDraft(); // unsent support report + remembered reply email
  // PERF: shortcut keycap chips are rendered on demand by openSettings() + setSettingsView()
  // (the only two surfaces that show them, both hidden at boot) — so the boot-time
  // refreshShortcutUI() was a redundant chrome.commands.getAll() round-trip. Removed; the
  // on-open refreshes cover every path the chips are seen. (No observable change.)
  pinnedSnippets = Array.isArray(stored[PINNED_KEY]) ? stored[PINNED_KEY] : []; // Feature 2: restore pins
  loadSnippets();
  restoreChat(stored[CHAT_KEY]).then(() => {
    if (!omniPrompt) restoreScrollPosition(); // skip restore when an omnibox prompt is auto-running
  });
  setOffline(!navigator.onLine);
  requestAnimationFrame(() => { document.body.classList.add("theme-ready"); booted = true; }); // booted → placeholder fades enabled

  // First-run onboarding: if NO provider key (incl. the legacy slot) is stored,
  // block the panel with the welcome modal until a key is saved or skipped.
  const hasAnyKey = KEY_FIELDS.some((f) => keys[f]) || !!stored.gemini_oauth;
  if (!hasAnyKey) openOnboarding();

  // CHANGELOG: surface the feature tour once after an update (never over onboarding).
  maybeShowWhatsNew(stored.changelog_seen, hasAnyKey);

  // OMNIBOX: the prompt typed via the address bar ("ai <prompt>") was read + cleared
  // up-front — inject it and auto-run (if a key exists). The scroll restore was
  // skipped above so the streamed response stays in view.
  if (omniPrompt) {
    els.prompt.value = omniPrompt;
    autoGrow();
    updateSendEnabled();
    if (hasAnyKey) onSend(); // auto-trigger the AI fetch routine
  } else if (draft) {
    // Draft recovery: the panel closed mid-typing — restore the exact un-sent text.
    els.prompt.value = draft;
    autoGrow();
    updateSendEnabled();
    if (hasAnyKey) {
      // Drop the cursor at the end so the user resumes where they left off (skipped
      // during onboarding so we don't steal focus from the welcome modal).
      requestAnimationFrame(() => {
        els.prompt.focus();
        const end = els.prompt.value.length;
        els.prompt.setSelectionRange(end, end);
      });
    }
  }
}

function wireEvents() {
  // Clicking the Companion logo returns to the chat from the snippets view (or any non-chat state).
  els.brand.addEventListener("click", goToChat);
  els.brand.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goToChat(); }
  });

  // Header theme button: in mono it exits back to the dark/light base (a meaningful action,
  // not a dead control); otherwise it toggles dark/light as before.
  els.themeBtn.addEventListener("click", () => (isMono() ? toggleMono() : toggleTheme()));
  els.themeSwitch.addEventListener("click", toggleTheme);
  els.sideSwitch.addEventListener("click", togglePanelSide);
  els.clearBtn.addEventListener("click", confirmClearChat);

  els.settingsBtn.addEventListener("click", openSettings);
  els.closeSettings.addEventListener("click", closeSettings);
  els.settings.addEventListener("click", (e) => {
    if (e.target === els.settings) closeSettings(); // backdrop click
  });
  els.saveSettings.addEventListener("click", saveSettings);
  els.googleSignIn.addEventListener("click", onGoogleButton);
  // Route to Chrome's native shortcut config (the only place a hotkey can be rebound).
  els.changeShortcut.addEventListener("click", () =>
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" }).catch(() => {})
  );

  els.retryCancel.addEventListener("click", cancelAutoRetry);
  // Reconcile the dim on ANY modal close path — button, Esc, or backdrop click —
  // since native <dialog> fires "close" for all of them. STACK: the check is
  // shared with closeDialog, so a close beneath a still-open dialog keeps the dim.
  [els.settings, els.confirmDialog, els.onboarding, els.micPrompt, els.changelogModal].forEach((d) => {
    d.addEventListener("close", () => setContentDimmed(anyDialogShowing()));
    // UI-POLISH: Esc closes natively in one frame — intercept and run the same
    // eased dismissal every other close path uses.
    d.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeDialog(d);
    });
  });

  // SETTINGS-SPLIT: "All settings" → the full-panel settings VIEW — inside the
  // extension (replaces the chat area like snippets), never a separate tab.
  els.openFullSettings.addEventListener("click", () => {
    closeSettings();
    setSettingsView(true);
  });

  // SETTINGS-VIEW: × at the top right exits back to the chat (the thread is only
  // hidden-toggled while the view is up, so the conversation and its scroll
  // position are exactly where the user left them — same mechanics as snippets).
  els.closeSettingsView.addEventListener("click", () => setSettingsView(false));

  // SETTINGS-VIEW: the full-panel controls mirror the dialog's — same handlers,
  // so both stay in sync (updateThemeUI / togglePanelSide / setGoogleUI write both).
  els.fullThemeSwitch.addEventListener("click", toggleTheme);
  els.fullMonoSwitch.addEventListener("click", toggleMono); // MONO: black-and-white skin
  els.fullSideSwitch.addEventListener("click", togglePanelSide);
  els.fullChangeShortcut.addEventListener("click", () =>
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" }).catch(() => {})
  );
  els.fullSaveSettings.addEventListener("click", () => saveKeys(FULL_KEY_FIELDS, els.fullSaveStatus));
  els.fullGoogleSignIn.addEventListener("click", onGoogleButton);
  els.sendSupport.addEventListener("click", submitSupport);
  els.grantGmail.addEventListener("click", onGrantGmail); // SUPPORT: explicit Gmail consent
  els.appsSwitch.addEventListener("click", onToggleApps); // CONNECTIONS: enable/disable app actions
  els.supportText.addEventListener("input", () => { updateSupportCount(); saveSupportDraft(); });
  els.supportEmail.addEventListener("input", () => { clearSupportError(); saveSupportDraft(); });
  // Topic chips: single-select toggle (click the active one to deselect).
  els.supportTopics.addEventListener("click", (e) => {
    const chip = e.target.closest(".topic-chip");
    if (!chip) return;
    setSupportTopic(chip.dataset.topic === supportTopic ? "" : chip.dataset.topic);
    saveSupportDraft();
  });
  // Half-written reports survive a panel close (same idea as the composer draft).
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveSupportDraft(true);
  });
  // Usage range tabs (All-Settings → Usage): Today / Month / Year.
  for (const tab of document.querySelectorAll(".usage-tab")) {
    tab.addEventListener("click", () => setUsageRange(tab.dataset.range));
  }
  els.replayTour.addEventListener("click", openChangelogDialog);
  els.companionPreviewBtn.addEventListener("click", openCompanionPreview); // COMPANION PREVIEW

  // CHANGELOG: the "What's new" feature tour. Esc is covered by the shared
  // close/cancel block above (changelogModal is in that list); ×/backdrop here.
  els.closeChangelog.addEventListener("click", () => closeDialog(els.changelogModal));
  els.changelogModal.addEventListener("click", (e) => {
    if (e.target === els.changelogModal) closeDialog(els.changelogModal); // backdrop click
  });
  els.changelogBack.addEventListener("click", () => tourStep(-1));
  els.changelogNext.addEventListener("click", onTourNext);

  els.onboardSave.addEventListener("click", saveOnboarding);
  els.onboardSkip.addEventListener("click", closeOnboarding);
  els.onboardGoogleSignIn.addEventListener("click", onOnboardGoogle); // GOOGLE-SIGNIN
  els.onboardKey.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveOnboarding();
    }
  });
  // Re-arm the inline error as the user types.
  els.onboardKey.addEventListener("input", () => {
    els.onboardError.hidden = true;
  });
  // "Show more models" reveals the other provider key fields.
  els.onboardMore.addEventListener("click", () => {
    const show = els.onboardExtra.hidden;
    els.onboardExtra.hidden = !show;
    els.onboardMore.setAttribute("aria-expanded", show ? "true" : "false");
    els.onboardMore.textContent = show ? "Show fewer models ▴" : "Show more models ▾";
  });
  // Enter submits + typing clears the error from any onboarding key field.
  [els.onboardOpenai, els.onboardGemini, els.onboardDeepseek].forEach((inp) => {
    inp.addEventListener("input", () => (els.onboardError.hidden = true));
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveOnboarding();
      }
    });
  });

  els.confirmCancel.addEventListener("click", closeConfirm);
  els.confirmDelete.addEventListener("click", () => {
    const action = confirmAction; // capture before closeConfirm clears it
    closeConfirm();
    if (action) action();
  });
  els.confirmDialog.addEventListener("click", (e) => {
    if (e.target === els.confirmDialog) closeConfirm(); // backdrop click cancels
  });

  els.chipClear.addEventListener("click", () => {
    currentContext = null;
    els.chip.hidden = true;
    collapseChip();
    updateSendEnabled();
    updatePlaceholder(); // selection cleared → cross-fade back to "Ask anything"
    refreshEmpty(); // selection gone → revert the empty-state to the generic discovery cards
  });
  els.chipExpand.addEventListener("click", toggleChipExpand);

  els.composer.addEventListener("submit", (e) => {
    e.preventDefault();
    onSend();
  });
  els.prompt.addEventListener("input", () => {
    autoGrow();
    updateSendEnabled();
    saveDraftDebounced(); // PERF (#2): debounced session write (was once per keystroke)
    updateSlashMenu();    // "/" command menu open/filter/close
  });
  els.prompt.addEventListener("paste", onPaste);
  els.prompt.addEventListener("focus", warmConnection); // PERF: warm the provider connection as composing begins
  els.prompt.addEventListener("keydown", (e) => {
    // The slash-command menu takes over the arrow / Enter / Tab / Esc keys while it's open.
    if (slashOpen) {
      if (e.key === "ArrowDown") { e.preventDefault(); moveSlashActive(1); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); moveSlashActive(-1); return; }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        if (slashItems[slashActive]) selectSlash(slashItems[slashActive].cmd);
        return;
      }
      if (e.key === "Escape") { e.preventDefault(); closeSlashMenu(); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (streaming) return; // Enter must NOT cancel an in-progress response (use the stop button)
      onSend();
    }
  });

  // Close an open dropdown when clicking anywhere outside it.
  document.addEventListener("click", (e) => {
    if (openDropdown && !openDropdown.el.contains(e.target)) openDropdown.close();
  });

  els.thread.addEventListener("scroll", updateScrollButtons, { passive: true });
  els.thread.addEventListener("scroll", saveScrollPosition, { passive: true });
  // Flush the scroll spot immediately when the panel is hidden/closed (the debounce
  // may not fire before teardown).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      clearTimeout(scrollSaveTimer);
      chrome.storage.session.set({ [CHAT_SCROLL_KEY]: snapshotScroll() }).catch(() => {});
      clearTimeout(draftSaveTimer); // flush the pending draft NOW — unload may beat the 300ms debounce
      chrome.storage.session.set({ activePromptDraft: els.prompt.value }).catch(() => {});
    }
  });
  els.scrollLatest.addEventListener("click", () => {
    scrollThread();
    hideScrollNav(); // jumping to latest → drop the affordance right away
  });
  // ANIM: hovering the arrow pauses the idle auto-hide so it stays put long enough to click.
  [els.scrollLatest, els.backToTop].forEach((b) => {
    b.addEventListener("mouseenter", () => clearTimeout(navIdleTimer));
    b.addEventListener("mouseleave", () => {
      if (navDir !== "none") { clearTimeout(navIdleTimer); navIdleTimer = setTimeout(hideScrollNav, SCROLL_IDLE_HIDE); }
    });
  });
  // Up arrow: glide the thread back to the absolute top (reduced-motion → instant),
  // then dismiss the affordance immediately — symmetric with the down arrow below.
  els.backToTop.addEventListener("click", () => {
    els.thread.scrollTo({ top: 0, behavior: scrollBehavior() });
    hideScrollNav(); // jumping to top → drop the affordance right away
  });

  window.addEventListener("online", () => setOffline(false));
  window.addEventListener("offline", () => setOffline(true));

  els.snippetsBtn.addEventListener("click", toggleSnippetsView);
  els.clearSnippets.addEventListener("click", () =>
    openConfirm("Are you sure you want to clear all snippets?", "This removes every saved snippet.", clearAllSnippets)
  );

  els.captureBtn.addEventListener("click", startCapture);
  els.captureDiscard.addEventListener("click", discardCapture);
  els.captureSend.addEventListener("click", submitCapture);
  els.capturePrompt.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitCapture();
    }
  });

  // Escape while a capture is armed — the panel usually holds focus at this point,
  // so cancel here and route a teardown to the in-page overlay through the worker.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && capturing) {
      e.preventDefault();
      chrome.runtime.sendMessage({ type: "SNIP_ABORT" }).catch(() => {});
      setCapturing(false);
    }
  });

  chrome.runtime.onMessage.addListener((msg, sender) => {
    // SEC-FIX: REQUIRE the sender to be our own extension — the previous check let
    // a message with a missing sender.id fall through. Each payload is also
    // shape-checked before use.
    if (!sender || sender.id !== chrome.runtime.id) return;
    // SEC-FIX: only the WORKER drives the panel. Content scripts share our runtime
    // id but run inside web pages (sender.tab is set for them); a compromised one
    // could otherwise spoof CONTEXT_UPDATE / SNIPPETS_UPDATE / SNIP_RESULT. The
    // overlay's direct SNIP_CANCEL is covered — the worker re-broadcasts it.
    if (sender.tab) return;
    if (!msg || typeof msg.type !== "string") return;
    if (msg.type === "CONTEXT_UPDATE") setContext(msg.payload);
    if (msg.type === "SNIPPETS_UPDATE") renderSnippets(Array.isArray(msg.snippets) ? msg.snippets : []);
    if (msg.type === "SNIP_RESULT") {
      // SEC-FIX: the screenshot must be a data:image URL and the geometry numeric —
      // these feed <img src> and canvas math in cropCapture.
      const okShape =
        typeof msg.fullDataUrl === "string" &&
        msg.fullDataUrl.startsWith("data:image/") &&
        msg.rect && msg.view &&
        [msg.rect.x, msg.rect.y, msg.rect.w, msg.rect.h, msg.view.w, msg.view.h].every(Number.isFinite);
      if (okShape) onSnipResult(msg);
      else setCapturing(false);
    }
    if (msg.type === "SNIP_CANCEL") setCapturing(false);
    if (msg.type === "SNIP_ERROR") {
      setCapturing(false);
      snipError(typeof msg.message === "string" ? msg.message : "");
    }
  });
}

// ---- Custom dropdowns ------------------------------------------------------

function buildDropdowns(saved) {
  // Validate the saved model against the current list — a stale/renamed id must
  // fall back to Claude Opus, NOT to whatever sits at MODELS[0] (now "Auto").
  const modelValues = new Set(MODELS.flatMap((g) => g.options.map((o) => o[0])));
  // A greyed-out model (4th tuple slot = disabled) is invalid for selection too — a saved id
  // for a disabled/retired option falls back to Opus, not stuck on it. No model is disabled
  // right now (Fable 5 is live again); the mechanism stays wired for any future retirement.
  const disabledModels = new Set(MODELS.flatMap((g) => g.options.filter((o) => o[3]).map((o) => o[0])));
  const savedRaw = saved[UI_KEYS.model];
  const savedModel = modelValues.has(savedRaw) && !disabledModels.has(savedRaw) ? savedRaw : "anthropic:claude-opus-4-8";
  dd.model = createDropdown("model", MODELS, savedModel, (v) => persistUI(UI_KEYS.model, v), { tooltip: "Model" });
  dd.task = createDropdown("task", TASKS, saved[UI_KEYS.task] || "explainer", (v) => persistUI(UI_KEYS.task, v), { icons: TASK_ICONS, tooltip: "Mode", clearable: true, clearTo: "explainer" });
  dd.stack = createDropdown("stack", STACKS, saved[UI_KEYS.stack] || "auto", (v) => persistUI(UI_KEYS.stack, v), { tooltip: "Tech stack" });
  dd.tone = createDropdown("tone", TONES, saved[UI_KEYS.tone] || "detailed", (v) => persistUI(UI_KEYS.tone, v), { tooltip: "Output tone" });
  // DOM order = visual order in the composer bar (mode → stack → tone → model), so
  // tab order walks the bar left-to-right. CSS pushes the model pill to the right end.
  els.config.append(dd.task.el, dd.stack.el, dd.tone.el, dd.model.el);
}

// `source` is either a flat [[value,label],...] or grouped [{label,options}].
// opts.icons: { value → trusted inline SVG } — rendered before each menu label AND on
// the closed trigger (the Cursor-style mode pill), swapped on select.
function createDropdown(name, source, initial, onChange, opts) {
  const icons = (opts && opts.icons) || null;
  const groups = Array.isArray(source[0]) ? [{ label: null, options: source }] : source;
  const flat = [];

  const wrap = el("div", "dropdown");
  wrap.dataset.name = name;

  const trigger = el("button", "dd-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  if (opts && opts.tooltip) trigger.dataset.tooltip = opts.tooltip; // themed hover tooltip names the pill
  const valueEl = el("span", "dd-value");
  const chev = el("span", "dd-chevron");
  chev.innerHTML = CHEVRON_SVG;
  const triggerIcon = icons ? el("span", "dd-trigger-icon") : null;
  // MODE CHIP: an optional × that resets the pill to its default value (opts.clearTo). It sits
  // in the trigger but stops propagation so a click clears instead of opening the menu.
  const clearBtn = opts && opts.clearable ? el("span", "dd-clear") : null;
  if (clearBtn) {
    clearBtn.innerHTML = CLEAR_X_SVG; // static trusted inline SVG
    clearBtn.setAttribute("role", "button");
    clearBtn.setAttribute("aria-label", "Reset to default");
    clearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      select((opts && opts.clearTo) || flat[0][0]);
      close();
    });
  }
  const tail = clearBtn ? [valueEl, clearBtn, chev] : [valueEl, chev];
  if (triggerIcon) trigger.append(triggerIcon, ...tail);
  else trigger.append(...tail);

  const menu = el("div", "dd-menu");
  menu.setAttribute("role", "listbox");
  menu.hidden = true;

  const optionEls = new Map();
  const disabledValues = new Set(); // retired/unavailable options — greyed, unselectable, skipped in nav
  for (const g of groups) {
    if (g.label) {
      const gl = el("div", "dd-group-label");
      gl.textContent = g.label;
      menu.appendChild(gl);
    }
    for (const [value, label, short, disabled] of g.options) {
      flat.push([value, label, short]);
      const opt = el("div", "dd-option");
      opt.setAttribute("role", "option");
      opt.dataset.value = value;
      if (icons && icons[value]) {
        const ic = el("span", "dd-option-icon");
        ic.innerHTML = icons[value]; // static trusted inline SVG
        opt.append(ic);
      }
      const lab = el("span", "dd-option-label");
      lab.textContent = label;
      opt.append(lab);
      if (disabled) {
        disabledValues.add(value);
        opt.classList.add("dd-option-disabled");
        opt.setAttribute("aria-disabled", "true");
        const tag = el("span", "dd-option-tag");
        tag.textContent = "Unavailable";
        opt.append(tag);
      } else {
        const ck = el("span", "dd-check");
        ck.innerHTML = CHECK_SVG;
        opt.append(ck);
      }
      opt.addEventListener("click", () => {
        if (disabled) return; // greyed-out → not selectable
        select(value);
        close();
        trigger.focus();
      });
      menu.appendChild(opt);
      optionEls.set(value, opt);
    }
  }

  let current = flat.some((x) => x[0] === initial) ? initial : flat[0][0];
  let activeIdx = 0;
  let leaveTimer = null; // UI-POLISH: pending exit-animation handle

  function labelFor(v) {
    const f = flat.find((x) => x[0] === v);
    return f ? f[1] : v;
  }
  // Compact label for the closed trigger (falls back to the full menu label).
  function shortFor(v) {
    const f = flat.find((x) => x[0] === v);
    return f ? f[2] || f[1] : v;
  }
  function select(v) {
    if (!optionEls.has(v) || disabledValues.has(v)) return; // never land on a greyed-out option
    if (current !== v) {
      current = v;
      if (onChange) onChange(v);
    }
    valueEl.textContent = shortFor(v);
    wrap.dataset.value = v; // MODE CHIP: drives the per-mode bubble color via CSS
    if (triggerIcon) triggerIcon.innerHTML = (icons && icons[v]) || ""; // static trusted inline SVG
    optionEls.forEach((node, val) => node.setAttribute("aria-selected", val === v ? "true" : "false"));
  }
  function setActive(i) {
    optionEls.forEach((n) => n.classList.remove("active"));
    activeIdx = (i + flat.length) % flat.length;
    const node = optionEls.get(flat[activeIdx][0]);
    if (node) {
      node.classList.add("active");
      node.scrollIntoView({ block: "nearest" });
    }
  }
  // Next selectable index in a direction, skipping disabled options (keyboard nav).
  function nextEnabled(from, dir) {
    let i = from;
    for (let n = 0; n < flat.length; n++) {
      i = (i + dir + flat.length) % flat.length;
      if (!disabledValues.has(flat[i][0])) return i;
    }
    return from;
  }
  function open() {
    // UI-POLISH: reopening during the exit animation cancels it cleanly.
    if (leaveTimer) {
      clearTimeout(leaveTimer);
      leaveTimer = null;
      menu.classList.remove("dd-leave");
      menu.hidden = true;
    }
    if (!menu.hidden) return;
    closeAllDropdowns();
    menu.hidden = false;
    wrap.classList.add("open");
    trigger.setAttribute("aria-expanded", "true");
    setActive(Math.max(0, flat.findIndex((x) => x[0] === current)));
    openDropdown = api;
  }
  function close() {
    if (menu.hidden || leaveTimer) return;
    wrap.classList.remove("open");
    trigger.setAttribute("aria-expanded", "false");
    optionEls.forEach((n) => n.classList.remove("active"));
    if (openDropdown === api) openDropdown = null;
    // UI-POLISH: graceful exit — the menu used to snap to display:none in one frame.
    // Plays dd-out (~--t-fast, pointer-events disabled), THEN hides. Reduced motion
    // keeps the old instant behavior.
    if (REDUCE_MOTION.matches) {
      menu.hidden = true;
      return;
    }
    menu.classList.add("dd-leave");
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      menu.classList.remove("dd-leave");
      menu.hidden = true;
    }, 130); // just past --t-fast (120ms)
  }

  // BUG-FIX: during the close animation the menu isn't `hidden` yet but `leaveTimer` is set, so
  // a plain `menu.hidden ? open() : close()` routes to close() — which early-returns on the
  // pending leave — and the reopen click is swallowed. Treat "leaving" as closed → reopen.
  trigger.addEventListener("click", () => ((menu.hidden || leaveTimer) ? open() : close()));
  trigger.addEventListener("keydown", (e) => {
    if (menu.hidden) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(nextEnabled(activeIdx, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(nextEnabled(activeIdx, -1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      select(flat[activeIdx][0]);
      close();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close();
    }
  });

  wrap.append(trigger, menu);
  select(current);

  const api = { el: wrap, get: () => current, set: select, close };
  return api;
}

function closeAllDropdowns() {
  if (openDropdown) openDropdown.close();
}

// ---- Theme -----------------------------------------------------------------

function currentTheme() {
  const t = document.documentElement.dataset.theme;
  return THEMES.has(t) ? t : "dark";
}
const isMono = () => currentTheme() === "mono";
// The dark/light base to fall back to when mono turns off (mono itself is dark-bg).
function baseTheme() {
  if (!isMono()) return currentTheme();
  try {
    const b = localStorage.getItem(BASE_THEME_KEY);
    if (b === "dark" || b === "light") return b;
  } catch (_) {}
  return "dark";
}
function setBase(b) {
  try { localStorage.setItem(BASE_THEME_KEY, b); } catch (_) {}
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(THEME_KEY, t); // local cache for FOUC-free first paint
  } catch (_) {}
  chrome.storage.sync.set({ [THEME_SYNC_KEY]: t }).catch(() => {}); // SYNC across devices
  updateThemeUI();
}
// Dark-mode switch: flips the dark/light BASE. While mono is on the base changes
// underneath (the switch is disabled in the UI), so this is a no-op on the visible skin.
function toggleTheme() {
  const nextBase = baseTheme() === "dark" ? "light" : "dark";
  setBase(nextBase);
  if (isMono()) updateThemeUI();
  else setTheme(nextBase);
}
// Monochrome switch: enter mono (remembering the base) or restore the base.
function toggleMono() {
  if (isMono()) {
    setTheme(baseTheme());
  } else {
    setBase(currentTheme()); // remember dark/light to come back to
    setTheme("mono");
  }
}
function updateThemeUI() {
  const mono = isMono();
  const darkOn = baseTheme() === "dark" ? "true" : "false";
  // Dark switches reflect the BASE; disabled while mono owns the palette.
  for (const sw of [els.themeSwitch, els.fullThemeSwitch]) {
    if (!sw) continue;
    sw.setAttribute("aria-checked", darkOn);
    sw.toggleAttribute("disabled", mono);
    sw.classList.toggle("is-locked", mono);
  }
  if (els.fullMonoSwitch) els.fullMonoSwitch.setAttribute("aria-checked", mono ? "true" : "false");
}

// ---- Side-panel placement --------------------------------------------------
// Chrome owns which edge the panel docks on — there is NO extension API to set
// it. We persist the user's choice and surface the one-time browser step that
// actually moves it.
function initPanelSide(side) {
  const on = side === "left" ? "true" : "false";
  els.sideSwitch.setAttribute("aria-checked", on);
  els.fullSideSwitch.setAttribute("aria-checked", on); // SETTINGS-VIEW: mirrored control
  // COMPACT: the dialog's how-to hint appears only after the user toggles (it
  // was 3 always-visible lines); the settings view carries a static hint instead.
}
function togglePanelSide() {
  const next = els.sideSwitch.getAttribute("aria-checked") === "true" ? "right" : "left";
  const on = next === "left" ? "true" : "false";
  els.sideSwitch.setAttribute("aria-checked", on);
  els.fullSideSwitch.setAttribute("aria-checked", on);
  persistUI(PANEL_SIDE_KEY, next);
  setPanelSideHint(next); // dialog-only hint (the view's is static HTML)
}
function setPanelSideHint(side) {
  const edge = side === "left" ? "left" : "right";
  els.sideHint.textContent = "";
  els.sideHint.append(
    document.createTextNode(
      `Chrome owns which edge the panel docks on — extensions can't move it. ` +
        `Put it on the ${edge}: right-click the panel's top bar → “Show on ${edge}”, or `
    )
  );
  const link = el("button", "linklike");
  link.type = "button";
  link.textContent = "open Appearance settings";
  link.addEventListener("click", openAppearanceSettings);
  els.sideHint.append(link, document.createTextNode("."));
  els.sideHint.hidden = false;
}
function openAppearanceSettings() {
  try {
    chrome.tabs.create({ url: "chrome://settings/appearance" }).catch(() => {});
  } catch (_) {}
}

// ---- Settings --------------------------------------------------------------

// Faux-3D depth: scale + blur the primary content behind any open modal.
function setContentDimmed(on) {
  els.appShell?.classList.toggle("content-dimmed", on);
}

// STACK: is any dialog still genuinely up? `[open]` without `.closing` — a dialog
// mid-exit-animation is already on its way out and shouldn't keep the shell dimmed.
function anyDialogShowing() {
  return [...document.querySelectorAll("dialog[open]")].some((d) => !d.dataset.closing);
}

// UI-POLISH: shared dialog lifecycle. Native <dialog>.close() hides in ONE frame —
// every dismissal (button, Esc, backdrop) now plays modal-out + a backdrop fade
// first, then really closes. Opening cancels an in-flight dismissal so a rapid
// close→reopen can't eat the dialog. Reduced motion closes instantly. The 200ms
// timer mirrors --t-base in styles.css.
const MODAL_OUT_MS = 200;
function openDialog(d) {
  if (d.dataset.closing) { // reopening mid-dismissal — cancel the pending close
    clearTimeout(d._closeTimer);
    delete d.dataset.closing;
    d.classList.remove("closing");
  }
  if (!d.open) {
    try {
      d.showModal();
    } catch (_) {
      d.setAttribute("open", "");
    }
  }
  setContentDimmed(true);
  hideScrollNav(); // ANIM: .content-dimmed transforms .app-shell, which re-bases the fixed arrow — hide it
}
function closeDialog(d) {
  if (!d.open) {
    d.removeAttribute("open");
    return;
  }
  if (d.dataset.closing) return; // already animating out
  if (REDUCE_MOTION.matches) {
    try { d.close(); } catch (_) { d.removeAttribute("open"); }
    setContentDimmed(anyDialogShowing()); // STACK: keep the dim while another dialog is still up
    return;
  }
  d.dataset.closing = "1";
  d.classList.add("closing");
  // STACK-aware un-dim (in parallel with this dialog's exit): a dialog closing
  // ABOVE another — the what's-new tour or anything future over Settings — must
  // leave the shell dimmed for the one still open. Previously each stacked
  // dialog hand-re-dimmed after this line; the check now lives in ONE place.
  setContentDimmed(anyDialogShowing());
  d._closeTimer = setTimeout(() => {
    d.classList.remove("closing");
    delete d.dataset.closing;
    try { d.close(); } catch (_) { d.removeAttribute("open"); }
  }, MODAL_OUT_MS);
}

function openSettings() {
  openDialog(els.settings);
  refreshGoogleStatus(); // reflect current Google sign-in state each time
  refreshShortcutUI();   // the user may have just rebound it in chrome://extensions/shortcuts
}

// ---- Open-panel shortcut (chrome.commands) ----------------------------------
// The binding lives in Chrome (its shortcuts page is the only place it can be
// rebound), so both settings rows just REFLECT it: keycap chips when bound,
// "Not set" otherwise. Refreshed at boot and whenever settings opens.
async function refreshShortcutUI() {
  let combo = "";
  try {
    const cmds = await chrome.commands.getAll();
    const cmd = cmds.find((c) => c.name === "open_side_panel");
    combo = (cmd && cmd.shortcut) || "";
  } catch (_) { /* leave unset */ }
  for (const box of [els.shortcutKeys, els.fullShortcutKeys]) {
    box.replaceChildren();
    if (!combo) {
      const s = document.createElement("span");
      s.className = "kbd-unset";
      s.textContent = "Not set";
      box.appendChild(s);
      continue;
    }
    // "Ctrl+Shift+L" → one keycap per part. A no-"+" combo is EITHER a Mac glyph
    // run ("⇧⌘L" → one keycap per glyph) OR a single named key ("MediaPlayPause",
    // "F5") — the latter must stay ONE keycap, not explode into one per letter, so
    // only glyph runs (which contain non-ASCII modifier symbols) get Array.from.
    const parts = combo.includes("+")
      ? combo.split("+")
      : /[^\x00-\x7F]/.test(combo)
        ? Array.from(combo)
        : [combo];
    for (const part of parts) {
      const k = document.createElement("kbd");
      k.textContent = part;
      box.appendChild(k);
    }
  }
}

// ---- Support form (settings view → the worker's SEND_SUPPORT relay) ---------
// Lives in the full-panel settings view (not a dialog). The worker enforces the
// real anti-spam caps (30s gap, 5/hour); the send button mirrors them by ticking
// its own 30s cooldown down in the label. Outcomes — success included — render
// in a tinted status banner (icon + text) below the actions, never a toast.

const SUPPORT_MAX = 5000;
const SUPPORT_CLIENT_COOLDOWN_MS = 30000;
const SUPPORT_DRAFT_KEY = "supportDraft";  // storage.session — survives a panel close
const SUPPORT_EMAIL_KEY = "support_email"; // storage.local — last reply email, prefilled next time
let supportBusy = false;
let supportCooldownUntil = 0;
let supportCooldownTimer = null;
let supportStatusKind = ""; // "" | "error" | "success" — what the banner shows now
let supportTopic = "";      // "" | "Bug" | "Idea" | "Question" — rides the message as a prefix
let supportDraftTimer = null;
let supportRestored = false; // gate: don't persist before the boot restore has loaded the draft

// The picked chip retitles the box + tailors its placeholder, so the choice is
// visible in the text section (not just the chip's own fill). "" = no chip picked.
const SUPPORT_TOPIC_LABELS = {
  "": "What happened?", Bug: "Bug report", Idea: "Your idea", Question: "Your question"
};
const SUPPORT_TOPIC_PLACEHOLDERS = {
  "": "Describe the bug or share feedback — what did you expect, and what happened instead?",
  Bug: "What did you expect, and what happened instead?",
  Idea: "What would you like Companion to do?",
  Question: "What would you like to know?"
};

// Single-select toggle for the Bug/Idea/Question chips. `animate` is suppressed on the
// boot draft-restore (no first-paint flash — same idea as the `booted` placeholder gate).
function setSupportTopic(topic, animate = true) {
  supportTopic = topic || "";
  for (const chip of els.supportTopics.querySelectorAll(".topic-chip")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.topic === supportTopic));
  }
  // Retitle the box + swap the placeholder to reflect the pick.
  if (els.supportTextLabel) {
    els.supportTextLabel.textContent = SUPPORT_TOPIC_LABELS[supportTopic] || SUPPORT_TOPIC_LABELS[""];
    if (animate && booted) {
      // Replay the fade-up: drop the class, force a reflow, re-add (reduced-motion
      // zeroes the duration via the global rule, so this is a no-op there).
      els.supportTextLabel.classList.remove("label-swap");
      void els.supportTextLabel.offsetWidth;
      els.supportTextLabel.classList.add("label-swap");
    }
  }
  if (els.supportText) {
    els.supportText.placeholder = SUPPORT_TOPIC_PLACEHOLDERS[supportTopic] || SUPPORT_TOPIC_PLACEHOLDERS[""];
  }
}

// Mirror the form into storage.session (debounced like the composer draft;
// immediate on panel hide) so closing the panel never loses a half-written report.
function saveSupportDraft(immediate) {
  if (!supportRestored) return; // boot race: a hide-flush before restore must not clobber the stored draft
  clearTimeout(supportDraftTimer);
  const write = () => {
    const d = { text: els.supportText.value, email: els.supportEmail.value, topic: supportTopic };
    if (!d.text && !d.email && !d.topic) chrome.storage.session.remove(SUPPORT_DRAFT_KEY).catch(() => {});
    else chrome.storage.session.set({ [SUPPORT_DRAFT_KEY]: d }).catch(() => {});
  };
  if (immediate) write();
  else supportDraftTimer = setTimeout(write, 300);
}

// Boot: restore any unsent draft, else just prefill the remembered reply email.
async function restoreSupportDraft() {
  try {
    const stored = await chrome.storage.session.get(SUPPORT_DRAFT_KEY).catch(() => ({}));
    const d = stored[SUPPORT_DRAFT_KEY];
    if (d && typeof d === "object") {
      // An unsent draft is AUTHORITATIVE — including a deliberately-cleared email
      // (empty string). The remembered reply email is only a fallback when there is
      // NO draft, so a deleted address can never silently reappear and get re-sent.
      if (typeof d.text === "string" && d.text) { els.supportText.value = d.text; updateSupportCount(); }
      if (typeof d.email === "string") els.supportEmail.value = d.email;
      if (typeof d.topic === "string" && d.topic) setSupportTopic(d.topic, false);
    } else {
      const local = await chrome.storage.local.get(SUPPORT_EMAIL_KEY).catch(() => ({}));
      if (typeof local[SUPPORT_EMAIL_KEY] === "string") els.supportEmail.value = local[SUPPORT_EMAIL_KEY];
    }
  } finally {
    supportRestored = true; // from here, saveSupportDraft writes are safe
  }
}

// Static, trusted inline SVG (the codebase's one sanctioned innerHTML use) —
// the message text itself always goes in via textContent.
const SUPPORT_STATUS_ICONS = {
  error:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>',
  success:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/></svg>'
};

function setSupportStatus(kind, text) {
  const box = els.supportStatus;
  supportStatusKind = kind || "";
  // A11Y: the box is a live region — empty it (CSS :empty collapses it) rather
  // than display:none-ing it, so inserting an outcome is reliably announced.
  box.replaceChildren();
  if (!kind || !text) { box.className = "support-status"; return; }
  // Re-showing the SAME kind (e.g. clicking Send twice with too-short text) must
  // still replay the entrance — reset the class and force a reflow before re-adding
  // it, else the class set is unchanged across the task and status-in is skipped, so
  // the second click looks dead. (Reset/reflow/re-add also makes the className the
  // single source of truth — no redundant double-write.)
  box.className = "support-status";
  void box.offsetWidth; // reflow → restart status-in
  box.className = "support-status is-" + kind;
  const icon = document.createElement("span");
  icon.className = "support-status-icon";
  icon.innerHTML = SUPPORT_STATUS_ICONS[kind] || "";
  const msg = document.createElement("span");
  msg.textContent = text;
  box.append(icon, msg);
}

// Editing a field invalidates a shown error (stale guidance); success stays.
function clearSupportError() {
  if (supportStatusKind === "error") setSupportStatus("", "");
}

function updateSupportCount() {
  const n = els.supportText.value.length;
  els.supportCount.textContent = n + " / " + SUPPORT_MAX;
  els.supportCount.classList.toggle("warn", n > SUPPORT_MAX - 250);
  clearSupportError();
}

// Reflect any active cooldown as a live countdown on the button label, ticking
// once a second — the banner keeps whatever outcome it was already showing.
function refreshSupportCooldown() {
  clearInterval(supportCooldownTimer);
  const tick = () => {
    const left = Math.ceil((supportCooldownUntil - Date.now()) / 1000);
    if (left > 0) {
      els.sendSupport.disabled = true;
      // Long hourly-cap waits read as minutes, not a 3500s countdown.
      els.sendSupportLabel.textContent =
        left > 90 ? "Send again in " + Math.ceil(left / 60) + "m" : "Send again in " + left + "s";
    } else {
      clearInterval(supportCooldownTimer);
      els.sendSupport.disabled = false;
      els.sendSupportLabel.textContent = "Send message";
      // Either banner a cooldown can leave up — the success note OR a RATE_LIMIT
      // "please wait" error — describes a window that has now elapsed; clear it.
      if (supportStatusKind) setSupportStatus("", "");
    }
  };
  if (supportCooldownUntil > Date.now()) {
    tick();
    supportCooldownTimer = setInterval(tick, 1000);
  }
}

function setSupportLoading(on) {
  supportBusy = on;
  els.sendSupport.disabled = on;
  els.sendSupport.classList.toggle("is-loading", on);
  els.sendSupportLabel.textContent = on ? "Sending…" : "Send message";
}

async function submitSupport() {
  if (supportBusy) return;
  if (Date.now() < supportCooldownUntil) { refreshSupportCooldown(); return; } // still cooling down
  const text = els.supportText.value.trim();
  if (text.length < 5) {
    setSupportStatus("error", "Add a little more detail first — a sentence is plenty.");
    els.supportText.focus();
    return;
  }
  const email = els.supportEmail.value.trim();
  if (email && !/.+@.+\..+/.test(email)) {
    setSupportStatus("error", "That email address doesn't look right — correct it, or leave it empty.");
    els.supportEmail.focus();
    return;
  }
  setSupportLoading(true);
  setSupportStatus("", "");
  const prefix = supportTopic ? "[" + supportTopic + "] " : ""; // chips pre-triage the inbox
  // Budget the text against the prefix so the delivered message can't exceed the
  // worker's hard cap (== SUPPORT_MAX) and get silently truncated mid-content.
  const message = prefix + text.slice(0, SUPPORT_MAX - prefix.length);
  const res = await chrome.runtime
    .sendMessage({ type: "SEND_SUPPORT", message, email })
    .catch(() => null);
  setSupportLoading(false);
  if (res && res.ok) {
    clearTimeout(supportDraftTimer); // cancel a pending debounce so it can't re-persist a ghost draft
    els.supportText.value = ""; // the email stays — it's reusable, and remembered below
    setSupportTopic("");
    updateSupportCount();
    chrome.storage.session.remove(SUPPORT_DRAFT_KEY).catch(() => {});
    // Remember the reply email for next time; sending WITHOUT one is an explicit
    // "don't remember me" → clear any previously-stored address.
    if (email) chrome.storage.local.set({ [SUPPORT_EMAIL_KEY]: email }).catch(() => {});
    else chrome.storage.local.remove(SUPPORT_EMAIL_KEY).catch(() => {});
    setSupportStatus("success", "Message sent — thank you. It went straight to the developer's inbox.");
    refreshGmailStatus(); // a successful send proves the Gmail grant — reflect "connected"
    supportCooldownUntil = Date.now() + SUPPORT_CLIENT_COOLDOWN_MS;
    refreshSupportCooldown(); // start the button countdown immediately, not on the next click
  } else {
    // Typed failure stays inline and the text is kept — nothing the user wrote is lost.
    setSupportStatus("error",
      (res && res.error && res.error.message) || "Couldn't send right now — please try again.");
    if (res && res.error && res.error.code === "RATE_LIMIT") {
      // Honor the worker's ACTUAL remaining wait (min-gap ≈ seconds, hourly cap ≈ up
      // to an hour) instead of always guessing 30s — otherwise the hourly cap would
      // re-enable the button every 30s straight into another rejection.
      const ms = Number(res.error.retryAfterMs);
      supportCooldownUntil = Date.now() + (ms > 0 ? ms : SUPPORT_CLIENT_COOLDOWN_MS);
      refreshSupportCooldown();
    }
  }
}

// (Support sends happen entirely in the worker — Web3Forms relay when keyed,
// else the Gmail API from the user's own account. No mailto, no tabs.)

// ---- Usage (All-Settings → token transparency) ------------------------------
// Per-provider token spend from the worker's UTC-day ledger (GET_USAGE), aggregated
// into Today / This month / This year. Low-key by design — a count-up animation, no
// dollar figures (keys and billing are the user's own).
let usageStats = {};
let usageRange = "today"; // "today" | "month" | "year"

async function loadUsage() {
  const res = await chrome.runtime.sendMessage({ type: "GET_USAGE" }).catch(() => null);
  usageStats = res && res.ok && res.stats && typeof res.stats === "object" ? res.stats : {};
  renderUsage();
}

// Match the worker's UTC day keys so a count near local midnight can't drift.
function usageInRange(day) {
  const today = new Date().toISOString().slice(0, 10);
  if (usageRange === "today") return day === today;
  if (usageRange === "month") return day.slice(0, 7) === today.slice(0, 7);
  return day.slice(0, 4) === today.slice(0, 4); // year
}

function renderUsage() {
  if (!els.usageList) return;
  const rows = [];
  for (const [provider, byDay] of Object.entries(usageStats || {})) {
    if (!byDay || typeof byDay !== "object") continue;
    let total = 0;
    for (const [day, v] of Object.entries(byDay)) {
      if (v && usageInRange(day)) total += (Number(v.in) || 0) + (Number(v.out) || 0);
    }
    if (total > 0) rows.push({ provider, total });
  }
  rows.sort((a, b) => b.total - a.total);
  els.usageList.textContent = "";
  if (els.usageEmpty) els.usageEmpty.hidden = rows.length > 0;
  for (const r of rows) {
    const row = el("div", "usage-row");
    const name = el("span", "usage-name");
    name.textContent = PROVIDER_NAMES[r.provider] || r.provider;
    const val = el("span", "usage-val");
    const num = el("span", "usage-num");
    const unit = el("span", "usage-unit");
    unit.textContent = "tokens";
    val.append(num, unit);
    row.append(name, val);
    els.usageList.appendChild(row);
    animateCount(num, r.total);
  }
}

function setUsageRange(range) {
  if (range === usageRange) return;
  usageRange = range;
  for (const tab of document.querySelectorAll(".usage-tab")) {
    tab.setAttribute("aria-pressed", String(tab.dataset.range === usageRange));
  }
  renderUsage();
}

// Count up to the target with an ease-out cubic (instant under reduced motion / for 0).
function animateCount(node, to) {
  if (REDUCE_MOTION.matches || to <= 0) { node.textContent = to.toLocaleString(); return; }
  const dur = 620;
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.max(0, Math.min(1, (t - t0) / dur)); // clamp — a stray early/late frame can't render a negative count
    node.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))).toLocaleString();
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Per-response token line on an assistant message — appended to the message node
// (not the hover-only actions row) so it stays gently visible.
function showResponseTokens(wrap, n) {
  if (!wrap || wrap.querySelector(".msg-tokens")) return;
  const s = el("div", "msg-tokens");
  s.textContent = n.toLocaleString() + " tokens";
  s.setAttribute("data-tooltip", "Tokens used for this response (input + output)");
  wrap.appendChild(s);
}

// ---- Google sign-in (Gemini OAuth) -----------------------------------------

let googleSignedIn = false;

async function refreshGoogleStatus() {
  const res = await chrome.runtime.sendMessage({ type: "GOOGLE_AUTH_STATUS" }).catch(() => null);
  setGoogleUI(!!(res && res.signedIn), (res && res.email) || "");
}
// SETTINGS-VIEW: the Google button exists in the dialog AND the full view —
// one handler drives both; every UI write goes through this pair list.
const googleUiPairs = () => [
  { btn: els.googleSignIn, label: els.googleBtnLabel, status: els.googleStatus },
  { btn: els.fullGoogleSignIn, label: els.fullGoogleBtnLabel, status: els.fullGoogleStatus }
];

function setGoogleUI(signedIn, email) {
  googleSignedIn = signedIn;
  for (const ui of googleUiPairs()) {
    ui.label.textContent = signedIn ? "Sign out of Google" : "Sign in with Google";
    ui.btn.classList.toggle("signed-in", signedIn);
    if (signedIn) {
      ui.status.textContent = email
        ? `Gemini is using your Google account (${email}).`
        : "Signed in — Gemini uses your Google account.";
      ui.status.dataset.kind = "ok";
      ui.status.hidden = false;
    } else {
      ui.status.hidden = true;
      delete ui.status.dataset.kind;
    }
  }
}
async function onGoogleButton() {
  const prevLabel = els.googleBtnLabel.textContent;
  for (const ui of googleUiPairs()) {
    ui.btn.disabled = true;
    ui.label.textContent = googleSignedIn ? "Signing out…" : "Signing in…";
  }
  const type = googleSignedIn ? "GOOGLE_SIGN_OUT" : "GOOGLE_SIGN_IN";
  const res = await chrome.runtime.sendMessage({ type }).catch(() => null);
  for (const ui of googleUiPairs()) ui.btn.disabled = false;
  if (res && res.ok) {
    setGoogleUI(!!res.signedIn, res.email || "");
  } else {
    for (const ui of googleUiPairs()) {
      ui.label.textContent = prevLabel;
      ui.status.textContent = (res && res.error && res.error.message) || "Google sign-in failed.";
      ui.status.dataset.kind = "err";
      ui.status.hidden = false;
    }
  }
}

// ---- Gmail permission (the Support form sends via the user's own Gmail) ------
// Surfaces Google's "send email on your behalf" consent ON DEMAND, so the permission is
// granted deliberately in Settings rather than implicitly during the first send. Hidden
// entirely when a Web3Forms relay key makes Gmail unnecessary.
let gmailGranted = false;
async function refreshGmailStatus() {
  const res = await chrome.runtime.sendMessage({ type: "GMAIL_STATUS" }).catch(() => null);
  setGmailUI(res || { transport: "gmail", granted: false });
}

// CONNECTIONS: reflect the app-actions opt-in + the tool catalog, and toggle it.
const TOOL_LABELS = { send_email: "Send email from your Gmail", create_task: "Create a task in Google Tasks", list_tasks: "List your Google Tasks", save_note: "Save a note to Google Drive" };
async function refreshAppsStatus() {
  const res = await chrome.runtime.sendMessage({ type: "APPS_STATUS" }).catch(() => null);
  setAppsUI(res && res.ok ? res : { enabled: false, tools: [] });
}
function setAppsUI(s) {
  const enabled = !!s.enabled;
  els.appsSwitch.setAttribute("aria-checked", enabled ? "true" : "false");
  els.appsSwitch.classList.toggle("on", enabled);
  // The capability list + reassurance note only make sense once actions are on.
  els.appsList.hidden = !enabled;
  els.appsNote.hidden = !enabled;
  els.appsList.textContent = "";
  if (enabled) {
    for (const t of s.tools || []) {
      const li = el("li", "apps-item");
      const dot = el("span", "apps-dot" + (t.sideEffecting ? " side" : ""));
      dot.setAttribute("aria-hidden", "true");
      const label = span("apps-label", TOOL_LABELS[t.name] || t.name);
      li.append(dot, label);
      if (t.sideEffecting) li.append(span("apps-tag", "needs approval"));
      els.appsList.appendChild(li);
    }
  }
}
async function onToggleApps() {
  const next = els.appsSwitch.getAttribute("aria-checked") !== "true";
  els.appsSwitch.setAttribute("aria-checked", next ? "true" : "false");
  els.appsSwitch.classList.toggle("on", next);
  const res = await chrome.runtime.sendMessage({ type: "SET_APPS_ENABLED", enabled: next }).catch(() => null);
  if (res && res.ok) {
    refreshAppsStatus();
    showToast(next ? "App actions on — ask me to send email or make a task." : "App actions off.");
  } else {
    // Revert the optimistic flip on failure.
    els.appsSwitch.setAttribute("aria-checked", next ? "false" : "true");
    els.appsSwitch.classList.toggle("on", !next);
  }
}
function setGmailUI(s) {
  if ((s.transport || "gmail") !== "gmail") { els.gmailConnectRow.hidden = true; return; } // relay → not needed
  els.gmailConnectRow.hidden = false;
  gmailGranted = !!s.granted;
  els.grantGmail.classList.toggle("signed-in", gmailGranted);
  els.grantGmailLabel.textContent = gmailGranted ? "Gmail connected" : "Connect Gmail";
  els.grantGmailStatus.hidden = false;
  if (gmailGranted) {
    els.grantGmailStatus.textContent = "Support sends from your Gmail. Reconnect here if it ever stops working.";
    els.grantGmailStatus.dataset.kind = "ok";
  } else {
    els.grantGmailStatus.textContent = "Connect once so support can send from your Gmail — Google will ask permission.";
    delete els.grantGmailStatus.dataset.kind;
  }
}
async function onGrantGmail() {
  els.grantGmail.disabled = true;
  const prev = els.grantGmailLabel.textContent;
  els.grantGmailLabel.textContent = "Connecting…";
  const res = await chrome.runtime.sendMessage({ type: "GRANT_GMAIL" }).catch(() => null);
  els.grantGmail.disabled = false;
  if (res && res.ok) {
    setGmailUI({ transport: res.transport || "gmail", granted: res.granted !== false });
    if (res.granted) showToast("Gmail connected — you can send support messages now.");
  } else {
    els.grantGmailLabel.textContent = prev;
    els.grantGmailStatus.textContent = (res && res.error && res.error.message) || "Couldn't connect Gmail — please try again.";
    els.grantGmailStatus.dataset.kind = "err";
    els.grantGmailStatus.hidden = false;
  }
}

function closeSettings() {
  closeDialog(els.settings); // UI-POLISH: eased dismissal
}

// ---- CHANGELOG: the "What's new" feature TOUR -------------------------------
// Slides come from the shared CHANGELOG constant (changelog.js — also rendered
// as a list on the options page). One highlight per slide, Back on the left,
// Next on the right (the last slide's Next becomes the entry's CTA), × to exit.
// Auto-opens ONCE per release: maybeShowWhatsNew() compares the manifest version
// to chrome.storage.local["changelog_seen"] at boot.

let tourIndex = 0;
const tourEntry = () => CHANGELOG[0] || { highlights: [] };

// Fallback slide icon — the brand sparkle (used when a highlight names no icon).
const TOUR_SPARKLE_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></svg>';

// Render the current slide. `direction` picks the entrance: 1 → content glides
// in from the right (Next), -1 → from the left (Back). The icon chip pops with
// the bounce curve and the title/body rise in staggered — all transform/opacity,
// all inert under reduced motion.
function renderTourSlide(direction = 1) {
  const entry = tourEntry();
  const slides = entry.highlights || [];
  const n = slides.length;
  tourIndex = Math.max(0, Math.min(tourIndex, n - 1));
  const h = slides[tourIndex] || { title: "", body: "" };

  els.changelogVersion.textContent = "v" + (entry.version || chrome.runtime.getManifest().version);

  // Slide content — createElement/textContent only (house XSS rule); the icon
  // is static trusted markup from SUGG_ICONS.
  els.changelogSlide.textContent = "";
  const chip = el("span", "changelog-slide-icon");
  chip.setAttribute("aria-hidden", "true");
  chip.innerHTML = SUGG_ICONS[h.icon] || TOUR_SPARKLE_SVG;
  const title = el("p", "changelog-slide-title");
  title.textContent = h.title;
  const body = el("p", "changelog-slide-body");
  body.textContent = h.body;
  els.changelogSlide.append(chip, title, body);
  // Replay the (directional) entrance.
  // ANIM: each slide's icon enters with a DIFFERENT animation (flip / swing / zoom / drop),
  // cycled by index so consecutive slides never repeat — see .tour-v0..v3 in styles.css.
  els.changelogSlide.classList.remove("slide-in", "slide-in-back", "tour-v0", "tour-v1", "tour-v2", "tour-v3");
  void els.changelogSlide.offsetWidth; // restart the animations
  els.changelogSlide.classList.add(direction < 0 ? "slide-in-back" : "slide-in", "tour-v" + (tourIndex % 4));

  // Progress dots — clickable (jump straight to a feature).
  els.changelogDots.textContent = "";
  for (let i = 0; i < n; i++) {
    const dot = el("button", "changelog-dot" + (i === tourIndex ? " on" : ""));
    dot.type = "button";
    dot.setAttribute("aria-label", "Go to feature " + (i + 1) + " of " + n);
    if (i === tourIndex) dot.setAttribute("aria-current", "true");
    dot.addEventListener("click", () => {
      if (i === tourIndex) return;
      const dir = i > tourIndex ? 1 : -1;
      tourIndex = i;
      renderTourSlide(dir);
    });
    els.changelogDots.appendChild(dot);
  }

  // Nav state: Back disables on the first slide (hand focus to Next so keyboard
  // flow never dead-ends); the last slide's Next carries the entry CTA label.
  els.changelogBack.disabled = tourIndex === 0;
  if (els.changelogBack.disabled && document.activeElement === els.changelogBack) els.changelogNext.focus();
  const last = tourIndex >= n - 1;
  els.changelogNext.textContent = last ? ((entry.cta && entry.cta.label) || "Done") : "Next";
}

function tourStep(delta) {
  tourIndex += delta;
  renderTourSlide(delta);
}

function onTourNext() {
  const n = (tourEntry().highlights || []).length;
  if (tourIndex >= n - 1) runChangelogCta();
  else tourStep(1);
}

function openChangelogDialog() {
  tourIndex = 0;
  renderTourSlide(1);
  openDialog(els.changelogModal); // works standalone (auto-show) or above Settings
  setTimeout(() => els.changelogNext.focus(), 0); // land on the primary action, not the ×
}

// COMPANION PREVIEW: the cinematic 3D intro. Implemented as a CSP-safe ES module
// (companion-preview.js) that vendors Three.js locally and builds its OWN body-level
// overlay; the panel just triggers it. The module script loads after this classic
// script, but the click only ever happens long after boot, so the global is ready.
function openCompanionPreview() {
  if (window.CompanionPreview && typeof window.CompanionPreview.open === "function") {
    window.CompanionPreview.open();
  } else {
    showToast("Preview is still loading — try again in a moment.");
  }
}

// Last-slide CTA: dismiss the whole stack, then drop the user into the slash
// menu through the exact path typing takes (input event → autoGrow + send-enable
// + draft mirror + menu open). Waits for the LAST dialog's real close() so the
// top layer has released the page (focus on an inert page is silently swallowed)
// — event-driven, so it stays correct if the exit timing ever changes.
function runChangelogCta() {
  const cta = tourEntry().cta;
  const lastToClose = els.settings.open ? els.settings : els.changelogModal;
  lastToClose.addEventListener(
    "close",
    () => {
      // BUG-FIX: the tour can be opened FROM the All-Settings view ("Replay the
      // feature tour") or over the snippets view — there the composer is hidden,
      // so focusing it / opening the slash menu happened invisibly. Land the
      // user in the CHAT first; goToChat() exits any takeover view (no-op in chat).
      goToChat();
      els.prompt.focus();
      // Draft-safe: never clobber text the user already typed — just focus then.
      if (!els.prompt.value.trim()) {
        els.prompt.value = (cta && cta.insert) || "/";
        els.prompt.dispatchEvent(new Event("input", { bubbles: true }));
      }
    },
    { once: true }
  );
  closeDialog(els.changelogModal);
  if (els.settings.open) closeDialog(els.settings);
}

// Auto-show once per release. First-ever run (nothing stored) only records the
// version: brand-new installs meet onboarding, not a tour — and the tour must
// never stack over the onboarding modal (hasAnyKey false ⇒ record silently).
function maybeShowWhatsNew(seen, hasAnyKey) {
  const current = chrome.runtime.getManifest().version;
  if (seen === current) return;
  chrome.storage.local.set({ changelog_seen: current }).catch(() => {}); // seen = shown once (Esc/× count)
  if (!seen || !hasAnyKey) return;
  openChangelogDialog();
}

// Wrap each API-key password field in a .password-wrapper and add a show/hide eye
// toggle. Built in JS (vanilla, inline SVG) so all key fields — Settings + onboarding
// — get it uniformly without duplicating markup. Inputs keep their ids, so the
// byId()-based storage logic is untouched.
function setupPasswordToggles() {
  const ids = [
    "key_anthropic", "key_openai", "key_gemini", "key_deepseek",
    "full_key_anthropic", "full_key_openai", "full_key_gemini", "full_key_deepseek", // SETTINGS-VIEW copies
    "onboardKey", "onboardOpenai", "onboardGemini", "onboardDeepseek"
  ];
  for (const id of ids) {
    const input = byId(id);
    if (!input || input.dataset.pwToggle) continue; // missing / already wrapped
    input.dataset.pwToggle = "1";

    const wrap = el("div", "password-wrapper");
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input); // move the input inside the relative wrapper

    const btn = el("button", "toggle-password-btn");
    btn.type = "button";
    btn.setAttribute("aria-label", "Show key");
    btn.innerHTML = EYE_OFF_SVG; // default: key hidden (password) → eye-with-slash
    btn.addEventListener("click", () => {
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      btn.innerHTML = showing ? EYE_OFF_SVG : EYE_SVG;
      btn.setAttribute("aria-label", showing ? "Show key" : "Hide key");
    });
    wrap.appendChild(btn);

    // Gate the eye on the field having content: an empty key has nothing to
    // reveal, so the toggle is disabled (grayed via :disabled in styles.css).
    // Emptying a revealed field also snaps it back to hidden so a stray key
    // fragment can't linger on a now-dead button. Runs on every edit + once now
    // (boots disabled when the field starts empty).
    const syncToggleState = () => {
      const empty = input.value.trim() === "";
      btn.disabled = empty;
      if (empty && input.type === "text") {
        input.type = "password";
        btn.innerHTML = EYE_OFF_SVG;
        btn.setAttribute("aria-label", "Show key");
      }
    };
    input.addEventListener("input", syncToggleState);
    syncToggleState();
  }
}

// SETTINGS-VIEW: the dialog and the full view carry the SAME four keys under
// different ids ("full_"-prefixed). One save path serves both; after a save the
// counterpart fields are mirrored so the two forms can never disagree.
const FULL_KEY_FIELDS = KEY_FIELDS.map((f) => "full_" + f);
const baseKeyField = (f) => f.replace(/^full_/, "");

// Set BOTH copies of a key field + fire input (keeps each eye-toggle in sync).
function reflectKeyValue(base, value) {
  for (const id of [base, "full_" + base]) {
    const inp = byId(id);
    if (!inp || inp.value === value) continue;
    inp.value = value;
    inp.dispatchEvent(new Event("input"));
  }
}

async function saveKeys(fields, statusEl) {
  // SEC: hand the keys to the worker, which encrypts them (AES-GCM) before storing — the
  // panel never writes key ciphertext itself. Empty fields clear that provider's key, and
  // the worker drops the legacy `anthropicApiKey` slot whenever key_anthropic is set/cleared.
  const keys = {};
  for (const f of fields) {
    const v = byId(f).value.trim();
    // BUG-FIX: if the boot-time GET_KEYS failed, an empty field is AMBIGUOUS — a key may exist
    // that we simply couldn't display. Skip empties in that case so Save can never wipe a key it
    // never showed. When the load succeeded, an empty field is a real "clear this key" intent.
    if (!v && !keysLoadedOk) continue;
    keys[baseKeyField(f)] = v;
  }
  await chrome.runtime.sendMessage({ type: "SET_KEYS", keys }).catch(() => {});
  for (const [base, v] of Object.entries(keys)) reflectKeyValue(base, v); // sync the other form
  statusEl.textContent = "Saved ✓";
  setTimeout(() => (statusEl.textContent = ""), 1600);
}

function saveSettings() {
  return saveKeys(KEY_FIELDS, els.saveStatus); // dialog Save (existing wiring)
}

// ---- First-run onboarding (API key) ----------------------------------------

function openOnboarding() {
  els.onboardError.hidden = true;
  openDialog(els.onboarding); // UI-POLISH: shared lifecycle
  // Focus the field once the dialog has painted.
  requestAnimationFrame(() => els.onboardKey.focus());
}
function closeOnboarding() {
  closeDialog(els.onboarding); // UI-POLISH: eased dismissal
}

// GOOGLE-SIGNIN: onboarding's "Sign in with Google" — the same GOOGLE_SIGN_IN flow as
// Settings, but on success it closes onboarding (an OAuth account IS a usable Google/
// Gemini credential, so the app can proceed) and mirrors the state into the Settings
// buttons via setGoogleUI. Failure shows the inline onboarding error.
async function onOnboardGoogle() {
  els.onboardError.hidden = true;
  els.onboardGoogleSignIn.disabled = true;
  els.onboardGoogleLabel.textContent = "Signing in…";
  const res = await chrome.runtime.sendMessage({ type: "GOOGLE_SIGN_IN" }).catch(() => null);
  els.onboardGoogleSignIn.disabled = false;
  if (res && res.ok && res.signedIn) {
    setGoogleUI(true, res.email || ""); // keep the Settings sign-in buttons in sync
    els.onboardGoogleLabel.textContent = "Signed in ✓";
    closeOnboarding();
  } else {
    els.onboardGoogleLabel.textContent = "Sign in with Google";
    els.onboardError.textContent = (res && res.error && res.error.message) || "Google sign-in failed.";
    els.onboardError.hidden = false;
  }
}
// Persist the entered key into the Anthropic slot (the default provider is Claude),
// mirror it into the Settings field, then reveal the panel — no manual refresh.
async function saveOnboarding() {
  // Collect every provider key the user filled in (Claude + any revealed extras).
  const entries = {
    key_anthropic: els.onboardKey.value.trim(),
    key_openai: els.onboardOpenai.value.trim(),
    key_gemini: els.onboardGemini.value.trim(),
    key_deepseek: els.onboardDeepseek.value.trim()
  };
  const patch = {};
  for (const [k, v] of Object.entries(entries)) if (v) patch[k] = v;
  if (!Object.keys(patch).length) {
    els.onboardError.textContent = "Enter at least one API key, or choose “I'll add it later.”";
    els.onboardError.hidden = false;
    els.onboardKey.focus();
    return;
  }
  await chrome.runtime.sendMessage({ type: "SET_KEYS", keys: patch }).catch(() => {}); // SEC: worker encrypts
  // Mirror into BOTH settings forms (dialog + full view) so everything stays in sync.
  for (const [k, v] of Object.entries(patch)) reflectKeyValue(k, v);
  closeOnboarding();
}

// Confirm before wiping the conversation (trash icon). Voice "clear chat"
// skips this and clears directly so it stays hands-free.
let confirmAction = null; // the callback to run when the user confirms the dialog

// Generic confirm dialog (same pill-button UI as the delete-chat prompt). Sets the
// title/sub, stores the action, and opens the modal; confirmDelete runs the action.
function openConfirm(title, sub, onConfirm) {
  els.confirmTitle.textContent = title;
  els.confirmSub.textContent = sub;
  confirmAction = onConfirm || null;
  openDialog(els.confirmDialog); // UI-POLISH: shared lifecycle
}
function confirmClearChat() {
  openConfirm("Are you sure you want to delete this chat?", "This clears the whole conversation.", doClearChat);
}
function closeConfirm() {
  confirmAction = null; // cancelled / dismissed
  closeDialog(els.confirmDialog); // UI-POLISH: eased dismissal
}

// ---- Connectivity ----------------------------------------------------------

function setOffline(off) {
  document.body.classList.toggle("is-offline", off);
  if (off) showHint("You're offline — requests will fail until you reconnect.", "offline");
  else if (els.hint.dataset.kind === "offline") hideHint();
}
function showHint(text, kind) {
  els.hint.textContent = text;
  els.hint.dataset.kind = kind || "info";
  els.hint.hidden = false;
}
function hideHint() {
  els.hint.hidden = true;
  els.hint.textContent = "";
  delete els.hint.dataset.kind;
}

// UI-POLISH: THE shared toast — every transient notice routes through here (pin cap,
// Auto-Mode pick, vision-model substitution, capture errors, attach limit). It used to
// be pin-limit-only while other notices abused the composer hint, which shifts layout
// and is invisible in the snippets view. Fixed overlay → zero layout shift; visible in
// every view; auto-dismisses (per-call duration); click dismisses early.
let toastTimer = null;
function showToast(msg, duration = 3000) {
  const t = els.toast;
  if (!t) return;
  if (!t.dataset.wired) { t.dataset.wired = "1"; t.addEventListener("click", hideToast); }
  t.textContent = msg;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add("show")); // ease in on the next frame
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, duration);
}
function hideToast() {
  const t = els.toast;
  if (!t) return;
  clearTimeout(toastTimer);
  t.classList.remove("show");
  toastTimer = setTimeout(() => { t.hidden = true; }, 200); // hide after the eased exit (--t-base)
}

// ---- Composer placeholder (context-aware, cross-fades on change) -----------
// "Ask about the selection…" only makes sense while a selection is loaded; clearing it (the
// chip × / removing the copied code) swaps to "Ask anything". The swap cross-fades: the
// ::placeholder color eases to transparent, the text is replaced while invisible, then eases
// back in. Instant on first paint (pre-boot) and under prefers-reduced-motion.
const PH_DEFAULT = "Ask anything  ·  / for commands";
const PH_CONTEXT = "Ask about the selection…  ·  / for commands";
let phTimer = null;
function setPlaceholder(text) {
  if (els.prompt.placeholder === text) return;
  clearTimeout(phTimer);
  if (!booted || REDUCE_MOTION.matches) { els.prompt.placeholder = text; return; }
  els.prompt.classList.add("ph-fade"); // fade the current placeholder out
  phTimer = setTimeout(() => {
    els.prompt.placeholder = text;          // swap while invisible
    els.prompt.classList.remove("ph-fade"); // fade the new one in
  }, 200); // matches the --t-base ::placeholder transition
}
function updatePlaceholder() {
  setPlaceholder(currentContext ? PH_CONTEXT : PH_DEFAULT);
}

// ---- Context chip ----------------------------------------------------------

function setContext(ctx) {
  if (!ctx || typeof ctx !== "object" || typeof (ctx.selectedText ?? "") !== "string") return; // SEC-FIX: shape guard
  currentContext = ctx;
  const e = ctx.extra || {};
  const label = e.fileName || (e.prNumber ? `PR #${e.prNumber}` : "") || e.ticketId || e.source || e.repo || MODE_LABELS[ctx.mode] || "Selection";
  const full = ctx.selectedText || "";
  const oneLine = full.replace(/\s+/g, " ").trim();
  const snippet = oneLine.slice(0, 80);
  els.chipMode.textContent = label;
  els.chipText.textContent = snippet ? `“${snippet}${oneLine.length > 80 ? "…" : ""}”` : "";

  // Expand/collapse: offer it only when there's more than the one-line snippet
  // (the highlight is longer than 80 chars, or it spans multiple lines).
  els.chipFull.textContent = full;
  els.chipExpand.hidden = !(full.trim() && (oneLine.length > 80 || /\n/.test(full.trim())));
  collapseChip(); // every new selection starts collapsed

  els.chip.hidden = false;
  updateSendEnabled();
  updatePlaceholder(); // a selection is loaded → "Ask about the selection…"
  refreshEmpty(); // re-tune the empty-state quick actions to this selection's mode (if still empty)
  warmConnection(); // PERF: a selection arrived → a send is likely imminent; warm the connection
}

// Expand/collapse the captured highlight (full text lives in #chipFull).
function toggleChipExpand() {
  if (els.chipFull.hidden) expandChip();
  else collapseChip();
}
function expandChip() {
  els.chipFull.hidden = false;
  els.chip.classList.add("expanded");
  els.chipExpand.setAttribute("aria-expanded", "true");
  els.chipExpand.setAttribute("data-tooltip", "Hide full selection"); // UI-POLISH: themed tooltip
  els.chipExpand.setAttribute("aria-label", "Hide full selection");
}
function collapseChip() {
  els.chipFull.hidden = true;
  els.chip.classList.remove("expanded");
  els.chipExpand.setAttribute("aria-expanded", "false");
  els.chipExpand.setAttribute("data-tooltip", "Show full selection"); // UI-POLISH: themed tooltip
  els.chipExpand.setAttribute("aria-label", "Show full selection");
}

// ---- Snippets (persistent list, owned by the worker via chrome.storage.local)

const expandedSnippets = new Set(); // ids the user has expanded (UI-only state)

// ---- Pinned snippets (Feature 2) -------------------------------------------
// Single source of truth = pinnedSnippets (persisted under PINNED_KEY). BOTH the per-card
// pin buttons AND the "Pinned" subsection derive their state from it and re-render together,
// so pinning/unpinning from either place stays in sync with no separate booleans to drift.

const PIN_SVG =
  '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3.5h6l-1 6 3 3.2V15H7v-2.3l3-3.2-1-6z"/><path d="M12 15v5.5"/></svg>';

function isPinned(id) {
  return pinnedSnippets.some((p) => p.id === id);
}

// 2d: pin with the hard 6-cap enforced HERE (data layer), so every UI path obeys it.
// Returns false (and shows the limit toast) when the cap would be exceeded.
function pinSnippet(s) {
  if (isPinned(s.id)) return true; // idempotent
  if (pinnedSnippets.length >= MAX_PINNED) {
    showToast("You can't pin more than 6 snippets at a time."); // 2d: toast visible in the snippets view
    return false;
  }
  pinnedSnippets.push({ id: s.id, label: s.label || "Snippet", text: s.text || "", createdAt: s.createdAt || Date.now() });
  persistPinned();
  return true;
}

function unpinSnippet(id) {
  const before = pinnedSnippets.length;
  pinnedSnippets = pinnedSnippets.filter((p) => p.id !== id);
  if (pinnedSnippets.length !== before) persistPinned();
}

// Toggle from ANY pin affordance, then re-render so both UIs reflect the new state (2e).
function togglePin(s) {
  if (isPinned(s.id)) unpinSnippet(s.id);
  else if (!pinSnippet(s)) return; // cap hit → toast shown, nothing changed → skip re-render
  rerenderSnippetsKeepScroll();
}

// BUGFIX: a pin/unpin rebuilds #snippetList wholesale (textContent=""), which clamps the
// scroll container to the top. Preserve the offset so toggling a pin doesn't jump the list.
function rerenderSnippetsKeepScroll() {
  const y = els.snippets.scrollTop;
  renderSnippets(lastSnippetList);
  els.snippets.scrollTop = y;
}

function persistPinned() {
  chrome.storage.local.set({ [PINNED_KEY]: pinnedSnippets }).catch(() => {}); // survives reload
}

// 2e: drop any pin whose snippet no longer exists in the live store (deleted / cleared /
// aged out of the worker's cap) so the Pinned section never shows orphan rows.
function prunePinnedAgainst(list) {
  const live = new Set(list.map((s) => s.id));
  const kept = pinnedSnippets.filter((p) => live.has(p.id));
  if (kept.length !== pinnedSnippets.length) {
    pinnedSnippets = kept;
    persistPinned();
  }
}

// 2c: render the "Pinned" subsection from pinnedSnippets. Hidden entirely when empty.
function renderPinned() {
  if (!els.pinnedSection) return; // defensive (markup absent)
  els.pinnedList.textContent = "";
  if (!pinnedSnippets.length) {
    els.pinnedSection.hidden = true;
    return;
  }
  els.pinnedSection.hidden = false;
  els.pinnedCount.textContent = `${pinnedSnippets.length}/${MAX_PINNED}`;
  const frag = document.createDocumentFragment();
  for (const p of pinnedSnippets) frag.appendChild(buildPinnedRow(p));
  els.pinnedList.appendChild(frag);
}

function buildPinnedRow(p) {
  const row = el("div", "pinned-row");
  row.dataset.id = p.id;

  // Row body → "open" the snippet (expand it in the list below + scroll into view).
  const openBtn = el("button", "pinned-open");
  openBtn.type = "button";
  const label = el("span", "pinned-label");
  label.textContent = p.label || "Snippet";
  const preview = el("span", "pinned-preview");
  preview.textContent = (p.text || "").replace(/\s+/g, " ").trim().slice(0, 80);
  openBtn.append(label, preview);
  openBtn.addEventListener("click", () => openPinned(p));

  // Filled pin → unpin (re-renders both UIs via the shared list).
  const unpin = el("button", "snippet-pin pinned");
  unpin.type = "button";
  unpin.setAttribute("data-tooltip", "Unpin snippet"); // UI-POLISH: themed tooltip
  unpin.setAttribute("aria-label", "Unpin snippet");
  unpin.innerHTML = PIN_SVG; // static, trusted
  unpin.addEventListener("click", () => { unpinSnippet(p.id); rerenderSnippetsKeepScroll(); });

  row.append(openBtn, unpin);
  return row;
}

function openPinned(p) {
  expandedSnippets.add(p.id);
  renderSnippets(lastSnippetList); // reflect the expansion in the All-snippets list
  const card = els.snippetList.querySelector(`.snippet[data-id="${CSS.escape(p.id)}"]`);
  if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function loadSnippets() {
  const res = await chrome.runtime.sendMessage({ type: "GET_SNIPPETS" }).catch(() => null);
  if (!res) return; // BUGFIX: worker unavailable → keep the current view; do NOT prune pins against a bogus empty list
  renderSnippets(res.snippets || []);
}

// Return to the chat view from the snippets view (or any other non-chat state) — wired to the
// header logo. No-op when already in chat.
function goToChat() {
  if (!els.snippets.hidden) setSnippetsView(false);
  if (!els.settingsView.hidden) setSettingsView(false); // SETTINGS-VIEW: brand also exits all-settings
}

function toggleSnippetsView() {
  setSnippetsView(els.snippets.hidden); // hidden → show, shown → hide
}
function setSnippetsView(on) {
  if (on && !els.settingsView.hidden) setSettingsView(false); // views are mutually exclusive
  els.snippets.hidden = !on;
  els.thread.hidden = on;
  els.composer.hidden = on;
  els.snippetsBtn.classList.toggle("active", on);
  els.snippetsBtn.setAttribute("aria-pressed", on ? "true" : "false");
  if (on) loadSnippets(); // refresh from storage each time it opens
}

// SETTINGS-VIEW: full settings replace the chat area (same mechanics as the
// snippets view — composer hidden, brand logo returns to chat).
function setSettingsView(on) {
  if (on && !els.snippets.hidden) setSnippetsView(false); // leave snippets first
  els.settingsView.hidden = !on;
  els.thread.hidden = on;
  els.composer.hidden = on;
  if (on) {
    renderAboutList(); // cheap — About always reflects changelog.js + the manifest
    refreshShortcutUI(); // reflect a rebind made while the panel was open
    refreshGoogleStatus(); // Gemini sign-in state (writes both button copies)
    refreshGmailStatus();  // SUPPORT: Gmail-permission state for the Connect Gmail control
    refreshAppsStatus();   // CONNECTIONS: app-actions opt-in + tool catalog
    loadUsage(); // token-spend ledger (animates in)
    els.settingsView.scrollTop = 0;
  }
}

// About (settings view): version line + the full what's-new list.
function renderAboutList() {
  const manifest = chrome.runtime.getManifest();
  els.aboutVersion.textContent = manifest.name + " " + (manifest.version_name || manifest.version);
  els.changelogList.textContent = "";

  // DECLUTTER: only the CURRENT release shows by default; older releases collapse behind a
  // "Show more" toggle so About isn't a wall of every past changelog. The reveal is a smooth
  // grid-rows 0fr→1fr transition (no JS height math); the chevron flips 180° (down↔up).
  els.changelogList.appendChild(buildChangelogEntry(CHANGELOG[0], manifest));

  const older = CHANGELOG.slice(1);
  if (!older.length) return;

  const toggle = el("button", "changelog-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "changelogMore");
  const tlabel = el("span", "changelog-toggle-label");
  tlabel.textContent = "Show more";
  const chev = el("span", "changelog-toggle-chev");
  chev.setAttribute("aria-hidden", "true");
  chev.innerHTML = CHEVRON_SVG; // static, trusted (down chevron; flips up when expanded)
  toggle.append(tlabel, chev);

  const more = el("div", "changelog-more");
  more.id = "changelogMore";
  more.dataset.collapsed = "true";
  const inner = el("div", "changelog-more-inner");
  for (const entry of older) inner.appendChild(buildChangelogEntry(entry, manifest));
  more.appendChild(inner);

  toggle.addEventListener("click", () => {
    const collapsed = more.dataset.collapsed !== "false";
    more.dataset.collapsed = collapsed ? "false" : "true";
    toggle.setAttribute("aria-expanded", collapsed ? "true" : "false");
    tlabel.textContent = collapsed ? "Show less" : "Show more";
  });

  els.changelogList.append(toggle, more);
}

// One changelog entry (version pill + its highlight items) — shared by the current
// release (always shown) and each older release (collapsed under "Show more").
function buildChangelogEntry(entry, manifest) {
  const wrap = el("div", "changelog-entry");
  const pill = el("span", "changelog-version");
  pill.textContent = "v" + (entry.version || manifest.version);
  wrap.appendChild(pill);
  (entry.highlights || []).forEach((h) => {
    const item = el("div", "changelog-item");
    const dot = el("span", "changelog-item-dot");
    const text = el("div", "changelog-item-text");
    const title = el("span", "changelog-item-title");
    title.textContent = h.title;
    const body = el("span", "changelog-item-body");
    body.textContent = h.body;
    text.append(title, body);
    item.append(dot, text);
    wrap.appendChild(item);
  });
  return wrap;
}

function renderSnippets(list) {
  lastSnippetList = list; // Feature 2: cache the live list so pin/unpin can re-render both UIs
  prunePinnedAgainst(list); // 2e: drop pins whose snippet was deleted (no orphan rows)
  renderPinned(); // 2c: (re)draw the Pinned subsection from the single source of truth
  els.snippetList.textContent = "";
  // PERF-OPT: build every card in an off-DOM DocumentFragment and attach once, so
  // the list reflows a single time instead of once per appended card.
  const frag = document.createDocumentFragment();
  for (const s of list) frag.appendChild(buildSnippetCard(s));
  els.snippetList.appendChild(frag);
  const n = list.length;
  els.snippetCount.textContent = String(n);
  els.snippetCount.hidden = n === 0;
  els.snippetsEmpty.hidden = n > 0;
  els.clearSnippets.hidden = n === 0;
}

// A snippet card. Collapsed by default (the UI-default requirement); expand to
// see the full text. Explain + delete sit in the header row.
function buildSnippetCard(s) {
  const open = expandedSnippets.has(s.id);
  const card = el("article", "snippet" + (open ? " expanded" : ""));
  card.dataset.id = s.id;

  const row = el("div", "snippet-row");

  const toggle = el("button", "snippet-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
  const chev = el("span", "snippet-chevron");
  chev.innerHTML = CHEVRON_SVG; // static, trusted
  const label = el("span", "snippet-label");
  label.textContent = s.label || "Snippet";
  const preview = el("span", "snippet-preview");
  preview.textContent = (s.text || "").replace(/\s+/g, " ").trim().slice(0, 80);
  toggle.append(chev, label, preview);
  toggle.addEventListener("click", () => {
    const nowOpen = card.classList.toggle("expanded");
    toggle.setAttribute("aria-expanded", nowOpen ? "true" : "false");
    if (nowOpen) expandedSnippets.add(s.id);
    else expandedSnippets.delete(s.id);
  });

  const explainBtn = el("button", "snippet-explain");
  explainBtn.type = "button";
  explainBtn.setAttribute("data-tooltip", "Explain this snippet"); // UI-POLISH: themed tooltip
  explainBtn.setAttribute("aria-label", "Explain this snippet");
  explainBtn.innerHTML = ICON.spark; // static, trusted
  const explainLbl = el("span");
  explainLbl.textContent = "Explain";
  explainBtn.appendChild(explainLbl);
  explainBtn.addEventListener("click", () => runExplain(s, card, explainBtn));

  const delBtn = el("button", "snippet-del");
  delBtn.type = "button";
  delBtn.setAttribute("data-tooltip", "Delete snippet"); // UI-POLISH: themed tooltip
  delBtn.setAttribute("aria-label", "Delete snippet");
  delBtn.innerHTML = ICON.trash; // static, trusted
  delBtn.addEventListener("click", () =>
    openConfirm("Are you sure you want to delete this snippet?", "This removes the saved snippet.", () => removeSnippet(s.id))
  );

  // Feature 2: pin/unpin affordance — outline when unpinned, filled coral when pinned.
  // State is derived from the shared pinnedSnippets list (no per-button boolean).
  const pinBtn = el("button", "snippet-pin" + (isPinned(s.id) ? " pinned" : ""));
  pinBtn.type = "button";
  const pinLabel = isPinned(s.id) ? "Unpin snippet" : "Pin snippet";
  pinBtn.setAttribute("data-tooltip", pinLabel); // UI-POLISH: themed tooltip
  pinBtn.setAttribute("aria-label", pinLabel);
  pinBtn.setAttribute("aria-pressed", isPinned(s.id) ? "true" : "false");
  pinBtn.innerHTML = PIN_SVG; // static, trusted; fill toggled via CSS .pinned
  pinBtn.addEventListener("click", () => togglePin(s));

  const actions = el("div", "snippet-actions");
  actions.append(explainBtn, pinBtn, delBtn);
  row.append(toggle, actions);

  // Smart Copy: refactor / convert the snippet straight to the clipboard.
  const smart = el("div", "snippet-smartcopy");
  const cleanBtn = el("button", "smartcopy-btn");
  cleanBtn.type = "button";
  cleanBtn.textContent = "Copy Cleaned";
  cleanBtn.addEventListener("click", () => smartCopySnippet(s.text, "clean", cleanBtn));
  const pyBtn = el("button", "smartcopy-btn");
  pyBtn.type = "button";
  pyBtn.textContent = "Copy as Python";
  pyBtn.addEventListener("click", () => smartCopySnippet(s.text, "python", pyBtn));
  smart.append(cleanBtn, pyBtn);

  const body = el("pre", "snippet-body");
  body.textContent = s.text || ""; // textContent — never innerHTML for snippet text

  card.append(row, smart, body);

  // Explanation area — show a cached summary immediately if we already have one.
  const out = el("div", "snippet-summary");
  if (s.summary) {
    out.classList.add("done");
    out.textContent = s.summary;
  } else {
    out.hidden = true;
  }
  card.append(out);

  return card;
}

async function removeSnippet(id) {
  expandedSnippets.delete(id);
  const res = await chrome.runtime.sendMessage({ type: "DELETE_SNIPPET", id }).catch(() => null);
  if (res && res.snippets) renderSnippets(res.snippets);
}

async function clearAllSnippets() {
  const res = await chrome.runtime.sendMessage({ type: "CLEAR_SNIPPETS" }).catch(() => null);
  expandedSnippets.clear();
  if (res) renderSnippets(res.snippets || []);
}

// Explain: ask the worker for a one-sentence summary (via whichever provider has a
// key), showing a clear "Thinking…" state, then render the result beneath the snippet.
// Robust clipboard write for text produced AFTER an async round-trip. By the time
// the worker's refactor returns (seconds later) the button click's transient user
// activation has lapsed, so navigator.clipboard.writeText rejects in the side panel
// ("Document is not focused"). Fall back to a hidden <textarea> + execCommand("copy"),
// which the manifest `clipboardWrite` permission allows without a fresh gesture.
async function copyTextRobust(text) {
  try {
    await navigator.clipboard.writeText(text || "");
    return true;
  } catch (_) {
    /* activation lapsed / not focused → legacy path below */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text || "";
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0;";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, (text || "").length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

// Smart Copy: send the snippet to the worker for refactor/convert, then copy the raw
// result to the clipboard (robustly — see copyTextRobust) and flash the button.
async function smartCopySnippet(text, mode, btn) {
  if (btn.disabled) return;
  const original = btn.textContent;
  btn.disabled = true;
  btn.classList.remove("ok", "err");
  btn.classList.add("loading");
  btn.textContent = mode === "python" ? "Converting…" : "Refactoring…";

  const res = await chrome.runtime.sendMessage({ type: "SMART_COPY", text, mode }).catch(() => null);

  btn.classList.remove("loading");
  let label;
  if (!res || !res.ok || !res.code) {
    // The refactor/convert itself failed (no key, offline, API error).
    btn.classList.add("err");
    label = mode === "python" ? "Convert Failed" : "Refactor Failed";
  } else if (await copyTextRobust(res.code)) {
    btn.classList.add("ok");
    label = mode === "python" ? "Copied Python Code!" : "Copied Cleaned Code!";
  } else {
    // Refactor succeeded but the clipboard write was blocked.
    btn.classList.add("err");
    label = "Copy Failed — Retry";
  }
  btn.textContent = label;
  setTimeout(() => {
    btn.disabled = false;
    btn.classList.remove("ok", "err");
    btn.textContent = original; // revert to "Copy Cleaned" / "Copy as Python"
  }, 2000);
}

async function runExplain(s, card, btn) {
  const out = card.querySelector(".snippet-summary");
  out.hidden = false;
  out.className = "snippet-summary loading";
  out.textContent = "";
  const spinner = el("span", "snip-spinner");
  const label = el("span");
  label.textContent = "Thinking…";
  out.append(spinner, label);
  btn.disabled = true;

  const res = await chrome.runtime
    .sendMessage({ type: "EXPLAIN_SNIPPET", id: s.id, text: s.text })
    .catch(() => null);

  btn.disabled = false;
  if (res && res.ok) {
    out.className = "snippet-summary done";
    out.textContent = res.summary;
    s.summary = res.summary; // keep local copy in sync (worker already persisted it)
  } else {
    out.className = "snippet-summary error";
    out.textContent = explainErrorText(res && res.error);
  }
}

function explainErrorText(err) {
  if (!err) return "Couldn't get an explanation — please try again.";
  switch (err.code) {
    case "NO_KEY": return "Add any provider's API key in Settings to use Explain.";
    case "OFFLINE": return "You're offline — reconnect and try again.";
    case "AUTH": return `Your ${err.providerLabel || "API"} key was rejected.`;
    case "RATE_LIMIT": return "Rate limited — wait a moment, then try again.";
    default: return err.message || "Couldn't get an explanation — please try again.";
  }
}

// ---- Visual capture (snip) -------------------------------------------------

async function startCapture() {
  if (capturing || streaming) return;
  setSnippetsView(false); // the capture preview lives in the composer (chat view)
  setCapturing(true);
  const res = await chrome.runtime.sendMessage({ type: "START_SNIP" }).catch(() => null);
  if (!res || !res.ok) {
    setCapturing(false);
    snipError((res && res.error) || "Couldn't start capture.");
  }
}

function setCapturing(on) {
  capturing = on;
  els.captureBtn.classList.toggle("active", on);
  els.captureBtn.setAttribute("aria-pressed", on ? "true" : "false");
  if (on) showHint("Drag a rectangle on the page to capture · Esc to cancel.", "capture");
  else if (els.hint.dataset.kind === "capture") hideHint();
}

function snipError(message) {
  // UI-POLISH: shared toast — no layout shift, visible from any view.
  showToast(message || "Capture failed.", 4000);
}

async function onSnipResult(msg) {
  setCapturing(false);
  try {
    const croppedUrl = await cropCapture(msg.fullDataUrl, msg.rect, msg.view);
    showCaptureCard(croppedUrl);
  } catch (_) {
    snipError("Couldn't process the screenshot.");
  }
}

// Crop the full viewport screenshot to the drawn rect using an OFF-SCREEN canvas
// (created, never attached). The screenshot is device-pixel sized and the rect is
// in CSS pixels, so scale by naturalWidth / viewport-width (handles DPR exactly).
function cropCapture(fullDataUrl, rect, view) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scaleX = img.naturalWidth / (view && view.w ? view.w : img.naturalWidth);
        const scaleY = img.naturalHeight / (view && view.h ? view.h : img.naturalHeight);
        const sx = Math.max(0, Math.round(rect.x * scaleX));
        const sy = Math.max(0, Math.round(rect.y * scaleY));
        const sw = Math.max(1, Math.round(rect.w * scaleX));
        const sh = Math.max(1, Math.round(rect.h * scaleY));
        const canvas = document.createElement("canvas");
        canvas.width = sw;
        canvas.height = sh;
        canvas.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        resolve(canvas.toDataURL("image/png"));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("image decode failed"));
    img.src = fullDataUrl;
  });
}

function showCaptureCard(dataUrl) {
  const data = dataUrl.split(",")[1] || "";
  // BUG-FIX: a very large snip (big region on a hi-DPI display) would be silently dropped
  // by the worker; reject it here with an actionable message instead.
  if (data.length > MAX_IMAGE_CHARS) {
    snipError("That capture is too large to send (limit ~9 MB). Try selecting a smaller area.");
    return;
  }
  captureData = { dataUrl, mediaType: "image/png", data };
  els.captureImg.src = dataUrl;
  els.capture.hidden = false;
  els.capturePrompt.value = "";
  els.capturePrompt.focus();
}

function discardCapture() {
  captureData = null;
  els.captureImg.removeAttribute("src");
  els.capture.hidden = true;
}

// Providers whose models can analyze images. DeepSeek's chat models have no
// vision API, so it's intentionally excluded.
const VISION_PROVIDERS = new Set(["anthropic", "openai", "gemini"]);
const PROVIDER_NAMES = { anthropic: "Claude", openai: "GPT", gemini: "Gemini" };

// When the current model can't see images (DeepSeek), pick a vision-capable model
// the user actually has a key for — preferring Claude → GPT → Gemini — and fall
// back to Claude Opus as a last resort (the worker surfaces NO_KEY if unset).
function visionFallback() {
  const order = [
    { provider: "anthropic", model: "claude-opus-4-8", key: "key_anthropic" },
    { provider: "openai", model: "gpt-4o", key: "key_openai" },
    { provider: "gemini", model: "gemini-3.5-flash", key: "key_gemini" }
  ];
  for (const o of order) {
    if ((byId(o.key)?.value || "").trim()) return { provider: o.provider, model: o.model };
  }
  return { provider: "anthropic", model: "claude-opus-4-8" };
}

// Send the captured image + prompt to the AI via the streaming path. Vision uses
// whatever model the user is on (Claude · GPT · Gemini); DeepSeek auto-falls back.
function submitCapture() {
  if (!captureData || streaming) return;
  autoRetryCount = 0; // fresh user request → reset retry state
  cancelAutoRetry();
  const text = els.capturePrompt.value.trim();
  const sel = selection();
  let provider = sel.provider;
  let model = sel.model;
  // Non-vision selection (DeepSeek) or Auto → route THIS capture to a vision model.
  if (!VISION_PROVIDERS.has(provider)) {
    const fb = visionFallback();
    // Only the explicit DeepSeek case needs an explanation; Auto resolves silently.
    // UI-POLISH: toast (the old hint had no dismiss timer and lingered indefinitely).
    if (sel.provider === "deepseek") {
      showToast(`DeepSeek can't analyze images — using ${PROVIDER_NAMES[fb.provider]} for this capture.`, 3500);
    }
    provider = fb.provider;
    model = fb.model;
  }
  const dataUrl = captureData.dataUrl;
  const image = { mediaType: captureData.mediaType, data: captureData.data };
  discardCapture();
  addUserImageMessage(dataUrl, text);
  recordChat({ role: "user", image: dataUrl, text });
  runAnalysis({
    type: "ANALYZE",
    provider,
    model,
    taskCategory: dd.task.get(),
    techStack: dd.stack.get(),
    tone: dd.tone.get(),
    context: null,
    userNote: text || "What is shown in this captured image? Describe and analyze it.",
    image
  });
}

// ---- Pasted images (multimodal) --------------------------------------------

const MAX_PENDING_IMAGES = 4;
// BUG-FIX: reject oversized attachments at the point of attachment — immediate feedback,
// and a doomed image never enters the send pipeline. The worker's sanitizeImages enforces
// the SAME ~9 MB ceiling as a backstop (it can't trust the panel); keep the two in sync.
const MAX_IMAGE_CHARS = 12_000_000;

// Paste handler on the composer textarea: pull any image off the clipboard, read
// it to a base64 data URL, and stage it as a thumbnail. Plain-text pastes fall
// through untouched — we only preventDefault when we actually grabbed an image.
function onPaste(e) {
  const items = e.clipboardData?.items;
  if (!items) return;
  let grabbed = false;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind !== "file" || !it.type.startsWith("image/")) continue;
    const file = it.getAsFile(); // must be read synchronously within the event
    if (!file) continue;
    grabbed = true;
    const reader = new FileReader();
    reader.onload = () => addPendingImage(String(reader.result || ""), file.type);
    reader.readAsDataURL(file);
  }
  if (grabbed) { e.preventDefault(); return; } // image(s) handled — keep them out of the textarea
  // SMART PASTE: a large text paste collapses into a "Pasted" chip (the model still
  // reads the full text) instead of flooding the composer. Smaller pastes fall through
  // to the textarea as usual.
  const pasted = e.clipboardData?.getData("text") || "";
  if (pasted.length >= PASTE_MIN_CHARS && addPendingPaste(pasted)) e.preventDefault();
}

function addPendingImage(dataUrl, mediaType) {
  const comma = dataUrl.indexOf(",");
  const data = comma >= 0 ? dataUrl.slice(comma + 1) : "";
  if (!data) return; // not a usable data URL
  if (data.length > MAX_IMAGE_CHARS) {
    showToast("That image is too large to attach (limit ~9 MB)."); // BUG-FIX: no silent drop downstream
    return;
  }
  if (pendingImages.length >= MAX_PENDING_IMAGES) {
    showToast(`You can attach up to ${MAX_PENDING_IMAGES} images.`); // UI-POLISH: shared toast
    return;
  }
  pendingImages.push({ id: ++imgSeq, dataUrl, mediaType: mediaType || "image/png", data });
  renderImageTray();
  updateSendEnabled(); // an image alone is enough to send
}

// UI-POLISH: removal is id-based and animated. The data splice happens IMMEDIATELY
// (a send during the exit can't include a removed image, and a second ✕ click can't
// delete the wrong one); only the visual rebuild waits for the thumb's eased exit.
function removePendingImage(id) {
  const idx = pendingImages.findIndex((p) => p.id === id);
  if (idx === -1) return; // already removed (double-click during the exit)
  pendingImages.splice(idx, 1);
  updateSendEnabled();
  const thumb = els.imageTray.querySelector(`.image-thumb[data-img-id="${id}"]`);
  if (!thumb || REDUCE_MOTION.matches) {
    renderImageTray();
    return;
  }
  thumb.classList.add("leave"); // mirror of .enter (scale down + fade)
  setTimeout(renderImageTray, 200); // mirrors --t-base; rebuild is idempotent
}

function clearPendingImages() {
  pendingImages = [];
  animatedThumbs.clear(); // reset entry-animation tracking for the next batch
  renderImageTray();
}

// Rebuild the tray from scratch on every change so the per-thumb remove handlers'
// indices stay correct after a splice. textContent (never innerHTML) → XSS-safe.
function renderImageTray() {
  const tray = els.imageTray;
  tray.textContent = "";
  if (!pendingImages.length) {
    tray.hidden = true;
    return;
  }
  pendingImages.forEach((img) => {
    const thumb = el("div", "image-thumb");
    thumb.dataset.imgId = String(img.id); // UI-POLISH: id hook for the animated removal
    const im = el("img");
    im.src = img.dataUrl;
    im.alt = "Pasted image";
    const x = el("button", "image-thumb-x");
    x.type = "button";
    x.setAttribute("data-tooltip", "Remove image"); // UI-POLISH: themed tooltip
    x.setAttribute("aria-label", "Remove image");
    x.textContent = "×";
    x.addEventListener("click", (e) => { e.stopPropagation(); removePendingImage(img.id); }); // IMG-VIEWER: remove ≠ view (id-based, index-safe)
    thumb.append(im, x);
    // ANIM (Feature 5): a freshly-staged thumb scales up from 0.9 (see .image-thumb.enter).
    // The tray rebuilds wholesale on every change, so gate the animation on the image id —
    // already-shown thumbs must NOT re-pop when another image is added or removed.
    if (!animatedThumbs.has(img.id)) {
      animatedThumbs.add(img.id);
      thumb.classList.add("enter"); // start scaled-down + transparent…
      requestAnimationFrame(() => requestAnimationFrame(() => thumb.classList.remove("enter"))); // …then ease to rest next frame
    }
    tray.appendChild(thumb);
  });
  tray.hidden = false;
}

// ---- SMART PASTE: large text pastes staged as "Pasted" chips ----------------
// A big paste collapses into a card (preview + PASTED badge) above the composer
// instead of flooding the textarea; the full text still rides along to the model
// (payload.pastedTexts → worker buildUserContent, bounded there too).
const PASTE_MIN_CHARS = 320;     // at/above this a text paste becomes a chip
const MAX_PASTES = 4;            // mirrors the worker cap
const MAX_PASTE_CHARS = 20000;   // mirror the worker per-paste cap so UI / record / model agree
const PASTE_PREVIEW_CHARS = 600; // the chip renders only this much; full text rides in the payload + record

function addPendingPaste(text) {
  text = String(text || "");
  if (!text.trim()) return false;
  if (pendingPastes.length >= MAX_PASTES) {
    showToast(`You can attach up to ${MAX_PASTES} pasted blocks.`);
    return false;
  }
  // Cap here so the staged chip, the persisted record, and the model payload all carry the
  // SAME text (the worker re-caps as a backstop). Above the cap, keep the head + warn.
  if (text.length > MAX_PASTE_CHARS) {
    text = text.slice(0, MAX_PASTE_CHARS);
    showToast("That paste was trimmed to fit (20k character limit).");
  }
  pendingPastes.push({ id: ++pasteSeq, text });
  renderPasteTray();
  updateSendEnabled(); // a paste alone is enough to send
  return true;
}
function removePendingPaste(id) {
  const i = pendingPastes.findIndex((p) => p.id === id);
  if (i === -1) return;
  pendingPastes.splice(i, 1);
  renderPasteTray();
  updateSendEnabled();
}
function clearPendingPastes() {
  pendingPastes = [];
  renderPasteTray();
}
function renderPasteTray() {
  const tray = els.pasteTray;
  tray.textContent = "";
  if (!pendingPastes.length) { tray.hidden = true; return; }
  pendingPastes.forEach((p) => tray.appendChild(buildPasteChip(p.text, () => removePendingPaste(p.id))));
  tray.hidden = false;
}
// Claude-style pasted-text card: a clamped monospace preview + a PASTED badge. With an
// onRemove it carries a ✕ (composer, while staged); without one it's static (in-thread).
// textContent only (never innerHTML) → a hostile paste can't inject markup.
function buildPasteChip(text, onRemove) {
  const chip = el("div", "paste-chip");
  const pre = el("div", "paste-chip-preview");
  // PERF: the card only ever shows ~5 clamped lines — never put the full (≤20k) paste in the
  // DOM. Preview a short head; the complete text lives in the record + fullPasteByMsg.
  pre.textContent = text.length > PASTE_PREVIEW_CHARS ? text.slice(0, PASTE_PREVIEW_CHARS) : text;
  const badge = el("div", "paste-chip-badge");
  badge.textContent = "PASTED";
  chip.append(pre, badge);
  if (onRemove) {
    const x = el("button", "paste-chip-x");
    x.type = "button";
    x.setAttribute("data-tooltip", "Remove");
    x.setAttribute("aria-label", "Remove pasted text");
    x.textContent = "×";
    x.addEventListener("click", (e) => { e.stopPropagation(); onRemove(); });
    chip.appendChild(x);
  }
  return chip;
}

function updateSendEnabled() {
  if (streaming) return;
  // Allow sending with typed text OR at least one pasted image / text block attached.
  // IMG-GEN: also disabled while a one-shot image request is in flight.
  els.sendBtn.disabled =
    generatingImage || (!els.prompt.value.trim() && pendingImages.length === 0 && pendingPastes.length === 0);
}

// ---- Send / stream ---------------------------------------------------------

function autoGrow() {
  els.prompt.style.height = "auto";
  els.prompt.style.height = Math.min(els.prompt.scrollHeight, 168) + "px";
}

function selection() {
  const v = dd.model.get();
  const i = v.indexOf(":");
  return { provider: v.slice(0, i), model: v.slice(i + 1) };
}

// PERF: while the user composes, ask the worker to open the provider TLS connection so the
// real send reuses a warm keep-alive socket (skips the handshake). Throttled here as well as
// in the worker. Fired on composer focus and when a page selection arrives — both moments
// just before a likely send, so the handshake overlaps the user's typing/reading.
let lastWarmAt = 0;
function warmConnection() {
  const now = Date.now();
  if (now - lastWarmAt < 20000) return;
  lastWarmAt = now;
  chrome.runtime.sendMessage({ type: "WARM", provider: selection().provider }).catch(() => {});
}

// Friendly label for a resolved provider:model (used to show Auto Mode's pick).
function modelLabel(provider, model) {
  const val = `${provider}:${model}`;
  for (const g of MODELS) for (const [v, label] of g.options) if (v === val) return label;
  return model;
}

// SHOW-THINKING: which models stream a THINK_DELTA here — Anthropic, except Haiku
// (the worker omits thinking on Haiku). OpenAI/Gemini/DeepSeek don't expose reasoning,
// so the bubble renders an explanatory notice instead of a live thinking block.
function modelSupportsThinking(provider, model) {
  return provider === "anthropic" && !/haiku/i.test(model || "");
}

function onSend() {
  if (streaming) {
    stopAnalysis();
    return;
  }
  if (generatingImage) return; // IMG-GEN: an image request is already in flight
  const note = els.prompt.value.trim();
  const images = pendingImages.slice(); // capture BEFORE clearing the buffers below
  const pastes = pendingPastes.map((p) => p.text); // SMART PASTE: staged text blocks
  if (!note && !images.length && !pastes.length) return; // need text, an image, or a paste

  // IMG-GEN: a bare "/image" with no description → fill + nudge instead of sending "/image" as text.
  if (/^\/(?:image|imagine|img)$/i.test(note)) {
    els.prompt.value = "/image ";
    autoGrow();
    updateSendEnabled();
    showToast("Type a description after /image — e.g. /image a red bicycle.");
    return;
  }

  // IMG-GEN: "/image <prompt>" (also /imagine, /img) routes to the image-generation path.
  const imgCmd = note.match(/^\/(?:image|imagine|img)\s+([\s\S]+)$/i);
  // IMG-GEN (NL): plain-language image requests route to generation too — no
  // command needed. Staged images always mean a VISION question about them, never
  // generation, and /image stays the explicit override either way.
  // A staged paste always means "read this text", never image generation.
  const nlImage = !imgCmd && !images.length && !pastes.length && matchImageRequest(note);

  // Clear the composer — THIS entry point only. (Edit-&-resend never touches the composer.)
  els.prompt.value = "";
  dictationText = "";
  clearPendingImages();
  clearPendingPastes();
  clearTimeout(draftSaveTimer); // cancel a pending debounced write so it can't re-save after send
  chrome.storage.session.remove("activePromptDraft").catch(() => {}); // sent → drop the saved draft
  autoGrow();
  updateSendEnabled();

  // IMG-GEN: the user bubble shows EXACTLY what was typed (`note`) — natural asks
  // stay natural; only an explicitly typed /image shows a /image.
  if (imgCmd && !pastes.length) { generateImageInChat(imgCmd[1].trim(), note); return; }
  if (nlImage) { generateImageInChat(note, note); return; } // NL: full text = the prompt
  sendTurn({ text: note, images, pastes });
}

// IMG-GEN (NL): does this message ASK FOR a picture? Deliberately conservative —
// this is a dev panel, where "create an image upload component" is a coding task.
// Requires (1) a leading make/draw-style verb, (2) an image-artifact noun within a
// few words, and (3) a subject: either descriptive words before the noun ("draw a
// fox picture") or a tail that starts with of/showing/with/… ("make an image of a
// fox"). "create an image upload component" fails (3): the tail starts with a bare
// noun. False negatives just fall through to normal chat, where /image still works.
const NL_IMAGE_RE =
  /^(?:please\s+|hey\s+)?(?:can|could|would|will)?\s*(?:you\s+)?(?:please\s+)?(?:make|generate|create|draw|paint|sketch|render)\s+(?:me\s+|us\s+)?(?:an?\s+|some\s+|the\s+)?((?:[\w'-]+\s+){0,4}?)(image|picture|photo|illustration|drawing|painting|artwork|logo|wallpaper|poster|portrait)s?\b(.*)$/i;
// Connector words need a space before them; a dash only counts as a separator
// with whitespace after it ("image — a fox"), so compounds like
// "picture-in-picture" never read as a subject.
const NL_IMAGE_TAIL_RE = /^(?:\s+(?:of|showing|depicting|featuring|with|where|that|about|for|in|on|like|inspired|based)\b|\s*[:\-—]\s)/i;

function matchImageRequest(text) {
  const m = (text || "").match(NL_IMAGE_RE);
  if (!m) return false;
  const adjectives = (m[1] || "").trim(); // e.g. "watercolor" in "draw a watercolor picture"
  const tail = m[3] || "";                // RAW — the tail test needs its leading whitespace
  if (tail.trim()) return NL_IMAGE_TAIL_RE.test(tail); // tail must DESCRIBE, not extend the noun ("image upload component")
  return adjectives.length > 0; // bare "make an image" → not enough subject; let chat ask back
}

// Shared "submit one user turn" core — used by BOTH onSend (composer) and edit-&-resend
// (Feature 3). Routing every send through one place keeps the request shape from drifting
// between the two paths and gives edit-&-resend the same vision/fallback + error handling.
function sendTurn({ text, images, pastes }) {
  text = (text || "").trim();
  images = images || [];
  pastes = pastes || []; // SMART PASTE: staged large-text blocks
  if (!text && !images.length && !pastes.length) return;
  autoRetryCount = 0; // a fresh user request resets the retry counter + banner
  cancelAutoRetry();

  let { provider, model } = selection();
  // Images but the picked model can't see them → route to a vision-capable model.
  if (images.length && !VISION_PROVIDERS.has(provider)) {
    const fb = visionFallback();
    if (provider === "deepseek") {
      // UI-POLISH: toast (same rationale as the capture path).
      showToast(`DeepSeek can't analyze images — using ${PROVIDER_NAMES[fb.provider]} for this message.`, 3500);
    }
    provider = fb.provider;
    model = fb.model;
  }

  let userWrap;
  if (images.length) {
    const urls = images.map((im) => im.dataUrl);
    userWrap = addUserImagesMessage(urls, text, pastes);
    recordChat({ role: "user", images: urls, text, pastes: pastes.length ? pastes : undefined });
  } else if (pastes.length) {
    userWrap = addUserPasteMessage(pastes, text);
    recordChat({ role: "user", text, pastes });
  } else {
    userWrap = addUserMessage(text);
    recordChat({ role: "user", text });
  }

  const payload = {
    type: "ANALYZE",
    provider,
    model,
    taskCategory: dd.task.get(),
    techStack: dd.stack.get(),
    tone: dd.tone.get(),
    context: currentContext,
    userNote: text
  };
  // Multimodal: send only the wire-shape the worker needs ({ mediaType, data }).
  if (images.length) payload.images = images.map((im) => ({ mediaType: im.mediaType, data: im.data }));
  if (pastes.length) payload.pastedTexts = pastes; // SMART PASTE: worker bounds count + length
  runAnalysis(payload);
  // CHANGE 1: after runAnalysis() appends the empty assistant bubble, glide the user's
  // question to the TOP so the streamed answer flows in below it and reads from the start.
  // One-shot per live send (Retry/auto-retry don't add a bubble, so they never re-pin).
  pinQuestionToTop(userWrap);
}

// ---- IMG-GEN: image generation (separate one-shot path, not the streaming port) ----------
let generatingImage = false;
let lastImageReq = null; // { prompt, provider } — drives the Regenerate button

// `displayText` is the user bubble: the EXACT composer text ("draw a watercolor
// fox…", or "/image a red bicycle" when the command was typed). Falsy → no user
// bubble (the Regenerate path re-runs the model without repeating the message).
async function generateImageInChat(prompt, displayText = null) {
  if (!prompt || generatingImage || streaming) return;
  autoRetryCount = 0;
  cancelAutoRetry();
  clearRetryButtons(); // only the latest response carries a retry/regenerate control
  lastImageReq = { prompt, provider: selection().provider };
  if (displayText) {
    addUserMessage(displayText);
    recordChat({ role: "user", text: displayText });
  }

  const bubble = beginImageResponse();
  generatingImage = true;
  els.sendBtn.disabled = true;
  const epoch = chatEpoch; // snapshot — if the chat is cleared/truncated during the await, bail below

  const res = await chrome.runtime
    .sendMessage({ type: "GENERATE_IMAGE", prompt, provider: lastImageReq.provider })
    .catch(() => null);

  generatingImage = false;
  updateSendEnabled();

  // The chat was cleared or restructured mid-generation: the bubble is already detached
  // and chatLog no longer includes this turn. Drop the result rather than recording an
  // orphan that would survive the clear and reappear on the next open.
  if (epoch !== chatEpoch) return;

  if (res && res.ok && res.image) {
    const dataUrl = `data:${res.image.mediaType};base64,${res.image.data}`;
    // SEC (defense-in-depth): validate at the provider→DOM boundary, the same way the
    // restore path and SNIP_RESULT do. The worker already constrains mediaType to image/*,
    // but the panel shouldn't assume that when feeding an <img src> or persisting to chat_log
    // (CSP img-src 'self' data: is the hard backstop). Behaviour-identical for real responses.
    if (!isImageDataUrl(dataUrl)) {
      bubble.fail({ code: "BAD_REQUEST", message: "The image came back in an unexpected format." });
      return;
    }
    const who = PROVIDER_NAMES[res.provider] || res.provider;
    bubble.done(dataUrl, `Generated with ${who}${res.fellBack ? " (fallback)" : ""}`);
    recordChat({ role: "assistant", image: dataUrl, gen: true });
  } else {
    bubble.fail(res?.error || { code: "UNKNOWN", message: "Image generation failed." });
  }
}

// A minimal assistant bubble for an image response: a pulsing "Generating…" status, then either
// the image (with the shared full-screen viewer + a Regenerate retry) or an error card.
function beginImageResponse() {
  hideEmpty();
  const wrap = el("article", "msg assistant");
  const role = el("div", "role");
  role.textContent = "Companion";
  const status = el("div", "status");
  status.textContent = "Generating image…";
  const content = el("div", "content");
  wrap.append(role, status, content);
  els.thread.appendChild(wrap);
  wrap.scrollIntoView({ behavior: scrollBehavior(), block: "end" });
  return {
    node: wrap,
    fail(err) {
      status.remove();
      content.appendChild(buildErrorCard(err));
      scrollThread();
    },
    done(dataUrl, caption) {
      status.remove();
      const img = el("img", "msg-image gen-image"); // .msg-image → the W3 viewer applies
      img.src = dataUrl;
      img.alt = "Generated image";
      content.appendChild(img);
      if (caption) {
        const c = el("div", "gen-caption");
        c.textContent = caption;
        content.appendChild(c);
      }
      // Same minimalist icon controls as a text answer: Copy prompt + the Regenerate retry.
      const actions = el("div", "msg-actions");
      const copyBtn = toolButton(ICON.copy, "Copy image prompt");
      copyBtn.addEventListener("click", () => copyToClipboard(lastImageReq ? lastImageReq.prompt : "", copyBtn));
      const retry = toolButton(RETRY_SVG, "Regenerate");
      retry.classList.add("retry-btn"); // matches the text-response retry styling + cleanup
      retry.addEventListener("click", () => regenerateImage(wrap));
      actions.append(copyBtn, retry);
      wrap.appendChild(actions);
      scrollThread();
    }
  };
}

// Drop this image answer (bubble + its chatLog record) and regenerate from the same prompt —
// the user prompt above is untouched. Mirrors retryLatest for the text path.
function regenerateImage(wrap) {
  if (generatingImage || streaming || !lastImageReq) return;
  if (wrap) wrap.remove();
  for (let i = chatLog.length - 1; i >= 0; i--) {
    if (chatLog[i].role === "assistant") { chatLog.splice(i, 1); break; }
  }
  persistChat();
  generateImageInChat(lastImageReq.prompt, null); // BUG-FIX: displayText is string|null (was a leftover `false` from the old addUser boolean) → null = no user bubble
}

// Restore a persisted generated-image bubble on panel open (or a placeholder if its base64 was
// stripped under storage quota). No Regenerate on restore — consistent with text answers, whose
// retry only appears on the latest LIVE response.
function addAssistantImageRestore(dataUrl) {
  hideEmpty();
  const wrap = el("article", "msg assistant");
  const role = el("div", "role");
  role.textContent = "Companion";
  const content = el("div", "content");
  if (dataUrl) {
    const img = el("img", "msg-image gen-image");
    img.src = dataUrl;
    img.alt = "Generated image";
    content.appendChild(img);
  } else {
    const note = el("div", "gen-caption");
    note.textContent = "Generated image (not saved)";
    content.appendChild(note);
  }
  wrap.append(role, content);
  els.thread.appendChild(wrap);
}

// ---- Edit & resend (Feature 3) ---------------------------------------------
// Click a prior user prompt → edit inline → truncate the thread from there and
// regenerate forward, reusing the normal send pipeline (sendTurn → runAnalysis).

// Pencil icon for the per-user-message edit affordance (static, trusted markup).
const EDIT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19.5 3 21l1.5-4L16.5 3.5z"/></svg>';

// A hover/focus action row appended to every user bubble: one "Edit & resend" button.
function makeUserEditAction(wrap) {
  const actions = el("div", "msg-actions user-actions");
  const edit = toolButton(EDIT_SVG, "Edit & resend");
  edit.addEventListener("click", () => beginEditUser(wrap));
  // NEW: copy-prompt button — a matched pair with Edit (same .tool-btn sizing/hover/active +
  // the shared copy→checkmark confirmation, copyToClipboard). Copies THIS bubble's own text,
  // read from the same source the edit flow uses (the .md-p node, set verbatim via textContent
  // — no markdown/escaping), so copy and edit stay consistent. Per-bubble via the wrap closure.
  const copy = toolButton(ICON.copy, "Copy prompt");
  copy.addEventListener("click", () => {
    const p = wrap.querySelector(".content .md-p");
    copyToClipboard(p ? p.textContent : "", copy); // text only — never image data or the edit-input value
  });
  actions.append(edit, copy);
  return actions;
}

// {data:<mime>;base64,<payload>} URL → the worker's image wire shape. Lets us rebuild the
// ANALYZE images[] from a prior bubble's rendered <img>s (chatLog only stored data URLs).
function dataUrlToImagePart(url) {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(url || "");
  return m ? { dataUrl: url, mediaType: m[1], data: m[2] } : null;
}

// Remove a user bubble and EVERYTHING after it from BOTH the DOM and chatLog, keeping the
// two in sync. The clicked bubble maps to its chatLog record by counting user turns from
// the END — robust to head-trimming (MAX_CHAT) and to errored assistant turns (which leave
// a DOM bubble but no chatLog record), unlike a naive index-from-start.
function truncateFromUserBubble(wrap) {
  const userBubbles = [...els.thread.querySelectorAll(".msg.user")];
  const fromEnd = userBubbles.length - 1 - userBubbles.indexOf(wrap); // 0 = newest user turn
  const userIdx = []; // chatLog indices of user records, in order
  chatLog.forEach((r, i) => { if (r.role === "user") userIdx.push(i); });
  const pos = userIdx.length - 1 - fromEnd;
  // BUGFIX: if this bubble is older than the oldest RETAINED record (chatLog was trimmed to
  // MAX_CHAT while DOM bubbles kept accumulating in a very long session), it can't be mapped
  // to a record. Abort rather than truncate the DOM without truncating chatLog — that would
  // desync the two. Returns false so the caller bails cleanly instead of resending.
  if (pos < 0 || pos >= userIdx.length) return false;
  chatLog = chatLog.slice(0, userIdx[pos]);
  chatEpoch++; // structural change → invalidate any in-flight one-shot (image gen) record
  persistChat(); // keep persistence in sync
  // DOM: drop the clicked bubble + all later messages (its old answer and everything beyond).
  const all = [...els.thread.querySelectorAll(".msg")];
  const start = all.indexOf(wrap);
  if (start >= 0) for (let i = start; i < all.length; i++) all[i].remove();
  return true;
}

// Turn a user bubble's text into a textarea with Save/Cancel. Save → truncate from here and
// re-fire through sendTurn (preserving the original images); Cancel → restore untouched.
function beginEditUser(wrap) {
  if (wrap.querySelector(".edit-box")) return; // already editing this bubble
  const content = wrap.querySelector(".content");
  const pEl = content.querySelector(".md-p");
  const original = pEl ? pEl.textContent : "";
  // Preserve the original attachments, rebuilt from the rendered thumbnails' data URLs.
  const images = [...content.querySelectorAll(".msg-image")]
    .map((im) => dataUrlToImagePart(im.src))
    .filter(Boolean);
  // SMART PASTE: recover the FULL pasted text from the off-DOM map (the chip only previews it),
  // so edit-&-resend keeps the pasted subject material instead of silently dropping it.
  const pastes = fullPasteByMsg.get(wrap) || [];

  content.hidden = true; // keep it intact in the DOM so Cancel restores instantly
  const box = el("div", "edit-box");
  const ta = el("textarea", "edit-area");
  ta.value = original;
  ta.rows = 1;
  const row = el("div", "edit-actions");
  const cancel = el("button", "edit-btn edit-cancel");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  const save = el("button", "edit-btn edit-save");
  save.type = "button";
  save.textContent = "Save & resend";
  row.append(cancel, save);
  box.append(ta, row);
  wrap.appendChild(box);

  const fit = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 168) + "px"; };
  fit();
  ta.focus();
  ta.setSelectionRange(original.length, original.length);
  ta.addEventListener("input", fit);

  const close = () => { box.remove(); content.hidden = false; };
  const commit = () => {
    const next = ta.value.trim();
    if (!next && !images.length && !pastes.length) return; // nothing to send
    if (!truncateFromUserBubble(wrap)) { // BUGFIX: bail (don't corrupt) if the turn can't be mapped
      showToast("Can't edit a message that far back."); // UI-POLISH: shared toast
      return;
    }
    if (streaming) stopAnalysis(); // the in-flight stream was writing into a now-removed bubble
    sendTurn({ text: next, images, pastes }); // same path as a normal send (keeps pasted blocks)
  };
  cancel.addEventListener("click", close);
  save.addEventListener("click", commit);
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(); } // Enter = save & resend
    else if (e.key === "Escape") { e.preventDefault(); close(); } // Esc = cancel
  });
}

function runAnalysis(payload) {
  lastAnalyze = payload;
  clearRetryButtons(); // hide the Retry button on the prior answer while this one streams
  const assistant = createAssistantMessage();
  currentAssistant = assistant;
  let buffer = "";
  let thinkBuffer = "";
  let started = false; // first content of any kind → clear the skeleton
  let answerStarted = false; // first answer token → collapse the reasoning block
  const toolActivity = []; // APP CONNECTIVITY: tool chips for this turn (persisted with the answer)
  const agentActivity = []; // MULTITASK: per-agent rows for this turn (persisted with the answer)
  const start = () => {
    if (!started) {
      started = true;
      assistant.clearSkeleton();
      // Content is flowing → the request is succeeding; clear any retry state.
      autoRetryCount = 0;
      cancelAutoRetry();
    }
  };

  setStreaming(true);
  // R-2: self-defending — disconnect + null any stale port BEFORE reconnecting. Every current
  // caller already cleans up first, but this drops the reliance on caller discipline: a future
  // call site that forgets the `streaming` guard can no longer orphan a live port (which would
  // leak its listeners and double-stream into the thread). cleanupPort() is idempotent.
  cleanupPort();
  streamPort = chrome.runtime.connect({ name: "AI_STREAM" });
  const thisPort = streamPort; // capture THIS turn's port so a late approval click targets it, not a newer stream

  // Frame-batched rendering: coalesce every token that arrives within one display
  // frame into a SINGLE parse+reconcile, instead of one per token. parseBlocks is
  // O(n) over the whole buffer, so per-token rendering is O(n²) and thrashes layout
  // hundreds of times/sec; flushing once per rAF caps work to the refresh rate and
  // syncs the DOM paint to the hardware vsync. Tokens still accumulate instantly into
  // the (cheap) string buffer — only the expensive render is deferred to the frame.
  let renderRaf = 0;
  let thinkDirty = false;
  let answerDirty = false;
  const flushRender = () => {
    renderRaf = 0;
    if (thinkDirty) {
      assistant.thinking(thinkBuffer);
      thinkDirty = false;
    }
    if (answerDirty) {
      assistant.render(parseBlocks(buffer), true); // PERF (#1): streaming → defer live code-block highlight
      answerDirty = false;
    }
    // CHANGE 1: no auto-follow to the bottom. The answer is read from its START — sendTurn
    // pins the question near the top on send, and the scroll-nav arrows reach the live edge.
  };
  const scheduleRender = () => {
    if (!renderRaf) renderRaf = requestAnimationFrame(flushRender);
  };
  const cancelRender = () => {
    if (renderRaf) cancelAnimationFrame(renderRaf);
    renderRaf = 0;
  };

  streamPort.onMessage.addListener((msg) => {
    switch (msg.type) {
      case "STREAM_START":
        // Auto Mode transparency: briefly show which model the router picked.
        // UI-POLISH: shared toast — the old composer hint shifted the layout under
        // the input and was invisible from the snippets view.
        if (msg.auto) showToast(`Auto → ${modelLabel(msg.provider, msg.model)}`, 2600);
        // SHOW-THINKING: tell the bubble whether THIS resolved model exposes reasoning,
        // so it shows the live thinking block or (on finish) an explanatory notice.
        assistant.setThinkingSupport(modelSupportsThinking(msg.provider, msg.model), modelLabel(msg.provider, msg.model));
        break;
      case "PING":
        break; // heartbeat — keeps the port/worker alive
      case "STATUS":
        if (!started) assistant.setStatus(msg.text);
        break;
      case "WEB_SEARCH":
        // WEB SEARCH: render "Searching the web…" / "Searched · N sources" into the
        // thinking block. start() clears the skeleton (search can precede the first token).
        start();
        assistant.webSearch(msg);
        break;
      case "THINK_DELTA":
        start();
        thinkBuffer += msg.text; // cheap append now; render coalesced to the next frame
        thinkDirty = true;
        scheduleRender();
        break;
      case "STREAM_DELTA":
        start();
        if (!answerStarted) {
          answerStarted = true;
          assistant.collapseThinking();
        }
        buffer += msg.text; // cheap append now; render coalesced to the next frame
        answerDirty = true;
        scheduleRender();
        break;
      case "STREAM_END": {
        cancelRender(); // flush the final, COMPLETE buffer synchronously (no dropped tail)
        if (thinkBuffer) assistant.thinking(thinkBuffer);
        assistant.render(parseBlocks(buffer));
        assistant.finish();
        if (msg.sources && msg.sources.length) assistant.setSources(msg.sources); // WEB SEARCH: pages used
        // Per-response token transparency: the worker reports usage on STREAM_END.
        const tok = msg.usage ? (Number(msg.usage.in) || 0) + (Number(msg.usage.out) || 0) : 0;
        if (tok > 0) showResponseTokens(assistant.node, tok);
        // APP CONNECTIVITY: persist a compact record of any tool activity so a reload
        // shows what the assistant did (chips are rebuilt in restoreChat).
        const toolsRec = toolActivity.length
          ? toolActivity.map((t) => ({ name: t.name, args: t.args, status: t.status, summary: t.summary || "" }))
          : undefined;
        const srcRec = msg.sources && msg.sources.length ? msg.sources : undefined; // WEB SEARCH: persist pages used
        const agentsRec = agentActivity.length ? agentActivity.map((a) => ({ label: a.label, ok: a.ok })) : undefined; // MULTITASK
        if (buffer.trim() || toolsRec || srcRec || agentsRec)
          recordChat({ role: "assistant", text: buffer, tokens: tok || undefined, tools: toolsRec, sources: srcRec, agents: agentsRec });
        autoRetryCount = 0;
        currentAssistant = null;
        setStreaming(false);
        if (buffer.trim() || toolsRec) placeRetryButton(assistant.node); // recorded answer → inline Retry icon
        cleanupPort();
        break;
      }
      case "AGENT_START":
        start(); // agents running implies the request succeeded — clear the skeleton
        assistant.agentStart(msg.id, msg.label);
        agentActivity.push({ id: msg.id, label: msg.label || "Agent", ok: false });
        break;
      case "AGENT_END": {
        assistant.agentEnd(msg.id, msg.ok);
        const rec = agentActivity.find((a) => a.id === msg.id);
        if (rec) rec.ok = !!msg.ok;
        break;
      }
      case "TOOL_CALL":
        start(); // a tool call implies the request succeeded — clear the skeleton
        assistant.toolCall(msg.id, msg.name, msg.args);
        toolActivity.push({ id: msg.id, name: msg.name, args: msg.args || {}, status: "pending" });
        break;
      case "TOOL_AWAITING_APPROVAL":
        assistant.toolApproval(msg.id, msg.name, (approve) => {
          // Post to THIS turn's port. If it's already disconnected the worker auto-denies
          // (abort/timeout), so a dropped decision can never execute an unapproved action.
          try { thisPort.postMessage({ type: "TOOL_DECISION", id: msg.id, approve }); } catch (_) {}
        });
        break;
      case "TOOL_RESULT": {
        assistant.toolResult(msg.id, msg.ok, msg.denied, msg.summary);
        const rec = toolActivity.find((t) => t.id === msg.id);
        if (rec) { rec.status = msg.ok ? "done" : msg.denied ? "denied" : "failed"; rec.summary = msg.summary || ""; }
        break;
      }
      case "ERROR":
        cancelRender(); // drop any pending frame → don't render into the error card
        handleStreamFailure(assistant, msg.error || { code: "UNKNOWN" }, buffer.trim().length > 0);
        break;
    }
  });

  streamPort.onDisconnect.addListener(() => {
    cancelRender(); // drop any pending frame → don't render into a removed/failed bubble
    if (currentAssistant) {
      handleStreamFailure(
        assistant,
        { code: "OFFLINE", message: "Connection dropped mid-stream.", retryable: true },
        buffer.trim().length > 0
      );
    } else {
      setStreaming(false);
    }
  });

  streamPort.postMessage(payload);
}

// Error-card Retry. Remove the errored bubble that hosts the clicked card BEFORE
// re-firing, so the fresh answer doesn't stream in BELOW a now-stale error card —
// and so a second click on that superseded card can't persist a DUPLICATE
// assistant record (errored turns aren't in chatLog, so only the DOM node needs
// dropping; contrast retryLatest, which also splices the record). closest() targets
// the exact clicked bubble, so a later good answer below it stays put. The
// no-event fallback preserves the original re-fire-only behavior.
function retryLast(e) {
  if (!lastAnalyze || streaming) return;
  const btn = e && e.currentTarget;
  const bubble = btn && btn.closest ? btn.closest(".msg.assistant") : null;
  if (bubble) bubble.remove();
  runAnalysis(lastAnalyze);
}

// ---- Per-response Retry button (regenerate the latest answer in place) ------
// Circular-arrow icon for the Retry affordance (static, trusted markup).
const RETRY_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';

// Only the LATEST completed answer carries a Retry button; cleared whenever a new stream
// starts (runAnalysis) so it's hidden during streaming and never lingers on an older answer.
function clearRetryButtons() {
  els.thread.querySelectorAll(".retry-btn").forEach((n) => n.remove());
}

// Append a Retry button below the answer text, ABOVE the hover copy/read-aloud row.
// SIMPLIFIED Retry control — an icon-only button (circular-arrows glyph), styled exactly like
// its siblings (copy / read-aloud are .tool-btn) and injected INTO the same .msg-actions row.
// Behavior unchanged: still calls retryLatest (regenerate the latest answer in place); gating
// (latest completed answer only, cleared while streaming) is unchanged.
function placeRetryButton(wrap) {
  clearRetryButtons();
  if (!wrap || !lastAnalyze) return; // no stored payload → no button
  const actions = wrap.querySelector(".msg-actions");
  if (!actions) return; // assistant rows always have one — defensive
  const btn = toolButton(RETRY_SVG, "Retry"); // identical .tool-btn treatment to copy / read-aloud
  btn.classList.add("retry-btn"); // marker so clearRetryButtons can find + remove it
  btn.addEventListener("click", retryLatest); // SAME handler
  actions.appendChild(btn); // inline, directly beside copy / read-aloud
}

// Replace the latest answer IN PLACE: drop its bubble + chatLog record, then re-fire the
// EXACT same stored payload through the shared request path (runAnalysis). The user prompt
// above is untouched → never re-sent. The new answer streams into the same position with the
// normal skeleton loader; the Retry button reappears on its completion. Cancellation of any
// in-flight request is structural — the button only exists after STREAM_END, and runAnalysis
// clears it for the duration of the next stream — plus stopAnalysis covers new-send/panel-close.
function retryLatest() {
  if (streaming || !lastAnalyze) return; // hidden while streaming / no payload — double-guarded
  const wraps = els.thread.querySelectorAll(".msg.assistant");
  const lastWrap = wraps[wraps.length - 1];
  if (lastWrap) lastWrap.remove();
  for (let i = chatLog.length - 1; i >= 0; i--) {
    if (chatLog[i].role === "assistant") { chatLog.splice(i, 1); break; } // drop the replaced answer's record
  }
  persistChat();
  runAnalysis(lastAnalyze); // same payload, via the existing request function — no duplication
}

// ---- Network drop → auto-retry with a countdown banner ---------------------

// Decide between an auto-retry (transient network code, nothing streamed yet,
// under the cap) and a terminal error card.
function handleStreamFailure(assistantObj, error, hasContent) {
  currentAssistant = null;
  setStreaming(false);
  cleanupPort();
  const code = (error && error.code) || "UNKNOWN";
  const canRetry =
    NETWORK_RETRY_CODES.has(code) && !hasContent && lastAnalyze && autoRetryCount < MAX_AUTO_RETRY;
  if (canRetry) {
    autoRetryCount += 1;
    assistantObj.remove(); // remove the empty failed bubble; the retry makes a fresh one
    startAutoRetry();
  } else {
    assistantObj.error(error || { code: "UNKNOWN" }); // partial answer / non-network → red card
    autoRetryCount = 0;
    hideRetryBanner();
  }
}

// 3 → 2 → 1 countdown, then re-fire the EXACT same ANALYZE payload.
function startAutoRetry() {
  let remaining = 3;
  showRetryBanner(`Connection lost. Retrying in ${remaining}s…`);
  clearInterval(retryTimer);
  retryTimer = setInterval(() => {
    remaining -= 1;
    if (remaining > 0) {
      els.retryText.textContent = `Connection lost. Retrying in ${remaining}s…`;
      return;
    }
    clearInterval(retryTimer);
    retryTimer = null;
    hideRetryBanner();
    if (lastAnalyze) runAnalysis(lastAnalyze); // re-fire the identical payload
  }, 1000);
}

function showRetryBanner(text) {
  els.retryText.textContent = text;
  els.retryBanner.classList.add("show");
  els.retryBanner.removeAttribute("inert"); // make the × focusable only while shown
}
function hideRetryBanner() {
  els.retryBanner.classList.remove("show");
  els.retryBanner.setAttribute("inert", ""); // off-screen → non-interactive, unfocusable
}
// User dismissed the countdown (× button) or started something new.
function cancelAutoRetry() {
  if (retryTimer) {
    clearInterval(retryTimer);
    retryTimer = null;
  }
  hideRetryBanner();
}

function stopAnalysis() {
  autoRetryCount = 0;
  cancelAutoRetry();
  if (currentAssistant) {
    currentAssistant.finish(true); // cancelled → suppress the "doesn't share thinking" notice
    currentAssistant = null;
  }
  if (streamPort) {
    try {
      streamPort.postMessage({ type: "CANCEL" });
    } catch (_) {}
    cleanupPort();
  }
  setStreaming(false);
}

function cleanupPort() {
  if (streamPort) {
    try {
      streamPort.disconnect();
    } catch (_) {}
    streamPort = null;
  }
}

function setStreaming(on) {
  streaming = on;
  els.sendBtn.classList.toggle("is-streaming", on);
  els.sendBtn.setAttribute("data-tooltip", on ? "Stop" : "Send"); // UI-POLISH: themed tooltip
  els.sendBtn.setAttribute("aria-label", on ? "Stop" : "Send");
  els.sendBtn.disabled = false;
  if (!on) updateSendEnabled();
}

function doClearChat() {
  if (streaming) stopAnalysis();
  chatEpoch++; // invalidate any in-flight one-shot (image gen) so it can't re-populate the cleared log
  cancelAutoRetry();
  stopSpeaking();
  els.thread.querySelectorAll(".msg").forEach((n) => n.remove());
  hideScrollNav(); // cleared thread → no scroll affordances
  chatLog = [];
  chrome.storage.local.remove(CHAT_KEY).catch(() => {});
  chrome.storage.session.remove(CHAT_SCROLL_KEY).catch(() => {}); // forget the saved scroll spot
  lastAnalyze = null; // GC-FIX: drop the retained ANALYZE payload (scraped page text) so it can be collected
  if (!els.empty) {
    els.empty = buildEmpty(); // greeting + cards follow the current selection/mode
    els.thread.appendChild(els.empty);
  }
}

// ---- Chat persistence (chrome.storage.local — survives panel close / exit) --

// PERF (#2): back up the un-sent draft to session storage at most once per ~300ms instead of on
// every keystroke. Flushed immediately on panel hide (see the visibilitychange handler).
function saveDraftDebounced() {
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => {
    chrome.storage.session.set({ activePromptDraft: els.prompt.value }).catch(() => {});
  }, 300);
}

// FIX (#3): persist the conversation, degrading gracefully on a quota error (usually big base64
// images). If the full write fails, retry a LIGHTENED copy with image payloads stripped so the
// TEXT history still survives a reload; the images stay in memory for the rest of the session.
function persistChat() {
  chrome.storage.local.set({ [CHAT_KEY]: chatLog }).catch(() => {
    // Quota (usually big base64 images, occasionally large pastes) → retry a lightened copy:
    // drop image payloads and shrink pasted text to the on-screen preview length.
    const lite = chatLog.map((r) => {
      if (!r) return r;
      let out = r;
      if (r.image || (r.images && r.images.length)) out = { ...out, image: undefined, images: undefined, imagesDropped: true };
      if (Array.isArray(r.pastes) && r.pastes.some((t) => t && t.length > PASTE_PREVIEW_CHARS))
        out = { ...out, pastes: r.pastes.map((t) => (t || "").slice(0, PASTE_PREVIEW_CHARS)) };
      return out;
    });
    chrome.storage.local.set({ [CHAT_KEY]: lite }).catch(() => {}); // give up quietly if even text won't fit
  });
}

function recordChat(rec) {
  chatLog.push(rec);
  if (chatLog.length > MAX_CHAT) chatLog = chatLog.slice(-MAX_CHAT);
  persistChat();
}

// Re-render a saved conversation on panel open. Reuses the exact same renderers as
// live chat, so code cards / copy / read-aloud all work on restored messages.
// SEC: a stored image string must be an image data URL before it becomes an <img> src.
const isImageDataUrl = (u) => typeof u === "string" && /^data:image\//.test(u);
function restoreChat(saved) {
  if (!Array.isArray(saved) || !saved.length) return Promise.resolve();
  chatLog = saved.slice(-MAX_CHAT);
  const pending = []; // resolves once every message has rendered → safe to restore scroll
  // Rebuild silently: each bubble scrolls INSTANTLY here (see scrollIntoView in the
  // add*/create* helpers) so a long history doesn't fire a cascade of smooth scrolls
  // that fight the restoreScrollPosition() landing below.
  restoringChat = true;
  for (const rec of chatLog) {
    if (rec.role === "user") {
      // SEC (defense-in-depth): persisted chat is written only by the trusted panel, but
      // validate the shape at this storage-read boundary before anything becomes an <img> src.
      const imgs = (Array.isArray(rec.images) ? rec.images : []).filter(isImageDataUrl);
      if (imgs.length) addUserImagesMessage(imgs, rec.text || "", rec.pastes);
      else if (Array.isArray(rec.pastes) && rec.pastes.length) addUserPasteMessage(rec.pastes, rec.text || "");
      else if (isImageDataUrl(rec.image)) addUserImageMessage(rec.image, rec.text || "");
      else addUserMessage(rec.text || "");
    } else if (rec.role === "assistant") {
      if (rec.image || (rec.gen && rec.imagesDropped)) {
        addAssistantImageRestore(isImageDataUrl(rec.image) ? rec.image : null); // IMG-GEN: restore a generated image (or its placeholder)
      } else {
        const a = createAssistantMessage();
        a.clearSkeleton();
        // APP CONNECTIVITY: rebuild tool chips (static, final state — no approval card).
        if (Array.isArray(rec.tools)) {
          rec.tools.forEach((t, i) => {
            if (!t || typeof t !== "object" || !t.name) return; // skip a corrupt persisted entry, don't abort restore
            const cid = "r" + i;
            a.toolCall(cid, t.name, t.args || {});
            const st = t.status || "done";
            a.toolResult(cid, st === "done", st === "denied", t.summary || "");
          });
        }
        if (Array.isArray(rec.agents)) a.agentRestore(rec.agents); // MULTITASK: rebuild the agent rows
        // PERF: parse each saved message on the worker thread so reopening a long
        // history doesn't block the main thread / freeze animations. Bubbles are
        // created in order synchronously; each fills in when its parse resolves.
        pending.push(
          parseBlocksAsync(rec.text || "").then((blocks) => {
            a.render(blocks);
            a.finish();
            if (Array.isArray(rec.sources)) a.setSources(rec.sources); // WEB SEARCH: restore the Sources list
            if (rec.tokens) showResponseTokens(a.node, rec.tokens); // restore the per-response token line
          })
        );
      }
    }
  }
  restoringChat = false;
  return Promise.all(pending);
}

// ---- Empty-state suggestion prompts ----------------------------------------
// Stacked starter cards (icon + title + subtitle). Clicking one sends that prompt through the
// normal path (so the image card's natural-language ask routes to image generation). Themed + animated via CSS.
const SUGG_ICONS = {
  code:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/></svg>',
  braces: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1M16 3h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  check:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  image:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>'
};
// Discovery cards — shown on the empty screen when NO selection is captured yet
// (nothing context-specific to act on). The image card lives ONLY here: a generated
// picture isn't relevant once you're reviewing code / a log / a ticket.
const SUGG_DISCOVERY = [
  { icon: "code",   title: "Build a Python calculator", sub: "A CLI app with + − × ÷",        prompt: "Write a small Python command-line calculator that supports +, -, *, and / with input validation." },
  { icon: "braces", title: "Write & explain a regex",   sub: "Match emails, then break it down", prompt: "Write a regular expression that matches valid email addresses, then explain each part of it." },
  { icon: "search", title: "Track down a bug",          sub: "Common causes and fixes",         prompt: "Walk me through debugging a Python IndexError — the common causes and how to fix each one." },
  { icon: "check",  title: "Generate unit tests",       sub: "Happy paths + edge cases",        prompt: "Show me how to write thorough unit tests for a function, covering happy paths, edge cases, and error handling." },
  { icon: "image",  title: "Generate an image",         sub: "Just ask — a watercolor fox",     prompt: "Draw a watercolor painting of a fox in a misty forest at dawn" }
];

// MODE-AWARE quick actions — shown when a selection IS loaded. Each prompt acts on
// the captured selection (attached automatically as context on send), so a tap is a
// one-shot, page-tailored request. The detected mode is free (content.js → worker).
const SUGG_BY_MODE = {
  "github-pr": { greet: "Reviewing this PR?", cards: [
    { icon: "search", title: "Review for bugs",  sub: "Logic, edge cases, risk", prompt: "Do a senior code review of the selected change: flag bugs, logic errors, edge cases, and risky edits, with specific line-level notes." },
    { icon: "check",  title: "Suggest tests",    sub: "What this change needs",  prompt: "Suggest the tests this change needs — happy paths, edge cases, and regressions it should guard against." },
    { icon: "code",   title: "Explain the diff", sub: "What changed and why",    prompt: "Explain what this change does and why, in plain language, and call out anything surprising or risky." },
    { icon: "braces", title: "Security pass",    sub: "Vulns & unsafe patterns", prompt: "Review the selected code for security issues: injection, auth/authz gaps, unsafe input handling, secret exposure, and unsafe dependencies." }
  ] },
  "github-code": { greet: "Working with this code?", cards: [
    { icon: "search", title: "Explain it",  sub: "Step by step",          prompt: "Explain what the selected code does, step by step, including any non-obvious behavior." },
    { icon: "code",   title: "Optimize it", sub: "Clarity & performance", prompt: "Improve the selected code for readability, correctness, and performance — show the refactored version and what changed." },
    { icon: "check",  title: "Add tests",   sub: "Happy paths + edges",   prompt: "Write thorough unit tests for the selected code, covering happy paths, edge cases, and error handling." },
    { icon: "braces", title: "Find bugs",   sub: "What could break",      prompt: "Find bugs and edge cases in the selected code that could cause incorrect behavior or crashes." }
  ] },
  logs: { greet: "Debugging this error?", cards: [
    { icon: "search", title: "Diagnose it",       sub: "What this means",    prompt: "Diagnose this error / stack trace: what it means, the most likely causes, and how to confirm each." },
    { icon: "braces", title: "Find root cause",   sub: "Trace it back",      prompt: "Work backward from this stack trace to the most likely root cause and explain the reasoning." },
    { icon: "check",  title: "Suggest a fix",     sub: "Concrete steps",     prompt: "Suggest concrete fixes for this error, with code where relevant, and how to verify the fix works." },
    { icon: "code",   title: "Explain the trace", sub: "Frame by frame",     prompt: "Walk through this stack trace frame by frame and explain what each one tells us." }
  ] },
  ticket: { greet: "Planning this ticket?", cards: [
    { icon: "code",   title: "Implementation plan", sub: "A build blueprint",  prompt: "Turn this ticket into a concrete implementation plan: the approach, the files/areas to touch, and the order of work." },
    { icon: "braces", title: "Break into subtasks", sub: "Bite-sized steps",   prompt: "Break this ticket into small, well-scoped subtasks that could each be a single commit." },
    { icon: "search", title: "Edge cases",          sub: "What to handle",     prompt: "List the edge cases, failure modes, and acceptance criteria this ticket should account for." },
    { icon: "check",  title: "Estimate complexity", sub: "Effort & unknowns",  prompt: "Estimate the complexity and risk of this ticket, and call out unknowns to clarify before starting." }
  ] },
  generic: { greet: "Ask about your selection", cards: [
    { icon: "search", title: "Explain this", sub: "In plain language", prompt: "Explain the selected text clearly and concisely." },
    { icon: "code",   title: "Improve it",   sub: "Cleaner & clearer",  prompt: "Suggest improvements to the selected text or code and show the improved version." },
    { icon: "braces", title: "Find issues",  sub: "Bugs & gaps",        prompt: "Point out problems, bugs, or gaps in the selected text or code." },
    { icon: "check",  title: "Summarize it", sub: "The key points",     prompt: "Summarize the key points of the selected text." }
  ] }
};

// Greeting + cards for the empty state, driven by the captured selection's mode.
function emptyState() {
  const set = currentContext && (SUGG_BY_MODE[currentContext.mode] || SUGG_BY_MODE.generic);
  if (set) return { title: set.greet, sub: "Tap a quick action — it uses your selection — or ask your own.", cards: set.cards };
  return { title: "How can I help?", sub: "Highlight code on any page and tap ✦ — or start with one of these:", cards: SUGG_DISCOVERY };
}

function renderSuggestions(container) {
  if (!container) return;
  container.textContent = "";
  const frag = document.createDocumentFragment();
  for (const s of emptyState().cards) {
    const btn = el("button", "suggestion");
    btn.type = "button";
    const icon = el("span", "suggestion-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = SUGG_ICONS[s.icon] || SUGG_ICONS.code; // static, trusted markup
    const text = el("span", "suggestion-text");
    const title = el("span", "suggestion-title");
    title.textContent = s.title;
    const sub = el("span", "suggestion-sub");
    sub.textContent = s.sub;
    text.append(title, sub);
    btn.append(icon, text);
    btn.addEventListener("click", () => useSuggestion(s.prompt));
    frag.appendChild(btn);
  }
  container.appendChild(frag);
}

// Re-sync the live empty state (greeting + cards) to the current selection/mode.
// No-op once a conversation starts (hideEmpty nulls els.empty).
function refreshEmpty() {
  if (!els.empty) return;
  const { title, sub } = emptyState();
  const t = els.empty.querySelector(".empty-title"); if (t) t.textContent = title;
  const p = els.empty.querySelector(".empty-sub"); if (p) p.textContent = sub;
  const sugg = els.empty.querySelector(".suggestions"); if (sugg) renderSuggestions(sugg);
}

// Fill the composer with a starter prompt and send it through the normal pipeline
// (onSend handles /image detection, key checks, streaming, etc.).
function useSuggestion(prompt) {
  if (streaming || generatingImage) return;
  els.prompt.value = prompt;
  autoGrow();
  updateSendEnabled();
  onSend();
}

// ---- Slash commands (the "/" menu) -----------------------------------------
// Typing "/" in the composer opens a clickable, keyboard-navigable command menu (Claude-style),
// so /image (and the other actions) are discoverable instead of hidden. Arg commands (image)
// fill the composer for you to complete; action commands run immediately on select.
const SLASH_COMMANDS = [
  { name: "image", label: "Generate an image", arg: true,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>' },
  { name: "capture", label: "Capture a screen area", run: () => startCapture(),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>' },
  { name: "email", label: "Send an email", run: () => startComposerWith("Email "),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/></svg>' },
  { name: "note", label: "Make a task", run: () => startComposerWith("Make a task to "),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
  { name: "snippets", label: "View saved snippets", run: () => setSnippetsView(true),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l8-4 8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4"/><path d="M4 17l8 4 8-4"/></svg>' },
  { name: "clear", label: "Clear the conversation", run: () => confirmClearChat(),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>' },
  { name: "settings", label: "Open settings", run: () => openSettings(),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>' }
];

let slashEl = null;     // the menu element
let slashItems = [];    // [{ cmd, el }] currently shown
let slashActive = -1;
let slashOpen = false;

function setupSlashMenu() {
  const inputRow = els.prompt.closest(".input-row");
  if (!inputRow) return;
  slashEl = el("div", "slash-menu");
  slashEl.hidden = true;
  slashEl.setAttribute("role", "listbox");
  slashEl.setAttribute("aria-label", "Slash commands");
  inputRow.appendChild(slashEl);
  // Outside click closes it (item selection uses mousedown + preventDefault, so it never blurs).
  document.addEventListener("mousedown", (e) => {
    if (slashOpen && !slashEl.contains(e.target) && e.target !== els.prompt) closeSlashMenu();
  });
}

// Show/filter/hide based on the composer value: menu appears for "/" + a partial command name
// (single line, no argument yet). Once you type a space (the argument), it hides.
function updateSlashMenu() {
  if (!slashEl) return;
  const m = els.prompt.value.match(/^\/(\w*)$/);
  if (!m) { closeSlashMenu(); return; }
  const q = m[1].toLowerCase();
  const matches = SLASH_COMMANDS.filter((c) => c.name.startsWith(q));
  if (!matches.length) { closeSlashMenu(); return; }
  renderSlashMenu(matches);
}

function renderSlashMenu(cmds) {
  slashEl.textContent = "";
  slashItems = cmds.map((cmd) => {
    const item = el("div", "slash-item");
    item.setAttribute("role", "option");
    const icon = el("span", "slash-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = cmd.icon; // static, trusted markup
    const text = el("span", "slash-text");
    const name = el("span", "slash-name");
    const slash = el("span", "slash-slash");
    slash.textContent = "/";
    name.append(slash, document.createTextNode(cmd.name));
    const desc = el("span", "slash-desc");
    desc.textContent = cmd.label;
    text.append(name, desc);
    item.append(icon, text);
    const rec = { cmd, el: item };
    item.addEventListener("mousedown", (e) => { e.preventDefault(); selectSlash(cmd); }); // beat the blur
    item.addEventListener("mouseenter", () => setSlashActive(slashItems.indexOf(rec)));
    slashEl.appendChild(item);
    return rec;
  });
  slashActive = 0;
  paintSlashActive();
  slashEl.hidden = false;
  slashOpen = true;
}

function paintSlashActive() {
  slashItems.forEach((it, i) => {
    const on = i === slashActive;
    it.el.classList.toggle("active", on);
    it.el.setAttribute("aria-selected", on ? "true" : "false");
  });
}
function setSlashActive(i) {
  if (i < 0 || i >= slashItems.length || i === slashActive) return;
  slashActive = i;
  paintSlashActive();
}
function moveSlashActive(delta) {
  if (!slashItems.length) return;
  slashActive = (slashActive + delta + slashItems.length) % slashItems.length;
  paintSlashActive();
  slashItems[slashActive].el.scrollIntoView({ block: "nearest" });
}
function closeSlashMenu() {
  if (!slashOpen) return;
  slashEl.hidden = true;
  slashOpen = false;
  slashActive = -1;
  slashItems = [];
}
// Prefill the composer with a natural-language starter (used by /email, /note) and
// place the caret at the end so the user just keeps typing.
function startComposerWith(text) {
  els.prompt.value = text;
  els.prompt.focus();
  autoGrow();
  updateSendEnabled();
  const n = els.prompt.value.length;
  try { els.prompt.setSelectionRange(n, n); } catch (_) {}
}

function selectSlash(cmd) {
  closeSlashMenu();
  if (cmd.arg) {
    els.prompt.value = "/" + cmd.name + " "; // fill the command; you type the argument, Enter sends
    els.prompt.focus();
    autoGrow();
    updateSendEnabled();
  } else {
    els.prompt.value = "";
    autoGrow();
    updateSendEnabled();
    clearTimeout(draftSaveTimer);
    chrome.storage.session.remove("activePromptDraft").catch(() => {});
    cmd.run();
  }
}

// Build the empty-state placeholder (brand mark + greeting + suggestion cards).
// Greeting + cards come from emptyState() so they reflect the current selection/mode.
function buildEmpty() {
  const { title, sub } = emptyState();
  const s = el("section", "empty");
  s.id = "empty";
  const logo = el("div", "empty-logo");
  logo.setAttribute("aria-hidden", "true");
  logo.innerHTML = BRAND_SVG; // static, trusted markup
  const t = el("p", "empty-title");
  t.textContent = title;
  const p = el("p", "empty-sub");
  p.textContent = sub;
  const sugg = el("div", "suggestions");
  renderSuggestions(sugg);
  s.append(logo, t, p, sugg);
  return s;
}

// ---- Messages --------------------------------------------------------------

function hideEmpty() {
  if (els.empty) {
    els.empty.remove();
    els.empty = null;
  }
}
// Smooth scroll unless the OS asks to reduce motion (then an instant jump). The
// MediaQueryList is cached because scrollBehavior() is polled once per stream frame;
// `.matches` is a cheap read.
const REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
function scrollBehavior() {
  return REDUCE_MOTION.matches ? "auto" : "smooth";
}
// Glide the thread to the live edge — smooth, never a hard scrollTop snap (that
// instant "teleport" the moment a response began was the bug). Called once per
// frame while a stream stays pinned to the bottom; a repeated smooth scrollTo
// retargets the in-flight animation, so the view tracks the growing text instead
// of restarting jarringly each frame.
function scrollThread() {
  els.thread.scrollTo({ top: els.thread.scrollHeight, behavior: scrollBehavior() });
}
function isNearBottom() {
  const t = els.thread;
  return t.scrollHeight - t.scrollTop - t.clientHeight < 80;
}
// CHANGE 1: pin the given user bubble near the TOP of the thread viewport so a fresh answer
// streams in below it and reads from the start. block:"start" aligns the bubble's top (its
// .msg padding gives natural breathing room). Early in a stream the answer may be too short
// to push the question all the way up; the browser clamps at scrollHeight and it settles at
// the top as the answer grows. Live send only (restore has its own restoreScrollPosition()).
function pinQuestionToTop(wrap) {
  if (!wrap || restoringChat) return;
  wrap.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
}

// ---- Scroll-position memory (survives panel close, via storage.session) -----

function snapshotScroll() {
  return { top: els.thread.scrollTop, atBottom: isNearBottom() };
}
// Debounced save on scroll. storage.session has no write-rate quota (in-memory).
function saveScrollPosition() {
  clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => {
    chrome.storage.session.set({ [CHAT_SCROLL_KEY]: snapshotScroll() }).catch(() => {});
  }, 250);
}
// Restore after the conversation has re-rendered. atBottom is honored explicitly so
// "I was at the bottom" survives tiny height differences; otherwise clamp the pixel
// offset to the (possibly shorter) new content height.
async function restoreScrollPosition() {
  const d = await chrome.storage.session.get(CHAT_SCROLL_KEY).catch(() => ({}));
  const saved = d[CHAT_SCROLL_KEY];
  if (!saved) return;
  requestAnimationFrame(() => {
    els.thread.scrollTop = saved.atBottom
      ? els.thread.scrollHeight
      : Math.min(saved.top || 0, els.thread.scrollHeight);
  });
}
// ANIM: a single centered scroll affordance that appears only after a SUSTAINED scroll (never
// two at once, never persistent) and auto-hides when scrolling stops. Down-scroll reveals the
// down arrow (→ bottom); up-scroll the up arrow (→ top); reversing direction or reaching the edge
// swaps/hides it. SCROLL_SHOW_DELAY = how long you must keep scrolling before it appears;
// SCROLL_IDLE_HIDE = how long after you stop before it fades. Both tunable.
const NEAR_EDGE = 24;            // px tolerance at an edge
const SCROLL_SHOW_DELAY = 800;  // ms of CONTINUOUS scrolling in a direction before the arrow shows
const SCROLL_IDLE_HIDE = 2500;  // ms after scrolling stops → fade the arrow away
let lastScrollTop = 0;
let navDir = "none";            // direction the current reveal matches
let navDirStart = 0;            // when the current-direction scroll began (sustained-scroll gate)
let navIdleTimer = null;
function hideScrollNav() {
  clearTimeout(navIdleTimer);
  navIdleTimer = null;
  navDir = "none";
  els.scrollLatest.hidden = true;
  els.backToTop.hidden = true;
}
function updateScrollButtons() {
  const st = els.thread.scrollTop;
  const dir = st < lastScrollTop ? "up" : st > lastScrollTop ? "down" : "none";
  lastScrollTop = st;
  if (dir === "none") return;
  // Every scroll postpones the idle auto-hide → the arrow is never persistent.
  clearTimeout(navIdleTimer);
  navIdleTimer = setTimeout(hideScrollNav, SCROLL_IDLE_HIDE);
  // Nothing to offer when heading into the edge that way.
  const canGo = dir === "down" ? !isNearBottom() : st > NEAR_EDGE;
  if (!canGo) { hideScrollNav(); return; }
  if (dir !== navDir) {            // (re)started a direction → restart the sustained-scroll clock; show nothing yet
    navDir = dir;
    navDirStart = performance.now();
    els.scrollLatest.hidden = true;
    els.backToTop.hidden = true;
    return;
  }
  // Sustained in this direction past the delay → reveal exactly the ONE matching arrow.
  if (performance.now() - navDirStart >= SCROLL_SHOW_DELAY) {
    els.scrollLatest.hidden = dir !== "down";
    els.backToTop.hidden = dir !== "up";
  }
}

function addUserMessage(text) {
  hideEmpty();
  const wrap = el("article", "msg user");
  const role = el("div", "role");
  role.textContent = "You";
  const content = el("div", "content");
  const p = el("p", "md-p");
  p.textContent = text;
  content.appendChild(p);
  wrap.append(role, content);
  wrap.appendChild(makeUserEditAction(wrap)); // Feature 3: hover edit-&-resend affordance
  els.thread.appendChild(wrap);
  // Reveal the new bubble by gently sliding it into view (block:"end") rather than
  // snapping the container. Smooth on the live path; instant while restoreChat()
  // rebuilds history so it can't fight restoreScrollPosition().
  wrap.scrollIntoView({ behavior: restoringChat ? "auto" : scrollBehavior(), block: "end" });
  return wrap; // CHANGE 1: sendTurn pins this bubble to the top of the viewport
}

// A user message carrying a captured image (visual snip) + optional prompt text.
function addUserImageMessage(dataUrl, text) {
  hideEmpty();
  const wrap = el("article", "msg user");
  const role = el("div", "role");
  role.textContent = "You";
  const content = el("div", "content");
  const img = el("img", "msg-image");
  img.src = dataUrl; // a self-captured data URL (image only — never innerHTML)
  img.alt = "Captured area";
  content.appendChild(img);
  if (text) {
    const p = el("p", "md-p");
    p.textContent = text;
    content.appendChild(p);
  }
  wrap.append(role, content);
  wrap.appendChild(makeUserEditAction(wrap)); // Feature 3: hover edit-&-resend affordance
  els.thread.appendChild(wrap);
  // Reveal the new bubble by gently sliding it into view (block:"end") rather than
  // snapping the container. Smooth on the live path; instant while restoreChat()
  // rebuilds history so it can't fight restoreScrollPosition().
  wrap.scrollIntoView({ behavior: restoringChat ? "auto" : scrollBehavior(), block: "end" });
}

// A user message carrying one or more pasted images + optional prompt text.
function addUserImagesMessage(dataUrls, text, pastes) {
  hideEmpty();
  const wrap = el("article", "msg user");
  const role = el("div", "role");
  role.textContent = "You";
  const content = el("div", "content");
  const gallery = el("div", "msg-image-gallery");
  dataUrls.forEach((url) => {
    const img = el("img", "msg-image");
    img.src = url; // a base64 data URL (image only — never innerHTML)
    img.alt = "Pasted image";
    gallery.appendChild(img);
  });
  content.appendChild(gallery);
  appendPasteGallery(wrap, content, pastes); // SMART PASTE: any staged text chips below the images
  if (text) {
    const p = el("p", "md-p");
    p.textContent = text;
    content.appendChild(p);
  }
  wrap.append(role, content);
  wrap.appendChild(makeUserEditAction(wrap)); // Feature 3: hover edit-&-resend affordance
  els.thread.appendChild(wrap);
  wrap.scrollIntoView({ behavior: restoringChat ? "auto" : scrollBehavior(), block: "end" });
  return wrap; // CHANGE 1: sendTurn pins this bubble to the top of the viewport
}

// SMART PASTE: a user message carrying staged text paste(s) + optional prompt text.
function addUserPasteMessage(pastes, text) {
  hideEmpty();
  const wrap = el("article", "msg user");
  const role = el("div", "role");
  role.textContent = "You";
  const content = el("div", "content");
  appendPasteGallery(wrap, content, pastes);
  if (text) {
    const p = el("p", "md-p");
    p.textContent = text;
    content.appendChild(p);
  }
  wrap.append(role, content);
  wrap.appendChild(makeUserEditAction(wrap)); // Feature 3: hover edit-&-resend affordance
  els.thread.appendChild(wrap);
  wrap.scrollIntoView({ behavior: restoringChat ? "auto" : scrollBehavior(), block: "end" });
  return wrap; // CHANGE 1: sendTurn pins this bubble to the top of the viewport
}

// Render static (no-✕) pasted-text chips into a message bubble. Reuses buildPasteChip, and
// stashes the FULL text off-DOM (fullPasteByMsg) so edit-&-resend can recover it.
function appendPasteGallery(wrap, content, pastes) {
  if (!Array.isArray(pastes) || !pastes.length) return;
  fullPasteByMsg.set(wrap, pastes.slice());
  const gallery = el("div", "msg-paste-gallery");
  pastes.forEach((t) => gallery.appendChild(buildPasteChip(t, null)));
  content.appendChild(gallery);
}

function createAssistantMessage() {
  hideEmpty();

  const wrap = el("article", "msg assistant");
  const role = el("div", "role");
  role.textContent = "Companion";

  const status = el("div", "status");
  status.hidden = true;

  const skeleton = el("div", "skeleton");
  skeleton.append(el("div", "sk-line w1"), el("div", "sk-line w2"), el("div", "sk-line w3"));

  // Content starts as an absolutely-stacked "text layer" over the skeleton so the
  // two can cross-dissolve on the first token (see clearSkeleton / styles.css).
  const content = el("div", "content text-layer");

  // Relative wrapper so the absolute text layer aligns to the skeleton's box (not
  // the whole message — the role label sits above this).
  const msgBody = el("div", "msg-body");
  msgBody.append(skeleton, content);

  // APP CONNECTIVITY: tool-activity area — chips (running → done/denied/failed) and the
  // in-thread approval card for side-effecting actions. Sits above the answer text.
  const toolArea = el("div", "tool-area");
  toolArea.hidden = true;
  const toolChips = new Map(); // id → { chip, label, icon, name, args, card? }

  const actions = el("div", "msg-actions");
  const speakBtn = toolButton(ICON.speaker, "Read aloud");
  const copyBtn = toolButton(ICON.copy, "Copy response");
  actions.append(speakBtn, copyBtn);
  speakBtn.addEventListener("click", () => toggleSpeak(speakBtn, () => messageText(content)));
  copyBtn.addEventListener("click", () => copyToClipboard(messageText(content, true), copyBtn)); // BUG-FIX: include code blocks

  wrap.append(role, status, toolArea, msgBody, actions);
  els.thread.appendChild(wrap);
  // Reveal the new bubble by gently sliding it into view (block:"end") rather than
  // snapping the container. Smooth on the live path; instant while restoreChat()
  // rebuilds history so it can't fight restoreScrollPosition().
  wrap.scrollIntoView({ behavior: restoringChat ? "auto" : scrollBehavior(), block: "end" });

  let skeletonShown = true;
  let dissolveTimer = null;
  let finished = false;
  const caret = el("span", "caret");
  caret.setAttribute("aria-hidden", "true");

  function placeCaret() {
    if (finished) return;
    const last = content.lastElementChild;
    if (!last || last === caret || last.contains(caret)) return;
    if (last.dataset.type === "code") {
      (last.querySelector("code") || last).appendChild(caret);
    } else {
      let host = last.lastElementChild || last;
      if (host.tagName === "UL" || host.tagName === "OL") host = host.lastElementChild || host;
      host.appendChild(caret);
    }
  }
  function removeCaret() {
    if (caret.parentNode) caret.parentNode.removeChild(caret);
  }

  // Collapsible "thinking" block (Claude reasoning), lazily created above the
  // answer the first time a THINK_DELTA arrives.
  let thinkEl = null;
  let thinkBody = null;
  let thinkSupported = true;   // SHOW-THINKING: STREAM_START sets this per resolved model
  let thinkModelLabel = "";    // model name, for the "doesn't expose reasoning" notice
  let gotThinking = false;     // did any THINK_DELTA actually arrive?
  // WEB SEARCH: search-activity rows live INSIDE the think block (a sibling of thinkBody so
  // the reasoning-text overwrite never clobbers them). searchRows is a FIFO of pending
  // "Searching…" rows, resolved in order by the paired results events from the worker.
  let searchActivity = null;
  let searchRows = [];
  let gotSearch = false;
  // MULTITASK: per-agent activity rows (above the thinking block). agentRows keys by agent id.
  let agentArea = null;
  const agentRows = new Map();
  function ensureThink() {
    if (thinkEl) return;
    thinkEl = el("details", "think");
    thinkEl.open = true;
    const sum = el("summary", "think-summary");
    // SHOW-THINKING: the summary IS the toggle — a down chevron (rotates to point up
    // when open) beside a label that reflects collapsed/expanded.
    const chev = el("span", "think-chevron");
    chev.setAttribute("aria-hidden", "true");
    chev.innerHTML = CHEVRON_SVG; // static, trusted markup
    const lbl = el("span", "think-label");
    const setThinkLabel = () => { lbl.textContent = thinkEl.open ? "Hide thinking" : "Show thinking"; };
    setThinkLabel();
    thinkEl.addEventListener("toggle", setThinkLabel);
    sum.append(chev, lbl);
    thinkBody = el("div", "think-body");
    thinkEl.append(sum, thinkBody);
    wrap.insertBefore(thinkEl, status);
  }
  // WEB SEARCH: lazily create the search-activity strip at the TOP of the think block.
  function ensureSearchArea() {
    ensureThink();
    if (searchActivity) return;
    searchActivity = el("div", "search-activity");
    thinkEl.insertBefore(searchActivity, thinkBody);
  }

  // Tear down the dissolve: drop the skeleton and return the text layer to normal
  // flow (full opacity) so the bubble grows with content. Idempotent — safe mid-fade
  // (error path), when already finished, or when called instantly during restore.
  function finalizeDissolve() {
    clearTimeout(dissolveTimer);
    dissolveTimer = null;
    skeleton.remove();
    content.classList.remove("text-layer", "show");
    skeletonShown = false;
  }

  return {
    node: wrap, // exposed so the stream-end handler can attach the per-response Retry button
    remove() {
      wrap.remove(); // drop this bubble entirely (used when a network drop will auto-retry)
    },
    setStatus(text) {
      status.textContent = text;
      status.hidden = false;
    },
    clearSkeleton() {
      if (!skeletonShown) return;
      status.hidden = true;
      // Restore rebuilds history silently — skip the fade so reopening the panel
      // doesn't replay a cascade of dissolves.
      if (restoringChat) {
        finalizeDissolve();
        return;
      }
      // Cinematic cross-dissolve: the skeleton fades out as the text layer fades in
      // (opacity 0.3s, styles.css), then the skeleton is dropped and the text returns
      // to normal flow so it scales with the streaming answer.
      skeletonShown = false; // dissolving now — block a second trigger
      content.classList.add("show"); // text layer opacity 0 → 1
      skeleton.classList.add("dissolve"); // skeleton opacity 1 → 0
      dissolveTimer = setTimeout(finalizeDissolve, 300);
    },
    setThinkingSupport(ok, label) {
      // SHOW-THINKING: called at STREAM_START with the resolved model. When the model
      // doesn't expose reasoning, finish() renders an explanatory "Show thinking" notice.
      thinkSupported = ok !== false;
      thinkModelLabel = label || "";
    },
    thinking(text) {
      gotThinking = true;
      ensureThink();
      thinkBody.textContent = text;
    },
    collapseThinking() {
      if (thinkEl) thinkEl.open = false;
    },
    // WEB SEARCH: render one activity row per search — "Searching the web…" (with a spinner)
    // resolving to "Searched the web · N sources". Anthropic streams start→results live;
    // Gemini delivers only results (grounding arrives at the end), handled by the no-pending
    // branch. createElement/textContent only.
    webSearch(msg) {
      gotSearch = true;
      ensureSearchArea();
      if (msg.kind === "start") {
        const row = el("div", "search-row pending");
        const ic = el("span", "search-row-icon");
        ic.setAttribute("aria-hidden", "true");
        ic.innerHTML = GLOBE_SVG; // static, trusted markup
        const spin = el("span", "search-row-spin");
        spin.setAttribute("aria-hidden", "true");
        row.append(ic, span("search-row-label", "Searching the web…"), spin);
        searchActivity.appendChild(row);
        searchRows.push(row);
      } else if (msg.kind === "results") {
        let row = searchRows.shift();
        if (!row) {
          row = el("div", "search-row");
          const ic = el("span", "search-row-icon");
          ic.setAttribute("aria-hidden", "true");
          ic.innerHTML = GLOBE_SVG;
          row.append(ic, span("search-row-label", ""));
          searchActivity.appendChild(row);
        }
        row.classList.remove("pending");
        row.classList.add("done");
        const spin = row.querySelector(".search-row-spin");
        if (spin) spin.remove();
        const ic = row.querySelector(".search-row-icon");
        if (ic) ic.innerHTML = CHECK_SVG;
        const q = (msg.query || "").trim();
        const n = Number(msg.count) || 0;
        const lbl = row.querySelector(".search-row-label");
        if (lbl)
          lbl.textContent =
            "Searched the web" +
            (q ? " · “" + q.slice(0, 80) + "”" : "") +
            (n ? " · " + n + " source" + (n === 1 ? "" : "s") : "");
      } else if (msg.kind === "error") {
        const row = searchRows.shift();
        if (row) {
          row.classList.remove("pending");
          const spin = row.querySelector(".search-row-spin");
          if (spin) spin.remove();
          const lbl = row.querySelector(".search-row-label");
          if (lbl) lbl.textContent = "Web search unavailable";
        }
      }
    },
    // WEB SEARCH: a "Sources" list of the pages the answer used, under the reply. Links pass
    // through safeUrl() (http/https only) + rel=noopener; text-only (no remote favicons → CSP-safe).
    setSources(list) {
      if (!Array.isArray(list) || !list.length) return;
      const box = el("div", "msg-sources");
      box.append(span("msg-sources-title", "Sources"));
      const ol = el("ol", "msg-sources-list");
      let n = 0;
      for (const s of list) {
        const url = safeUrl(s && s.url);
        if (!url) continue;
        const li = el("li", "msg-sources-item");
        const a = el("a", "msg-sources-link");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = (s.title && String(s.title).trim()) || hostOf(url);
        li.append(a);
        ol.append(li);
        n++;
      }
      if (n) {
        box.append(ol);
        content.appendChild(box);
      }
    },
    // MULTITASK: one activity row per parallel agent, above the thinking block. The row goes
    // "◐ <role> — working…" → "✓ <role> — done" (or "failed"). createElement/textContent only.
    agentStart(id, label) {
      if (!agentArea) {
        agentArea = el("div", "agent-area");
        wrap.insertBefore(agentArea, status);
      }
      const row = el("div", "agent-row pending");
      const ic = el("span", "agent-row-icon");
      ic.setAttribute("aria-hidden", "true");
      ic.innerHTML = AGENT_SVG; // static, trusted markup
      const spin = el("span", "agent-row-spin");
      spin.setAttribute("aria-hidden", "true");
      const name = label || "Agent";
      row.append(ic, span("agent-row-label", name + " — working…"), spin);
      agentArea.appendChild(row);
      agentRows.set(id, { row, name });
    },
    agentEnd(id, ok) {
      const r = agentRows.get(id);
      if (!r) return;
      r.row.classList.remove("pending");
      r.row.classList.add(ok ? "done" : "failed");
      const spin = r.row.querySelector(".agent-row-spin");
      if (spin) spin.remove();
      const ic = r.row.querySelector(".agent-row-icon");
      if (ic && ok) ic.innerHTML = CHECK_SVG;
      const lbl = r.row.querySelector(".agent-row-label");
      if (lbl) lbl.textContent = r.name + (ok ? " — done" : " — failed");
    },
    agentRestore(list) {
      if (!Array.isArray(list) || !list.length) return;
      if (!agentArea) {
        agentArea = el("div", "agent-area");
        wrap.insertBefore(agentArea, status);
      }
      for (const a of list) {
        const ok = !!(a && a.ok);
        const row = el("div", "agent-row " + (ok ? "done" : "failed"));
        const ic = el("span", "agent-row-icon");
        ic.setAttribute("aria-hidden", "true");
        ic.innerHTML = ok ? CHECK_SVG : AGENT_SVG;
        const name = (a && a.label) || "Agent";
        row.append(ic, span("agent-row-label", name + (ok ? " — done" : " — failed")));
        agentArea.appendChild(row);
      }
    },
    render(blocks, live) {
      reconcile(content, blocks, live); // live=true while streaming → defer the live code block's highlight
      placeCaret();
    },
    finish(cancelled) {
      finished = true;
      removeCaret();
      finalizeDissolve(); // ensure skeleton gone + text in flow (covers fast/empty answers)
      // SHOW-THINKING: a model that doesn't expose reasoning streamed no THINK_DELTA — still
      // surface a "Show thinking" toggle, opening to a notice explaining why. Skip it on a
      // user-cancelled turn (the answer was aborted, not genuinely "thinking-less").
      if (!cancelled && !gotThinking && !gotSearch && !thinkSupported) {
        ensureThink();
        thinkEl.classList.add("think-empty");
        const m = thinkModelLabel || "This model";
        thinkBody.textContent =
          `${m} doesn't share its thinking. Pick another model other than ${m} to watch it reason.`;
      }
      if (thinkEl) thinkEl.open = false;
    },
    error(err) {
      finished = true;
      removeCaret();
      finalizeDissolve(); // tear down skeleton + promote the text layer (even mid-fade)
      status.hidden = true;
      actions.remove();
      content.appendChild(buildErrorCard(err));
      scrollThread();
    },
    // APP CONNECTIVITY: a tool call started — add a running chip.
    toolCall(id, name, args) {
      toolArea.hidden = false;
      const chip = el("div", "tool-chip pending");
      chip.dataset.id = id;
      const icon = el("span", "tool-chip-icon");
      icon.innerHTML = toolChipIcon(name); // static, trusted inline SVG
      const label = span("tool-chip-label", toolPhrase(name, "run"));
      const spin = el("span", "tool-chip-spin");
      spin.setAttribute("aria-hidden", "true");
      chip.append(icon, label, spin);
      toolArea.appendChild(chip);
      toolChips.set(id, { chip, label, icon, spin, name, args: args || {} });
    },
    // Render the Approve/Deny card for a side-effecting call; onDecide(true|false).
    toolApproval(id, name, onDecide) {
      const rec = toolChips.get(id);
      if (!rec) return;
      if (rec.spin) { rec.spin.remove(); rec.spin = null; }
      rec.label.textContent = toolPhrase(name, "await");
      const card = el("div", "tool-approve");
      const head = span("tool-approve-head", toolApprovalTitle(name));
      const body = el("div", "tool-approve-body");
      renderApprovalArgs(body, name, rec.args); // textContent-only field rows
      const row = el("div", "tool-approve-actions");
      const deny = el("button", "btn-quiet tool-deny");
      deny.type = "button";
      deny.textContent = "Deny";
      const ok = el("button", "btn-primary tool-approve-ok");
      ok.type = "button";
      ok.textContent = toolApproveLabel(name);
      row.append(deny, ok);
      card.append(head, body, row);
      toolArea.appendChild(card);
      rec.card = card;
      let done = false;
      const decide = (approve) => {
        if (done) return;
        done = true;
        card.remove();
        rec.card = null;
        onDecide(approve);
      };
      ok.addEventListener("click", () => decide(true));
      deny.addEventListener("click", () => decide(false));
      if (!restoringChat) card.scrollIntoView({ behavior: scrollBehavior(), block: "nearest" });
    },
    // A tool finished (or was denied/failed) — settle the chip to its final state.
    toolResult(id, ok, denied, summary) {
      const rec = toolChips.get(id);
      if (!rec) return;
      if (rec.card) { rec.card.remove(); rec.card = null; }
      if (rec.spin) { rec.spin.remove(); rec.spin = null; }
      const kind = ok ? "done" : denied ? "denied" : "failed";
      rec.chip.classList.remove("pending");
      rec.chip.classList.add(kind);
      rec.icon.innerHTML = toolResultIcon(kind); // ✓ / ⃠ / ✕ (static, trusted)
      rec.label.textContent = summary || toolPhrase(rec.name, kind);
      if (rec.chip.dataset) rec.chip.dataset.kind = kind;
    }
  };
}

function toolButton(svg, label) {
  const b = el("button", "tool-btn");
  b.type = "button";
  b.setAttribute("data-tooltip", label); // custom themed tooltip (replaces the unstyleable native title)
  b.setAttribute("aria-label", label);   // accessible name unchanged
  b.innerHTML = svg; // static, trusted icon markup
  return b;
}

// ---- App-connectivity tool UI helpers --------------------------------------
// All SVG here is static, trusted markup (never model output) → innerHTML is XSS-safe;
// every value that comes from a tool call is written via textContent below.
const TOOL_ICONS = {
  send_email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/></svg>',
  create_task: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  list_tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  save_note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9l7-7V5a2 2 0 0 0-2-2z"/><path d="M14 21v-5a2 2 0 0 1 2-2h5"/></svg>'
};
const TOOL_ICON_GENERIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.1 2.1-2-2 2.1-2.1z"/></svg>';
function toolChipIcon(name) { return TOOL_ICONS[name] || TOOL_ICON_GENERIC; }
function toolResultIcon(kind) {
  if (kind === "done") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
  if (kind === "denied") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>';
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
}
const TOOL_PHRASES = {
  send_email: { run: "Preparing email…", await: "Waiting for your approval…", done: "Email sent", denied: "Email declined", failed: "Email failed" },
  create_task: { run: "Preparing task…", await: "Waiting for your approval…", done: "Task created", denied: "Task declined", failed: "Task failed" },
  list_tasks: { run: "Reading your tasks…", await: "Waiting…", done: "Read your tasks", denied: "Declined", failed: "Couldn't read tasks" },
  save_note: { run: "Preparing note…", await: "Waiting for your approval…", done: "Note saved to Drive", denied: "Note declined", failed: "Couldn't save note" }
};
function toolPhrase(name, kind) {
  const t = TOOL_PHRASES[name];
  return (t && t[kind]) || (kind === "run" ? "Working…" : kind === "await" ? "Waiting for your approval…" : kind === "done" ? "Done" : kind === "denied" ? "Declined" : "Failed");
}
function toolApprovalTitle(name) {
  if (name === "send_email") return "Send this email?";
  if (name === "create_task") return "Create this task?";
  if (name === "save_note") return "Save this note?";
  return "Approve this action?";
}
function toolApproveLabel(name) {
  if (name === "send_email") return "Send";
  if (name === "create_task") return "Create";
  if (name === "save_note") return "Save";
  return "Approve";
}
// Render the approval card's argument preview as label/value rows — value via textContent.
function renderApprovalArgs(host, name, args) {
  const rows = [];
  if (name === "send_email") {
    rows.push(["To", args.to || ""], ["Subject", args.subject || ""], ["Message", args.body || ""]);
  } else if (name === "create_task") {
    rows.push(["Task", args.title || ""]);
    if (args.notes) rows.push(["Notes", args.notes]);
    if (args.due) rows.push(["Due", args.due]);
  } else if (name === "save_note") {
    rows.push(["Title", args.title || ""]);
    if (args.body) rows.push(["Note", args.body]);
  } else {
    for (const k of Object.keys(args || {})) rows.push([k, String(args[k])]);
  }
  for (const [k, v] of rows) {
    const row = el("div", "tool-arg-row");
    row.append(span("tool-arg-key", k), span("tool-arg-val", String(v)));
    host.appendChild(row);
  }
}

// ---- Tooltips ---------------------------------------------------------------
// ONE shared, theme-styled tooltip for every [data-tooltip] element (the native `title`
// is unstyleable). Delegated + position:fixed overlay → no layout shift; horizontally
// centered then edge-clamped to the panel; ~350ms pre-show delay; opacity fade. Add
// data-tooltip to any element to opt in — aria-label still carries the accessible name.
function setupTooltips() {
  const tip = el("div", "tooltip");
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);

  let current = null;
  let timer = null;

  const place = (trigger) => {
    const text = trigger.getAttribute("data-tooltip");
    if (!text) return;
    tip.textContent = text;
    const r = trigger.getBoundingClientRect();
    const t = tip.getBoundingClientRect(); // measured at final text size (fixed + opacity:0 still has layout)
    const gap = 6, margin = 4;
    let top = r.top - t.height - gap;              // prefer above
    if (top < margin) top = r.bottom + gap;        // not enough room above → flip below
    let left = r.left + r.width / 2 - t.width / 2;  // horizontally centered on the trigger
    left = Math.max(margin, Math.min(left, window.innerWidth - t.width - margin)); // clamp inside the panel
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.classList.add("show");
  };
  const hide = () => { clearTimeout(timer); current = null; tip.classList.remove("show"); };

  document.addEventListener("pointerover", (e) => {
    const trigger = e.target.closest?.("[data-tooltip]");
    if (trigger === current) return;      // moving within the same trigger (e.g. onto its SVG) → ignore
    current = trigger;
    tip.classList.remove("show");         // switching targets → drop the previous tooltip immediately
    clearTimeout(timer);
    if (trigger) timer = setTimeout(() => place(trigger), 350); // delay so it doesn't flash on pass-through
  });
  // Keyboard focus — only for :focus-visible, so a mouse click doesn't pop a tooltip.
  document.addEventListener("focusin", (e) => {
    const trigger = e.target.closest?.("[data-tooltip]");
    if (trigger && trigger.matches(":focus-visible")) { current = trigger; place(trigger); }
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide);   // never linger after a click
  window.addEventListener("scroll", hide, true);    // capture → also catches the thread's inner scroll
  window.addEventListener("blur", hide);
}

// ---- IMG-VIEWER: full-screen image viewer ----------------------------------
// One overlay element (built lazily, body-level so it's never clipped) + a delegated click
// that opens any conversation image (.msg-image, incl. generated), or a tray thumbnail's <img>.
// The tray ✕ stops propagation (renderImageTray), so remove ≠ view. Dismiss: backdrop, ✕, or Esc.
let imgViewerEl = null;
let imgViewerImg = null;
function setupImageViewer() {
  const v = el("div", "img-viewer");
  v.hidden = true;
  v.setAttribute("role", "dialog");
  v.setAttribute("aria-label", "Image viewer");
  const backdrop = el("div", "img-viewer-backdrop");
  const fig = el("figure", "img-viewer-fig");
  const img = el("img", "img-viewer-img");
  img.alt = "Full-size image";
  const close = el("button", "img-viewer-close");
  close.type = "button";
  close.setAttribute("aria-label", "Close image");
  close.textContent = "×";
  fig.append(img, close);
  v.append(backdrop, fig);
  document.body.appendChild(v);
  backdrop.addEventListener("click", closeImageViewer);
  close.addEventListener("click", closeImageViewer);
  img.addEventListener("click", (e) => e.stopPropagation()); // clicking the image itself doesn't dismiss
  imgViewerEl = v;
  imgViewerImg = img;

  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!t || t.tagName !== "IMG" || t.classList.contains("img-viewer-img")) return;
    if (t.classList.contains("msg-image") || t.closest(".image-thumb")) openImageViewer(t.src);
  });
}
function openImageViewer(src) {
  if (!imgViewerEl || !src) return;
  imgViewerImg.src = src;
  imgViewerEl.hidden = false;
  requestAnimationFrame(() => imgViewerEl.classList.add("show")); // fade/scale in next frame
  document.addEventListener("keydown", imgViewerEsc, true); // capture → beats the capture-abort / dropdown Esc
}
function closeImageViewer() {
  if (!imgViewerEl || imgViewerEl.hidden) return;
  imgViewerEl.classList.remove("show");
  document.removeEventListener("keydown", imgViewerEsc, true);
  const finish = () => { if (imgViewerEl) { imgViewerEl.hidden = true; imgViewerImg.removeAttribute("src"); } };
  if (REDUCE_MOTION.matches) finish();
  else setTimeout(finish, 220); // after the --t-base fade-out
}
function imgViewerEsc(e) {
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeImageViewer(); }
}

// ---- API-key validation (settings) -----------------------------------------
// On blur/change/paste (debounced, non-empty), test each settings key against its provider
// via the worker (VALIDATE_KEY) and show an inline checking / valid / error state beneath the
// field. The key still saves exactly as before; this only adds feedback. Credentials never
// appear in the rendered text.
const KEY_PROVIDERS = {
  key_anthropic: "anthropic", key_openai: "openai", key_gemini: "gemini", key_deepseek: "deepseek",
  // SETTINGS-VIEW: the full-panel copies validate identically.
  full_key_anthropic: "anthropic", full_key_openai: "openai", full_key_gemini: "gemini", full_key_deepseek: "deepseek"
};
function setupKeyValidation() {
  for (const [fieldId, provider] of Object.entries(KEY_PROVIDERS)) {
    const input = byId(fieldId);
    if (!input) continue;
    const status = el("div", "key-status");
    status.hidden = true;
    input.insertAdjacentElement("afterend", status); // inline state, directly beneath the field

    let timer = null;
    let lastChecked = "";
    const reset = () => { clearTimeout(timer); status.hidden = true; status.className = "key-status"; status.textContent = ""; };
    const run = () => {
      const key = input.value.trim();
      if (!key) { reset(); lastChecked = ""; return; } // empty → neutral
      if (key === lastChecked) return;                 // unchanged → don't re-validate
      lastChecked = key;
      setKeyStatus(status, "checking");
      chrome.runtime
        .sendMessage({ type: "VALIDATE_KEY", provider, key })
        .then((r) => setKeyStatus(status, r || {}))
        .catch(() => setKeyStatus(status, { ok: false, code: "FAILED" })); // failed to send → generic error, no crash
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 600); }; // debounce — never per-keystroke
    input.addEventListener("blur", schedule);
    input.addEventListener("change", schedule);
    input.addEventListener("paste", () => setTimeout(schedule, 50)); // let the pasted value land first
    input.addEventListener("input", () => { if (!input.value.trim()) { reset(); lastChecked = ""; } }); // cleared → neutral
  }
}
function setKeyStatus(status, state) {
  status.hidden = false;
  if (state === "checking") { status.className = "key-status checking"; status.textContent = "Checking…"; return; }
  const r = state || {};
  if (r.ok && r.code === "RATE_LIMIT") { status.className = "key-status warn"; status.textContent = r.message || "Key is valid but rate-limited right now."; }
  else if (r.ok) { status.className = "key-status valid"; status.textContent = "Key valid"; }
  else if (r.code === "NETWORK") { status.className = "key-status warn"; status.textContent = r.message || "Couldn't reach the provider — check your connection."; }
  else { status.className = "key-status error"; status.textContent = r.message || "Validation failed — please try again."; }
}

// ---- Error cards -----------------------------------------------------------

// `body`, when set, replaces the (often cryptic) provider message with friendly,
// fixed copy — used where the actionable wording matters more than the raw detail.
const ERROR_META = {
  NO_KEY: { title: "API key needed", icon: ICONERR("key"), action: "Configure", run: openSettings },
  // IMG-GEN: no image-capable provider configured → point the user at Settings, not Retry.
  NO_IMAGE_PROVIDER: { title: "No image model", icon: ICONERR("key"), action: "Configure", run: openSettings },
  AUTH: {
    title: "API key rejected",
    body: "Your API key appears to be invalid or expired.",
    icon: ICONERR("key"),
    action: "Open Settings to Update Key",
    run: openSettings
  },
  RATE_LIMIT: { title: "Rate limited", icon: ICONERR("clock"), action: "Retry", run: retryLast },
  SERVER: { title: "Provider error", icon: ICONERR("warn"), action: "Retry", run: retryLast },
  OFFLINE: { title: "You’re offline", icon: ICONERR("wifi"), action: "Retry", run: retryLast },
  BAD_REQUEST: { title: "Request problem", icon: ICONERR("warn"), action: null, run: null },
  UNKNOWN: { title: "Something went wrong", icon: ICONERR("warn"), action: "Retry", run: retryLast }
};

function buildErrorCard(err) {
  const meta = ERROR_META[err?.code] || ERROR_META.UNKNOWN;
  const card = el("div", "error-card");

  const head = el("div", "error-head");
  const icon = el("div", "error-icon");
  icon.innerHTML = meta.icon; // static, trusted icon markup
  const title = el("div", "error-title");
  title.textContent = meta.title;
  head.append(icon, title);

  const msg = el("div", "error-msg");
  msg.textContent =
    meta.body || // friendly fixed copy (AUTH) wins over the raw provider text
    err?.message ||
    (err?.code === "NO_KEY"
      ? `Add your ${err.providerLabel || "provider"} API key in Settings to start.`
      : "Please try again.");

  card.append(head, msg);

  if (meta.action && meta.run) {
    const btn = el("button", "error-action");
    btn.type = "button";
    btn.textContent = meta.action;
    btn.addEventListener("click", meta.run);
    card.appendChild(btn);
  }
  return card;
}

// ---- Voice: dictation + commands + read-aloud ------------------------------

const LISTENING_HINT = 'Listening… say “send”, “clear”, “new line”, or “stop”.';

// Whole-utterance voice commands — spoken on their own while dictating. An
// `action` may return a string to override the confirmation toast.
const VOICE_COMMANDS = [
  { label: "Sent", phrases: ["send", "send it", "send message", "send the message", "submit"], action: () => (streaming ? "Still answering…" : onSend()) },
  { label: "Cleared", phrases: ["clear", "clear text", "clear input", "clear that", "scratch that"], action: clearInput },
  { label: "Chat cleared", phrases: ["clear chat", "clear conversation", "clear the chat", "new chat", "reset chat"], action: () => doClearChat() },
  { label: "New line", phrases: ["new line", "newline", "line break", "next line"], action: insertNewline },
  { label: "Stopped", phrases: ["stop", "stop listening", "stop recording", "stop dictation"], action: stopRecording }
];
const VOICE_COMMAND_MAP = new Map();
for (const c of VOICE_COMMANDS) for (const p of c.phrases) VOICE_COMMAND_MAP.set(p, c);

function setupVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    els.micBtn.hidden = true; // dictation unsupported in this browser
    return;
  }
  recognition = new SR();
  recognition.lang = navigator.language || "en-US";
  recognition.interimResults = true;
  recognition.continuous = true; // keep listening so a command can follow dictation

  recognition.onresult = (e) => {
    let interim = "";
    let command = null;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      const transcript = res[0].transcript;
      if (res.isFinal) {
        const cmd = matchVoiceCommand(transcript);
        if (cmd) command = cmd;
        else dictationText = appendText(dictationText, transcript);
      } else {
        interim += transcript;
      }
    }
    // Show clean text first (drop interim when a command fired), then run it.
    setPromptFromDictation(command ? "" : interim);
    if (command) command();
  };
  recognition.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
      micGranted = false;
      wantRecording = false;
      setMicUI(false);
      releaseMicStream();
      micHint();
    }
    // transient errors (no-speech / network / aborted) — onend decides on restart
  };
  recognition.onend = () => {
    if (wantRecording) maybeRestart();
  };

  els.micBtn.addEventListener("click", onMicClick);
  els.micAllowAlways.addEventListener("click", () => chooseMic("always"));
  els.micAllowOnce.addEventListener("click", () => chooseMic("once"));
  els.micDeny.addEventListener("click", () => chooseMic("deny"));
  els.micPrompt.addEventListener("click", (e) => {
    if (e.target === els.micPrompt) closeMicPrompt(); // backdrop dismiss
  });
}

// First mic tap shows the branded permission popup; "Always allow" persists and
// skips it next time. The "Allow" paths still call getUserMedia — Chrome's REAL
// grant — since a web page can't grant mic permission on the browser's behalf.
function onMicClick() {
  if (wantRecording) {
    stopRecording();
    return;
  }
  if (micGranted || micChoice === "always") {
    startRecording();
    return;
  }
  openMicPrompt();
}
function openMicPrompt() {
  openDialog(els.micPrompt); // UI-POLISH: shared lifecycle
}
function closeMicPrompt() {
  closeDialog(els.micPrompt); // UI-POLISH: eased dismissal
}
function chooseMic(choice) {
  closeMicPrompt();
  if (choice === "deny") return;
  if (choice === "always") {
    micChoice = "always";
    chrome.storage.local.set({ mic_permission: "always" }).catch(() => {});
  }
  startRecording(); // → getUserMedia (Chrome's prompt) → record, or micHint if blocked
}

function matchVoiceCommand(transcript) {
  const norm = transcript.trim().toLowerCase().replace(/[.,!?;:"']+$/g, "").replace(/\s+/g, " ");
  const c = VOICE_COMMAND_MAP.get(norm);
  if (!c) return null;
  return () => {
    const override = c.action();
    voiceFeedback(typeof override === "string" ? override : c.label);
  };
}

function appendText(base, add) {
  add = add.replace(/^\s+/, "");
  if (!add) return base;
  if (!base) return add.charAt(0).toUpperCase() + add.slice(1);
  return /\s$/.test(base) ? base + add : base + " " + add;
}
function composeValue(interim) {
  let v = dictationText;
  if (interim) {
    const sep = !v || /\s$/.test(v) ? "" : " ";
    v += sep + interim;
  }
  return v;
}
function setPromptFromDictation(interim) {
  els.prompt.value = composeValue(interim);
  autoGrow();
  updateSendEnabled();
}
function clearInput() {
  els.prompt.value = "";
  dictationText = "";
  autoGrow();
  updateSendEnabled();
}
function insertNewline() {
  dictationText = dictationText.replace(/\s+$/, "") + "\n";
  setPromptFromDictation("");
}

// SpeechRecognition.start() alone does NOT surface a mic prompt in a side panel;
// getUserMedia DOES. The catch: we must HOLD that stream open for the whole
// dictation session, not release it right away. When the site's mic permission is
// the default "Ask/Automatic", a grant tied to a stream we immediately stop decays
// back to "ask" — and SpeechRecognition's own mic check (which never prompts here)
// then fails with not-allowed. That's why dictation used to work ONLY after the user
// manually flipped the setting to "Allow". Keeping a live audio track open holds the
// permission "in use", so recognition can read the mic in every permission state.
async function ensureMicPermission() {
  if (micStream && micStream.active) return true; // already holding a live mic
  if (!navigator.mediaDevices?.getUserMedia) return false;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micGranted = true;
    return true;
  } catch (_) {
    micStream = null;
    return false;
  }
}
// Release the held mic once dictation truly ends (idempotent). NOT called between
// the continuous-recognition auto-restarts — the stream stays open across those
// silence gaps so the permission never lapses mid-session.
function releaseMicStream() {
  if (!micStream) return;
  micStream.getTracks().forEach((t) => t.stop());
  micStream = null;
}

async function startRecording() {
  if (!recognition || wantRecording) return;
  const ok = await ensureMicPermission();
  if (!ok) {
    micHint();
    return;
  }
  dictationText = els.prompt.value;
  wantRecording = true;
  restartTimes = [];
  setMicUI(true);
  showHint(LISTENING_HINT, "voice");
  try {
    recognition.start();
  } catch (_) {}
}
function stopRecording() {
  wantRecording = false;
  setMicUI(false);
  if (els.hint.dataset.kind === "voice") hideHint();
  try {
    recognition.stop();
  } catch (_) {}
  releaseMicStream(); // user is done dictating → free the mic
}
function setMicUI(on) {
  els.micBtn.classList.toggle("recording", on);
  els.micBtn.setAttribute("aria-pressed", on ? "true" : "false");
}
// Chrome ends continuous recognition on silence/timeouts; restart it while the
// user still wants to dictate, guarded against a tight restart loop.
function maybeRestart() {
  const now = Date.now();
  restartTimes = restartTimes.filter((t) => now - t < 4000);
  if (restartTimes.length >= 4) {
    wantRecording = false;
    setMicUI(false);
    if (els.hint.dataset.kind === "voice") hideHint();
    releaseMicStream();
    return;
  }
  restartTimes.push(now);
  try {
    recognition.start();
  } catch (_) {
    wantRecording = false;
    setMicUI(false);
    releaseMicStream();
  }
}
function voiceFeedback(label) {
  showHint("🎙 " + label, "voice");
  clearTimeout(voiceFbTimer);
  voiceFbTimer = setTimeout(() => {
    if (wantRecording) showHint(LISTENING_HINT, "voice");
    else if (els.hint.dataset.kind === "voice") hideHint();
  }, 1400);
}
function micHint() {
  showHint("Microphone is blocked. Allow mic access for this panel (site permissions), then tap the mic again.", "mic");
  setTimeout(() => {
    if (els.hint.dataset.kind === "mic") hideHint();
  }, 6000);
}

function toggleSpeak(btn, getText) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  const prev = speaking;
  if (prev) prev.btn.classList.remove("speaking");
  speaking = null;
  synth.cancel();
  if (prev && prev.btn === btn) return;

  const text = (getText() || "").trim();
  if (!text) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1;
  const rec = { btn, u };
  u.onend = u.onerror = () => {
    if (speaking === rec) {
      btn.classList.remove("speaking");
      speaking = null;
    }
  };
  speaking = rec;
  btn.classList.add("speaking");
  synth.speak(u);
}
function stopSpeaking() {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (speaking) {
    speaking.btn.classList.remove("speaking");
    speaking = null;
  }
}
// BUG-FIX: "Copy response" silently DROPPED every code block — it collected only
// .md prose nodes, and code cards (.card.code-card) never matched. Copy now walks
// prose + code in document order; read-aloud keeps the prose-only view (speaking
// raw code aloud is noise), which preserves its existing behavior.
function messageText(content, withCode) {
  const out = [];
  const sel = withCode ? ".md, .card.code-card" : ".md";
  content.querySelectorAll(sel).forEach((n) => {
    if (n.dataset.type === "code") {
      const code = (nodeData.get(n) || {}).code ?? (n.querySelector("code")?.innerText || "");
      if (code.trim()) out.push(code);
      return;
    }
    const t = n.innerText.trim();
    if (t) out.push(t);
  });
  return out.join("\n\n") || content.innerText.trim();
}
function copyToClipboard(text, btn) {
  navigator.clipboard.writeText(text || "").then(() => {
    const original = btn.innerHTML;
    btn.innerHTML = CHECK_SVG; // swap to a checkmark, matching the AI code-card copy buttons
    btn.classList.add("copied");
    setTimeout(() => {
      btn.innerHTML = original; // restore the copy icon
      btn.classList.remove("copied");
    }, 1200);
  }).catch(() => {}); // graceful: a rejected write (focus/permission) leaves the copy icon untouched
}

// ---- Markdown -> blocks ----------------------------------------------------

function parseBlocks(text) {
  const blocks = [];
  const lines = text.split("\n");
  let prose = [];
  const flush = () => {
    if (prose.length && prose.join("\n").trim()) blocks.push({ type: "prose", content: prose.join("\n") });
    prose = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const fence = lines[i].match(/^(\s*)```([\w+-]*)[ \t]*(.*?)\s*$/);
    if (fence) {
      flush();
      const indent = fence[1] || ""; // fences (and their code) are often indented inside lists
      const lang = fence[2] || "";
      const file = parseFenceFile(fence[3]);
      const code = [];
      i++;
      for (; i < lines.length; i++) {
        if (/^\s*```\s*$/.test(lines[i])) break; // closing fence may be indented too
        // strip the opening fence's indent so list-nested code isn't over-indented
        code.push(indent && lines[i].startsWith(indent) ? lines[i].slice(indent.length) : lines[i]);
      }
      blocks.push({ type: "code", lang, file, content: code.join("\n") });
      continue;
    }
    prose.push(lines[i]);
  }
  flush();
  return blocks;
}
function parseFenceFile(info) {
  if (!info) return "";
  let s = info.trim();
  const title = s.match(/title\s*=\s*["']?([^"']+?)["']?\s*$/i);
  if (title) s = title[1];
  s = s.replace(/^:/, "").replace(/^["']|["']$/g, "").trim();
  return s.slice(0, 80);
}

// PERF (main-thread): heavy Markdown parsing can run OFF-thread via parser.worker.js
// (pure string→block-data). Degrades to the synchronous parseBlocks above if the
// worker can't start. NOTE: the per-token STREAMING render stays synchronous on
// purpose — routing every token through an async worker would add latency/ordering
// jank and hurt the smooth streaming. This async path is for BATCH parses (history).
let parseWorker = null;
try {
  parseWorker = new Worker("parser.worker.js");
} catch (_) {
  parseWorker = null;
}
let parseSeq = 0;
const parsePending = new Map();
if (parseWorker) {
  parseWorker.onmessage = (e) => {
    const { id, blocks } = e.data || {};
    const job = parsePending.get(id);
    if (job) {
      parsePending.delete(id);
      job.resolve(blocks);
    }
  };
  parseWorker.onerror = () => {
    parseWorker = null; // any worker failure → degrade to synchronous parsing
    // Don't orphan in-flight jobs: resolve each one synchronously so its message
    // still renders instead of staying a blank bubble.
    for (const job of parsePending.values()) job.resolve(parseBlocks(job.text));
    parsePending.clear();
  };
}
function parseBlocksAsync(text) {
  if (!parseWorker) return Promise.resolve(parseBlocks(text)); // sync fallback
  return new Promise((resolve) => {
    const id = ++parseSeq;
    parsePending.set(id, { resolve, text }); // keep text so onerror can resolve synchronously
    parseWorker.postMessage({ id, text });
  });
}

// ---- Reconciliation (animate only new segments) ----------------------------

// PERF (GC): raw block text is held in a WeakMap keyed by the DOM node — NOT as
// element expandos (node._content / node._code). When the node leaves the thread,
// the browser collects both together, with no manual cleanup. The tiny dataset.type
// enum stays on the element (it's used for the reconciliation diff, not heavy data).
const nodeData = new WeakMap();

function reconcile(container, blocks, live) {
  while (container.children.length > blocks.length) container.lastChild.remove();
  const lastIdx = blocks.length - 1;
  blocks.forEach((b, i) => {
    // PERF (#1): while streaming, the LAST code block is the growing live edge — render it as plain
    // text and skip syntax highlighting until it finalizes (a later block appears) or the stream
    // ends. This removes the dominant O(n²) re-tokenization of the open code block every frame.
    const plain = !!live && i === lastIdx && b.type === "code";
    const existing = container.children[i];
    if (!existing || existing.dataset.type !== b.type) {
      const node = createBlockNode(b, plain);
      node.classList.add("seg-in");
      if (existing) container.replaceChild(node, existing);
      else container.appendChild(node);
    } else {
      updateBlockNode(existing, b, plain);
    }
  });
}
function createBlockNode(b, plain) {
  return b.type === "code" ? createCodeCard(b, plain) : createProse(b);
}
function updateBlockNode(node, b, plain) {
  const d = nodeData.get(node) || {};
  const wasPlain = node.dataset.plain === "1";
  // Skip only when nothing relevant changed — INCLUDING the plain↔highlighted state, so a code
  // block that just finalized (plain→highlighted) is re-rendered even though its text is unchanged.
  if (d.content === b.content && (d.file || "") === (b.file || "") && wasPlain === !!plain) return;
  nodeData.set(node, { content: b.content, file: b.file || "", code: b.type === "code" ? b.content : undefined });
  if (b.type === "code") {
    const file = node.querySelector(".code-file");
    if (file) {
      file.textContent = b.file || "";
      file.hidden = !b.file;
    }
    const lang = node.querySelector(".code-lang");
    if (lang) {
      lang.textContent = b.lang || "Code";
      lang.classList.toggle("is-generic", !b.lang); // "Code" Title Case; real langs keep UPPERCASE
    }
    const code = node.querySelector("code");
    if (plain) { code.textContent = b.content; node.dataset.plain = "1"; } // live edge → plain (no highlight)
    else { highlightCode(code, b.content); delete node.dataset.plain; }    // finalized → highlight once
  } else {
    renderProse(node, b.content);
  }
}
function createProse(b) {
  const node = el("div", "md");
  node.dataset.type = "prose";
  nodeData.set(node, { content: b.content, file: "" });
  renderProse(node, b.content);
  return node;
}
function createCodeCard(b, plain) {
  const card = el("div", "card code-card");
  card.dataset.type = "code";
  nodeData.set(card, { code: b.content, content: b.content, file: b.file || "" });

  const head = el("div", "code-head");
  const meta = el("div", "code-meta");
  const file = el("span", "code-file");
  file.textContent = b.file || "";
  file.hidden = !b.file;
  const lang = el("span", "code-lang" + (b.lang ? "" : " is-generic"));
  lang.textContent = b.lang || "Code";
  meta.append(file, lang);

  const copy = el("button", "copy-btn");
  copy.type = "button";
  copy.setAttribute("data-tooltip", "Copy code"); // UI-POLISH: themed tooltip (was native title)
  copy.setAttribute("aria-label", "Copy code"); // icon-only button needs an accessible name
  copy.innerHTML = ICON.copy; // static, trusted icon markup (icon, not the word "Copy")
  copy.addEventListener("click", () => {
    navigator.clipboard.writeText((nodeData.get(card) || {}).code || "").then(() => {
      copy.innerHTML = CHECK_SVG; // brief check-mark confirmation, then back to the copy icon
      copy.classList.add("copied");
      setTimeout(() => {
        copy.innerHTML = ICON.copy;
        copy.classList.remove("copied");
      }, 1400);
    });
  });
  head.append(meta, copy);

  const pre = el("pre", "code-pre");
  const code = document.createElement("code");
  code.className = "code";
  if (plain) { code.textContent = b.content; card.dataset.plain = "1"; } // live edge → plain (no highlight)
  else highlightCode(code, b.content);
  pre.appendChild(code);

  card.append(head, pre);
  return card;
}

// ---- Prose rendering (safe, minimal Markdown) ------------------------------

function renderProse(container, text) {
  container.textContent = "";
  const paras = text.split(/\n{2,}/);
  for (const para of paras) {
    // BUG-FIX: drop blank lines inside a block before structure detection. A list (or blockquote)
    // immediately after a code fence carries a LEADING blank line, which broke the
    // `lines.every(...)` list check and rendered the items as literal "- " text.
    const lines = para.split("\n").filter((l) => l.trim().length);
    if (!lines.length) continue;

    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      const ul = el("ul", "md-list");
      for (const l of lines) {
        const li = document.createElement("li");
        appendInline(li, l.replace(/^\s*[-*]\s+/, ""));
        ul.appendChild(li);
      }
      container.appendChild(ul);
      continue;
    }
    if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
      const ol = el("ol", "md-list md-ol");
      for (const l of lines) {
        const li = document.createElement("li");
        appendInline(li, l.replace(/^\s*\d+[.)]\s+/, ""));
        ol.appendChild(li);
      }
      container.appendChild(ol);
      continue;
    }
    if (lines.every((l) => /^\s*>\s?/.test(l))) {
      const bq = el("blockquote", "md-quote");
      lines.forEach((l, idx) => {
        appendInline(bq, l.replace(/^\s*>\s?/, ""));
        if (idx < lines.length - 1) bq.appendChild(document.createElement("br"));
      });
      container.appendChild(bq);
      continue;
    }
    const h = lines.length === 1 && lines[0].match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const node = el("div", "md-h md-h" + h[1].length);
      appendInline(node, h[2]);
      container.appendChild(node);
      continue;
    }
    const p = el("p", "md-p");
    lines.forEach((l, idx) => {
      appendInline(p, l);
      if (idx < lines.length - 1) p.appendChild(document.createElement("br"));
    });
    container.appendChild(p);
  }
}

function appendInline(parent, text) {
  const parts = text.split(/(`[^`]+`)/g);
  for (const part of parts) {
    if (/^`[^`]+`$/.test(part)) {
      const code = el("code", "inline-code");
      code.textContent = part.slice(1, -1);
      parent.appendChild(code);
    } else if (part) {
      appendLinked(parent, part);
    }
  }
}
function appendLinked(parent, text) {
  const linkRe = /\[([^\]]+)\]\(([^()\s]+)\)/g;
  let last = 0;
  let m;
  while ((m = linkRe.exec(text)) !== null) {
    if (m.index > last) appendEmphasis(parent, text.slice(last, m.index));
    const href = safeUrl(m[2]);
    if (href) {
      const a = el("a", "md-link");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = m[1];
      parent.appendChild(a);
    } else {
      appendEmphasis(parent, m[1]);
    }
    last = linkRe.lastIndex;
  }
  if (last < text.length) appendEmphasis(parent, text.slice(last));
}
function appendEmphasis(parent, text) {
  const boldParts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const bp of boldParts) {
    if (/^\*\*[^*]+\*\*$/.test(bp)) {
      const strong = document.createElement("strong");
      strong.textContent = bp.slice(2, -2);
      parent.appendChild(strong);
    } else if (bp) {
      const itParts = bp.split(/(\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g);
      for (const ip of itParts) {
        if (/^\*[^*\s][^*]*\*$/.test(ip) || /^_[^_\s][^_]*_$/.test(ip)) {
          const em = document.createElement("em");
          em.textContent = ip.slice(1, -1);
          parent.appendChild(em);
        } else if (ip) {
          parent.appendChild(document.createTextNode(ip));
        }
      }
    }
  }
}
function safeUrl(url) {
  const u = (url || "").trim();
  return /^(https?:|mailto:)/i.test(u) ? u : null;
}
// WEB SEARCH: a compact host label for a source link when it has no title.
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch (_) { return url; }
}

// ---- Syntax highlighting (lightweight, one tokenizer) ----------------------

const KEYWORDS = new Set(
  ("const let var function return if else for while switch case break continue new class extends " +
    "import from export default async await try catch finally throw typeof instanceof this super yield " +
    "void delete do null true false undefined def elif lambda None True False self print public private " +
    "protected static final int float double string bool struct fn pub use mut impl package func type " +
    "interface map range go defer chan select with as not and or in is").split(" ")
);
function highlightCode(codeEl, text) {
  codeEl.textContent = "";
  // SEC-FIX (ReDoS): the string-literal branches were `(?:\\.|[^"])*` — `\\.` and
  // `[^"]` BOTH match a backslash, so an unterminated string with a run of
  // backslashes (craftable in untrusted model output, or restored from history)
  // forced catastrophic backtracking that froze the main thread. Excluding `\\`
  // from each negated class makes a backslash matchable ONLY by `\\.` → no overlap,
  // linear scan. Valid strings (incl. escapes like \" and \\) still match identically.
  const re =
    /(\/\/[^\n]*|#[^\n]*)|(`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(\d[\d_.]*)\b|([A-Za-z_$][\w$]*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) codeEl.appendChild(document.createTextNode(text.slice(last, m.index)));
    if (m[1]) codeEl.appendChild(span("tok-comment", m[0]));
    else if (m[2]) codeEl.appendChild(span("tok-string", m[0]));
    else if (m[3]) codeEl.appendChild(span("tok-number", m[0]));
    else if (m[4]) {
      if (KEYWORDS.has(m[4])) codeEl.appendChild(span("tok-keyword", m[4]));
      else codeEl.appendChild(document.createTextNode(m[4]));
    }
    last = re.lastIndex;
  }
  if (last < text.length) codeEl.appendChild(document.createTextNode(text.slice(last)));
}

// ---- tiny helpers ----------------------------------------------------------

function byId(id) {
  return document.getElementById(id);
}
function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}
function span(cls, txt) {
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = txt;
  return s;
}
function persistUI(key, value) {
  chrome.storage.sync.set({ [key]: value }).catch(() => {}); // SYNC: prefs follow the account
}

// ---- Inline icons (trusted, static markup) ---------------------------------

const ICON = {
  speaker:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  spark:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>'
};

function ICONERR(kind) {
  const paths = {
    key: '<path d="M21 2l-2 2m-3.5 3.5a4.5 4.5 0 1 0-2 2L19 5l1 1 2-2-2-2"/><circle cx="8" cy="16" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    warn: '<path d="M10.3 3.6 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    wifi: '<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M2 9a15 15 0 0 1 20 0"/>'
  };
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[kind] || paths.warn) +
    "</svg>"
  );
}
