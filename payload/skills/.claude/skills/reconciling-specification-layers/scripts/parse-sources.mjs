#!/usr/bin/env node
// 目的: 設計の文書(.md、.markdown、.txt)を見出しの下の 1 文ごとの記載に、コード(JavaScript と TypeScript)を関数に、テストをテストケースに切り、文の指紋と番号の書き方を付けて、作業中の spec.db の entry_now、code_symbol、test_case、source_file に書く。探す範囲は、設計の文書とコードとテストの各フォルダの下の全階層で、node_modules/、.git/、.tools/ と、名前が「.」で始まるファイルとフォルダは除く。設計の文書のフォルダの読めない拡張子のファイルと、コードとテストのフォルダの読めない言語のソース(.py、.java など)は、状態「読めなかった」と理由を source_file に残し、コードとテストのフォルダのほかの拡張子のファイルは読み飛ばし、処理を止めない。要件の記載が 0 件のときだけ止まり(終了コード 1)、コードとテストが 0 件のときは、0 件のまま続ける
// 引数: "<一時フォルダのパス>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--config "<文書の読み方の設定.json>"] [--prev "<前の回の spec.db>"]
// 読むもの: 設計の文書、コード、テストのフォルダの下のファイル、設定のファイル、設定のファイルを受けたときの形のファイル ../references/文書の読み方の設定.schema.json と ../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)、前の回の spec.db
// 書くもの: <一時フォルダのパス>/spec.db(前の回の spec.db の写しに今の回を追加したもの。前の回がなければ新しい spec.db)。標準出力に JSON({"文書の記載の件数", "関数の件数", "テストケースの件数", "読めなかった資料の件数", "要件の記載の件数"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。設定のファイルを受けたときは、環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は書いた。1 は要件の記載が 0 件か、前の回の spec.db がないのにコードかテストに仕様の番号があるか、フォルダと前の回の spec.db を読めないか、文書の読み方の設定が読めないか形に合わないか、設定の形を確かめる Ajv を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { LAYERS, SPEC_NO_PATTERN, TEST_LEVELS, LedgerError, addRun, createLedger, ensureWorkTables, fingerprint, guard, isMain, openLedger, readReadingConfig } from './ledger-db.mjs';

const DOC_EXT = new Set(['.md', '.markdown', '.txt']);
const CODE_EXT = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx']);
// 読めない言語のソースとして「読めなかった資料」に残す拡張子(ほかの言語は、関数の範囲を読む部品を言語ごとに追加する)
const OTHER_SOURCE_EXT = new Set(['.py', '.java', '.kt', '.go', '.rb', '.php', '.cs', '.c', '.cc', '.cpp', '.h', '.hpp', '.rs', '.swift', '.scala', '.vue', '.svelte', '.sh', '.ps1']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.tools']);

// フォルダの下の全階層のファイルを、名前の順に並べる。node_modules/、.git/、.tools/ と、名前が . で始まるものは除く
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    // 同じフォルダの中身なら、ファイルを読む順と番号を振る順が毎回同じになるように、名前の文字の順に並べる
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(p);
    }
  };
  walk(dir);
  return out;
}

