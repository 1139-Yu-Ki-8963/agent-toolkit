#!/usr/bin/env node
// 目的: 決まり/検査の受け渡し.sql と、それを呼ぶ decide-inputs.mjs の部品が、読めない JSON と、形に合わない JSON と、確かめる道具がないときを別の理由で止め、合う JSON を返し、想定していない失敗でも 2 行の標準エラーを出すかを確かめる
// 引数: なし
// 読むもの: ../決まり/検査の受け渡し.sql、../decide-inputs.mjs、../../references/書いた結果の記録.schema.json。これらが読む references/ と assets/ の形のファイルと部品、.tools/ の Ajv 一式を含む
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TempError, parseTmpArgs, receive, send } from '../decide-inputs.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const FORM = '書いた結果の記録';
const good = { json: { path: '/a.json', status: '新しく書いた' }, html: { path: '/a.html', status: '変更なし' } };
const module_ = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'decide-inputs.mjs')).href;
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

test('書いた JSON が形に合えば、同じ値を読める。合わなければ、外れた欄を持つ理由で止まる', { skip: AJV_SKIP }, () => {
  const file = path.join(tmp, 'a.json');
  send(FORM, file, good);
  assert.deepEqual(receive([{ 名: 'x', 形: FORM, 道: file }]).x, good);
  assert.throws(() => send(FORM, file, { json: good.json }), (e) => e instanceof TempError && e.code === 2 && e.message.includes('html'));
});

test('JSON として読めないときは、渡した「次にすること」で止まる', () => {
  const file = path.join(tmp, 'b.json');
  fs.writeFileSync(file, '{');
  assert.throws(() => receive([{ 名: 'x', 形: FORM, 道: file, 次: '直して渡す' }]), (e) => e instanceof TempError && e.next === '直して渡す' && e.message.includes('読めない'));
});

test('Ajv 一式がないときは、形の外れと分けて、終了コード 127 で止まる', () => {
  const file = path.join(tmp, 'c.json');
  fs.writeFileSync(file, JSON.stringify(good));
  const code = `import { receive, runMain } from ${JSON.stringify(module_)}; runMain(() => receive([{ 名: 'x', 形: ${JSON.stringify(FORM)}, 道: ${JSON.stringify(file)} }]));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') } });
  assert.equal(r.status, 127);
  assert.ok(r.stderr.includes('の形を確かめられない('), r.stderr);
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
  const part = JSON.stringify(new URL('../decide-inputs.mjs', import.meta.url).href);
  const code = `import { TempError, runMain } from ${part}; runMain(() => { throw new TempError('一\\n二', '三\\n四'); });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.equal(r.stderr, '理由: 一 二\nユーザーが次にすること: 三 四\n');
});
