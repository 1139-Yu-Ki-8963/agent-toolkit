#!/usr/bin/env node
// 目的: 入力の定義を、確かめる、新しく作る、直す、画面を作り直す。定義を書き換えるのは、このスクリプトだけとする
// 引数: <確かめる|新しく作る|直す|画面を作り直す> <この定義のファイル> [--fixes <直しの JSON の配列を持つファイル>](「直す」のときだけ付ける)
// 読むもの: 入力の定義、直しのファイル(「直す」のときだけ)、references の形のファイル、.tools/node_modules の Ajv、assets/言葉の一覧.json、assets/表示の名前.json、assets/skill-output.css、assets/skill-output-theme.js、隣のシナリオのスキルの、情報の項目と決めごとの JSON(assets に無ければ、前の版の置き場の references。スキルがあるときだけ)、資料のフォルダの下のファイルの有無(中身は読まない。相対パスは入力の定義のファイルがあるフォルダから数える)、定義と同じフォルダの「入力の定義を確かめる.html」(あるときだけ、書く中身と比べる)
// 書くもの: 新しく作る、直すは、定義と、定義と同じフォルダの「入力の定義を確かめる.html」。画面を作り直すは、HTML だけ。確かめるは、どちらも書かない。結果の報告(書いたファイルのパスの一覧を含む)を、標準出力に出す。書く途中だけ「<ファイル>.tmp-<pid>」を作り、終わる前に名前を付け替えるか消す
// 終了コード: 0 は通った。1 は外れ(定義と画面を書かない)。2 は中止(引数の誤り、定義か直しが読めない、書けない)。3 は書く先のファイルがすべて同じ中身で書かなかった
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, DEFAULT_SCENARIO, sameWords } from './build-vocabulary.mjs';
import { KEYS, applyFixes, createDefinition, repair, repairOf, validate } from './definition.mjs';
import { ACTIONS, SCREEN_NAME } from './field-names.mjs';
import { renderScreen } from './screen.mjs';
import { reasonLines, shapeErrors } from './shape-errors.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// assets の JSON を読み、形に合わないときは、壊れたスキルのまま書かないように中止する
function readAsset(name) {
  const data = JSON.parse(fs.readFileSync(path.join(SKILL, 'assets', `${name}.json`), 'utf8'));
  const bad = shapeErrors(data, name);
  if (bad.length) throw new Stop(`assets/${name}.json が形に合わない(${bad.map((e) => e.text).join(' / ')})`, 'スキルを入れ直して、もう一度依頼する');
  return data;
}

// 隣にシナリオのスキルがあるときだけ、言葉の一覧が古くなっていないかを知らせる
export function staleNote(voc, labels, scenarioDir = DEFAULT_SCENARIO) {
  if (!fs.existsSync(scenarioDir)) return [];
  let built;
  try { built = build(scenarioDir, labels); }
  catch (e) { return [`確かめていない: 隣のシナリオのスキルの値を読めないので、言葉の一覧と比べていない(${e.message})`]; }
  const { vocabulary, missing } = built;
  if (!missing.length && sameWords(vocabulary, voc)) return [];
  return ['確かめていない: 言葉の一覧が、隣のシナリオのスキルと食い違う。scripts/build-vocabulary.mjs で作り直す'];
}

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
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

