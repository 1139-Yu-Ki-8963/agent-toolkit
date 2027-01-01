#!/usr/bin/env node
// 目的: 直しの案の JSON の skip_rows の件を、指摘の一覧の識別コードと場所と引用つきで、直さないと決めた箇所の一覧の JSON に追加する。前の回の件は残し、指摘の識別コードと規則が、流す前の一覧にある件と同じ件は追加しない。今回の指摘どうしは、指摘の識別コードと規則が同じでも、番号ごとに 1 件ずつ追加する。直しが件の行を動かしただけのときは、行の番号を今の中身に合わせ、引用の行を書き換えたときは、直す前の件を残し、書き換えたあとの引用と行と指摘の識別コードを持つ件を追加する(どちらも、前の回の件を含む)。書く前に、共通の確かめ(形、番号が一覧と DESIGN.md にあること、引用が画面のファイルのその行にあること)を行う。今回の件の番号と指摘の識別コードと引用は、書く前の写しで確かめ、動いた件と、書き換えたあとの件の引用は、今の中身で確かめる(step 3-15)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json の folder と project と skip_rows、<一時フォルダのパス>/元のファイルの一覧.json とその写し(画面のファイルを書いたときだけある)、<一時フォルダのパス>/直さないと決めた箇所の一覧の記録.json(前に流したときだけある)、直しの案の folder の直す対象の SARIF の指摘の一覧、<project>/ui-check-results/直さないと決めた箇所の一覧.json(あるとき)、SARIF の DESIGN.md のパスのファイルと、件の場所が指す画面のファイル。形の確かめのための references/ の 直しの案.schema.json、指摘の一覧.schema.json、元のファイルの一覧.schema.json、直さないと決めた箇所の一覧の記録.schema.json、直さないと決めた箇所の一覧.schema.jsonと、つながりの一覧 直さないと決めた箇所の一覧.つながり.json(確かめる.mjs の形 と 確かめる.mjs のつながり が読む)。共通の まとめ.sql/受け渡しの止め.sql(読み書きする JSON の合否と止まるときの文)。決まり/まとめ.sql/追加の確かめ.sql(追加する件を書いてよいかの合否と止まるときの文)。部品の fingerprint.mjs、sarif-findings.js、確かめる.mjs
// 書くもの: 追加する件か、直しで動いたか書き換わった件が 1 件以上で、確かめに合ったときだけ、<project>/ui-check-results/直さないと決めた箇所の一覧.json(フォルダがなければ作る。前の件を残し、追加する件を末尾に置く。書いた直後に読み直し、確かめた中身とバイト単位で同じかを確かめる)。確かめのための候補を <一時フォルダのパス>/直さないと決めた箇所の一覧.json と <一時フォルダのパス>/追加する件.json に、流し直したときに行を 2 回動かさないための記録を <一時フォルダのパス>/直さないと決めた箇所の一覧の記録.json に書く。環境変数 TMPDIR の下に、書く前の中身を置く確かめ用のフォルダ fixing-ui-before-<乱数> を作り、どの終了コードで終わるときも消す。標準出力に「書いた: <パス>」か「書かなかった: 追加する件が 0 件」か、中身が今と同じで書かなかったときの「書かなかった: 変更がない」で始まる 1 行。終了コード 1 と 2 のときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いたか、追加する件も、動いたか書き換わった件も 0 件か、書く中身が今の一覧と同じ。1 は既にある一覧か追加する件が形かつながりの確かめに外れたか、一覧を書けない。2 は呼び出しの誤りか、直しの案の JSON か指摘の一覧か、書く前の写しか、一時フォルダの記録を読めないか形に合わないか、想定していない誤り
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { failure, judgeHandOver, misfits, mustFit, onUnexpected, readChecked, stop, writeBytes } from '../../共通/scripts/shared/受け渡しを止める.mjs';

