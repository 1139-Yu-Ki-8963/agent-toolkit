#!/usr/bin/env node
// 目的: 準備情報の「使う node のパスと版」の node の版が、雛形の package.json の engines の範囲に合うかを確かめる
// 引数: "<使う node のフォルダ>"
// 読むもの: <使う node のフォルダ> の node が出す版、このスキルの assets/package.json の engines.node
// 書くもの: なし(合うときは、版を標準出力に 1 行出す)
// 終了コード: 0 は合う。1 は版が合わない。2 は呼び出しの誤りか、node を実行できない。1 と 2 は、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const parts = (v) => v.split('.').map(Number);
const compare = (a, b) => a.map((n, i) => n - b[i]).find((d) => d !== 0) ?? 0;
// 範囲は、「||」で区切った「^<版>」と「>=<版>」の並びだけを受ける(assets/package.json が使う形)
export function satisfies(version, range) {
  return range.split('||').map((s) => s.trim()).some((one) => {
    // 「^」か「>=」の記号と、3 つの数の版に分けるため
    const m = /^(\^|>=)(\d+\.\d+\.\d+)$/u.exec(one);
    if (!m) throw new Error(`engines の範囲「${one}」が、^<版> か >=<版> の形でない`);
    const [now, base] = [parts(version), parts(m[2])];
    return compare(now, base) >= 0 && (m[1] === '>=' || now[0] === base[0]);
  });
}

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, ...extra] = process.argv.slice(2);
  if (!dir || extra.length > 0) stop(2, 'check-node-version.mjs の引数の形が違う。', 'node check-node-version.mjs "<使う node のフォルダ>" の形で実行し直す。');
  const node = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
  const r = spawnSync(node, ['--version'], { encoding: 'utf8' });
  // node の出力「v22.22.3」から、頭の v を除いた版を取り出すため
  const version = /^v(\d+\.\d+\.\d+)/u.exec(r.stdout ?? '')?.[1];
  if (r.error || r.status !== 0 || !version) stop(2, `${node} の版を読めない(${r.error?.code ?? `終了コード ${r.status}`})。`, `${node} をこのマシンで実行できるかを確かめてから、もう一度依頼する。`);
  const range = JSON.parse(fs.readFileSync(new URL('../assets/package.json', import.meta.url), 'utf8')).engines.node;
  if (!satisfies(version, range)) stop(1, `版の合う node がない(${node} の版 ${version} が、engines の ${range} に合わない)。`, `${range} に合う版の node を入れてから、もう一度依頼する。`);
  console.log(version);
}
