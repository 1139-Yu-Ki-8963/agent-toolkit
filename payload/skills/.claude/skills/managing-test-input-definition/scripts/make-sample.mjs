#!/usr/bin/env node
// 目的: 架空の返品の例で、入力の定義、確認の画面、結果の報告の見本を作る
// 引数: <見本のフォルダ>
// 読むもの: assets/表示の名前.json、隣のシナリオのスキルの references(run.mjs を通して読む)、assets の言葉の一覧と共通の CSS と JS
// 書くもの: <見本のフォルダ> の 入力の定義.json、入力の定義を確かめる.html、結果の報告.txt
// 終了コード: 0 は書けた。1 は作れない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { run } from './run.mjs';

const dir = process.argv[2];
if (!dir) {
  console.error('理由: 見本のフォルダの引数が無い\nユーザーが次にすること: 見本のフォルダのパスを添えて実行する');
  process.exit(2);
}
fs.mkdirSync(dir, { recursive: true });
const def = '入力の定義.json';
fs.rmSync(path.join(dir, def), { force: true });
const fix = [{ '直し': '資料を足す', '工程': '結合', '情報': '承認や画面遷移の経路', '種類': '業務の資料', 'パス': '返品/業務フロー.md' }];
const made = run('新しく作る', def, '', path.resolve(dir));
const fixed = made.code === 0 ? run('直す', def, JSON.stringify(fix), path.resolve(dir)) : made;
if (fixed.code !== 0) {
  console.error(`理由: 見本を作れない(${fixed.lines.join(' / ')})\nユーザーが次にすること: 言葉の一覧を確かめる`);
  process.exit(1);
}
fs.writeFileSync(path.join(dir, '結果の報告.txt'), fixed.lines.join('\n') + '\n');
