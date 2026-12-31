#!/usr/bin/env node
// 目的: シナリオの JSON の見出しの一覧にある全部のファイルの全部の行を、節「トレーサビリティ」の行にする。AI は決まりのある行だけを書き、残りの行は、このスクリプトが、パスワードの字を伏せて読んで、見出し、空の行、決まりを含まない、候補の外に仕分ける
// 引数: <シナリオの JSON のパス> <決まりの行の JSON のパス> <部分の JSON を書くパス>
// 読むもの: 引数の 2 つの JSON と、見出しの一覧のファイル(今のフォルダか、シナリオの JSON の上のフォルダからの相対)
// 書くもの: 部分の JSON(節.トレーサビリティ だけを持つ)。標準出力に「書いた:」の行と、範囲の見出しごとの扱い「候補の外」の行の位置(節「網羅」の × の行の括弧に書く形)
// 終了コード: 0 は書けた。1 は外れがある(標準エラーに 1 件 1 行。何も書かない)。2 は引数の誤り
//   決まりの行の JSON: { "行": [ { "ファイル", "行"(行の番号), "扱い", "決まり"({番号, 文} か null), "挙げた人", "テストケース"(ID の配列), "期待結果の導き方か理由" } ] }
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskLines } from '../../共通/scripts/read-masked.mjs';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const die = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); process.exit(code); };
const args = process.argv.slice(2);
if (args.length !== 3) die(2, '引数が、node make-trace.mjs <シナリオの JSON のパス> <決まりの行の JSON のパス> <部分の JSON を書くパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
const [src, rulesPath, out] = args;
// 止まるかと、止まる文は、決まり/まとめ.sql/トレーサビリティの入力.sql が決める。NUL と片方だけのサロゲートは SQL を通すと別の字になるので、材料にない私用領域の字に替えて渡し、戻す
function judge(name, value) {
  const { 替える, 戻す: restore } = 字を替える(value);
  const sent = 替える(value);
  const r = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/トレーサビリティの入力.sql', import.meta.url)), inputs: { [name]: { 中身: sent } } });
  const [p] = r.問題;
  if (p) die(p.終了, restore(p.理由), restore(p.直し方));
  return r.出す物;
}
const read = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return judge('読めない', { 道: p, 符号: e.code, 文: e.message }); } };
const scenario = read(src);
let headings = (((scenario['節'] || {})['読んだ範囲']) || {})['見出しの分け方'];
const ranges = judge('範囲', { 道: src, 配列: Array.isArray(headings), 行: Array.isArray(headings) ? headings.map((h) => (h === null ? null : { 範囲: Boolean(h['行の範囲']) })) : [] });
// 行の範囲がない行より先に null の行があるときは、欄を読む誤りで止める
if (ranges.空の行[0]) headings.find((h) => h === null)['行の範囲'];
// 置き場の並びは定義の順なので、ファイルの中の行の順にそろえる
const startOf = (h) => Number(String(h['行の範囲']).split('-')[0]);
headings = headings.slice().sort((a, b) => startOf(a) - startOf(b));
const given = read(rulesPath)['行'];
judge('行の欄', { 道: rulesPath, 配列: Array.isArray(given) });

// 決まりを持つ扱い(AI が書く扱いの全部と、外れの条件は 決まり/まとめ.sql/決まりの行の確かめ.sql が持つ)
const RULE = ['決まりを挙げた', '参照の見出しの決まり(候補の外)'];
const NOT_POINTED = '対象の名前も、リンクのつながりもない';
const dirs = [process.cwd()];
for (let d = path.dirname(path.resolve(src)); ; d = path.dirname(d)) { dirs.push(d); if (path.dirname(d) === d) break; }
// 決まりの行の確かめに渡す事実
const seen = [];
const counts = [];
// どれかのシナリオの出典(流れの段の出典を含む)に入る行
const cited = new Map();
for (const s of scenario['シナリオ'] || []) {
  for (const o of [...(s['出典'] || []), ...(s['流れ'] || []).map((n) => n['出典']).filter(Boolean)]) {
    const [a, b = a] = String(o['行の範囲']).split('-').map(Number);
    if (!cited.has(o['ファイル'])) cited.set(o['ファイル'], []);
    cited.get(o['ファイル']).push([a, b]);
  }
}
const isCited = (file, n) => (cited.get(file) || []).some(([a, b]) => n >= a && n <= b);

