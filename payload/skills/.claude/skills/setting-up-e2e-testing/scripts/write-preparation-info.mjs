#!/usr/bin/env node
// 目的: 準備情報の下書きを、今の 準備情報.json と 準備情報.html と比べ、この実行の前からあり中身が違うファイルがあるときは書かずに止め、ほかのときは、違うか、ないファイルだけを書き(準備情報.json は下書きの写し、準備情報.html は build-preparation-info.mjs で作る)、実行の種類で行き先を分ける。
// 引数: [--overwrite] [--written "<この実行で書いたパス>"]... "<準備情報の下書きの JSON>" "<e2e のフォルダ>" <工程>(工程が「土台」のときは土台の実行)
// 読むもの: <準備情報の下書きの JSON>、<e2e のフォルダ>/info/準備情報.json、<e2e のフォルダ>/reports/準備情報.html(build-preparation-info.mjs が読む)
// 書くもの: <e2e のフォルダ>/info/準備情報.json、<e2e のフォルダ>/reports/準備情報.html。標準出力に {"results": [{"path", "state"}]} の JSON(state は「同じ」か「この実行で書いた」)。上書きするファイルがあるときは、標準出力に「上書きするパス: <パス>」の行
// 終了コード: 0 は書いたか、同じだった(md ありの実行)。3 は書いたか、同じだった(土台の実行)。4 は、この実行の前からあり中身が違うファイルがあり、--overwrite も --written もないので書かなかった。2 は呼び出しの誤りか、比べられないか、書けない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const builder = path.join(here, 'build-preparation-info.mjs');
const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const args = process.argv.slice(2);
let overwrite = false;
const written = [];
const rest = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--overwrite') overwrite = true;
  else if (args[i] === '--written' && args[i + 1]) written.push(path.resolve(args[++i]));
  else rest.push(args[i]);
}
const [draft, e2eArg, step, ...extra] = rest;
if (!draft || !e2eArg || !step || extra.length > 0) {
  stop('write-preparation-info.mjs の引数が違う', 'node write-preparation-info.mjs [--overwrite] [--written "<パス>"]... "<準備情報の下書きの JSON>" "<e2e のフォルダ>" <工程> の形で実行し直す。');
}
const e2e = path.resolve(e2eArg);
const cmp = spawnSync(process.execPath, [builder, '--compare', '--from', draft, e2e], { encoding: 'utf8' });
if (cmp.status !== 0) {
  const first = (cmp.stderr || '').split('\n').find((l) => l !== '') ?? '出力なし';
  stop(`準備情報と E2E テスト準備情報を今の中身と比べられない(${first})。`, 'スキルのフォルダに scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。');
}
// 比べた結果の行は「同じ: <パス>」の形なので、頭の語とパスに分ける
const compared = cmp.stdout.split('\n').filter((l) => /^(同じ|違う|ない): /.test(l)).map((l) => ({ state: l.slice(0, 2), path: l.slice(4) }));
const toOverwrite = compared.filter((c) => c.state === '違う' && !written.includes(path.resolve(c.path)));
if (toOverwrite.length > 0 && !overwrite) {
  for (const c of toOverwrite) console.log(`上書きするパス: ${c.path}`);
  process.exit(4);
}
const info = path.join(e2e, 'info', '準備情報.json');
const html = path.join(e2e, 'reports', '準備情報.html');
const stateOf = (p) => compared.find((c) => path.resolve(c.path) === p)?.state ?? 'ない';
const results = [];
if (stateOf(info) === '同じ') results.push({ path: info, state: '同じ' });
else {
  try {
    fs.mkdirSync(path.dirname(info), { recursive: true });
    fs.copyFileSync(draft, info);
  } catch {
    stop(`${info} を書けない。`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`);
  }
  results.push({ path: info, state: 'この実行で書いた' });
}
// 準備情報.json を書き直したときは、HTML の比べた結果が古いので、作り直す
if (stateOf(html) === '同じ' && stateOf(info) === '同じ') results.push({ path: html, state: '同じ' });
else {
  const b = spawnSync(process.execPath, [builder, e2e], { encoding: 'utf8' });
  if (b.status !== 0) {
    const first = (b.stderr || '').split('\n').find((l) => l !== '') ?? '出力なし';
    stop(`E2E テスト準備情報を作れない(${first})。`, 'スキルのフォルダに scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。');
  }
  results.push({ path: html, state: 'この実行で書いた' });
}
console.log(JSON.stringify({ results }, null, 2));
process.exit(step === '土台' ? 3 : 0);
