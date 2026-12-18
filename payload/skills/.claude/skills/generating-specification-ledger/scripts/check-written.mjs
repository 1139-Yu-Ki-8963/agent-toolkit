#!/usr/bin/env node
// 目的: 書いた仕様のトレーサビリティのフォルダが、5 つのファイルを持ち、4 つの JSON が形に合い、つながりの両端のキーが仕様のトレーサビリティにあり(指紋は、承認した時点の指紋なので、仕様のトレーサビリティの今の指紋と違ってよい)、つながりごとに(どの出どころでも)その指紋の承認の記録の行があり、上流に無いと承認した記載の指紋が仕様のトレーサビリティと合い、承認の記録が前の回の行を先頭に残したまま追記され、読んだ設計の文書が書き換わっていないかを確かめる
// 引数: "<一時フォルダ>" "<書いた仕様のトレーサビリティのフォルダ>" "<前のフォルダ または なし>"
// 読むもの: <書いた仕様のトレーサビリティのフォルダ>/ の 5 ファイル、references/ のつながりの一覧と check-links.mjs、<一時フォルダ>/文書のハッシュ.json、設計の文書、<前のフォルダ>/承認の記録.json
// 書くもの: なし(外れを標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ。2 は引数の誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { approvalId, checkShape, fail, loadPrevious, readJson } from './ledger-lib.mjs';

if (process.argv.length !== 5) fail('引数が 3 つでない', 'node "<SKILL.md があるフォルダ>/scripts/check-written.mjs" "<一時フォルダ>" "<書いた仕様のトレーサビリティのフォルダ>" "<前のフォルダ>" の形で実行する', 2);
const [tmp, dest, prevDir] = process.argv.slice(2);
const errs = [];
for (const f of ['記載の一覧.json', 'つながり.json', '承認の記録.json', '文書の読み方の設定.json', '仕様のトレーサビリティの報告.html']) if (!fs.existsSync(path.join(dest, f))) errs.push(`${f} がない`);
if (errs.length) fail(errs.join(' / '), '書く step をもう一度実行する', 1);
for (const [s, f] of [['記載の一覧', '記載の一覧.json'], ['つながり', 'つながり.json'], ['承認の記録', '承認の記録.json'], ['文書の読み方の設定', '文書の読み方の設定.json']]) checkShape(s, path.join(dest, f));
const ledger = readJson(path.join(dest, '記載の一覧.json'));
const links = readJson(path.join(dest, 'つながり.json'));
const approvals = readJson(path.join(dest, '承認の記録.json')).承認;
const cur = new Map(ledger.記載.map((e) => [e.キー, e]));
const ids = new Set(approvals.map((a) => a.識別));
// つながりの両端の指紋は、承認した時点の指紋なので、仕様のトレーサビリティの今の指紋と違ってよい。どの出どころのつながりも、その指紋の承認の記録の行を持つ
for (const l of links.つながり) {
  for (const [k, side] of [[l.上流のキー, '上流'], [l.下流のキー, '下流']]) if (!cur.has(k)) errs.push(`つながり ${l.識別} の${side}のキー ${k} が仕様のトレーサビリティにない`);
  if (!ids.has(approvalId('つながり', l.上流のキー, l.下流のキー, l.上流の指紋, l.下流の指紋))) errs.push(`${l.出どころ}のつながり ${l.識別} に、その指紋の承認の記録の行がない`);
}
for (const n of links.下流に無いと承認したもの) if (!ids.has(approvalId('下流に無い', n.上流のキー, null, n.上流の指紋, null))) errs.push(`下流に無いと承認した ${n.上流のキー} に承認の記録の行がない`);
for (const n of links.上流に無いと承認したもの) {
  if (!ids.has(approvalId('上流に無い', null, n.下流のキー, null, n.下流の指紋))) errs.push(`上流に無いと承認した ${n.下流のキー} に承認の記録の行がない`);
  if (cur.has(n.下流のキー) && cur.get(n.下流のキー).中身の指紋 !== n.下流の指紋) errs.push(`上流に無いと承認した ${n.下流のキー} の指紋が仕様のトレーサビリティと違う`);
}
const prev = loadPrevious(prevDir);
if (prev) prev.approvals.承認.forEach((a, i) => { if (JSON.stringify(approvals[i]) !== JSON.stringify(a)) errs.push(`承認の記録の ${i + 1} 行目が前の回と違う(追記だけの決まりに外れる)`); });
// つながりが指すキーが、仕様のトレーサビリティにあるかを、2 本のスキルで同じ中身のつながりの一覧で確かめる
const here = path.dirname(fileURLToPath(import.meta.url));
for (const [list, f] of [['つながり.つながり.json', 'つながり.json']]) {
  const r = spawnSync(process.execPath, [path.join(here, 'check-links.mjs'), path.join(here, '..', 'references', list), path.join(dest, f), dest], { encoding: 'utf8' });
  if (r.status !== 0) errs.push(`${f} のつながりの確かめに外れた(${(r.stderr || '').trim().split('\n').join(' / ')})`);
}
checkShape('文書のハッシュ', path.join(tmp, '文書のハッシュ.json'));
for (const h of readJson(path.join(tmp, '文書のハッシュ.json')).ハッシュ) {
  const p = path.resolve(ledger.基準のフォルダ, h.パス);
  if (!fs.existsSync(p) || crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') !== h.ハッシュ) errs.push(`設計の文書 ${h.パス} が、読んだときと違う(書き換わったか、なくなった)`);
}
if (errs.length) fail(errs.join(' / '), '外れの行を確かめてから、もう一度実行する', 1);
