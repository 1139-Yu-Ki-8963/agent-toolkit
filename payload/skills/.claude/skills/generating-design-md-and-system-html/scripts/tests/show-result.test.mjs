#!/usr/bin/env node
// 目的: show-result.mjs が、npm の新しい版の仕様の確かめの結果と、DESIGN.md とデザインシステムの HTML の作成の結果の表示を、決めた行で出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-result.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-result.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'test-show-result-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [S, ...a], { encoding: 'utf8' });

test('spec は、版が同じときは何も出さず、違うときは仕様が同じか違うかの 1 行を出す', () => {
  assert.equal(run('spec', '--latest', '0.5.0', '--form-version', '0.5.0', '--differs', 'false').stdout, '');
  assert.match(run('spec', '--latest', '0.6.0', '--form-version', '0.5.0', '--differs', 'false').stdout, /^npm に @google\/design.md の新しい版 0.6.0 がありますが、仕様は DESIGN.md の形を作った版 0.5.0 と同じです。/);
  assert.match(run('spec', '--latest', '0.6.0', '--form-version', '0.5.0', '--differs', 'true').stdout, /^npm の @google\/design.md の新しい版 0.6.0 は、仕様が DESIGN.md の形を作った版 0.5.0 と違います。/);
});

test('result は、規則の件数と HTML と入れなかった決まりの件数と禁止語の確かめの行と案内の 5 行を出す', () => {
  const f = path.join(D, 'DESIGN.md');
  fs.writeFileSync(f, '### Colors-01: a\n### Components-02: (消した規則)\n### Components-03: b\n');
  const a = run('result', '--status', '書く', '--design', f, '--html', 'out/デザインシステム.html', '--excluded', '2', '--banned-line', '禁止語の確かめ: 飛ばした(textlint がない(/x/textlint.js))');
  assert.deepEqual(a.stdout.trim().split('\n'), [`DESIGN.md を書きました。規則は 2 件です。DESIGN.md: ${f}`, 'デザインシステムの HTML: out/デザインシステム.html', 'DESIGN.md に入れなかった決まり: 2 件', '禁止語の確かめ: 飛ばした(textlint がない(/x/textlint.js))', '次は、checking-ui-against-design-md で、この DESIGN.md と画面を突き合わせできます。']);
  const same = run('result', '--status', '変更なし', '--design', f, '--html', 'h', '--excluded', '0').stdout.trim().split('\n');
  assert.match(same[0], /^DESIGN.md は、決定の記録から変わる箇所がなく、書き換えませんでした。/);
  assert.equal(same[3], '禁止語の確かめ: 対象なし(DESIGN.md を書き換えなかった)');
  assert.equal(same.length, 5);
});

test('引数の誤りのときは、終了コード 2 と中止の 2 行を出す', () => {
  for (const args of [[], ['x'], ['spec'], ['result', '--status', '書く'], ['result', '--status', '書く', '--design', path.join(D, 'ない'), '--html', 'h', '--excluded', '0'], ['result', '--status', '書く', '--design', path.join(D, 'DESIGN.md'), '--html', 'h', '--excluded', '0'], ['result', '--status', '書く', '--design', path.join(D, 'DESIGN.md'), '--html', 'h', '--excluded', '0', '--banned-line', '通った']]) {
    const r = run(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
  }
});
