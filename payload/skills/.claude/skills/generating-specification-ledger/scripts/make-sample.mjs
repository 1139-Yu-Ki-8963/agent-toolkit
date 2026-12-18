#!/usr/bin/env node
// 目的: 架空の貸出業務の文書(tests/loan-sample/)と固定の案と答え(tests/make-sample-input/)で、このスキルのスクリプトを順に流し、見本のフォルダに、成果物の表示「仕様のトレーサビリティを作りました」(.txt)と仕様のトレーサビリティの報告 HTML だけを書く
// 引数: "<見本のフォルダ>"
// 読むもの: tests/loan-sample/、tests/make-sample-input/(読むだけで書き換えない)、流すスクリプトが読むもの
// 書くもの: <見本のフォルダ>/仕様のトレーサビリティを作りました.txt、仕様のトレーサビリティの報告.html(フォルダがなければ作り、前に書いた同じ名前のファイルは消してから書く)。一時フォルダは TMPDIR の下に作り、終わる前に消す
// 終了コード: 0 は書けた。1 は流したスクリプトの失敗。2 は引数の誤り
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.length !== 3 || !process.argv[2]) {
  console.error('理由: 引数の数が違う。');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、見本のフォルダを 1 つ渡して実行してください。');
  process.exit(2);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(here, 'tests', 'make-sample-input');
const out = path.resolve(process.argv[2]);
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const env = { ...process.env, LEDGER_NOW: '2026-12-18T10:00:00' };
const run = (file, ...a) => execFileSync(process.execPath, [path.join(here, file), ...a], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'inherit'] });
try {
  const base = path.join(tmp, '文書');
  const q = path.join(tmp, '一時');
  fs.cpSync(path.join(here, 'tests', 'loan-sample'), base, { recursive: true });
  fs.mkdirSync(q);
  fs.writeFileSync(path.join(q, '文書の読み方の設定.json'), fs.readFileSync(path.join(input, '文書の読み方の設定.json'), 'utf8').replace('<基準のフォルダ>', base));
  run('check-reading-config.mjs', path.join(q, '文書の読み方の設定.json'));
  run('build-entries.mjs', q, 'なし');
  run('link-by-number.mjs', q);
  run('find-targets.mjs', q, 'なし');
  fs.copyFileSync(path.join(input, '案-1.json'), path.join(q, '案-1.json'));
  run('check-proposal.mjs', q, '1');
  run('collect-proposals.mjs', q);
  run('decide-ask-mode.mjs', q);
  fs.copyFileSync(path.join(input, '使う人の答えの文-1.txt'), path.join(q, '使う人の答えの文-1.txt'));
  run('make-approvals.mjs', q, '名乗りなし', '--日', '2026-12-18');
  const dest = JSON.parse(run('write-ledger.mjs', q, path.join(tmp, '仕様のトレーサビリティ'), 'なし', '--日時', '2026-12-18-100000')).仕様のトレーサビリティのフォルダ;
  run('check-written.mjs', q, dest, 'なし');
  // 一時フォルダのパスは実行のたびに変わるので、見本では、決まった名前に置き換える
  // 日時は、見本が日時を持たないよう、日時の山かっこの値に置き換える(長い形から先に置き換える)
  // HTML に書く置き換え語は、タグと読まれないよう、&lt; と &gt; で書く
  const fixed = (s, html = false) => { const ph = (n) => (html ? `&lt;${n}&gt;` : `<${n}>`); return s.split(dest).join(`${ph('出力先のフォルダ')}/${ph('日時')}`).split(base).join(ph('基準のフォルダ')).split('2026-12-18T10:00:00').join(ph('作った日時')).split('2026-12-18-100000').join(ph('日時')).split('2026-12-18').join(ph('決めた日')); };
  fs.mkdirSync(out, { recursive: true });
  for (const n of ['仕様のトレーサビリティを作りました.txt', '仕様のトレーサビリティの報告.html']) fs.rmSync(path.join(out, n), { force: true });
  fs.writeFileSync(path.join(out, '仕様のトレーサビリティを作りました.txt'), fixed(run('show-result.mjs', dest, 'なし')));
  fs.writeFileSync(path.join(out, '仕様のトレーサビリティの報告.html'), fixed(fs.readFileSync(path.join(dest, '仕様のトレーサビリティの報告.html'), 'utf8'), true));
} catch (e) {
  console.error(`理由: 見本を作る途中で、流したスクリプトが失敗した(${e.message.split('\n')[0]})。`);
  console.error('ユーザーが次にすること: 標準エラーの行を確かめ、前提ツール(.tools/)を入れてから、もう一度実行してください。');
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
