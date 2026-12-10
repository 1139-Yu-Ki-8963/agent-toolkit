#!/usr/bin/env node
// 目的: DB に入れる道の測るテストが失敗したときに、調べるテストが書いた probe.json から、合わせ方(adjust.json)を機械で決める。アダプタのメモ(adapter-notes.json)の形と、合わせたあとの合格と、合わせた所の一覧も、ここで扱う。AI は決めない。 例外の理由(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の、引数の違いで 2 つ以上の step から実行する例外): 合わせ方を決める(--tmp だけ)、--check-notes、--check-result、--summary を 1 本で受け持つ。どれも同じ failure.json と probe.json と kit-rows.json の読み方を共有するので、引数で分けるほうが、同じ読み方を何本にも写さずに済む。SKILL.md の「使用するスクリプト」の表の使う step には、step ごとの番号と引数を「<step の番号>(<引数>)」の形で書く。
// 引数: --tmp <一時フォルダ> か、--check-notes、--check-result、--summary のどれかと --tmp <一時フォルダ>
// 読むもの: <一時フォルダ> の failure.json、probe.json、kit-rows.json、kit-db.json、adapter-notes.json、facts.json、draft.json
// 書くもの: <一時フォルダ> の adjust.json(合わせ方)か、draft.json の adjusted
// 終了コード: 0 は書いた・合格、1 は外れ(--check-notes と --check-result)、4 は機械の合わせ方がない、2 は読めないか引数の誤り(読めないときは、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行も出す)
// 使い方:
//   node adjust.js --tmp <一時フォルダ>                 合わせ方を決めて adjust.json に書く
//   node adjust.js --check-notes --tmp <一時フォルダ>   adapter-notes.json の形を確かめる(hooks と、測る前の段で書き直した記入 fills を合わせて 1 つ以上)
//   node adjust.js --check-result --tmp <一時フォルダ>  facts.json と values.json から、合わせたあとの合格を決める
//   node adjust.js --summary --tmp <一時フォルダ>       draft.json に adjusted(合わせた所の 1 行ずつ)を書く
// 入力(一時フォルダの中):
//   failure.json: { tag: "not-shown"|"all-rejected"|"unknown-headings", detail }。probe.json: { tag(failure.json と同じ), tries?, rejected?, columns? }。
//   kit-rows.json: { row, child: { table, row }, parent: null|{ table, row }, columns, marks }(all-rejected と --summary で読む。marks は --summary で、目印の列がなく主キーの控えで見分けたかを見るために読む)。kit-db.json(--summary で、一意の列のうち項目の列を見るために読む)。values.json(--summary で、項目の列の名前を足すために読む)。adjust.json があれば、その項目を残し、決めた項目だけ上書きする(keys は表ごと、fill は side と column の組ごとに上書きする)。
// 合わせ方の決め方:
//   not-shown: probe.json の rejected が真か、tries に shown が真の回がないときは、合わせ方がない。最初に出た回の way の中の何回目か p から、narrow = { tries: p と 3 の大きい方, waitMs: 5000 とその回の秒の 2 倍のミリ秒の大きい方, reopen: way が reopen か }。
//   all-rejected: 採番なしの主キーは、型が文字の型なら mark、数の型なら max(表が子の表なら keys.child、親の表なら keys.parent)。値なしは fill に、ふだんの 1 行のその列の値(null でないとき)か、型ごとの決まった値(数 0、真偽 false、ほかは空の文字)を足す。長さと、一意の重なりと、型を決められない主キーは、合わせ方がない。
//   unknown-headings: 見出しのすべてが、probe.json の columns で holdsRowValue が false なら、adjust.json を書かずに、項目にしない見出しを書く step を示す。
// 終了コード: 0 は書いた・合格・書く step を示した、1 は外れ(--check-notes と --check-result。「外れ: <道>: <理由>」を 1 行ずつ)、2 は読めないファイル・tag の食い違い・引数の誤り(「失敗:」か「使い方:」)、4 は機械の合わせ方がない(「合わせ方がない: …」を 1 行ずつ)。
'use strict';
const fs = require('fs');
const path = require('path');

