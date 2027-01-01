#!/usr/bin/env node
// 目的: 規則の「決まりの対象」から要素を取り出し、規則の合格の例と違反の例を、assets/例文の作り方の表.json の 3 つの表で、元の文から機械的に作る部品と、前の決定の記録に残した実行者の例文を引き継ぐ部品。build-choices.mjs、find-choices.mjs、compose-rules.mjs、make-sample.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: 1 つ上の 決まり/まとめ.sql/引用の照合.sql、スキルのフォルダの assets/例文の作り方の表.json、references/ の 例文の作り方の表.schema.json と 前の例文.schema.json と ルールの文書の出典.schema.json(read-asset.mjs と read-decisions.mjs 経由)、readContext が <一時フォルダのパス>/前の例文.json と source-<番号>.json
// 書くもの: writeCarried が <一時フォルダのパス>/前の例文.json
// 終了コード: なし(読めないときは例外を投げる)
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { readTemp, writeTemp } from './read-decisions.mjs';
import { codeSpan } from './decision-record.mjs';
import { readAsset } from '../../共通/scripts/read-asset.mjs';
import ruleDocument from './read-rule-document.js';

// 引用は、ルールの文書の文を一字一句写すが、タグ、文字の参照、Markdown の記法、記号、空白、改行、強調、エスケープは写し方で揺れるので、両方から次の順に外し、文字と数字だけにして比べる。
// 名前の参照のうち、表にない名前は、元の文字を決められないので、どの 1 字か 2 字にも当たる文字(U+FFFC)に替える。
const WILD = '\uFFFC';
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', divide: '÷', middot: '·', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', copy: '©', reg: '®', trade: '™', deg: '°', plusmn: '±', micro: 'µ', yen: '¥', euro: '€', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', le: '≤', ge: '≥', ne: '≠', minus: '−', bull: '•', sect: '§', para: '¶', thinsp: ' ', ensp: ' ', emsp: ' ' };
// keepTags が true のときは、地の文の a<b … > のような、タグに見える並びを消さずに照らす
export function norm(s, keepTags = false) {
  return String(s ?? '')
    // HTML のコメントは画面に出ない文で、候補の文にも入らないので、本文の側でも外す。
    .replace(/<!--[\s\S]*?-->/g, (m) => (keepTags ? m : ''))
    // 1. 画像の説明の文から写した引用を照らせるように、img のタグは alt の文に置き換える。
    .replace(/<img\b[^<>]*?\balt\s*=\s*(["'])([\s\S]*?)\1[^<>]*>/gi, (m, qt, alt) => (keepTags ? m : alt))
    // < のすぐ後ろが英字か / か ! のものだけをタグとみなし、中に < を含まないタグを消す(< だけを持つ文は消さない)。属性の途中で改行したタグも消せるように、改行はまたいでよい。
    .replace(/<[\/!]?[A-Za-z][^<>]*>/g, (m) => (keepTags ? m : ''))
    // 16 進の番号、10 進の番号、名前の 3 つの形の文字の参照に当てる
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e] ?? WILD;
    })
    // 2. リンクと画像の記法の後ろ半分(](...) と ][...] の括弧の中身)を消して、表示される文と画像の説明の文を残す。
    .replace(/\]\([^)]*\)/g, ']')
    // 参照の形のリンクの、参照の名前を除き、表示の文字だけを残す
    .replace(/\]\[[^\]]*\]/g, ']')
    // 3. 記号、空白、改行、強調、エスケープの違いを照らさないように、文字と数字と代わりの文字(U+FFFC)のほかをすべて消す。
    .replace(/[^\p{L}\p{N}\uFFFC]/gu, '');
}

// 照合の SQL には、JavaScript と同じく UTF-16 の 1 単位を 1 字として数えさせ、NUL と片方だけのサロゲートも失わずに渡すために、1 単位ずつ U+10000 を足した字に替える。
const units = (s) => s.replace(/[^]/g, (c) => String.fromCodePoint(0x10000 + c.charCodeAt(0)));

