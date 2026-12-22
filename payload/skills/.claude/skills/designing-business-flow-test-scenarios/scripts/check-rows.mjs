#!/usr/bin/env node
// 目的: AI が分類を付けた行の表が、下書きの行を 1 つも消さず、原文を変えず、どの行も分類を持ち、分類ごとの欄を埋めていることを確かめる。足した行は、下書きの行のリンク先の行と同じであることを確かめる。実行のたびに、結果を記録のファイルへ追記する。
// 引数: "<一時フォルダのパス>" "<部分の番号>"
// 読むもの: <一時フォルダのパス>/束-<部分の番号>-行の下書き.json、束-<部分の番号>-行の表.json、足した行のファイル、references/行の表の決まり.json
// 書くもの: 記録のファイル(環境変数 SKILL_ROW_CHECK_LOG のパス。ないときは <スキルのフォルダ>/.tools/行の表の確かめの記録.jsonl)への追記。外れは標準エラーに 1 件 1 行で出す
// 終了コード: 0 は合う。1 は外れがあるか、ファイルを読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskLines } from './read-masked.mjs';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [dir, nStr] = process.argv.slice(2);
if (process.argv.length !== 4 || !dir || !/^\d+$/.test(nStr)) die(2, '引数が、node check-rows.mjs <一時フォルダのパス> <部分の番号> の形でない', '引数をこの形にそろえて、もう一度実行する');
const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLASSES = JSON.parse(fs.readFileSync(path.join(skill, 'references', '行の表の決まり.json'), 'utf8'))['分類'];
const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) { return die(1, `${name} を JSON として読めない(${e.code || e.message})`, 'ファイルを書いてから、もう一度実行する'); } };
const draft = read(`束-${nStr}-行の下書き.json`);
const table = read(`束-${nStr}-行の表.json`);

const errors = [];
const id = (r) => `${r['ファイル']}:${r['行番号']}`;
const err = (where, what, fix) => errors.push(`${where}: ${what}。直し方: ${fix}`);
const filled = (v) => typeof v === 'string' && v.trim() !== '';
const rows = Array.isArray(table['行']) ? table['行'] : [];
if (!Array.isArray(table['行'])) err('行', '配列がない', '欄 行 に、行の表を配列で書く');
const byId = new Map();
for (const r of rows) {
  r['ファイル'] = path.normalize(String(r['ファイル']));
  if (byId.has(id(r))) err(id(r), '同じ行が 2 回ある', '1 行にまとめ、分類を並べる');
  byId.set(id(r), r);
}

const draftIds = new Set(draft['行'].map(id));
for (const d of draft['行']) {
  const r = byId.get(id(d));
  if (!r) err(id(d), '下書きの行が消えている', '下書きの行を、そのまま表に戻す');
  else if (r['原文'] !== d['原文']) err(id(d), '原文が下書きと違う', `原文を「${d['原文']}」に戻す`);
}

