#!/usr/bin/env node
// FIX (#5): guard the two hand-kept copies of the Markdown block parser from drifting apart —
// parseBlocks/parseFenceFile in sidepanel.js (the LIVE streaming render) and parser.worker.js
// (the off-thread history parse). They MUST produce identical block data or history reopens
// render differently than the live stream. This extracts both copies, runs a fixture corpus
// through each, and FAILS (exit 1) on any divergence.
//
//   Run:  node test/parser-sync.js
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

// Pull `function <name>(...) { ... }` source out of a browser script by brace-matching. (Both of
// these functions contain no braces inside string/regex literals, so a plain depth counter is safe.)
function extractFns(src, names) {
  let out = "";
  for (const name of names) {
    const start = src.indexOf(`function ${name}(`);
    if (start < 0) throw new Error(`${name} not found`);
    let depth = 0;
    let end = -1;
    for (let i = src.indexOf("{", start); i < src.length; i++) {
      const c = src[i];
      if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        end = i + 1;
        break;
      }
    }
    if (end < 0) throw new Error(`${name} body not closed`);
    out += src.slice(start, end) + "\n\n";
  }
  return out;
}

// Build a standalone parseBlocks from a file's source. parseFenceFile is extracted first because
// parseBlocks calls it; both share the closure created by `new Function`.
function buildParser(file) {
  const src = fs.readFileSync(path.join(ROOT, file), "utf8");
  const body = extractFns(src, ["parseFenceFile", "parseBlocks"]) + "return parseBlocks;";
  return new Function(body)();
}

const panel = buildParser("sidepanel.js");
const worker = buildParser("parser.worker.js");

// Corpus exercising the block-level features parseBlocks actually distinguishes: prose vs fenced
// code, language + filename info strings, indentation-tolerant open/close fences, list-nested and
// unclosed fences (the streaming case), and mixed documents.
const FIXTURES = [
  "",
  "Just a single line of prose.",
  "Para one.\n\nPara two with `inline code` left as prose.",
  "Here is code:\n```\nplain();\n```\nand after.",
  "```js\nconst x = 1;\nconsole.log(x);\n```",
  '```js title="app.js"\nexport const x = 1;\n```',
  "```python utils.py\ndef f():\n    return 1\n```",
  "1. step\n2. code below\n   ```js\n   doThing();\n   ```\n3. done",
  "```\nno language here\n```",
  "```ts\nlet open = true; // unclosed fence (mid-stream)",
  "# Heading\n\n- a\n- b\n\n> quote\n\n```go\nfunc main() {}\n```\n\ntrailing prose",
  "Text with a stray ```inline``` style backtick run.",
  "    ```js\n    indented();\n    ```",
];

let failures = 0;
FIXTURES.forEach((md, i) => {
  const a = JSON.stringify(panel(md));
  const b = JSON.stringify(worker(md));
  if (a !== b) {
    failures++;
    console.error(`✗ fixture #${i} diverged`);
    console.error(`    sidepanel.js : ${a}`);
    console.error(`    worker.js    : ${b}`);
  }
});

if (failures) {
  console.error(`\n${failures}/${FIXTURES.length} fixture(s) diverged — the parseBlocks copies are OUT OF SYNC.`);
  process.exit(1);
}
console.log(`✓ parser-sync: ${FIXTURES.length} fixtures agree across sidepanel.js and parser.worker.js.`);
