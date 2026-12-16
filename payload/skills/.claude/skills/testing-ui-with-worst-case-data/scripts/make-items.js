#!/usr/bin/env node
// 目的: AI が書いた項目ごとの事実(items-facts.json)を facts.js で確かめ、型を最初の「はい」で決め、画面に出す名前を決め、ふだんの 1 行を取り、items.json(make-values.js が読む形)と、チャットに出す表示する値の一覧(items-list.md)を書く。
// 引数: --tmp <一時フォルダ> [--target <target.json のパス>] [--base <根拠の基準のフォルダ>]。--keys を足すと、ふだんの 1 行のキー(項目の候補)だけを、名前の文字の順に出す
// 読むもの: <一時フォルダ> の items-facts.json、target.json、kit-rows.json、api-sample.json、probe.json、failure.json と根拠のファイル
// 書くもの: <一時フォルダ> の items.json と items-list.md(--keys のときは書かず、標準出力に「項目の候補: <キー>」を、キーの文字の順に 1 行ずつ出す)
// 終了コード: 0 は合格か、直せる外れ(「外れ:」の行)か、進展がない(「進展なし:」の行)、3 は決まらない、2 は呼び出しの誤りかふだんの 1 行を取れない。3 と 2(使い方の誤りを除く)は、中止の表示に写す「理由: 」と「ユーザーが次にすること: 」の 2 行を標準エラーに出す
// 使い方: node make-items.js [--keys] --tmp <一時フォルダ> [--target <target.json のパス(既定は <一時フォルダ>/target.json)>] [--base <根拠の相対パスの基準のフォルダ(渡さないときは作業フォルダ(今のフォルダ))>]
// 入力:
//   <一時フォルダ>/items-facts.json(形は assets/items.schema.json): 項目ごとに { name(ふだんの 1 行のキー)、draw(描く所の根拠)、heading("ない" か { kind、text、evidence })、type({ q0 から q7: { answer, evidence } }。q0 は DB の道だけ)、required、stops({ answer, evidence })、limit("ない" か { value, evidence })、source(出どころの根拠)、normalValue(要る項目だけ { value, evidence }) }。
//   normalValue: kit-rows.json の built が true で、ふだんの 1 行のその項目の値が null で、問い 2 が「はい」の項目だけに書く(要る項目にないときと、ほかの項目に書いたときは外れ)。value は問い 2 の根拠の行の決まった値の一覧の最初の値(DB に入る側の値)。evidence は問い 2 の根拠と同じファイルの同じ行で、引用が value を含む。items.json の normal のその項目に入れる。
//   DB の道の必須か: AI は書かない(書いても使わない)。kit-rows.json の columns で、主キーの列と値なしを許さない列は必須、値なしを許す列は必須でないと、このスクリプトが決める。columns にない項目は外れ。ブラウザ側と API の道は、AI の記入の required を使い、ないと外れ。
//   根拠のファイルのパス: items.json の source と limitFrom、表示する値の一覧の「出どころ」は、作業フォルダ(--base を渡されたときは、そのフォルダ)からの相対(/ 区切り)にそろえ、その外のファイルは絶対パスで書く。
//   target.json の route("ブラウザ側" か "DB" か "API")と dataFile(route が「ブラウザ側」のときのふだんのデータのファイル)。
//   ふだんの 1 行の取り方: ブラウザ側は dataFile を Node の vm で読んで最初の行(.json は JSON.parse、.ts は stripTypeScriptTypes で型を除く。export と const/let は vm で読める形に直す。行の配列が 2 つ以上あるときは target.json の dataVar の名前の配列)、API は <一時フォルダ>/api-sample.json の measure.json の api.rows が指す配列の最初の行、DB は <一時フォルダ>/kit-rows.json の { "row": { <項目>: <値> }, "built": <テストが作った行か>, "columns": { <列>: { "nullable": <真偽>, "primaryKey": <真偽> } } } の row。
// 型の決め方: q0(DB の道だけ)、q1、q2 のどれかが はい なら そのほか、q3 は メール、q4 は 日付、q5 は 数、q6 は 氏名、q7 は 住所、どれも いいえ なら 文字。最初の はい で決める。
// 画面に出す名前: heading の text。heading が "ない" のときは name。英字の項目の名前の括弧と列の番号を持つ text は外れ(make-values.js の決まりと同じ)。
// 項目にしない見出し: items-facts.json の任意の欄 otherHeadings = [{ text(見出しの文字)、reason("値を持たない列" か "ふだんの 1 行にない値")、evidence(根拠) }]。書いたときだけ、次を外れとする。
//   <一時フォルダ>/failure.json の tag が "unknown-headings" でない(ファイルがないときも外れ)。
//   evidence の引用が、ふだんの 1 行の列の名前を、語として 1 つでも含む(前後が英数字と _ でない所で一致。行の値を描く列は項目にするため)。
//   <一時フォルダ>/probe.json の columns の、heading が text と同じ組の holdsRowValue が false でない(組がないときも外れ)。
//   text が、項目の画面に出す名前(heading の text。heading が "ない" の項目は name)と同じ。
// 出力: items.json の items と normal は、項目の名前の文字の順(a < b)に並べる。<一時フォルダ>/items.json = { items: [{ name, type, required, stops, label, limit(数か null)、limitFrom("<ファイル>:<行>" か null)、source("<ファイル>:<行>") }], normal, others(otherHeadings を書いたときだけ [{ text, reason, source("<ファイル>:<行>") }]) }、<一時フォルダ>/items-list.md(表示する値の一覧と、others があるときは項目にしない見出しの一覧。チャットにそのまま出す)。
// 入れ子の項目(items-facts.json の name に . がある、または画面が描く最上位の項目の値がオブジェクトか配列)があるときは、中止(終了コード 2)。
// 終了コード: 0 は合格(標準出力に「書いた:」の行)か、直せる外れ(「外れ: <道>: <理由>」を 1 行ずつ。items.json を書かない)か、2 回直しても外れた(「外れ:」の行のあとに「進展なし: items を 2 回直しても外れた」。items.json を書かない)、3 は決まらないがある(「決まらない: <道>」を 1 行ずつ)、2 は呼び出しの誤りか、ふだんの 1 行を取れない(標準エラーか標準出力に「止まる:」か「失敗:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { checkFacts, finish, soften, readJson } = require('./facts.js');
const { ASCII_PAREN, COLUMN_NO } = require('./make-values.js');

