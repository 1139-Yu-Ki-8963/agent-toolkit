#!/usr/bin/env node
// 目的: 入力の定義を、確かめる、新しく作る、直す、画面を作り直す。定義を書き換えるのは、このスクリプトだけとする
// 引数: <確かめる|新しく作る|直す|画面を作り直す> <この定義のファイル> [--fixes <直しの JSON の配列を持つファイル>](「直す」のときだけ付ける)
// 読むもの: 入力の定義、直しのファイル(「直す」のときだけ)、references の形のファイル、.tools/node_modules の Ajv、assets/言葉の一覧.json、assets/表示の名前.json、../共通/assets/skill-output.css、../共通/assets/skill-output-theme.js、隣のシナリオのスキルの、情報の項目と決めごとの JSON(assets に無ければ、前の版の置き場の references。スキルがあるときだけ)、資料のフォルダの下のファイルの有無(中身は読まない。相対パスは入力の定義のファイルがあるフォルダから数える)、定義と同じフォルダの「入力の定義を確かめる.html」(あるときだけ、書く中身と比べる)
// 書くもの: 新しく作る、直すは、定義と、定義と同じフォルダの「入力の定義を確かめる.html」。画面を作り直すは、HTML だけ。確かめるは、どちらも書かない。結果の報告(書いたファイルのパスの一覧を含む)を、標準出力に出す。書く途中だけ「<ファイル>.tmp-<pid>」を作り、終わる前に名前を付け替えるか消す
// 終了コード: 0 は通った。1 は外れ(定義と画面を書かない)。2 は中止(引数の誤り、定義か直しが読めない、書けない)。3 は書く先のファイルがすべて同じ中身で書かなかった
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, F, FIXES, HOW, SCREEN_NAME, applyFixes, createDefinition, reasonLines, repair, repairOf, shapeErrors, validate } from './definition.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { esc } from '../../共通/scripts/build-report.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ここから renderScreen まで: 入力の定義を確かめ、直しの文を作る画面の HTML を、外のファイルを読まない 1 ファイルとして組み立てる
const asset = (name) => fs.readFileSync(スキル.part(fileURLToPath(new URL(`../assets/${name}`, import.meta.url))), 'utf8');

// script の中に埋め込むので、閉じタグになる「<」と、改行と扱われる U+2028、U+2029 を置き換える
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
// HTML の文と属性の区切りになる文字を置き換える

// 並びだけを持つ。色、文字の大きさ、余白、角は、共通の CSS の変数を使う
const CSS = `
body{max-width:60rem;margin:0 auto;padding:var(--so-space-md) var(--so-space-md) var(--so-space-3xl);background:var(--so-bg);color:var(--so-fg);font-family:var(--so-font);font-size:var(--so-text-body);line-height:var(--so-leading-body);overflow-wrap:anywhere}
h1{font-size:var(--so-text-h1)}h2{font-size:var(--so-text-h2);margin-top:var(--so-space-2xl);border-bottom:1px solid var(--so-line)}
.card{border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-sm);margin:var(--so-space-xs) 0;background:var(--so-surface)}
.sub{color:var(--so-sub);font-size:var(--so-text-caption)}
ul{padding-left:var(--so-space-lg)}
input,select,button,textarea{font:inherit;min-height:44px;padding:var(--so-space-2xs) var(--so-space-xs);margin:var(--so-space-2xs);max-width:100%;box-sizing:border-box;background:var(--so-bg);color:var(--so-fg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm)}
textarea{width:100%;min-height:9rem;font-family:var(--so-mono)}
#output{background:var(--so-surface);border-radius:var(--so-radius-md);padding:var(--so-space-sm);margin-top:var(--so-space-2xl)}
`;

