#!/usr/bin/env node
// 目的: 決まり(決まり/まとめ.sql/前提の確かめ.sql、決まり/まとめ.sql/権限の材料.sql、決まり/まとめ.sql/補った版.sql、決まり/まとめ.sql/補った版の確かめ.sql)を流すテストが使う、呼び方と、同じ入力の作り方
// 引数: なし(import して使う)
// 読むもの: 見本を作る make-sample.mjs と、共通の inventory-file.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(プロセスの終わりに消す)
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TINY_PNG, sampleInventory, sampleMeasured } from '../make-sample.mjs';
import { packInventory } from '../../../共通/scripts/inventory-file.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
const run = (script, ...args) => spawnSync(process.execPath, [path.join(HERE, '..', script), ...args], { encoding: 'utf8' });
const write = (sql, ...args) => run('../../共通/scripts/shared/書き出す.mjs', sql, '--事実', '測定の事実.mjs', ...args);
export const prerequisites = (...a) => run('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/前提の確かめ.sql', '動作:=前提', ...['プロジェクト', '一時'].slice(0, a.length).map((k, i) => `${k}:=${a[i]}`));
export const accessSources = (...a) => run('../../共通/scripts/shared/書き出す.mjs', '決まり/まとめ.sql/権限の材料.sql', '動作:=材料', ...a.map((v, i) => `${['プロジェクト', 'e2e', '一時'][i] ?? `画面${i - 2}`}:=${v}`));
export const build = (s) => write('決まり/まとめ.sql/補った版.sql', '動作:=補う', ...(s ? [`元:=${s.orig}`, `一時:=${s.temp}`, `結果:=${s.out}`, '日時:=2026-01-01T00:01:00'] : []));
export const checkAugmented = (s, ...screens) => write('決まり/まとめ.sql/補った版の確かめ.sql', '動作:=確かめる', `結果:=${s.out}`, `元:=${s.orig}`, `一時:=${s.temp}`, `プロジェクト:=${s.project}`, ...screens.map((p, i) => `画面${i + 1}:=${p}`));
export const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
export const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), '補った版-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// 元の結果のフォルダ、一時フォルダ(測定の一覧と測定の JSON と写真)、結果のフォルダを作る
export function setup() {
  const root = fs.mkdtempSync(path.join(tmp, 'p-'));
  const project = path.join(root, 'project');
  const orig = path.join(project, 'design-inventory-results', '2026-01-01-0000');
  fs.mkdirSync(orig, { recursive: true });
  fs.writeFileSync(path.join(orig, '画面の見た目の現状調査結果.json'), `${JSON.stringify(packInventory(sampleInventory()), null, 2)}\n`);
  // 見本の引用がある、プロジェクトのファイル
  for (const [rel, text] of [['app/css/main.css', '/* 1 */\nbody {\n  color: #333333;\n  font-size: 14px;\n}\n'], ['docs/auth.md', '# 権限\n\n## 店員\n\n- 店員は、注文の検索(/orders/search)を開ける。\n']]) {
    fs.mkdirSync(path.dirname(path.join(project, rel)), { recursive: true });
    fs.writeFileSync(path.join(project, rel), text);
  }
  fs.writeFileSync(path.join(orig, '画面の見た目の現状調査結果.html'), '<p>元の報告</p>\n');
  const temp = path.join(root, 'temp');
  fs.mkdirSync(path.join(temp, '測定'), { recursive: true });
  const m = sampleMeasured();
  const list = { 測った画面: [], 測れなかった画面: m.測れなかった画面 };
  m.測った画面.forEach((s, i) => {
    const name = `測定/00${i + 1}-${s.利用者.名前}`;
    fs.writeFileSync(path.join(temp, `${name}.json`), JSON.stringify({ 版: 'screenMeasure/v1', 画面のパス: s.画面のパス, 利用者: s.利用者.名前, 開いたか: true, 理由: null, 最終のパス: s.最終のパス, 応答の状態: 200, 幅: s.幅, 高さ: s.高さ, 写真: null, 要素: s.要素 }));
    fs.writeFileSync(path.join(temp, `${name}.png`), TINY_PNG);
    const { 要素, 写真ファイル, ...rest } = s;
    list.測った画面.push({ ...rest, 測った要素の数: s.要素.length, 結果ファイル: `${name}.json`, 写真ファイル: `${name}.png` });
  });
  fs.writeFileSync(path.join(temp, '測定の一覧.json'), JSON.stringify(list));
  fs.writeFileSync(path.join(temp, '元の結果の指紋.json'), JSON.stringify({ json: sha(path.join(orig, '画面の見た目の現状調査結果.json')), html: sha(path.join(orig, '画面の見た目の現状調査結果.html')), フォルダ: orig }));
  return { project, orig, temp, out: path.join(project, 'design-inventory-results', '2026-01-01-0001') };
}
