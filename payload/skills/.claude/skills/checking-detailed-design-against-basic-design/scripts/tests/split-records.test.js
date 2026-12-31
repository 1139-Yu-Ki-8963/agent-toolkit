#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/split-records.sql が、架空の資料から決めた出力と終了コードを出し、合わない入力を見つけるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const cutter = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'split-records-test-'));
const repo = path.join(tmp, 'repo');
const dir = path.join(tmp, 'work');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const write = (name, value) => fs.writeFileSync(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); fs.writeFileSync(path.join(repo, file), text); };
const run = (extra) => spawnSync(process.execPath, [cutter, '決まり/まとめ.sql/split-records.sql', '一覧=' + path.join(dir, '資料の一覧.json'), '観点=' + path.join(dir, '観点と資料の場所.json'), '除外=' + path.join(dir, '除いた資料.json'), '形:=' + path.join(dir, '形のファイル.md'), '根:=' + repo, '作業:=' + dir].concat(extra || []), { encoding: 'utf8' });
const read = () => JSON.parse(fs.readFileSync(path.join(dir, '記載の場所.json'), 'utf8'));
const form = (mode) => '# 形のファイル\n\n## 置き場の決め方\n\n' + mode + '\n\n## 資料の置き場\n\n| フォルダかファイル | 別 | 根拠のファイル |\n|---|---|---|\n| docs | 基本設計 | 依頼の文 |\n';
const entry = (file, side) => ({ file: file, side: side, readable: true, named: false, lines: 1, heading: '', summary: '', feature: true });
const viewpoint = (id, basic) => ({ id: id, area: '画面', deliverable: '画面入出力項目一覧', element: id, target: 'x', scope: '対象', scopeReason: '', basic: basic, detailed: [] });

