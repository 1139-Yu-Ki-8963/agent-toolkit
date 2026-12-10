#!/usr/bin/env node
// 目的: このスキルと同じフォルダにあるスキル generating-skill-guide のスクリプトで guide.html を作り直し、対象のスキルの guide.html と 1 字も違わないかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <対象のスキルのフォルダ> の SKILL.md、scripts/、assets/guide/、guide.html。このスキルと同じフォルダの generating-skill-guide/scripts/generate-guide.mjs
// 書くもの: なし(作り直しは generate-guide.mjs が中身を比べるだけで行う。外れた箇所を、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は同じ。1 は guide.html がないか違うか、作り直せない。2 は引数の誤りか、generate-guide.mjs がない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const F = process.argv[2];
if (process.argv.length !== 3 || !fs.existsSync(F)) {
  console.error(`使い方: node ${process.argv[1]} "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。`);
  process.exit(2);
}
// このスクリプトは <スキルの置き場>/checking-skill-with-template/scripts/ にあるので、2 つ上がスキルを並べて置くフォルダになる。
// スキルのフォルダがシンボリックリンクのときに備え、リンクのままのパスと実体のパスの両方で探す。
const self = fileURLToPath(import.meta.url);
const gen = [path.dirname(self), path.dirname(fs.realpathSync(self))]
  .map((d) => path.join(d, '..', '..', 'generating-skill-guide', 'scripts', 'generate-guide.mjs'))
  .find((p) => fs.existsSync(p));
if (!gen) {
  console.error('generating-skill-guide/scripts/generate-guide.mjs が、このスキルと同じフォルダにない。スキル generating-skill-guide を checking-skill-with-template と同じフォルダに入れてから、もう一度実行してください。');
  process.exit(2);
}
const dir = path.dirname(F);
const r = spawnSync(process.execPath, [gen, '--check', dir], { encoding: 'utf8' });
if (r.status === 0) process.exit(0);
const rule = '規約集 skill-writing-rule の規則「guide.html と見本を作るコマンド」';
if (r.status === 1) {
  console.log(`| guide.html | ${rule} | ${path.join(dir, 'guide.html')} | 作り直した guide.html と 1 字も違わない状態でない(ないか、古いか、手で直した)。スキル generating-skill-guide で作り直す |`);
} else {
  console.log(`| guide.html | ${rule} | ${F} | guide.html を作り直せない(${(r.stderr || '').split('\n')[0]}) |`);
}
process.exit(1);