const require = createRequire(import.meta.url);
const F = require('../../共通/scripts/sarif-findings.js');
const { findTarget, fingerprintHash, fingerprintIn, readSarif, today } = F;
// 共通の つながり の確かめは、1 行の引用と、プロジェクトの中のファイルだけを確かめられるので、複数行の引用と絶対パスのファイルの件を、まとめ.sql/引用.sql で別に確かめる
const isSpecial = (r) => /\r?\n/.test(r.引用) || path.isAbsolute(r.ファイル);
const skipQuotes = (rows, base) => F.quoteLines({ 記録: rows }, base, { 種類: 'skip', 番号: rows.flatMap((r, i) => (isSpecial(r) ? [i] : [])) });

// 追加する件の合否と、止まるときの文と、外れの行は、決まり/まとめ.sql/追加の確かめ.sql が決める
const judgeRows = (material) => judgeHandOver(material, fileURLToPath(new URL('決まり/まとめ.sql/追加の確かめ.sql', import.meta.url)));

onUnexpected('append-skip-list.mjs');
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'append-skip-list.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/append-skip-list.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const tmp = argv[0];
const planPath = path.join(tmp, '直しの案.json');
const plan = readChecked(planPath, '直しの案', { next: 'step 3-2 から、もう一度返事をする。' });
// 報告だけを作る直しの案があるため、形は skip_rows を必須にしない
judgeRows({ 道: planPath, skip_rowsがない: plan.skip_rows === undefined });

const listPath = findTarget(path.resolve(plan.folder));
const sarif = readSarif(listPath);
const LIST_AGAIN = 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度返事をする。';
judgeRows({ 一覧: listPath, 読めない: sarif === null, 次: LIST_AGAIN });
mustFit(listPath, '指摘の一覧', { next: LIST_AGAIN });
const results = new Map(sarif.runs[0].results.map((r) => [r.properties.number, r]));