try {
  fs.mkdirSync(dir, { recursive: true });
  put('docs/会員登録画面.md', [
    '# 会員登録画面',
    '',
    '## 入力項目',
    '| 項目 | 必須 | 桁数 |',
    '|---|---|---|',
    '| 氏名 | はい | 20 |',
    '| メール | はい | 256 |',
    '',
    '### 補足',
    '- 氏名は全角',
    '  続きの説明',
    '  - 入れ子の項目',
    '1. 番号の項目',
    '',
    '## ' + 'メッセージ'.normalize('NFD'),
    '登録済みのときは、',
    'エラーを出す。',
    '',
    '```',
    'コードの行',
    '```',
    '## 改訂の履歴',
    '2026-11-01 初版'
  ].join('\n') + '\n');
  put('docs/項目.csv', '項目,必須\n氏名,はい\n\nメール,はい\n');
  put('docs/設定.json', '{\n  "氏名": "必須"\n}\n');
  put('docs/商品検索画面.md', '# 商品検索画面\n商品を探す。\n');
  put('docs/詳細.md', '# 詳細\n処理\n');
  write('資料の一覧.json', [entry('docs/会員登録画面.md', '基本設計'), entry('docs/項目.csv', '基本設計'), entry('docs/設定.json', '基本設計'), entry('docs/商品検索画面.md', '基本設計'), entry('docs/詳細.md', '詳細設計'), Object.assign(entry('docs/画面.png', '基本設計'), { readable: false })]);
  write('観点と資料の場所.json', [
    viewpoint('v1', [{ file: 'docs/会員登録画面.md', heading: '入力項目', readable: true }]),
    viewpoint('v2', [{ file: 'docs/会員登録画面.md', heading: '## 入力項目', readable: true }]),
    viewpoint('v3', [{ file: 'docs/会員登録画面.md', heading: 'メッセージ', readable: true }]),
    Object.assign(viewpoint('v4', []), { scope: '対象外' })
  ]);
  write('除いた資料.json', [{ file: 'docs/商品検索画面.md' }]);
  write('形のファイル.md', form('依頼で指定した資料'));
  const first = run();
  check(first.status === 0, '資料を指定したときの終了コードが 0 でない(' + first.stderr + ')');
  const records = first.status === 0 ? read() : [];
  const at = (file, start) => records.find((record) => record.file === file && record.start === start) || {};
  check(records.map((record) => record.file + ':' + record.start + '-' + record.end).join(',') === 'docs/会員登録画面.md:6-6,docs/会員登録画面.md:7-7,docs/会員登録画面.md:10-11,docs/会員登録画面.md:12-12,docs/会員登録画面.md:13-13,docs/会員登録画面.md:16-17,docs/会員登録画面.md:19-21,docs/会員登録画面.md:23-23,docs/設定.json:2-2,docs/項目.csv:2-2,docs/項目.csv:4-4', '記載の区切りが、表の 1 行、箇条書きの 1 項目と続きの行、入れ子の項目、番号の項目、段落、コードの囲み、CSV と JSON の 1 行にならない(' + records.map((record) => record.file + ':' + record.start + '-' + record.end).join(',') + ')');
  check(records.map((record) => record.id).join(',') === 'r1,r2,r3,r4,r5,r6,r7,r8,r9,r10,r11', '記載の識別の値が、ファイルの名前の順と行の順の r1 からの連番にならない');
  check(JSON.stringify(at('docs/会員登録画面.md', 6).viewpoints) === '["v1","v2"]' && at('docs/会員登録画面.md', 6).viewpoint === 'v1', '2 つの観点が当てた見出しの範囲の行が、観点表の順の 2 つの観点と、先頭の viewpoint を持たない');
  check(JSON.stringify(at('docs/会員登録画面.md', 10).viewpoints) === '["v1","v2"]', '深い見出しの下の行が、上の見出しの範囲に入らない');
  check(JSON.stringify(at('docs/会員登録画面.md', 16).viewpoints) === '["v3"]', 'NFD の見出しの範囲の行が、その観点を持たない');
  check(at('docs/会員登録画面.md', 23).viewpoint === '' && JSON.stringify(at('docs/会員登録画面.md', 23).viewpoints) === '[]', 'どの見出しの範囲にも入らない行が、観点なしの記載にならない');
  check(at('docs/会員登録画面.md', 6).phrase === '| 氏名 | はい | 20 |', '突き合わせる語句が、記載の最初の行にならない');
  check(!records.some((record) => /商品検索|詳細|png/.test(record.file)), '除いた資料、詳細設計の資料、読めない資料が記載になっている');
  check(first.stdout.includes('基本設計の資料 3 本、記載 11 件(観点なし 4 件)'), '標準出力の件数が合わない(' + first.stdout + ')');
  const again = fs.readFileSync(path.join(dir, '記載の場所.json'), 'utf8');
  run();
  check(fs.readFileSync(path.join(dir, '記載の場所.json'), 'utf8') === again, '同じ入力で流した 2 回目の記載の場所.json が、1 回目と同じでない');
  const cut = spawnSync(process.execPath, [cutter, '決まり/まとめ.sql/cut-source.sql', '場所=' + path.join(dir, '記載の場所.json'), 'フォルダ:=' + repo, '先:=' + path.join(dir, '記載の一覧.json')], { encoding: 'utf8' });
  check(cut.status === 0 && JSON.parse(fs.readFileSync(path.join(dir, '記載の一覧.json'), 'utf8')).every((item) => item.state === '切り出せた'), '決まり/まとめ.sql/cut-source.sql が、すべての記載を切り出せない');

  write('形のファイル.md', form('リポジトリから探した'));
  const searched = run();
  check(searched.status === 0 && read().every((record) => record.file === 'docs/会員登録画面.md'), '資料を指定しないときに、観点に振り分けた基本設計のファイルのほかが記載になっている(' + searched.stderr + ')');
  fs.rmSync(path.join(dir, '記載の場所.json'));
  const checked = run(['確かめるだけ:=はい']);
  check(checked.status === 0 && checked.stdout.startsWith('確かめた: ') && !fs.existsSync(path.join(dir, '記載の場所.json')), '--check で、記載の場所.json を書かずに確かめない');

  write('観点と資料の場所.json', [viewpoint('v1', [{ file: 'docs/会員登録画面.md', heading: '出力項目', readable: true }])]);
  const wrong = run();
  check(wrong.status === 2 && wrong.stderr.includes('見出し「出力項目」が docs/会員登録画面.md にない'), 'ない見出しのときに、終了コード 2 と見出しの名前の誤りにならない');
  write('観点と資料の場所.json', [viewpoint('v1', [{ file: 'docs/会員登録画面.md', heading: '', readable: true }])]);
  check(run().status === 2, '見出しを持つファイルの見出しが空のときの終了コードが 2 でない');
  write('形のファイル.md', '# 形のファイル\n\n## 資料の置き場\n');
  check(run().status === 2, '置き場の決め方がない形のファイルのときの終了コードが 2 でない');
  check(spawnSync(process.execPath, [cutter, '決まり/まとめ.sql/split-records.sql'], { encoding: 'utf8' }).status === 2, '引数がないときの終了コードが 2 でない');

  put('docs/項目定義.md', [
    '# 項目定義',
    '説明の段落',
    '項目 | 型 | 桁',
    '--- | :---: | ---:',
    '氏名 | 文字 | 20',
    'メール | 文字 | 256',
    '表のあとの文',
    '',
    '| 列 | 値 |',
    '|-|-|',
    '| a | 1 |',
    '',
    'x | y',
    '--- | --- | ---',
    '',
    'a | b',
    '---'
  ].join('\n') + '\n');
  write('資料の一覧.json', [entry('docs/項目定義.md', '基本設計')]);
  write('観点と資料の場所.json', [viewpoint('v1', [{ file: 'docs/項目定義.md', heading: '項目定義', readable: true }])]);
  write('除いた資料.json', []);
  write('形のファイル.md', form('依頼で指定した資料'));
  const pipeless = run();
  const pipelessRecords = pipeless.status === 0 ? read() : [];
  const pipelessRanges = pipelessRecords.map((record) => record.start + '-' + record.end).join(',');
  check(pipelessRanges === '2-2,5-5,6-6,7-7,11-11,13-14,16-17', '行頭に「|」の無い表で、見出しの行と区切りの行を除き、データの行が 1 行ずつ記載にならない(表の区切りの行の - が 1 個の表、列の数が合わない区切りの行、「|」の無い --- の行を含む)(' + pipelessRanges + ' ' + pipeless.stderr + ')');
  check((pipelessRecords.find((record) => record.start === 5) || {}).phrase === '氏名 | 文字 | 20', '行頭に「|」の無い表のデータの行の突き合わせる語句が、その行にならない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('決まり/まとめ.sql/split-records.sql のテスト: すべて合格\n');
