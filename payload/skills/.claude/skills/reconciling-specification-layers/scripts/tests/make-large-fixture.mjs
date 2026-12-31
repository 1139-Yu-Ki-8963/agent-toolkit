#!/usr/bin/env node
// 目的: 100 万行規模の設計の文書、コード、テストのファイル(要件 2,687 件、コード 1,159,292 行以上)を、テストのたびに指定のフォルダへ作る。決まった種の乱数で作るので、何度作っても同じ中身になる。作ったファイルは、スキルのフォルダに置かず、コミットしない。引数がないときは、何も作らずに終了コード 0 で終わる(テストの一覧を流す実行が、引数なしで流すため)
// 引数: "<出力のフォルダ>"(なし のときは何もしない)
// 読むもの: なし
// 書くもの: <出力のフォルダ>/docs/、src/、tests/ の下のファイル。標準出力に JSON({"要件", "基本設計", "詳細設計", "関数", "コードの行", "テストケース", "ファイル"})
// 終了コード: 0 は作った(引数がないときも 0)。2 は出力のフォルダに書けない
import fs from 'node:fs';
import path from 'node:path';
import { 直接か } from '../../../共通/scripts/shared/動作を選ぶ.mjs';

const FEATURES = ['会員登録', '会員証', 'ログイン', '貸出', '返却', '予約', '延滞', '蔵書検索', '蔵書登録', '除籍', '寄贈受入', '相互貸借', '督促', '通知', '利用統計', '館内端末', '自動貸出機', '書誌連携', '電子書籍', '読書記録', 'イベント', '施設予約', '複写申請', 'レファレンス', '職員管理', '権限', '監査ログ', '帳票', 'バックアップ', '外部認証', '料金', '決済', '多言語', 'アクセシビリティ', '障害者サービス', '移動図書館', '学校連携', '分館', 'システム設定', 'データ移行'];
const VERBS = ['受け付ける', '確かめる', '記録する', '表示する', '通知する', '止める', '計算する', '保存する', '検索する', '送る'];
const OBJS = ['申込', '会員の状態', '期限', '冊数', '履歴', '予約の順番', '料金', '書誌', '利用者の権限', '操作の記録'];
export const TARGET = { 要件: 2687, コードの行: 1159292 };

