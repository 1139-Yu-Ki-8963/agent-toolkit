#!/usr/bin/env node
// 目的: アプリのリポジトリに、setting-up-e2e-test-harness が作った e2e/(設定、lib/run-e2e.mjs、lib/users.mjs、ログインの setup、準備情報、記録、e2e の道具)があり、準備の検査に合格していることと、調べる skill の結果(design-inventory-results/ の下の、欄「画面の測定」を持たない、いちばん新しい日時のフォルダ)があることを確かめ、元の結果の指紋を一時フォルダに書く
// 引数: "<アプリのリポジトリ>" "<一時フォルダのパス>"
// 読むもの: <アプリのリポジトリ>/e2e/ の上の 8 つのファイルとフォルダ(e2e/info/準備情報.json の欄「プロジェクトが持つ部品」の lastCheck を含む)、<アプリのリポジトリ>/design-inventory-results/ の日時のフォルダの 画面の見た目の現状調査結果.json と .html
// 書くもの: <一時フォルダのパス>/元の結果の指紋.json(元の JSON と HTML の sha256)。標準出力に {"e2eのフォルダ", "元の結果のフォルダ"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は前提がそろっている。1 は e2e/ がないか準備の検査に合格していない、または調べる skill の結果がない。2 は呼び出しの誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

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
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(d)).sort().reverse() : [];
  for (const d of dirs) {
    const f = path.join(base, d, '画面の見た目の現状調査結果.json');
    if (!fs.existsSync(f)) continue;
    try { if (JSON.parse(fs.readFileSync(f, 'utf8')).画面の測定 !== undefined) continue; } catch { continue; }
    return { e2e, original: path.join(base, d) };
  }
  return { reason: '調べる skill の結果(design-inventory-results/ の下の画面の見た目の現状調査結果.json)がない', next: INVENTORY_NEXT };
}

// 一時フォルダの JSON を、形のファイル(references/)で確かめる。外れたときは、外れの行を持つ Error を投げる
function mustFit(schemaName, file) {
  const r = checkShape(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', `${schemaName}.schema.json`), file);
  if (r.code !== 0) throw new Error(`${path.basename(file)} が形のファイル ${schemaName}.schema.json に合わない(${r.lines.slice(0, 3).join('、')})`);
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 2) return stop(2, 'check-prerequisites.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-prerequisites.mjs" "<アプリのリポジトリ>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const r = check(path.resolve(argv[0]));
  if (r.reason) return stop(1, `${r.reason}。`, `${r.next}。`);
  const html = path.join(r.original, '画面の見た目の現状調査結果.html');
  const fp = { json: sha(path.join(r.original, '画面の見た目の現状調査結果.json')), html: fs.existsSync(html) ? sha(html) : null, フォルダ: slash(r.original) };
  fs.writeFileSync(path.join(argv[1], '元の結果の指紋.json'), `${JSON.stringify(fp, null, 2)}\n`);
  mustFit('元の結果の指紋', path.join(argv[1], '元の結果の指紋.json'));
  process.stdout.write(`${JSON.stringify({ e2eのフォルダ: slash(r.e2e), 元の結果のフォルダ: slash(r.original) })}\n`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
