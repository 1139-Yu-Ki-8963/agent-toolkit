#!/usr/bin/env node
// 目的: site.mjs の compare が、出力先がないとき、同じ中身のとき、違う中身のとき、このスキルが作らないものを持つときに、決めた終了コードと一覧を出し、どこにも書かないかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compare-site-'));
const run = (args, file = script) => spawnSync(process.execPath, [file, 'compare', ...args], { encoding: 'utf8' });
// チャットに出す一覧は、現在のフォルダからの、どの OS でも「/」区切りの相対パスになる。
const shown = (root, rel) => path.relative(process.cwd(), path.join(root, rel)).split(path.sep).join('/');
const settings = ['hugo.toml', 'assets/css/theme-sekkei.css', 'layouts/partials/menu-footer.html', 'layouts/partials/heading.html', 'layouts/partials/topbar/area/start.html', 'layouts/partials/custom-header.html'];
try {
  const draft = path.join(tmp, 'draft');
  const out = path.join(tmp, 'out');
  const write = (root, rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  for (const rel of settings) write(draft, rel, rel.endsWith('heading.html') || rel.endsWith('menu-footer.html') ? '' : rel);
  for (const rel of ['content/_index.md', 'public/index.html', 'public/js/a.js']) write(draft, rel, rel);
  write(draft, '.hugo_build.lock', '');

  const fresh = run([draft, out]);
  assert.equal(fresh.status, 0, fresh.stderr);
  const plan = JSON.parse(fresh.stdout);
  assert.deepEqual(plan.書く一覧.map((e) => e.書く先), [...settings, '.hugo_build.lock'].map((rel) => `${out}/${rel}`), '設定ファイル 6 本とロックだけを、決めた順で出す');
  assert.deepEqual(plan.書く一覧.map((e) => e.空のファイルか), [false, false, true, true, false, false, true]);
  assert.ok(plan.書く一覧.every((e) => !e.既にあるか && fs.existsSync(e.一時フォルダの中のパス)));
  assert.deepEqual([plan.上書きするファイル, plan.変更なし], [[], []]);
  assert.ok(!fs.existsSync(out), '比べるだけで、出力先を作らない');

  fs.mkdirSync(out);
  assert.equal(run([draft, out]).status, 0, '空のフォルダには書ける');
  fs.cpSync(draft, out, { recursive: true });
  const same = run([draft, out]);
  assert.equal(same.status, 0, same.stderr);
  assert.deepEqual(JSON.parse(same.stdout), { 書く一覧: [], 上書きするファイル: [], 変更なし: [...settings, 'content/_index.md', '.hugo_build.lock', 'public/index.html'].map((rel) => shown(out, rel)) });

  write(out, 'hugo.toml', '前の題名');
  write(out, 'public/js/a.js', '前の版');
  const differ = run([draft, out]);
  assert.equal(differ.status, 4, differ.stderr);
  const over = JSON.parse(differ.stdout);
  assert.deepEqual(over.書く一覧.map((e) => [e.書く先, e.既にあるか]), [[`${out}/hugo.toml`, true]]);
  // 並べ替えは、フォルダを読む順が OS で変わるのをそろえるため。
  assert.deepEqual(over.上書きするファイル.sort(), [shown(out, 'hugo.toml'), shown(out, 'public/js/a.js')]);
  assert.equal(fs.readFileSync(path.join(out, 'hugo.toml'), 'utf8'), '前の題名', '比べるだけで、書かない');

  const stops = (target, reason) => {
    const r = run([draft, target]);
    assert.equal(r.status, 5, r.stderr);
    assert.ok(r.stderr.includes(reason), r.stderr);
    assert.ok(r.stderr.includes('ユーザーが次にすること: 別の出力先のフォルダを指定するか'), r.stderr);
  };
  write(out, 'content/メモ.txt', 'x');
  stops(out, 'このスキルが作らないもの(content/メモ.txt)を持つ');
  for (const n of [1, 2, 3, 4, 5]) write(out, `content/${n}.txt`, 'x');
  stops(out, 'など 6 件');
  stops(path.join(draft, 'hugo.toml'), 'フォルダでない');
  // 同じ名前でも、ファイルの所にフォルダがあれば止まる。
  const mixed = path.join(tmp, 'mixed');
  fs.mkdirSync(path.join(mixed, 'hugo.toml'), { recursive: true });
  stops(mixed, 'hugo.toml');
  assert.equal(run([path.join(tmp, 'none'), out]).status, 6);
  assert.equal(run([draft]).status, 2);
  // シンボリックリンクを通ったパスで実行しても、比べずに終わらない。
  fs.symlinkSync(path.dirname(script), path.join(tmp, 'link'), 'junction');
  assert.equal(run([draft, out], path.join(tmp, 'link', 'site.mjs')).status, 5, 'リンク越しでも動く');
  console.log('compare-site.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