const USAGE = '使い方: node adjust.js [--check-notes|--check-result|--summary] --tmp <一時フォルダ>\n';
const MODES = ['--check-notes', '--check-result', '--summary'];
const TAGS = ['not-shown', 'all-rejected', 'unknown-headings'];
const HOOKS = ['afterOpen', 'narrow', 'waitShown', 'patchRow'];
// 測る前の段で呼ばれた調べて合わせるサブエージェントが書き直してよい記入。
const FILL_FILES = ['kit.json', 'kit-db.json', 'target-fix.json'];
// 採番なしの主キーを、目印と番号の文字で作る型か見分けるため。
const TEXT_TYPE = /char|text|clob|string|uuid/i;
// 採番なしの主キーを今ある最大の番号の次から作る型か見分け、値なしの列に入れる 0 を決めるため。
const NUM_TYPE = /int|num|dec|real|float|double|serial/i;
// 値なしの列に入れる false を決めるため。
const BOOL_TYPE = /bool|bit/i;
// 最初に出た回が早いときも、やり直しの余裕を残すため。
const DEFAULT_TRIES = 3;
// 最初に出た回の秒が短いときも、表示を待つ余裕を残すため。
const MIN_WAIT_MS = 5000;

class Fail extends Error {}

const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() !== '';

// 一時フォルダの JSON を読む。ないときは、must が真なら Fail を投げ、偽なら undefined を返す。
function readIn(tmp, name, must) {
  const file = path.join(tmp, name);
  if (!fs.existsSync(file)) { if (must) throw new Fail(name + ' がない(' + file + ')'); return undefined; }
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Fail(name + ' を JSON として読めない(' + e.message.split('\n')[0] + ')'); }
}

// not-shown: 最初に出た回から、絞り込みのやり直しの回数と待ちと開き直すかを決める。
function decideNarrow(probe) {
  if (probe.rejected === true) return { none: ['DB が、調べる行を受け付けなかった(probe.json の rejected が真)'] };
  const tries = Array.isArray(probe.tries) ? probe.tries : [];
  const at = tries.findIndex(t => plain(t) && t.shown === true);
  if (at < 0) return { none: ['絞り込みのやり直しと開き直しのどの回でも、行が出なかった(probe.json の tries に shown が真の回がない)'] };
  const hit = tries[at];
  const p = tries.slice(0, at + 1).filter(t => plain(t) && t.way === hit.way).length;
  const seconds = typeof hit.seconds === 'number' && hit.seconds > 0 ? hit.seconds : 0;
  // 出た回と同じ条件に余裕(秒の 2 倍)を足して、測るテストで行が出るようにするため。
  return { set: { narrow: { tries: Math.max(p, DEFAULT_TRIES), waitMs: Math.max(MIN_WAIT_MS, Math.round(seconds * 2 * 1000)), reopen: hit.way === 'reopen' } }, none: [] };
}

// 型ごとの決まった値(数 0、真偽 false、ほかは空の文字)。
function defaultOf(type) {
  const t = String(type || '');
  if (BOOL_TYPE.test(t)) return false;
  if (NUM_TYPE.test(t)) return 0;
  return '';
}