export function makeLargeFixture(root) {
  // 何度作っても同じ中身にするために、種を決められない Math.random の代わりに、決まった種から掛け算と剰余で 0 以上 1 未満の数の並びを作る(線形合同法)
  let seed = 20261218;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pad = (n, w) => String(n).padStart(w, '0');
  const files = new Map();
  const add = (rel, text) => files.set(rel, (files.get(rel) ?? '') + text);
  // 機能ごとの要件の数を、合計が 2,687 件になるようにそろえる
  const counts = FEATURES.map(() => int(30, 100));
  let diff = TARGET.要件 - counts.reduce((a, b) => a + b, 0);
  for (let i = 0; diff !== 0; i = (i + 1) % counts.length) { const d = diff > 0 ? 1 : -1; if (counts[i] + d >= 30 && counts[i] + d <= 140) { counts[i] += d; diff -= d; } }
  // 目的の語と動詞が同じ順で並ばないように、動詞は 7 つずつ飛ばして選ぶ
  const sentence = (f, k) => `${f}の項目 ${k} で、${OBJS[k % OBJS.length]}を${VERBS[(k * 7) % VERBS.length]}`;
  let r = 0; let b = 0; let d = 0; let fnNo = 0; let codeLines = 0; let tests = 0;
  const fn = (name, ref, lines) => {
    const body = [];
    for (let i = 0; i < lines - 4; i++) body.push(`  total += a * ${int(2, 9999)};`);
    const text = `${ref ? `// @impl ${ref}\n` : ''}export function ${name}(a: number): number {\n  let total = 0;\n${body.join('\n')}\n  return total;\n}\n\n`;
    codeLines += text.split('\n').length - 1;
    return text;
  };
  const test = (file, ref, f, k) => { tests++; add(file, `test('[${ref}] ${sentence(f, k)}', () => {\n  run(${k});\n});\n\n`); };
  FEATURES.forEach((f, fi) => {
    const nn = pad(fi + 1, 2);
    add(`docs/要件/${nn}_${f}.md`, `# ${f}の要件\n\n## 要件\n\n| 番号 | 要件 |\n|---|---|\n`);
    add(`docs/基本設計/${nn}_${f}.md`, `# ${f}の基本設計\n\n## 設計\n\n| 番号 | 設計 |\n|---|---|\n`);
    const ddRows = [];
    const tail = [];
    for (let i = 0; i < counts[fi]; i++) {
      const req = ++r;
      const reqNo = `REQ-${pad(req, 4)}`;
      add(`docs/要件/${nn}_${f}.md`, `| R-${req} | ${sentence(f, req)} |\n`);
      // 疎通の抜けも見本に入るように、下の層の記載とテストを、決まった割合で作らずに残す
      const reqRoll = rnd();
      if (reqRoll >= 0.035) {
        for (let j = int(1, 2); j > 0; j--) {
          const bd = ++b;
          const bdNo = `BD-${pad(bd, 4)}`;
          add(`docs/基本設計/${nn}_${f}.md`, `| B-${bd} | ${sentence(f, bd + 3)}。根拠: R-${req} |\n`);
          if (rnd() < 0.97) tail.push(() => test(`tests/integration/${nn}-${f}.test.ts`, bdNo, f, bd));
          if (rnd() >= 0.02) for (let k = int(1, 4); k > 0; k--) ddRows.push({ bd, text: sentence(f, bd * 5 + k) });
        }
      }
      if (rnd() < 0.95) tail.push(() => test(`tests/e2e/${nn}-${f}.spec.ts`, reqNo, f, req));
    }
    // 詳細設計は、8 つの文書に、順に並べて書く(番号の順と文書の順を合わせる)
    const per = Math.max(1, Math.ceil(ddRows.length / 8));
    const dds = ddRows.map((x) => ({ ...x, dd: ++d }));
    dds.forEach((x, i) => {
      const doc = `docs/詳細設計/${nn}_${f}/処理${pad(Math.floor(i / per) + 1, 2)}.md`;
      if (!files.has(doc)) add(doc, `# ${f}の処理 ${Math.floor(i / per) + 1}\n\n## 処理\n\n| 番号 | 処理 |\n|---|---|\n`);
      add(doc, `| P-${x.dd} | ${x.text}。根拠: B-${x.bd} |\n`);
      const ddNo = `DD-${pad(x.dd, 5)}`;
      // コードと単体テストの抜けも、決まった割合で入れる
      if (rnd() >= 0.025) for (let m = int(1, 3); m > 0; m--) add(`src/${nn}-${f}/mod${pad(int(1, 25), 2)}.ts`, fn(`fn${++fnNo}`, ddNo, int(25, 60)));
      if (rnd() < 0.96) test(`tests/unit/${nn}-${f}/mod${pad(int(1, 25), 2)}.test.ts`, ddNo, f, x.dd);
    });
    for (const t of tail) t();
  });
  // 番号を持たない関数(仕様につながらない関数)。コードの行が目標に届くまで足す
  const unnumbered = (i) => {
    // 関数の多いファイルと少ないファイルの両方ができるように、乱数を 3 乗して小さい番号に多く集める。置く先は、共通のフォルダと機能のフォルダに交互に分ける
    const k = Math.floor(rnd() ** 3 * 200);
    const file = i % 2 ? `src/common/util${pad(k, 3)}.ts` : `src/${pad((k % 40) + 1, 2)}-${FEATURES[k % 40]}/legacy${pad(k % 7, 2)}.ts`;
    add(file, fn(`util${i}`, null, int(25, 60)));
  };
  for (let i = 0; i < 10000 || codeLines < TARGET.コードの行; i++) unnumbered(i);
  for (const [rel, text] of files) {
    const p = path.join(root, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, rel.startsWith('tests/') ? `import { test } from 'node:test';\n\n${text}` : text);
  }
  return { 要件: r, 基本設計: b, 詳細設計: d, 関数: fnNo + 10000, コードの行: codeLines, テストケース: tests, ファイル: files.size };
}

const out = process.argv[2];
if (直接か(import.meta.url) && out) {
  try {
    fs.mkdirSync(out, { recursive: true });
    console.log(JSON.stringify(makeLargeFixture(out)));
  } catch (e) {
    console.error(`理由: ${out} に見本のファイルを書けない(${e.message})`);
    console.error('ユーザーが次にすること: 出力のフォルダに書けるかを確かめてから、もう一度実行する');
    process.exit(2);
  }
}
