#!/usr/bin/env node
// 目的: find-legacy-kit.mjs が、前の形の一式を見分け、一式に実際にあるものだけの移す手順を出すことと、工程を渡したときに、作る置き場ごとに上書きか新しく作るかを出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の find-legacy-kit.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'find-legacy-kit.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'legacy-kit-test-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
// e2e のフォルダを作り、パスの配列のファイル(/ で終わるものはフォルダ)を置いて、パスを返す。
const e2e = (paths) => {
  const dir = path.join(tmp, `app-${n++}`, 'e2e');
  fs.mkdirSync(dir, { recursive: true });
  for (const p of paths) {
    const full = path.join(dir, p);
    if (p.endsWith('/')) fs.mkdirSync(full, { recursive: true });
    else { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, 'x\n'); }
  }
  return dir;
};
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const steps = (r) => r.stdout.split('\n').filter((l) => l.startsWith('移す手順: ')).map((l) => l.slice('移す手順: '.length));

test('前の形の一式は、一式にある行だけを、工程と ID と番号を置き換えた移す手順で出し、ファイルを動かさない', () => {
  const files = ['e2e.config.ts', 'package.json', '.npmrc', '準備情報.json', '準備情報.html', '記録-土台.md', '記録-結合.md', 'テストケースの場所-結合.txt', 'テストデータの計画-結合.md', '突き合わせ-結合.md', '仕分け-結合.md', '結果-結合-2.md',
    'tools/run-e2e.mjs', 'services/db.ts', 'prep/data.ts', 'tests/fixtures.ts', 'tests/auth.setup.e2e.ts', 'tests/準備の確かめ-土台.e2e.ts', 'tests/準備の確かめ-結合.e2e.ts', 'tests/結合-TC-001.e2e.ts', 'vite.e2e.config.ts', '.env.local', 'results/', 'logs/', '.e2e/', '.e2e-db/'];
  const dir = e2e(files);
  const r = run(dir);
  assert.equal(r.status, 0, r.stdout);
  // 出力の 1 行目で、前の形の一式と見分けたことを確かめるため
  assert.match(r.stdout, /^前の形の一式: ある/);
  const want = ['準備情報.json を info/準備情報.json に移す', '準備情報.html を reports/準備情報.html に移す', '記録-土台.md を info/記録-土台.md に移す', '記録-結合.md を cases/結合/記録.md に移す',
    'テストケースの場所-結合.txt を cases/結合/テストケースの場所.txt に移す', 'テストデータの計画-結合.md を cases/結合/テストデータの計画.md に移す', '突き合わせ-結合.md を cases/結合/突き合わせ.md に移す',
    '仕分け-結合.md を cases/結合/仕分け.md に移す', '結果-結合-2.md を cases/結合/結果-2.md に移す', 'tools/run-e2e.mjs を lib/run-e2e.mjs に移す', 'services/ を lib/services/ に移す', 'prep/data.ts を lib/data.ts に移す',
    'tests/fixtures.ts を lib/fixtures.ts に移す', 'tests/auth.setup.e2e.ts を lib/auth.setup.e2e.ts に移す', 'tests/準備の確かめ-土台.e2e.ts を lib/準備の確かめ-土台.e2e.ts に移す',
    'tests/準備の確かめ-結合.e2e.ts を cases/結合/準備の確かめ.e2e.ts に移す', 'tests/結合-TC-001.e2e.ts を cases/結合/結合-TC-001.e2e.ts に移す', 'vite.e2e.config.ts を lib/vite.e2e.config.ts に移す',
    '.env.local を secrets/generated.env に移す', 'results/ を work/results/ に移す', 'logs/ を work/logs/ に移す', '.e2e/ を work/.e2e/ に移す', '.e2e-db/ を work/.e2e-db/ に移す'];
  // 移す手順を、出す順によらずに比べるため
  assert.deepEqual(steps(r).sort(), want.sort());
  // 最後の行が、移す手順の数を持つことを確かめるため
  assert.match(r.stdout, new RegExp(`移す手順の数: ${want.length}\n$`));
  for (const f of files) assert.ok(fs.existsSync(path.join(dir, f)), `${f} を動かした`);
});