const USAGE = '使い方: node make-items.js [--keys] --tmp <一時フォルダ> [--target <target.json>] [--base <基準のフォルダ>]\n理由: make-items.js の引数の形が違う。\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n';
const ORDER = [['q1', 'そのほか'], ['q2', 'そのほか'], ['q3', 'メール'], ['q4', '日付'], ['q5', '数'], ['q6', '氏名'], ['q7', '住所']];
const ROUTES = ['ブラウザ側', 'DB', 'API'];

class Stop extends Error {}

// 型を、問いの答えの最初の はい で決める。
function decideType(type, isDb) {
  if (isDb && type.q0 && type.q0.answer === 'はい') return 'そのほか';
  for (const [q, t] of ORDER) if (type[q] && type[q].answer === 'はい') return t;
  return '文字';
}

// DB の列の型の名前を、数、日付、文字の 3 つに分ける。どれにも当たらない型(真偽、バイナリなど)は null で、照らさない。
const KIND_NAME = { num: '数', date: '日付', text: '文字' };
function dbKind(type) {
  const s = String(type || '').toLowerCase();
  if (/date|time/.test(s)) return 'date';
  if (/char|text|clob|string/.test(s)) return 'text';
  if (/int|serial|numeric|decimal|float|double|real|number|money/.test(s)) return 'num';
  return null;
}
// 決めた型が、どの種類の列の型に入るか。
const TYPE_KINDS = { 文字: ['text'], メール: ['text'], 氏名: ['text'], 住所: ['text'], 数: ['num'], 日付: ['date'], そのほか: ['num', 'date', 'text'] };

const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const rowsOk = v => Array.isArray(v) && v.length > 0 && v.every(plain);

