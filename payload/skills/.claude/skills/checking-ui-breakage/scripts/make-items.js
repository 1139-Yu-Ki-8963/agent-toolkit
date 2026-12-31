#!/usr/bin/env node
// 目的: AI が書いた項目ごとの事実(items-facts.json)を 決まり/まとめ.sql/check-facts.sql で確かめ、型を最初の「はい」で決め、画面に出す名前を決め、ふだんの 1 行を取り、items.json(make-values.js が読む形)と、チャットに出す表示する値の一覧(items-list.md)を書く。
// 引数: --tmp <一時フォルダ> [--target <target.json のパス>] [--base <根拠の基準のフォルダ>]。--keys を追加すると、ふだんの 1 行のキー(項目の候補)だけを、名前の文字の順に出す
// 読むもの: <一時フォルダ> の items-facts.json、target.json、kit-rows.json、api-sample.json、probe.json、failure.json と根拠のファイル
// 書くもの: <一時フォルダ> の items.json と items-list.md(--keys のときは書かず、標準出力に「項目の候補: <キー>」を、キーの文字の順に 1 行ずつ出す)
// 終了コード: 0 は合格か、直せる外れ(「外れ:」の行)か、進展がない(「進展なし:」の行)、6 は決まらない、2 は呼び出しの誤りかふだんの 1 行を取れない。6 と 2(使い方の誤りを除く)は、中止の表示に写す「理由: 」と「ユーザーが次にすること: 」の 2 行を標準エラーに出す
// 2 つ以上の step が使う理由: 引数の違い
// 使い方: node make-items.js [--keys] --tmp <一時フォルダ> [--target <target.json のパス(既定は <一時フォルダ>/target.json)>] [--base <根拠の相対パスの基準のフォルダ(渡さないときは作業フォルダ(今のフォルダ))>]
// 入力:
//   <一時フォルダ>/items-facts.json(形は references/items.schema.json): 項目ごとに { name(ふだんの 1 行のキー)、draw(描く所の根拠)、heading("ない" か { kind、text、evidence })、type({ q0 から q7: { answer, evidence } }。q0 は DB の道だけ)、required、stops({ answer, evidence })、limit("ない" か { value, evidence })、source(出どころの根拠)、normalValue(要る項目だけ { value, evidence }) }。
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
// 終了コード: 0 は合格(標準出力に「書いた:」の行)か、直せる外れ(「外れ: <道>: <理由>」を 1 行ずつ。items.json を書かない)か、2 回直しても外れた(「外れ:」の行のあとに「進展なし: items を 2 回直しても外れた」。items.json を書かない)、6 は決まらないがある(「決まらない: <道>」を 1 行ずつ)、2 は呼び出しの誤りか、ふだんの 1 行を取れない(標準エラーか標準出力に「止まる:」か「失敗:」)。
'use strict';
const スキル = require('../../共通/scripts/スキル.js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync } = require('../../共通/scripts/shared/確かめる.mjs');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
const { judgeStage } = require('./judge-stage.js');

const USAGE = `使い方: node make-items.js [--keys] --tmp <一時フォルダ> [--target <target.json>] [--base <基準のフォルダ>]\n${止まる文('make-items.js の引数の形が違う。', 'SKILL.md の step のコマンドの形で実行し直す。')}\n`;
const ORDER = [['q1', 'そのほか'], ['q2', 'そのほか'], ['q3', 'メール'], ['q4', '日付'], ['q5', '数'], ['q6', '氏名'], ['q7', '住所']];

class Stop extends Error {}
const readJson = (file) => { try { return { data: JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return { error: true }; } };

// 型を、問いの答えの最初の はい で決める。
function decideType(type, isDb) {
  if (isDb && type.q0 && type.q0.answer === 'はい') return 'そのほか';
  for (const [q, t] of ORDER) if (type[q] && type[q].answer === 'はい') return t;
  return '文字';
}

// 読み、行の配列、最初の行、決まらないの合否と止まる文も、決まり 決まり/まとめ.sql/check-normal-row.sql が決める。
const judgeFacts = (段, facts) => judgeStage('決まり/まとめ.sql/check-normal-row.sql', 段, facts);
const unread = (名, 何, 誤り) => new Stop(judgeFacts('読めない', { 名, 何, 誤り }).bad.理由);
// 値の型と並びの形だけが分かる値にする。深い入れ子は SQL の JSON の上限を超えるため。
const shape = v => Array.isArray(v) ? [] : v !== null && typeof v === 'object' ? {} : typeof v === 'string' ? '' : v;
// 止まる条件は、決まり 決まり/まとめ.sql/check-normal-row.sql が決める。stopIf は、先頭の問題の理由で止まる。
const judge = (段, made, 道) => judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/check-normal-row.sql'), inputs: { 段: { 値: 段 }, ...(道 === undefined ? {} : { 道: { 値: 道 } }) }, made });
const stopIf = (段, made, 道) => { const p = judge(段, made, 道).問題[0]; if (p) throw new Stop(p.理由); };

// ふだんのデータのファイルを vm で読み、行の配列を返す。
function loadRows(file, dataVar) {
  let src;
  try { src = fs.readFileSync(file, 'utf8'); } catch (e) { throw new Stop('ふだんのデータのファイル ' + file + ' を読めない'); }
  if (file.endsWith('.json')) {
    let v; try { v = JSON.parse(src); } catch (e) { throw unread(file, 'JSON', ''); }
    stopIf('並び', { 並び: [v] }, file);
    return v;
  }
  // TypeScript のファイルだけ、vm で読む前に型を除くため。
  if (/\.(ts|tsx|mts|cts)$/.test(file)) {
    try { src = require('module').stripTypeScriptTypes(src); } catch (e) { throw unread(file, '型', e.message.split('\n')[0]); }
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
  try { vm.runInNewContext(src, sandbox, { timeout: 2000, filename: file }); } catch (e) { throw unread(file, 'vm', e.message.split('\n')[0]); }
  // 行の配列かは決まりが決める。every は空きの要素を飛ばすので、filter で同じように詰めて渡す。
  const keys = Object.keys(sandbox).filter(k => !['window', 'globalThis', 'self'].includes(k));
  const vars = keys.map(k => { const v = sandbox[k]; return Array.isArray(v) ? { 長さ: v.length, 要素: v.filter(() => true).map(shape) } : {}; });
  const rows = judgeFacts('行の配列', { 変数: vars }).出す物.行の配列.map(i => keys[i]);
  stopIf('名前', { 名: rows, 変数: [dataVar] }, file);
  return sandbox[dataVar || rows[0]];
}

function dig(obj, dotted) { return dotted ? dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj) : obj; }

// 道ごとに、ふだんの 1 行(行のオブジェクト全体)を取る。
function readFirstRow(target, tmp) {
  if (target.route === 'ブラウザ側') {
    stopIf('データの道', { 道: [target.dataFile] });
    return loadRows(target.dataFile, target.dataVar)[0];
  }
  const readJ = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw unread(path.basename(f), '読み', e.message.split('\n')[0]); } };
  if (target.route === 'API') {
    const sample = readJ(path.join(tmp, 'api-sample.json'));
    const m = readJ(path.join(tmp, 'measure.json'));
    const rows = dig(sample, m.api && m.api.rows);
    stopIf('応答の並び', { 並び: [rows], 所: [m.api && m.api.rows] });
    return rows[0];
  }
  return readKitRows(tmp).row;
}

