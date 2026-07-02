// security-fix visual-qa: minimal chrome.* stubs so sidepanel.html + sidepanel.js can BOOT
// in a headless page. Chrome can't screenshot a real side panel, so we render the panel as an
// ordinary page with the extension APIs mocked. This is a PAINTS-WITHOUT-THROWING smoke test
// ONLY — no real storage, streaming, OAuth, or messaging. Loaded before any panel script.
(function () {
  "use strict";
  var noop = function () {};

  // A storage area backed by an in-memory object, supporting BOTH promise and callback styles.
  function makeArea() {
    var store = {};
    return {
      get: function (keys, cb) {
        var out = {};
        if (keys == null) out = Object.assign({}, store);
        else if (typeof keys === "string") { if (keys in store) out[keys] = store[keys]; }
        else if (Array.isArray(keys)) keys.forEach(function (k) { if (k in store) out[k] = store[k]; });
        else if (typeof keys === "object") {
          out = Object.assign({}, keys);
          Object.keys(keys).forEach(function (k) { if (k in store) out[k] = store[k]; });
        }
        return typeof cb === "function" ? void cb(out) : Promise.resolve(out);
      },
      set: function (obj, cb) {
        Object.assign(store, obj || {});
        return typeof cb === "function" ? void cb() : Promise.resolve();
      },
      remove: function (keys, cb) {
        (Array.isArray(keys) ? keys : [keys]).forEach(function (k) { delete store[k]; });
        return typeof cb === "function" ? void cb() : Promise.resolve();
      },
      clear: function (cb) {
        Object.keys(store).forEach(function (k) { delete store[k]; });
        return typeof cb === "function" ? void cb() : Promise.resolve();
      },
      getBytesInUse: function (keys, cb) {
        var fn = typeof keys === "function" ? keys : cb;
        return typeof fn === "function" ? void fn(0) : Promise.resolve(0);
      },
      onChanged: { addListener: noop, removeListener: noop },
    };
  }

  function makePort() {
    return {
      name: "AI_STREAM",
      postMessage: noop,
      disconnect: noop,
      onMessage: { addListener: noop, removeListener: noop },
      onDisconnect: { addListener: noop, removeListener: noop },
    };
  }

  var evt = { addListener: noop, removeListener: noop, hasListener: function () { return false; } };
  var cbOrPromise = function (val) { return function (a, cb) { var fn = typeof a === "function" ? a : cb; return typeof fn === "function" ? void fn(val) : Promise.resolve(val); }; };

  globalThis.chrome = {
    runtime: {
      id: "security-fix-headless-stub",
      lastError: undefined,
      connect: function () { return makePort(); },
      sendMessage: function (msg, cb) {
        var res = { ok: true };
        var fn = typeof msg === "function" ? msg : cb;
        return typeof fn === "function" ? void fn(res) : Promise.resolve(res);
      },
      onMessage: evt,
      onConnect: evt,
      onInstalled: evt,
      onStartup: evt,
      getURL: function (p) { return String(p || ""); },
      getManifest: function () { return { version: "0.4.0", version_name: "0.4.0 (beta)" }; },
    },
    storage: { local: makeArea(), sync: makeArea(), session: makeArea() },
    commands: { getAll: cbOrPromise([]) },
    identity: {
      getAuthToken: cbOrPromise(null),
      removeCachedAuthToken: cbOrPromise(undefined),
      getProfileUserInfo: cbOrPromise({ email: "", id: "" }),
    },
    tabs: { query: cbOrPromise([]), create: noop, update: noop },
    windows: { getCurrent: cbOrPromise({ id: 1 }) },
    sidePanel: {
      open: function () { return Promise.resolve(); },
      setPanelBehavior: function () { return Promise.resolve(); },
      setOptions: function () { return Promise.resolve(); },
    },
    scripting: { executeScript: function () { return Promise.resolve([]); } },
  };
})();
