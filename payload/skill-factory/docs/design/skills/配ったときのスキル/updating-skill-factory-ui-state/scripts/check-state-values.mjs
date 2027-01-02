#!/usr/bin/env node
// 目的: step 3-1 の「state.json のキーの値」が、リファレンス「画面の状態のファイルの形」の章「キーの名前と型の対応表」と章「段階 2 から 8 で追加するキー」の表のキーをすべて持ち、ほかのキーを持たず、キーごとの値が表の型と値の決まりに合うか(成果物の状態は、8 件の stage と status だけ)と、値の組が章「画面ごとのキーの値の組」の 2 つの表の `screen` の値の行に合うかを確かめる
// 引数: "<state.json のキーの値のファイル>"(<一時フォルダのパス>/state.json のキーの値.json)
// 読むもの: <state.json のキーの値のファイル>、../references/画面の状態のファイルの形.md
// 書くもの: なし。合わないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表に合う。1 は合わない(読めない JSON を含む)。2 は引数の誤りか、リファレンスを読めない
import fs from 'node:fs';
import { SHAPE_REF_PATH } from './lib-state.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length > 0) {
  stop(2, '画面の状態の値を確かめるスクリプトの引数が、"<state.json のキーの値のファイル>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-state-values.mjs" "<一時フォルダのパス>/state.json のキーの値.json" の形で、もう一度実行する。');
}
let ref;
try { ref = fs.readFileSync(SHAPE_REF_PATH, 'utf8'); } catch {
  stop(2, `${SHAPE_REF_PATH} を読めない。`, 'スキルのフォルダに references/画面の状態のファイルの形.md があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。');
}
let values;
try {
  values = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('JSON のオブジェクトでない');
} catch (e) {
  stop(1, `${file} を、JSON のオブジェクトとして読めない(${e.code ?? e.message})。`, 'step 3-1 で、「state.json のキーの値」を JSON のオブジェクトで書き直してから、もう一度実行する。');
}

