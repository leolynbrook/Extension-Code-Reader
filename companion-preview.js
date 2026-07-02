// companion-preview.js — the "Companion Preview" cinematic intro.
//
// Ported from the Claude Design project "Companion Logo Animation.dc.html" (a 3D
// Three.js Companion-logo bounce through a starfield, with squash/stretch physics,
// sparkle-particle trails, impact rings, a contact shadow, camera push-in/shake,
// and staged text reveals + a scrubber) into a CSP-safe ES module so it runs inside
// the extension's strict `script-src 'self'` page WITHOUT any manifest/CSP change:
//
//   • Three.js is VENDORED locally (vendor/three.module.js) and imported as a
//     same-origin module — no unpkg CDN (connect-src would block it).
//   • No inline <script> / DCLogic-React runtime — this is a plain class.
//   • The clock is rAF-only (the original's blob-Worker is blocked by worker-src
//     'self'; rAF is all a visible interactive overlay needs).
//   • System font stack instead of Google Fonts (offline + CSP-clean, matching the
//     project's "system stacks only" convention).
//   • Builds a body-level full-panel overlay ON DEMAND and DISPOSES the WebGL
//     context on close, so reopening can't leak GL contexts in the long-lived panel.
//
// Exposes window.CompanionPreview = { open(), close() }. sidepanel.js opens it from
// the "Companion preview" button in All-Settings → About.

// PERF: Three.js (~1.27 MB) is lazy-loaded via a dynamic import() on the FIRST open()
// (see below) so it never touches the panel's boot parse path — only users who actually
// open the preview pay to fetch/compile it. `THREE` holds the module namespace once loaded.
let THREE = null;

// CSP/offline-safe: prefer Space Grotesk if the OS has it, else a geometric system sans.
const FONT = "'Space Grotesk', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

// Stage markup (the 1920×1080 design canvas + the scrubber). Static, trusted template —
// no user/page data flows in; only fixed decorative inline styles (allowed by the page CSP,
// which sets no style-src). Ids mirror the source so the ported logic can query them.
// Layout: a centered 16:9 "video card" (#c3d-frame, sized in px by fit()) with the
// 1920×1080 stage scaled INTO it from its top-left corner, the scrubber directly
// below, then a caption. The frame carries an explicit px size + flex:none so the
// panel's flex layout can't shrink it (that squished the stage into a portrait
// sliver); the stage is absolutely-positioned inside, so its aspect never distorts.
const STAGE_HTML =
`<button id="c3d-close" type="button" aria-label="Close preview" style="position:absolute;top:14px;right:14px;z-index:20;width:34px;height:34px;display:flex;align-items:center;justify-content:center;background:rgba(18,18,20,0.82);border:1px solid rgba(255,255,255,0.12);border-radius:9px;color:#f6f4ef;font-size:20px;line-height:1;cursor:pointer;padding:0;">×</button>
<div id="c3d-frame" style="position:relative;flex:none;width:320px;height:180px;overflow:hidden;border-radius:16px;border:1px solid rgba(255,255,255,0.08);background:#08080b;box-shadow:0 24px 80px rgba(0,0,0,0.55);">
  <div id="c3d-stage" style="position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:top left;">
    <div style="position:absolute;inset:0;background:radial-gradient(125% 130% at 41% 47%, #191920 0%, #101015 36%, #08080b 66%, #020204 100%);"></div>
    <div id="c3d-stars" style="position:absolute;inset:0;overflow:hidden;"></div>
    <div id="c3d-cam" style="position:absolute;inset:0;transform-origin:350px 540px;">
      <div id="c3d-shadow" style="position:absolute;left:0;top:910px;width:200px;height:40px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(closest-side, rgba(0,0,0,0.72), rgba(0,0,0,0));opacity:0;pointer-events:none;"></div>
      <div id="c3d-rings" style="position:absolute;inset:0;pointer-events:none;"></div>
      <div id="c3d-trail" style="position:absolute;inset:0;pointer-events:none;"></div>
      <canvas id="c3d-canvas" style="position:absolute;left:0;top:0;width:1920px;height:1080px;pointer-events:none;"></canvas>
      <div id="c3d-word" style="position:absolute;left:516px;top:450px;font-family:${FONT};font-weight:700;font-size:92px;letter-spacing:-0.03em;color:#FAFAF8;line-height:1;opacity:0;">Companion</div>
      <div id="c3d-typed" style="position:absolute;left:516px;top:562px;display:flex;align-items:center;font-family:${FONT};font-weight:400;font-size:30px;letter-spacing:-0.003em;color:#CFCDC6;line-height:1.15;white-space:pre;opacity:0;"><span id="c3d-typedtext"></span><span id="c3d-caret" style="display:inline-block;width:3px;height:25px;margin-left:5px;background:#DE785B;border-radius:2px;opacity:0;"></span></div>
      <div id="c3d-third" style="position:absolute;left:516px;top:604px;font-family:${FONT};font-weight:400;font-size:26px;letter-spacing:-0.003em;color:#9A988F;line-height:1.15;white-space:pre;opacity:0;"><span style="color:#ECEBE7;font-weight:600;">Smart Copy</span><span>  —  AIs of your choice and features that will satisfy</span></div>
    </div>
  </div>
</div>
<div id="c3d-controls" style="flex:none;box-sizing:border-box;width:320px;margin-top:14px;display:flex;align-items:center;gap:12px;padding:8px 14px;background:rgba(18,18,20,0.92);border:1px solid rgba(255,255,255,0.09);border-radius:11px;font-family:${FONT};color:#f6f4ef;box-shadow:0 8px 30px rgba(0,0,0,0.5);">
  <div id="c3d-play" style="width:30px;height:30px;flex:none;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:8px;cursor:pointer;color:#f6f4ef;"></div>
  <div id="c3d-time" style="font-variant-numeric:tabular-nums;font-size:12px;width:74px;flex:none;text-align:center;color:#cfcdc6;">0:00 / 0:08</div>
  <div id="c3d-track" style="position:relative;flex:1;min-width:0;height:18px;display:flex;align-items:center;cursor:pointer;touch-action:none;">
    <div style="position:absolute;left:0;right:0;height:4px;background:rgba(255,255,255,0.15);border-radius:2px;"></div>
    <div id="c3d-prog" style="position:absolute;left:0;width:0%;height:4px;background:#DE785B;border-radius:2px;"></div>
    <div id="c3d-knob" style="position:absolute;left:0%;width:12px;height:12px;margin-left:-6px;background:#fff;border-radius:50%;box-shadow:0 2px 5px rgba(0,0,0,0.5);"></div>
  </div>
  <div id="c3d-fs" role="button" tabindex="0" aria-label="Enter full screen" style="width:30px;height:30px;flex:none;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:8px;cursor:pointer;color:#f6f4ef;"></div>
</div>
<div id="c3d-caption" style="flex:none;box-sizing:border-box;width:320px;margin-top:16px;padding:0 4px;text-align:center;font-family:${FONT};font-weight:400;color:#98968d;font-size:12.5px;line-height:1.55;">A context-aware, multi-LLM dev companion — highlight anything on a page and ask.</div>`;

