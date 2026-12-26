#!/usr/bin/env node
// 目的: 見本を作るコマンドが使う、架空の貸出業務の文書、コード、テストを書く部品。仕様管理票の欄の状態(●、−、✕、空の欄、問い合わせ中)が機能ごとに違う見本にするため、7 つの機能を持つ
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: なし
// 書くもの: 呼び出し側が渡したフォルダの下の docs/、src/、tests/
// 終了コード: 0 は正常
import { isMain } from '../ledger-db.mjs';
import { put } from './ledger-fixture.mjs';

// 機能の名前ごとの記載。要件の番号(R-)、基本設計の番号(B-)、詳細設計の番号(P-)は文書の番号で、下流はこの番号で上流を指す
// 欄: req=[番号, 文]、bd=[番号, 文, 上流]、dd=[番号, 文, 上流]、code=[詳細設計, 関数の名前]、unit=[詳細設計, 名前]、it=[基本設計, 名前]、e2e=[要件, 名前]
export const FEATURES = [
  {
    name: '貸出', // すべての欄が ●
    req: [['R-101', '会員は、本を 1 回に 5 冊まで借りられる'], ['R-102', '貸出期間は 14 日とする']],
    bd: [['B-101', '受付画面で、会員証と本のバーコードを読み取って冊数を確かめる', 'R-101'], ['B-102', '貸出期限は、貸出日の 14 日後の日付にする', 'R-102']],
    dd: [['P-101', '借りている冊数が 5 冊未満かを確かめる', 'B-101'], ['P-102', '貸出日に 14 日を足した日付を保存する', 'B-102']],
    code: [['P-101', 'canBorrow'], ['P-102', 'dueDate']],
    unit: [['P-101', '4 冊借りている会員は借りられる'], ['P-102', '貸出期限は 14 日後になる']],
    it: [['B-101', '受付画面で貸出できる'], ['B-102', '貸出の明細に期限が出る']],
    e2e: [['R-101', '会員が本を 5 冊まで借りる'], ['R-102', '会員が期限を受け取る']],
  },
  {
    name: '返却', // すべての欄が ●
    req: [['R-201', '返却は、閉館時間外でも受け付ける']],
    bd: [['B-201', '返却の受付画面で、本のバーコードを読み取る', 'R-201']],
    dd: [['P-201', '本を返却済みにして、返却日を保存する', 'B-201']],
    code: [['P-201', 'returnBook']],
    unit: [['P-201', '返却日が保存される']],
    it: [['B-201', '返却を受け付ける']],
    e2e: [['R-201', '閉館後に本を返す']],
  },
  {
    name: '返却箱の回収', // 「基本設計に書かない」と承認済み(−)
    req: [['R-202', '返却箱の回収は、職員が毎朝行う']],
    bd: [], dd: [], code: [], unit: [], it: [],
    e2e: [['R-202', '翌朝に回収した本が返却になる']],
  },
  {
    name: '予約', // 基本設計がない(✕ と、その右の空の欄)
    req: [['R-301', '会員は、貸出中の本を予約できる']],
    bd: [], dd: [], code: [], unit: [], it: [],
    e2e: [['R-301', '会員が貸出中の本を予約する']],
  },
  {
    name: '会員登録', // コードがない
    req: [['R-401', '利用者は、窓口で会員登録できる']],
    bd: [['B-401', '登録画面で、氏名と住所を入力する', 'R-401']],
    dd: [['P-401', '同じ氏名と住所の会員がいないかを確かめる', 'B-401']],
    code: [],
    unit: [['P-401', '同じ氏名と住所は登録できない']],
    it: [['B-401', '登録画面で登録する']],
    e2e: [['R-401', '利用者が会員になる']],
  },
  {
    name: '延滞の通知', // 単体テストと総合テストがない
    req: [['R-501', '返却の期限を過ぎた会員に、通知を送る']],
    bd: [['B-501', '毎朝、期限を過ぎた貸出を一覧にして通知する', 'R-501']],
    dd: [['P-501', '期限が今日より前の貸出を取り出す', 'B-501']],
    code: [['P-501', 'findOverdue']],
    unit: [],
    it: [['B-501', '通知が送られる']],
    e2e: [],
  },
  {
    name: '蔵書の検索', // 下流の基本設計を「今は決めない」と答えた(問い合わせ中)
    req: [['R-601', '会員は、書名と著者名で本を探せる']],
    bd: [], dd: [], code: [], unit: [], it: [],
    e2e: [['R-601', '会員が書名で本を探す']],
  },
];

