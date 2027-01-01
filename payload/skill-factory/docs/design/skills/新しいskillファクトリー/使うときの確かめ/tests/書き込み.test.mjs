// 目的: 結果を書き出せないときに、終了コード 2 になり、元のファイルが変わらないことを確かめる。 引数: なし。 読むもの: 上のフォルダの 確かめる.mjs と 判定.sql。 書くもの: 一時フォルダ(終わる前に消す)。 終了コード: 0 はすべて合格
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'kakikomi-'));
test.after(() => { fs.chmodSync(path.join(tmp, '書けない'), 0o755); fs.rmSync(tmp, { recursive: true, force: true }); });
const w = (n, v) => { const p = path.join(tmp, n); fs.writeFileSync(p, JSON.stringify(v)); return p; };
const shape = w('形.json', { type: 'object', required: [], additionalProperties: false, properties: {} }); const data = w('結果.json', {});
const run = (out) => spawnSync(process.execPath, [path.join(here, '確かめる.mjs'), path.join(here, '判定.sql'), `形=${shape}`, `結果=${data}`, '--結果', out], { encoding: 'utf8' });
test('書けないフォルダは 2 で、元のファイルが変わらない', () => {
  const dir = path.join(tmp, '書けない'); fs.mkdirSync(dir); const out = path.join(dir, '合否.json'); fs.writeFileSync(out, '元'); fs.chmodSync(dir, 0o555);
  const r = run(out); assert.equal(r.status, 2); assert.equal(fs.readFileSync(out, 'utf8'), '元');
});
test('置き換えに失敗すると 2 で、残った書きかけのパスを出し、次の書き込みで上書きする', () => {
  const out = path.join(tmp, '置き換え'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, '中'), '元');
  const r = run(out); assert.equal(r.status, 2); assert.match(r.stderr, /置き換え\.tmp が残っている/); assert.equal(fs.readFileSync(path.join(out, '中'), 'utf8'), '元');
  fs.writeFileSync(path.join(tmp, '次.json.tmp'), '前の書きかけ'); assert.equal(run(path.join(tmp, '次.json')).status, 0); assert.equal(fs.existsSync(path.join(tmp, '次.json.tmp')), false);
});