// 画面で動くスクリプト。定義の中身は textContent と value だけに入れる
function client(data) {
  const { F, HOW, def, voc, samples, name } = data;
  const fixes = [];
  const el = (tag, props, ...children) => {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  };
  const byId = (id) => document.getElementById(id);
  const select = (label, options, value) => {
    const s = el('select', { ariaLabel: label }, ...options.map((o) => el('option', { value: o[0], textContent: o[1] })));
    if (value !== undefined) s.value = value;
    return s;
  };
  const input = (placeholder, value) => el('input', { placeholder, ariaLabel: placeholder, value: value || '' });
  const button = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });
  const render = () => {
    byId('count').textContent = '選んだ直し: ' + fixes.length + ' 件';
    byId('list').replaceChildren(...fixes.map((f, i) => el('li', {}, Object.values(f).join(' / ') + ' ', button('取り消す', () => { fixes.splice(i, 1); render(); }))));
    byId('sentence').value = fixes.length ? name + ' を、次のとおりに直して。直し: ' + JSON.stringify(fixes) : '';
  };
  const add = (fix) => { fixes.push(fix); render(); };
  const kinds = voc['資料の種類'].map((k) => [k, k]);
  for (const phase of voc['工程']) {
    const root = byId('phase-' + phase);
    const rows = (def[F.mapping] || {})[phase] || [];
    for (const item of voc['求める情報'][phase]) {
      const row = rows.filter((r) => r['情報'] === item['名前']);
      const docs = row.flatMap((r) => r['資料']);
      const note = row.map((r) => r['備考'] || '').join('');
      const base = { '工程': phase, '情報': item['名前'] };
      const kind = select('資料の種類', kinds);
      const path = input('パス(資料のフォルダから)');
      const heading = input('見出し(任意)');
      const memo = input('備考', note);
      root.append(el('div', { className: 'card' },
        el('strong', { textContent: item['表示の名前'] }),
        el('div', { className: 'sub', textContent: item['名前'] + ': ' + voc['使いみちの文'].find((u) => u['番号'] === item['使いみちの番号'])['文'] }),
        docs.length ? el('ul', {}, ...docs.map((d) => el('li', {}, d['種類'] + ': ' + d['パス'] + (d['見出し'] ? ' # ' + d['見出し'] : '') + ' ',
          button('この資料を消す', () => add(Object.assign({ '直し': '資料を消す' }, base, { '種類': d['種類'], 'パス': d['パス'] }, d['見出し'] ? { '見出し': d['見出し'] } : {}))))))
          : el('div', { textContent: '当てた資料: なし' }),
        el('div', {}, kind, path, heading, button('資料を足す', () => {
          if (!path.value) return path.focus();
          add(Object.assign({ '直し': '資料を足す' }, base, { '種類': kind.value, 'パス': path.value }, heading.value ? { '見出し': heading.value } : {}));
        })),
        el('div', {}, memo, button('備考を書く', () => add(Object.assign({ '直し': '備考を書く' }, base, { '備考': memo.value }))))));
    }
    const rules = byId('rules-' + phase);
    const current = (def[F.rules] || {})[phase] || [];
    if (!voc['決めごと'][phase].length) rules.append(el('p', { textContent: '言葉の一覧に、この工程の決めごとは無い。' }));
    for (const rule of voc['決めごと'][phase]) {
      const now = current.find((r) => r['決めごと'] === rule['名前']);
      const values = rule['選べる値'].map((v) => [v, v === rule['既定'] ? v + '(既定)' : v]);
      if (!rule['選べる値'].includes(rule['既定'])) values.unshift(['', '既定' + (rule['既定'] ? ': ' + rule['既定'] : '')]);
      const value = select(rule['名前'], values, now ? now['値'] : rule['選べる値'].includes(rule['既定']) ? rule['既定'] : '');
      const reason = input('根拠(任意)', now && now['根拠']);
      rules.append(el('div', { className: 'card' }, el('strong', { textContent: rule['名前'] }), el('div', {}, value, reason,
        button('決めを替える', () => add(Object.assign({ '直し': '決めを替える', '工程': phase, '決めごと': rule['名前'], '決め': value.value }, reason.value ? { '根拠': reason.value } : {}))))));
    }
  }
  byId('chat').append(...(def[F.chat] || []).map((c) => el('li', { textContent: c['情報'] + (c['必須'] ? '(必須)' : '(任意)') + (voc.examples[c['情報']] ? ' 例: ' + voc.examples[c['情報']] : '') })));
  byId('samples').append(...samples.map((s) => el('li', { textContent: s })));
  const folders = def[F.folders] || {};
  for (const [k] of kinds) {
    const dir = input('資料のフォルダ', folders[k]);
    byId('folders').append(el('div', { className: 'card' }, el('strong', { textContent: k }),
      el('div', {}, dir,
        button('フォルダを書く', () => { if (!dir.value) return dir.focus(); add({ '直し': 'フォルダを書く', '種類': k, 'フォルダ': dir.value }); }),
        k in folders ? button('種類を消す', () => add({ '直し': '種類を消す', '種類': k })) : null)));
  }
  byId('values').append(...(def[F.values] || []).map((v) => el('li', {}, v['値'] + ': ' + v['決まり方'] + ' ', button('この値を消す', () => add({ '直し': 'パスの中の値を消す', '値': v['値'] })))));
  const newName = input('{名前}');
  const how = select('決まり方', HOW.map((h) => [h, h]));
  byId('add-value').append(newName, how, button('パスの中の値を足す', () => { if (!newName.value) return newName.focus(); add({ '直し': 'パスの中の値を足す', '値': newName.value, '決まり方': how.value }); }));
  byId('copy').onclick = () => {
    const area = byId('sentence');
    if (!area.value) { byId('copied').textContent = '直しを 1 件以上選んでください'; return; }
    const manual = () => {
      area.focus();
      area.select();
      byId('copied').textContent = document.execCommand('copy') ? 'コピーしました' : '選んだ文を、手でコピーしてください';
    };
    if (navigator.clipboard) navigator.clipboard.writeText(area.value).then(() => { byId('copied').textContent = 'コピーしました'; }, manual);
    else manual();
  };
  render();
}

