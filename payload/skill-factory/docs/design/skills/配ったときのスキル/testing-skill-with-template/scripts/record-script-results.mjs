#!/usr/bin/env node
// 目的: 実行者が実行したスクリプトで確かめるケースのコマンドの終了コードから、ケースごとの合否と根拠を決めて、スクリプトで確かめるテストの合否.json に書き、すべて合格かで終了コードを分ける
// 引数: "<一時フォルダのパス>" "<終了コードの JSON>"({"<ケースの番号>": <終了コード>, ...}。コマンドがないケースは持たなくてよい)
// 読むもの: <一時フォルダのパス>/テスト計画書の内容.json の欄「スクリプトで確かめるケース」
// 書くもの: <一時フォルダのパス>/スクリプトで確かめるテストの合否.json(ケースの番号の小さい順の、ケース、合否、根拠の配列)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて合格(スクリプトで確かめるケースが 0 件のときも 0)。3 は合格でない件がある。1 は中止(終了コードが渡されていないケースがある)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const [tmp, json] = process.argv.slice(2);
let codes;
try {
  codes = JSON.parse(json);
  if (!codes || typeof codes !== 'object' || Array.isArray(codes)) throw new Error('対応の形でない');
} catch {
  codes = null;
}
if (!tmp || !codes || !fs.existsSync(path.join(tmp, 'テスト計画書の内容.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/record-script-results.mjs "<一時フォルダのパス>" \'{"<ケースの番号>": <終了コード>}\' の形で実行してください。\n');
  process.exit(2);
}
const plan = JSON.parse(fs.readFileSync(path.join(tmp, 'テスト計画書の内容.json'), 'utf8'));
const results = [];
const missing = [];
for (const c of plan.スクリプトで確かめるケース) {
  if (c.コマンド === null) {
    results.push({ ケース: c.ケース, 合否: '判定できない', 根拠: c.根拠 });
    continue;
  }
  const code = codes[c.ケース];
  if (!Number.isInteger(code)) {
    missing.push(c.ケース);
    continue;
  }
  results.push({ ケース: c.ケース, 合否: code === 0 ? '合格' : '不合格', 根拠: `終了コード ${code}` });
}
if (missing.length > 0) {
  process.stderr.write(`理由: スクリプトで確かめるケース ${missing.join('、')} の終了コードが渡されていない。\nユーザーが次にすること: そのケースのコマンドを実行し、終了コードを追加して、もう一度実行する。\n`);
  process.exit(1);
}
fs.writeFileSync(path.join(tmp, 'スクリプトで確かめるテストの合否.json'), JSON.stringify(results, null, 2) + '\n');
process.exit(results.every((r) => r.合否 === '合格') ? 0 : 3);
