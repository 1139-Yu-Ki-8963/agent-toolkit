#!/usr/bin/env node
// 目的: render-html.js に渡す、見本の値と最悪の値の入力を作る。
// 引数: <書くフォルダ>
// 読むもの: なし
// 書くもの: <書くフォルダ>/<入力の名前>/ の md と JSON(同じ名前のフォルダは、消してから作り直す)
// 終了コード: 0 は書けた。2 は呼び出しの誤り
//
// render-html.js に渡す、見本の値と最悪の値の入力(テストケースの md と、指摘の材料の JSON)を作る。
// 値は testing-ui-with-worst-case-data の `scripts/make-values.js` が型ごとに作る値と同じ種類から選んだ、実際にありうる値とする。
// 使い方: node worst-case-fixtures.js <書くフォルダ>   → <書くフォルダ>/<入力の名前>/ に md と JSON を書く
'use strict';
const fs = require('fs');
const path = require('path');

const HEAD = '| ID | 対象 | テスト観点 | 確かめること | テスト技法 | 前提条件 | つながる前の行 | 準備 | 手順 | 期待結果 | 結果(合格、不合格、保留) | 実際の結果 | 実施日 | 実施者 | 証跡と不具合の番号 |\n|' + '---|'.repeat(15);
const LONG_PATH = i => 'docs/specifications/northwind-industries-holdings/member-registration/' + String(i).padStart(2, '0') + '_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final.md';
const LONG_JA = '会員登録の入力画面の項目「メールアドレス」に、bartholomew.fitzgerald@northwind-industries-holdings.example.com を入れて登録のボタンを押す';
const TECH6 = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];

// 節「見出しの分け方」の行。見出しを、ファイルを順に回して配る(md の中ではファイルが入り混じる)。
// 3 行に 1 行を参照とし、決め手の文はセルの中の「\|」を持つ
function headRows(bases, n, worst) {
  return Array.from({ length: n }, (_, k) => {
    const ref = k % 3 === 2;
    const head = (k + 1) + '. ' + (worst ? 'Benachrichtigungseinstellungen und Datenschutzrichtlinien の入力画面の項目「メールアドレス」と「Paramètres de confidentialité et de sécurité」' : '会員登録の入力画面');
    const why = ref ? '対象の名前も、リンクのつながりもない' : (worst ? '「会員登録の入力画面の項目「年齢 \\| 生年月日」は、bartholomew.fitzgerald@northwind-industries-holdings.example.com の会員だけが入れる」(本文に対象の名前がある)' : '「会員登録の入力画面の項目「年齢 \\| 生年月日」は…」(本文に対象の名前がある)');
    return '| ' + [bases[k % bases.length], head, ref ? '参照' : '範囲', why, ref ? (worst ? '指摘-1、指摘-2' : '指摘-1') : 'なし'].join(' | ') + ' |';
  });
}