const target = path.join(plan.project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
let list = { 記録: [], 場所の決まらない記録: [] };
let listText = null;
if (fs.existsSync(target)) {
  list = readChecked(target, '直さないと決めた箇所の一覧', { code: 1, next: `標準エラーの外れの行を確かめ、${target} を直すか、前の形の一覧なら別の名前に退避してから、もう一度返事をする。` });
  listText = fs.readFileSync(target, 'utf8');
}

// 書く前の写しを、画面のファイルの実体のパスから引けるようにする。写しは、直しを書く.mjs が、画面のファイルを書く前に取っておく
const realPath = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const backupList = path.join(tmp, '元のファイルの一覧.json');
const originals = new Map();
if (fs.existsSync(backupList)) {
  for (const b of readChecked(backupList, '元のファイルの一覧', { next: `${backupList} の外れの行の欄を直してから、もう一度返事をする。` })) {
    try { originals.set(realPath(b.path), fs.readFileSync(b.backup, 'utf8')); } catch (e) { stop(2, `書く前の画面のファイルの写し ${b.backup} を読めない(${e.code})。`, `${b.backup} があるかと、読む権限を確かめてから、もう一度返事をする。`); }
  }
}
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const absolute = (file) => path.resolve(plan.project, file);
// 書く前の中身。写しがないファイルは、直しが書いていないので、今の中身を使う
const beforeText = (file) => originals.get(realPath(absolute(file))) ?? readText(absolute(file));

// 行を比べるときは、指紋と同じく、空白の連続を 1 つにそろえる
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
// 行の番号が改行の種類で変わらないように、CRLF と LF の両方で分ける
const linesOf = (s) => s.split(/\r?\n/);

// 直す前の行(0 から)ごとの、変わらずに残った行の、直したあとの位置を返す(差分の数が最も小さい並べ方)
function keptLines(b, a) {
  const kept = new Map();
  let head = 0, endB = b.length, endA = a.length;
  while (head < endB && head < endA && b[head] === a[head]) { kept.set(head, head); head++; }
  while (endB > head && endA > head && b[endB - 1] === a[endA - 1]) { endB--; endA--; kept.set(endB, endA); }
  const n = endB - head, m = endA - head;
  // v[k + d] は、差分 d 個で、直す前の位置 x と直したあとの位置 y の差が k の線の上を、どこまで進めるか
  const steps = [];
  let v = new Int32Array(3);
  for (let d = 0; d <= n + m; d++) {
    const cur = new Int32Array(2 * d + 3);
    const at = (k) => (Math.abs(k) <= d - 1 ? v[k + d - 1] : -1);
    let done = false;
    for (let k = -d; k <= d; k += 2) {
      let x = d === 0 ? 0 : k === -d || (k !== d && at(k - 1) < at(k + 1)) ? at(k + 1) : at(k - 1) + 1;
      while (x < n && x - k < m && b[head + x] === a[head + x - k]) x++;
      cur[k + d] = x;
      if (x >= n && x - k >= m) { done = true; break; }
    }
    steps.push(cur);
    v = cur;
    if (done) break;
  }
  let x = n, y = m;
  for (let d = steps.length - 1; d >= 0; d--) {
    const k = x - y;
    const at = (q) => (d > 0 && Math.abs(q) <= d - 1 ? steps[d - 1][q + d - 1] : -1);
    const down = d > 0 && (k === -d || (k !== d && at(k - 1) < at(k + 1)));
    const px = d === 0 ? 0 : down ? at(k + 1) : at(k - 1);
    const startX = d === 0 ? 0 : down ? px : px + 1;
    while (x > startX) { x--; y--; kept.set(head + x, head + y); }
    if (d > 0) { x = px; y = px - (down ? k + 1 : k - 1); }
  }
  return kept;
}

// 直しが中身を変えたファイルの、直す前と直したあとの行と、残った行の位置。直しが変えていないファイル(元に戻したファイルを含む)と、読めないファイルは null
const comparedFiles = new Map();
function compared(file) {
  const key = realPath(absolute(file));
  if (comparedFiles.has(key)) return comparedFiles.get(key);
  let out = null;
  const old = originals.get(key), now = readText(key);
  if (old !== undefined && now !== null && old !== now) {
    const before = linesOf(old), after = linesOf(now);
    const kept = keptLines(before.map(norm), after.map(norm));
    out = { before, after, kept, used: new Set(kept.values()) };
  }
  comparedFiles.set(key, out);
  return out;
}

// 行の語を、名前(タグ、属性、プロパティ)と値に分ける
function wordsOf(line) {
  const names = [], values = [];
  // 「-」だけのような切れ端を語に数えると、中身の違う行どうしが似て見えるので、文字か数字を持つものだけを語にする
  const split = (s) => s.split(/[\s;,<>"'`{}()[\]=!&|?+*]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const plain = (s) => {
    // class の値は空白で並ぶ語なので、名前を names に、値の語を 1 つずつ values に入れて、残りから除く
    let rest = s.replace(/(?<![\w-])(class|className)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, n, x, y) => { names.push(n); values.push(...split(x ?? y)); return ' '; });
    // 値だけを変えた行を見つけるには、名前と値を別々に数える必要があるので、属性の名前を先に取り出す。比べる演算子(==)と矢印(=>)の左は、属性でないので除く
    rest = rest.replace(/([@:#]?\w[\w:.-]*)\s*=(?![=>])/g, (_, n) => { names.push(n); return ' '; });
    // CSS のプロパティとオブジェクトのキーも、値と別に数えるために先に取り出す。URL の「//」の前と「::」は、名前の区切りでないので除く
    rest = rest.replace(/([\w-]+)\s*:(?![:/])/g, (_, n) => { names.push(n); return ' '; });
    values.push(...split(rest));
  };
  // disabled のような値のない属性を、文の語でなく属性の名前として数えるために、タグの中だけを分けて読む
  const rest = String(line).replace(/<\/?([A-Za-z][\w.-]*)((?:"[^"]*"|'[^']*'|[^"'<>])*)/g, (_, tag, attrs) => {
    names.push(tag);
    // 属性の値の中の語を、値のない属性と取り違えないために、値を持つ属性を先に除く
    const alone = attrs.replace(/([@:#]?\w[\w:.-]*)\s*=\s*("[^"]*"|'[^']*'|\{[^}]*\}|[^\s"'>]+)/g, (m) => { plain(m); return ' '; });
    names.push(...split(alone));
    return ' ';
  });
  plain(rest);
  return { names: new Set(names), values: new Set(values) };
}
const shared = (a, b) => [...a].filter((w) => b.has(w)).length;

// 書き換える前の行 i に当たる、直したあとの行。前後の変わらない行にはさまれた範囲で、語と値の語のどちらも半分より多くを持つ行のうち、点(持つ語の数と、持つ値の語の数の和)が最も大きい行とする。当たる行がないときと、同じ点の行が 2 行以上あるときと、その行が範囲の中のほかの直す前の行のほうに高い点で当たるとき(隣の要素を書き換えた行のとき)は null
function rewrittenLine({ before, after, kept }, i) {
  let from = i - 1, to = i + 1;
  while (from >= 0 && !kept.has(from)) from--;
  while (to < before.length && !kept.has(to)) to++;
  const start = from >= 0 ? kept.get(from) + 1 : 0, end = to < before.length ? kept.get(to) : after.length;
  const old = wordsOf(before[i]);
  let best = [], top = 0;
  for (let j = start; j < end; j++) {
    const now = wordsOf(after[j]);
    const values = shared(old.values, now.values);
    const words = shared(old.names, now.names) + values;
    if (words * 2 <= old.names.size + old.values.size || values * 2 <= old.values.size) continue;
    if (words + values > top) { best = [j]; top = words + values; } else if (words + values === top) best.push(j);
  }
  if (best.length !== 1) return null;
  const now = wordsOf(after[best[0]]);
  for (let k = from + 1; k < to; k++) {
    if (k === i) continue;
    const other = wordsOf(before[k]);
    if (shared(other.names, now.names) + 2 * shared(other.values, now.values) > top) return null;
  }
  return best[0];
}

const rangeText = (lines, start, end) => norm(lines.slice(start, end + 1).join(' '));
// 直したあとの範囲(0 から)から、引用を作る。引用が行の一部だけのときは、行の残りの部分が同じなら、その部分を除く
function quoteOf(c, item, count, start, end) {
  const old = c.before.slice(item.行 - 1, item.行 - 1 + count).join('\n').trim();
  const now = c.after.slice(start, end + 1).join('\n').trim();
  // 行をつなぐ「\n」と比べるために、引用の CRLF を LF にそろえる
  const part = item.引用.replace(/\r\n/g, '\n').trim();
  const at = old.indexOf(part);
  if (at < 0) return now;
  const front = old.slice(0, at), back = old.slice(at + part.length);
  if (now.length <= front.length + back.length || !now.startsWith(front) || !now.endsWith(back)) return now;
  const cut = now.slice(front.length, now.length - back.length).trim();
  return cut !== '' && rangeText(c.after, start, start + cut.split('\n').length - 1).includes(norm(cut)) ? cut : now;
}

// line の中の quote が、別の語の一部(color: red; に対する background-color: red;)でなく、そのまま残るか
function standsAlone(line, quote) {
  // CSS の名前は - も含むので、\w だけで見ると、color が background-color の一部だと気づけない
  const word = /[\w-]/;
  for (let i = line.indexOf(quote); i >= 0; i = line.indexOf(quote, i + 1)) {
    const front = word.test(quote[0]) && word.test(line[i - 1] ?? ''), back = word.test(quote.at(-1)) && word.test(line[i + quote.length] ?? '');
    if (!front && !back) return true;
  }
  return false;
}

// 件の行と引用が、直したあとの中身のどこにあるかを返す。moved は行を動かしただけ、rewritten は引用の行を書き換えた。変わらないか、決まらないときは null
function follow(item) {
  const c = compared(item.ファイル);
  if (!c) return null;
  const count = linesOf(item.引用).length, first = item.行 - 1, last = first + count - 1;
  // 直す前の中身のその行に引用がない件は、直しの前から行が合っていないので、触らない
  if (last >= c.before.length || !rangeText(c.before, first, last).includes(norm(item.引用))) return null;
  const rows = Array.from({ length: count }, (_, k) => first + k);
  const moved = (start) => (start === first ? null : { kind: 'moved', 行: start + 1, 引用: item.引用 });
  // 前の行が同じで、元の位置の行が元の文の後ろに文を足した形のときは、同じ文を含む行がほかに増えても、その行を書き換えた行とする。元の行が残っていて次の行が違うときは、前に行が足されただけとする
  const same = (i) => norm(c.before[i] ?? '') === norm(c.after[i] ?? '');
  const here = norm(c.after[first] ?? ''), quoted = norm(item.引用);
  if (count === 1 && norm(c.before[first]) === quoted && here !== quoted && here.startsWith(quoted) && standsAlone(here, quoted) && same(first - 1) && (!c.kept.has(first) || same(first + 1))) return { kind: 'rewritten', 行: first + 1, 引用: c.after[first].trim() };
  if (rows.every((i, k) => c.kept.has(i) && c.kept.get(i) === c.kept.get(first) + k)) return moved(c.kept.get(first));
  // 行のほかのところだけが変わり、引用が残っているときは、動いた件とする
  let from = first - 1, to = last + 1;
  while (from >= 0 && !c.kept.has(from)) from--;
  while (to < c.before.length && !c.kept.has(to)) to++;
  const start = from >= 0 ? c.kept.get(from) + 1 : 0, end = to < c.before.length ? c.kept.get(to) : c.after.length;
  const stay = [];
  for (let j = start; j + count <= end; j++) if (rangeText(c.after, j, j + count - 1).includes(norm(item.引用))) stay.push(j);
  // 引用が行の全文で、残った行に文が足されたときは、書き換えた件とする
  const fullLine = rangeText(c.before, first, last) === norm(item.引用);
  const grown = stay.length === 1 && fullLine && rangeText(c.after, stay[0], stay[0] + count - 1) !== norm(item.引用) && standsAlone(rangeText(c.after, stay[0], stay[0] + count - 1), norm(item.引用));
  if (grown) return { kind: 'rewritten', 行: stay[0] + 1, 引用: c.after.slice(stay[0], stay[0] + count).join('\n').trim() };
  if (stay.length === 1) return moved(stay[0]);
  // 引用の行が、中身を変えずに離れた位置へ移ったとき。元の位置に似た行が足されていても、動いた件とする
  const far = [];
  for (let j = 0; j + count <= c.after.length; j++) if (rows.every((i, k) => !c.used.has(j + k) && norm(c.before[i]) === norm(c.after[j + k]))) far.push(j);
  if (far.length === 1) return moved(far[0]);
  // 引用の行ごとに、直したあとの行を決める。空の行は数えない
  const places = rows.filter((i) => norm(c.before[i]) !== '').map((i) => (c.kept.has(i) ? c.kept.get(i) : rewrittenLine(c, i)));
  if (places.length && places.every((j, k) => j !== null && (k === 0 || j > places[k - 1]))) {
    const quote = quoteOf(c, item, count, places[0], places.at(-1));
    return norm(quote) === norm(item.引用) ? { kind: 'moved', 行: places[0] + 1, 引用: quote } : { kind: 'rewritten', 行: places[0] + 1, 引用: quote };
  }
  return null;
}

// 同じ件は、指紋の 32 桁と規則が同じ件とする(指紋は、ファイルと空白をそろえた引用から作る。規則は入れない)。流す前の一覧にある件とだけ比べ、今回の指摘どうしは、番号ごとに 1 件とする
// 前の版の記録は、どの作り方の指紋も fileQuote/v1 の名前で持つので、指紋は名前を除いて比べる
const key = (r) => `${fingerprintHash(r['指紋'])}\n${r['規則']}`;
const listed = new Set([...list['記録'], ...list['場所の決まらない記録']].map(key));
const seenRows = new Set();
const day = today();
const placed = [];
const addedNoPlace = [];
// 番号が指摘の一覧にない件があるかの合否は、決まり/まとめ.sql/追加の確かめ.sql が決める
judgeRows({ 一覧: listPath, 番号: plan.skip_rows.map((r) => ({ 番号: String(r.number), ある: results.has(r.number) })) });
for (const row of plan.skip_rows) {
  const res = results.get(row.number);
  // 指紋は、指摘の一覧の指紋をそのまま写す
  const item = { 指摘の番号: row.number, 規則: row.rule, 理由: row.reason, 指紋: fingerprintIn(res), 決めた日: day };
  const rowKey = `${item.指摘の番号}\n${key(item)}`;
  if (seenRows.has(rowKey)) continue;
  seenRows.add(rowKey);
  const loc = Array.isArray(res.locations) && res.locations[0] ? res.locations[0].physicalLocation : null;
  const screen = res.properties['画面'];
  if (loc && Number.isInteger(loc.region.startLine)) {
    placed.push({ 指摘の番号: item.指摘の番号, 引用: loc.region.snippet.text, 規則: item.規則, 理由: item.理由, 指紋: item.指紋, 決めた日: item.決めた日, ファイル: loc.artifactLocation.uri, 行: loc.region.startLine });
  } else if (!listed.has(key(item))) {
    // 画面の指摘でファイルか行が決まらないものは、「場所の決まらない記録」に置く。引用は、指紋を作ったときの引用(ファイルがあればその引用、なければ「<URL> の <写真の中の場所か部品のセレクタ>」)とする
    const quote = loc ? loc.region.snippet.text : `${screen.url} の ${screen.photo_area || screen.selector || '場所なし'}`;
    const o = { 指摘の番号: item.指摘の番号, 引用: quote, 規則: item.規則, 理由: item.理由, 指紋: item.指紋, 決めた日: item.決めた日 };
    if (loc) o['ファイル'] = loc.artifactLocation.uri;
    addedNoPlace.push(o);
  }
}
// 書く前の中身の行を持つ、今回足す件。確かめは、この行で行う
const addedBefore = placed.filter((r) => !listed.has(key(r)));

// 流し直しでは、一覧の件の行が、もう今の中身に合っている。前に流したときに書いた一覧と画面のファイルのままなら、一覧にある件を動かさない
const sha = (s) => crypto.createHash('sha256').update(s ?? '').digest('hex');
const stateKey = (text) => sha(JSON.stringify([sha(text), [...originals].map(([p, old]) => [p, sha(old), sha(readText(p))])]));
const statePath = path.join(tmp, '直さないと決めた箇所の一覧の記録.json');
const state = fs.existsSync(statePath) ? readChecked(statePath, '直さないと決めた箇所の一覧の記録', { next: `${statePath} を消し、${target} の件の行が画面のファイルと合うかを確かめてから、もう一度返事をする。` }) : null;
const applied = state !== null && listText !== null && state['鍵'] === stateKey(listText);

// 直しで動いた件の行を合わせ、書き換わった件には、書き換えたあとの件を作る。今回の件を先に見て、前の回の件から作った件と同じになるときに、今回の番号と理由を残す
const rewritten = [];
const moved = [];
const known = new Set([...listed, ...addedBefore.map(key), ...addedNoPlace.map(key)]);
const settle = (item) => {
  const at = follow(item);
  if (!at) return item;
  if (at.kind === 'moved') { const next = { ...item, 引用: at.引用, 行: at.行 }; moved.push(next); return next; }
  const next = { ...item, 引用: at.引用, 指紋: fileQuote(item.ファイル, at.引用), 行: at.行 };
  if (!known.has(key(next))) { known.add(key(next)); rewritten.push(next); }
  return item;
};
const addedPlace = [];
for (const r of placed) {
  // 流す前の一覧にある件と同じ件は足さず、書き換えたあとの件だけを作る
  if (listed.has(key(r))) { const at = follow(r); if (at?.kind === 'rewritten') settle(r); } else addedPlace.push(settle(r));
}
const kept = applied ? list['記録'] : list['記録'].map(settle);
if (addedPlace.length + addedNoPlace.length + moved.length + rewritten.length === 0) { console.log('書かなかった: 追加する件が 0 件'); process.exit(0); }

// 今回足す件を確かめるために、書く前の中身を持つプロジェクトの写しを作る(件が指すファイルだけを置く)。プロジェクトの外のファイルは、写しの外のフォルダに置き、確かめるときだけ、その絶対パスで指す
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-before-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
const project = path.join(work, 'プロジェクト');
fs.mkdirSync(project);
const outside = new Map();
const toChecked = addedBefore.map((r) => {
  const abs = absolute(r.ファイル);
  const rel = path.relative(path.resolve(plan.project), abs);
  const inside = !path.isAbsolute(r.ファイル) && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  if (!inside && !outside.has(r.ファイル)) outside.set(r.ファイル, path.join(work, 'プロジェクトの外', String(outside.size + 1), path.basename(abs)));
  const copy = inside ? path.join(project, rel) : outside.get(r.ファイル);
  const body = beforeText(r.ファイル);
  // 読めないファイルは置かず、確かめの「ファイルがない」の行で出す
  if (body !== null) { fs.mkdirSync(path.dirname(copy), { recursive: true }); fs.writeFileSync(copy, body); }
  return inside ? r : { ...r, ファイル: copy };
});
const named = (lines, pairs) => lines.map((l) => pairs.reduce((s, [from, to]) => s.split(from).join(to), l));

// 書く前に、共通の確かめを行う。追加する件だけを、番号と引用のつながりの確かめにかける(前の回の件は、今の回の一覧にない番号を指すことがあるため)
const merged = { 記録: [...kept, ...addedPlace, ...rewritten], 場所の決まらない記録: [...list['場所の決まらない記録'], ...addedNoPlace] };
const body = JSON.stringify(merged, null, 2) + '\n';
const mergedPath = path.join(tmp, '直さないと決めた箇所の一覧.json');
const addedPath = path.join(tmp, '追加する件.json');
const asOne = (fn) => { try { return fn(); } catch (e) { const t = failure(e, 'append-skip-list.mjs'); return stop(1, t.reason, t.next, t.lines); } };
const forLinks = { 記録: toChecked.filter((r) => !isSpecial(r)), 場所の決まらない記録: addedNoPlace };
asOne(() => {
  writeBytes(mergedPath, body);
  writeBytes(addedPath, JSON.stringify(forLinks) + '\n');
});
const shapeLines = asOne(() => misfits(mergedPath, '直さないと決めた箇所の一覧'));
const design = F.designPath(sarif, plan.project);
const hasDesign = design !== null && fs.existsSync(design);
let linkProblems = [];
if (hasDesign) {
  const ids = path.join(work, '指摘の識別.json');
  fs.writeFileSync(ids, JSON.stringify({ 指摘: F.identitiesOf(sarif) }));
  linkProblems = F.linkLines('直さないと決めた箇所の一覧', forLinks, { 'DESIGN.md': path.resolve(design), '指摘の一覧.json': path.resolve(listPath), '指摘の識別.json': ids }, project);
}
const beforeLines = named(skipQuotes(toChecked, project), [...outside].map(([file, copy]) => [copy, file]));
// 動いた件と、書き換えたあとの件の引用は、今の中身で確かめる。書き換えたあとの件の指紋は指摘の一覧にないので、番号と指紋のつながりは確かめない。どの件も同じ部品で確かめるために、ファイルを絶対パスで渡す
const current = [...moved, ...rewritten];
const nowLines = named(skipQuotes(current.map((r) => ({ ...r, ファイル: absolute(r.ファイル) })), plan.project), current.map((r) => [absolute(r.ファイル), r.ファイル]));
judgeRows({ DESIGN: design, DESIGNがある: hasDesign ? 1 : 0, 形: shapeLines, つながり: linkProblems, 書く前: beforeLines, 今: nowLines });
const wrote = asOne(() => {
  writeBytes(statePath, `${JSON.stringify({ 鍵: stateKey(body) }, null, 2)}\n`);
  mustFit(statePath, '直さないと決めた箇所の一覧の記録');
  try { fs.mkdirSync(path.dirname(target), { recursive: true }); } catch (e) { stop(1, `${path.dirname(target)} を作れない(${e.code})。`, 'フォルダの権限を確かめてから、もう一度返事をする。'); }
  // 書いた中身を読み直してバイト単位で比べるので、上の形とつながりの確かめは、書いた一覧でも成り立つ
  return writeBytes(target, body);
});
if (!wrote) { console.log(`書かなかった: 変更がない(${target} の中身が今と同じ)`); process.exit(0); }
console.log(`書いた: ${target}`);
