#!/usr/bin/env node
// 目的: build-candidate-choices.mjs が、確かめた部品の候補の 1 件ごとに印を付ける入力を持ち、一覧の版(sha256 64 桁)と今ある承認を持つ 1 ファイルの HTML を書き、外を読む要素を持たず、script を閉じる文字を候補の文に混ぜられないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の build-candidate-choices.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { appendApproval, listVersion, readChecked } from '../choice-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rdi-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const list = path.join(tmp, '確かめた部品の候補.json');
fs.writeFileSync(list, JSON.stringify({ 候補: Array.from({ length: 12 }, (_, i) => ({ 番号: i + 1, 名前: `div.c${i + 1}`, ファイル: 'a.js', 行: i + 1, 引用: i === 0 ? '</script><b>' : `x${i}`, 部品と見た理由: '理由' })), 外した候補: [] }));
const results = path.join(tmp, 'r');
fs.mkdirSync(results);
// 共通の切り替えの JS(assets/skill-output-theme.js)の script。候補の画面の script だけを確かめるときに除く
const THEME_SCRIPT = `<script>${fs.readFileSync(path.join(HERE, '..', '..', 'assets', 'skill-output-theme.js'), 'utf8')}</script>`;
const withoutTheme = (html) => html.replace(THEME_SCRIPT, '');
const run = () => spawnSync(process.execPath, [path.join(HERE, '..', 'build-candidate-choices.mjs'), list, results], { encoding: 'utf8' });

test('候補ごとの入力と、一覧の版と、保存するファイルの名前を持つ HTML を書く', { skip: AJV_SKIP }, () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  const version = listVersion(fs.readFileSync(list));
  assert.deepEqual(JSON.parse(r.stdout), { 候補の件数: 12, 一覧の版: version });
  const html = fs.readFileSync(path.join(results, '部品の候補の選択.html'), 'utf8');
  assert.equal((html.match(/<input type="checkbox" data-number=/g) ?? []).length, 12);
  assert.ok(html.includes(`var VERSION = "${version}"`));
  assert.ok(html.includes('var FILE = "部品の候補の選択.json"'));
  assert.doesNotMatch(html, /<(link|img|iframe)\b|src=|[^A-Za-z]url\(/i);
  assert.ok(html.includes(THEME_SCRIPT), '明るい表示と暗い表示の切り替えの JS を <head> の中に持つ');
  assert.equal((withoutTheme(html).match(/<\/script>/g) ?? []).length, 1,'候補の文の </script> は、script を閉じない');
});

test('HTML の script は、構文として読め、押した結果から承認を作る', { skip: AJV_SKIP }, () => {
  assert.equal(run().status, 0);
  const html = fs.readFileSync(path.join(results, '部品の候補の選択.html'), 'utf8');
  const code = withoutTheme(html).match(/<script>([\s\S]*)<\/script>/)[1];
  new vm.Script(code);
  const boxes = [1, 2].map((n) => ({ checked: n === 2, getAttribute: (k) => (k === 'data-number' ? String(n) : `div.c${n}`) }));
  const el = { addEventListener() {}, textContent: '' };
  const ctx = { document: { querySelectorAll: () => ({ forEach: (f) => boxes.forEach(f) }), getElementById: () => el }, window: {}, URL: {}, Blob: class {}, Date };
  vm.runInNewContext(code + '\nresult = collect();', ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.result)).承認.at(-1).入れる, [{ 番号: 2, 名前: 'div.c2' }]);
  assert.match(ctx.result.承認.at(-1).一覧の版, /^[0-9a-f]{64}$/);
});

test('今ある承認を、保存する JSON の前に持つ(追記だけで残す)', { skip: AJV_SKIP }, () => {
  appendApproval(results, readChecked(list), [1], '2026-01-15');
  assert.equal(run().status, 0);
  const html = fs.readFileSync(path.join(results, '部品の候補の選択.html'), 'utf8');
  assert.ok(html.includes('var PREVIOUS = [{"一覧"'));
  assert.ok(html.includes('PREVIOUS.concat([next])'));
});

test('今ある選択のファイルが形に合わないときは、終了コード 2 で止まり、引数が足りないときも 2', () => {
  fs.writeFileSync(path.join(results, '部品の候補の選択.json'), '{"承認":[{}]}');
  assert.equal(run().status, 2);
  assert.equal(spawnSync(process.execPath, [path.join(HERE, '..', 'build-candidate-choices.mjs')]).status, 2);
});