// 直しの形の外れの文。形のファイルは直しの種類ごとの形を並べて持ち、Ajv は合わない種類の外れも出すので、その直しの種類の外れだけを選び、何件目の直しのどの欄かを言う
function fixShapeTexts(fixes) {
  const errors = shapeErrors(fixes, '直し');
  if (errors.length && !fixes.length) return ['直しが、1 件以上の JSON の配列でない。直し方: 確認の画面で「直し」を 1 件以上作って貼る'];
  const kinds = Object.keys(KEYS);
  return fixes.flatMap((fix, i) => {
    const own = errors.filter((e) => e.text.startsWith(`/${i}:`) || e.text.startsWith(`/${i}/`));
    if (!own.length) return [];
    const at = `直しの ${i + 1} 件目`;
    const kind = fix?.['直し'];
    if (!kinds.includes(kind)) return [`${at}: 知らない直し「${typeof kind === 'string' ? kind : JSON.stringify(kind)}」。直し方: 次の直しから選ぶ: ${kinds.join('、')}`];
    // 任意の欄の「空か、選べる値か」の外れは、空でないことと、2 つのどちらでもないことを除き、選べる値の外れだけを言う
    const rule = `#/items/oneOf/${kinds.indexOf(kind)}/`;
    return own.filter((e) => e.rule.startsWith(rule) && !e.rule.includes('/anyOf/0/') && e.kind !== 'anyOf').map((e) => {
      const text = e.text.slice(`/${i}/`.length);
      const key = text.split(': ')[0];
      return `${at}の「${kind}」: ${e.choices ? `${key}「${fix[key]}」は選べない。直し方: 次の値から選ぶ: ${e.choices.join('、')}` : text}`;
    });
  });
}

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
  if (path.basename(file) === SCREEN_NAME) return fail([`定義のファイル名に、画面の名前「${SCREEN_NAME}」は使えない。直し方: 別のファイル名で、もう一度依頼する`]);
  let def;
  if (action === '新しく作る') {
    if (fs.existsSync(file)) return fail([`定義がすでにあるので、書き換えない: ${defPath}。直し方: 別のパスで依頼するか、「直す」で依頼する`]);
    def = createDefinition(voc);
  } else {
    // 先頭の BOM は JSON.parse が受け付けないので、除いて読む
    try { def = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { throw new Stop(e.code === 'ENOENT' ? `定義が無い: ${defPath}` : `定義を JSON として読めない: ${e.message}`, e.code === 'ENOENT' ? '定義のパスを確かめて、もう一度依頼する' : '別のパスで「新しく作る」を依頼する'); }
  }
  const errors = [];
  const removed = [];
  if (action === '直す') {
    let fixes;
    try { fixes = JSON.parse(fixText); } catch { fixes = null; }
    if (!Array.isArray(fixes)) throw new Stop('直しがないか、JSON の配列でない', '「直し:」の後ろに JSON の配列を貼って、もう一度依頼する');
    // 形に合わない直しは、1 件も当てずに止まる
    const badFixes = fixShapeTexts(fixes);
    if (badFixes.length) return fail(badFixes);
    // 欄の値の型が違う定義は、直しを当てる処理が途中で落ちるので、壊れた所を戻す直しだけを先に当て、まだ型が違うときは止める
    const isObject = def !== null && typeof def === 'object' && !Array.isArray(def);
    const repaired = isObject ? repair(def, fixes, voc) : { def, errors: [], removed: [] };
    def = repaired.def;
    removed.push(...repaired.removed);
    if (repaired.errors.length) return fail(repaired.errors);
    const wrongType = shapeErrors(def, '入力の定義').filter((e) => isObject && e.kind === 'type');
    if (wrongType.length) return fail(wrongType.map(defShapeText));
    const applied = applyFixes(def, fixes, voc);
    def = applied.def;
    errors.push(...applied.errors);
  }
  const shape = shapeErrors(def, '入力の定義');
  const checked = validate(def, voc, path.dirname(file));
  checked.notes.push(...staleNote(voc, labels));
  errors.push(...checked.errors);
  // validate が外れを見つけたときは、同じ所を 2 回言わないように、validate が見ない「形にない欄」だけを足す
  errors.push(...shape.filter((e) => !checked.errors.length || e.kind === 'additionalProperties').map(defShapeText));
  if (errors.length) { const r = fail(errors); r.lines.push(...checked.notes); return r; }
  const writes = [];
  if (action === '直す' || action === '新しく作る') writes.push([file, JSON.stringify(def, null, 2) + '\n']);
  if (action !== '確かめる') writes.push([screen, renderScreen(def, voc, labels['チャットに入力する文の例'], path.basename(file))]);
  // 新しく作る依頼は、ほかの定義の画面かもしれない既存の画面を書き換えてよいとは言っていないので、上書きしない
  if (action === '新しく作る' && fs.existsSync(screen) && fs.readFileSync(screen, 'utf8') !== writes[1][1]) return fail([`中身の違う確認の画面がすでにあるので、書き換えない: ${rel(screen)}。直し方: この画面を移すか、別のフォルダのパスで、もう一度依頼する`]);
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
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, defPath, flag, fixFile, ...rest] = process.argv.slice(2);
  if (!ACTIONS.includes(action) || !defPath || (action === '直す' ? flag !== '--fixes' || !fixFile || rest.length : flag !== undefined)) {
    console.error(`理由: 引数が、node run.mjs <${ACTIONS.join('|')}> <この定義のファイル> [--fixes <直しのファイル>] の形でないか、「直す」に直しがない\nユーザーが次にすること: することとこの定義のファイルを添えて、もう一度依頼する`);
    process.exit(2);
  }
  try {
    const result = run(action, defPath, action === '直す' ? fs.readFileSync(fixFile, 'utf8') : '');
    console.log(reportText(result));
    if (result.code === 1) console.error(['外れがあるので、何も書いていない。次の外れのとおりに直す', ...result.lines.filter((l) => l.startsWith('- '))].join('\n'));
    process.exitCode = result.code;
  } catch (e) {
    console.error(reasonLines(e, e.next ?? 'この定義のファイルとフォルダの権限を確かめて、もう一度依頼する'));
    process.exit(2);
  }
}