// ---- 設計の文書 ----
// 表の区切りの行か。行のすべての欄が、前後の空白、あってもなくてもよい「:」、1 つ以上の「-」、あってもなくてもよい「:」だけでできた行とする(「-」が 1 つの欄も区切りとする)
export function isSeparatorRow(line) {
  const t = String(line).trim();
  if (!t.startsWith('|') && !t.includes('|')) return false;
  // 行の両端の「|」を外してから分け、端に空のセルができないようにする
  const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|');
  // 表の区切りの行は、どのセルも「-」の並びで、両端の「:」は文字の寄せ方を表す
  return cells.length >= 1 && cells.every((c) => /^\s*:?-+:?\s*$/.test(c));
}
// 1 つの文書を、見出しの下の 1 文(段落の 1 文か、箇条書きの 1 項目か、表の 1 行)の記載に切る
export function parseDoc(text, reading, baseName) {
  // 改行の形が違っても、行番号が同じになるようにそろえる
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  // 行の頭にある文書の番号を見つける正規表現。番号の前後の括弧(「[」「(」「(」「【」と、その閉じ)は付いていてもよい。番号の後ろは、行末か、空白か区切りの記号(「:」「、」「,」「.」「。」「-」「—」)が続くものだけとし、別の語の一部(例: R-01A)を番号にしない
  const numRe = new RegExp(`^[\\[(（【]?(${reading.文書の番号の形})[\\])）】]?(?=$|[\\s:：、,，.．。\\-—])`);
  const depthWanted = reading.見出しの深さ;
  const stack = [];
  let firstHeading = null;
  const out = [];
  let i = 0;
  if (lines[0] && lines[0].trim() === '---') {
    // 先頭の設定の囲みは、記載にしない
    const end = lines.findIndex((l, k) => k > 0 && l.trim() === '---');
    if (end > 0) i = end + 1;
  }
  let fence = null;
  let lastList = null;
  let inComment = false;
  const featureName = () => stack[depthWanted - 1] || firstHeading || baseName;
  const add = (line, raw) => {
    // 空白の数の違いで指紋が変わらないように、連続する空白を 1 つにする
    const t = raw.replace(/\s+/g, ' ').trim();
    // 記号と空白だけの行(罫線や飾り)を、仕様の記載として数えないため
    if (t.length < 2 || !/[^\s\p{P}\p{S}]/u.test(t)) return null;
    const m = numRe.exec(t);
    const e = { line, heading: stack.filter(Boolean).join(' > ') || '(見出しなし)', feature_name: featureName(), text: t, fp: fingerprint(t), doc_no: m ? m[1] : null };
    out.push(e);
    return e;
  };
  for (; i < lines.length; i++) {
    const l = lines[i];
    // コードの囲みの開始と終了の行を見つけ、囲みの中の行を仕様として読まないため
    const f = l.match(/^\s*(```+|~~~+)/);
    if (fence) { if (f && l.trim().startsWith(fence)) fence = null; continue; }
    if (f) { fence = f[1]; lastList = null; continue; }
    if (inComment) { if (l.includes('-->')) inComment = false; continue; }
    if (l.trim().startsWith('<!--')) { if (!l.includes('-->')) inComment = true; continue; }
    if (l.trim() === '') { lastList = null; continue; }
    // 見出しの記号の書き方が違っても、見出しの文が同じなら同じ指紋になるように、行頭の「#」(1 個から 6 個)と行末の閉じの「#」を外し、見出しの文だけを取り出す
    const h = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      const d = h[1].length;
      stack.length = d - 1;
      stack[d - 1] = h[2].trim();
      if (firstHeading === null) firstHeading = h[2].trim();
      lastList = null;
      continue;
    }
    // 水平線の行(「-」「*」「_」のどれか 1 種類を 3 個以上、間に空白を挟んでもよい)を、記載にしない
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { lastList = null; continue; }
    if (l.trim().startsWith('|')) {
      // 表: 見出しの行(次の行が区切り)と区切りの行は、記載にしない
      // 表の区切りの行(例: |---|:-:|、|-|-|)を記載にせず、区切りの行のすぐ上にある見出しの行も記載から外すため
      if (isSeparatorRow(l) || (lines[i + 1] && isSeparatorRow(lines[i + 1]))) { lastList = null; continue; }
      // 表の行は、両端の「|」を外してセルに分け、区切りの書き方が違っても同じ文になるようにつなぎ直す
      add(i + 1, l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).join(' | '));
      lastList = null;
      continue;
    }
    // 箇条書きの行(記号と番号付き)を 1 項目として取り出し、続きの行を同じ項目にまとめるため
    const li = l.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (li) { lastList = add(i + 1, li[2]); continue; }
    // 2 行以上に分けて書いた箇条書きを 1 つの記載として数えるため、2 字以上の字下げがある行を、続きの行とする
    if (lastList && /^\s{2,}\S/.test(l)) {
      // 箇条書きの続きの行を、同じ項目につなぐ。折り返しの位置や空白の数の違いで指紋が変わらないように、連続する空白を 1 つにする
      lastList.text = `${lastList.text} ${l.trim()}`.replace(/\s+/g, ' ');
      lastList.fp = fingerprint(lastList.text);
      continue;
    }
    lastList = null;
    // 引用の記号を外し、引用の中の文も同じ本文の文として切るため
    const body = l.replace(/^\s*>+\s?/, '');
    // 本文の文を切る位置は、「。」「！」「？」の直後と、英語のピリオドの後ろの空白のうち、次が英大文字のところ(略語や小数点の中の「.」では切らない)
    for (const s of body.split(/(?<=[。！？!?])|(?<=[.])\s+(?=[A-Z])/)) add(i + 1, s);
  }
  return out;
}

// ---- コードとテスト ----
// 開始行から、波括弧が閉じる行までの行の番号(0 始まり)を返す。波括弧を持たずに ; で終わる 1 文の関数は、その行で終わる
function blockEnd(lines, start) {
  let depth = 0;
  let opened = false;
  let inBlock = false;
  let tpl = false;
  for (let i = start; i < lines.length; i++) {
    const s = lines[i];
    let q = null;
    // 文字列とコメントの中の波括弧を数えると、関数の終わりの行を取り違えるので、その中を読み飛ばす
    for (let j = 0; j < s.length; j++) {
      const c = s[j];
      if (inBlock) { if (c === '*' && s[j + 1] === '/') { inBlock = false; j++; } continue; }
      if (tpl) { if (c === '\\') j++; else if (c === '`') tpl = false; continue; }
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '/' && s[j + 1] === '/') break;
      if (c === '/' && s[j + 1] === '*') { inBlock = true; j++; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '`') { tpl = true; continue; }
      if (c === '{') { depth++; opened = true; } else if (c === '}') { depth--; if (opened && depth <= 0) return i; }
    }
    // 波括弧を持たない矢印関数は、; で終わる行で終わる(波括弧のあとの行までさかのぼらないよう、開く前だけ見る)
    if (!opened && /;\s*$/.test(s)) return i;
  }
  return lines.length - 1;
}
// 書き方の違う関数も、仕様との対応を調べる対象から漏らさないように、3 つの形で名前を拾う。1 つ目は function 宣言、2 つ目は const などへの関数か矢印関数の代入、3 つ目はクラスのメソッド(字下げがあり、行末が「{」のもの)。名前は先頭の語(英字、「_」、「$」で始まる)だけを取り、「if」などの制御語は NOT_NAMES で除く
const FN_RES = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[(<]/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>)/,
  /^\s+(?:(?:public|private|protected|static|async|override|readonly)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{;]+)?\{\s*$/,
];
const NOT_NAMES = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'else', 'do', 'try', 'with', 'await', 'new', 'typeof']);
// コードとテストに書かれた仕様への参照を集めるため、番号の形(英字 1 字から 4 字、「-」、数字 1 桁から 6 桁。例: DD-00001)を拾う
const REF_TOKEN = /[A-Za-z]{1,4}-[0-9]{1,6}/g;