// ふだんのデータのファイルを vm で読み、行の配列を返す。
function loadRows(file, dataVar) {
  let src;
  try { src = fs.readFileSync(file, 'utf8'); } catch (e) { throw new Stop('ふだんのデータのファイル ' + file + ' を読めない'); }
  if (file.endsWith('.json')) {
    let v; try { v = JSON.parse(src); } catch (e) { throw new Stop(file + ' を JSON として読めない'); }
    if (!rowsOk(v)) throw new Stop(file + ' が、オブジェクトの行の並びでない(1 件のオブジェクトか、行が 0 件)');
    return v;
  }
  // TypeScript のファイルだけ、vm で読む前に型を除くため。
  if (/\.(ts|tsx|mts|cts)$/.test(file)) {
    try { src = require('module').stripTypeScriptTypes(src); } catch (e) { throw new Stop(file + ' の型を除けない(' + e.message.split('\n')[0] + ')'); }
  }
  // vm が export の構文を読めないため、export default を変数への代入に置き換える。
  src = src.replace(/^\s*export\s+default\s+/m, 'var __default = ')
    // vm が読めない export { … } の行を消すため。
    .replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, '')
    // 宣言の前の export だけを外し、宣言は残すため。
    .replace(/^export\s+(?=(const|let|var|function|class|async)\b)/gm, '')
    // vm の中の宣言が sandbox のプロパティとして残るようにするため。
    .replace(/^(const|let)\s/gm, 'var ');
  const sandbox = {};
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
  // 終わらないコードで止まらないように、読むのを 2 秒で打ち切るため。
  try { vm.runInNewContext(src, sandbox, { timeout: 2000, filename: file }); } catch (e) { throw new Stop(file + ' を vm で読めない(' + e.message.split('\n')[0] + ')'); }
  const names = Object.keys(sandbox).filter(k => !['window', 'globalThis', 'self'].includes(k) && rowsOk(sandbox[k]));
  if (dataVar) { if (!names.includes(dataVar)) throw new Stop(file + ' に、行の配列 ' + dataVar + ' がない'); return sandbox[dataVar]; }
  if (names.length !== 1) throw new Stop(file + ' の行の配列が 1 つに決まらない(' + (names.length ? names.join('、') : 'なし') + ')');
  return sandbox[names[0]];
}

function dig(obj, dotted) { return dotted ? dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj) : obj; }

// 道ごとに、ふだんの 1 行(行のオブジェクト全体)を取る。
function readFirstRow(target, tmp) {
  if (target.route === 'ブラウザ側') {
    if (typeof target.dataFile !== 'string') throw new Stop('target.json に dataFile がない');
    return loadRows(target.dataFile, target.dataVar)[0];
  }
  const readJ = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Stop(path.basename(f) + ' を読めない(' + e.message.split('\n')[0] + ')'); } };
  if (target.route === 'API') {
    const sample = readJ(path.join(tmp, 'api-sample.json'));
    const m = readJ(path.join(tmp, 'measure.json'));
    const rows = dig(sample, m.api && m.api.rows);
    if (!rowsOk(rows)) throw new Stop('api-sample.json の ' + ((m.api && m.api.rows) || '先頭') + ' に、オブジェクトの行の並びがない');
    return rows[0];
  }
  return readKitRows(tmp).row;
}

// DB の道の kit-rows.json を読み、row、built、columns を確かめて返す。
function readKitRows(tmp) {
  let k;
  try { k = JSON.parse(fs.readFileSync(path.join(tmp, 'kit-rows.json'), 'utf8')); } catch (e) { throw new Stop('kit-rows.json を読めない(' + e.message.split('\n')[0] + ')'); }
  if (!plain(k.row)) throw new Stop('kit-rows.json の row が、行のオブジェクトでない');
  if (typeof k.built !== 'boolean') throw new Stop('kit-rows.json の built が true か false でない');
  if (!plain(k.columns) || !Object.values(k.columns).every(c => plain(c) && typeof c.nullable === 'boolean' && typeof c.primaryKey === 'boolean')) throw new Stop('kit-rows.json の columns が、列ごとの { nullable, primaryKey } の真偽でない');
  return k;
}

