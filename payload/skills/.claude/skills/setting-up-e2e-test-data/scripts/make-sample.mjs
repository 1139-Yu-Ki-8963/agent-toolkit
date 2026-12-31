#!/usr/bin/env node
// 目的: 架空のアプリ「注文の店」の準備情報(assets/準備情報.json)で build-preparation-info.mjs を流し、最終出力の見本(準備情報と、準備情報の HTML)を書く。日時と乱数を持たないので、流すたびに同じ中身になる
// 引数: "<見本のフォルダ>"
// 読むもの: このスクリプトの 1 つ上の assets/準備情報.json、../共通/scripts/number-preparation-items.mjs と ../共通/scripts/build-preparation-info.mjs が読むもの、決まり/まとめ.sql/見本の失敗.sql
// 書くもの: <見本のフォルダ>/e2e/info/準備情報.json、<見本のフォルダ>/e2e/reports/準備情報.html
// 終了コード: 0 は見本を書いた。2 は引数の誤りか、build-preparation-info.mjs が 0 で終わらなかった
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { numberItems } from '../../共通/scripts/number-preparation-items.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error('使い方: node scripts/make-sample.mjs "<見本のフォルダ>"。見本を書くフォルダを 1 つ渡してください。');
  process.exit(2);
}
const e2e = path.join(out, 'e2e');
fs.mkdirSync(path.join(e2e, 'info'), { recursive: true });
// 最終出力の準備情報と同じく、項目の識別と番号を補ってから書く
fs.writeFileSync(path.join(e2e, 'info', '準備情報.json'), `${JSON.stringify(numberItems(JSON.parse(fs.readFileSync(path.join(here, '..', 'assets', '準備情報.json'), 'utf8'))), null, 2)}\n`);
const r = spawnSync(process.execPath, [path.join(here, '../../共通/scripts/build-preparation-info.mjs'), e2e], { encoding: 'utf8' });
// 止めるかと、止まる文と、終了コードは 決まり/まとめ.sql/見本の失敗.sql が決める
const [p] = judgeSync({ rules: path.join(here, '決まり/まとめ.sql/見本の失敗.sql'), inputs: { 実行: { 中身: { 終了コード: String(r.status), 出力: String(r.stdout + r.stderr).trim() } } }, 守る: ['実行'] }).問題;
if (p) {
  console.error(p.理由);
  process.exit(p.終了);
}
