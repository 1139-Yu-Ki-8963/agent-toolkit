#!/usr/bin/env node
// render-html.js に渡す、見本の値と最悪の値の経験ベースのテストケースの md を作る。
// 値は break-ui の最悪の値の一覧から選んだ、実際にありうる値とする。
// 使い方: node worst-case-fixtures.js [<書くフォルダ>]
// 書くフォルダを渡さないときは、一時フォルダに書いて、すべての md を書けたかを確かめ、一時フォルダを消す。
// 終了コード: 0 はすべての md を書けた、1 は書けない md がある(標準出力に「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|' + '---|'.repeat(14);
const LONG_PATH = i => 'docs/specifications/northwind-industries-holdings/member-registration/' + String(i).padStart(2, '0') + '_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final.md';
const MAIL = 'bartholomew.fitzgerald' + String.fromCharCode(64) + 'northwind-industries-holdings.example.com';
const LONG_JA = '会員登録の入力画面の項目「メールアドレス」に、' + MAIL + ' を入れて登録のボタンを押す';
const TECHS = ['エラー推測(空の入力)', 'チェックリストベースのテスト(必須の項目に印があるか)', '探索的テスト(チャーター)'];

function md({ stage, bases, cases, worst }) {
  const tc = k => 'TC-' + String(k).padStart(3, '0');
  const rows = [];
  for (let i = 1; i <= cases; i++) {
    const w = worst && i % 3 === 1;
    const tech = TECHS[(i - 1) % 3];
    const steps = tech.startsWith('探索的') ? '1. 目的: 入力欄の誤りを探す。範囲: 会員登録の入力画面。時間の枠: 30 分で探索する。' : w ? '1. ' + LONG_JA + '。 2. 9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f を確かめる。' : '1. 空のまま入れる。 2. 登録のボタンを押す。';
    rows.push('| ' + [tc(i), w ? 'Benachrichtigungseinstellungen/IMG_20250914_183022_HDR_portrait_edited_edited.HEIC' : '会員登録の入力画面/氏名欄',
      w ? '🦊 Fox の <script>alert(1)</script> と &amp; の扱い' : '空の入力の扱い',
      w ? LONG_JA + 'と、Aleksandra Wiśniewska-Kowalczyk の名前で登録が終わる' : '氏名 ' + i + ' を空にすると、エラーになる',
      tech, w ? 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved が開いている(仮-1)' : '入力画面が開いている(仮-1)', 'なし', steps,
      w ? '2. 「Paramètres de confidentialité et de sécurité」が出る。画面の外: 会員の状態が仮登録である' : '2. エラーの文言が出る', '', '', '', '', ''].join(' | ') + ' |');
  }
  const trace = bases.map((b, bi) => '| ' + b + ':1 | ' + (worst ? 'Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_sind_Pflichtfelder_und_dürfen_nicht_leer_sein' : '氏名は必須 ' + bi) + ' | ' + (cases ? 'テストケースにした' : 'テストケースにしていない') + ' | 空の入力 | エラー推測 | ' + (cases ? tc(1) : 'なし') + ' | 「必須」→ 空ではエラー |');
  return `# ${stage}のテストケース

- テストベース: ${bases.join('、')}
- 確かめる範囲: ${worst ? LONG_JA + 'ことを、経験ベースの技法で確かめる。' : '会員登録の入力画面を、経験ベースの技法で確かめる。'}
- テスト環境:

${HEAD}
${rows.join('\n')}

## 今回の状態

| 項目 | 値 |
|---|---|
| 回 | 1 回目 |
| 前の回の md | なし |
| ブラックボックスの md | ${worst ? LONG_PATH(99).replace('.md', '-テストケース.md') : 'docs/テストケース-' + stage + '.md'} |
| 除いた重なりの件数 | ${worst ? 12 : 0} 件 |
| 仮に決めた点の件数 | 1 件 |

## 網羅

| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |
|---|---|---|---|---|
| 空の入力 | 誤りの型 | ${cases ? tc(1) + '〜' + tc(cases) : 'なし'} | ${cases ? '○' : '×'} | ${cases ? '' : 'テストケースがない'} |
| ${worst ? 'Benachrichtigungseinstellungen_und_Datenschutzrichtlinien' : '必須の項目に印があるか'} | チェックリストの項目 | ${cases > 1 ? tc(2) : 'なし'} | ${cases > 1 ? '○' : '×'} | ${cases > 1 ? '' : 'ブラックボックスの md の TC-001 と重なる'} |
| 入力欄の誤りを探す | テストチャーター | ${cases > 2 ? tc(3) : 'なし'} | ${cases > 2 ? '○' : '×'} | ${cases > 2 ? '' : '見送った'} |

## 仕様のトレーサビリティ

| 行 | 原文 | 扱い | 決まり | 挙げた人 | テストケース | 期待結果の導き方か理由 |
|---|---|---|---|---|---|---|
${trace.join('\n')}

## 経験ベースの技法の選定

| テスト条件 | エラー推測 | チェックリストベースのテスト | 探索的テスト |
|---|---|---|---|
| ${worst ? 'Benachrichtigungseinstellungen の空の入力(Senior Product Design Engineer, Platform Infrastructure)' : '氏名欄の空の入力'} | 使った: 空の入力が当たる | 使った: 項目が当たる | 見送った: チャーターで足りる |

## 仮に決めた点

| 番号 | テストベースのどこが読めなかったか | 仮に決めた中身 | 確かめる相手 | 指摘の番号 |
|---|---|---|---|---|
| 仮-1 | ${worst ? 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved のパスがない' : '画面のパスがない'} | 名前で指す | ${worst ? 'Senior Product Design Engineer, Platform Infrastructure' : '画面定義書の作成者'} | なし |

## 足りない箇所

| 技法と項目 | テストベースのどこに書かれていなかったか(見た資料と節) | 確かめる相手 | 指摘の番号 |
|---|---|---|---|
| エラー推測: 通信の切断 | ${bases[0]} の節 1 | 画面定義書の作成者 | なし |

## テストしない範囲

| 範囲の外と決めたもの | 理由 |
|---|---|
| ブラックボックステストの技法 | designing-black-box-test-cases が受けるため |

## 読んだ範囲

| テストベースのファイル | 行の数 | 読んだ行の範囲 |
|---|---|---|
${bases.map(b => '| ' + b + ' | 1 | 1〜1 行 |').join('\n')}

| 読んだファイル | 種類 | 行の数 |
|---|---|---|
| docs/テストケース-${stage}.md | ブラックボックスの md | 40 |
`;
}

