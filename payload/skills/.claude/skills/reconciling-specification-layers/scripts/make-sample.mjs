#!/usr/bin/env node
// 目的: 架空の貸出業務の文書(tests/loan-sample/)から仕様のトレーサビリティを作り、文書を 5 か所直したあとで、このスキルのスクリプトを順に流し、見本のフォルダに、表示「検査の結果」(.txt)と検査の報告(.html)を書く
// 引数: "<見本のフォルダ>"
// 読むもの: tests/loan-sample/ の文書、tests/ledger-fixture.mjs、流すスクリプトが読むもの
// 書くもの: <見本のフォルダ>/検査の結果の表示.txt、検査の報告.html(フォルダがなければ作り、同じ名前のファイルは置き換える)。一時フォルダは TMPDIR の下に作り、終わる前に消す
// 終了コード: 0 は書けた。1 は流したスクリプトの失敗。2 は引数の誤り
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLedger, SAMPLE_DOCS } from './tests/ledger-fixture.mjs';

const args = process.argv.slice(2);
if (args.length !== 1 || !args[0]) {
  console.error('理由: 引数の数が違う。');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、見本のフォルダを 1 つ渡して実行してください。');
  process.exit(2);
}
const out = path.resolve(args[0]);
const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
// 流すときの日時は固定にし、見本に書くときは、日時を山かっこの値に置き換える(見本は日時を持たない)
const LEDGER_AT = '2026-12-18-100000';
const CHECK_AT = '2026-12-18-110000';
const run = (file, ...a) => execFileSync(process.execPath, [path.join(here, file), ...a], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
try {
  const docs = path.join(tmp, '設計の文書');
  fs.cpSync(SAMPLE_DOCS, docs, { recursive: true });
  // 仕様のトレーサビリティには、詳細設計 P-03 を「上流に無い」と承認した記録を足す(見本に、承認済みの上流なしを出すため)
  makeLedger(docs, path.join(tmp, '仕様のトレーサビリティ', LEDGER_AT), { 上流なしの承認: ['P-03'] });
  // 仕様のトレーサビリティを作ったあとの文書の直し: 要件 R-04 の行を消し、基本設計 B-02 の文を変え(番号でつないだつながりがずれる)、基本設計に番号の無い記載を足し、要件の同じ見出し「会員の扱い」の番号の無い記載を 2 件変え(変わったかもしれない見出し)、基本設計「延滞」の番号の無い記載を 1 件変える(変わったかもしれない)
  const edit = (rel, fn) => { const p = path.join(docs, rel); fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8'))); };
  edit('要件/貸出業務.md', (t) => t.split('\n').filter((l) => !l.startsWith('| R-04')).join('\n'));
  edit('基本設計/貸出.md', (t) => `${t.replace('14 日後の日付', '21 日後の日付')}- 貸出の冊数の上限は、会員の種類で変える\n`);
  edit('要件/貸出業務.md', (x) => x.replace('会員証をなくしたときは', '会員証を紛失したときは').replace('退会した会員の', '退会済みの会員の'));
  edit('基本設計/返却.md', (x) => x.replace('その会員の貸出を止める。', 'その会員の貸出を止め、窓口に知らせる。'));
  const inputs = JSON.parse(run('resolve-inputs.mjs', tmp, '仕様のトレーサビリティを検査して', '--日時', CHECK_AT));
  const q = path.join(tmp, '一時');
  fs.mkdirSync(q);
  const ledgerRel = path.join('仕様のトレーサビリティ', LEDGER_AT);
  run('read-current-entries.mjs', ledgerRel, q);
  run('check-layers.mjs', ledgerRel, q);
  run('write-results.mjs', q, '仕様のトレーサビリティの検査', inputs.検査の日時);
  const resultDir = path.join('仕様のトレーサビリティの検査', inputs.検査の日時);
  const shown = run('show-result.mjs', resultDir, '.');
  fs.mkdirSync(out, { recursive: true });
  // 検査した日時(ISO の形)を先に置き換える。検査の日時と仕様のトレーサビリティの日時は、フォルダの名前の形
  const ISO = `${CHECK_AT.slice(0, 10)}T${CHECK_AT.slice(11, 13)}:${CHECK_AT.slice(13, 15)}:${CHECK_AT.slice(15, 17)}`;
  const blank = (t) => t.split(ISO).join('<検査した日時>').split(CHECK_AT).join('<検査の日時>').split(LEDGER_AT).join('<仕様のトレーサビリティの日時>');
  fs.writeFileSync(path.join(out, '検査の結果の表示.txt'), blank(shown));
  fs.writeFileSync(path.join(out, '検査の報告.html'), blank(fs.readFileSync(path.join(tmp, resultDir, '検査の報告.html'), 'utf8')));
} catch (e) {
  console.error(`理由: 見本を作る途中のスクリプトが失敗した(${e.message})`);
  console.error('ユーザーが次にすること: scripts/tests/ のテストを流して、失敗するスクリプトを直してから、もう一度実行してください。');
  process.exit(1);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