// 関数の直前のコメント `// @impl DD-00001` が書く番号の並び(複数は空白か読点で区切る)
function implRefs(lines, start) {
  const refs = [];
  // 離れた所のコメントの番号を、別の関数の番号と取り違えないため、関数の前の 3 行までを探す
  for (let k = start - 1; k >= 0 && k >= start - 3; k--) {
    const t = lines[k].trim();
    if (!(t.startsWith('//') || t.startsWith('/*') || t.startsWith('*'))) break;
    // 関数の直前のコメントから、詳細設計の番号(@impl の後ろの語)を取り出すため
    const m = /@impl\s+(.+?)\s*(?:\*\/)?$/.exec(t);
    if (m) refs.push(...(m[1].match(REF_TOKEN) ?? []));
  }
  return refs;
}
export function scanFunctions(text) {
  // 改行の形が違っても、関数の行番号と指紋が同じになるようにそろえる
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // 縮めて 1 行にまとめたコードは、行の番号で関数の場所を示せないため、400 字を超える行を読み飛ばす
    if (l.length === 0 || l.length > 400) continue;
    let name = null;
    for (let r = 0; r < FN_RES.length && name === null; r++) {
      const m = FN_RES[r].exec(l);
      if (!m || NOT_NAMES.has(m[1])) continue;
      // 2 番目の形は代入の文にも当たるので、関数を代入する行だけを関数の名前に数えるため
      if (r === 1 && !/=>|function\b/.test(l)) continue;
      name = m[1];
    }
    if (name === null) continue;
    const end = blockEnd(lines, i);
    out.push({ name, line: i + 1, fp: fingerprint(lines.slice(i, end + 1).join('\n')), ref_raw: implRefs(lines, i).join(',') });
    i = end;
  }
  return out;
}
// テストの名前を拾う正規表現。test か it(.only、.skip などの付いた形も)の呼び出しの最初の引数の文字列を、引用符の種類(「'」「"」「`」)ごとに、同じ引用符で閉じるまで取り出す
const TEST_RE = /\b(?:test|it)(?:\.(?:only|skip|concurrent|todo))?\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/;
// テストの名前の [DD-00001] が書く番号の並び
export function scanTests(text) {
  // 改行の形が違っても、テストの行番号と指紋が同じになるようにそろえる
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // 縮めて 1 行にまとめたコードは、行の番号でテストの場所を示せないため、400 字を超える行を読み飛ばす
    if (l.length === 0 || l.length > 400) continue;
    const m = TEST_RE.exec(l);
    if (!m) continue;
    const end = blockEnd(lines, i);
    const refs = [];
    // テストがどの仕様を確かめるかを決めるため、テストの名前の角括弧の中の番号を拾う
    for (const b of m[2].matchAll(/\[([A-Za-z]{1,4}-[0-9]{1,6})\]/g)) refs.push(b[1]);
    out.push({ name: m[2], line: i + 1, fp: fingerprint(m[2] + lines.slice(i, end + 1).join('\n')), ref_raw: refs.join(',') });
    i = end;
  }
  return out;
}