// all-rejected: 列ごとに、主キーの値の作り方と、値なしの列に入れる値を決める。
function decideRejected(probe, kit) {
  const columns = Array.isArray(probe.columns) ? probe.columns : [];
  const none = [];
  const keys = {};
  const fill = [];
  if (!columns.length) none.push('probe.json の columns が空(DB が受け付けない列が見つからない)');
  const sideOf = table => (kit.child && table === kit.child.table ? 'child' : kit.parent && table === kit.parent.table ? 'parent' : null);
  for (const c of columns) {
    const name = c.table + '.' + c.column + '(' + c.why + ')';
    const side = sideOf(c.table);
    const type = String(c.type || '');
    if (c.why === '採番なしの主キー') {
      const way = /uuid/i.test(type) ? null : TEXT_TYPE.test(type) ? 'mark' : NUM_TYPE.test(type) ? 'max' : null;
      if (!side || !way) { none.push(name); continue; }
      keys[side] = way;
    } else if (c.why === '値なし') {
      if (!side) { none.push(name); continue; }
      const row = side === 'child' ? kit.child.row : kit.parent.row;
      const v = plain(row) && row[c.column] !== null && row[c.column] !== undefined ? row[c.column] : defaultOf(type);
      const i = fill.findIndex(f => f.side === side && f.column === c.column);
      if (i >= 0) fill.splice(i, 1);
      fill.push({ side, column: c.column, value: v });
    } else none.push(name);
  }
  const set = {};
  if (Object.keys(keys).length) set.keys = keys;
  if (fill.length) set.fill = fill;
  return { set, none };
}

// unknown-headings: 見出しのすべてが値を持たない列なら、項目にしない見出しを返す。
function decideHeadings(failure, probe) {
  const headings = failure.detail && Array.isArray(failure.detail.headings) ? failure.detail.headings : [];
  const columns = Array.isArray(probe.columns) ? probe.columns : [];
  const none = [];
  if (!headings.length) none.push('failure.json の detail.headings が空');
  for (const h of headings) {
    const c = columns.find(x => plain(x) && x.heading === h);
    if (!c) none.push('「' + h + '」(probe.json の columns にない見出し)');
    else if (c.holdsRowValue !== false) none.push('「' + h + '」(列の行の文字が、ふだんの 1 行の値を含む)');
  }
  return { headings, none };
}

// 前の adjust.json に、決めた項目を重ねる。keys は表ごと、fill は side と column の組ごとに上書きする。
function merge(prev, set) {
  const out = Object.assign({}, plain(prev) ? prev : {});
  if (set.narrow) out.narrow = set.narrow;
  if (set.keys) out.keys = Object.assign({}, plain(out.keys) ? out.keys : {}, set.keys);
  if (set.fill) {
    const old = (Array.isArray(out.fill) ? out.fill : []).filter(f => !set.fill.some(n => plain(f) && n.side === f.side && n.column === f.column));
    out.fill = old.concat(set.fill);
  }
  return out;
}

// failure.json と probe.json と kit-rows.json から、決めた項目と、合わせ方がない列を返す。ファイルを書かない。
function decide(failure, probe, kit) {
  if (!plain(failure) || !TAGS.includes(failure.tag)) throw new Fail('failure.json の tag が ' + TAGS.join('、') + ' のどれでもない');
  if (!plain(probe) || probe.tag !== failure.tag) throw new Fail('probe.json の tag(' + (plain(probe) ? probe.tag : 'なし') + ')が、failure.json の tag(' + failure.tag + ')と違う');
  if (failure.tag === 'not-shown') return Object.assign({ tag: failure.tag, set: {} }, decideNarrow(probe));
  if (failure.tag === 'all-rejected') {
    if (!plain(kit) || !plain(kit.child) || !str(kit.child.table)) throw new Fail('kit-rows.json の child.table がない');
    return Object.assign({ tag: failure.tag }, decideRejected(probe, kit));
  }
  return Object.assign({ tag: failure.tag, set: {} }, decideHeadings(failure, probe));
}

