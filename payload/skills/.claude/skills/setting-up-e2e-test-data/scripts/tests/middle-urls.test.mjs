#!/usr/bin/env node
// 目的: 準備の検査 11 の urls が、総合の手順の途中の URL を、3 つがそろう手順の注記の下だけで許し、1 つ欠けるときと結合では許さないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の 準備の検査/まとめ.sql/urls.sql、fixtures-json.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { jsonFor } from './fixtures-json.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = [path.join(scripts, '../../共通/scripts/shared/e2eを動かす.mjs'), path.join(scripts, '決まり/e2eを動かす.json'), 'check'];
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'middle-urls-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const w = (p, s) => { fs.mkdirSync(path.dirname(path.join(tmp, p)), { recursive: true }); fs.writeFileSync(path.join(tmp, p), s); };
// 架空の図書館の貸し出しの業務。手順 2 の「返却の確認」だけが、準備情報の画面ごとの URL の一覧にある。
const MD = '| ID | 前提条件 | 準備 | 手順 |\n|---|---|---|---|\n'
  + '| TC-01 | だれ: 司書。画面: 貸し出しの一覧(/loans)。データ: なし。 | なし | 1. 「貸し出しの一覧」を開く。<br>2. 「返却の確認」を開く。<br>3. 返却ボタンを押す。 |\n';
const MD_NO_QUOTE = MD.replace('「返却の確認」', '返却の確認');
const run = ({ stage, md = MD, screens = [{ name: '返却の確認', url: '/returns/confirm' }], code }) => {
  fs.rmSync(path.join(tmp, 'cases'), { recursive: true, force: true });
  w('元.json', jsonFor('元/元.json', `# ${stage}のテストケース\n\n${md}`));
  w('info/準備情報.json', JSON.stringify({ categories: { ログイン: { urls: { loginUrl: { value: '/login' }, homeUrl: { value: '/home' } } }, 画面: { facts: [], caseScreens: screens } } }));
  w(`cases/${stage}/${stage}-TC-01.e2e.ts`, code);
  const r = spawnSync(process.execPath, [...script, tmp, 'urls', '元.json', 'info/準備情報.json'], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
};
const FILE = (note, url) => `// 1.\nawait app.open('/loans');\n// ${note}. 返却の確認を開く\nawait app.open('${url}');\n`;

test('urls は、総合で、3 つがそろう手順 2 の注記の下の URL を許す', () => {
  const r = run({ stage: '総合', code: FILE(2, '/returns/confirm') });
  assert.equal(r.status, 0, r.out);
});
test('urls は、総合でも、別の手順の注記の下の URL を出す', () => {
  const r = run({ stage: '総合', code: FILE(3, '/returns/confirm') });
  assert.equal(r.status, 1);
  // 出力に、ファイルと行の番号と開いてよい URL を添えた違反が出ることを確かめるため
  assert.match(r.out, /cases\/総合\/総合-TC-01\.e2e\.ts:4: \/returns\/confirm\(TC-01 が開いてよい URL: \/loans\)/);
});
test('urls は、画面の URL が一覧にないときと、手順の文が「」で名指ししないときは、途中の URL を出す', () => {
  assert.equal(run({ stage: '総合', screens: [], code: FILE(2, '/returns/confirm') }).status, 1);
  assert.equal(run({ stage: '総合', md: MD_NO_QUOTE, code: FILE(2, '/returns/confirm') }).status, 1);
});
test('urls は、結合では、途中の URL を許さない', () => {
  assert.equal(run({ stage: '結合', code: FILE(2, '/returns/confirm') }).status, 1);
});
test('urls は、総合でも、始まりの画面の URL を今までどおり許す', () => {
  assert.equal(run({ stage: '総合', code: '// 1.\nawait app.open(\'/loans\');\n' }).status, 0);
});
