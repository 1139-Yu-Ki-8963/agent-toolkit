#!/usr/bin/env node
// 目的: 架空の依頼(作業の名前「ログの要約」、段階 1、要件定義書の下書きの承認)の state.json のキーの値を、make-state-json.mjs と同じ部品で assets/state.json の雛形.json の並びと書き方にして、state.json の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: ../assets/state.json の雛形.json
// 書くもの: <見本のフォルダ>/output/2026-12-09-1030/ui/state.json
// 終了コード: 0 は書いた。2 は引数の誤りか、雛形を読めない
import fs from 'node:fs';
import path from 'node:path';
import { TEMPLATE_PATH, templateLayout, buildStateText } from './lib-state.mjs';

const [outArg] = process.argv.slice(2);
if (!outArg) {
  process.stderr.write('理由: 引数が足りない。\nユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
let template;
try { template = fs.readFileSync(TEMPLATE_PATH, 'utf8'); } catch {
  process.stderr.write(`理由: ${TEMPLATE_PATH} を読めない。\nユーザーが次にすること: スキルを入れ直してから、もう一度実行してください。\n`);
  process.exit(2);
}

const stages = ['要件定義書', '分割設計書', '構成の案', 'SKILL.md', '照合の指摘の一覧', 'テスト計画書', 'シナリオテストの表', '判定の記録'];
// 段階 1 の見本では、雛形のキーのうち、下に値を書かないキー(段階 2 から 8 で追加するキーを含む)をすべて null とする
const values = Object.fromEntries(templateLayout(template).keys.map((k) => [k, null]));
Object.assign(values, {
  workName: 'ログの要約',
  stage: 1,
  artifacts: stages.map((name, i) => ({ stage: i + 1, name, status: i === 0 ? '承認待ち' : '未着手' })),
  figures: [],
  documentPath: '要件定義書.md',
  decision: { question: '要件定義書の下書きを承認しますか。', choices: ['承認する(推奨)', '直す点を伝える', 'やめる'], replies: [] },
  downloads: [],
});

const dir = path.join(path.resolve(outArg), 'output', '2026-12-09-1030', 'ui');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'state.json'), buildStateText(values, template));