class CompanionScene {
  constructor(root) {
    this.root = root;
    const $ = (id) => root.querySelector("#" + id);
    this.els = {
      root, stage: $("c3d-stage"), stars: $("c3d-stars"), cam: $("c3d-cam"),
      shadow: $("c3d-shadow"), rings: $("c3d-rings"), trail: $("c3d-trail"), canvas: $("c3d-canvas"),
      word: $("c3d-word"), typedWrap: $("c3d-typed"), typedText: $("c3d-typedtext"),
      caret: $("c3d-caret"), third: $("c3d-third"),
      play: $("c3d-play"), time: $("c3d-time"), track: $("c3d-track"), prog: $("c3d-prog"), knob: $("c3d-knob"),
      frame: $("c3d-frame"), controls: $("c3d-controls"), caption: $("c3d-caption"), fs: $("c3d-fs")
    };

    this.duration = 7.5; this.SETTLE = 2.62; this.FLOOR_Y = 884;
    this.TYPED = "Helps with your daily tasks or anything getting in your way";
    this.playing = true; this.dragging = false; this._sec = -1;

    const E = this.E = {
      linear: t => t, inQuad: t => t * t, inCubic: t => t * t * t, outQuad: t => t * (2 - t),
      outCubic: t => 1 - Math.pow(1 - t, 3),
      inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
      outBack: t => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
    };
    this.T  = [0.00, 0.58, 1.06, 1.50, 1.82, 2.14, 2.62];
    this.CX = [380,  520,  880,  1180, 1080, 760,  350];
    this.CY = [-200, 884,  430,  884,  660,  884,  540];
    this.RX = [0,    210,  360,  540,  620,  690,  720];
    this.RY = [0,    80,   150,  230,  290,  340,  360];
    this.RZ = [0,    100,  190,  280,  330,  355,  360];
    this.CYe = [E.inCubic, E.outQuad, E.inQuad, E.outQuad, E.inQuad, E.outBack];
    this.CXe = [E.linear, E.linear, E.linear, E.linear, E.linear, E.outBack];
    this.IMP  = [[0.58, 0.30], [1.50, 0.18], [2.14, 0.12]];
    this.SH   = [[0.58, 10], [1.50, 5], [2.14, 3]];
    this.HITS = [[0.58, 520, 1], [1.50, 1180, 0.72], [2.14, 760, 0.5]];

    this.playSVG  = '<svg width="13" height="13" viewBox="0 0 14 14"><path d="M3 2l9 5-9 5V2z" fill="currentColor"/></svg>';
    this.pauseSVG = '<svg width="13" height="13" viewBox="0 0 14 14"><rect x="3" y="2" width="3" height="10" fill="currentColor"/><rect x="8" y="2" width="3" height="10" fill="currentColor"/></svg>';
    // Video-player fullscreen glyphs: four corner brackets (expand / compress).
    this.fsEnterSVG = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5V2h3M12 5V2H9M2 9v3h3M12 9v3H9"/></svg>';
    this.fsExitSVG  = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2v3H2M9 2v3h3M5 12V9H2M9 12V9h3"/></svg>';

    this.time = 0;
    this.raf = 0;
    this.buildStars();
    this.buildRings();
    this.buildTrail();
    this.fit();
    this.bindUI();
    this._onResize = () => this.fit();
    window.addEventListener("resize", this._onResize);
    try { this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(this.els.root); } catch (e) {}
    requestAnimationFrame(this.fit);
    this.initThree();
    this.startClock();
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this._onResize);
    if (this.ro) { try { this.ro.disconnect(); } catch (e) {} }
    if (this._onFsChange) { document.removeEventListener("fullscreenchange", this._onFsChange); this._onFsChange = null; }
    // Release the WebGL context + GPU resources so reopening can't leak contexts.
    if (this.three) {
      const { renderer, mesh, mat, scene } = this.three;
      try { mesh.geometry.dispose(); } catch (e) {}
      try { mat.dispose(); } catch (e) {}
      try { if (scene.environment) scene.environment.dispose(); } catch (e) {}
      try { renderer.dispose(); } catch (e) {}
      try { renderer.forceContextLoss(); } catch (e) {}
      this.three = null;
    }
  }

  // ── helpers ────────────────────────────────────────────────────────────────
  clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  fmt(t) { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ":" + String(s).padStart(2, "0"); }
  sample(t, times, vals, eases) {
    if (t <= times[0]) return vals[0];
    const n = times.length; if (t >= times[n - 1]) return vals[n - 1];
    for (let i = 0; i < n - 1; i++) {
      if (t >= times[i] && t <= times[i + 1]) {
        const sp = times[i + 1] - times[i]; const u = sp ? (t - times[i]) / sp : 0;
        const e = (eases && eases[i]) || this.E.linear;
        return vals[i] + (vals[i + 1] - vals[i]) * e(u);
      }
    }
    return vals[n - 1];
  }
  lerpClamp(t, a, b, va, vb, e) { if (t <= a) return va; if (t >= b) return vb; return va + (vb - va) * e((t - a) / (b - a)); }
  impactSquash(t) { let s = 0; for (const [ti, a] of this.IMP) { const d = Math.abs(t - ti); if (d < 0.09) { const k = 1 - d / 0.09; s = Math.max(s, a * k * k); } } return s; }
  shake(t) { let ox = 0, oy = 0; for (const [ti, a] of this.SH) { const d = t - ti; if (d >= 0 && d < 0.30) { const k = a * (1 - d / 0.30); ox += Math.sin(d * 95) * k * 0.5; oy += Math.cos(d * 78) * k; } } return { ox, oy }; }

  // ── build DOM layers ─────────────────────────────────────────────────────────
  buildStars() {
    const rnd = this.mulberry32(20260626); this.starNodes = [];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 84; i++) {
      const x = rnd() * 1920, y = rnd() * 1080, r = 0.6 + rnd() * 1.7;
      const base = 0.3 + rnd() * 0.6, sp = 0.5 + rnd() * 1.9, ph = rnd() * 6.283;
      const big = rnd() < 0.13, warm = rnd() < 0.22;
      const el = document.createElement("div");
      el.style.cssText = "position:absolute;left:" + x + "px;top:" + y + "px;transform:translate(-50%,-50%);";
      if (big) {
        const sz = r * 4.2;
        el.style.width = sz + "px"; el.style.height = sz + "px";
        el.innerHTML =
          '<div style="position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,' + (warm ? "rgba(255,217,199,0.95)" : "rgba(255,255,255,0.95)") + ', rgba(255,255,255,0) 68%)"></div>' +
          '<div style="position:absolute;left:50%;top:50%;width:' + (sz * 1.7) + "px;height:" + Math.max(1, sz * 0.09) + 'px;transform:translate(-50%,-50%);background:linear-gradient(90deg,transparent,rgba(255,255,255,0.85),transparent)"></div>' +
          '<div style="position:absolute;left:50%;top:50%;width:' + Math.max(1, sz * 0.09) + "px;height:" + (sz * 1.7) + 'px;transform:translate(-50%,-50%);background:linear-gradient(180deg,transparent,rgba(255,255,255,0.85),transparent)"></div>';
      } else {
        el.style.width = (r * 2) + "px"; el.style.height = (r * 2) + "px";
        el.style.borderRadius = "50%"; el.style.background = warm ? "#FFD9C7" : "#fff";
        el.style.boxShadow = "0 0 " + (r * 2.4) + "px rgba(255,255,255,0.5)";
      }
      frag.appendChild(el); this.starNodes.push({ node: el, base, sp, ph });
    }
    this.els.stars.appendChild(frag);
  }

  buildRings() {
    this.ringNodes = [];
    for (const [ti, x, k] of this.HITS) {
      const el = document.createElement("div");
      el.style.cssText = "position:absolute;top:907px;transform:translate(-50%,-50%);border-radius:50%;border:2px solid rgba(255,255,255,0.5);opacity:0;";
      this.els.rings.appendChild(el);
      this.ringNodes.push({ node: el, ti, x, k });
    }
  }

  // Deterministic sparkle-particle trail: glints + 4-point dust stars emitted
  // along the flight path, gated by speed, each twinkling, drifting & fading.
  buildTrail() {
    const rnd = this.mulberry32(73310007);
    const SP = "M50 5 C50 30 70 50 95 50 C70 50 50 70 50 95 C50 70 30 50 5 50 C30 50 50 30 50 5 Z";
    this.particles = []; this.particleNodes = [];
    const REF = 2400, CAND = 540, hdt = 1 / 120;
    for (let k = 0; k < CAND; k++) {
      const et = 0.10 + (this.SETTLE - 0.10) * (k / CAND) + (rnd() - 0.5) * 0.022;
      const vx = (this.sample(et + hdt, this.T, this.CX, this.CXe) - this.sample(et - hdt, this.T, this.CX, this.CXe)) / (2 * hdt);
      const vy = (this.sample(et + hdt, this.T, this.CY, this.CYe) - this.sample(et - hdt, this.T, this.CY, this.CYe)) / (2 * hdt);
      const speed = Math.hypot(vx, vy);
      if (rnd() > this.clamp(speed / REF, 0.2, 1)) continue;
      const core = rnd() < 0.5;
      const warm = rnd() < 0.3;
      const vlen = speed || 1, nx = -vy / vlen, ny = vx / vlen, ax = vx / vlen, ay = vy / vlen;
      const spread = (core ? 26 : 72) * (rnd() - 0.5);
      const along = (core ? 16 : 38) * (rnd() - 0.5);
      this.particles.push({
        et, life: core ? 0.22 + rnd() * 0.3 : 0.55 + rnd() * 0.6,
        ox: nx * spread + ax * along, oy: ny * spread + ay * along,
        vx: (core ? 60 : 150) * (rnd() - 0.5), vy: (core ? 60 : 150) * (rnd() - 0.5) - (core ? 20 : 55),
        grav: core ? 40 : 95, size: core ? 5 + rnd() * 10 : 13 + rnd() * 24,
        rot: rnd() * 360, rotV: (rnd() - 0.5) * 300,
        star: core ? rnd() < 0.4 : rnd() < 0.85, warm,
        twPhase: rnd() * 6.283, twSpeed: 7 + rnd() * 12
      });
    }
    // impact sprays — sparkle fountains burst up on each floor hit
    for (const [hitT, hx, intensity] of this.HITS) {
      const cnt = Math.round(11 + intensity * 16);
      for (let j = 0; j < cnt; j++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2.3;
        const spd = (90 + rnd() * 250) * (0.6 + intensity * 0.6);
        const warm = rnd() < 0.3;
        this.particles.push({
          et: hitT + rnd() * 0.03, life: 0.32 + rnd() * 0.5,
          ox: (rnd() - 0.5) * 30, oy: -6,
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, grav: 240,
          size: 5 + rnd() * 13, rot: rnd() * 360, rotV: (rnd() - 0.5) * 320,
          star: rnd() < 0.7, warm, twPhase: rnd() * 6.283, twSpeed: 9 + rnd() * 12
        });
      }
    }
    // settle flourish — radial sparkle burst when the logo locks into place
    const BURST = 50;
    for (let j = 0; j < BURST; j++) {
      const a = (j / BURST) * Math.PI * 2 + rnd() * 0.25;
      const spd = 130 + rnd() * 340;
      const warm = rnd() < 0.3;
      this.particles.push({
        et: this.SETTLE + 0.02 + rnd() * 0.05, life: 0.55 + rnd() * 0.7,
        ox: Math.cos(a) * 30, oy: Math.sin(a) * 24 - 8,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 45, grav: 60,
        size: 7 + rnd() * 18, rot: rnd() * 360, rotV: (rnd() - 0.5) * 260,
        star: rnd() < 0.82, warm, twPhase: rnd() * 6.283, twSpeed: 8 + rnd() * 12
      });
    }
    const frag = document.createDocumentFragment();
    for (const pt of this.particles) {
      const el = document.createElement("div"), sz = pt.size;
      el.style.cssText = "position:absolute;left:0;top:0;width:" + sz + "px;height:" + sz + "px;opacity:0;will-change:transform,opacity;";
      const col = pt.warm ? "#FFE0CC" : "#FFFFFF";
      const glow = pt.warm ? "rgba(255,224,204,0.55)" : "rgba(255,255,255,0.55)";
      if (pt.star) {
        el.innerHTML =
          '<div style="position:absolute;left:50%;top:50%;width:' + (sz * 1.7) + "px;height:" + (sz * 1.7) + 'px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle,' + glow + ',rgba(255,255,255,0) 62%)"></div>' +
          '<svg viewBox="0 0 100 100" width="' + sz + '" height="' + sz + '" style="position:absolute;inset:0;display:block"><path d="' + SP + '" fill="' + col + '"/></svg>';
      } else {
        el.innerHTML =
          '<div style="position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,' + col + ',rgba(255,255,255,0) 64%)"></div>' +
          '<div style="position:absolute;left:50%;top:50%;width:' + (sz * 2) + "px;height:" + Math.max(1, sz * 0.14) + "px;transform:translate(-50%,-50%);border-radius:" + sz + "px;background:linear-gradient(90deg,transparent," + col + ',transparent)"></div>' +
          '<div style="position:absolute;left:50%;top:50%;width:' + Math.max(1, sz * 0.14) + "px;height:" + (sz * 2) + "px;transform:translate(-50%,-50%);border-radius:" + sz + "px;background:linear-gradient(180deg,transparent," + col + ',transparent)"></div>';
      }
      frag.appendChild(el); this.particleNodes.push(el);
    }
    this.els.trail.appendChild(frag);
  }

  fit = () => {
    if (!this.els || !this.els.frame) return;
    // Fit the 16:9 stage into the panel as a centered video card, reserving room below
    // it for the scrubber + caption. Portrait side panels letterbox by design — the
    // card frames it deliberately instead of leaving a tiny strip lost in black. The
    // frame gets an explicit px size (below) so flex can't shrink it out of aspect.
    const MARGIN = 20, RESERVE = 116; // px around the card + room for controls + caption
    const availW = Math.max(80, this.root.clientWidth - MARGIN * 2);
    const availH = Math.max(80, this.root.clientHeight - MARGIN * 2 - RESERVE);
    const s = Math.min(availW / 1920, availH / 1080);
    if (!isFinite(s) || s <= 0) { requestAnimationFrame(this.fit); return; }
    const fw = Math.round(1920 * s), fh = Math.round(1080 * s);
    this.els.frame.style.width = fw + "px";
    this.els.frame.style.height = fh + "px";
    this.els.stage.style.transform = "scale(" + s + ")"; // origin top-left → fills the frame
    this.els.controls.style.width = Math.max(fw, 248) + "px"; // scrubber + fs button span the card width
    this.els.caption.style.width = Math.max(fw, 260) + "px";
  };

  bindUI() {
    const els = this.els;
    els.play.innerHTML = this.playing ? this.pauseSVG : this.playSVG;
    els.play.addEventListener("click", () => {
      this.playing = !this.playing;
      els.play.innerHTML = this.playing ? this.pauseSVG : this.playSVG;
    });
    const setFromX = (clientX) => {
      const r = els.track.getBoundingClientRect();
      const f = this.clamp((clientX - r.left) / r.width, 0, 1);
      this.time = f * this.duration; this.renderFrame(this.time); this.updatePlayUI();
    };
    els.track.addEventListener("pointerdown", (e) => { this.dragging = true; try { els.track.setPointerCapture(e.pointerId); } catch (x) {} setFromX(e.clientX); });
    els.track.addEventListener("pointermove", (e) => { if (this.dragging) setFromX(e.clientX); });
    els.track.addEventListener("pointerup", () => { this.dragging = false; });
    els.track.addEventListener("pointercancel", () => { this.dragging = false; });

    // Fullscreen — a video-player-style control at the right of the scrubber. Only wired when
    // the platform actually permits it (document.fullscreenEnabled); some embedded surfaces
    // block requestFullscreen, and a control that silently no-ops is worse than none.
    if (els.fs && document.fullscreenEnabled) {
      els.fs.innerHTML = this.fsEnterSVG;
      const toggle = () => this.toggleFullscreen();
      els.fs.addEventListener("click", toggle);
      els.fs.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
      });
      this._onFsChange = () => this.syncFullscreen();
      document.addEventListener("fullscreenchange", this._onFsChange);
    } else if (els.fs) {
      els.fs.style.display = "none"; // fullscreen unavailable here → hide the dead control
    }
  }

  // Toggle OS fullscreen on the whole overlay (#c3d-root) so the video card AND the scrubber
  // scale up together; the fullscreenchange handler (syncFullscreen) refits to the new size.
  toggleFullscreen() {
    if (document.fullscreenElement) {
      const p = document.exitFullscreen && document.exitFullscreen();
      if (p && p.catch) p.catch(() => {});
    } else {
      const p = this.root.requestFullscreen && this.root.requestFullscreen();
      if (p && p.catch) p.catch(() => {}); // blocked by permissions policy → stay windowed
    }
  }

  // Reflect fullscreen state in the button (icon + label) and refit the card to the new
  // viewport. The ResizeObserver usually catches the resize too; fit() here avoids a
  // one-frame letterbox mismatch on the transition.
  syncFullscreen() {
    const on = document.fullscreenElement === this.root;
    if (this.els.fs) {
      this.els.fs.innerHTML = on ? this.fsExitSVG : this.fsEnterSVG;
      this.els.fs.setAttribute("aria-label", on ? "Exit full screen" : "Enter full screen");
    }
    this.fit();
    requestAnimationFrame(this.fit);
  }

  updatePlayUI() {
    const f = (this.time / this.duration) * 100;
    this.els.prog.style.width = f + "%";
    this.els.knob.style.left = f + "%";
    this.els.time.textContent = this.fmt(this.time) + " / " + this.fmt(this.duration);
  }

  // ── Three.js ──────────────────────────────────────────────────────────────
  buildEnv(renderer) {
    const c = document.createElement("canvas"); c.width = 8; c.height = 256;
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0.0, "#fbf4ec"); grd.addColorStop(0.38, "#ecc9b2");
    grd.addColorStop(0.68, "#7c4c37"); grd.addColorStop(1.0, "#1b0d07");
    g.fillStyle = grd; g.fillRect(0, 0, 8, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose(); pmrem.dispose();
    return env;
  }

  initThree() {
    if (!THREE) { this.showUnsupported(); return; } // Three.js didn't load → skip the 3D layer
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: this.els.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    } catch (e) { this.showUnsupported(); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(1920, 1080, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    const fov = 28;
    const camera = new THREE.PerspectiveCamera(fov, 1920 / 1080, 0.1, 100);
    camera.position.set(0, 0, 8);
    this.PXU = (1080 / 2) / (8 * Math.tan((fov / 2) * Math.PI / 180));

    scene.environment = this.buildEnv(renderer);

    scene.add(new THREE.HemisphereLight(0xfff3ea, 0x2a1206, 0.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(-4, 6, 6); scene.add(key);
    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.45); fill.position.set(5, 0.5, 4); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd9c7, 0.9); rim.position.set(0, -3, -5); scene.add(rim);

    const shape = new THREE.Shape();
    shape.moveTo(0, 1);
    shape.bezierCurveTo(0, 0.49, 0.49, 0, 1, 0);
    shape.bezierCurveTo(0.49, 0, 0, -0.49, 0, -1);
    shape.bezierCurveTo(0, -0.49, -0.49, 0, -1, 0);
    shape.bezierCurveTo(-0.49, 0, 0, 0.49, 0, 1);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.12, bevelSegments: 6, curveSegments: 64, steps: 1 });
    geo.center(); geo.computeVertexNormals();

    const mat = new THREE.MeshPhysicalMaterial({ color: 0xE07B5C, roughness: 0.5, metalness: 0.0, clearcoat: 0.28, clearcoatRoughness: 0.55, envMapIntensity: 1.0 });
    const mesh = new THREE.Mesh(geo, mat); mesh.scale.setScalar(0.5);
    const group = new THREE.Group(); group.add(mesh); scene.add(group);

    this.three = { renderer, scene, camera, group, mesh, mat };
    this.renderFrame(this.time);
  }

  // WebGL unavailable → a graceful message instead of a blank black overlay.
  showUnsupported() {
    const msg = document.createElement("div");
    msg.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:" + FONT + ";color:#CFCDC6;font-size:15px;line-height:1.5;";
    msg.textContent = "The Companion preview needs WebGL, which isn't available here.";
    this.root.appendChild(msg);
  }

  // ── clock (rAF only; the source's blob-Worker is blocked by worker-src 'self') ──
  startClock() {
    let last = null;
    const loop = (now) => {
      this.raf = requestAnimationFrame(loop);
      if (last == null) last = now;
      let dt = (now - last) / 1000; last = now;
      if (!(dt >= 0)) dt = 0;
      if (dt > 0.1) dt = 0.1;
      if (this.playing && !this.dragging) {
        this.time += dt;
        if (this.time >= this.duration) this.time = this.time % this.duration;
      }
      this.renderFrame(this.time);
      if (!this.dragging) this.updatePlayUI();
    };
    this.raf = requestAnimationFrame(loop);
  }

  renderFrame(t) {
    const E = this.E;
    const cx = this.sample(t, this.T, this.CX, this.CXe);
    const cy = this.sample(t, this.T, this.CY, this.CYe);
    const rx = this.sample(t, this.T, this.RX);
    const ry = this.sample(t, this.T, this.RY);
    const rz = this.sample(t, this.T, this.RZ);
    let wob = 0, sB = 1, yWob = 0, idleRY = 0;
    if (t > this.SETTLE) {
      const d = t - this.SETTLE;
      // elastic spring arrival — grows into a scale pop, then settles with a rotational/vertical spring
      sB = 1 + 0.12 * Math.sin(d * 15) * Math.exp(-d * 5);
      wob = Math.sin(d * 12) * Math.exp(-d * 4.5) * 5;
      yWob = Math.sin(d * 13) * Math.exp(-d * 5) * -7;
      const idle = this.clamp((d - 0.7) / 1.3, 0, 1);   // gentle product-shot life after landing
      idleRY = Math.sin(d * 0.85) * 5 * idle;
      sB *= 1 + Math.sin(d * 1.3) * 0.01 * idle;
      yWob += Math.sin(d * 1.1) * 4 * idle;
    }
    // squash & stretch — elongate along fall/launch in the air, flatten on contact
    const sq = this.impactSquash(t);
    const hdt = 1 / 110;
    const vyN = (this.sample(t + hdt, this.T, this.CY, this.CYe) - this.sample(t - hdt, this.T, this.CY, this.CYe)) / (2 * hdt);
    const vxN = (this.sample(t + hdt, this.T, this.CX, this.CXe) - this.sample(t - hdt, this.T, this.CX, this.CXe)) / (2 * hdt);
    const supp = 1 - this.clamp(sq / 0.16, 0, 1);
    const airStretch = this.clamp(Math.abs(vyN) / 2800, 0, 0.38) * supp;
    const horiz = this.clamp(Math.abs(vxN) / 4600, 0, 0.12) * supp;
    const q = sq - airStretch;                 // q>0 flatten (wide/short), q<0 stretch (tall/thin)
    const sx = (1 + q * 0.55 + horiz) * sB;
    const sy = (1 - q - horiz * 0.5) * sB;

    if (this.three) {
      const { group, mesh, renderer, scene, camera } = this.three;
      group.position.set((cx - 960) / this.PXU, (540 - (cy + yWob)) / this.PXU, 0);
      group.scale.set(sx, sy, 1);
      const D2R = Math.PI / 180;
      mesh.rotation.set(rx * D2R, (ry + idleRY) * D2R, (rz + wob) * D2R);
      renderer.render(scene, camera);
    }

    // contact shadow
    const close = this.clamp((cy - 380) / (this.FLOOR_Y - 380), 0, 1);
    const phase = t < 3.0 ? 1 : this.clamp(1 - (t - 3.0) / 0.45, 0, 1);
    const sh = this.els.shadow;
    sh.style.left = cx + "px";
    sh.style.width = (120 + close * 220) + "px";
    sh.style.height = (14 + close * 30) + "px";
    sh.style.opacity = (0.05 + close * 0.42) * phase;
    sh.style.filter = "blur(" + ((1 - close) * 10 + 3) + "px)";

    // impact rings
    for (const r of this.ringNodes) {
      const d = t - r.ti;
      if (d < 0 || d > 0.5) { r.node.style.opacity = 0; continue; }
      const p = d / 0.5, e = E.outCubic(p), w = 50 + e * (220 * r.k + 60);
      r.node.style.left = r.x + "px";
      r.node.style.width = w + "px";
      r.node.style.height = (w * 0.26) + "px";
      r.node.style.opacity = (1 - p) * 0.5 * r.k;
    }

    // starfield twinkle
    for (const s of this.starNodes) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      s.node.style.opacity = this.clamp(s.base * (0.22 + 0.78 * tw), 0, 1);
    }

    // sparkle-particle trail behind the logo
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i], node = this.particleNodes[i];
      const age = t - pt.et;
      if (age < 0 || age > pt.life) { if (node.style.opacity !== "0") node.style.opacity = "0"; continue; }
      const u = age / pt.life;
      const bx = this.sample(pt.et, this.T, this.CX, this.CXe) + pt.ox;
      const by = this.sample(pt.et, this.T, this.CY, this.CYe) + pt.oy;
      const x = bx + pt.vx * age;
      const y = by + pt.vy * age + pt.grav * age * age;
      const pop = u < 0.16 ? E.outCubic(u / 0.16) : 1;
      const sc = pop * (0.45 + 0.55 * (1 - u));
      const fade = u < 0.12 ? u / 0.12 : (u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1);
      const tw = 0.5 + 0.5 * Math.sin(t * pt.twSpeed + pt.twPhase);
      node.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-50%) rotate(" + (pt.rot + pt.rotV * age) + "deg) scale(" + sc + ")";
      node.style.opacity = this.clamp(fade * (0.55 + 0.45 * tw), 0, 1);
    }

    // camera push-in + settle thump + shake
    let z = this.lerpClamp(t, 2.7, 7.5, 1, 1.018, E.inOutSine);
    if (t >= this.SETTLE) { const d = t - this.SETTLE; z += Math.sin(d * 10) * Math.exp(-d * 5.5) * 0.016; }
    const { ox, oy } = this.shake(t);
    this.els.cam.style.transform = "translate(" + ox + "px," + oy + "px) scale(" + z + ")";

    this.updateText(t);
  }

  updateText(t) {
    const E = this.E, cl = (v, a, b) => this.clamp(v, a, b);
    // wordmark
    const aw = 2.80, w = this.els.word;
    if (t >= aw) {
      const e = E.outCubic(cl((t - aw) / 0.6, 0, 1));
      w.style.opacity = cl((t - aw) / 0.4, 0, 1);
      w.style.transformOrigin = "0% 50%";
      w.style.transform = "translateY(" + ((1 - e) * 22) + "px) scale(" + (0.985 + 0.015 * e) + ")";
    } else { w.style.opacity = 0; }
    // typed line
    const st = 3.18, cps = 33, full = this.TYPED, len = full.length, tw = this.els.typedWrap;
    if (t >= st) {
      tw.style.opacity = cl((t - st) / 0.15, 0, 1);
      const nn = Math.floor((t - st) * cps);
      const n = nn < 0 ? 0 : (nn > len ? len : nn);
      this.els.typedText.textContent = full.slice(0, n);
      const done = n >= len, doneAt = st + len / cps;
      this.els.caret.style.opacity = done ? cl(1 - (t - doneAt) / 0.5, 0, 1) : 1;
    } else { tw.style.opacity = 0; this.els.typedText.textContent = ""; this.els.caret.style.opacity = 0; }
    // third line
    const a3 = 5.10, th = this.els.third;
    if (t >= a3) {
      const e = E.outCubic(cl((t - a3) / 0.6, 0, 1));
      th.style.opacity = cl((t - a3) / 0.45, 0, 1);
      th.style.transform = "translateY(" + ((1 - e) * 16) + "px)";
    } else { th.style.opacity = 0; }
  }
}

