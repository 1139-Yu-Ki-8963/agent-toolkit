#!/usr/bin/env node
// ルールの文書の題名と版を出し、強さの語を持つ行を重さとともに並べる(step 4-5、4-6)。
// --draft と --excluded を渡したときは、強さの語を持つ行のうち、下書きの引用にも入れなかった決まりの引用にもない行を並べる(step 4-8)。
// 終了コード 0 正常(--draft のときは、引用にない行が 0 行)、1 引用にない行がある、2 呼び出しの誤り。
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const STRONG_JA = ["必ず", "しなければならない", "してはいけない", "してはならない", "禁止", "べき"];
const WEAK_JA = ["なるべく", "望ましい", "推奨", "原則"];
const STRONG_EN = [/\bmust(?: not)?\b/i, /\bnever\b/i, /\bdon['’]t\b/i, /\bdo not\b/i, /\bshall(?: not)?\b/i, /\brequired\b/i];
const WEAK_EN = [/\bshould(?: not)?\b/i, /\bavoid\b/i, /\bprefer\b/i, /\brecommended\b/i];
const LEADING_DO = /^(?:[-*+]\s+|\d+\.\s+)?do\b(?!['’]?n)/i;

function plain(line) {
  return line.replace(/\*\*|__|`/g, "").trim();
}

function strengthOf(line) {
  const t = plain(line);
  const strong = [];
  const weak = [];
  for (const w of STRONG_JA) if (t.includes(w)) strong.push(w);
  for (const w of WEAK_JA) if (t.includes(w)) weak.push(w);
  for (const r of STRONG_EN) { const m = t.match(r); if (m) strong.push(m[0]); }
  for (const r of WEAK_EN) { const m = t.match(r); if (m) weak.push(m[0]); }
  const lead = t.match(LEADING_DO);
  if (lead) strong.push(lead[0].replace(/^(?:[-*+]\s+|\d+\.\s+)/, ""));
  if (strong.length) return { weight: "直す", words: [...strong, ...weak] };
  if (weak.length) return { weight: "できれば直す", words: weak };
  return null;
}

function bodyLines(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) i = end + 1;
  }
  let fence = false;
  for (; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (!fence) out.push({ line: i + 1, text: lines[i] });
  }
  return out;
}

function titleOf(text, ext) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    for (const l of lines.slice(1, end > 0 ? end : 1)) {
      const m = l.match(/^name:\s*(.+?)\s*$/);
      if (m) return m[1].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  if (ext === ".html" || ext === ".htm") {
    const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (m) return m[1].replace(/<[^>]+>/g, "").trim() || null;
    return null;
  }
  const h1 = lines.find((l) => /^# \S/.test(l));
  return h1 ? h1.slice(2).trim() : null;
}

function quotesOf(text) {
  const q = [];
  for (const l of text.split("\n")) {
    const m = l.match(/^- (?:出典|採らなかった決まり|決まりの引用): (?:S\d+ (?:\S+ )?)?「(.+)」/) || l.match(/^- 決まりの引用: (.+)$/);
    if (m) q.push(plain(m[1]));
  }
  return q;
}

function uncovered(sentences, quotes) {
  return sentences.filter((s) => {
    const t = plain(s.text).replace(/^(?:[-*+]\s+|\d+\.\s+)/, "");
    return !quotes.some((q) => q.length > 0 && (t.includes(q) || q.includes(t)));
  });
}

function gitTop(dir) {
  let d = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(d, ".git"))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

function sourceOf(projectDir, target) {
  const posix = (p) => p.split(path.sep).join("/");
  const abs = path.resolve(target);
  const rel = path.relative(path.resolve(projectDir), abs);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) return posix(rel);
  const top = gitTop(projectDir);
  if (top) {
    const fromTop = path.relative(top, abs);
    if (fromTop && !fromTop.startsWith("..") && !path.isAbsolute(fromTop)) return `${path.basename(top)}/${posix(fromTop)}`;
  }
  return posix(abs);
}

function read(files, fallback) {
  const hash = crypto.createHash("sha256");
  const sentences = [];
  for (const f of files) {
    const buf = fs.readFileSync(f);
    hash.update(buf);
    for (const l of bodyLines(buf.toString("utf8"))) {
      const s = strengthOf(l.text);
      if (s) sentences.push({ file: f, line: l.line, text: l.text, weight: s.weight, words: s.words });
    }
  }
  let title = null;
  if (files.length === 1) title = titleOf(fs.readFileSync(files[0], "utf8"), path.extname(files[0]).toLowerCase());
  return { title: title || fallback, version: hash.digest("hex"), sentences };
}

function parseArgs(argv) {
  const a = { files: [], fallback: null, draft: null, excluded: null, project: null, source: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--fallback") a.fallback = argv[++i];
    else if (argv[i] === "--project") a.project = argv[++i];
    else if (argv[i] === "--source") a.source = argv[++i];
    else if (argv[i] === "--draft") a.draft = argv[++i];
    else if (argv[i] === "--excluded") a.excluded = argv[++i];
    else if (argv[i].startsWith("--")) throw new Error(`知らない引数: ${argv[i]}`);
    else a.files.push(argv[i]);
  }
  if (a.files.length === 0 || !a.fallback) throw new Error("ルールの文書のファイルを 1 つ以上と --fallback が要る");
  if (!a.project !== !a.source) throw new Error("--project と --source は 2 つそろえて渡す");
  return a;
}

function main() {
  let a;
  let r;
  try {
    a = parseArgs(process.argv.slice(2));
    r = read(a.files, a.fallback);
    if (a.project) r.source = sourceOf(a.project, a.source);
    if (a.draft) {
      const quotes = quotesOf(fs.readFileSync(a.draft, "utf8"));
      if (a.excluded && fs.existsSync(a.excluded)) quotes.push(...quotesOf(fs.readFileSync(a.excluded, "utf8")));
      r.uncovered = uncovered(r.sentences, quotes);
    }
  } catch (e) {
    console.log(`呼び出しの誤り: ${e.message.split("\n")[0]}`);
    process.exit(2);
  }
  console.log(JSON.stringify(r));
  process.exit(r.uncovered && r.uncovered.length > 0 ? 1 : 0);
}

if (require.main === module) main();
module.exports = { plain, strengthOf, bodyLines, titleOf, quotesOf, uncovered, read, gitTop, sourceOf };