// 「基本設計に書かない」と承認する要件と、「今は決めない」と答える要件
export const NOT_WRITTEN = 'R-202';
export const UNDECIDED = 'R-601';

const table = (head, rows) => [`| 番号 | ${head} | 根拠 |`, '|---|---|---|', ...rows.map(([no, text, up]) => `| ${no} | ${text} | ${up ? `根拠: ${up}` : 'なし'} |`), ''];
const testFile = (rows, upper) => rows.map(([ref, name]) => `test('[${upper(ref)}] ${name}', () => {\n  run();\n});\n`).join('\n');

// withE2e を false にすると、総合テストをまだ書いていないプロジェクトになる(総合テストの列が対象外)
export function writeSampleProject(root, { withE2e = true } = {}) {
  // 仕様の番号は、読む順(ファイルの名前の順)に振られるので、ファイルの名前の頭に順番を付ける
  const no = (list, ref, prefix, width) => `${prefix}-${String(list.findIndex((x) => x[0] === ref) + 1).padStart(width, '0')}`;
  const all = (key) => FEATURES.flatMap((f) => f[key]);
  const reqNo = (r) => no(all('req'), r, 'REQ', 4);
  const bdNo = (b) => no(all('bd'), b, 'BD', 4);
  const ddNo = (p) => no(all('dd'), p, 'DD', 5);
  FEATURES.forEach((f, i) => {
    const head = `${i + 1}_${f.name}.md`;
    put(root, `docs/要件/${head}`, [`# ${f.name}`, '', '## 要件', '', ...table('要件', f.req)].join('\n'));
    if (f.bd.length) put(root, `docs/基本設計/${head}`, [`# ${f.name}`, '', '## 設計', '', ...table('設計', f.bd)].join('\n'));
    if (f.dd.length) put(root, `docs/詳細設計/${head}`, [`# ${f.name}`, '', '## 処理', '', ...table('処理', f.dd)].join('\n'));
    if (f.code.length) put(root, `src/${i + 1}.ts`, f.code.map(([p, name]) => `// @impl ${ddNo(p)}\nexport function ${name}() {\n  return true;\n}\n`).join('\n'));
    if (f.unit.length) put(root, `tests/unit/${i + 1}.test.ts`, testFile(f.unit, ddNo));
    if (f.it.length) put(root, `tests/integration/${i + 1}.test.ts`, testFile(f.it, bdNo));
    if (withE2e && f.e2e.length) put(root, `tests/e2e/${i + 1}.spec.ts`, testFile(f.e2e, reqNo));
  });
  // 仕様につながらない関数とテスト(列の見出しを押すと、一覧に出る)
  // 承認の候補を 11 件以上にして、組に分ける表示の見本も出す
  put(root, 'src/9_util.ts', ['formatDate', 'formatCard', 'formatTitle', 'formatCount'].map((name) => `export function ${name}(value: string) {\n  return value;\n}\n`).join('\n'));
  put(root, 'tests/unit/9_util.test.ts', "test('日付の表示の形', () => {\n  formatDate('x');\n});\n");
  put(root, 'docs/基本設計/画面一覧.docx', 'docx は読めない拡張子の見本\n');
}

if (isMain(import.meta.url)) process.exit(0);
