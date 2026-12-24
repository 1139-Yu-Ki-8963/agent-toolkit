#!/usr/bin/env node
// 目的: temp-json.mjs が、読めない JSON と、形に合わない JSON と、確かめる道具がないときを別の理由で止め、合う JSON を返し、想定していない失敗でも 2 行の標準エラーを出すかを確かめる
// 引数: なし
// 読むもの: ../temp-json.mjs、../../references/書いた結果の記録.schema.json。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TempError, parseTmpArgs, readChecked, writeChecked } from '../temp-json.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';

const FORM = '書いた結果の記録';
const good = { json: { path: '/a.json', status: '新しく書いた' }, html: { path: '/a.html', status: '変更なし' } };
const module_ = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'temp-json.mjs')).href;
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'temp-json-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('書いた JSON が形に合えば、同じ値を読める。合わなければ、外れた欄を持つ理由で止まる', { skip: AJV_SKIP }, () => {
  const file = path.join(tmp, 'a.json');
  writeChecked(FORM, file, good);
  assert.deepEqual(readChecked(FORM, file), good);
  assert.throws(() => writeChecked(FORM, file, { json: good.json }), (e) => e instanceof TempError && e.code === 2 && e.message.includes('html'));
});

test('JSON として読めないときは、渡した「次にすること」で止まる', () => {
  const file = path.join(tmp, 'b.json');
  fs.writeFileSync(file, '{');
  assert.throws(() => readChecked(FORM, file, '直して渡す'), (e) => e instanceof TempError && e.next === '直して渡す' && e.message.includes('読めない'));
});

test('Ajv 一式がないときは、前提ツールのインストールを次にすることに出す', () => {
  const file = path.join(tmp, 'c.json');
  fs.writeFileSync(file, JSON.stringify(good));
  const code = `import { readChecked, runMain } from ${JSON.stringify(module_)}; runMain(() => readChecked(${JSON.stringify(FORM)}, ${JSON.stringify(file)}));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') } });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes('前提ツールのインストールの質問で'), r.stderr);
});

test('想定していない失敗でも、理由と次にすることの 2 行を出して終了コード 2 で止まる', () => {
  const code = `import { runMain } from ${JSON.stringify(module_)}; runMain(() => { throw new Error('書けない'); });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes('理由: 想定していない失敗が起きた(書けない)\nユーザーが次にすること: '));
});

test('引数は、--tmp と、呼ぶ側が決めた引数だけを受ける', () => {
  assert.equal(parseTmpArgs(['--tmp', tmp, '--overwrite', 'yes'], '使い方', ['--overwrite']).overwrite, 'yes');
  for (const args of [[], ['--tmp'], ['--tmp', tmp, '--overwrite', 'yes']]) assert.throws(() => parseTmpArgs(args, '使い方'), TempError);
});

test('例外の文に改行があっても、「理由: 」と「ユーザーが次にすること: 」を 1 行ずつで出す', () => {
  const part = JSON.stringify(new URL('../temp-json.mjs', import.meta.url).href);
  const code = `import { TempError, runMain } from ${part}; runMain(() => { throw new TempError('一\\n二', '三\\n四'); });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(r.stderr, '理由: 一 二\nユーザーが次にすること: 三 四\n');
});
