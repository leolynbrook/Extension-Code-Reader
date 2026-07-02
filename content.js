// content.js — runs on supported sites.
//
// Two jobs:
//   1. Detect text selections and scrape the relevant context (mode + metadata).
//   2. Render a glassmorphic floating action button (FAB) inside a Shadow DOM,
//      positioned to the immediate RIGHT of the selection with viewport
//      collision handling. Clicking it captures context and opens the side
//      panel. It never sees an API key and never calls the network.
//
// MEMORY SAFETY: every page-level listener is registered under one shared
// AbortController and removed together on `pagehide`, and the FAB host is torn
// down — so nothing leaks across long sessions or SPA navigations.

(() => {
  "use strict";

  // SEC-FIX/PERF-OPT: selection logging is dev-only. It printed page activity
  // (selection length, host) into every site's console — noise for users, and a
  // behavioral beacon for any page script watching the console. Flip for debugging.
  const DEBUG = false;
  const LOG = (...a) => { if (!DEBUG) return; try { console.info("[Dev Companion]", ...a); } catch (_) {} };

  // A previous copy of this script may still be live in the page — e.g. Chrome
  // re-injected us after an extension reload, orphaning the old instance. Tell
  // any prior instance to tear itself down (so we never end up with two buttons
  // or duplicate listeners), then claim the page.
  window.dispatchEvent(new CustomEvent("dev-companion-teardown"));
  LOG("active on", location.host);

  const MIN_SELECTION_LENGTH = 2;
  const MAX_SELECTION_CHARS = 12000;
  const FAB_SIZE = 36;
  const FAB_GAP = 8;
  const VIEWPORT_MARGIN = 8;

  let debounceId = null;
  let lastContext = null;
  let lastPointer = null;

  // One controller owns every listener below; abort() removes them all at once.
  const lifecycle = new AbortController();
  const sig = { signal: lifecycle.signal };

  // A newer instance (injected after an extension reload) signals us to stand
  // down — see the dispatch at the very top of this script.
  window.addEventListener("dev-companion-teardown", () => teardown(), sig);

  // ---- Selection detection ----------------------------------------------

  document.addEventListener(
    "mouseup",
    (e) => {
      lastPointer = { x: e.clientX, y: e.clientY };
      scheduleCapture();
    },
    { ...sig, passive: true } // PERF-OPT: never blocks the page's event pipeline
  );
  document.addEventListener("keyup", (e) => {
    if (e.shiftKey || e.key === "Shift") scheduleCapture();
  }, { ...sig, passive: true }); // PERF-OPT

  // Dismiss on outside click (composedPath crosses the shadow boundary).
  document.addEventListener(
    "mousedown",
    (e) => {
      if (!fabVisible) return;
      const path = e.composedPath ? e.composedPath() : [];
      if (fabHost && !path.includes(fabHost)) hideFab();
    },
    { capture: true, signal: lifecycle.signal }
  );

  // The FAB is position:fixed; hide it on scroll so it never floats out of place.
  window.addEventListener("scroll", () => fabVisible && hideFab(), {
    passive: true,
    signal: lifecycle.signal
  });

  // Lifecycle cleanup. On a real unload we fully tear down; on a bfcache hide
  // (e.persisted) the page can return via Back/Forward, so we only hide the FAB
  // and keep listeners alive — aborting them would permanently break the button.
  window.addEventListener("pagehide", onPageHide, { signal: lifecycle.signal });

  function onPageHide(e) {
    if (e.persisted) {
      hideFab();
      return;
    }
    teardown();
  }

  function teardown() {
    clearTimeout(debounceId);
    hideTimerClear();
    if (fabHost && fabHost.parentNode) fabHost.parentNode.removeChild(fabHost);
    fabHost = fabRoot = fabBtn = null;
    fabVisible = false;
    lastContext = null;
    lifecycle.abort();
  }

  // chrome.runtime.sendMessage throws SYNCHRONOUSLY ("Extension context
  // invalidated") when the extension was reloaded while this page stayed open,
  // so a trailing .catch() can't catch it. Guard the call; if the context is
  // gone, tear down this orphaned content script so it stops firing.
  function safeSend(message) {
    if (!chrome.runtime?.id) {
      teardown();
      return false;
    }
    try {
      chrome.runtime.sendMessage(message).catch(() => {});
      return true;
    } catch (_) {
      teardown();
      return false;
    }
  }

  function scheduleCapture() {
    clearTimeout(debounceId);
    debounceId = setTimeout(handleSelection, 150);
  }

  function handleSelection() {
    const selection = window.getSelection();
    const selectedText = selection ? selection.toString() : "";
    if (!selectedText || selectedText.trim().length < MIN_SELECTION_LENGTH) return;

    const mode = detectMode();
    const extra = scrapeExtraContext(mode, selection);

    lastContext = {
      mode,
      hostname: location.hostname,
      url: location.href,
      title: document.title,
      selectedText: selectedText.slice(0, MAX_SELECTION_CHARS),
      extra
    };

    // Show the button FIRST — its visibility must not hinge on a successful
    // round-trip to the worker. A transient messaging hiccup should never be
    // the reason no button appears.
    LOG("selection captured:", selectedText.trim().length, "chars; mode:", mode);
    showFab(anchorRect(selection));

    // Best-effort: pre-warm the panel's context. If the extension context is
    // gone (orphaned), safeSend tears this dead instance down.
    safeSend({ type: "CONTEXT_CAPTURED", payload: lastContext });
  }

  // The rect to anchor the FAB to: the selection's bounding box; or — when that
  // is empty (collapsed / odd geometry in some editors) — its last client rect;
  // or a zero box at the last pointer position; or the top-right as a last resort.
  // ALWAYS returns something, so a weird selection can't suppress the button.
  function anchorRect(selection) {
    try {
      const range = selection.getRangeAt(0);
      const r = range.getBoundingClientRect();
      if (r && (r.width > 0 || r.height > 0)) return r;
      const rects = range.getClientRects();
      if (rects && rects.length) return rects[rects.length - 1];
    } catch (_) {}
    if (lastPointer) {
      const { x, y } = lastPointer;
      return { left: x, right: x, top: y, bottom: y, width: 0, height: 0 };
    }
    const x = window.innerWidth - 80;
    return { left: x, right: x, top: 80, bottom: 80, width: 0, height: 0 };
  }

  // =====================================================================
  // FLOATING ACTION BUTTON (Shadow DOM, isolated from host-site CSS)
  // =====================================================================

  const FAB_ICON = `
    <svg class="scs-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/>
      <path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"/>
    </svg>
    <span class="scs-spinner" aria-hidden="true"></span>`;

  // FAB styles are INLINED (not fetched). A hung or blocked fetch of styles.css
  // would silently leave the button un-rendered, so everything the FAB needs is
  // here and the whole create/show path stays synchronous.
  const FAB_CSS = `
    :host{all:initial;position:fixed;z-index:2147483647;top:0;left:0;
      font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .scs-fab{display:grid;place-items:center;width:36px;height:36px;border-radius:999px;
      padding:0;margin:0;cursor:pointer;color:#FAF9F5;
      background:rgba(20,20,19,.62);-webkit-backdrop-filter:blur(10px) saturate(140%);
      backdrop-filter:blur(10px) saturate(140%);border:1px solid rgba(255,255,255,.16);
      box-shadow:0 4px 16px rgba(0,0,0,.4);opacity:0;transform:scale(.8);
      transition:opacity .15s ease,transform .15s cubic-bezier(.16,1,.3,1),
        filter .15s ease,box-shadow .15s ease}
    .scs-fab.is-visible{opacity:1;transform:scale(1)}
    .scs-fab.is-leaving{opacity:0;transform:scale(.8)}
    .scs-fab:hover{filter:brightness(1.12);transform:scale(1.08);
      box-shadow:0 4px 16px rgba(0,0,0,.4),0 0 16px 2px rgba(217,119,87,.5)}
    .scs-fab:active{transform:scale(.92)}
    .scs-fab svg{width:18px;height:18px;display:block}
    .scs-icon{color:#D97757;transition:opacity .12s ease}
    .scs-spinner{display:none}
    .scs-fab.is-loading .scs-icon{opacity:0}
    .scs-fab.is-loading .scs-spinner{display:block;position:absolute;width:16px;height:16px;
      border:2px solid rgba(255,255,255,.25);border-top-color:#D97757;border-radius:50%;
      animation:scs-spin .7s linear infinite}
    @keyframes scs-spin{to{transform:rotate(360deg)}}`;

  let fabHost = null;
  let fabRoot = null;
  let fabBtn = null;
  let fabVisible = false;
  let hideTimer = null;

  function hideTimerClear() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = null;
  }

  // Build the FAB once, SYNCHRONOUSLY — no fetch, no await, nothing that can
  // hang or reject between "selection made" and "button on screen".
  function ensureFab() {
    if (fabHost && fabHost.isConnected) return;

    // Drop any stray / disconnected host left by a previous instance.
    const stray = document.getElementById("dev-companion-fab-host");
    if (stray) stray.remove();

    fabHost = document.createElement("div");
    fabHost.id = "dev-companion-fab-host";
    // SEC-FIX: closed shadow root — page scripts can no longer reach into the FAB
    // (host.shadowRoot is null), so they can't restyle, read, or synthesize clicks
    // on our UI. All our own access goes through this closure's fabRoot/fabBtn refs.
    fabRoot = fabHost.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = FAB_CSS;
    fabRoot.appendChild(style);

    fabBtn = document.createElement("button");
    fabBtn.type = "button";
    fabBtn.className = "scs-fab";
    fabBtn.title = "Ask Dev Companion";
    fabBtn.setAttribute("aria-label", "Ask Dev Companion");
    fabBtn.innerHTML = FAB_ICON; // static, trusted markup (no user data)
    fabBtn.addEventListener("click", onFabClick, { signal: lifecycle.signal });

    fabRoot.appendChild(fabBtn);
    (document.body || document.documentElement).appendChild(fabHost);
    hardenHost(fabHost);
  }

  // The host lives in the page's light DOM, so the SITE's own CSS can target it
  // (e.g. `div{display:none!important}` or `*{position:static!important}`) and
  // hide or misplace it. Pin the load-bearing properties as inline `!important`
  // — the strongest author declaration — so no page rule can suppress the button.
  function hardenHost(host) {
    const imp = (k, v) => host.style.setProperty(k, v, "important");
    imp("position", "fixed");
    imp("z-index", "2147483647");
    imp("right", "auto");
    imp("bottom", "auto");
    imp("margin", "0");
    imp("padding", "0");
    imp("border", "0");
    imp("width", "auto");
    imp("height", "auto");
    imp("max-width", "none");
    imp("max-height", "none");
    imp("min-width", "0");
    imp("min-height", "0");
    imp("transform", "none");
    imp("filter", "none");
    imp("opacity", "1");
    imp("visibility", "visible");
    imp("pointer-events", "auto");
    imp("clip-path", "none");
    imp("float", "none");
  }

  // Position to the IMMEDIATE RIGHT of the selection, vertically centered, with
  // viewport collision handling: flip to the left if there's no room on the
  // right, then clamp inside the viewport on both axes so it's never clipped.
  // Position to the IMMEDIATE RIGHT of the selection, vertically centered, with
  // viewport collision handling: flip to the left if there's no room on the
  // right, then clamp inside the viewport on both axes so it's never clipped.
  function showFab(rect) {
    ensureFab();
    if (!fabHost) return;
    hideTimerClear();

    let left = rect.right + FAB_GAP;
    if (left + FAB_SIZE > window.innerWidth - VIEWPORT_MARGIN) {
      left = rect.left - FAB_GAP - FAB_SIZE; // flip to the left of the selection
    }
    left = Math.min(window.innerWidth - FAB_SIZE - VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, left));

    let top = rect.top + rect.height / 2 - FAB_SIZE / 2;
    top = Math.min(window.innerHeight - FAB_SIZE - VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, top));

    fabHost.style.setProperty("top", `${Math.round(top)}px`, "important");
    fabHost.style.setProperty("left", `${Math.round(left)}px`, "important");
    fabHost.style.setProperty("display", "block", "important");

    fabBtn.classList.remove("is-leaving", "is-loading");
    void fabBtn.offsetWidth; // force reflow so the entry transition plays
    fabBtn.classList.add("is-visible");
    fabVisible = true;
    LOG("button shown at", Math.round(left), Math.round(top));
  }

  function hideFab() {
    if (!fabHost || !fabVisible) return;
    fabVisible = false;
    fabBtn.classList.remove("is-visible");
    fabBtn.classList.add("is-leaving");
    hideTimerClear();
    hideTimer = setTimeout(() => {
      if (fabHost) fabHost.style.setProperty("display", "none", "important");
      if (fabBtn) fabBtn.classList.remove("is-loading", "is-leaving");
    }, 210); // matches the 200ms exit transition + buffer
  }

  function onFabClick(e) {
    e.preventDefault();
    e.stopPropagation();
    fabBtn.classList.add("is-loading");

    // fromFab marks a DELIBERATE capture → the worker saves it to the persistent
    // snippets list (the selection pre-warm in handleSelection omits this flag).
    if (lastContext) safeSend({ type: "CONTEXT_CAPTURED", payload: lastContext, fromFab: true });
    safeSend({ type: "OPEN_PANEL" });

    setTimeout(hideFab, 350);
  }

  // =====================================================================
  // MODE DETECTION + SCRAPERS
  // =====================================================================

  function detectMode() {
    const host = location.hostname;
    const path = location.pathname;
    if (host === "github.com") {
      if (/\/pull\/\d+/.test(path)) return "github-pr";
      return "github-code";
    }
    if (host.endsWith(".atlassian.net") || host === "linear.app") return "ticket";
    if (
      host === "console.aws.amazon.com" ||
      host.endsWith(".console.aws.amazon.com") ||
      host === "vercel.com" ||
      host === "sentry.io" ||
      host.endsWith(".sentry.io")
    ) {
      return "logs";
    }
    return "generic";
  }

  function scrapeExtraContext(mode, selection) {
    try {
      // Page-level signal captured on EVERY site, then merged with the mode-specific
      // scrape (a mode scraper can override a field when it has something better).
      const common = scrapeCommonPageData(selection);
      let specific = {};
      switch (mode) {
        case "github-pr":   specific = scrapeGithubPr(selection); break;
        case "github-code": specific = scrapeGithubCode(selection); break;
        case "logs":        specific = scrapeLogs(selection); break;
        case "ticket":      specific = scrapeTicket(selection); break;
      }
      return { ...common, ...specific };
    } catch (err) {
      return { scrapeError: String(err?.message || err) };
    }
  }

  // Captured on every page (merged into every mode's extra): the site name, the page's
  // own meta description, and the nearest heading ABOVE the selection (its section) —
  // so the model knows where the user is and what the page is about, not just the text.
  function scrapeCommonPageData(selection) {
    const out = {};
    const site = metaContent("og:site_name");
    if (site) out.siteName = site.slice(0, 80);
    const desc = metaContent("description") || metaContent("og:description");
    if (desc) out.pageDescription = desc.slice(0, 600);
    const heading = nearestHeading(selection);
    if (heading) out.selectionHeading = heading.slice(0, 200);
    return out;
  }

  function metaContent(key) {
    const m = document.querySelector(`meta[name="${key}"], meta[property="${key}"]`);
    return m ? (m.getAttribute("content") || "").trim() : "";
  }

  // The closest heading that appears BEFORE the selection in document order — i.e. the
  // section the highlighted text sits under. querySelectorAll returns headings in
  // document order, so we keep the last one the selection still follows, then stop.
  function nearestHeading(selection) {
    try {
      const node = selection.anchorNode;
      if (!node) return "";
      let best = "";
      for (const h of document.querySelectorAll("h1, h2, h3")) {
        if (h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) best = text(h);
        else break;
      }
      return best;
    } catch (_) {
      return "";
    }
  }

  const EXT_TO_LANG = {
    js: "javascript", jsx: "javascript", mjs: "javascript",
    ts: "typescript", tsx: "typescript",
    py: "python", rb: "ruby", go: "go", rs: "rust", java: "java", kt: "kotlin",
    c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp", cs: "csharp",
    php: "php", swift: "swift", scala: "scala", sh: "bash",
    sql: "sql", html: "html", css: "css", scss: "scss",
    json: "json", yml: "yaml", yaml: "yaml", md: "markdown", toml: "toml", xml: "xml"
  };

  function langFromFileName(name) {
    if (!name) return "";
    const ext = name.split(".").pop().toLowerCase();
    // SEC-FIX: own-property lookup — a file named e.g. "x.constructor" must not
    // resolve through Object.prototype into a non-string value.
    return (Object.prototype.hasOwnProperty.call(EXT_TO_LANG, ext) && EXT_TO_LANG[ext]) || ext || "";
  }

  function repoFromUrl() {
    const m = location.pathname.match(/^\/([^/]+\/[^/]+)/);
    return m ? m[1] : undefined;
  }

  function fileNameFromBlobUrl() {
    const m = location.pathname.match(/\/blob\/[^/]+\/(.+)$/);
    return m ? decodeURIComponent(m[1].split("/").pop()) : null;
  }

  function filePathFromBlobUrl() {
    const m = location.pathname.match(/\/blob\/[^/]+\/(.+)$/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  function branchFromBlobUrl() {
    // Best-effort: the ref segment right after /blob/. (A branch containing slashes
    // can't be told apart from the path without the refs API — take the first segment.)
    const m = location.pathname.match(/\/blob\/([^/]+)\//);
    return m ? decodeURIComponent(m[1]) : "";
  }

  // The selected line number(s): GitHub records clicked lines in the hash (#L10 /
  // #L10-L20); fall back to the line-number gutter the selection sits in.
  function selectedLineRange(selection) {
    const h = location.hash.match(/L(\d+)(?:-L(\d+))?/);
    if (h) return h[2] ? `${h[1]}-${h[2]}` : h[1];
    try {
      const a = closestEl(selection, "[data-line-number], [id^='L']");
      const num = a?.getAttribute?.("data-line-number") || (a?.id || "").replace(/^L/, "");
      return /^\d+$/.test(num || "") ? num : "";
    } catch (_) {
      return "";
    }
  }

  function scrapeGithubCode(selection) {
    let filePath = filePathFromBlobUrl();
    let fileName = filePath ? filePath.split("/").pop() : fileNameFromBlobUrl();
    if (!fileName) {
      const header = closestEl(selection, "[data-path], [data-tagsearch-path]");
      const dp = header?.getAttribute("data-path") || header?.getAttribute("data-tagsearch-path");
      if (dp) { filePath = dp; fileName = dp.split("/").pop(); }
    }
    return {
      fileName: fileName || undefined,
      filePath: filePath || undefined,
      language: langFromFileName(fileName),
      repo: repoFromUrl(),
      branch: branchFromBlobUrl() || undefined,
      lineRange: selectedLineRange(selection) || undefined
    };
  }

  // Best-effort: the "@@ -a,b +c,d @@" header of the diff hunk the selection sits in
  // (walk up the diff rows from the selection until one starts with @@).
  function nearestHunkHeader(selection) {
    try {
      let row = closestEl(selection, "tr");
      for (let i = 0; row && i < 400; i++, row = row.previousElementSibling) {
        // PERF: textContent is layout-free; only the rare row that actually contains "@@"
        // pays for innerText (which forces a reflow) to read its rendered first line. This
        // drops an up-to-400-row reflow storm on every GitHub PR selection to ~one read.
        if ((row.textContent || "").indexOf("@@") === -1) continue;
        const line = (row.innerText || "").split("\n")[0].trim();
        if (/^@@.*@@/.test(line)) return line.slice(0, 200);
      }
    } catch (_) {}
    return undefined;
  }

  function scrapeGithubPr(selection) {
    const fileEl = closestEl(selection, "[data-path], [data-tagsearch-path]");
    const filePath = fileEl?.getAttribute("data-path") || fileEl?.getAttribute("data-tagsearch-path") || undefined;
    const clip = (el, n) => { const s = text(el); return s ? s.slice(0, n) : undefined; };
    const baseRef = text(document.querySelector(".base-ref"));
    const headRef = text(document.querySelector(".head-ref"));
    const filesCount = document.querySelector("#files_tab_counter")?.getAttribute("title")?.trim();
    const diffstat = text(document.querySelector("#diffstat"));
    const changed = [filesCount && `${filesCount} files`, diffstat].filter(Boolean).join(", ");
    return {
      repo: repoFromUrl(),
      prNumber: (location.pathname.match(/\/pull\/(\d+)/) || [])[1],
      prTitle: clip(document.querySelector(".js-issue-title, bdi.js-issue-title, [data-testid='issue-title']"), 300),
      prState: clip(document.querySelector(".gh-header-meta .State, .State, [data-testid='header-state']"), 30),
      branches: baseRef && headRef ? `${baseRef} ← ${headRef}`.slice(0, 160) : undefined,
      changedFiles: changed ? changed.slice(0, 80) : undefined,
      prAuthor: clip(document.querySelector(".gh-header-meta .author"), 80),
      prDescription: clip(document.querySelector(".comment-body, .markdown-body"), 2000),
      fileName: filePath ? filePath.split("/").pop() : undefined,
      filePath,
      language: langFromFileName(filePath),
      hunkHeader: nearestHunkHeader(selection)
    };
  }

  function scrapeLogs(selection) {
    const source =
      location.hostname.endsWith(".sentry.io") || location.hostname === "sentry.io"
        ? "Sentry"
        : location.hostname === "vercel.com"
        ? "Vercel"
        : "AWS";

    const container = nearestTextContainer(selection.anchorNode);
    if (!container) return { source };

    const lines = (container.innerText || container.textContent || "").split("\n");
    const firstSelLine = (selection.toString() || "").split("\n")[0].trim();

    let idx = firstSelLine ? lines.findIndex((l) => l.includes(firstSelLine)) : -1;
    if (idx === -1) idx = Math.floor(lines.length / 2);

    const start = Math.max(0, idx - 25);
    const end = Math.min(lines.length, idx + 25); // ~50 lines total
    return {
      source,
      lineRange: `${start + 1}-${end}`,
      surroundingContext: lines.slice(start, end).join("\n").slice(0, MAX_SELECTION_CHARS)
    };
  }

  function nearestTextContainer(node) {
    let el = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (el && el !== document.body) {
      const tag = el.tagName;
      if (
        tag === "PRE" ||
        tag === "CODE" ||
        tag === "TABLE" ||
        el.getAttribute?.("role") === "log" ||
        (el.innerText && el.innerText.split("\n").length > 10)
      ) {
        return el;
      }
      el = el.parentElement;
    }
    return document.body;
  }

  function scrapeTicket() {
    const source = location.hostname === "linear.app" ? "Linear" : "Jira";
    let ticketTitle, ticketId, description;

    if (source === "Jira") {
      ticketTitle = text(
        document.querySelector('[data-testid*="summary"] h1, h1[data-testid*="summary"], h1')
      );
      ticketId = (location.pathname.match(/([A-Z][A-Z0-9]+-\d+)/) || [])[1];
      description = text(
        document.querySelector('[data-testid*="description"], [data-test-id*="description"]')
      );
    } else {
      ticketTitle = text(document.querySelector('h1, [contenteditable="true"]'));
      ticketId = (document.title.match(/([A-Z]+-\d+)/) || [])[1];
      description = text(
        document.querySelector('[class*="description"], [data-testid*="description"], .editor')
      );
    }

    return {
      source,
      ticketId,
      ticketTitle: ticketTitle?.slice(0, 500),
      surroundingContext: (description || "").slice(0, 6000)
    };
  }

  function text(el) {
    return el ? (el.innerText || el.textContent || "").trim() : "";
  }

  function closestEl(selection, selector) {
    const node = selection.anchorNode;
    const el = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return el?.closest?.(selector) || null;
  }
})();
