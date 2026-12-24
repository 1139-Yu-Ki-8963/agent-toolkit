#!/usr/bin/env node
// 目的: 架空の一式(サンプル商店の返品の業務)を見本のフォルダに書き、説明の HTML を作って見本として置く
// 引数: "<見本のフォルダ>"
// 読むもの: assets/ の page-template.html と skill-output.css と skill-output-theme.js、references/一式の設定.schema.json、.tools/node_modules の Ajv、<見本のフォルダ> に書いた一式の設定と一式のファイルの有無
// 書くもの: <見本のフォルダ>/ の下の、一式の設定.json、見本/、入力/、e2e/、これだけお読みください.html
// 終了コード: 0 は書いた。1 は書けないか、Ajv がないか、見本の設定に外れがある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { render } from './render-page.mjs';
import { validate } from './validate-config.mjs';

const skill = (folder, text, result, group, handling = 'プロンプトで流す') => ({ フォルダの名前: folder, 説明: text, できるものの名前: result, 区分: group, 扱い: handling });
const file = (stage, kind, name, mark) => ({ 工程: stage, 種類: kind, 業務の名前: '返品', パス: `見本/${name}`, ...(mark ? { 印: mark } : {}) });
const mark = (文, 見た目 = 'ふつう') => ({ 文, 見た目 });

