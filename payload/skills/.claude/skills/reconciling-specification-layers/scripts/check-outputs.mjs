#!/usr/bin/env node
// 目的: 書いた結果のフォルダの 検査の結果.json と 検査の指摘.sarif.json を形のファイルで確かめ、件数、合否、SARIF の件数、指摘の識別が食い違わないかと、今の文書にある記載の指摘の引用が文書のその行にあるかを check-links.mjs で確かめ、検査の報告.html が外のファイルを読まない 1 ファイルかを確かめる
// 引数: "<結果のフォルダ>"
// 読むもの: 結果のフォルダの 検査の結果.json、検査の指摘.sarif.json、検査の報告.html、結果が指す仕様のトレーサビリティのフォルダの 文書の読み方の設定.json と設計の文書と、references/ の形のファイルとつながりの一覧
// 書くもの: なし(引用の確かめのために、環境変数 TMPDIR の下に一時フォルダを作り、終わる前に消す)
// 終了コード: 0 は合う。1 は外れ。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { run as runLinks } from './check-links.mjs';
import { fail, readJson, shapeCheck, KINDS, SKILL_DIR } from './ledger-common.mjs';

const [dir] = process.argv.slice(2);
if (process.argv.length !== 3 || !dir) fail('引数が足りない', 'node scripts/check-outputs.mjs "<結果のフォルダ>" の形で実行する', 2);
const names = ['検査の結果.json', '検査の指摘.sarif.json', '検査の報告.html'];
for (const n of names) if (!fs.existsSync(path.join(dir, n))) fail(`結果のフォルダに ${n} がない`, '検査の結果を書く step からもう一度実行する');
shapeCheck('検査の結果', path.join(dir, names[0]));
shapeCheck('検査の指摘.sarif', path.join(dir, names[1]));
const result = readJson(path.join(dir, names[0]));
const sarif = readJson(path.join(dir, names[1]));
const problems = [];
const total = KINDS.reduce((n, k) => n + result.件数[k], 0);
for (const k of KINDS) if (result.指摘.filter((f) => f.種類 === k).length !== result.件数[k]) problems.push(`件数の ${k} が指摘の一覧と合わない`);
if ((total === 0) !== (result.合否 === '合格')) problems.push('合否が件数の合計と合わない');
if (sarif.runs[0].results.length !== result.指摘.length) problems.push('SARIF の指摘の件数が検査の結果と合わない');
// 種類が「変わったかもしれない見出し」の指摘は、見出しの道筋、古いキー、新しいキー、つながっていた相手のキーを持ち、古いキーと新しいキーが 1 件以上ある(形のファイルは、欄の有無を条件にした必須を持てないので、ここで確かめる)
for (const f of result.指摘.filter((x) => x.種類 === '変わったかもしれない見出し')) {
  if (typeof f.見出しの道筋 !== 'string' || !Array.isArray(f.古いキー) || !Array.isArray(f.新しいキー) || !Array.isArray(f.つながっていた相手のキー)) problems.push(`変わったかもしれない見出しの指摘 ${f.番号} が、見出しの道筋、古いキー、新しいキー、つながっていた相手のキーを持たない`);
  else if (f.古いキー.length === 0 || f.新しいキー.length === 0) problems.push(`変わったかもしれない見出しの指摘 ${f.番号} の古いキーか新しいキーが 0 件である`);
}
// 同じ記載に 2 つ以上の指摘があると指紋が重なるので、指摘を区別するのは識別とする
if (new Set(result.指摘.map((f) => f.識別)).size !== result.指摘.length) problems.push('識別が重なる指摘がある');
const fps = new Set(result.指摘.map((f) => f.指紋));
for (const r of sarif.runs[0].results) if (!fps.has(r.partialFingerprints['fileQuote/v1'])) problems.push('SARIF の指紋が検査の結果にない');
// 今の文書にある記載の指摘は、引用が文書のその行にあるかを、つながりの一覧に沿って確かめる(消えた記載の指摘は、仕様のトレーサビリティの中身を引用にするので対象にしない)
const config = readJson(path.join(result.仕様のトレーサビリティのフォルダ, '文書の読み方の設定.json'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-outputs-'));
try {
  const live = path.join(tmp, '今の文書にある指摘.json');
  fs.writeFileSync(live, JSON.stringify({ 指摘: result.指摘.filter((f) => f.今の文書にある) }));
  problems.push(...runLinks(path.join(SKILL_DIR, 'references', '検査の結果.つながり.json'), live, path.resolve(config.基準のフォルダ)).lines);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
const html = fs.readFileSync(path.join(dir, names[2]), 'utf8');
if (!html.includes(result.合否)) problems.push('検査の報告.html に合否がない');
// 外のファイルを読む指定(src、link、url()、http の参照)を持たない
if (/<script[^>]*\ssrc=|<link\b|url\(|(?:src|href)=["']https?:/i.test(html)) problems.push('検査の報告.html が外のファイルを読む');
if (problems.length) fail(`書いた結果が食い違う(${problems.join(' / ')})`, '検査の結果を書く step からもう一度実行する');