test('tools/run-e2e.mjs だけを持つ一式も前の形とし、ない行は出さない', () => {
  const r = run(e2e(['e2e.config.ts', 'tools/run-e2e.mjs']));
  assert.deepEqual([r.stdout.split('\n')[0], steps(r)], ['前の形の一式: ある', ['tools/run-e2e.mjs を lib/run-e2e.mjs に移す']]);
});

test('新しい形の一式と、e2e.config.ts のないフォルダと、目印のないフォルダは「ない」', () => {
  for (const files of [['e2e.config.ts', 'info/準備情報.json', '準備情報.json', 'lib/run-e2e.mjs'], ['準備情報.json', 'tools/run-e2e.mjs'], ['e2e.config.ts', 'package.json'], []]) {
    const r = run(e2e(files));
    assert.ok(r.status === 0 && r.stdout.trim() === '前の形の一式: ない', `${files.join(' ')}\n${r.stdout}`);
  }
});

test('e2e のフォルダがないとき(初めての準備)は「ない」で終了コード 0', () => {
  const r = run(path.join(tmp, 'ない'));
  assert.ok(r.status === 0 && r.stdout.trim() === '前の形の一式: ない', r.stdout);
});

test('呼び出しの誤りは終了コード 2', () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(e2e(['e2e.config.ts']), 'e2e.config.ts')).status, 2);
  assert.equal(run(e2e([]), 'x', 'y').status, 2);
  assert.equal(run(e2e([]), '').status, 2);
});

test('呼び出しの誤りは、標準エラーに、何が起きたかと直し方を出し、標準出力に出さない', () => {
  for (const r of [run(), run(path.join(e2e(['e2e.config.ts']), 'e2e.config.ts'))]) {
    assert.equal(r.status, 2);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /呼び出しの誤り: .+。直し方: /);
  }
});

const places = (r) => r.stdout.split('\n').filter((l) => l.startsWith('書く先: ')).map((l) => l.slice('書く先: '.length));

test('工程を渡すと、e2e のフォルダがないときは、作る置き場のすべてを「新しく作る」で、山かっこを工程の字にして出す', () => {
  const r = run(path.join(tmp, 'まだない', 'e2e'), '結合');
  assert.equal(r.status, 0, r.stderr);
  const got = places(r);
  // すべての行が新しく作る行で、工程の字に置き換えたことを確かめるため
  assert.ok(got.length > 0 && got.every((l) => l.startsWith('新しく作る: ')), r.stdout);
  for (const p of ['package.json', 'lib/users.mjs', 'lib/services/', 'cases/結合/', 'cases/結合/突き合わせ.md', 'work/.e2e/try-files/', 'work/.e2e/突き合わせ-結合.前.md']) assert.ok(got.includes(`新しく作る: ${p}`), p);
  // 名前が実行ごとに決まる置き場を、山かっこのまま出さず、フォルダの行を重ねて出さないことを確かめるため
  assert.ok(got.every((l) => !l.includes('<')), r.stdout);
  assert.equal(new Set(got).size, got.length);
  assert.match(r.stdout, new RegExp(`書く先の数: ${got.length}\n$`));
});

test('あるパスは、持ち主が「プロジェクト」なら「上書きしない」、ほかは「上書き」とし、土台ではテストケースに結び付く置き場を出さない', () => {
  const dir = e2e(['package.json', 'lib/users.mjs', 'info/準備情報.json']);
  const got = places(run(dir, '土台'));
  assert.ok(got.includes('上書き: package.json'));
  assert.ok(got.includes('上書きしない: lib/users.mjs'));
  assert.ok(got.includes('上書きしない: lib/'));
  assert.ok(got.includes('上書き: info/準備情報.json'));
  assert.ok(got.includes('新しく作る: e2e.config.ts'));
  // 土台の実行では、cases/ と try-files と前の写しの行がないことを確かめるため
  assert.ok(got.every((l) => !l.includes('cases/') && !l.includes('try-files') && !l.includes('.前.md')), got.join('\n'));
});

test('工程を渡さないときは、書く先の行を出さない', () => {
  const r = run(e2e(['package.json']));
  assert.equal(places(r).length, 0);
  assert.doesNotMatch(r.stdout, /書く先の数/);
});