// DB の道の kit-rows.json を読み、row、built、columns を確かめて返す。
function readKitRows(tmp) {
  let k;
  try { k = JSON.parse(fs.readFileSync(path.join(tmp, 'kit-rows.json'), 'utf8')); } catch (e) { throw unread('kit-rows.json', '読み', e.message.split('\n')[0]); }
  let 欄の誤り = null;
  try { void k.row; } catch (e) { 欄の誤り = e.message; }
  const p = judge('一式の行', { 一式: [k], 欄の誤り: [欄の誤り] }).問題[0];
  // 欄を読めない中身は、決まりの外の誤りと同じく「失敗:」の行も出すので、Stop にしない。
  if (p) throw p.場所 === '失敗' ? new Error(p.理由) : new Stop(p.理由);
  return k;
}

// 根拠のファイルのパスを、基準のフォルダからの相対(/ 区切り)にそろえる。基準の外のファイルは絶対パスにする。
function normPath(file, base) {
  const abs = path.resolve(base, file);
  const rel = path.relative(path.resolve(base), abs);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  return abs;
}
const loc = (e, base) => normPath(e.file, base) + ':' + e.line;

// 名前を文字の単位の順(a < b)で比べる。項目の並びを、ふだんの 1 行のキーの順(DB の列の順や API の応答の順)や記入の順によらず、実行ごとに同じにするため。
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// 確かめを通った記入から、items.json の中身を作る。items と normal は、項目の名前の順に並べる。
function build(data, row, isDb, base, columns) {
  // AI が書いた項目の順によらず、同じ事実から同じ一覧を書くため。
  const list = [...data.items].sort(byName);
  const items = list.map(it => ({
    name: it.name,
    type: decideType(it.type, isDb),
    // DB の道は、列の定義(主キーか、値なしを許さない)だけで必須かを決めるため。
    required: columns ? !!(columns[it.name].primaryKey || !columns[it.name].nullable) : it.required.answer === 'はい',
    stops: it.stops.answer === 'はい',
    label: it.heading === 'ない' ? it.name : it.heading.text,
    limit: it.limit === 'ない' ? null : it.limit.value,
    limitFrom: it.limit === 'ない' ? null : loc(it.limit.evidence, base),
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

// 中止の表示(標準出力の「止まる:」の行と、実行者が中止の表示に写す「理由: 」と「ユーザーが次にすること: 」の行)と終了コードは、決まり 決まり/まとめ.sql/check-normal-row.sql が決める。ここは事実を渡して、返った字を書く。
function halt(事実) {
  const { 中止 } = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/check-normal-row.sql'), made: { 段: '中止', 事実 }, 守る: ['事実'] }).出す物;
  process.stdout.write(中止.出力);
  process.stderr.write(中止.誤り);
  return 中止.終了;
}

function main(argv) {
  const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = opt('--tmp');
  if (!tmp || argv.some(a => a.startsWith('--') && !['--tmp', '--target', '--base', '--keys'].includes(a))) { process.stderr.write(USAGE); return 2; }
  const base = opt('--base') || process.cwd();
  const keysMode = argv.includes('--keys');
  const tj = readJson(opt('--target') || path.join(tmp, 'target.json'));
  const bad = judge('対象', { 道: tj.error ? [] : [tj.data.route] }).問題[0];
  if (bad) return halt({ 種: '対象', keys: keysMode, 理由: bad.理由 });
  const target = tj.data;
  // step 4-6 が、項目の候補の一覧を道によらず同じ形で受け取るため。
  if (keysMode) {
    let first;
    try { first = target.route === 'DB' ? readKitRows(tmp).row : readFirstRow(target, tmp); }
    catch (e) { return halt({ 種: '行', keys: true, 理由: String(e.message), 想定外: !(e instanceof Stop) }); }
    const notRow = judgeFacts('最初の行', { 行: shape(first) }).bad;
    if (notRow) return halt({ 種: '行', keys: true, 理由: notRow.理由, 終了: notRow.終了 });
    // ふだんの 1 行のキーの順(DB の列の順や API の応答の順)によらず、実行ごとに同じ順で出すため、文字の単位の順(a < b)に並べる。
    const keys = Object.keys(first).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (keys.length) process.stdout.write(keys.map(k => '項目の候補: ' + k).join('\n') + '\n');
    return 0;
  }
  const fj = readJson(path.join(tmp, 'items-facts.json'));
  // 中止の表示を選ぶ事実。
  const headingCount = Array.isArray(fj.data?.otherHeadings) ? fj.data.otherHeadings.length : 0;
  let row, kit = null;
  try {
    if (target.route === 'DB') kit = readKitRows(tmp);
    row = JSON.parse(JSON.stringify(kit ? kit.row : readFirstRow(target, tmp)));
  }
  catch (e) { return halt({ 種: '行', 見出しの数: headingCount, 理由: String(e.message), 想定外: !(e instanceof Stop) }); }
  const isDb = target.route === 'DB';
  // 入れ子の項目の名前(名前に . がある、または画面が描く最上位の項目の値がオブジェクトか配列)は、決まりが記入の順に返す。
  const nested = judge('入れ子', { 記入: [fj.data], 読めた: [!fj.error], 行: [row] }).出す物.入れ子;
  if (nested.length) return halt({ 種: '入れ子', 名: nested });
  // 決まりは、ふだんの 1 行の名前と型だけを使うので、字は空にして渡す。
  const line = JSON.stringify(row, (k, v) => (typeof v === 'string' ? '' : v));
  const c = spawnSync(process.execPath, [path.join(__dirname, '../../共通/scripts/shared/書き出す.mjs'), path.join(__dirname, '決まり/まとめ.sql/check-facts.sql'), '種類:=items', '記入:=' + path.join(tmp, 'items-facts.json'), 'tmp:=' + tmp, 'base:=' + base, '道:=' + target.route, '行:=' + line], { encoding: 'utf8' });
  if (![0, 1, 6].includes(c.status)) throw new Error((c.stderr || '').split('\n')[0]);
  const lines = c.stdout.split('\n').filter(Boolean);
  // 外れと進展がないときは、終了コード 0 と頭の語の行で返し、items.json を書かない。
  if (c.status === 0) {
    const built = build(fj.data, row, isDb, base, kit ? kit.columns : null);
    fs.writeFileSync(path.join(tmp, 'items.json'), JSON.stringify(built, null, 2) + '\n');
    fs.writeFileSync(path.join(tmp, 'items-list.md'), listText(built, fj.data, base));
    lines.push('書いた: ' + path.join(tmp, 'items.json') + '(項目 ' + built.items.length + ' 件)と ' + path.join(tmp, 'items-list.md'));
  }
  if (lines.length) process.stdout.write(lines.join('\n') + '\n');
  // 「決まらない」があるときは中止なので、決まらない行を理由にする。
  const undecided = judgeFacts('決まらない', { 行: lines }).bad;
  return undecided ? halt({ 種: '決まらない', 見出しの数: headingCount, 理由: undecided.理由, 終了: undecided.終了 }) : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { decideType, loadRows, readFirstRow, readKitRows, normPath, build, listText, ORDER };