function runDecide(tmp) {
  const failure = readIn(tmp, 'failure.json', true);
  const probe = readIn(tmp, 'probe.json', true);
  const kit = plain(failure) && failure.tag === 'all-rejected' ? readIn(tmp, 'kit-rows.json', true) : undefined;
  const prev = readIn(tmp, 'adjust.json', false);
  const d = decide(failure, probe, kit);
  const lines = [];
  if (d.tag === 'unknown-headings') {
    // 合わせ方がない見出しが残ったことを、終了コード 4 で呼び出す側に伝えるため。
    if (d.none.length) { for (const x of d.none) lines.push('合わせ方がない: ' + x); process.stdout.write(lines.join('\n') + '\n'); return 4; }
    process.stdout.write('書く: 項目にしない見出し ' + d.headings.map(h => '「' + h + '」').join('、') + '(step 6-2)\n');
    return 0;
  }
  const names = Object.keys(d.set);
  const file = path.join(tmp, 'adjust.json');
  if (names.length) {
    fs.writeFileSync(file, JSON.stringify(merge(prev, d.set), null, 2) + '\n');
    lines.push('書いた: ' + file + '(' + names.join('、') + ')');
  }
  for (const x of d.none) lines.push('合わせ方がない: ' + x);
  process.stdout.write(lines.join('\n') + '\n');
  // 合わせられる分を書いたうえで、残りを次の step に渡すため。
  return d.none.length ? 4 : 0;
}

// attempts の末尾から、同じ文字が続く数を返す。
function sameTail(attempts) {
  if (!attempts.length) return 0;
  const last = attempts[attempts.length - 1];
  let n = 0;
  for (let i = attempts.length - 1; i >= 0 && attempts[i] === last; i--) n++;
  return n;
}

// adapter-notes.json の形を確かめ、外れ({ path, reason })の配列を返す。
function checkNotes(notes, tmp) {
  const out = [];
  const bad = (p, reason) => out.push({ path: p, reason });
  if (!plain(notes)) { bad('$', 'オブジェクトでない'); return out; }
  if (!str(notes.failure)) bad('failure', '測るテストの失敗の 1 行目の文字がない');
  const wantProbe = fs.existsSync(path.join(tmp, 'probe.json')) ? 'probe.json' : 'なし';
  if (notes.probe !== wantProbe) bad('probe', '「' + wantProbe + '」でない(一時フォルダに probe.json が' + (wantProbe === 'なし' ? 'ない' : 'ある') + ')');
  const probeDir = path.resolve(tmp, 'probe');
  if (!Array.isArray(notes.checks)) bad('checks', '配列でない');
  else notes.checks.forEach((c, i) => {
    const at = 'checks[' + i + ']';
    if (!plain(c)) { bad(at, 'オブジェクトでない'); return; }
    if (!str(c.test)) bad(at + '.test', 'ファイルのパスがない');
    else {
      const abs = path.resolve(tmp, c.test);
      const rel = path.relative(probeDir, abs);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) bad(at + '.test', '「' + c.test + '」が、' + probeDir + ' の下にない');
      else if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) bad(at + '.test', '「' + c.test + '」のファイルがない');
    }
    if (!str(c.found)) bad(at + '.found', '分かったことの文字がない');
  });
  // hooks(アダプタの差し込み口に書いた処理)と fills(測る前に呼ばれて書き直した記入)を合わせて、1 つ以上を持つ。fills は、測る前の段で呼ばれたときだけ持つ。
  const fills = notes.fills === undefined ? [] : notes.fills;
  if (!Array.isArray(fills)) bad('fills', '配列でない');
  else fills.forEach((f, i) => {
    const at = 'fills[' + i + ']';
    if (!plain(f)) { bad(at, 'オブジェクトでない'); return; }
    if (!FILL_FILES.includes(f.file)) bad(at + '.file', '「' + f.file + '」が ' + FILL_FILES.join('、') + ' のどれでもない');
    if (!str(f.path)) bad(at + '.path', '書き直した欄の道の文字がない');
    if (!str(f.what)) bad(at + '.what', '書き直したことの文字がない');
    if (!str(f.why)) bad(at + '.why', '理由の文字がない');
  });
  if (!Array.isArray(notes.hooks)) bad('hooks', '配列でない');
  else if (!notes.hooks.length && !(Array.isArray(fills) && fills.length)) bad('hooks', 'hooks と fills のどちらも空(差し込み口に書いた処理か、書き直した記入を 1 つ以上書く)');
  else notes.hooks.forEach((h, i) => {
    const at = 'hooks[' + i + ']';
    if (!plain(h)) { bad(at, 'オブジェクトでない'); return; }
    if (!HOOKS.includes(h.name)) bad(at + '.name', '「' + h.name + '」が ' + HOOKS.join('、') + ' のどれでもない');
    if (!str(h.what)) bad(at + '.what', '変えたことの文字がない');
    if (!str(h.why)) bad(at + '.why', '理由の文字がない');
  });
  if (!Array.isArray(notes.attempts) || !notes.attempts.length || !notes.attempts.every(a => typeof a === 'string')) bad('attempts', '文字列の 1 つ以上の配列でない');
  return out;
}