// samples は、チャットに入力する文の例。同じ文を 2 つの JSON に持たないように、言葉の一覧に入れず、呼ぶ側が assets/表示の名前.json から渡す
export function renderScreen(def, voc, samples, fileName) {
  const examples = Object.fromEntries(voc['チャットで渡す情報'].map((c) => [c['情報'], c['例']]));
  const data = { F, HOW, def, voc: { ...voc, examples }, samples, name: fileName };
  const phases = voc['工程'].map((p) => `<h2>${esc(p)}テストが求める情報と、当てた資料</h2>\n<div id="phase-${esc(p)}"></div>\n<h2>${esc(p)}テストの決めごと</h2>\n<div id="rules-${esc(p)}"></div>`).join('\n');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>入力の定義を確かめる ${esc(fileName)}</title>
<style>${asset('skill-output.css')}${CSS}</style>
<script>
${asset('skill-output-theme.js')}</script>
</head>
<body>
<h1>入力の定義を確かめる: ${esc(fileName)}</h1>
<p>この画面は、定義を書き換えません。直しを選んで、できた文をコピーし、チャットに貼ってください。</p>
${phases}
<h2>チャットで渡す情報</h2>
<ul id="chat"></ul>
<p class="sub">チャットに入力する文の例</p>
<ul id="samples"></ul>
<h2>資料のフォルダ</h2>
<p class="sub">相対パスは、入力の定義のファイルがあるフォルダから数える。絶対パスは、そのまま使う。</p>
<div id="folders"></div>
<h2>パスの中の値</h2>
<ul id="values"></ul>
<div id="add-value"></div>
<div id="output">
<strong id="count" aria-live="polite"></strong>
<ul id="list"></ul>
<textarea id="sentence" readonly aria-label="直しの文"></textarea>
<button type="button" id="copy">コピーする</button> <span id="copied" aria-live="polite"></span>
</div>
<script>
(${client.toString()})(${json(data)});
</script>
</body>
</html>
`;
}

// 合否と止まる文は、決まり/実行の確かめ.sql が決める
const judge = (段, 事実) => judgeSync({ rules: path.join(SKILL, 'scripts', '決まり/実行の確かめ.sql'), inputs: { 段: { 値: 段 }, 事実: { 中身: 事実 } } }).問題;
const texts = (段, 事実) => judge(段, 事実).map((p) => p.理由);

// assets の JSON を読み、形に合わないときは、壊れたスキルのまま書かないように中止する
function readAsset(name) {
  const data = JSON.parse(fs.readFileSync(スキル.part(path.join(SKILL, 'assets', `${name}.json`)), 'utf8'));
  const bad = shapeErrors(data, name);
  // 外れの文の中の NUL の字で字が切れないように、hex で渡して、hex の文を受ける
  const [no] = judge('資料の形', { name, 文: bad.map((e) => Buffer.from(e.text, 'utf8').toString('hex')) });
  if (no) throw new Stop(Buffer.from(no.理由, 'hex').toString('utf8'), no.直し方);
  return data;
}

// 隣にシナリオのスキルがあるときだけ、言葉の一覧が古くなっていないかを知らせる
export function staleNote(scenarioDir = path.join(SKILL, '..', 'designing-business-flow-test-scenarios')) {
  if (!fs.existsSync(scenarioDir)) return [];
  const r = judgeSync({ rules: path.join(SKILL, 'scripts', '決まり/言葉の一覧.sql'), inputs: { スキルのフォルダ: { 値: SKILL }, シナリオ: { 値: scenarioDir } } });
  return texts('古さ', { 問題: r.問題, 知らせ: r.知らせ });
}

class Stop extends Error {
  constructor(reason, next, 終了 = 2) { super(reason); this.next = next; this.終了 = 終了; }
}

// 一時ファイルにすべて書けてから、名前を付け替える
function writeAll(files) {
  const temps = files.map(([file, text]) => [`${file}.tmp-${process.pid}`, file, text]);
  try {
    for (const [temp, , text] of temps) fs.writeFileSync(temp, text);
    for (const [temp, file] of temps) fs.renameSync(temp, file);
  } finally {
    for (const [temp] of temps) fs.rmSync(temp, { force: true });
  }
}

// 定義の形の外れの文。使う人が JSON を開かずに直せるように、直し方を、チャットで渡す直しに替える
function defShapeText({ text }) {
  // 外れの文は「<場所>: <起きたこと>。直し方: <直し方>」の形なので、場所と起きたことだけを取り出す
  const [place, what] = text.split('。直し方: ')[0].split(/: (.*)/s);
  return `定義の形: ${place}: ${what}。直し方: ${repairOf(place)}`;
}

// 直しの形の外れの文。形のファイルは直しの種類ごとの形を並べて持ち、Ajv は合わない種類の外れも出すので、その直しの種類の外れだけを選ぶ
const fixShapeTexts = (fixes) => texts('直しの形', { fixes, errors: shapeErrors(fixes, '直し'), kinds: FIXES });

// 結果の報告の文。行がつながらずに見えるように、コードブロックで囲む
export const reportText = ({ code, lines }) => ['```text', ...lines, `実行の終了コード: ${code}`, '```'].join('\n');

export function run(action, defPath, fixText, cwd = process.cwd()) {
  const voc = readAsset('言葉の一覧');
  const labels = readAsset('表示の名前');
  const file = path.resolve(cwd, defPath);
  // Windows の区切りの文字でも、表示するパスの区切りを / にそろえる
  const rel = (p) => path.relative(cwd, p).split(path.sep).join('/') || '.';
  const lines = [`すること: ${action}`, `定義: ${defPath}`, `定義のフォルダ: ${rel(path.dirname(file))}`];
  const fail = (errors) => ({ code: 1, lines: [...lines, `外れ: ${errors.length} 件(何も書いていない)`, ...errors.map((e) => `- ${e}`)] });
  const screen = path.join(path.dirname(file), SCREEN_NAME);
  const before = texts('定義の前', { action, defPath, name: path.basename(file), screen: SCREEN_NAME, exists: fs.existsSync(file) });
  if (before.length) return fail(before);
  let def;
  if (action === '新しく作る') {
    def = createDefinition(voc);
  } else {
    // 先頭の BOM は JSON.parse が受け付けないので、除いて読む
    try { def = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) {
      if (e.code === 'ENOENT') throw new Stop(`定義が無い: ${defPath}`, '定義のパスを確かめて、もう一度依頼する');
      // 誤りの文の中の NUL の字で字が切れないように、hex で渡して、hex の文を受ける
      const [no] = judge('定義の字', { 誤り: Buffer.from(e.message, 'utf8').toString('hex') });
      throw new Stop(Buffer.from(no.理由, 'hex').toString('utf8'), no.直し方, no.終了);
    }
  }
  const errors = [];
  const removed = [];
  if (action === '直す') {
    let fixes;
    try { fixes = JSON.parse(fixText); } catch { fixes = null; }
    const [notList] = judge('直しの字', fixes);
    if (notList) throw new Stop(notList.理由, notList.直し方);
    // 形に合わない直しは、1 件も当てずに止まる
    const badFixes = fixShapeTexts(fixes);
    if (badFixes.length) return fail(badFixes);
    // 欄の値の型が違う定義は、直しを当てる処理が途中で落ちるので、壊れた所を戻す直しだけを先に当て、まだ型が違うときは止める
    const isObject = def !== null && typeof def === 'object' && !Array.isArray(def);
    const repaired = isObject ? repair(def, fixes, voc) : { def, errors: [], removed: [] };
    def = repaired.def;
    removed.push(...repaired.removed);
    if (repaired.errors.length) return fail(repaired.errors);
    const wrongType = texts('型の外れ', { isObject, errors: shapeErrors(def, '入力の定義') });
    if (wrongType.length) return fail(wrongType.map((text) => defShapeText({ text })));
    const applied = applyFixes(def, fixes, voc);
    def = applied.def;
    errors.push(...applied.errors);
  }
  const shape = shapeErrors(def, '入力の定義');
  const checked = validate(def, voc, path.dirname(file));
  checked.notes.push(...staleNote());
  errors.push(...checked.errors);
  // validate が外れを見つけたときは、同じ所を 2 回言わないように、validate が見ない「形にない欄」だけを足す
  errors.push(...texts('欄の外れ', { checked: checked.errors.length, errors: shape }).map((text) => defShapeText({ text })));
  if (errors.length) { const r = fail(errors); r.lines.push(...checked.notes); return r; }
  const writes = [];
  if (action === '直す' || action === '新しく作る') writes.push([file, JSON.stringify(def, null, 2) + '\n']);
  if (action !== '確かめる') writes.push([screen, renderScreen(def, voc, labels['チャットに入力する文の例'], path.basename(file))]);
  // 新しく作る依頼は、ほかの定義の画面かもしれない既存の画面を書き換えてよいとは言っていないので、上書きしない
  const taken = texts('画面', { screen: rel(screen), differs: action === '新しく作る' && fs.existsSync(screen) && fs.readFileSync(screen, 'utf8') !== writes[1][1] });
  if (taken.length) return fail(taken);
  if (action === '新しく作る') fs.mkdirSync(path.dirname(file), { recursive: true });
  const changed = writes.filter(([p, text]) => !fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== text);
  writeAll(changed);
  // 消した中身は、使う人が書き直せるように、全文を出す
  lines.push('外れ: 0 件', ...removed.map((x) => `消した中身: ${x}`), ...checked.notes);
  lines.push(changed.length ? `書いたファイル: ${changed.map(([p]) => rel(p)).join('、')}` : '書いたファイル: なし');
  const same = writes.filter((w) => !changed.includes(w));
  if (same.length) lines.push(`中身が同じで書かなかったファイル: ${same.map(([p]) => rel(p)).join('、')}`);
  return { code: writes.length && !changed.length ? 3 : 0, lines };
}

// リンクを通ったパスで実行しても直接の実行と分かるように、実体のパスで比べる
if (直接か(import.meta.url)) {
  const args = process.argv.slice(2);
  const [action, defPath, , fixFile] = args;
  if (judge('引数', { args, actions: ACTIONS }).length) {
    console.error(止まる文(`引数が、node run.mjs <${ACTIONS.join('|')}> <この定義のファイル> [--fixes <直しのファイル>] の形でないか、「直す」に直しがない`, 'することとこの定義のファイルを添えて、もう一度依頼する'));
    process.exit(2);
  }
  try {
    const result = run(action, defPath, action === '直す' ? fs.readFileSync(fixFile, 'utf8') : '');
    console.log(reportText(result));
    if (result.code === 1) console.error(['外れがあるので、何も書いていない。次の外れのとおりに直す', ...result.lines.filter((l) => l.startsWith('- '))].join('\n'));
    process.exitCode = result.code;
  } catch (e) {
    console.error(reasonLines(e, e.next ?? 'この定義のファイルとフォルダの権限を確かめて、もう一度依頼する'));
    process.exit(e.終了 ?? 2);
  }
}
