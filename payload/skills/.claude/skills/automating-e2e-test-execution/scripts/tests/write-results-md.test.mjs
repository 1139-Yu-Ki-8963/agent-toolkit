#!/usr/bin/env node
// write-results-md.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'write-results-md.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'write-results-md-test-'));
let failed = 0;
const check = (name, ok, diff) => {
  if (ok) console.log(`合格: ${name}`);
  else { failed++; console.log(`失敗: ${name}: ${diff}`); }
};
const run = (cwd, ...a) => spawnSync(process.execPath, [script, ...a], { cwd, encoding: 'utf8' });

const H = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
const row = (id, step) => `| ${id} | 画面：一覧 | 観点 | こと | 技法 | だれ: 会員。画面: 一覧(/list)。データ: 会員が 1 人いる。 | なし | 値 | ${step} | 1. 出る |  |  |  |  |  |`;
const md = `# 結合のテストケース\n\n- テストベース: 設計書.md\n- テスト環境:\n\n${H}\n${row('TC-001', '1. 欄に a \\| b を入れる。')}\n${row('TC-002', '1. 押す。')}\n${row('TC-003', '1. 押す。')}\n\n## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n`;
const MH = '| ID | 種類 | 扱い | アプリの実際 | 不具合の候補 | つながり | 根拠 |\n|---|---|---|---|---|---|---|';
const matchMd = (rows) => `# 結合の突き合わせ\n\n${MH}\n${rows.join('\n')}\n\n## 仮に決めた点ごとの扱い\n\n| 番号 | 埋めた値 | 確かめた場所 |\n|---|---|---|\n| 仮-1 | 値 | a.ts:1 |\n`;
const goodRows = [
  '| TC-001 | 食い違いなし | 期待結果のまま書く | なし | いいえ | なし | a.ts:1 |',
  '| TC-002 | 食い違う | アプリの実際に合わせて書く | 一覧に x \\| y の 2 件が出る | いいえ | なし | a.ts:2 |',
  '| TC-003 | できない | 部品が無いことを確かめる | 登録のボタンがない | はい | なし | a.ts:3 |',
];
const report = JSON.stringify({ run: { status: 'passed', startedAt: '2026-12-05T23:30:00.000Z', summary: { selected: 3, passed: 3, failed: 0, flaky: 0, interrupted: 0, skipped: 0 }, errors: [], results: [] } });
const pkg = JSON.stringify({ devDependencies: { e2e: '1.2.3' } });
// e2e のフォルダを 1 つ作る。files の値が null のファイルは書かない。
const setup = (name, files) => {
  const d = path.join(tmp, name);
  fs.mkdirSync(path.join(d, 'テストケース'), { recursive: true });
  fs.mkdirSync(path.join(d, 'results', 'all-2'), { recursive: true });
  const all = { 'テストケース/テストケース-結合.md': md, '突き合わせ-結合.md': matchMd(goodRows), 'results/all-2/report.json': report, 'package.json': pkg, ...files };
  for (const [p, s] of Object.entries(all)) if (s !== null) fs.writeFileSync(path.join(d, p), s);
  return d;
};

try {
  // 正常: 既に -2 があるので -3 に書き、結果の 5 列だけを埋める。
  let d = setup('ok', { 'テストケース/テストケース-結合-2.md': '前の回\n' });
  let r = run(d, '結合');
  const outPath = path.join(d, 'テストケース', 'テストケース-結合-3.md');
  check('正常は終了コード 0', r.status === 0, `終了コード ${r.status}: ${r.stdout}`);
  check('1 行目に書いた相対パスを出す', r.stdout.split('\n')[0] === 'テストケース/テストケース-結合-3.md', r.stdout.split('\n')[0]);
  const got = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : '';
  check('期待結果のまま書くは合格', got.includes('| 1. 出る | 合格 | 期待結果のとおり | 2026-12-05 | AI(e2e 1.2.3) | `results/all-2/report.json` |'), '合格の行がない');
  check('アプリの実際に合わせて書くは食い違い', got.includes('| 1. 出る | 不合格 | 一覧に x \\| y の 2 件が出る | 2026-12-05 | AI(e2e 1.2.3) | 食い違い。results/all-2/report.json |'), '食い違いの行がない');
  check('部品が無いことを確かめるで不具合の候補ははいは、できない(不具合の候補)', got.includes('| 不合格 | 登録のボタンがない | 2026-12-05 | AI(e2e 1.2.3) | できない(不具合の候補)。results/all-2/report.json |'), 'できないの行がない');
  check('エスケープした | のセルを元のまま写す', got.includes('| 1. 欄に a \\| b を入れる。 |'), 'エスケープした | のセルがない');
  check('表のあとの節と末尾の改行を元のまま写す', got.endsWith('## 仮に決めた点\n\n| 番号 | 仮に決めた中身 | 確かめる相手 |\n|---|---|---|\n| 仮-1 | 値 | 人 |\n\n## 読んだ範囲\n\n本文はそのまま。\n'), '表のあとが違う');
  check('テストケースの md を書き換えない', fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合.md'), 'utf8') === md, '元の md が変わった');
  check('既にある -2 を書き換えない', fs.readFileSync(path.join(d, 'テストケース', 'テストケース-結合-2.md'), 'utf8') === '前の回\n', '-2 が変わった');

  // 指摘あり: 突き合わせの行がない、扱いが 3 つのどれでもないときは、書かずに終了コード 1。
  d = setup('ng', { '突き合わせ-結合.md': matchMd([goodRows[0], goodRows[1].replace('アプリの実際に合わせて書く', '直す')]) });
  r = run(d, '結合');
  check('突き合わせの行がないか扱いが違うと終了コード 1', r.status === 1, `終了コード ${r.status}`);
  check('違反の行を出す', /TC-003: 突き合わせの行が 0 行/.test(r.stdout) && /TC-002: 突き合わせの扱い「直す」/.test(r.stdout), r.stdout);
  check('終了コード 1 のときは書かない', !fs.existsSync(path.join(d, 'テストケース', 'テストケース-結合-2.md')), '-2 を書いた');
  d = setup('nover', { 'package.json': JSON.stringify({ devDependencies: {} }) });
  r = run(d, '結合');
  check('e2e の版がないと終了コード 1', r.status === 1 && /e2e の版がない/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);

  // 呼び出しの誤り: 引数がない、読むファイルがない。
  r = run(d);
  check('引数がないと終了コード 2', r.status === 2 && r.stdout.startsWith('呼び出しの誤り: '), `終了コード ${r.status}: ${r.stdout}`);
  r = run(d, '../結合');
  check('工程にパスの区切りがあると終了コード 2', r.status === 2, `終了コード ${r.status}`);
  d = setup('noreport', { 'results/all-2/report.json': null });
  r = run(d, '結合');
  check('report.json がないと終了コード 2', r.status === 2 && /^呼び出しの誤り: 読めない: results\/all-2\/report\.json/.test(r.stdout), `終了コード ${r.status}: ${r.stdout}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed > 0 ? 1 : 0);