function runCheckNotes(tmp) {
  const notes = readIn(tmp, 'adapter-notes.json', true);
  const out = checkNotes(notes, tmp);
  if (out.length) { process.stdout.write(out.map(x => '外れ: ' + x.path + ': ' + x.reason).join('\n') + '\n'); return 1; }
  process.stdout.write('合格: ' + path.join(tmp, 'adapter-notes.json') + '\n同じ失敗が続いた回数: ' + sameTail(notes.attempts) + '\n');
  return 0;
}

// 画面の文字と同じ形(空白をまとめ、数字を 0 に置き換える)にする。
const asShown = s => String(s).replace(/[ \t\r\n]+/g, ' ').trim().replace(/\d+/g, '0');
// 数字と区切りだけになった文字は、どの画面の文字にも含まれるので、確かめに使わない。
const meaningful = s => s !== '' && !/^[0\s.,:/+\-]*$/.test(s);

// ふだんの 1 行(sets.sample[0])の文字か数の値から、画面の文字で探す文字の一覧を返す。
function sampleNeedles(values) {
  const row = values && values.sets && Array.isArray(values.sets.sample) ? values.sets.sample[0] : undefined;
  if (!plain(row)) return [];
  const out = [];
  for (const v of Object.values(row)) {
    const raw = typeof v === 'number' ? [String(v), v.toLocaleString('ja-JP')] : typeof v === 'string' ? [v] : [];
    for (const s of raw.map(asShown).filter(meaningful)) if (!out.includes(s)) out.push(s);
  }
  return out;
}

// facts.json と values.json から、合わせたあとの合格を決め、外れ({ path, reason })の配列と数を返す。
function checkResult(facts, values) {
  const out = [];
  const bad = (p, reason) => out.push({ path: p, reason });
  const runs = plain(facts) && Array.isArray(facts.runs) ? facts.runs : [];
  const vals = plain(values) && Array.isArray(values.values) ? values.values : [];
  const probeRows = new Set(vals.filter(v => v.state === 'worst' && Array.isArray(v.search) && v.search.length).map(v => v.row));
  const rejRows = new Set((plain(facts) && Array.isArray(facts.rejected) ? facts.rejected : []).filter(r => r.state === 'worst').map(r => r.row));
  const can = [...probeRows].filter(r => !rejRows.has(r)).length;
  const w = runs.find(r => r.condition === 'normal' && r.state === 'worst');
  let found = 0;
  if (!w) bad('facts.json', 'condition normal、state worst の測った結果がない');
  else if (!probeRows.size) bad('values.json', '値の文字を持つ点検用の行がない');
  else if (!can) bad('facts.json', 'DB が、値の文字を持つ点検用の行を 1 行も受け付けなかった');
  else {
    found = typeof w.rowsFound === 'number' ? w.rowsFound : 0;
    if (found !== can) bad('facts.json', '画面に出た点検用の行が ' + found + ' 行で、DB が受け付けた ' + can + ' 行と違う' + (found > 0 && found < can ? '(一部だけ出た)' : ''));
  }
  const s = runs.find(r => r.condition === 'normal' && r.state === 'sample');
  const needles = sampleNeedles(values);
  if (!s) bad('facts.json', 'condition normal、state sample の測った結果がない');
  else if (!needles.length) bad('values.json', 'sets.sample[0] に、画面の文字で確かめられる文字か数の値がない');
  else {
    const texts = (Array.isArray(s.texts) ? s.texts : []).map(t => { const i = String(t).indexOf('\t'); return i >= 0 ? String(t).slice(i + 1) : String(t); });
    if (!texts.some(t => needles.some(n => t.includes(n)))) bad('facts.json', 'ふだんのデータの画面に、ふだんの 1 行の値の文字(' + needles.slice(0, 3).map(n => '「' + n + '」').join('、') + ')が出ていない');
  }
  return { problems: out, found, can, limit: manyLimit(facts, values) };
}

