#!/usr/bin/env node
// 目的: 見本の結果入りのテストケースの JSON(scripts/tests/見本の JSON/テストケース-結果-1.json。架空の注文の一覧と詳細)から、結果入りのテスト仕様書の見本の HTML を書く(見本を作るコマンド。guide.html の「skill出力の見本」が使う)
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトの tests/見本の JSON/テストケース-結果-1.json と assets/skill-output.css(render-html.js が読む)
// 書くもの: <見本のフォルダ>/テスト仕様書-結合-1.html(見本のフォルダがないときは作る)
// 終了コード: 0 は書けた、1 は render-html.js が失敗した、2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [dir, ...extra] = process.argv.slice(2);
if (!dir || extra.length > 0) { console.error('呼び出しの誤り: node scripts/make-sample.mjs "<見本のフォルダ>"'); process.exit(2); }
const out = path.join(dir, 'テスト仕様書-結合-1.html');
fs.mkdirSync(dir, { recursive: true });
const r = spawnSync(process.execPath, [path.join(here, 'render-html.js'), path.join(here, 'tests', '見本の JSON', 'テストケース-結果-1.json'), out], { encoding: 'utf8' });
if (r.status !== 0) { console.error(`render-html.js が終了コード ${r.status} で終わった: ${(r.stderr || r.stdout).split('\n').find(Boolean) ?? '出力なし'}`); process.exit(1); }
console.log(`書いた: ${out}`);
