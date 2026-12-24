#!/usr/bin/env node
// 目的: write-prep-files.mjs で、雛形から書く準備のファイルを今の中身と比べ、この実行の前からあり中身が違うスキルが作り直すファイルがあるときは、--yes がなければ書かずに上書きするパスを出し、ほかのときは、中身が同じスキルが作り直すファイルを除くファイルを 1 本ずつ雛形から書き、比べた結果、書いたパス、プロジェクトが持つ部品、雛形が新しいファイルの差分を JSON で出す
// 引数: "<e2e のフォルダ>" <実行のたびに立てて止める か 起動済みのテスト専用の環境を使う> ["<工程>"] "<この実行で書いたファイルの一覧の JSON>" [--yes](--yes を除いた引数が 4 つのときだけ工程を持つ形とする。工程を渡したときは、write-prep-files.mjs に、テスト用の環境の形を渡さずに --case <工程> を渡す)
// 読むもの: write-prep-files.mjs が読むもの、この実行で書いたファイルの一覧の JSON
// 書くもの: write-prep-files.mjs が書く準備のファイル、この実行で書いたファイルの一覧の JSON。標準出力に、上書きするときは「上書き: <パス>」の行、ほかのときは JSON(compared、written、parts、templateNewer)
// 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、比べられないか書けない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。4 はこの実行の前からあり中身が違うファイルがあるので、--yes がなく書かなかった
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWritten, addWritten } from './written-files-list.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const writer = path.join(here, 'write-prep-files.mjs');
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
const yes = args.includes('--yes');
const plain = args.filter((a) => a !== '--yes');
const [dir, shape] = plain;
const step = plain.length === 4 ? plain[2] : undefined;
const listFile = plain.length === 4 ? plain[3] : plain[2];
if (![3, 4].includes(plain.length) || plain.some((a) => !a)) stop('write-prep-templates.mjs の引数の形が違う', 'node write-prep-templates.mjs "<e2e のフォルダ>" <テスト用の環境の形> ["<工程>"] "<この実行で書いたファイルの一覧の JSON>" [--yes] の形で実行し直す。');
// 工程を渡したときは、テストケースに結び付く準備の確かめだけを書く write-prep-files.mjs(形の引数を受けない版)に --case を渡し、渡さないときは形を渡す
const caseArgs = step === undefined ? [shape] : ['--case', step];
const run = (extraArgs) => spawnSync(process.execPath, [writer, ...extraArgs], { encoding: 'utf8' });
const first = (r) => `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
const cmp = run(['--compare', dir, ...caseArgs]);
if (cmp.status !== 0) stop(`準備のファイルを雛形と比べられない(${first(cmp)})。`, `${dir} を読めるかと、スキルのフォルダに assets/ の雛形があるかを確かめてから、もう一度依頼する。`);
// 比べた行は「<状態>: <パス>」か、プロジェクトが持つファイルで「(プロジェクトが持つ。書かない)」を添えた行
const rows = cmp.stdout.split('\n').map((l) => l.match(/^(同じ|違う|ない): (.+?)(\(プロジェクトが持つ。書かない\))?$/)).filter(Boolean).map((m) => ({ state: m[1], rel: m[2], project: Boolean(m[3]) }));
const written = readWritten(listFile);
const overwrite = rows.filter((r) => r.state === '違う' && !written.includes(r.rel)).map((r) => r.rel);
if (overwrite.length > 0 && !yes) { for (const r of overwrite) console.log(`上書き: ${r}`); process.exit(4); }
const result = { compared: Object.fromEntries(rows.map((r) => [r.rel, r.project ? `${r.state}(プロジェクトが持つ。書かない)` : r.state])), written: [], parts: [], templateNewer: [] };
for (const r of rows) {
  // 中身が同じスキルが作り直すファイルは書かない。プロジェクトが持つファイルは、部品の行と差分を得るため、同じでも流す
  if (r.state === '同じ' && !r.project) continue;
  const w = run([dir, ...caseArgs, '--only', r.rel]);
  if (w.status !== 0) stop(`準備のファイル ${r.rel} を雛形から書けない(${first(w)})。`, `${dir} に書けるかと、スキルのフォルダに assets/ の雛形があるかを確かめてから、もう一度依頼する。`);
  let newer = null;
  for (const line of w.stdout.split('\n')) {
    if (line.startsWith('部品: ')) result.parts.push(JSON.parse(line.slice(4)));
    else if (line.startsWith('書いた: ')) { result.written.push(r.rel); addWritten(listFile, [r.rel]); }
    else if (line.startsWith('雛形が新しい: ')) { newer = { file: r.rel, lines: [line] }; result.templateNewer.push(newer); }
    // 「雛形が新しい」の行に続く、+ か - で始まる差分の行だけを集めるため
    else if (newer && /^[+-] /.test(line)) newer.lines.push(line);
  }
}
console.log(JSON.stringify(result, null, 2));
process.exit(0);