// 1,000 件の状態(状態 many)で、画面の一覧に出た行の数(facts.json の listRows)が、DB が受け付けた行より少ないときの { inserted, shown }。少なくないときと、数えていないときは null。
function manyLimit(facts, values) {
  const r = plain(facts) && Array.isArray(facts.runs) ? facts.runs.find(x => plain(x) && x.condition === 'normal' && x.state === 'many') : undefined;
  const rows = plain(values) && plain(values.sets) && Array.isArray(values.sets.many) ? values.sets.many : null;
  if (!r || typeof r.listRows !== 'number' || !rows) return null;
  const rej = (Array.isArray(facts.rejected) ? facts.rejected : []).filter(x => plain(x) && x.state === 'many' && !x.unmakeable);
  const inserted = rows.length - new Set(rej.map((x, i) => (x.index === undefined ? 'n' + i : x.index))).size;
  return r.listRows < inserted ? { inserted, shown: r.listRows } : null;
}

function runCheckResult(tmp) {
  const facts = readIn(tmp, 'facts.json', true);
  const values = readIn(tmp, 'values.json', true);
  const r = checkResult(facts, values);
  if (r.problems.length) { process.stdout.write(r.problems.map(x => '外れ: ' + x.path + ': ' + x.reason).join('\n') + '\n'); return 1; }
  process.stdout.write('合格: 点検用の行 ' + r.can + ' 行がすべて画面に出て、ふだんの 1 行の値の文字も出た\n');
  // 1,000 件の状態の上限は、合わせても変わらないアプリの作りなので、外れにせず、合格にも含めずに、事実の 1 行を出す。レポートは measure-breaks.js が書く。
  if (r.limit) process.stdout.write('一部だけ: 1,000 件の状態は、DB が受け付けた ' + r.limit.inserted + ' 行のうち、画面に ' + r.limit.shown + ' 行だけが出た(画面が一度に出す数に上限がある(ページ分けか API の上限)。崩れではないので合わせず、レポートに件数と理由を載せる)\n');
  return 0;
}

// kit-rows.json の columns から、子の表か親の表の主キーの列の名前を返す。決まらないときは null。
function keyColumn(kit, side) {
  if (!plain(kit) || !plain(kit.columns)) return null;
  const part = side === 'child' ? kit.child : kit.parent;
  if (!plain(part) || !plain(part.row)) return null;
  const pk = n => plain(kit.columns[n]) && kit.columns[n].primaryKey === true;
  for (const c of Object.keys(part.row)) {
    if (side === 'parent') {
      if (pk(part.table + '__' + c)) return c;
      if (!(plain(kit.child) && plain(kit.child.row) && Object.hasOwn(kit.child.row, c)) && pk(c)) return c;
    } else if (pk(c)) return c;
  }
  return null;
}