// 決まり 決まり/まとめ.sql/check-extracted-rules.sql に渡す照合の事実。平は、文と、記号とタグを外した字の組。あるは、本文にある引用(合否は、決まり 決まり/まとめ.sql/引用の照合.sql が決める)
export function quoteFacts(result, doc) {
  const raw = doc.texts.map((t) => t.text).join('\n');
  const bodies = [norm(raw), norm(raw, true)];
  const quotes = Object.values(result).flat().flatMap((r) => [r.引用, r.勧める側の引用, r.採らなかった側の引用]).filter((q) => typeof q === 'string');
  // 図の形の判定は NUL とサロゲートの区別を要らないので、SQL で字が切れたり変わったりしないように a に替える
  const 引用 = quotes.map((q) => ({ 形: q.trim().replace(/[\0\uD800-\uDFFF]/g, 'a'), 刈: units(q.trim()), 字: units(norm(q)) }));
  const found = new Set(judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/引用の照合.sql', import.meta.url)), inputs: { 照合: { 中身: { 原文: units(raw), 本文: bodies.map(units), 引用 } } } }).出す物.ある);
  return { 平: [...new Set([...quotes, ...doc.candidates.map((c) => c.text)])].map((s) => [s, norm(s)]), ある: quotes.filter((_, i) => found.has(i)) };
}

const { quoteText } = ruleDocument;
export const CARRIED_NAME = '前の例文.json';
export const MADE = '元の文から作った';
export const WRITTEN = '実行者が書いた';

export function readExampleTables(json = readAsset('例文の作り方の表')) {
  const picks = json['要素の取り出し方の表'].map(({ 順, 条件, 語 }) => ({ 順, 条件, 語 }));
  const forms = json['例文の形の表'].map((r) => ({ 順: r['順'], 条件: r['条件'], 語: r['語'], pass: r['合格の例'], fail: r['違反の例'] }));
  const endings = json['要素の語の表'].flatMap((r) => r['語']);
  return { picks, endings, forms };
}

// 最初の引用(逆引用符で囲んだ文字)。
export const firstQuote = (s) => String(s ?? '').match(/`([^`\n]+)`/)?.[1] ?? null;

// 決まりの対象の、章の見出しと「:」を除いた文(「 / 」で区切った 1 つか 2 つ)を、表に近い直前の文から先に見て、表「要素の取り出し方の表」で名詞句を取り出す。名詞句が表「要素の語の表」のどれかの語で終わるときだけ、要素にする。取り出せないときは空。
export function elementOf(target, tables = readExampleTables()) {
  const t = String(target ?? '');
  const body = (t.includes(':') ? t.slice(t.indexOf(':') + 1) : t).trim();
  for (const sentence of body.split(' / ').map((s) => s.trim()).filter(Boolean).reverse()) {
    for (const r of tables.picks) {
      let phrase = '';
      if (r.条件 === '区切りの語の前') {
        const at = r.語.map((w) => sentence.indexOf(w)).filter((i) => i > 0);
        if (at.length) phrase = sentence.slice(0, Math.min(...at)).trim();
      } else if (r.条件 === '最初の読点まで') {
        const at = sentence.indexOf('、');
        if (at > 0) phrase = sentence.slice(0, at).trim();
      // 文の終わりの句点を除いて、語句にする
      } else if (r.条件 === '文全体') phrase = sentence.replace(/[。.]+$/, '').trim();
      else throw new Error(`要素の取り出し方の表の条件「${r.条件}」を知らない`);
      if (phrase && tables.endings.some((w) => phrase.endsWith(w))) return phrase;
    }
  }
  return '';
}

// 規則にする文と決まりの対象から、合格の例と違反の例を作る。作れないときは null。
export function makeExamples(sentence, target, tables = readExampleTables()) {
  const quote = firstQuote(sentence) ?? firstQuote(target);
  const element = elementOf(target, tables);
  if (!quote || !element) return null;
  const both = `${sentence}\n${target}`;
  for (const f of tables.forms) {
    if (f.条件 === '使う決まり' || f.語.some((w) => both.includes(w))) {
      const fill = (t) => t.split('<要素>').join(element).split('<引用>').join(codeSpan(quote));
      return { pass: fill(f.pass), fail: fill(f.fail) };
    }
  }
  return null;
}

export const carriedKey = (location, quote) => `${location}\n${norm(quote)}`;

// 前の決定の記録の規則のうち、実行者が書いた例文を持つ規則の、出典の場所と文と例文。部品の決定から作った規則は除く。
export function carriedFrom(recordText) {
  let json;
  try { json = JSON.parse(recordText); } catch { return []; }
  const places = new Map((Array.isArray(json?.出典) ? json.出典 : []).map((s) => [s['文書の id'], s['場所']]));
  return (Array.isArray(json?.規則) ? json.規則 : []).filter((r) => !String(r['番号の由来']).startsWith('部品の決定') && (r['例文の出どころ'] ?? WRITTEN) === WRITTEN && places.has(r['出典']?.['文書の id']))
    .map((r) => ({ 場所: places.get(r['出典']['文書の id']), 文: r['出典']['文'], 合格の例: r['合格の例'], 違反の例: r['違反の例'] }));
}

export const writeCarried = (tmp, list) => writeTemp('前の例文', path.join(tmp, CARRIED_NAME), { 例文: list });

// 一時フォルダの、前の例文と、ルールの文書の番号ごとの出典の場所。
export function readContext(tmp) {
  // 前の決定の記録がないときも、build-choices.mjs が 0 件の 前の例文.json を書く。
  const carried = readTemp('前の例文', path.join(tmp, CARRIED_NAME)).例文;
  const locations = new Map();
  for (const f of fs.readdirSync(tmp)) {
    // source-<番号>.json の番号だけを取り出し、ほかのファイルを飛ばす
    const n = f.match(/^source-(\d+)\.json$/)?.[1];
    if (n) locations.set(Number(n), readTemp('ルールの文書の出典', path.join(tmp, f)).出典の場所);
  }
  return { carried, locations };
}

// 規則 1 件の例文の決め方。made はスクリプトが作った例文、carried は前の記録の例文、write は実行者が書く。
export function resolveExamples({ text, target, location, carried = [] }, tables) {
  const made = makeExamples(quoteText(text), target, tables);
  if (made) return { kind: 'made', ...made };
  const key = carriedKey(location, quoteText(text));
  const old = carried.find((c) => carriedKey(c.場所, c.文) === key);
  if (old) return { kind: 'carried', pass: old.合格の例, fail: old.違反の例 };
  return { kind: 'write' };
}
