#!/usr/bin/env node
// 目的: ledger-common.mjs の fail が理由とユーザーが次にすることの 2 行を標準エラーに出して指定の終了コードで終わり、listFiles が名前が . で始まるものを除いて並べ、esc が HTML の記号を置き換えるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SCRIPTS, mkTmp } from './ledger-fixture.mjs';

const common = pathToFileURL(path.join(SCRIPTS, 'ledger-common.mjs')).href;
test('ledger-common.mjs の部品が動く', () => {
  const tmp = mkTmp('ledger-common');
  try {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { fail } from '${common}'; fail('起きたこと', 'すること', 3);`], { encoding: 'utf8' });
    assert.equal(r.status, 3);
    assert.equal(r.stderr, '理由: 起きたこと\nユーザーが次にすること: すること\n');
    fs.mkdirSync(path.join(tmp, 'd/.隠し'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'd/b.md'), 'b');
    fs.writeFileSync(path.join(tmp, 'd/a.md'), 'a');
    fs.writeFileSync(path.join(tmp, 'd/.隠し/c.md'), 'c');
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', `import { listFiles, esc } from '${common}'; console.log(JSON.stringify([listFiles(process.argv[1]).map((p) => p.split('/').pop()), esc('<a href="x">&')]));`, path.join(tmp, 'd')], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(out.stdout), [['a.md', 'b.md'], '&lt;a href=&quot;x&quot;&gt;&amp;']);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
