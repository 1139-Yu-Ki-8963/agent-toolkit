#!/usr/bin/env node
// 目的: テスト対象のスキルのフォルダの SKILL.md と、references/ と scripts/ の下の全階層のファイル(名前が . で始まるものを除く)を集めて読めるかを確かめ、ファイルの中身から版(sha256 の先頭 12 文字)を作って、版とファイルのパスの一覧を JSON で出す
// 引数: "<テスト対象のスキルのフォルダ>"
// 読むもの: <テスト対象のスキルのフォルダ>/SKILL.md、<テスト対象のスキルのフォルダ>/references/ と scripts/ の下のファイル
// 書くもの: なし(標準出力に JSON {"版", "ファイルの一覧"}。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は版を作れた。1 は SKILL.md がないか読めないか、ほかのファイルに読めないものがある。2 は引数の誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [dirArg] = process.argv.slice(2);
if (!dirArg) {
  console.error('引数が足りない。node scripts/read-target-skill.mjs "<テスト対象のスキルのフォルダ>" の形で実行してください。');
  process.exit(2);
}
const dir = dirArg.replace(/\/+$/, '');
const stop = (reason, todo) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${todo}`);
  process.exit(1);
};

const skillMd = `${dir}/SKILL.md`;
let skillOk = false;
try { fs.readFileSync(skillMd); skillOk = true; } catch { skillOk = false; }
if (!skillOk) stop(`${skillMd} がないか読めない。`, 'テスト対象のスキルのフォルダのパスを確かめてから、もう一度実行する。');

// 名前が .md で終わるフォルダは、ファイルとして集める。ファイルを読むツールで読めないので、読めないファイルになる(テストの前提の状況の「読めない」は、同じ名前のフォルダを置いて作る)
const collect = (rel) => {
  const full = `${dir}/${rel}`;
  let entries;
  try { entries = fs.readdirSync(full, { withFileTypes: true }); } catch { return []; }
  return entries.filter((e) => !e.name.startsWith('.')).flatMap((e) => {
    const r = `${rel}/${e.name}`;
    if (e.isDirectory() && !e.name.endsWith('.md')) return collect(r);
    return [r];
  });
};
const files = ['SKILL.md', ...collect('references'), ...collect('scripts')].map((r) => `${dir}/${r}`);
const bodies = new Map();
const unreadable = [];
for (const f of files) {
  try { bodies.set(f, fs.readFileSync(f)); } catch { unreadable.push(f); }
}
if (unreadable.length > 0) stop(`${unreadable.join('、')} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
// 版は、パスの文字の順に並べたファイルの中身をつないだ sha256 の先頭 12 文字とする
let version;
try {
  const hash = crypto.createHash('sha256');
  for (const f of [...files].sort()) hash.update(bodies.get(f));
  version = hash.digest('hex').slice(0, 12);
} catch { stop('テスト対象のスキルのファイルの版を取れなかった。', 'node が動くかを確かめてから、もう一度実行する。'); }
process.stdout.write(JSON.stringify({ 版: version, ファイルの一覧: files }, null, 2) + '\n');