// 入力の名前ごとに、工程とテストケースの件数とテストベースの数と md の名前を決める
const SETS = {
  'empty': { stage: '単体', cases: 0, bases: 1, file: 'テストケース-単体-経験ベース.md' },
  'one': { stage: '結合', cases: 1, bases: 1, file: 'テストケース-結合-経験ベース-2.md' },
  'worst-50-bases': { stage: '単体', cases: 6, bases: 50, worst: true, file: 'テストケース-単体-経験ベース.md' },
  'huge': { stage: '総合', cases: 300, bases: 10, worst: true, file: 'テストケース-総合-経験ベース.md' },
};

function write(root) {
  for (const [name, set] of Object.entries(SETS)) {
    const dir = path.join(root, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const bases = Array.from({ length: set.bases }, (_, i) => set.worst ? LONG_PATH(i) : 'docs/会員登録の仕様' + (i ? '-' + i : '') + '.md');
    set.dir = dir;
    set.md = path.join(dir, set.file);
    fs.writeFileSync(set.md, md({ stage: set.stage, bases, cases: set.cases, worst: set.worst }));
  }
  return SETS;
}

module.exports = { write, SETS };
if (require.main === module) {
  if (process.argv.length > 3) { process.stderr.write('使い方: node worst-case-fixtures.js [<書くフォルダ>]\n'); process.exit(2); }
  const keep = process.argv[2];
  const root = keep || fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'worst-case-fixtures-'));
  try {
    const missing = Object.values(write(root)).filter(s => !fs.existsSync(s.md));
    missing.forEach(s => console.log('失敗: ' + s.md + ' を書けなかった'));
    if (missing.length) process.exitCode = 1;
    else console.log('成功: ' + Object.keys(SETS).length + ' つの入力の md を書いた' + (keep ? '(' + root + ')' : ''));
  } finally {
    if (!keep) fs.rmSync(root, { recursive: true, force: true });
  }
}