// 見出しの判定は、決まり/まとめ.sql/置き場の共通.sql と同じで、コードブロックの中の「#」の行は、見出しにしない
function headingLines(lines, levels) {
  const heads = new Map();
  let fence = '';
  lines.forEach((l, i) => {
    const f = l.match(/^(`{3,}|~{3,})/);
    if (f) { fence = fence === f[1][0] ? '' : (fence || f[1][0]); return; }
    if (fence) return;
    const m = l.match(/^(#{1,6})\s+(\S.*?)\s*$/);
    if (m) { heads.set(i + 1, m[2]); levels.set(i + 1, m[1].length); }
  });
  return heads;
}

const rows = [];
const outside = [];
const files = [...new Set(headings.map((h) => h['ファイル']))];
for (const file of files) {
  const found = (path.isAbsolute(file) ? [file] : dirs.map((d) => path.join(d, file))).find((p) => fs.existsSync(p));
  if (!found) die(1, `見出しの一覧のファイル ${file} を読めない`, 'ファイルがあるフォルダでコマンドを実行してから、もう一度実行する');
  const text = fs.readFileSync(found, 'utf8');
  const lines = text === '' ? [] : maskLines(text).lines.slice();
  if (lines.length > 0 && text.endsWith('\n') && lines[lines.length - 1] === '') lines.pop();
  const levels = new Map();
  const heads = headingLines(lines, levels);
  // 行の番号ごとの、その行が入る見出し(見出しの一覧の行。一覧にない見出しの下の行は null)
  const listed = new Map();
  let pre = null;
  // 見出しの一覧の見出しと、ファイルの行が合うかを決める材料
  const matched = [];
  for (const h of headings.filter((x) => x['ファイル'] === file)) {
    if (h['見出し'] === '(見出しの前)') { pre = h; continue; }
    const start = Number(String(h['行の範囲']).split('-')[0]);
    const v = h['見出し'];
    // 字にできない値は null にして、外れになったときだけ、下で字にする誤りを投げる
    let shown = null;
    try { shown = `${v}`; } catch { shown = null; }
    matched.push({ 始め: String(start), 今: heads.get(start) ?? null, 字: typeof v === 'string' ? v : null, 欠け: v === undefined, 表示: shown, 値: v });
    listed.set(start, h);
  }
  const [bad] = judge('見出し', { ファイル: file, 行: matched.map(({ 値, ...m }) => m) }).字にできない;
  if (bad !== undefined) `${matched[bad].値}`;
  const mine = given.map((r, i) => ({ r, i })).filter((x) => x.r['ファイル'] === file);
  // n 行の小見出しを行の範囲の中に持つ、一覧の見出しのうち、いちばん内側のもの
  const holder = (n) => headings.filter((x) => x['ファイル'] === file && (x === pre || (heads.get(startOf(x)) && levels.get(startOf(x)) < levels.get(n)))).filter((x) => {
    const [a, b = a] = String(x['行の範囲']).split('-').map(Number);
    return a <= n && n <= b;
  }).pop() || null;
  let head = pre;
  // 見出しの一覧にない見出し(絞り込みで落ちた見出し)の下の行か
  let unlisted = false;
  for (let n = 1; n <= lines.length; n++) {
    if (heads.has(n)) {
      // 一覧にない小見出しは、一覧の見出しの行の範囲の中にあれば、その置き場の中として扱う
      head = listed.get(n) || holder(n);
      unlisted = !head;
    }
    const line = lines[n - 1];
    const here = mine.filter((x) => x.r['行'] === n);
    const base = { ファイル: file, 開始行: n, 終了行: n, 原文: '', 決まり: null, 挙げた人: '', テストケース: [], 期待結果の導き方か理由: '' };
    const kind = listed.has(n) ? '見出し' : line.trim() === '' ? '空の行' : '';
    for (const { i } of here) seen.push({ 順: i, 種: kind, 一覧外: unlisted, 分け方: head ? head['分け方'] : '', 指されない: head?.['決め手になった文'] === NOT_POINTED, 引かれた: isCited(file, n) });
    if (kind) {
      rows.push({ ...base, 扱い: kind });
      continue;
    }
    if (unlisted && !here.length) { rows.push({ ...base, 扱い: '決まりを含まない', 期待結果の導き方か理由: '見出しの一覧にない見出しの下の行' }); continue; }
    if (!here.length) {
      const unpointed = head && head['分け方'] === '参照' && head['決め手になった文'] === NOT_POINTED;
      rows.push(unpointed
        ? { ...base, 扱い: '候補の外', 期待結果の導き方か理由: '範囲の見出しから指されていない参照の見出しの行' }
        : { ...base, 扱い: '決まりを含まない', 期待結果の導き方か理由: '決まりを持たない行' });
      continue;
    }
    for (const { r } of here) {
      const h = r['扱い'];
      rows.push({
        ...base, 扱い: h,
        原文: h === '決まりを挙げた' ? line : '',
        決まり: RULE.includes(h) ? r['決まり'] || null : null,
        挙げた人: RULE.includes(h) ? r['挙げた人'] || '' : '',
        テストケース: h === '決まりを挙げた' ? r['テストケース'] || [] : [],
        期待結果の導き方か理由: h === '参照の見出しの決まり(候補の外)' ? h : r['期待結果の導き方か理由'] || '',
      });
    }
  }
  counts.push({ 名: file, 行の数: lines.length });
}
const wrong = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/決まりの行の確かめ.sql', import.meta.url)), inputs: { 決まりの行: { 中身: given.map((r) => (typeof r?.['行'] === 'number' && !Number.isFinite(r['行']) ? { ...r, 行: String(r['行']) } : r)) }, ファイル: { 中身: counts }, 見た: { 中身: seen } } }).問題;
if (wrong.length) { process.stderr.write(wrong.map((p) => p.理由).join('\n') + '\n'); process.exit(1); }

// 決まりを持たず、扱いと理由が同じで続く行は、1 行にまとめる
const merged = [];
for (const r of rows) {
  const last = merged[merged.length - 1];
  if (last && !RULE.includes(r['扱い']) && last['ファイル'] === r['ファイル'] && last['扱い'] === r['扱い'] && last['期待結果の導き方か理由'] === r['期待結果の導き方か理由'] && last['終了行'] + 1 === r['開始行']) last['終了行'] = r['終了行'];
  else merged.push({ ...r });
}
// 範囲の見出しごとの「候補の外」の行の位置(決まり/まとめ.sql/工程の範囲.sql が、網羅の × の行の括弧と比べる書き方)
for (const r of merged) {
  if (r['扱い'] !== '候補の外') continue;
  const h = headings.filter((x) => x['ファイル'] === r['ファイル'] && Number(String(x['行の範囲']).split('-')[0]) <= r['開始行']).pop();
  if (h && h['分け方'] === '範囲') outside.push(`候補の外: ${h['見出し']}: ${r['ファイル']}:${r['開始行'] === r['終了行'] ? r['開始行'] : r['開始行'] + '-' + r['終了行']}`);
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ 節: { トレーサビリティ: merged } }, null, 2) + '\n');
process.stdout.write([`書いた: ${out}(トレーサビリティ ${merged.length} 行)`, ...outside].join('\n') + '\n');
