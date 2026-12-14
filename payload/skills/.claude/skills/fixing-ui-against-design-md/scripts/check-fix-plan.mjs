#!/usr/bin/env node
// 目的: step 3-2 で AI が書いた直しの案の JSON を、形、status と reason の選択肢、直しの組の json があるか、選んだ指摘との件数と番号の食い違いで確かめる(step 3-2)
// 引数: "<一時フォルダのパス>"(直しの案の JSON の形は、references/直し方の決まりと書く形.md の「直しの案の JSON の形」の章が書く)
// 読むもの: <一時フォルダのパス>/直しの案.json、<一時フォルダのパス>/選んだ指摘.json、直しの案の JSON の files の edits が指すファイル(あるかだけ)
// 書くもの: なし(外れた箇所ごとに、箇所と直し方の行を標準エラーに出す。合格のときは標準出力に「合格: 」で始まる 1 行を出す。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は合格。1 は外れた箇所がある。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'check-fix-plan.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-fix-plan.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const tmp = argv[0];
const read = (name) => { const p = path.join(tmp, name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(2, `${p} を読めないか、JSON として読めない。`, 'step 3-1 から、もう一度返事をする。'); } };
const plan = read('直しの案.json');
const sel = read('選んだ指摘.json');

const errors = [];
const ng = (where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
const text = (v) => typeof v === 'string' && v.trim() !== '';
const int = (v) => Number.isInteger(v);
const arr = (o, name) => {
  if (Array.isArray(o?.[name])) return o[name];
  ng(name, `欄「${name}」が配列でない`, `欄「${name}」を配列にする(0 件のときは [])`);
  return [];
};
// unresolved の reason は、この 5 つの閉じた選択肢から選ぶ
const REASONS = ['file が空', 'quote か fix_before が空', '推し量ったファイルを読めない', '推し量ったファイルに前の文も後の文もない', '直す前の文も直した後の文もファイルにない'];

if (!plan || typeof plan !== 'object' || Array.isArray(plan)) stop(1, '直しの案.json がオブジェクトでない。', '「直しの案の JSON の形」の章の形で直しの案.json を書き直してから、もう一度実行する。');
for (const k of ['folder', 'project']) if (!text(plan[k])) ng(k, `欄「${k}」が空でない文字の値でない`, `欄「${k}」に絶対パスを書く`);
const files = arr(plan, 'files'), unresolved = arr(plan, 'unresolved'), skip = arr(plan, 'skip'), noRec = arr(plan, 'no_recommended'), rows = arr(plan, 'skip_rows');

// 番号ごとに、files の fixes と unresolved のどちらに何回入ったかを数える
const placed = new Map();
const put = (n, where) => placed.set(n, [...(placed.get(n) || []), where]);
files.forEach((f, i) => {
  const w = `files[${i}]`;
  if (!text(f?.path)) ng(`${w}.path`, 'path が空でない文字の値でない', '直すファイルの絶対パスを書く');
  if (typeof f?.file !== 'string') ng(`${w}.file`, 'file が文字の値でない', '指摘の file の値を写す');
  if (typeof f?.guessed !== 'boolean') ng(`${w}.guessed`, 'guessed が true か false でない', '要素の file_guessed が true なら true、ほかは false にする');
  if (!['書く', '変更なし'].includes(f?.status)) ng(`${w}.status`, `status「${f?.status}」が「書く」か「変更なし」でない`, 'apply-fixes.js の出力の edits の status から決める');
  if (!text(f?.edits)) ng(`${w}.edits`, 'edits が空でない文字の値でない', '直しの組の json のパスを書く');
  else if (!fs.existsSync(f.edits)) ng(`${w}.edits`, `直しの組の json ${f.edits} がない`, '直しの組の json を書いたパスを書く');
  const fixes = Array.isArray(f?.fixes) ? f.fixes : (ng(`${w}.fixes`, 'fixes が配列でない', '直す指摘ごとの {number, line, change} の配列にする'), []);
  if (Array.isArray(f?.fixes) && fixes.length === 0) ng(`${w}.fixes`, 'fixes が 0 件', '直しの組が 0 件になったファイルは files に入れない');
  fixes.forEach((x, j) => {
    if (!int(x?.number)) ng(`${w}.fixes[${j}].number`, 'number が整数でない', '指摘の番号を書く');
    else put(x.number, 'files');
    if (!int(x?.line) || x.line < 0) ng(`${w}.fixes[${j}].line`, 'line が 0 以上の整数でない', 'edits の line_after(変更なしの組は要素の line)を書く');
    if (!text(x?.change)) ng(`${w}.fixes[${j}].change`, 'change が空でない文字の値でない', '変えたことを書く');
  });
});
unresolved.forEach((u, i) => {
  const w = `unresolved[${i}]`;
  if (!int(u?.number)) ng(`${w}.number`, 'number が整数でない', '指摘の番号を書く');
  else put(u.number, 'unresolved');
  if (!REASONS.includes(u?.reason)) ng(`${w}.reason`, `reason「${u?.reason}」が決めた 5 つのどれでもない`, `reason を ${REASONS.map((r) => `「${r}」`).join('、')} のどれかにする`);
  for (const k of ['url', 'where', 'guessed_file']) if (typeof u?.[k] !== 'string') ng(`${w}.${k}`, `${k} が文字の値でない`, `${k} を書く`);
  if (!Array.isArray(u?.width)) ng(`${w}.width`, 'width が配列でない', '要素の width を写す');
});
skip.forEach((n, i) => { if (!int(n)) ng(`skip[${i}]`, 'skip の要素が整数でない', '直さない指摘の番号を書く'); });
noRec.forEach((n, i) => { if (!int(n)) ng(`no_recommended[${i}]`, 'no_recommended の要素が整数でない', '勧める案がなく案 1 にした番号を書く'); });
rows.forEach((r, i) => {
  const w = `skip_rows[${i}]`;
  if (!int(r?.number) || !skip.includes(r.number)) ng(`${w}.number`, 'number が skip の番号でない', '直さない指摘の番号を書く');
  for (const k of ['quote', 'viewpoint', 'reason']) if (!text(r?.[k])) ng(`${w}.${k}`, `${k} が空でない文字の値でない`, `${k} を書く`);
  if (typeof r?.exists !== 'boolean') ng(`${w}.exists`, 'exists が true か false でない', '直さないと決めた箇所の一覧の中身に、引用と規則の観点が同じ行があれば true にする');
});

// 選んだ指摘との食い違いを見る
const selFix = Array.isArray(sel?.fix) ? sel.fix : [];
const selSkip = Array.isArray(sel?.skip) ? sel.skip.map((s) => s?.number) : [];
const selNoRec = Array.isArray(sel?.no_recommended) ? sel.no_recommended : [];
for (const n of selFix) {
  const at = placed.get(n) || [];
  if (at.length !== 1) ng(`番号 ${n}`, `選んだ指摘の直す番号が、files の fixes と unresolved に ${at.length} 回ある`, '直す番号を、files の fixes か unresolved のどちらか 1 つに 1 回だけ入れる');
}
for (const n of placed.keys()) if (!selFix.includes(n)) ng(`番号 ${n}`, '選んだ指摘の直す番号にない番号が、files の fixes か unresolved にある', '選んだ指摘の直す番号だけを入れる');
// skip は、related_rules を持つ指摘で同じ番号を 2 回以上持つことがあるので、番号の集まりで比べる
const same = (a, b) => JSON.stringify([...new Set(a)].sort((x, y) => x - y)) === JSON.stringify([...new Set(b)].sort((x, y) => x - y));
if (!same(skip, selSkip)) ng('skip', `skip(${skip.join('、') || 'なし'})が、選んだ指摘の直さない番号(${selSkip.join('、') || 'なし'})と違う`, 'skip を、選んだ指摘の直さない番号にする');
if (!same(noRec, selNoRec)) ng('no_recommended', `no_recommended(${noRec.join('、') || 'なし'})が、選んだ指摘の no_recommended(${selNoRec.join('、') || 'なし'})と違う`, 'no_recommended を、選んだ指摘の no_recommended にする');
for (const n of selSkip) if (!rows.some((r) => r?.number === n)) ng(`skip_rows`, `直さない番号 ${n} の行がない`, '直さない指摘ごとに、番号、引用、規則の観点、理由、既にあるかの行を入れる');

if (errors.length) {
  for (const e of errors) console.error(e);
  stop(1, `直しの案.json が確かめに合わない(${errors.length} 件)。`, '標準エラーの行が指す箇所を、選んだ指摘と「直しの案の JSON の形」の章で確かめ、直しの案.json を書き直してから、もう一度実行する。');
}
console.log(`合格: 画面のファイル ${files.length} 件、直す指摘 ${selFix.length} 件(決められない ${unresolved.length} 件)、直さない指摘 ${skip.length} 件`);
