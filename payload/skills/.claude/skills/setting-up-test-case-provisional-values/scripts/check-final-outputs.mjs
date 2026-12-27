#!/usr/bin/env node
// 目的: SKILL.md の最終出力の表の、出力の種類が「ファイル」と「フォルダ」の行を、作業フォルダの中身と比べる。
// 引数: "<SKILL.md のパス>" "<作業フォルダ>" "<名前>=<値>"(最終出力の表の見分け方の山かっこの名前ごとに 1 つ)
// 読むもの: <SKILL.md のパス>、<作業フォルダ> の下の、見分け方のパスのフォルダの中身
// 書くもの: なし(合わない行を標準エラーに出す)
// 終了コード: 0 は表のとおり。1 は合わない行がある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [skillPath, workDir, ...pairs] = process.argv.slice(2);
if (!skillPath || !workDir) {
  console.error('引数が足りない。node scripts/check-final-outputs.mjs "<SKILL.md のパス>" "<作業フォルダ>" "<名前>=<値>" の形で実行してください。');
  process.exit(2);
}
const values = new Map();
for (const pair of pairs) {
  const i = pair.indexOf('=');
  if (i < 1) {
    console.error(`引数 ${pair} が「<名前>=<値>」の形でない。形を直して実行してください。`);
    process.exit(2);
  }
  values.set(pair.slice(0, i), pair.slice(i + 1));
}
// Windows の改行(CRLF)で保存した SKILL.md でも、行の末尾に余分な文字を残さないため、2 つの改行の形で分ける
const lines = fs.readFileSync(skillPath, 'utf8').split(/\r?\n/);
const start = lines.findIndex((l) => l.trim() === '### 最終出力');
const rows = [];
for (let i = start + 1; start >= 0 && i < lines.length && !lines[i].startsWith('#'); i++) {
  // 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切り、区切ったあとに `\|` を `|` に戻す。
  const cells = lines[i].split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
  if (cells.length === 4 && (cells[1] === 'ファイル' || cells[1] === 'フォルダ')) rows.push(cells);
}
// 見分け方の「<名前>」を引数の値に替える。値のない名前は、あとで見つけて止まれるように、山かっこのまま残す
const fill = (text) => text.replace(/<([^<>]+)>/g, (m, name) => (values.has(name) ? values.get(name) : m));
const entries = rows.map(([name, kind, how, zeroOk]) => {
  // 見分け方のパスは逆引用符の中に書く決まりなので、説明の文を除いて、逆引用符の中だけを取り出す
  const ticks = [...how.matchAll(/`([^`]+)`/g)].map((m) => fill(m[1]));
  // 逆引用符がない行では、括弧の中の補足の説明をパスに含めないため、括弧の前までをパスとする
  const target = ticks.length > 0 ? ticks[0] : fill(how.split(/[(（]/)[0].trim());
  // 値を渡し忘れた名前を、ファイルがないという誤りと取り違えないため、残った山かっこを先に見つける
  if (/<[^<>]+>/.test(target)) {
    console.error(`最終出力の表の行「${name}」の見分け方 ${target} の山かっこを埋める値がない。その名前の「<名前>=<値>」を引数に追加して実行してください。`);
    process.exit(2);
  }
  const full = path.resolve(workDir, target);
  // ファイル名の「*」だけを、どんな文字の並びにも当たる印とし、「.」などの記号は、そのままの文字として比べる
  const re = new RegExp('^' + path.basename(full).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  const dir = path.dirname(full);
  const found = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)) : [];
  const skipChildren = how.includes('(既にあるファイルと並べて書く)') || how.includes('(別のスキルを動かす作業用のフォルダ)');
  // フォルダの中身の名前と比べられるように、パスの末尾の「/」を除く
  return { name, kind, full, dir, re, zeroOk, found, skipChildren, extra: ticks.slice(1).map((t) => t.replace(/\/$/, '')) };
});
const errors = [];
for (const e of entries) {
  if (e.zeroOk === 'いいえ' && e.found.length === 0) errors.push(`最終出力の表の行「${e.name}」: ${e.full} に当たるものがない。スキルがこのパスに書いたかを確かめてください。`);
  if (e.kind !== 'フォルダ' || e.skipChildren || !fs.existsSync(e.full)) continue;
  for (const child of fs.readdirSync(e.full)) {
    const known = e.extra.includes(child) || entries.some((o) => o !== e && o.dir === e.full && o.re.test(child));
    if (!known) errors.push(`最終出力の表の行「${e.name}」: ${path.join(e.full, child)} が最終出力の表のどの行にも当たらない。表の行を追加するか、スキルがこのファイルを書く手順を直してください。`);
  }
}
for (const message of errors) console.error(message);
process.exit(errors.length > 0 ? 1 : 0);