const tableOf = (kit, side) => {
  const part = plain(kit) ? (side === 'child' ? kit.child : kit.parent) : null;
  return plain(part) && str(part.table) ? part.table : side === 'child' ? '子の表' : '親の表';
};
// 合わせた所の行で、待ちを小数 1 けたの秒で出すため。
const secondsOf = ms => String(Math.round(ms / 100) / 10);
const KEY_WAYS = { mark: '目印と番号の文字', max: '今ある最大の番号の次からの番号' };

// kit-db.json の一意の列(子の表と親の表)のうち、items.json の項目の列であるものを、{ table, column } の並びで返す。親の表の列で、子の表(kit-rows.json の child.row)に同じ名前の列があるときは、項目の名前を「<親の表の名前(スキーマを除く)>__<列>」で見る。
function uniqueItems(kitDb, items, kit) {
  const names = new Set(plain(items) && Array.isArray(items.items) ? items.items.filter(plain).map(it => it.name) : []);
  const childCols = plain(kit) && plain(kit.child) && plain(kit.child.row) ? kit.child.row : {};
  const out = [];
  const list = part => (plain(part) && Array.isArray(part.unique) ? part.unique.filter(u => plain(u) && str(u.column)) : []);
  if (plain(kitDb) && plain(kitDb.child)) for (const u of list(kitDb.child)) if (names.has(u.column)) out.push({ table: kitDb.child.table, column: u.column });
  if (plain(kitDb) && plain(kitDb.parent)) {
    const short = String(kitDb.parent.table).split('.').pop();
    for (const u of list(kitDb.parent)) if (names.has(Object.hasOwn(childCols, u.column) ? short + '__' + u.column : u.column)) out.push({ table: kitDb.parent.table, column: u.column });
  }
  return out;
}

// kit-rows.json の marks(目印の列の候補)が、すべて項目の列(items.json の name と values.json の値の組のキー)か空か。真のときは、共通の部品が、目印の列の代わりに主キーの控えで点検用の行を見分けた。marks を持たないとき(DB の道でないとき)は偽。
function keyedRows(kit, items, values) {
  if (!plain(kit) || !Array.isArray(kit.marks)) return false;
  const names = new Set(plain(items) && Array.isArray(items.items) ? items.items.filter(plain).map(it => it.name) : []);
  if (plain(values) && plain(values.sets)) for (const rows of Object.values(values.sets)) if (Array.isArray(rows)) for (const r of rows) if (plain(r)) for (const k of Object.keys(r)) names.add(k);
  return !kit.marks.some(m => plain(m) && str(m.name) && !names.has(m.name));
}

// 文の末尾の空白を除き、句点で終わらないときだけ句点を足す。記録の what が句点で終わっても、「。。」にしないため。
const sentence = s => { const t = String(s).trim(); return t === '' || t.endsWith('。') ? t : t + '。'; };

