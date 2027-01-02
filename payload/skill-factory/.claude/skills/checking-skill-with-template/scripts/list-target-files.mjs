#!/usr/bin/env node
// 目的: 対象のスキルのフォルダの下の、突き合わせの対象のファイルのパスを、1 行に 1 つ、文字の順に並べて出す。名前が . で始まるファイルとフォルダ、直下の作業のフォルダの成果物(tests/、構成の案.md、依頼の一覧.md)、scripts/tests/ の下のテストの見本のフォルダを外す。
// 引数: "<対象のスキルのフォルダ>"
// 読むもの: <対象のスキルのフォルダ> の下のファイルとフォルダの一覧
// 書くもの: なし(ファイルのパスを標準出力に出す)
// 終了コード: 0 は出せた。2 は引数の誤りか、フォルダを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 作業のフォルダ(output/<開始日時>/)の中のスキルのフォルダだけが直下に持てる、段階のスキルの成果物(規約集 skill-writing-rule の木の図)。
// check-folder-and-references.mjs も、この一覧を使う。
export const WORK_ARTIFACTS = ['tests', '構成の案.md', '依頼の一覧.md'];

const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 突き合わせの対象のファイルの絶対パスを、文字の順に並べた配列で返す。
export function listTargetFiles(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const name of fs.readdirSync(d).sort(byCode)) {
      if (name.startsWith('.')) continue;
      const r = rel ? `${rel}/${name}` : name;
      const full = path.join(d, name);
      const isDir = fs.statSync(full).isDirectory();
      if (!rel && WORK_ARTIFACTS.includes(name)) continue;
      // scripts/tests/ の下のフォルダは、テストが入力に使う見本で、突き合わせの対象の外とする。
      if (isDir && rel === 'scripts/tests') continue;
      if (isDir) walk(full, r);
      else out.push(full);
    }
  };
  walk(dir, '');
  return out;
}

function main(argv) {
  const D = argv[0];
  if (argv.length !== 1 || !fs.existsSync(D) || !fs.statSync(D).isDirectory()) {
    console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/list-target-files.mjs" "<対象のスキルのフォルダ>"。対象のスキルのフォルダのパスを確かめてください。');
    return 2;
  }
  try {
    for (const f of listTargetFiles(D)) console.log(f);
  } catch (e) {
    console.error(`${D} の下を読めない(${e.code || e.message})。フォルダの権限を確かめてください。`);
    return 2;
  }
  return 0;
}

// import されたときは関数と一覧だけを渡し、実行されたときだけ一覧を出す。
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