// 根拠のファイルのパスを、基準のフォルダからの相対(/ 区切り)にそろえる。基準の外のファイルは絶対パスにする。
function normPath(file, base) {
  const abs = path.resolve(base, file);
  const rel = path.relative(path.resolve(base), abs);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  return abs;
}
const sameLine = (a, b, base) => path.resolve(base, a.file) === path.resolve(base, b.file) && a.line === b.line;
const loc = (e, base) => normPath(e.file, base) + ':' + e.line;

function problemsOf(data, ctx) {
  const out = [];
  const seen = new Set();
  data.items.forEach((it, i) => {
    const at = 'items[' + i + ']';
    if (seen.has(it.name)) out.push({ path: at + '.name', reason: '項目の名前「' + it.name + '」が 2 回ある' });
    seen.add(it.name);
    if (!Object.hasOwn(ctx.row, it.name)) out.push({ path: at + '.name', reason: 'ふだんの 1 行にない項目の名前「' + it.name + '」(ふだんの 1 行のキー: ' + Object.keys(ctx.row).join('、') + ')' });
    else if (ctx.row[it.name] !== null && typeof ctx.row[it.name] === 'object') out.push({ path: at + '.name', reason: '「' + it.name + '」の値が入れ子(オブジェクトか配列)' });
    if (ctx.isDb && !it.type.q0) out.push({ path: at + '.type.q0', reason: '欄「q0」がない(DB の道は、問い 0 に答える)' });
    if (it.heading !== 'ない') {
      const h = it.heading;
      if (!h.evidence.quote.includes(h.text)) out.push({ path: at + '.heading.text', reason: '文字「' + h.text + '」が、根拠の引用にない' });
      if (ASCII_PAREN.test(h.text)) out.push({ path: at + '.heading.text', reason: '「' + h.text + '」に、英字の項目の名前の括弧がある(画面の文字だけを書く)' });
      if (COLUMN_NO.test(h.text)) out.push({ path: at + '.heading.text', reason: '「' + h.text + '」に、列の番号がある(画面の文字だけを書く)' });
    }
    if (it.limit !== 'ない' && !it.limit.evidence.quote.includes(String(it.limit.value))) out.push({ path: at + '.limit.value', reason: '上限 ' + it.limit.value + ' が、根拠の引用にない' });
    const q2 = it.type.q2;
    const needs = ctx.built && Object.hasOwn(ctx.row, it.name) && ctx.row[it.name] === null && q2 && q2.answer === 'はい';
    if (needs && !it.normalValue) out.push({ path: at + '.normalValue', reason: '欄「normalValue」がない(テストが作ったふだんの 1 行で値が null、問い 2 が「はい」の項目は、問い 2 の根拠の行の決まった値の一覧の最初の値を書く)' });
    if (!needs && it.normalValue) out.push({ path: at + '.normalValue', reason: '欄「normalValue」は、kit-rows.json の built が true で、ふだんの 1 行の値が null で、問い 2 が「はい」の項目だけに書く' });
    if (needs && it.normalValue) {
      const nv = it.normalValue;
      if (!q2.evidence || !sameLine(nv.evidence, q2.evidence, ctx.base)) out.push({ path: at + '.normalValue.evidence', reason: '根拠が、問い 2 の根拠と同じファイルの同じ行でない' });
      if (!nv.evidence.quote.includes(String(nv.value))) out.push({ path: at + '.normalValue.value', reason: '値「' + nv.value + '」が、根拠の引用にない' });
    }
    if (ctx.columns) {
      const c = ctx.columns[it.name];
      if (!c) out.push({ path: at + '.name', reason: '「' + it.name + '」が、kit-rows.json の columns(列の定義)にない' });
      else {
        // 記入の型と上限を、準備の一式が測った列の定義(type と maxLength)と照らす。食い違う記入は外れ。
        const ty = decideType(it.type, ctx.isDb), kind = dbKind(c.type);
        if (kind && ty !== 'そのほか' && !TYPE_KINDS[ty].includes(kind)) out.push({ path: at + '.type', reason: '型「' + ty + '」が、kit-rows.json の columns の「' + it.name + '」の型(' + c.type + ': ' + KIND_NAME[kind] + ')と合わない(' + TYPE_KINDS[ty].map(k => KIND_NAME[k]).join('か') + 'の列の型にする)' });
        if (it.limit !== 'ない' && typeof c.maxLength === 'number' && it.limit.value > c.maxLength) out.push({ path: at + '.limit.value', reason: '上限 ' + it.limit.value + ' が、kit-rows.json の columns の「' + it.name + '」の長さの上限 ' + c.maxLength + ' を超える(DB が受け付けない)' });
      }
    } else if (!it.required) out.push({ path: at + '.required', reason: '欄「required」がない(DB の道以外は、必須かを答える)' });
  });
  if (Array.isArray(data.otherHeadings)) out.push(...otherProblems(data, ctx));
  return out;
}

