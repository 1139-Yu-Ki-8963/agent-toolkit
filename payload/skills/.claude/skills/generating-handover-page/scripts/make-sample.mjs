#!/usr/bin/env node
// 目的: 架空の一式(サンプル商店の返品の受付)を見本のフォルダに書き、説明の HTML を作って見本として置く
// 引数: "<見本のフォルダ>"
// 読むもの: assets/ のひな形と見た目の部品、references/一式の設定.schema.json、.tools/node_modules の Ajv、<見本のフォルダ> に書いた一式の設定と一式のファイルの有無
// 書くもの: <見本のフォルダ>/ の下の、一式の設定.json、見本/、補足資料/、これだけお読みください.html
// 終了コード: 0 は書いた。1 は書けないか、Ajv がないか、見本の設定に外れがある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { render } from './render-page.mjs';
import { validate } from './validate-config.mjs';

const skill = (folder, text, result, group, handling) => ({ フォルダの名前: folder, 説明: text, できるものの名前: result, 区分: group, 扱い: handling });
const sample = (stage, kind, file) => ({ 工程: stage, 種類: kind, 業務の名前: '返品', パス: `見本/${stage}/返品/${file}`, できる場所: 'docs/テスト の下' });

export const CONFIG = {
  プロジェクトの名前: 'サンプル商店の返品の受付',
  確かめた日: '2026-12-01',
  確かめた範囲: { 業務: ['返品'], 工程: ['結合', '総合'] },
  渡すスキル: [
    skill('generating-test-cases-sample', '返品の画面の設計書を、テストケースにする', 'テストケース', 'テストを作る', 'プロンプトで流す'),
    skill('setting-up-test-data-sample', '返品の受付で使うデータを、登録する', 'テストデータ', 'テストの準備', '実施済み。補足資料で渡す'),
    { ...skill('fixing-test-cases-sample', '指摘を受けたテストケースを、直す', '直したテストケース', 'テストを直す', '必要なときに使う'), 頼み方の文: 'テストケースの指摘の一覧から、テストケースを直して。' },
  ],
  見本: [
    sample('結合', 'テストケース', 'テストケース.md'),
    sample('結合', 'E2E の結果', 'E2Eの結果.html'),
    sample('結合', 'E2E のテストコード', '返品.spec.js'),
    sample('総合', 'シナリオ', 'シナリオ.md'),
  ],
  補足資料: [
    { 名前: '返品の流れ', 目的: '返品の受付の順を、テストケースに反映する', 置く場所: 'docs/業務 の下', パス: '補足資料/店の 決まり/返品の 流れ.md' },
  ],
  用意するもの: [
    { 名前: 'アプリの URL', 条件: '手元で開ける返品の受付の画面' },
    { 名前: 'DB', 条件: 'テスト用のデータを入れてよい DB' },
    { 名前: 'アプリのリポジトリのフォルダ', 条件: 'sample-shop のフォルダ' },
  ],
  入力する値: [
    { 名前: '工程', 選べる値: ['結合', '総合'] },
    { 名前: 'アプリのリポジトリのパス' },
    { 名前: '一式のフォルダのパス' },
  ],
  プロンプト: {
    設置: '{{一式のフォルダのパス}} のスキルを {{アプリのリポジトリのパス}} の .claude/skills に置いて、補足資料を置く場所に写して。',
    実行: '{{アプリのリポジトリのパス}} で、{{工程}}テストのテストケースの作成から E2E の実行までを順に流して。',
  },
  使うツール: [{ 名前: 'サンプル操作ツール', 用途: '画面の操作を自動で行う', 確かめた版: '1.0.0', ライセンス: 'サンプルライセンス', '出典の URL': 'https://example.com/sample-tool' }],
  注意: ['テスト用の DB で実行する。本番の DB では実行しない。'],
  資料へのお願い: [{ 見出し: '返品の理由の一覧', いま: '理由の名前が画面ごとに違う', お願い: '理由の名前を 1 つの一覧にそろえる', 見本のパス: '見本/結合/返品/テストケース.md' }],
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
  for (const s of CONFIG.見本) write(s.パス, `${s.種類}の架空の見本\n`);
  for (const m of CONFIG.補足資料) write(m.パス, `${m.名前}の架空の資料\n`);
  write('一式の設定.json', JSON.stringify(CONFIG, null, 2) + '\n');
  const { config, problems } = validate(path.join(out, '一式の設定.json'), out);
  if (problems.length) throw new Error(problems.join(' / '));
  write('これだけお読みください.html', render(config));
} catch (e) {
  console.error(`見本を書けない(${e.message})。`);
  console.error('ユーザーが次にすること: 見本を書くフォルダに書けるかと、前提ツール(Ajv)が入っているかを確かめてから、もう一度実行する。');
  process.exit(1);
}
