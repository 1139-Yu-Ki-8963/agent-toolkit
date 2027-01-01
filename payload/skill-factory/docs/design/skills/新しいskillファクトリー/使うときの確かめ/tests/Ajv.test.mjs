#!/usr/bin/env node
// 目的: load-ajv.mjs が、Ajv 一式を読めるときに 3 つの部品を返し、.tools がないときと node_modules が空のときに理由とユーザーが次にすることを持つ Error を投げるかを確かめる
// 引数: なし
// 読むもの: ../load-ajv.mjs、../../.tools/node_modules(環境変数 SKILL_DATA_CHECK_TOOLS があるときは、そのフォルダ)の Ajv 一式、リンクを通ったパスで実行する scripts/ のスクリプト(check-shape.mjs、check-links.mjs、fingerprint.mjs のうち、あるもの)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const mod = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '確かめる.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'load-ajv-'));
const saved = process.env.SKILL_DATA_CHECK_TOOLS;
after(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  if (saved === undefined) delete process.env.SKILL_DATA_CHECK_TOOLS;
  else process.env.SKILL_DATA_CHECK_TOOLS = saved;
});
const { loadAjv } = await import(pathToFileURL(mod).href);

// Ajv 一式を読めるかを確かめる部分だけが、.tools/ に Ajv 一式がそろわないときに飛ばされる
test('.tools/ に Ajv 一式があるときは、3 つの部品を返し、Ajv が動く', { skip: AJV_SKIP }, () => {
  // 飛ばすかを決めた置き場(環境変数か .tools/)と同じ置き場から読む
  const r = loadAjv();
  assert.equal(typeof r.Ajv, 'function', 'Ajv が関数');
  assert.equal(typeof r.addFormats, 'function', 'ajv-formats が関数');
  assert.equal(typeof r.ajvKeywords, 'function', 'ajv-keywords が関数');
  assert.equal(new r.Ajv({ strict: true }).validate({ type: 'string' }, 'a'), true, 'Ajv が動く');
});

// 次の 2 つは、.tools/ の有無にかかわらず、いつも流す
test('.tools がないときは、理由とユーザーが次にすることを持つ Error を投げる', () => {
  process.env.SKILL_DATA_CHECK_TOOLS = path.join(tmp, 'ない');
  assert.throws(() => loadAjv(), (e) => e instanceof Error && e.message.includes('理由') && e.message.includes('ユーザーが次にすること') && e.message.includes('前提ツールのインストール'), '.tools がないとき');
});

test('node_modules が空のときは、理由とユーザーが次にすることを持つ Error を投げる', () => {
  fs.mkdirSync(path.join(tmp, 'から', 'node_modules'), { recursive: true });
  process.env.SKILL_DATA_CHECK_TOOLS = path.join(tmp, 'から');
  assert.throws(() => loadAjv(), (e) => e.message.includes('理由') && e.message.includes('ユーザーが次にすること'), 'node_modules が空のとき');
});

test('リンクを通ったパスで直接実行しても、確かめを飛ばさない', () => {
  const link = path.join(tmp, 'リンク');
  fs.symlinkSync(path.dirname(mod), link, 'dir');
  const env = { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') };
  fs.writeFileSync(path.join(tmp, '形.json'), '{"type":"object","additionalProperties":false}');
  const run = (...args) => spawnSync(process.execPath, [path.join(link, '確かめる.mjs'), ...args], { env }).status;
  assert.equal(run('形', path.join(tmp, '形.json'), path.join(tmp, '形.json')), 2, '形は、Ajv 一式がないと 2');
  // 引数がないときの終了コード 2 は、直接実行の処理が動いたことを示す
  for (const mode of ['形', 'つながり']) assert.equal(run(mode), 2, `${mode} は、引数がないと 2`);
});
