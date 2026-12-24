#!/usr/bin/env node
// 目的: 準備の確かめのあとの準備情報の下書きを build-preparation-info.mjs --compare --from で形で確かめて今の中身と比べ、中身が違うか、ない書く先だけを書き直し(info/準備情報.json は下書きに識別と番号を補ったもの、reports/準備情報.html は作り直し)、check-e2e-setup.mjs verified で準備の確かめの結果と準備情報が合うかを確かめ、次の行き先を終了コードで分ける
// 引数: "<準備情報の下書きの JSON>" "<e2e のフォルダ>" [<工程> "<元の JSON の絶対パス>"] [--after-try-fix(落ちた試しの点検から戻ってきたとき)](工程を渡さないときは、verified に工程の代わりの「-」を渡し、元の JSON を付けない)。テストのときだけ、環境変数 PREP_INFO_BUILDER と E2E_SETUP_CHECKER で、呼ぶスクリプトを差し替える
// 読むもの: <準備情報の下書きの JSON>、<e2e のフォルダ>/info/準備情報.json と reports/準備情報.html(今の中身)、work/results/setup/report.json と work/results/prep/report.json(verified が読む)、<元の JSON の絶対パス>
// 書くもの: <e2e のフォルダ>/info/準備情報.json と reports/準備情報.html(中身が違うか、ないときだけ)。標準出力に JSON({"警告": [...], "書く先の比べた結果": [{"パス", "結果": "同じ" か "違う" か "ない", "この実行で書いた": <真偽>}], "準備情報の形の違反": [...], "準備の確かめの違反": [...]})
// 終了コード: 0 は書き直して verified が通った。5 は同じく、--after-try-fix を渡した。1 は下書きが形に合わない(何も書かない。違反は JSON の「準備情報の形の違反」)。6 は verified が通らない(違反は JSON の「準備の確かめの違反」)。2 は中止(呼び出しの誤り、E2E テスト準備情報を作れない、書けない、verified を実行できない。標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writePreparationInfo } from './build-preparation-info.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const builder = process.env.PREP_INFO_BUILDER || path.join(here, 'build-preparation-info.mjs');
const checker = process.env.E2E_SETUP_CHECKER || path.join(here, 'check-e2e-setup.mjs');
const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const args = process.argv.slice(2);
const afterTryFix = args.includes('--after-try-fix');
const [draft, e2e, proc, casesFile, ...extra] = args.filter((a) => a !== '--after-try-fix');
if (!draft || !e2e || (proc !== undefined && !casesFile) || proc === '' || extra.length > 0) abort('write-checked-preparation-info.mjs の引数が足りないか多い', '"<準備情報の下書きの JSON>" "<e2e のフォルダ>" [<工程> "<元の JSON の絶対パス>"] [--after-try-fix] の形で、もう一度実行する。');
// 出力を行に分け、理由に出す 1 行目を取り出すため
const firstLine = (r) => `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/)[0] || '出力なし';
// 出力を行に分け、空の行を除くため
const lines = (text) => (text || '').split(/\r?\n/).filter((l) => l.trim() !== '');
// maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const node = (script, list, cwd) => spawnSync(process.execPath, [script, ...list], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const toolsNext = 'このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。';
const out = { '警告': [], '書く先の比べた結果': [], '準備情報の形の違反': [], '準備の確かめの違反': [] };

const cmp = node(builder, ['--compare', '--from', draft, e2e]);
if (cmp.status === 1) {
  // 形に合わない欄ごとの行は標準エラーに出るので、最後のまとめの行を除いて違反にする。
  out['準備情報の形の違反'] = lines(cmp.stderr).filter((l) => !l.startsWith('問題あり:'));
  console.log(JSON.stringify(out));
  process.exit(1);
}
if (cmp.status !== 0) abort(`E2E テスト準備情報を作れない(${firstLine(cmp)})`, toolsNext);
const infoPath = path.join(e2e, 'info', '準備情報.json');
const htmlPath = path.join(e2e, 'reports', '準備情報.html');
const state = {};
for (const l of lines(cmp.stdout)) {
  if (l.startsWith('警告: ')) { out['警告'].push(l.slice(4)); continue; }
  // 「同じ」「違う」「ない」の行を、比べた結果とパスに分けるため
  const m = /^(同じ|違う|ない): (.+)$/.exec(l);
  if (m) state[path.resolve(m[2])] = m[1];
}
for (const [p, write] of [
  [infoPath, () => {
    try { writePreparationInfo(draft, infoPath); } catch {
      abort(`${infoPath} を書けない`, `${e2e}/ に書けるかを確かめてから、もう一度依頼する。`);
    }
  }],
  [htmlPath, () => {
    const b = node(builder, [e2e]);
    if (b.status !== 0) abort(`E2E テスト準備情報を作れない(${firstLine(b)})`, toolsNext);
  }],
]) {
  const result = state[path.resolve(p)] ?? 'ない';
  // この実行で書いたファイルの書き直しなので、上書きを聞かずに、中身が同じでないときだけ書く。
  if (result !== '同じ') write();
  out['書く先の比べた結果'].push({ 'パス': path.relative(e2e, p).split(path.sep).join('/'), '結果': result, 'この実行で書いた': result !== '同じ' });
}
// 工程を渡さない呼び出しでは、verified に「-」を渡し、データ.requiredData の行を確かめさせない
const vArgs = [e2e, 'verified', 'info/準備情報.json', proc ?? '-', 'work/results/setup/report.json', 'work/results/prep/report.json'];
if (casesFile) vArgs.push(casesFile);
const v = node(checker, vArgs, e2e);
if (v.status === 1) {
  out['準備の確かめの違反'] = lines(v.stderr).filter((l) => !l.startsWith('問題あり:'));
  console.log(JSON.stringify(out));
  process.exit(6);
}
if (v.status !== 0) abort(`準備の確かめの結果と準備情報が合うかを確かめられない(${firstLine(v)})`, `${infoPath} と work/results/ の 2 つの report.json があり、スキルのフォルダに scripts/check-e2e-setup.mjs があるかを確かめてから、もう一度依頼する。`);
console.log(JSON.stringify(out));
process.exit(afterTryFix ? 5 : 0);