export const CONFIG = {
  一式の名前: 'テスト作成スキル一式',
  一式の説明: '業務の資料と設計書から、結合テストと総合テストのシナリオ、テストケース、E2E のテストコードを、Claude Code で作って実行するための一式です。',
  プロジェクトの名前: 'サンプル商店',
  確かめた日: '2027-01-15',
  確かめた範囲: { 業務: ['返品'], 工程: ['結合', '総合'] },
  渡すスキル: [
    skill('managing-test-input-definition', 'skill が読む資料の場所を、人が確かめて直す', '入力の定義.json', 'テストを作る', '実施済み'),
    skill('designing-business-flow-test-scenarios', '業務の資料と設計書から、テストのシナリオを作る', 'シナリオ一覧', 'テストを作る'),
    skill('designing-black-box-test-cases', 'シナリオから、テストケースを作る', 'テスト仕様書', 'テストを作る'),
    { ...skill('setting-up-test-case-provisional-values', 'AI が置いた仮の値を、人が確認して確定する', '値を確定したテスト仕様書', 'テストを作る', '実行のあとに使う'), 頼み方: [{ 名前: '結合', 文: '出力/返品/テストケース-結合.json の仮の値を確定して。' }] },
    skill('generating-e2e-users-template', 'アプリの既存の利用者から、E2E の利用者のファイルを作る', 'users.env のひな形', 'E2E で流す', '実施済み'),
    skill('setting-up-e2e-test-harness', 'アプリのリポジトリに、E2E を実行する仕組みを作る', 'e2e のフォルダ', 'E2E で流す'),
    skill('setting-up-e2e-test-data', 'テストケースごとに、E2E のテストデータを準備する', 'テストデータの計画', 'E2E で流す'),
    skill('automating-e2e-test-execution', 'テストケースから、E2E のテストを書いて実行する', '結果入りのテスト仕様書(利用者の呼び名が合うテストケースだけ)', 'E2E で流す'),
  ],
  見本の種類: [
    { 名前: 'E2E の結果', 説明: '結果入りのテスト仕様書。アプリのリポジトリの `e2e/reports/` にできる' },
    { 名前: 'E2E のテストコード', 説明: 'アプリのリポジトリの `e2e/cases/` にできる' },
    { 名前: 'テストケース', 説明: 'テスト仕様書。`出力/返品/` にできる' },
    { 名前: 'シナリオ', 説明: 'シナリオ一覧。`出力/返品/` にできる' },
  ],
  見本: ['結合', '総合'].flatMap((stage) => [
    file(stage, 'E2E の結果', `テスト仕様書-返品-${stage}-結果入り.html`),
    file(stage, 'E2E のテストコード', 'E2Eのテストコード/'),
    file(stage, 'テストケース', `テスト仕様書-返品-${stage}.html`, stage === '結合' ? 'E2E とは別の回' : undefined),
    file(stage, 'シナリオ', `シナリオ-返品-${stage}.html`),
  ]),
  補足資料: [
    { 名前: ['入力の定義.json', '入力の定義を確かめる.html'], 目的: 'skill が求める情報が、「サンプル商店」のどの資料にあるかの対応と、それを人が確かめる画面', 置く場所: 'プロジェクトのフォルダの `入力/`', パス: ['入力/入力の定義.json', '入力/入力の定義を確かめる.html'] },
    { 名前: ['業務の資料/', '設計書/'], 目的: 'skill が読む、業務の資料と設計書', 置く場所: 'プロジェクトのフォルダの `入力/資料/`', パス: ['入力/資料/業務の資料/', '入力/資料/設計書/'] },
    { 名前: ['条件の表/return.md'], 目的: '総合のシナリオに要る、「返品」の条件の表', 置く場所: 'プロジェクトのフォルダの `入力/資料/業務の資料/条件の表/`', パス: ['入力/資料/業務の資料/条件の表/return.md'] },
    { 名前: ['users.env'], 目的: 'E2E でログインする、テスト用の利用者の ID、役割、パスワード', 置く場所: 'アプリのリポジトリの `e2e/secrets/`', パス: ['e2e/secrets/users.env'] },
    { 名前: ['準備情報.json'], 目的: 'アプリの起動、ログイン、画面、DB について調べた結果', 置く場所: 'アプリのリポジトリの `e2e/info/`', パス: ['e2e/info/準備情報.json'] },
    { 名前: ['auth.setup.e2e.ts', 'users.mjs', 'fixtures.ts', 'data.ts', 'services/'], 目的: 'ログインの手順、利用者の引き方、結合と総合のテストデータを作る部品と消す部品', 置く場所: 'アプリのリポジトリの `e2e/lib/`', パス: ['e2e/lib/auth.setup.e2e.ts', 'e2e/lib/users.mjs', 'e2e/lib/fixtures.ts', 'e2e/lib/data.ts', 'e2e/lib/services/'] },
  ],
  用意するもの: [
    { 名前: 'OS', 条件: 'Linux。Windows では WSL' },
    { 名前: 'Claude Code', 条件: 'モデルは Opus' },
    { 名前: 'Node.js、npm', 条件: '22.22.3 以上の 22 系か、24.8.0 以上' },
    { 名前: 'git', 条件: 'アプリのリポジトリが、git のリポジトリであること' },
    { 名前: 'アプリ', 条件: '`http://localhost:3000/` で起動済み。`users.env` の利用者で、ログインできること' },
    { 名前: 'テスト用の DB', 条件: 'PostgreSQL。`localhost:5432` の `sample_shop`、利用者は `shop`。店長の承認待ちの「返品」の案件が、1 件あること(申請した人の名前は `店員 A`)' },
    { 名前: 'psql', 条件: 'ホームのフォルダの `.pgpass` で、パスワードを尋ねられずに、上の DB へつながること' },
  ],
  フォルダの図: [
    { 名前: 'プロジェクトのフォルダ', 説明: 'Claude Code を開く場所', 行: [
      { パス: 'テスト作成スキル一式/', 印: [mark('ここに置く', 'ここに置く'), mark('共有しない、コミットしない', '注意')] },
      { パス: '.claude/skills/', 印: [mark('設置でできる')] },
      { パス: '入力/', 印: [mark('設置でできる')] },
      { パス: '出力/', 印: [mark('実行でできる')] },
    ] },
    { 名前: 'アプリのリポジトリ', 説明: 'テストするアプリのソースがある場所', 行: [
      { パス: 'sample-shop/', 印: [mark('アプリのソース')] },
      { パス: 'e2e/', 印: [mark('設置で部品を置く')] },
      { パス: 'e2e/secrets/', 印: [mark('コミットしない', '注意')] },
      { パス: 'e2e/cases/、e2e/reports/', 印: [mark('実行でできる')] },
    ] },
  ],
  入力する値: [
    { 名前: '工程', 選べる値: ['結合', '総合'] },
    { 名前: 'アプリのリポジトリのパス', 例: 'projects/sample-shop' },
  ],
  プロンプト: {
    設置: [
      'テスト作成スキル一式/ の中身を、設置して。',
      '.claude/skills/ の skill は、いま開いているフォルダの .claude/skills/ へ写す。',
      '入力/ は、いま開いているフォルダの 入力/ へ写す。',
      'e2e/ は、{{アプリのリポジトリのパス}} の e2e/ へ写す。',
      'ファイルの中は開かずに、フォルダごと写す。',
      '写したら、{{アプリのリポジトリのパス}} の e2e/secrets/ が git に入らないように、除外の行を足して。',
      '写す先に同じ名前のファイルがあるときは、上書きせずに、その名前を知らせて。',
    ].join('\n'),
    実行: [
      '入力/入力の定義.json を使って、返品の{{工程}}テストのシナリオからテストケースまで作って。出力先は 出力/。',
      'できたら、{{アプリのリポジトリのパス}} に E2E テストを実行する仕組みを作って、',
      '出力/返品/テストケース-{{工程}}.json の E2E テストの準備をして、テストを書いて実行して。',
      'テスト用の環境は、http://localhost:3000/ で起動済みのものを、起動したまま使って。',
    ].join('\n'),
  },
  使うツール: [{ 名前: 'サンプル操作ツール', 用途: '画面の操作を自動で行う', 確かめた版: '1.0.0', ライセンス: 'サンプルライセンス', '出典の URL': 'https://example.com/sample-tool' }],
  注意: ['テスト用の DB で実行する。本番の DB では実行しない。', '`e2e/secrets/` のファイルは、共有しない。'],
  資料へのお願い: [{ 見出し: '返品の理由の一覧', いま: '理由の名前が画面ごとに違う', お願い: '理由の名前を 1 つの一覧にそろえる', 見本のパス: ['見本/テスト仕様書-返品-結合.html', '見本/テスト仕様書-返品-総合.html'] }],
};

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('引数が 1 個でない。node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。');
  process.exit(2);
}
try {
  const [out] = args;
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.writeFileSync(path.join(out, rel), text);
  };
  // / で終わるパスはフォルダなので、中に架空のファイルを 1 つ置く
  const put = (rel, text) => write(rel.endsWith('/') ? `${rel}架空.txt` : rel, text);
  for (const s of CONFIG.見本) put(s.パス, `<!doctype html><meta charset="utf-8"><title>架空の見本</title><p>${s.種類}の架空の見本</p>\n`);
  for (const m of CONFIG.補足資料) for (const p of m.パス) put(p, '架空の資料\n');
  write('一式の設定.json', JSON.stringify(CONFIG, null, 2) + '\n');
  const { config, problems } = validate(path.join(out, '一式の設定.json'), out);
  if (problems.length) throw new Error(problems.join(' / '));
  write('これだけお読みください.html', render(config));
} catch (e) {
  console.error(`見本を書けない(${e.message})。`);
  console.error('ユーザーが次にすること: 見本を書くフォルダに書けるかと、前提ツール(Ajv)が入っているかを確かめてから、もう一度実行する。');
  process.exit(1);
}
