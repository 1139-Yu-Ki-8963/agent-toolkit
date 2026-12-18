#!/usr/bin/env node
// 目的: AI が決めた結果の JSON(見出しの分け方、流れの候補の目録、シナリオの案、覆うべきものの案)の欄、型、決まった値を確かめ、外れを欄の場所と直し方とともに標準エラーに出す。
// 引数: <種類(見出しの分け方、候補、シナリオ、覆うべきもの のどれか)> "<結果の JSON のパス>" ["<目次のファイルのパス>"](種類が 見出しの分け方 のときだけ目次を渡す)
// 読むもの: 引数の結果の JSON、目次のファイル
// 書くもの: なし(問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
import fs from 'node:fs';

const KINDS = ['見出しの分け方', '候補', 'シナリオ', '覆うべきもの'];
const [kind, file, tocFile] = process.argv.slice(2);
const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
if (!KINDS.includes(kind) || !file || (kind === '見出しの分け方' && !tocFile)) die(2, '引数が、node check-piece.mjs <種類> <結果の JSON のパス> [<目次のファイルのパス>] の形でない', '引数をこの形にそろえて、もう一度実行する(目次は種類が 見出しの分け方 のときだけ渡す)');
let obj;
try { obj = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { die(1, `${file} を JSON として読めない(${e.code || e.message})`, '結果の JSON を書き直してから、もう一度実行する'); }

const errors = [];
const err = (p, m) => errors.push(`${p}: ${m}`);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (o, k, p) => { if (typeof o[k] !== 'string' || o[k].trim() === '') err(`${p}.${k}`, '空でない文字列でない'); };
const oneOf = (o, k, p, list) => { if (!list.includes(o[k])) err(`${p}.${k}`, `${list.join('、')} のどれかでない(値: ${JSON.stringify(o[k])})`); };
const rows = (v, p, min, each) => { if (!Array.isArray(v)) { err(p, '配列でない'); return; } if (v.length < min) err(p, `${min} 件以上が要る`); v.forEach((r, i) => { if (!isObj(r)) err(`${p}[${i}]`, 'オブジェクトでない'); else each(r, `${p}[${i}]`); }); };
const RANGE_RE = /^\d+(-\d+)?$/; // 行の範囲は「<行>」か「<開始行>-<終了行>」の形
const sources = (v, p) => rows(v, p, 1, (o, q) => { str(o, 'ファイル', q); str(o, '見出し', q); if (typeof o['行の範囲'] !== 'string' || !RANGE_RE.test(o['行の範囲'])) err(`${q}.行の範囲`, '「<開始行>-<終了行>」か「<行>」の形でない'); });

if (!isObj(obj)) die(1, '結果の JSON がオブジェクトでない', '結果の JSON をオブジェクトで書き直してから、もう一度実行する');
if (kind === '見出しの分け方') {
  str(obj, '確かめる範囲', '$');
  const toc = [];
  let cur = '';
  for (const line of fs.readFileSync(tocFile, 'utf8').split('\n')) {
    if (line.startsWith('# ')) { cur = line.slice(2).split('\t')[0]; continue; }
    const c = line.split('\t');
    // 目次の行のうち、1 列目が「<開始>-<終了>」の行だけを見出しの行として読み、ファイルの行(「# 」で始まる行)と区別する。
    if (c.length >= 3 && /^\d+-\d+$/.test(c[0])) toc.push(`${cur}\u0000${c[0]}\u0000${c[2]}`);
  }
  const seen = new Set();
  rows(obj['見出しの分け方'], '見出しの分け方', 1, (r, p) => {
    for (const k of ['ファイル', '見出し', '行の範囲', '決め手になった文']) str(r, k, p);
    oneOf(r, '分け方', p, ['範囲', '参照', '決まらない']);
    if (r['分け方'] === '決まらない') err(`${p}.分け方`, '決まらない(範囲か参照かが決まらない見出しがある)');
    const key = `${r['ファイル']}\u0000${r['行の範囲']}\u0000${r['見出し']}`;
    if (!toc.includes(key)) err(`${p}`, '目次にない見出しである(ファイル、行の範囲、見出しを目次の行のとおりに書く)');
    seen.add(key);
  });
  for (const t of toc) if (!seen.has(t)) err('見出しの分け方', `目次の見出しに 1 行がない: ${t.split('\u0000').join(' ')}`);
} else if (kind === '候補') {
  const read = obj['読んだ範囲'];
  if (!isObj(read)) err('読んだ範囲', 'オブジェクトでない');
  else {
    rows(read['ファイル'], '読んだ範囲.ファイル', 1, (r, p) => { str(r, 'テストベースのファイル', p); str(r, '読んだ行の範囲', p); if (!Number.isInteger(r['行の数']) || r['行の数'] < 0) err(`${p}.行の数`, '0 以上の整数でない'); });
    rows(read['候補'], '読んだ範囲.候補', 0, (r, p) => { if (!Number.isInteger(r['番号'])) err(`${p}.番号`, '整数でない'); str(r, '名前', p); sources(r['出典'], `${p}.出典`); oneOf(r, '中身の濃さ', p, ['決まりまで書かれている', '一部だけ', '名前だけ']); oneOf(r, '扱い', p, ['テストケースにした', '読んだが、テストケースにしていない']); });
  }
  if (!Array.isArray(obj['目録'])) err('目録', '配列でない(候補ごとの移るところの一覧と流れを通す並びを書く)');
} else if (kind === 'シナリオ') {
  rows(obj['シナリオ'], 'シナリオ', 0, (r, p) => {
    for (const k of ['名前', '担い手', '始まりの状態', '期待する業務の結果']) str(r, k, p);
    oneOf(r, '種類', p, ['主要', '例外']);
    rows(r['流れ'], `${p}.流れ`, 1, (s, q) => { oneOf(s, '種類', q, ['画面', '処理', '外部']); str(s, '名前', q); str(s, '担い手', q); if (!isObj(s['出典'])) err(`${q}.出典`, 'オブジェクトでない(段 1 件の ファイル、見出し、行の範囲)'); else sources([s['出典']], `${q}.出典`); });
    sources(r['出典'], `${p}.出典`);
    if (!Array.isArray(r['覆う'])) err(`${p}.覆う`, '覆うべきものの key の配列でない');
  });
  rows(obj['仮に決めた点'], '仮に決めた点', 0, (r, p) => { for (const k of ['key', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手']) str(r, k, p); if (typeof r['key'] === 'string' && !r['key'].startsWith('仮-')) err(`${p}.key`, '「仮-<ラベル>」の形でない'); });
} else {
  rows(obj['覆うべきもの'], '覆うべきもの', 0, (r, p) => { str(r, 'key', p); str(r, '確かめるべきもの', p); oneOf(r, '種類', p, ['分かれ道', '例外', '状態の移り変わり', '業務の流れ(主要業務)', '業務の流れ(例外業務)']); });
  rows(obj['足りない箇所'], '足りない箇所', 0, (r, p) => {
    for (const k of ['対象', 'テストベースのどこに書かれていなかったか', '確かめる相手', '場所', 'ファイル', '問題', '直し方の案', '影響']) str(r, k, p);
    oneOf(r, '種類', p, ['欠落', '矛盾', '曖昧']);
    if (typeof r['行'] !== 'string' && !Number.isInteger(r['行'])) err(`${p}.行`, '行の番号か文字列でない');
    for (const k of ['問題', '直し方の案', '影響']) if (typeof r[k] === 'string' && !r[k].endsWith('。')) err(`${p}.${k}`, '末尾が「。」でない');
  });
}
if (errors.length > 0) die(1, `結果の JSON(${kind})に外れが ${errors.length} 件ある\n${errors.join('\n')}`, '外れの行の欄を直してから、もう一度実行する');
process.stdout.write(`問題なし: ${file}\n`);