const readTmpJson = (tmp, name) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8')); } catch (e) { return null; } };
// 見出しと項目の画面に出す名前を、同じ形の文字で比べるため。
const squeeze = s => String(s).replace(/\s+/g, ' ').trim();
// 列の名前を、そのままの文字として引用の中から探すため。
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 項目にしない見出し otherHeadings を、failure.json の tag、ふだんの 1 行の列の名前、probe.json の columns、項目の画面に出す名前と照らす。
function otherProblems(data, ctx) {
  const out = [];
  const failure = readTmpJson(ctx.tmp, 'failure.json');
  const tag = failure && typeof failure.tag === 'string' ? failure.tag : null;
  if (tag !== 'unknown-headings') out.push({ path: 'otherHeadings', reason: '項目にしない見出しは、測るテストの失敗の種類が unknown-headings のときだけ書ける(failure.json の tag: ' + (tag || 'なし') + ')' });
  const probe = readTmpJson(ctx.tmp, 'probe.json');
  const pcols = probe && Array.isArray(probe.columns) ? probe.columns : [];
  const columns = Object.keys(ctx.row);
  const labels = data.items.map(it => squeeze(it.heading === 'ない' ? it.name : it.heading.text));
  data.otherHeadings.forEach((o, i) => {
    const at = 'otherHeadings[' + i + ']';
    // 英数字の語の一部ではなく列の名前そのものが引用にあるときだけ、行の値を描く列とするため。
    const words = columns.filter(c => new RegExp('(?<![A-Za-z0-9_])' + escapeRe(c) + '(?![A-Za-z0-9_])').test(o.evidence.quote));
    if (words.length) out.push({ path: at + '.evidence.quote', reason: '引用が、ふだんの 1 行の列の名前(' + words.join('、') + ')を含む(行の値を描く列は、項目にする)' });
    const p = pcols.find(c => c && c.heading === o.text);
    if (!p) out.push({ path: at + '.text', reason: '見出し「' + o.text + '」の組が、probe.json の columns にない' });
    else if (p.holdsRowValue !== false) out.push({ path: at + '.text', reason: '見出し「' + o.text + '」は、probe.json の columns で holdsRowValue が false でない(行の値を持つ列は、項目にする)' });
    if (labels.includes(squeeze(o.text))) out.push({ path: at + '.text', reason: '見出し「' + o.text + '」が、項目の画面に出す名前と同じ' });
  });
  return out;
}

// 名前を文字の単位の順(a < b)で比べる。項目の並びを、ふだんの 1 行のキーの順(DB の列の順や API の応答の順)や記入の順によらず、実行ごとに同じにするため。
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// 確かめを通った記入から、items.json の中身を作る。items と normal は、項目の名前の順に並べる。
const colLen = (columns, name) => (columns && columns[name] && typeof columns[name].maxLength === 'number' ? columns[name].maxLength : null);
function build(data, row, isDb, base, columns) {
  const list = [...data.items].sort(byName);
  const items = list.map(it => ({
    name: it.name,
    type: decideType(it.type, isDb),
    // DB の道は、列の定義(主キーか、値なしを許さない)だけで必須かを決めるため。
    required: columns ? !!(columns[it.name].primaryKey || !columns[it.name].nullable) : it.required.answer === 'はい',
    stops: it.stops.answer === 'はい',
    label: it.heading === 'ない' ? it.name : it.heading.text,
    // 上限が「ない」で、DB の道の列が長さの上限を持つときは、列の長さを上限にする(DB が受け付けない長さの値を作らないため)。
    limit: it.limit === 'ない' ? colLen(columns, it.name) : it.limit.value,
    limitFrom: it.limit === 'ない' ? (colLen(columns, it.name) === null ? null : 'DB の列の長さ') : loc(it.limit.evidence, base),
    source: loc(it.source, base),
  }));
  const normal = {};
  for (const it of list) normal[it.name] = it.normalValue ? it.normalValue.value : JSON.parse(JSON.stringify({ v: row[it.name] })).v;
  if (!Array.isArray(data.otherHeadings)) return { items, normal };
  const others = data.otherHeadings.map(o => ({ text: o.text, reason: o.reason, source: loc(o.evidence, base) }));
  return { items, normal, others };
}