// ── Overlay lifecycle ────────────────────────────────────────────────────────
let overlay = null;
let scene = null;
let escHandler = null;

async function open() {
  if (overlay) return; // already showing
  overlay = document.createElement("div");
  overlay.id = "c3d-root";
  overlay.className = "companion-preview";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Companion preview");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:2147483600;background:#0b0b0e;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;opacity:0;transition:opacity .22s ease;";
  overlay.innerHTML = STAGE_HTML; // static, trusted template (no user/page data)
  document.body.appendChild(overlay);

  // Dismiss: × button, Esc, or a click on the letterbox (the root itself). Wired BEFORE the
  // async import so the preview can be closed even while Three.js is still loading.
  overlay.querySelector("#c3d-close").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  escHandler = (e) => {
    if (e.key !== "Escape") return;
    // In fullscreen, Esc is the browser's native "exit fullscreen" — let it do that and keep
    // the preview open (the user is leaving fullscreen, not dismissing). Still stop it from
    // reaching the panel's other Esc handlers underneath.
    if (document.fullscreenElement) { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation(); close();
  };
  document.addEventListener("keydown", escHandler, true); // capture → beats the panel's other Esc handlers

  // PERF: lazy-load Three.js on first open (dynamic import stays same-origin → 'self', CSP-safe),
  // so the 1.27 MB library never loads at panel boot. Cached by the module loader after this.
  try { if (!THREE) THREE = await import("./vendor/three.module.js"); }
  catch (e) { THREE = null; } // load failed → the scene still plays starfield/text + shows a notice
  if (!overlay) return; // closed during the await → don't build into a detached node

  try {
    scene = new CompanionScene(overlay);
    overlay.dataset.ready = "1"; // scene mounted (wired controls + clock live) — deterministic hook for tests
  } catch (e) {
    // Construction failed (no Three.js / WebGL) — show a message rather than a blank screen.
    const msg = document.createElement("div");
    msg.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:" + FONT + ";color:#CFCDC6;";
    msg.textContent = "Couldn't start the Companion preview.";
    overlay.appendChild(msg);
  }

  requestAnimationFrame(() => { if (overlay) overlay.style.opacity = "1"; }); // fade in
}

function close() {
  if (!overlay) return;
  // Leave fullscreen first so the node we're about to remove isn't the fullscreen element
  // (removing that would drop out of fullscreen abruptly on a blank frame).
  if (document.fullscreenElement) { const p = document.exitFullscreen && document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); }
  if (escHandler) { document.removeEventListener("keydown", escHandler, true); escHandler = null; }
  if (scene) { try { scene.destroy(); } catch (e) {} scene = null; }
  const node = overlay;
  overlay = null;
  node.style.opacity = "0";
  setTimeout(() => { node.remove(); }, 240); // after the fade-out
}

window.CompanionPreview = { open, close };
