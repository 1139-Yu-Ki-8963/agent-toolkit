#!/usr/bin/env node
// 目的: アプリのリポジトリに、setting-up-e2e-test-harness が作った e2e/(設定、lib/run-e2e.mjs、lib/users.mjs、ログインの setup、準備情報、記録、e2e の道具)があり、準備の検査に合格していることと、調べるスキルの結果(design-inventory-results/ の下の、欄「画面の測定」を持たない、いちばん新しい日時のフォルダ)があることを確かめ、元の結果の指紋を一時フォルダに書く
// 引数: "<アプリのリポジトリ>" "<一時フォルダのパス>"
// 読むもの: <アプリのリポジトリ>/e2e/ の上の 8 つのファイルとフォルダ(e2e/info/準備情報.json の欄「プロジェクトが持つ部品」の lastCheck を含む)、<アプリのリポジトリ>/design-inventory-results/ の日時のフォルダの 画面の見た目の現状調査結果.json と .html、references/ の 画面の見た目の現状調査結果.schema.json と 画面の見た目の現状調査結果.つながり.json(inventory-file.mjs 経由)、元の結果の指紋.schema.json(temp-json.mjs 経由)
// 書くもの: <一時フォルダのパス>/元の結果の指紋.json(元の JSON と HTML の sha256)。標準出力に {"e2eのフォルダ", "元の結果のフォルダ"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は前提がそろっている。1 は e2e/ がないか準備の検査に合格していない、または調べるスキルの結果がないか、読めないか、古い形か、形か引用が合わない。2 は呼び出しの誤りか、元の結果の指紋.json を書けないか確かめられない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INVENTORY_NAME, InventoryError, inventoryLinks, isOldForm, oldFormStop, readInventory, REMAKE } from './inventory-file.mjs';
import { TempError, writeTemp } from './temp-json.mjs';

const slash = (p) => p.split(path.sep).join('/');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
export const NEED = ['e2e.config.ts', 'lib/run-e2e.mjs', 'lib/users.mjs', 'lib/auth.setup.e2e.ts', 'info/準備情報.json', 'info/記録.json', 'node_modules/e2e/package.json'];
export const E2E_NEXT = 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る';
export const INVENTORY_NEXT = 'reporting-repository-design-inventory を先に流す';

// 前提の確かめ。合格のときは { e2e, original } を、合格でないときは { reason, next } を返す
export function check(project) {
  const e2e = path.join(project, 'e2e');
  if (!fs.statSync(e2e, { throwIfNoEntry: false })?.isDirectory()) return { reason: `${slash(e2e)} がない(e2e/ の仕組みがない)`, next: E2E_NEXT };
  const missing = NEED.filter((f) => !fs.existsSync(path.join(e2e, f)));
  if (missing.length) return { reason: `e2e/ に ${missing.join('、')} がない(準備の検査に合格していない)`, next: E2E_NEXT };
  let info;
  try { info = JSON.parse(fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8')); } catch (e) { return { reason: `e2e/info/準備情報.json を読めない(${String(e.message).split('\n')[0]})`, next: E2E_NEXT }; }
  const failed = (info['プロジェクトが持つ部品'] ?? []).filter((p) => !String(p.lastCheck ?? '').startsWith('合格'));
  if (failed.length) return { reason: `e2e/ の準備の検査に合格していない(${failed.map((p) => `${p.file}: ${p.lastCheck}`).join('、')})`, next: E2E_NEXT };
  const base = path.join(project, 'design-inventory-results');
  // 結果のフォルダの名前は日時の形(例: 2026-01-01-0900)なので、ほかの名前のフォルダを除き、名前の大きい順に並べて、いちばん新しい結果から見る
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(d)).sort().reverse() : [];
  for (const d of dirs) {
    const f = path.join(base, d, INVENTORY_NAME);
    if (!fs.existsSync(f)) continue;
    let data;
    // 読めない結果を飛ばして前の日時の結果に戻ると、古い画面に測った値を補うので、止まる。理由と次にすることの文の終わりの「。」は、呼び出し元が付けるので除く。
    try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return { reason: `いちばん新しい調べるスキルの結果 ${slash(f)} を読めない(${String(e.message).split('\n')[0]})`, next: REMAKE.replace(/。$/, '') }; }
    if (data.画面の測定 !== undefined) continue;
    // いちばん新しい結果が古い形のときは、前の日時の結果に戻らずに、流し直す案内で止まる。文の終わりの「。」は、呼び出し元が付けるので除く。
    if (isOldForm(data)) { const old = oldFormStop(f); return { reason: old.reason.replace(/。$/, ''), next: old.next.replace(/。$/, '') }; }
    return { e2e, original: path.join(base, d) };
  }
  return { reason: '調べるスキルの結果(design-inventory-results/ の下の画面の見た目の現状調査結果.json)がない', next: INVENTORY_NEXT };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2) return stop(2, 'check-prerequisites.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-prerequisites.mjs" "<アプリのリポジトリ>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const r = check(path.resolve(argv[0]));
  if (r.reason) return stop(1, `${r.reason}。`, `${r.next}。`);
  // 測り終えてから外れが見つかるのを防ぐため、元の結果の形と引用を、測る前に確かめる。
  const originalFile = path.join(r.original, INVENTORY_NAME);
  try { readInventory(originalFile); } catch (e) {
    if (!(e instanceof InventoryError)) throw e;
    return stop(1, e.reason, e.next);
  }
  const links = inventoryLinks(originalFile, path.resolve(argv[0]));
  if (links.code !== 0) return stop(1, `元の結果 ${slash(originalFile)} の引用が、今のファイルと合わない(${links.lines.slice(0, 3).join('、')})。`, REMAKE);
  const html = path.join(r.original, '画面の見た目の現状調査結果.html');
  const fp = { json: sha(originalFile), html: fs.existsSync(html) ? sha(html) : null, フォルダ: slash(r.original) };
  try { writeTemp('元の結果の指紋', path.join(argv[1], '元の結果の指紋.json'), fp); } catch (e) {
    if (e instanceof TempError) return stop(2, e.reason, e.next);
    return stop(2, `元の結果の指紋.json を書けない(${String(e.message).split('\n')[0]})。`, '一時フォルダに書けるかを確かめてから、もう一度依頼する。');
  }
  process.stdout.write(`${JSON.stringify({ e2eのフォルダ: slash(r.e2e), 元の結果のフォルダ: slash(r.original) })}\n`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
