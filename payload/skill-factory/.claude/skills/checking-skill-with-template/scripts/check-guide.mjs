#!/usr/bin/env node
// 目的: スキル generating-skill-guide のスクリプト generate-guide.mjs で対象のスキルの guide.html を作り直し、今の guide.html と 1 字も違わないかを確かめる。作り直しでは、対象のスキルの見本を作るコマンドを実行する。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <対象のスキルのフォルダ> の SKILL.md、scripts/、assets/guide/、guide.html。generate-guide.mjs(環境変数 SKILL_GUIDE_GENERATOR が指すファイル、このスキルと同じフォルダの generating-skill-guide、公開の置き場の形の順に探す)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(generate-guide.mjs が見本を作るコマンドの出力を置き、終わる前に消す)。外れた箇所を、雛形の照合の表の行の形で標準出力に出す
// 終了コード: 0 は同じ。1 は guide.html がないか違うか、作り直せないか、generate-guide.mjs が見つからない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const GEN = path.join('generating-skill-guide', 'scripts', 'generate-guide.mjs');

// generate-guide.mjs を、決めた候補の順に探し、見つけたパスか null を返す。
// check-folder-and-references.mjs も、見本を作るコマンドの行を同じ読み方で読むために、この関数を使う。
export function findGuideGenerator(env = process.env) {
  if (env.SKILL_GUIDE_GENERATOR) return fs.existsSync(env.SKILL_GUIDE_GENERATOR) ? env.SKILL_GUIDE_GENERATOR : null;
  const self = fileURLToPath(import.meta.url);
  // このスクリプトは <スキルの置き場>/checking-skill-with-template/scripts/ にある。
  // スキルのフォルダがシンボリックリンクのときに備え、リンクのままのパスと実体のパスの両方で探す。
  const skillsDirs = [...new Set([path.dirname(self), path.dirname(fs.realpathSync(self))].map((d) => path.join(d, '..', '..')))];
  const candidates = skillsDirs.map((d) => path.join(d, GEN));
  // 公開の置き場の形: このスキルが <x>/skill-factory/.claude/skills/ にあり、案内のスキルが <x>/skills/.claude/skills/ にある。
  for (const d of skillsDirs) {
    const abs = path.resolve(d);
    if (path.basename(abs) === 'skills' && path.basename(path.dirname(abs)) === '.claude' && path.basename(path.dirname(path.dirname(abs))) === 'skill-factory') {
      candidates.push(path.join(abs, '..', '..', '..', 'skills', '.claude', 'skills', GEN));
    }
  }
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function main(argv) {
  const F = argv[0];
  if (argv.length !== 1 || !fs.existsSync(F)) {
    console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-guide.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
    return 2;
  }
  const rule = '規約集 skill-writing-rule の規則「guide.html と見本を作るコマンド」';
  const gen = findGuideGenerator();
  if (!gen) {
    console.log(`| guide.html | ${rule} | ${F} | guide.html を確かめられない(案内を作るスクリプトが見つからない)。環境変数 SKILL_GUIDE_GENERATOR に generate-guide.mjs のパスを入れるか、スキル generating-skill-guide を同じフォルダか公開の置き場に入れる |`);
    return 1;
  }
  const dir = path.dirname(F);
  const r = spawnSync(process.execPath, [gen, '--check', dir], { encoding: 'utf8' });
  if (r.status === 0) return 0;
  if (r.status === 1) {
    console.log(`| guide.html | ${rule} | ${path.join(dir, 'guide.html')} | 作り直した guide.html と 1 字も違わない状態でない(ないか、古いか、手で直した)。スキル generating-skill-guide で作り直す |`);
  } else {
    console.log(`| guide.html | ${rule} | ${F} | guide.html を作り直せない(${(r.stderr || '').split('\n')[0]}) |`);
  }
  return 1;
}

// import されたときは関数だけを渡し、実行されたときだけ確かめる。
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
