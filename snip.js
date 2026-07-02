// snip.js — injected on demand by the worker for the "Capture area" tool.
// Draws a dim, full-viewport overlay with a draggable selection rectangle
// (snipping-tool style). On release it removes itself, waits for one clean
// repaint, then asks the worker to screenshot the visible tab. Esc — or a
// too-small drag — cancels. Isolated in a Shadow DOM; host pinned !important
// so the page's CSS can't suppress it.
(() => {
  "use strict";
  if (window.__DC_SNIP_ACTIVE__) return; // ignore a double-injection
  window.__DC_SNIP_ACTIVE__ = true;

  const HOST_ID = "dev-companion-snip-host";
  const existing = document.getElementById(HOST_ID);
  if (existing) existing.remove();

  const ac = new AbortController();
  const sig = { signal: ac.signal };

  const host = document.createElement("div");
  host.id = HOST_ID;
  // SEC-FIX: closed shadow root — the page can't reach into the capture overlay.
  const root = host.attachShadow({ mode: "closed" });

  const style = document.createElement("style");
  style.textContent =
    ":host{all:initial}" +
    // UX: the dimming veil FADES in (opacity 0→1) instead of popping. will-change:
    // opacity promotes it to its own layer so the 250ms fade is GPU-composited.
    ".scrim{position:fixed;inset:0;z-index:2147483647;cursor:crosshair;outline:none;background:rgba(20,20,19,.45);" +
    "opacity:0;will-change:opacity;transition:opacity .25s ease-out}" +
    ".scrim.is-in,.hint.is-in{opacity:1}" +
    ".sel{position:fixed;left:0;top:0;width:0;height:0;display:none;pointer-events:none;" +
    "box-shadow:0 0 0 9999px rgba(20,20,19,.45);border:2px solid #ea580c;border-radius:2px}" +
    // Instruction banner: pinned to the very top, full-width, always on top, and
    // visible for the WHOLE capture (never hidden mid-drag). pointer-events:none so
    // it can't intercept the drag, and it's torn down before the screenshot fires.
    ".hint{position:fixed;left:0;right:0;top:0;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s ease-out;" +
    "text-align:center;font:600 12px/1 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;" +
    "color:#FAF9F5;background:rgba(20,20,19,.82);padding:11px 14px;" +
    "box-shadow:0 2px 12px rgba(0,0,0,.4)}";
  root.appendChild(style);

  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.tabIndex = -1; // focusable so it (not the side panel) receives key events
  const sel = document.createElement("div");
  sel.className = "sel";
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.textContent = "✦  Drag to capture an area  ·  Press Escape to cancel";
  root.append(scrim, sel, hint);

  const hs = host.style;
  hs.setProperty("position", "fixed", "important");
  hs.setProperty("inset", "0", "important");
  hs.setProperty("display", "block", "important");
  hs.setProperty("z-index", "2147483647", "important");
  hs.setProperty("margin", "0", "important");
  hs.setProperty("transform", "none", "important");
  (document.body || document.documentElement).appendChild(host);
  // Pull keyboard focus onto the overlay so Escape works without a prior click.
  // (Only takes effect once the tab itself has OS focus; the side panel also
  // listens for Escape and routes a SNIP_ABORT here for the not-yet-focused case.)
  try {
    scrim.focus({ preventScroll: true });
  } catch (_) {}
  // Kick the fade on the NEXT frame, so the browser paints opacity:0 first and the
  // transition actually runs (adding the class synchronously would skip the fade).
  requestAnimationFrame(() => {
    scrim.classList.add("is-in");
    hint.classList.add("is-in");
  });

  let dragging = false;
  let done = false; // guards teardown so cancel/capture/abort can't double-fire
  let ox = 0;
  let oy = 0;
  let moveRaf = 0; // PERF-OPT: rAF handle coalescing mousemove → one DOM write/frame
  let mx = 0;
  let my = 0;

  // The side panel (which usually holds focus) can ask us to cancel via the worker.
  const onAbort = (m, sender) => {
    // SEC-FIX: REQUIRE the sender to be our own extension's worker — the previous
    // check let a message with a missing sender.id fall through.
    if (!sender || sender.id !== chrome.runtime.id) return;
    if (m && m.type === "SNIP_ABORT") cancel();
  };
  try {
    chrome.runtime.onMessage.addListener(onAbort);
  } catch (_) {}

  scrim.addEventListener(
    "mousedown",
    (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      ox = e.clientX;
      oy = e.clientY;
      // preventDefault (below) blocks the page from focusing on click, so re-grab
      // focus onto the overlay — otherwise Escape would go back to the side panel.
      try {
        scrim.focus({ preventScroll: true });
      } catch (_) {}
      // NOTE: the hint banner intentionally stays visible during the drag — it is
      // pinned at top:0 and only disappears when the overlay tears down (cancel or
      // capture), so "Press Escape to cancel" is on-screen the whole time.
      scrim.style.background = "transparent"; // the sel's box-shadow now dims
      sel.style.display = "block";
      place(ox, oy, 0, 0);
    },
    sig
  );

  window.addEventListener(
    "mousemove",
    (e) => {
      if (!dragging) return;
      // PERF-OPT: many mousemove events fire per frame; instead of 4 style writes
      // EACH (layout thrash), record the latest coords and flush ONE write per
      // animation frame via requestAnimationFrame.
      mx = e.clientX;
      my = e.clientY;
      if (moveRaf) return;
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        place(Math.min(ox, mx), Math.min(oy, my), Math.abs(mx - ox), Math.abs(my - oy));
      });
    },
    sig
  );

  window.addEventListener(
    "mouseup",
    (e) => {
      if (!dragging) return;
      dragging = false;
      const x = Math.min(ox, e.clientX);
      const y = Math.min(oy, e.clientY);
      const w = Math.abs(e.clientX - ox);
      const h = Math.abs(e.clientY - oy);
      if (w < 6 || h < 6) {
        cancel(); // treat a click / tiny drag as a cancel
        return;
      }
      capture({ x, y, w, h });
    },
    sig
  );

  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    },
    { capture: true, signal: ac.signal }
  );

  function place(x, y, w, h) {
    sel.style.left = x + "px";
    sel.style.top = y + "px";
    sel.style.width = w + "px";
    sel.style.height = h + "px";
  }

  function teardown() {
    if (done) return; // idempotent — Esc + abort + capture can race
    done = true;
    if (moveRaf) cancelAnimationFrame(moveRaf); // PERF-OPT: drop any pending frame write
    ac.abort();
    try {
      chrome.runtime.onMessage.removeListener(onAbort);
    } catch (_) {}
    host.remove();
    window.__DC_SNIP_ACTIVE__ = false;
  }

  function send(message) {
    try {
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch (_) {
      /* extension context gone */
    }
  }

  function cancel() {
    teardown();
    send({ type: "SNIP_CANCEL" });
  }

  function capture(rect) {
    const view = { w: window.innerWidth, h: window.innerHeight };
    teardown(); // remove the overlay BEFORE the screenshot is taken
    // Let the browser paint one clean frame (overlay gone), then capture.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => send({ type: "SNIP_CAPTURE", rect, view }))
    );
  }
})();