// adjust.json、items.json の others、adapter-notes.json と kit-rows.json と kit-db.json と values.json から、合わせた所の 1 行ずつを返す。kit-db.json の一意の列のうち項目の列は、共通の部品が、重なる値の末尾を行ごとの番号に置き換えて入れるので、合わせた所に載せる。目印の列がなく、主キーの控えで点検用の行を見分けたときも、合わせた所に載せる。
function summaryLines(adjust, items, notes, kit, kitDb, values) {
  const out = [];
  if (keyedRows(kit, items, values)) out.push('点検用の行の見分け方: 目印を入れられる文字の列が、すべて項目の列か、ないので、入れた行の主キーを控え(work/worst-case/inserted-keys.json)に書いて点検用の行を見分け、その主キーで消した');
  if (plain(adjust)) {
    const n = adjust.narrow;
    if (plain(n)) out.push('絞り込みのやり直し: ' + n.tries + ' 回まで、1 回 ' + secondsOf(n.waitMs) + ' 秒待つ(' + (n.reopen ? '開き直す' : '開き直さない') + ')');
    if (plain(adjust.keys)) for (const side of ['child', 'parent']) {
      const way = adjust.keys[side];
      if (!KEY_WAYS[way]) continue;
      const col = keyColumn(kit, side);
      out.push('主キーの値の作り方: ' + tableOf(kit, side) + (col ? '.' + col : ' の主キー') + ' は' + KEY_WAYS[way]);
    }
    if (Array.isArray(adjust.fill)) for (const f of adjust.fill) if (plain(f)) out.push('値なしの列に入れた値: ' + tableOf(kit, f.side) + '.' + f.column);
  }
  for (const u of uniqueItems(kitDb, items, kit)) out.push('一意の項目の列の値: ' + u.table + '.' + u.column + ' は、同じ値の行を入れられないので、DB か同じ状態の前の行と重なる点検用の値だけ、末尾 4 文字を行ごとの番号に置き換えた');
  if (plain(items) && Array.isArray(items.others)) for (const o of items.others) if (plain(o)) out.push('項目にしない見出し: 「' + o.text + '」(' + o.reason + ')');
  if (plain(notes)) {
    if (Array.isArray(notes.fills)) for (const f of notes.fills) if (plain(f)) out.push('記入で合わせた所: ' + f.file + ' の ' + f.path + '(' + sentence(f.what) + f.why + ')');
    if (Array.isArray(notes.hooks)) for (const h of notes.hooks) if (plain(h)) out.push('アダプタで合わせた所: ' + h.name + '(' + sentence(h.what) + h.why + ')');
    if (Array.isArray(notes.checks)) for (const c of notes.checks) if (plain(c)) out.push('アダプタの前に調べたこと: ' + c.found);
  }
  return out;
}

function runSummary(tmp) {
  const draft = readIn(tmp, 'draft.json', true);
  if (!plain(draft)) throw new Fail('draft.json がオブジェクトでない');
  const adjusted = summaryLines(readIn(tmp, 'adjust.json', false), readIn(tmp, 'items.json', false), readIn(tmp, 'adapter-notes.json', false), readIn(tmp, 'kit-rows.json', false), readIn(tmp, 'kit-db.json', false), readIn(tmp, 'values.json', false));
  draft.adjusted = adjusted;
  const file = path.join(tmp, 'draft.json');
  fs.writeFileSync(file, JSON.stringify(draft, null, 2) + '\n');
  process.stdout.write('書いた: ' + file + '(合わせた所 ' + adjusted.length + ' 件)\n');
  return 0;
}

function main(argv) {
  const i = argv.indexOf('--tmp');
  const tmp = i >= 0 ? argv[i + 1] : undefined;
  const modes = argv.filter(a => MODES.includes(a));
  const rest = argv.filter((a, k) => k !== i && k !== i + 1 && !MODES.includes(a));
  if (!tmp || tmp.startsWith('--') || modes.length > 1 || rest.length) { process.stderr.write(USAGE); return 2; }
  try {
    if (modes[0] === '--check-notes') return runCheckNotes(tmp);
    if (modes[0] === '--check-result') return runCheckResult(tmp);
    if (modes[0] === '--summary') return runSummary(tmp);
    return runDecide(tmp);
  } catch (e) {
    process.stderr.write('失敗: ' + e.message + '\n');
    // 中止するときに、実行者が中止の表示の「理由」と「ユーザーが次にすること」を写せるように、その 2 行を出す。
    const what = { '--check-notes': '調べて合わせた記録を確かめられない', '--check-result': '合わせたあとの測った結果を確かめられない', '--summary': '合わせた所を下書きに書けない' }[modes[0]] || '合わせ方を決められない';
    process.stderr.write('理由: ' + what + '(' + String(e.message).split('\n')[0] + ')\nユーザーが次にすること: 標準エラーの理由を確かめてから、もう一度実行する。\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { decide, decideNarrow, decideRejected, decideHeadings, defaultOf, merge, checkNotes, sameTail, checkResult, sampleNeedles, uniqueItems, keyedRows, summaryLines, keyColumn, main };