// リファレンスの章を、見出しの文で取り出す
const chapter = (name) => ref.split(/^## /m).find((s) => s.startsWith(name)) || '';
// 章の表の行のうち、2 列目がキーの名前(`<キー>`)の行から、キーの名前を表の順に取る
const tableKeys = (name) => [...chapter(name).matchAll(/^\| [^|]+ \| `(\w+)` \|/gm)].map((m) => m[1]);
const baseKeys = tableKeys('キーの名前と型の対応表');
const addedKeys = tableKeys('段階 2 から 8 で追加するキー');
const allKeys = [...baseKeys, ...addedKeys];
if (baseKeys.length !== 16 || addedKeys.length === 0) stop(2, `${SHAPE_REF_PATH} の 2 つの対応表から、キーを読み取れない。`, 'スキルを入れ直してから、もう一度実行する。');

// キー screen の行の値の決まりから、段階 1 の画面の値と、段階 2 から 8 の画面の値を取る
const screenRule = (ref.match(/^\| いまの聞き取りの画面 \|.*$/m) || [''])[0];
const [stage1Part, laterPart = ''] = screenRule.split('段階 2 から 8 では');
const quoted = (s) => [...s.matchAll(/「([^」]+)」/g)].map((m) => m[1]);
const stage1Screens = quoted(stage1Part);
const laterScreens = quoted(laterPart.split('のどれか')[0]);

// 型の決まりで外れたキーと、外れた点
const typeGaps = [];
const gap = (key, text) => typeGaps.push({ key, text });
const isStr = (v) => typeof v === 'string';
const isInt = (v) => Number.isInteger(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const strOrNull = (v) => v === null || isStr(v);

const missing = allKeys.filter((k) => !(k in values));
const unknown = Object.keys(values).filter((k) => !allKeys.includes(k));
for (const k of missing) gap(k, 'キーがない');
for (const k of unknown) gap(k, '対応表にないキー');

const v = values;
const has = (k) => k in v;
if (has('workName') && !(isStr(v.workName) && v.workName.length > 0)) gap('workName', '1 文字以上の文字列でない');
if (has('currentSkill') && v.currentSkill !== null) {
  const c = v.currentSkill;
  if (!isObj(c) || !isStr(c.name) || !isInt(c.order) || !isInt(c.total) || !(c.done === null || isInt(c.done))) gap('currentSkill', '{"name", "order", "total", "done"} の型でない');
  else if (c.order < 1 || c.order > c.total) gap('currentSkill', 'order が 1 以上 total 以下でない');
}
if (has('stage') && !(isInt(v.stage) && v.stage >= 1 && v.stage <= 8)) gap('stage', '1 から 8 の整数でない');
if (has('artifacts')) {
  const a = v.artifacts;
  const statuses = ['未着手', '下書き', '承認待ち', '済み'];
  if (!Array.isArray(a) || a.length !== 8) gap('artifacts', '8 件の配列でない');
  else if (a.some((x, i) => !isObj(x) || x.stage !== i + 1 || !statuses.includes(x.status))) gap('artifacts', 'stage が 1 から 8 の順でないか、status が「未着手」「下書き」「承認待ち」「済み」のどれでもない要素がある');
}
if (has('figures') && !(Array.isArray(v.figures) && v.figures.every((f) => isObj(f) && isStr(f.tab) && isStr(f.path) && f.path.startsWith('ui/figures/') && f.path.endsWith('.svg')))) gap('figures', '{"tab", "path"} の配列でないか、path が ui/figures/ で始まり .svg で終わらない');
if (has('documentPath') && !(isStr(v.documentPath) && v.documentPath.endsWith('.md'))) gap('documentPath', '.md で終わる文字列でない');
const stage1 = stage1Screens.includes(v.screen);
if (has('decision') && v.decision !== null) {
  const d = v.decision;
  if (!isObj(d) || !isStr(d.question) || !Array.isArray(d.choices) || !Array.isArray(d.replies)) gap('decision', '{"question", "choices", "replies"} の型でない');
  else {
    if (d.replies.length > 4) gap('decision', 'replies が 4 件を超える');
    if (d.choices.length > 0 && d.replies.length > 0) gap('decision', 'choices が 1 件以上なのに、replies が空の配列でない');
    if ('askBack' in d && (d.askBack !== true || !stage1)) gap('decision', 'askBack が、値が true で、screen が段階 1 の聞き取りの画面の値のときのほかにある');
    if (d.choices.some((c) => !isStr(c) && !(isObj(c) && isStr(c.label)))) gap('decision', 'choices の要素が、文字列か label を持つオブジェクトでない');
  }
}
if (has('questions') && v.questions !== null) {
  const q = v.questions;
  if (!isObj(q) || !isStr(q.title) || !isInt(q.added) || !isInt(q.removed) || !strOrNull(q.notice) || !Array.isArray(q.items)) gap('questions', '{"title", "added", "removed", "notice", "items"} の型でない');
  else if (q.items.some((x) => !isObj(x) || !isInt(x.number) || !isStr(x.text) || !Array.isArray(x.choices) || x.choices.length > 4)) gap('questions', 'items の要素が、number と text と 0 件から 4 件の choices を持たない');
}
if (has('rounds') && v.rounds !== null) {
  const kinds = ['調べるための問い', '既にあるものとの関係の問い', '1 段目', '2 段目', '追加の回', '聞き直しの回'];
  if (!Array.isArray(v.rounds) || v.rounds.some((r) => !isObj(r) || !kinds.includes(r.kind) || !Array.isArray(r.items))) gap('rounds', '{"kind", "items"} の配列でないか、kind が表の 6 つのどれでもない');
}
if (has('downloads') && !(Array.isArray(v.downloads) && v.downloads.every(isStr))) gap('downloads', '文字列の配列でない');
// 段階のスキルの外の AI が出す画面(始める段階の知らせ、依頼の形を聞くなど)は、stage が 1 のときにも出るので、screen の値は、段階 1 の値と段階 2 から 8 の値のどちらかとし、どちらの表で見るかは screen の値で決める
const later = laterScreens.includes(v.screen);
if (has('screen') && v.screen !== null && !stage1Screens.includes(v.screen) && !later) gap('screen', 'キー screen の行の値のどれでもない');
for (const k of ['summary', 'research', 'factCheck', 'draftReview']) if (has(k) && v[k] !== null && !isObj(v[k])) gap(k, 'オブジェクトか null でない');
if (has('approvalSheet') && v.approvalSheet !== null) gap('approvalSheet', 'null でない');
// 段階 2 から 8 で追加するキーの型。表の型の列が「配列か `null`」のキーは配列か null、ほかはオブジェクトか null
for (const k of addedKeys.filter(has)) {
  const row = (chapter('段階 2 から 8 で追加するキー').match(new RegExp('^\\| [^|]+ \\| `' + k + '` \\| ([^|]+) \\|', 'm')) || ['', ''])[1];
  // 型の列が「オブジェクト `{…}` の配列か `null`」で始まるキーだけを、配列のキーとする(report のように、中の欄の説明に「の配列」を持つオブジェクトのキーを外す)
  const arrayKey = /^オブジェクト `\{[^`]*\}` の配列か `null`/.test(row);
  if (v[k] === null) continue;
  if (arrayKey ? !Array.isArray(v[k]) : !isObj(v[k])) gap(k, arrayKey ? '配列か null でない' : 'オブジェクトか null でない');
}

if (typeGaps.length > 0) {
  const keys = [...new Set(typeGaps.map((g) => g.key))];
  stop(1, `画面の状態の値が、キーの名前と型の対応表に合わない(合わなかったキー: ${keys.join('、')}。${typeGaps.map((g) => `${g.key} は ${g.text}`).join('、')})。`, '合わなかった値を対応表の型に直してから、もう一度実行する。');
}

// 章「画面ごとのキーの値の組」の 2 つの表を、`screen` の値ごとの行の値にする
const comboText = chapter('画面ごとのキーの値の組');
const tables = comboText.split(/\n\n/).filter((b) => b.trim().startsWith('| `screen`'));
const readTable = (block) => {
  const lines = block.trim().split('\n').filter((l) => l.startsWith('|'));
  const cells = (l) => l.split('|').slice(1, -1).map((c) => c.trim());
  const head = cells(lines[0]).map((h) => h.replace(/`/g, ''));
  return new Map(lines.slice(2).map((l) => {
    const c = cells(l);
    return [c[0].replace(/`/g, ''), Object.fromEntries(head.map((h, i) => [h, c[i]]))];
  }));
};
const [table1, table2] = tables.map(readTable);
if (!table1 || !table2) stop(2, `${SHAPE_REF_PATH} の章「画面ごとのキーの値の組」から、2 つの表を読み取れない。`, 'スキルを入れ直してから、もう一度実行する。');

const comboGaps = [];
const filled = (x) => x !== null && x !== undefined && !(Array.isArray(x) && x.length === 0);
const at = (p) => p.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), v);
// セルの値ごとに、キーの値がそのセルに合うかを見る(章「画面ごとのキーの値の組」の基準)
const fits = (cell, key, val, later) => {
  const c = cell.replace(/\(.*\)$/, '');
  const d = val;
  const askBack = isObj(d) && d.askBack === true && !later;
  if (c === 'null') return val === null;
  if (c === 'null か必須') return true;
  if (c === '必須') {
    if (!filled(val)) return false;
    if (/`items` は 1 件以上/.test(cell)) return Array.isArray(val.items) && val.items.length > 0;
    return true;
  }
  if (c === '聞き返し') return val === null || askBack;
  if (c === '選択肢') return isObj(d) && ((Array.isArray(d.choices) && d.choices.length > 0) || askBack);
  if (c === '自由に答える問い') return isObj(d) && Array.isArray(d.choices) && d.choices.length === 0;
  if (c === 'null か自由に答える問い') return val === null || (isObj(d) && Array.isArray(d.choices) && d.choices.length === 0);
  return true;
};
const screenName = v.screen === null ? 'null' : v.screen;
if (!later) {
  const row = table1.get(screenName);
  if (row) for (const [key, cell] of Object.entries(row)) if (key !== 'screen' && !fits(cell, key, v[key], false)) comboGaps.push(`${key} が「${cell}」に合わない`);
}
if (later) {
  // 段階 2 から 8 の画面では、聞き取りの画面のキーは null で、decision は askBack を持たない
  for (const k of ['summary', 'research', 'factCheck', 'approvalSheet', 'draftReview']) if (v[k] !== null) comboGaps.push(`${k} が null でない`);
  if (isObj(v.decision) && 'askBack' in v.decision) comboGaps.push('decision が askBack を持つ');
  const row = table2.get(v.screen);
  if (row) {
    for (const key of ['questions', 'decision']) if (!fits(row[key], key, v[key], true)) comboGaps.push(`${key} が「${row[key]}」に合わない`);
    // 必須のキーの列: 括弧の中を除き、「。」の前のキーをいつも、「`stage` が <番号> なら <キー>」のキーをその段階のときだけ、null でない値とする
    const need = row['必須のキー'].replace(/\([^)]*\)/g, '');
    const [always, cond = ''] = need.split('。');
    const required = [...always.matchAll(/`([\w.]+)`/g)].map((m) => m[1]);
    for (const m of cond.matchAll(/(\d+) なら ((?:`[\w.]+`(?: と |、)?)+)/g)) if (Number(m[1]) === v.stage) required.push(...[...m[2].matchAll(/`([\w.]+)`/g)].map((x) => x[1]));
    for (const p of required.filter((p) => p !== 'stage')) if (!filled(at(p))) comboGaps.push(`必須のキー ${p} が null`);
  }
}
if (comboGaps.length > 0) {
  stop(1, `画面の状態の値の組が、画面ごとのキーの値の組の表に合わない(screen「${screenName}」: ${comboGaps.join('、')})。`, '依頼の文面に、いまの質問の一覧と、聞き返しのときは askBack を入れてから、もう一度実行する。');
}
process.exit(0);
