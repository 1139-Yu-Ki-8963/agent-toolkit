#!/usr/bin/env node
// 目的: 書く先のフォルダ(最初の突き合わせでは結果のフォルダ、調べ直しでは結果のフォルダの下の 調べ直し-<回>/)を作り、結果のフォルダの直下に中身が `*` の .gitignore を置く(結果のフォルダがリポジトリの中にあっても、git status に出ないようにする)。前の版のこのスキルがツールのフォルダに作った npm のキャッシュ .npm-cache があれば、消す
// 引数: "<書く先のフォルダ>" "<結果のフォルダ>"
// 読むもの: <結果のフォルダ>/.gitignore があるか
// 書くもの: <書く先のフォルダ>、<結果のフォルダ>/.gitignore(ないときだけ)。スキルのフォルダの .tools/.npm-cache(あるときに消す)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は作った。1 は作れない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [write, results, ...rest] = process.argv.slice(2);
const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
if (!write || !results || rest.length > 0) stop(2, '書く先のフォルダと結果のフォルダを 1 つずつ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/make-result-folder.mjs" "<書く先のフォルダ>" "<結果のフォルダ>" の形で、もう一度実行する。');
try {
  // 前の版の手順は npm のキャッシュをツールのフォルダに置いた。残ると、最後の step の最終出力の確かめが、表にないファイルとして止めるので、先に消す
  fs.rmSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.tools', '.npm-cache'), { recursive: true, force: true });
  fs.mkdirSync(write, { recursive: true });
  const g = path.join(results, '.gitignore');
  if (!fs.existsSync(g)) fs.writeFileSync(g, '*\n');
} catch (e) {
  stop(1, `書く先のフォルダ ${write} か、.gitignore を作れない(${String(e.message).split('\n')[0]})。`, 'フォルダの権限を確かめてから、もう一度依頼する。');
}
console.log(`作った: ${write}`);
