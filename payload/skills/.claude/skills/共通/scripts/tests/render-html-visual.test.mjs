#!/usr/bin/env node
// 目的: render-html.js が、skill の見本のテストケースの JSON から書いた HTML が、共通の見た目の決まり(白い枠、枠を重ねない、札のコントラスト比、「-」とファイルの場所を出さない、375px の横はみ出し)を守ることを、ブラウザで開いて確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 見本の JSON(このフォルダの 見本の JSON/ か black-box-samples/ の *.json)、../render-html.js、./visual-check.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わるときに消す)
// 終了コード: 0 はすべて合格か、ブラウザを起動できないので飛ばした(飛ばしたことは標準出力に「飛ばした」と出す)。0 でないときは不合格がある
// 流し方: node --test scripts/tests/render-html-visual.test.mjs(ブラウザの起動はサンドボックスの外で行う。NODE_PATH に playwright-core の置き場、PLAYWRIGHT_BROWSERS_PATH にブラウザの置き場を入れる)
// このファイルは、designing-black-box-test-cases と automating-e2e-test-execution の scripts/tests に、同じ字で置く
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { auditFile, launch, loadPlaywright } from './visual-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const { validate: validateRules, assignIdentities } = createRequire(import.meta.url)('./テストケースの確かめ.js');
// 見本を書き換えた JSON でも、識別の食い違いでなく、書き換えた中身だけを見るため、識別を作り直してから確かめる
const validate = (o) => { const c = JSON.parse(JSON.stringify(o)); if (Array.isArray(c['テストケース'])) { const ids = assignIdentities(c['テストケース'], 'テストケース'); c['テストケース'].forEach((t, i) => { t['識別'] = ids[i]; }); } return validateRules(c); };
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'render-visual-'));
const pw = loadPlaywright();
let browser = null;
let why = pw ? '' : 'Playwright がない(NODE_PATH に playwright-core の置き場を入れる)';
if (pw) { try { browser = await launch(pw); } catch (e) { why = 'ブラウザを起動できない(' + e.message + ')'; } }
const skip = browser ? false : '飛ばした: ' + why;
if (skip) console.log(skip);
test.after(async () => { if (browser) await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const SAMPLE_DIR = ['見本の JSON', 'black-box-samples'].map((d) => path.join(here, d)).find((d) => fs.existsSync(d));
const samples = fs.readdirSync(SAMPLE_DIR).filter((n) => n.endsWith('.json')).map((n) => path.join(SAMPLE_DIR, n))
  .filter((p) => { try { return validate(JSON.parse(fs.readFileSync(p, 'utf8'))).length === 0; } catch (e) { return false; } });

test('テストケースの JSON の見本が、1 つ以上ある', () => { assert.ok(samples.length >= 1); });

for (const sample of samples) {
  test('見本 ' + path.basename(sample) + ' から書いた HTML は、幅 1280px と 375px、明るい表示と暗い表示で、共通の見た目の決まりの違反が 0 件', { skip }, async () => {
    const out = path.join(tmp, path.basename(sample, '.json') + '.html');
    const r = spawnSync(process.execPath, [path.join(here, '..', '../../共通/scripts/shared/HTMLを作る.mjs'), path.join(here, '..', 'shared/テスト仕様書/画面.json'), sample, out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const v = await auditFile(pw, browser, out);
    assert.deepEqual(v.map((x) => x.width + 'px ' + x.scheme + ' ' + x.check + ' ' + x.where + ' ' + x.text), []);
  });
}