// コードの関数の直前のコメントとテストの名前に、仕様の番号(REQ-、BD-、DD-)を書いた場所を返す。文書の番号(P-01 など)は数えない
export function specNoRefs(db) {
  const rows = [...db.prepare('SELECT file, line, ref_raw FROM code_symbol WHERE ref_raw IS NOT NULL ORDER BY file, line').all(), ...db.prepare('SELECT file, line, ref_raw FROM test_case WHERE ref_raw IS NOT NULL ORDER BY file, line').all()];
  return rows.flatMap((r) => r.ref_raw.split(',').filter((t) => SPEC_NO_PATTERN.test(t)).map((t) => `${r.file}:${r.line} の ${t}`));
}

// ---- 全体 ----
// OS によらず、spec.db に同じパスの文字を書くため、区切りを「/」にそろえる
const POSIX = (p) => p.split(path.sep).join('/');
const SQL = {
  file: 'INSERT OR REPLACE INTO source_file(path, layer, status, lines, reason) VALUES(?, ?, ?, ?, ?)',
  entry: 'INSERT INTO entry_now(layer, doc, line, heading, feature_name, text, fp, doc_no, spec_no) VALUES(?, ?, ?, ?, ?, ?, ?, ?, NULL)',
  sym: 'INSERT INTO code_symbol(sym_key, file, line, name, fp, ref_raw, ref_no) VALUES(?, ?, ?, ?, ?, ?, NULL)',
  test: 'INSERT INTO test_case(test_key, level, file, line, name, fp, ref_raw, ref_no) VALUES(?, ?, ?, ?, ?, ?, ?, NULL)',
};
export function parseSources(db, { docsDir, codeDir, testsDir, reading }) {
  db.exec('DELETE FROM entry_now');
  db.exec('DELETE FROM code_symbol');
  db.exec('DELETE FROM test_case');
  db.exec('DELETE FROM source_file');
  const putFile = db.prepare(SQL.file);
  const putEntry = db.prepare(SQL.entry);
  const putSym = db.prepare(SQL.sym);
  const putTest = db.prepare(SQL.test);
  const count = { entries: 0, requirements: 0, functions: 0, tests: 0, unreadable: 0 };
  const rel = (base, file) => `${path.basename(base)}/${POSIX(path.relative(base, file))}`;
  const unreadable = (p, layer, why) => { putFile.run(p, layer, '読めなかった', 0, why); count.unreadable++; };
  const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
  const extOf = (file) => path.extname(file).toLowerCase();
  db.exec('BEGIN');
  try {
    for (const layer of LAYERS) {
      const dir = path.join(docsDir, reading.文書のフォルダ[layer]);
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      for (const file of listFiles(dir)) {
        const p = rel(docsDir, file);
        const ext = extOf(file);
        if (!DOC_EXT.has(ext)) { unreadable(p, layer, `${ext === '' ? '拡張子がない' : ext} は読めない`); continue; }
        const text = readText(file);
        if (text === null) { unreadable(p, layer, 'ファイルを読めない'); continue; }
        const entries = parseDoc(text, reading, path.basename(file, ext));
        for (const e of entries) putEntry.run(layer, p, e.line, e.heading, e.feature_name, e.text, e.fp, e.doc_no);
        putFile.run(p, layer, '解析した', text.split('\n').length, null);
        count.entries += entries.length;
        if (layer === '要件') count.requirements += entries.length;
      }
    }
    const symKeys = new Set();
    for (const file of listFiles(codeDir)) {
      const ext = extOf(file);
      const p = rel(codeDir, file);
      if (!CODE_EXT.has(ext)) { if (OTHER_SOURCE_EXT.has(ext)) unreadable(p, 'コード', `${ext} は読めない`); continue; }
      const text = readText(file);
      if (text === null) { unreadable(p, 'コード', 'ファイルを読めない'); continue; }
      const fns = scanFunctions(text);
      for (const f of fns) {
        let key = `${p}::${f.name}`;
        for (let n = 2; symKeys.has(key); n++) key = `${p}::${f.name}#${n}`;
        symKeys.add(key);
        putSym.run(key, p, f.line, f.name, f.fp, f.ref_raw === '' ? null : f.ref_raw);
      }
      putFile.run(p, 'コード', '解析した', text.split('\n').length, null);
      count.functions += fns.length;
    }
    const testKeys = new Set();
    for (const level of TEST_LEVELS) {
      const dir = path.join(testsDir, reading.テストのフォルダ[level]);
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      const layer = `${level}テスト`;
      for (const file of listFiles(dir)) {
        const ext = extOf(file);
        const p = rel(testsDir, file);
        if (!CODE_EXT.has(ext)) { if (OTHER_SOURCE_EXT.has(ext)) unreadable(p, layer, `${ext} は読めない`); continue; }
        const text = readText(file);
        if (text === null) { unreadable(p, layer, 'ファイルを読めない'); continue; }
        const tests = scanTests(text);
        for (const t of tests) {
          let key = `${p}::${t.name}`;
          for (let n = 2; testKeys.has(key); n++) key = `${p}::${t.name}#${n}`;
          testKeys.add(key);
          putTest.run(key, level, p, t.line, t.name, t.fp, t.ref_raw === '' ? null : t.ref_raw);
        }
        putFile.run(p, layer, '解析した', text.split('\n').length, null);
        count.tests += tests.length;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

// 引数の並びから、位置の引数とフラグを分ける
export function parseArgs(argv, flags) {
  const pos = [];
  const named = {};
  for (let i = 0; i < argv.length; i++) {
    if (flags.includes(argv[i])) { named[argv[i]] = argv[i + 1]; i++; } else if (argv[i].startsWith('--')) return null; else pos.push(argv[i]);
  }
  return { pos, named };
}

// 設定の形のファイルがあるスキルだけが、確かめの部品を読む
const checkShape = ['../references/文書の読み方の設定.schema.json', './shape-guard.mjs'].every((p) => fs.existsSync(new URL(p, import.meta.url))) ? (await import('./shape-guard.mjs')).checkShape : null;

function main() {
  const a = parseArgs(process.argv.slice(2), ['--docs', '--code', '--tests', '--config', '--prev']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error('理由: 解析のスクリプトの引数が、"<一時フォルダのパス>" と --docs、--code、--tests の組でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/parse-sources.mjs" "<一時フォルダのパス>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--config "<設定のパス>"] [--prev "<前の回の spec.db>"] の形で、もう一度実行する');
    process.exit(2);
  }
  const tmp = a.pos[0];
  const cfg = a.named['--config'] && a.named['--config'] !== 'なし' ? a.named['--config'] : null;
  const prev = a.named['--prev'] && a.named['--prev'] !== 'なし' ? a.named['--prev'] : null;
  // 形のファイルを持つスキルは、設定のファイルを読む直前に確かめる
  if (cfg && checkShape) {
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(cfg, 'utf8')); } catch { /* JSON として読めないときの理由は、readReadingConfig が出す */ }
    const errors = raw === null ? [] : checkShape('文書の読み方の設定', raw);
    if (errors.length > 0) throw new LedgerError(1, `文書の読み方の設定 ${cfg} が形に合わない(${errors.join('、')})`, '依頼の文の設定の値を直して、もう一度実行する');
  }
  const reading = readReadingConfig(cfg);
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new LedgerError(1, `${name}のフォルダ ${dir} を読めない`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
  fs.mkdirSync(tmp, { recursive: true });
  const work = path.join(tmp, 'spec.db');
  let db;
  if (prev) {
    openLedger(prev).close();
    fs.copyFileSync(prev, work);
    db = openLedger(work);
  } else {
    db = createLedger(work);
  }
  ensureWorkTables(db);
  addRun(db, JSON.stringify(reading));
  const c = parseSources(db, { docsDir: path.resolve(a.named['--docs']), codeDir: path.resolve(a.named['--code']), testsDir: path.resolve(a.named['--tests']), reading });
  // 前の回がないと番号を振り直すので、コードとテストに書いた番号が別の仕様を指すのを防ぐ
  const stale = prev ? [] : specNoRefs(db);
  db.close();
  console.log(JSON.stringify({ 文書の記載の件数: c.entries, 関数の件数: c.functions, テストケースの件数: c.tests, 読めなかった資料の件数: c.unreadable, 要件の記載の件数: c.requirements }));
  if (c.requirements === 0) throw new LedgerError(1, '要件の記載が 0 件', '設計の文書のフォルダの下の要件のフォルダに、要件の文書を置くか、文書の読み方の設定の「文書のフォルダ」を確かめてから、もう一度実行する');
  if (stale.length > 0) {
    const shown = stale.slice(0, 5).join('、') + (stale.length > 5 ? `、ほか ${stale.length - 5} 件` : '');
    throw new LedgerError(1, `前の回の spec.db がないのに、コードかテストに仕様の番号がある(${shown})`, '前の回の spec.db を仕様管理のフォルダの直下に置くか、コードとテストの番号を設計の文書に書いた番号に直してから、もう一度実行する');
  }
}
if (isMain(import.meta.url)) guard(main);