function listText(built, data, base) {
  const blocks = built.items.map(it => {
    // built.items は名前の順に並べ替えてあるので、記入の出どころを名前で引くため。
    const src = data.items.find(x => x.name === it.name).source;
    return ['**' + it.label + '**',
      '- 出どころ: ' + loc(src, base || process.cwd()) + ' の ' + it.name,
      '- 画面に出す名前: ' + it.label,
      '- 型: ' + it.type,
      '- 必須か: ' + (it.required ? '必須' : '必須でない'),
      '- 止まる項目か: ' + (it.stops ? '止まる' : '止まらない'),
      '- 上限: ' + (it.limit === null ? '上限なし' : it.limit + '(' + it.limitFrom + ')')].join('\n');
  });
  const text = '**表示する値の一覧**\n\n' + blocks.join('\n\n') + '\n';
  if (!built.others) return text;
  const others = built.others.map(o => ['**' + o.text + '**', '- 理由: ' + o.reason, '- 出どころ: ' + o.source].join('\n'));
  return text + '\n**項目にしない見出し**\n\n' + others.join('\n\n') + '\n';
}

// 入れ子の項目の名前(名前に . がある、または画面が描く最上位の項目の値がオブジェクトか配列)を、記入の順に返す。
function nestedNames(fj, row) {
  if (fj.error || !fj.data || !Array.isArray(fj.data.items)) return [];
  const out = [];
  for (const it of fj.data.items) {
    if (!it || typeof it.name !== 'string') continue;
    const nest = it.name.includes('.') || (Object.hasOwn(row, it.name) && row[it.name] !== null && typeof row[it.name] === 'object');
    if (nest && !out.includes(it.name)) out.push(it.name);
  }
  return out;
}