function md({ stage, bases, cases, worst, lines = 2, ruleEvery = 0, covRows = 0, techRows = 0, moves = 0, heads }) {
  const tc = n => 'TC-' + String(n).padStart(3, '0');
  const rows = [];
  for (let i = 1; i <= cases; i++) {
    const w = worst && i % 3 === 1;
    rows.push('| ' + [worst && i === 2 ? 'TC-002_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final' : tc(i),
      w ? '画面：Benachrichtigungseinstellungen の IMG_20250914_183022_HDR_portrait_edited_edited.HEIC→処理：Datenschutzrichtlinien の更新→データ：申請テーブル' : '画面：会員登録の入力画面の年齢欄',
      w ? '🦊 Fox の <script>alert(1)</script> と &amp; の扱い(機能性 × データ)' : '年齢の上限と下限(機能性 × データ)',
      w ? LONG_JA + 'と、Aleksandra Wiśniewska-Kowalczyk の名前で登録が終わる' : '年齢 ' + (16 + i) + ' を確かめる',
      '境界値分析(' + (16 + i) + ')',
      w ? 'だれ: 管理者。画面: 申請の画面(https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved、仮-1)。データ: 申請が 1 件ある。' : 'だれ: 会員。画面: 会員登録の入力画面(仮-1)。データ: なし。', w ? Array.from({ length: Math.min(i - 1, 30) }, (_, k) => worst && k === 1 ? 'TC-002_Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_v12-final' : tc(k + 1)).join('、') || 'なし' : i > 1 ? tc(i - 1) : 'なし',
      w ? '「メールアドレス」欄に入れる値: bartholomew.fitzgerald@northwind-industries-holdings.example.com。' : '「年齢」欄に入れる値: ' + (16 + i) + '。',
      w ? '1. ' + LONG_JA + '。 2. 9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f を確かめる。' : '1. 入れる。 2. 押す。',
      w ? '2. 「Paramètres de confidentialité et de sécurité」が出る。画面の外: 会員の状態が仮登録である' : '2. 出る',
      worst && i === 2 ? '合格(Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_bestätigt)' : i % 5 === 0 ? '不合格(アプリの不具合の候補)' : i % 7 === 0 ? '保留(テストケースの修正の提案がある、設計書への質問がある)' : i % 2 === 0 ? '合格' : '', i % 2 === 0 ? 'bartholomew.fitzgerald@northwind-industries-holdings.example.com で受け付けた' : '', i % 2 === 0 ? '2026-11-30' : '', i % 2 === 0 ? 'Jo' : '', i % 5 === 0 ? 'BUG-1284' : ''].join(' | ') + ' |');
  }
  const trace = [];
  let ruleNo = 0;
  bases.forEach((b, bi) => {
    trace.push('| ' + b + ':1 | # 仕様 ' + bi + ' | 見出し | | | | |');
    if (lines > 2) {
      // 行の多いテストベース: ruleEvery 行ごとに決まりの行、その間は決まりを含まない範囲の行
      let from = 2;
      for (let n = 2; n <= lines; n++) {
        if (n % ruleEvery !== 0) continue;
        if (from < n) trace.push('| ' + b + ':' + from + (n - 1 > from ? '-' + (n - 1) : '') + ' | | 決まりを含まない | | | | |');
        ruleNo++;
        trace.push('| ' + b + ':' + n + ' | 項目 ' + n + ' は必須 | 決まりを挙げた | 決-' + ruleNo + ' 項目 ' + n + ' は必須 | 2 人 | ' + (cases && ruleNo % 2 ? tc(1) : 'なし') + ' | 「必須」→ 空ではエラー |');
        from = n + 1;
      }
      if (from <= lines) trace.push('| ' + b + ':' + from + (lines > from ? '-' + lines : '') + ' | | 決まりを含まない | | | | |');
      return;
    }
    trace.push('| ' + b + ':2 | ' + (worst ? 'Benachrichtigungseinstellungen_und_Datenschutzrichtlinien_sind_Pflichtfelder_und_dürfen_nicht_leer_sein' : '年齢は 18 以上') + ' | 決まりを挙げた | 決-' + (bi + 1) + ' ' + (worst ? 'Benachrichtigungseinstellungen は必須' : '年齢は 18 以上') + ' | ' + (bi % 2 ? '1 人' : '2 人') + ' | ' + (cases ? tc(1) : 'なし') + ' | 「必須」→ 空ではエラー |');
  });
  const tech = '| テスト条件 | ' + TECH6.join(' | ') + ' |\n|' + '---|'.repeat(7) + '\n| ' + (worst ? 'Benachrichtigungseinstellungen の上限と下限(Senior Product Design Engineer, Platform Infrastructure)' : '年齢の上限と下限') + ' | 使った: 端がある | 見送った: 境界で足りる | 見送った: 独立 | 使えなかった: 状態が読めない(指摘-1) | 見送った: 1 つ | 見送った: シナリオテストは結合と総合で使う |'
    + Array.from({ length: techRows }, (_, k) => '\n| 項目 ' + (k + 1) + ' の上限と下限 | 使った: 端がある | 見送った: 境界で足りる | 見送った: 独立 | 見送った: 状態がない | 見送った: 1 つ | 見送った: シナリオテストは結合と総合で使う |').join('');
  // 網羅の行: 技法の値の行と、業務の流れの中で移るところの行を足す
  const extraCov = Array.from({ length: covRows }, (_, k) => '| 項目 ' + (k + 1) + ' の下限 | 境界の値 | ' + (cases ? tc(1 + (k % cases)) : 'なし') + ' | ' + (cases ? '○' : '×') + ' | ' + (cases ? '' : 'テストケースがない') + ' |')
    .concat(Array.from({ length: moves }, (_, k) => '| ' + (worst && k % 4 === 0 ? '画面：Benachrichtigungseinstellungen の IMG_20250914_183022_HDR_portrait_edited_edited.HEIC の Speichern のボタン→API：Datenschutzrichtlinien-Aktualisierung ' + k : '画面：申請 ' + k + ' の画面の承認のボタン→処理：承認時の更新処理 ' + k) + '(業務：' + (worst ? 'Benachrichtigungseinstellungen und Datenschutzrichtlinien ' : '申請の承認の流れ ') + (k % 3 + 1) + ') | 移るところ | ' + (cases && k % 5 ? tc(1 + (k % cases)) : 'なし') + ' | ' + (cases && k % 5 ? '○' : '×') + ' | ' + (cases && k % 5 ? '' : '移る先の決まりがない(足りない箇所、指摘-1)') + ' |'));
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
| 足したテストケース | ${cases ? Array.from({ length: Math.ceil(cases / 2) }, (_, k) => tc(2 * k + 1)).join('、') : 'なし'} |
| 消したテストケース | ${cases ? Array.from({ length: cases }, (_, k) => tc(cases + 1 + k)).join('、') : 'なし'} |
| 中身が変わったテストケース | ${cases > 1 ? Array.from({ length: Math.floor(cases / 2) }, (_, k) => tc(2 * k + 2) + '(前提条件、準備、手順、期待結果)').join('、') : 'なし'} |

## 網羅

| 確かめるべきもの | 種類 | テストケース | 網羅 | 確かめていない理由 |
|---|---|---|---|---|
| 17(下限の外) | 境界の値 | ${cases ? tc(1) + '〜' + tc(cases) : 'なし'} | ${cases ? '○' : '×'} | ${cases ? '' : 'テストケースがない'} |
| ${worst ? 'Benachrichtigungseinstellungen_und_Datenschutzrichtlinien' : '年齢の上限と下限'}(機能性 × データ) | テスト観点 | ${cases ? tc(1) : 'なし'} | ${cases ? '○' : '×'} | ${cases ? '' : '決まりがない(指摘-1)'} |
| 年齢欄の状態(機能性 × 状態) | テスト観点 | なし | × | 決まりがない(足りない箇所、指摘-1) |
${extraCov.map(x => x + '\n').join('')}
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

| 観点表のマス(縦軸の行 × 横軸の列) | テストベースのどこに書かれていなかったか(見た資料と節) | 確かめる相手 | 指摘の番号 |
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
${bases.map(b => '| ' + b + ' | ' + lines + ' | 1〜' + lines + ' 行 |').join('\n')}

| 候補 | 出典(ファイル、見出し、行の範囲) | 中身の濃さ | 扱い |
|---|---|---|---|
| 候補-1 入力画面 | ${bases[0]}、節 1、1〜2 行 | 決まりまで書かれている | テストケースにした |
| 候補-2 ${worst ? 'Benachrichtigungseinstellungen' : '登録 API'} | ${bases[bases.length - 1]}、節 2、1〜2 行 | 名前だけ | 読んだが、テストケースにしていない |

## 見出しの分け方

| テストベースのファイル | 見出し | 分け方 | 決め手になった文 | 指摘の番号 |
|---|---|---|---|---|
${headRows(bases, heads == null ? Math.max(3, bases.length) : heads, worst).join('\n')}
`;
}

function findings({ stage, bases, n, worst, startSame, askKinds = 0 }) {
  const list = [];
  for (let i = 1; i <= n; i++) {
    const w = worst && i % 4 === 1;
    list.push({ key: '新-' + i, same: startSame && i <= startSame ? '指摘-' + i : '', kind: ['欠落', '矛盾', '曖昧'][i % 3],
      place: (w ? bases[i % bases.length] : bases[0]) + ' の節 ' + i + '(' + i + ' 行)',
      problem: w ? '「' + LONG_JA + '」は、bartholomew.fitzgerald@northwind-industries-holdings.example.com の扱いが 2 通りに読める。<script>alert(1)</script>' : '値の範囲がない。',
      fix: w ? '節 ' + i + ' に「Paramètres de confidentialité et de sécurité」を書き足す。' + 'https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved' : '範囲を書き足す。',
      ask: askKinds ? 'Aleksandra Wiśniewska-Kowalczyk の部署の担当者 ' + (i % askKinds + 1) : w ? 'Christopher Alexander Montgomery III(Senior Product Design Engineer, Platform Infrastructure)' : ['画面定義書の作成者', '要件定義書の作成者', 'Jo'][i % 3],
      impact: w ? '6 件のテストケースで、9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f が分からず、仮に決めた(仮-1、TC-001〜TC-006)' : 'テストケースを作れなかった(機能性 × 状態)',
      file: w ? bases[i % bases.length] : bases[0], line: i });
  }
  return { stage, base: bases, findings: list };
}

// 入力の名前ごとに、工程と md と指摘を決める
const SETS = {
  'empty': { stages: [], findings: 0, bases: 1 },
  'one': { stages: [['単体', 1]], findings: 1, bases: 1 },
  'huge': { stages: [['単体', 300], ['結合', 120], ['総合', 60]], findings: 300, bases: 10, worst: true },
  // 報告と同じ規模: 4,058 行で決まりが 2 行ごと、テストケース 1,000 件、網羅の行 1,000 行、テスト技法の選定の行 100 行
  'report-4058': { stages: [['単体', 1000]], findings: 3, bases: 1, lines: 4058, ruleEvery: 2, covRows: 1000, techRows: 100 },
  // 確かめる相手が 100 種類(サイドバーの行が増える)
  'many-asks': { stages: [['単体', 6]], findings: 150, bases: 1, askKinds: 100 },
  // 業務の流れ 3 本の中の、移るところ 300 か所(長い名前を含む)
  'many-moves': { stages: [['結合', 30]], findings: 3, bases: 3, worst: true, moves: 300 },
  // 節「見出しの分け方」の行が 150 行(長いパスのファイル 3 本に入り混じる、長い見出し、決め手の文の「\|」)
  'many-heads': { stages: [['単体', 6]], findings: 3, bases: 3, worst: true, heads: 150 },
};

function write(root) {
  for (const [name, set] of Object.entries(SETS)) {
    const dir = path.join(root, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const bases = Array.from({ length: set.bases }, (_, i) => set.worst ? LONG_PATH(i) : 'docs/会員登録の仕様' + (i ? '-' + i : '') + '.md');
    for (const [stage, cases] of set.stages) fs.writeFileSync(path.join(dir, 'テストケース-' + stage + '.md'), md({ stage, bases, cases, worst: set.worst, lines: set.lines, ruleEvery: set.ruleEvery, covRows: set.covRows, techRows: set.techRows, moves: set.moves, heads: set.heads }));
    const stages = set.stages.length ? set.stages.map(s => s[0]) : ['単体'];
    const jsons = stages.map((stage, k) => { const p = path.join(dir, '指摘-' + stage + '.json'); fs.writeFileSync(p, JSON.stringify(findings({ stage, bases, n: set.findings, worst: set.worst, startSame: k ? set.findings : 0, askKinds: set.askKinds }))); return p; });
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