// 下書きの行のリンク先(1 段)。足した行は、このファイルの行だけにする
// リンクの形は 2 つ: [名](相対パス#見出し) と、[名]({{< relref "/パス#見出し" >}})(絶対パスは、行のあるファイルから上のフォルダを順にたどり、パスの後ろの部分と同じ名前の .md か _index.md を探して解く)
const linked = new Set();
const resolveRelref = (from, target) => {
  const segs = target.replace(/^\/+/, '').replace(/\/+$/, '').split('/').filter(Boolean);
  for (let dir = path.dirname(from); ; dir = path.dirname(dir)) {
    for (let k = 0; k < segs.length; k += 1) {
      const rest = segs.slice(k).join('/');
      for (const cand of [`${rest}.md`, `${rest}/_index.md`, `${rest}/index.md`]) {
        const f = path.normalize(path.join(dir, cand));
        if (fs.existsSync(f)) return f;
      }
    }
    if (path.dirname(dir) === dir) return null;
  }
};
for (const d of draft['行']) {
  for (const m of d['原文'].matchAll(/\[[^\]]*\]\(\s*(?:\{\{<?\s*(?:rel)?ref\s+"([^"]+)"\s*>?\}\}|<?([^)>#\s]*)[^)]*)\)/g)) {
    if (m[1] !== undefined) {
      const f = resolveRelref(d['ファイル'], m[1].split('#')[0]);
      if (f) linked.add(f);
      else if (m[1].startsWith('#')) linked.add(path.normalize(d['ファイル']));
      continue;
    }
    if (!m[2] || /^[a-z][a-z0-9+.-]*:/i.test(m[2])) continue;
    let target = m[2];
    try { target = decodeURI(target); } catch { /* 復号できない字は、そのまま使う */ }
    linked.add(path.normalize(path.join(path.dirname(d['ファイル']), target)));
  }
  // 同じファイルの中の見出しへのリンク(#…)は、そのファイルを足す先にする
  if (/\]\(#/.test(d['原文'])) linked.add(path.normalize(d['ファイル']));
}
const cache = new Map();
const linesOf = (file) => {
  if (!cache.has(file)) {
    let lines = null;
    try { lines = maskLines(fs.readFileSync(file, 'utf8')).lines; } catch { lines = null; }
    cache.set(file, lines);
  }
  return cache.get(file);
};
for (const r of rows) {
  if (draftIds.has(id(r))) continue;
  if (r['足した'] !== true) { err(id(r), '下書きにない行で、足した印がない', 'リンク先から足した行には "足した": true を書き、ほかの行は消す'); continue; }
  if (!linked.has(path.normalize(String(r['ファイル'])))) { err(id(r), '下書きの行のリンク先にないファイルの行を足している', '下書きの行のリンク先(1 段)の行だけを足す'); continue; }
  const lines = linesOf(r['ファイル']);
  if (!lines || !filled(r['原文']) || lines[r['行番号'] - 1]?.trimEnd() !== r['原文']) err(id(r), '原文が、ファイルのその行と違う', 'ファイルの行を、行番号と 1 字も変えずに写す');
}

const need = {
  条件: ['名前', '結果の名前'],
  結果: ['名前'],
  渡すもの: ['名前', '渡す先'],
  承認の経路: ['名前'],
  外部連携: ['名前'],
  どれでもない: ['理由'],
};
for (const r of rows) {
  const where = id(r);
  const cls = Array.isArray(r['分類']) ? r['分類'] : [];
  if (cls.length === 0) { err(where, '分類がない', `分類に ${CLASSES.join('、')} のどれかを 1 つ以上並べる`); continue; }
  if (cls.includes('どれでもない') && cls.length > 1) err(where, '「どれでもない」とほかの分類が並んでいる', 'どちらかにする');
  for (const c of cls) {
    if (!CLASSES.includes(c)) { err(where, `分類「${c}」は決まった分類にない`, `${CLASSES.join('、')} のどれかにする`); continue; }
    const items = [].concat(r[c] ?? []);
    if (items.length === 0) { err(where, `分類「${c}」の欄がない`, `欄 ${c} に、${need[c].join('、')} などを書く`); continue; }
    for (const v of items) {
      for (const k of need[c]) if (!filled(v?.[k])) err(where, `欄 ${c} の ${k} が空`, `${k} を書く`);
      if (c !== '条件') continue;
      if (!Array.isArray(v?.['値']) || v['値'].length < 2 || !v['値'].every(filled) || new Set(v['値']).size !== v['値'].length) err(where, '欄 条件 の 値 が 2 つ未満か、空か、重なっている', '取る値を、当てはまらないときの値も入れて、配列で書く');
      const rel = v?.['関係'];
      if (rel !== '書いていない') {
        // 相手の行は、別の束や前の回の行のこともあるので、資料のファイルのその行で確かめる
        const [, file, no] = String(rel?.['行']).match(/^(.+):(\d+)$/) || [];
        const other = file ? linesOf(file)?.[Number(no) - 1] : undefined;
        if (String(rel?.['行']) === where || !other || !filled(rel?.['抜粋']) || !other.includes(rel['抜粋'])) err(where, '欄 条件 の 関係 が、相手の行と原文の抜粋を持たない', '"書いていない" か、{"行": "ファイル名:行番号", "抜粋": "相手の原文の一部"} を書く');
      }
    }
  }
}

const log = process.env.SKILL_ROW_CHECK_LOG || path.join(skill, '.tools', '行の表の確かめの記録.jsonl');
try {
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.appendFileSync(log, JSON.stringify({ 日時: new Date().toISOString(), 一時フォルダ: dir, 部分の番号: Number(nStr), 行の件数: rows.length, 外れ: errors }) + '\n');
} catch (e) {
  die(1, `記録のファイル ${log} に追記できない(${e.code || e.message})`, '記録のファイルを置くフォルダに書けるかを確かめてから、もう一度実行する');
}
if (errors.length > 0) { process.stderr.write(errors.join('\n') + '\n'); process.exit(1); }
process.stdout.write(`行の表の確かめに合った(${rows.length} 行)。\n`);
