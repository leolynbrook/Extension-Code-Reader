// parser.worker.js — offloads heavy Markdown block-parsing OFF the main thread.
//
// This is a pure string → block-data transform (NO DOM access — workers have no
// DOM), so it's safe to run here; the panel renders the returned block array. The
// panel posts { id, text } and gets back { id, blocks }.
//
// ⚠️ KEEP IN SYNC with parseBlocks/parseFenceFile in sidepanel.js — that copy is the
// synchronous fallback used when this worker is unavailable. The logic is identical.

self.onmessage = (e) => {
  const { id, text } = e.data || {};
  try {
    self.postMessage({ id, blocks: parseBlocks(text || "") });
  } catch (_) {
    self.postMessage({ id, blocks: [{ type: "prose", content: text || "" }] });
  }
};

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