// 中止するときに、実行者が中止の表示に写す「理由: 」と「ユーザーが次にすること: 」の 2 行を、標準エラーに出す。
function explain(reason, next) { process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n'); }
// 中止の文は、確かめる記入で変わる。項目にしない見出し otherHeadings を持つ記入(phase 6 の確かめ)と、項目の記入(phase 4 の確かめ)で、ユーザーが次に確かめる所が違うため。
const NEXT = {
  keys: 'ふだんのデータのファイルか、API の応答か、ふだんの 1 行を読むテストの結果を確かめてから、もう一度実行する',
  items: { fail: ['項目の型の一覧を作れない', '項目を 1 段の値にした行の並びのデータを持つ画面のパスを確かめてから、もう一度実行する'], undecided: 'その行が挙げた項目の事実を、対象のファイルと references/問いの例.md で確かめて書き直してから、もう一度実行する' },
  headings: { fail: ['項目にしない見出しを確かめられない', '理由の行が挙げたファイルを確かめてから、もう一度実行する'], undecided: 'その行が挙げた項目にしない見出しを、対象のファイルと、測るテストの失敗の見出しで確かめてから、もう一度実行する' },
};

function main(argv) {
  const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = opt('--tmp');
  if (!tmp || argv.some(a => a.startsWith('--') && !['--tmp', '--target', '--base', '--keys'].includes(a))) { process.stderr.write(USAGE); return 2; }
  const base = opt('--base') || process.cwd();
  const keysMode = argv.includes('--keys');
  const tj = readJson(opt('--target') || path.join(tmp, 'target.json'));
  if (tj.error || !ROUTES.includes(tj.data.route)) {
    const why = 'target.json を読めないか、route が ' + ROUTES.join('、') + ' のどれでもない';
    process.stderr.write('失敗: ' + why + '\n');
    explain((keysMode ? '項目の候補を取れない' : '項目の型の一覧を作れない') + '(' + why + ')', '理由の行が挙げたファイルを確かめてから、もう一度実行する');
    return 2;
  }
  const target = tj.data;
  // step 4-6 が、項目の候補の一覧を道によらず同じ形で受け取るため。
  if (keysMode) {
    let first;
    try { first = target.route === 'DB' ? readKitRows(tmp).row : readFirstRow(target, tmp); }
    catch (e) {
      process.stdout.write('止まる: ふだんの 1 行を取れない(' + e.message + ')\n');
      if (!(e instanceof Stop)) process.stderr.write('失敗: ' + e.message + '\n');
      explain('項目の候補を取れない(ふだんの 1 行を取れない(' + e.message + '))', NEXT.keys);
      return 2;
    }
    if (!plain(first)) { process.stdout.write('止まる: ふだんの 1 行を取れない(最初の行がオブジェクトでない)\n'); explain('項目の候補を取れない(ふだんの 1 行を取れない(最初の行がオブジェクトでない))', NEXT.keys); return 2; }
    // ふだんの 1 行のキーの順(DB の列の順や API の応答の順)によらず、実行ごとに同じ順で出すため、文字の単位の順(a < b)に並べる。
    const keys = Object.keys(first).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (keys.length) process.stdout.write(keys.map(k => '項目の候補: ' + k).join('\n') + '\n');
    return 0;
  }
  const fj = readJson(path.join(tmp, 'items-facts.json'));
  const stage = !fj.error && fj.data && Array.isArray(fj.data.otherHeadings) && fj.data.otherHeadings.length ? NEXT.headings : NEXT.items;
  let row, kit = null;
  try {
    if (target.route === 'DB') kit = readKitRows(tmp);
    row = JSON.parse(JSON.stringify(kit ? kit.row : readFirstRow(target, tmp)));
  }
  catch (e) {
    process.stdout.write('止まる: ふだんの 1 行を取れない(' + e.message + ')\n');
    if (!(e instanceof Stop)) process.stderr.write('失敗: ' + e.message + '\n');
    explain(stage.fail[0] + '(ふだんの 1 行を取れない(' + e.message + '))', stage.fail[1]);
    return 2;
  }
  const isDb = target.route === 'DB';
  const nested = nestedNames(fj, row);
  if (nested.length) {
    explain('ふだんのデータに入れ子の項目(' + nested.join('、') + ')がある', NEXT.items.fail[1]);
    return 2;
  }
  const result = fj.error ? { ok: false, violations: [fj.error], undecided: [] }
    : checkFacts('items', fj.data, { baseDir: base, extra: d => problemsOf(d, { row, isDb, base, tmp, built: !!(kit && kit.built), columns: kit ? kit.columns : null }) });
  const raw = finish('items', result, tmp);
  // 外れと進展がないときは、終了コード 0 と頭の語の行で返し、items.json を書かない。
  const out = soften(raw);
  if (raw.code === 0) {
    const built = build(fj.data, row, isDb, base, kit ? kit.columns : null);
    fs.writeFileSync(path.join(tmp, 'items.json'), JSON.stringify(built, null, 2) + '\n');
    fs.writeFileSync(path.join(tmp, 'items-list.md'), listText(built, fj.data, base));
    out.lines.push('書いた: ' + path.join(tmp, 'items.json') + '(項目 ' + built.items.length + ' 件)と ' + path.join(tmp, 'items-list.md'));
  }
  if (out.lines.length) process.stdout.write(out.lines.join('\n') + '\n');
  // 「決まらない」があるときは中止なので、決まらない行を理由にする。
  if (out.code === 3) explain(out.lines.filter(l => l.startsWith('決まらない: ')).join('、'), stage.undecided);
  return out.code;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { decideType, loadRows, readFirstRow, readKitRows, normPath, build, listText, ORDER };
