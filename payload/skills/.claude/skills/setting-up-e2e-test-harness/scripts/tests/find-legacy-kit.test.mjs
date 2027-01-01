#!/usr/bin/env node
// 目的: find-legacy-kit.mjs が、前の形の一式と古い名前のファイルを見分け、実際にあるものだけの移す手順を出すことと、--places を渡したときに、このスキルが作る置き場ごとに上書きか新しく作るかを出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の find-legacy-kit.mjs と、2 つ上の ../共通/assets/e2e-layout.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layout } from '../../../共通/scripts/e2e-layout.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/shared', 'e2eを動かす.mjs');
// 共有の 1 本を 共通/ に置いても同じ表を読むように、表のパスを渡す
const table = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/e2eを動かす.json');
// 作る置き場はスキルごとに違うので、テストを持つスキルの名前をフォルダの名前から取るため
const SKILL = path.basename(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const mine = layout.places.filter((p) => p.create.includes(SKILL));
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
const run = (...a) => spawnSync(process.execPath, [script, table, 'find-legacy-kit', ...a], { encoding: 'utf8' });
const steps = (r) => r.stdout.split('\n').filter((l) => l.startsWith('移す手順: ')).map((l) => l.slice('移す手順: '.length));

test('前の形の一式は、一式にある行だけを、工程と ID と番号を置き換えた移す手順で出し、ファイルを動かさない', () => {
  const files = ['e2e.config.ts', 'package.json', '.npmrc', '準備情報.json', '準備情報.html', '記録-土台.md', '記録-結合.md',
    'tools/run-e2e.mjs', 'services/db.ts', 'prep/data.ts', 'tests/fixtures.ts', 'tests/auth.setup.e2e.ts', 'tests/準備の確かめ-土台.e2e.ts', 'tests/準備の確かめ-結合.e2e.ts', 'tests/結合-TC-001.e2e.ts', 'vite.e2e.config.ts', '.env.local', 'results/', 'logs/', '.e2e/', '.e2e-db/'];
  const dir = e2e(files);
  const r = run(dir);
  assert.equal(r.status, 0, r.stdout);
  // 出力の 1 行目で、前の形の一式と見分けたことを確かめるため
  assert.match(r.stdout, /^前の形の一式: ある/);
  const want = ['準備情報.json を info/準備情報.json に移す', '準備情報.html を reports/準備情報.html に移す', '記録-土台.md を info/記録.json に移す', '記録-結合.md を cases/結合/記録.json に移す',
    'tools/run-e2e.mjs を lib/run-e2e.mjs に移す', 'services/ を lib/services/ に移す', 'prep/data.ts を lib/data.ts に移す',
    'tests/fixtures.ts を lib/fixtures.ts に移す', 'tests/auth.setup.e2e.ts を lib/auth.setup.e2e.ts に移す', 'tests/準備の確かめ-土台.e2e.ts を lib/準備の確かめ.e2e.ts に移す',
    'tests/準備の確かめ-結合.e2e.ts を cases/結合/準備の確かめ.e2e.ts に移す', 'tests/結合-TC-001.e2e.ts を cases/結合/結合-TC-001.e2e.ts に移す', 'vite.e2e.config.ts を lib/vite.e2e.config.ts に移す',
    '.env.local を secrets/generated.env に移す', 'results/ を work/results/ に移す', 'logs/ を work/logs/ に移す', '.e2e/ を work/.e2e/ に移す', '.e2e-db/ を work/.e2e-db/ に移す'];
  // 移す手順を、出す順によらずに比べるため
  assert.deepEqual(steps(r).sort(), want.sort());
  // 前の形の一式の移す手順の数の行のあとに、古い名前のファイルの行があることを確かめるため
  assert.match(r.stdout, new RegExp(`移す手順の数: ${want.length}\n古い名前のファイル: ない\n$`));
  for (const f of files) assert.ok(fs.existsSync(path.join(dir, f)), `${f} を動かした`);
});

test('tools/run-e2e.mjs だけを持つ一式も前の形とし、ない行は出さない', () => {
  const r = run(e2e(['e2e.config.ts', 'tools/run-e2e.mjs']));
  assert.deepEqual([r.stdout.split('\n')[0], steps(r)], ['前の形の一式: ある', ['tools/run-e2e.mjs を lib/run-e2e.mjs に移す']]);
});

test('新しい形の一式と、e2e.config.ts のないフォルダと、識別用の文字のないフォルダは「ない」', () => {
  for (const files of [['e2e.config.ts', 'info/準備情報.json', '準備情報.json', 'lib/run-e2e.mjs'], ['準備情報.json', 'tools/run-e2e.mjs'], ['e2e.config.ts', 'package.json'], []]) {
    const r = run(e2e(files));
    assert.ok(r.status === 0 && r.stdout.trim() === '前の形の一式: ない\n古い名前のファイル: ない', `${files.join(' ')}\n${r.stdout}`);
  }
});

test('e2e のフォルダがないとき(初めての準備)は「ない」で終了コード 0', () => {
  const r = run(path.join(tmp, 'ない'));
  assert.ok(r.status === 0 && r.stdout.trim() === '前の形の一式: ない\n古い名前のファイル: ない', r.stdout);
});

test('今の形の e2e/ に古い名前のファイルがあるときは、止めずに、ある組だけの移す手順を出し、ファイルを動かさない', () => {
  const files = ['e2e.config.ts', 'info/準備情報.json', 'info/記録-土台.md', 'lib/準備の確かめ-土台.e2e.ts', 'lib/準備の確かめ.e2e.ts'];
  const dir = e2e(files);
  const r = run(dir, '--places');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.split('\n');
  assert.equal(lines[0], '前の形の一式: ない');
  assert.equal(lines[1], '古い名前のファイル: ある');
  // 古い名前の 2 つのファイルの移す手順が、順によらずそろうことを確かめるため、並べて比べる
  assert.deepEqual(steps(r).sort(), ['info/記録-土台.md を info/記録.json に移す', 'lib/準備の確かめ-土台.e2e.ts を lib/準備の確かめ.e2e.ts に移す'].sort());
  for (const f of files) assert.ok(fs.existsSync(path.join(dir, f)), `${f} を動かした`);
  const one = run(e2e(['e2e.config.ts', 'info/準備情報.json', 'info/記録-土台.md']));
  assert.deepEqual(steps(one), ['info/記録-土台.md を info/記録.json に移す']);
});

test('前の形の一式と古い名前のファイルの両方があるときは、両方の移す手順を出す', () => {
  const r = run(e2e(['e2e.config.ts', '準備情報.json', 'lib/準備の確かめ-土台.e2e.ts']));
  assert.equal(r.stdout, '前の形の一式: ある\n移す手順: 準備情報.json を info/準備情報.json に移す\n移す手順の数: 1\n古い名前のファイル: ある\n移す手順: lib/準備の確かめ-土台.e2e.ts を lib/準備の確かめ.e2e.ts に移す\n');
});

test('呼び出しの誤りは終了コード 2', () => {
  assert.equal(run().status, 2);
  assert.equal(run(path.join(e2e(['e2e.config.ts']), 'e2e.config.ts')).status, 2);
  assert.equal(run(e2e([]), 'x', 'y').status, 2);
  assert.equal(run(e2e([]), '').status, 2);
  assert.equal(run(e2e([]), '--places', '結合', 'x').status, 2);
  assert.equal(run(e2e([]), '--places', '').status, 2);
});

test('呼び出しの誤りは、標準エラーに、何が起きたかと直し方を出し、標準出力に出さない', () => {
  for (const r of [run(), run(path.join(e2e(['e2e.config.ts']), 'e2e.config.ts'))]) {
    assert.equal(r.status, 2);
    assert.equal(r.stdout, '');
    // 呼び出しの誤りに、直し方が添えてあることを確かめるため
    assert.match(r.stderr, /呼び出しの誤り: .+。直し方: /);
  }
});

const places = (r) => r.stdout.split('\n').filter((l) => l.startsWith('書く先: ')).map((l) => l.slice('書く先: '.length));

// 置き場のパスを、工程の字と、名前が実行ごとに決まる所の手前のフォルダにして、出す形にするため
const relOf = (p, stage) => {
  // 置き場の末尾の /** を / に置き換え、期待するフォルダのパスを作るため
  let rel = p.path.replaceAll('<工程>', stage).replace(/\/\*\*$/, '/');
  if (rel.includes('<')) rel = rel.slice(0, rel.lastIndexOf('/', rel.indexOf('<')) + 1);
  return rel;
};

test('工程を渡すと、e2e のフォルダがないときは、このスキルが作る置き場のすべてを「新しく作る」で、山かっこを工程の字にして出す', () => {
  const r = run(path.join(tmp, 'まだない', 'e2e'), '--places', '結合');
  assert.equal(r.status, 0, r.stderr);
  const got = places(r);
  // すべての行が新しく作る行で、工程の字に置き換えたことを確かめるため
  assert.ok(got.length > 0 && got.every((l) => l.startsWith('新しく作る: ')), r.stdout);
  assert.deepEqual(got.map((l) => l.slice('新しく作る: '.length)), [...new Set(mine.map((p) => relOf(p, '結合')))]);
  // 名前が実行ごとに決まる置き場を、山かっこのまま出さず、フォルダの行を重ねて出さないことを確かめるため
  assert.ok(got.every((l) => !l.includes('<')), r.stdout);
  assert.equal(new Set(got).size, got.length);
  // 最後の行の書く先の数が、期待する件数と同じことを確かめるため
  assert.match(r.stdout, new RegExp(`書く先の数: ${got.length}\n$`));
});

test('あるパスは、持ち主が「プロジェクト」なら「上書きしない」、ほかは「上書き」とし、工程を渡さないときはテストケースに結び付く置き場を出さない', () => {
  const plain = mine.filter((p) => !p.path.includes('<') && !p.path.endsWith('**'));
  const dir = e2e(plain.map((p) => p.path));
  const got = places(run(dir, '--places'));
  for (const p of plain) assert.ok(got.includes(`${p.owner === 'プロジェクト' ? '上書きしない' : '上書き'}: ${p.path}`), `${p.path}\n${got.join('\n')}`);
  // 工程を渡さない呼び出しでは、cases/ と try-files と前の写しの行がないことを確かめるため
  assert.ok(got.every((l) => !l.includes('cases/') && !l.includes('try-files') && !l.includes('.前.md')), got.join('\n'));
  const fresh = places(run(path.join(tmp, 'まだない-2', 'e2e'), '--places'));
  const want = [...new Set(mine.filter((p) => !p.path.includes('<工程>') && p.path !== 'work/.e2e/try-files/**').map((p) => relOf(p, '')))];
  assert.deepEqual(fresh.map((l) => l.slice('新しく作る: '.length)), want);
});

test('--places を渡さないときは、書く先の行を出さない', () => {
  const r = run(e2e(['package.json']));
  assert.equal(places(r).length, 0);
  // 書く先の数の行が出ないことを確かめるため
  assert.doesNotMatch(r.stdout, /書く先の数/);
});
