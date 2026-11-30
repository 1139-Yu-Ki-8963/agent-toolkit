// render-html.js に渡す、見本の値と最悪の値の入力(テストケースの md と、指摘の材料の JSON)を作る。
// 値は break-ui の CATALOG.md から選んだ、実際にありうる値とする。
// 使い方: node worst-case-fixtures.js <書くフォルダ>   → <書くフォルダ>/<入力の名前>/ に md と JSON を書く
'use strict';
const fs = require('fs');
const path = require('path');

const HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、未実施) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|' + '---|'.repeat(14);
const LONG_PATH = i => 'docs/specifications/northwind-industries-holdings/member-registration/' + String(i).padStart(2, '0') + '_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final.md';
const LONG_JA = '会員登録の入力画面の項目「メールアドレス」に、bartholomew.fitzgerald@northwind-industries-holdings.example.com を入れて登録のボタンを押す';
const TECH6 = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];

function md({ stage, bases, cases, worst }) {
  const tc = n => 'TC-' + String(n).padStart(3, '0');
  const rows = [];
  for (let i = 1; i <= cases; i++) {
    const w = worst && i % 3 === 1;
    rows.push('| ' + [worst && i === 2 ? 'TC-002_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final' : tc(i),
      w ? 'Benachrichtigungseinstellungen/' + 'IMG_20250914_183022_HDR_portrait_edited_edited.HEIC' : '会員登録の入力画面/年齢欄',
      w ? '🦊 Fox の <script>alert(1)</script> と &amp; の扱い(機能性 × データ)' : '年齢の上限と下限(機能性 × データ)',
      w ? LONG_JA + 'と、Aleksandra Wiśniewska-Kowalczyk の名前で登録が終わる' : '年齢 ' + (16 + i) + ' を確かめる',
      '境界値分析(' + (16 + i) + ')',
      w ? 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved が開いている(仮-1)' : '画面が開いている(仮-1)',
      'なし',
      w ? '1. ' + LONG_JA + '。 2. 9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f を確かめる。' : '1. 入れる。 2. 押す。',
      w ? '2. 「Paramètres de confidentialité et de sécurité」が出る。画面の外: 会員の状態が仮登録である' : '2. 出る',
      worst && i === 2 ? '合格(Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_bestätigt)' : i % 5 === 0 ? '不合格' : i % 2 === 0 ? '合格' : '', i % 2 === 0 ? 'bartholomew.fitzgerald@northwind-industries-holdings.example.com で受け付けた' : '', i % 2 === 0 ? '2026-11-30' : '', i % 2 === 0 ? 'Jo' : '', i % 5 === 0 ? 'BUG-1284' : ''].join(' | ') + ' |');
  }
  const trace = [];
  bases.forEach((b, bi) => {
    trace.push('| ' + b + ':1 | # 仕様 ' + bi + ' | 見出し | | | | |');
    trace.push('| ' + b + ':2 | ' + (worst ? 'Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_sind_Pflichtfelder_und_dürfen_nicht_leer_sein' : '年齢は 18 以上') + ' | 決まりを挙げた | 決-' + (bi + 1) + ' ' + (worst ? 'Benachrichtigungseinstellungen は必須' : '年齢は 18 以上') + ' | ' + (bi % 2 ? '1 人' : '2 人') + ' | ' + (cases ? tc(1) : 'なし') + ' | 「必須」→ 空ではエラー |');
  });
  const tech = '| テスト条件 | ' + TECH6.join(' | ') + ' |\n|' + '---|'.repeat(7) + '\n| ' + (worst ? 'Benachrichtigungseinstellungen の上限と下限(Senior Product Design Engineer, Platform Infrastructure)' : '年齢の上限と下限') + ' | 使った: 端がある | 見送った: 境界で足りる | 見送った: 独立 | 使えなかった: 状態が読めない(指摘-1) | 見送った: 1 つ | 見送った: シナリオテストは総合で使う |';
  const tmp = '| 仮-1 | ' + (worst ? 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved のパスがない' : '画面のパスがない') + ' | 名前で指す | ' + (worst ? 'Senior Product Design Engineer, Platform Infrastructure' : '画面定義書の作成者') + ' | 指摘-1 |';
  return `# ${stage}のテストケース

- テストベース: ${bases.join('、')}
- 確かめる範囲: ${worst ? LONG_JA + 'ことを確かめる。' : '年齢欄を確かめる。'}
- テスト環境:

${HEAD}
${rows.join('\n')}

## 今回の状態

| 項目 | 値 |
|---|---|
| 回 | 2 回目以降 |
| 前の回の md | ${worst ? LONG_PATH(99).replace('.md', '-テストケース.md') : 'docs/テストケース-' + stage + '.md'} |
| 調べた候補 | 前の回の選択を引き継いだ |
| 消えた指摘 | 指摘-2 |
| 増えた指摘 | なし |
| 残った指摘 | 指摘-1 |
| 仮に決めた点の件数 | 2 件 → 1 件 |
| この工程に影響のある指摘 | 指摘-1 |

## 網羅

| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |
|---|---|---|---|---|
| 17(下限の外) | 境界の値 | ${cases ? tc(1) + '〜' + tc(cases) : 'なし'} | ${cases ? '○' : '×'} | ${cases ? '' : 'テストケースがない'} |
| ${worst ? 'Benachrichtigungseinstellungen_und_Datenschutzrichtlinien' : '年齢の上限と下限'}(機能性 × データ) | テスト観点 | ${cases ? tc(1) : 'なし'} | ${cases ? '○' : '×'} | ${cases ? '' : '決まりがない(指摘-1)'} |
| 年齢欄の状態(機能性 × 状態) | テスト観点 | なし | × | 決まりがない(足りない箇所、指摘-1) |

## 仕様のトレーサビリティ

| 行 | 原文 | 扱い | 決まり | 挙げた人 | テストケース | 期待結果の導き方か理由 |
|---|---|---|---|---|---|---|
${trace.join('\n')}

## テスト技法の選定

${tech}

## 仮に決めた点

| 番号 | テストベースのどこが読めなかったか | 仮に決めた中身 | 確かめる相手 | 指摘の番号 |
|---|---|---|---|---|
${tmp}

## 足りない箇所

| 観点表のマス(品質特性 × 領域) | テストベースのどこに書かれていなかったか(見た資料と節) | 確かめる相手 | 指摘の番号 |
|---|---|---|---|
| 機能性 × 状態 | ${bases[0]} の節 1 | 画面定義書の作成者 | 指摘-1 |
| 工程の単位: ${worst ? 'Benachrichtigungseinstellungen から Datenschutzrichtlinien へのつながり' : '確認メール'} | ${bases[bases.length - 1]} の節 9 | 要件定義書の作成者 | 指摘-1 |

## テストしない範囲

| 範囲の外と決めたもの | 理由 |
|---|---|
| ホワイトボックステスト | ソースコードを読まないため |

## 読んだ範囲

| テストベースのファイル | 行の数 | 読んだ行の範囲 |
|---|---|---|
${bases.map(b => '| ' + b + ' | 2 | 1〜2 行 |').join('\n')}

| 候補 | 出典(ファイル、見出し、行の範囲) | 中身の濃さ | 扱い |
|---|---|---|---|
| 候補-1 入力画面 | ${bases[0]}、節 1、1〜2 行 | 決まりまで書かれている | テストケースにした |
| 候補-2 ${worst ? 'Benachrichtigungseinstellungen' : '登録 API'} | ${bases[bases.length - 1]}、節 2、1〜2 行 | 名前だけ | 読んだが、テストケースにしていない |
`;
}

function findings({ stage, bases, n, worst, startSame }) {
  const list = [];
  for (let i = 1; i <= n; i++) {
    const w = worst && i % 4 === 1;
    list.push({ key: '新-' + i, same: startSame && i <= startSame ? '指摘-' + i : '', kind: ['欠落', '矛盾', '曖昧'][i % 3],
      place: (w ? bases[i % bases.length] : bases[0]) + ' の節 ' + i + '(' + i + ' 行)',
      problem: w ? '「' + LONG_JA + '」は、bartholomew.fitzgerald@northwind-industries-holdings.example.com の扱いが 2 通りに読める。<script>alert(1)</script>' : '値の範囲がない。',
      fix: w ? '節 ' + i + ' に「Paramètres de confidentialité et de sécurité」を書き足す。' + 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved' : '範囲を書き足す。',
      ask: w ? 'Christopher Alexander Montgomery III(Senior Product Design Engineer, Platform Infrastructure)' : ['画面定義書の作成者', '要件定義書の作成者', 'Jo'][i % 3],
      impact: w ? '6 件のテストケースで、9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f が分からず、仮に決めた(仮-1、TC-001〜TC-006)' : 'テストケースを作れなかった(機能性 × 状態)',
      file: w ? bases[i % bases.length] : bases[0], line: i });
  }
  return { stage, base: bases, findings: list };
}

// 入力の名前ごとに、工程と md と指摘を決める
const SETS = {
  'empty': { stages: [], findings: 0, bases: 1 },
  'one': { stages: [['単体', 1]], findings: 1, bases: 1 },
  'worst-50-bases': { stages: [['単体', 6], ['結合', 0], ['総合', 4]], findings: 12, bases: 50, worst: true },
  'huge': { stages: [['単体', 300], ['結合', 120], ['総合', 60]], findings: 300, bases: 10, worst: true },
};

function write(root) {
  for (const [name, set] of Object.entries(SETS)) {
    const dir = path.join(root, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const bases = Array.from({ length: set.bases }, (_, i) => set.worst ? LONG_PATH(i) : 'docs/会員登録の仕様' + (i ? '-' + i : '') + '.md');
    for (const [stage, cases] of set.stages) fs.writeFileSync(path.join(dir, 'テストケース-' + stage + '.md'), md({ stage, bases, cases, worst: set.worst }));
    const stages = set.stages.length ? set.stages.map(s => s[0]) : ['単体'];
    const jsons = stages.map((stage, k) => { const p = path.join(dir, '指摘-' + stage + '.json'); fs.writeFileSync(p, JSON.stringify(findings({ stage, bases, n: set.findings, worst: set.worst, startSame: k ? set.findings : 0 }))); return p; });
    SETS[name].dir = dir; SETS[name].jsons = jsons;
  }
  return SETS;
}

module.exports = { write, SETS };
if (require.main === module) {
  if (process.argv.length !== 3) { process.stderr.write('使い方: node worst-case-fixtures.js <書くフォルダ>\n'); process.exit(2); }
  write(process.argv[2]);
  console.log(Object.keys(SETS).map(n => path.join(process.argv[2], n)).join('\n'));
}
