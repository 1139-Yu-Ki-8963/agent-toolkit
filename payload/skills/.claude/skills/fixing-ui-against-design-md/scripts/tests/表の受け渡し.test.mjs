#!/usr/bin/env node
// 目的: 受け渡す JSON の読み書き(決まり/表の受け渡し.sql、writeChanged、直しを書く.mjs が使う 受け渡しの止め.sql)が、ない、読めない、JSON でない、形に合わない、の 4 つを別の理由で止め、書いた中身を読み直して違いを見つけ、中身が同じファイルを書かず、想定していない誤りを 2 行の表示と終了コード 2 にすることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 共通の 決まり/表の受け渡し.sql、確かめる.mjs、e2eを動かす.mjs、直しを書く.mjs と、../共通/references/元のファイルの一覧.schema.json、直した行.schema.json、直しの案.schema.json と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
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
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { openSqlite, register, writeChanged } from '../../../共通/scripts/shared/確かめる.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const common = path.join(HERE, '..', '..', '..', '共通', 'scripts');
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'hand-over-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const at = (name) => path.join(base, name);
const SCHEMA = '元のファイルの一覧';

// 表の手順 {"SQL": "../../共通/scripts/決まり/表の受け渡し.sql", "渡す": …} と同じ入れ方で動かし、出力を返す
function handOver(pass) {
  const db = openSqlite(':memory:');
  register(db, process.cwd());
  try {
    db.exec('CREATE TABLE 値(名前 TEXT PRIMARY KEY, 中身 TEXT)');
    const put = db.prepare('INSERT INTO 値 VALUES(?, ?)');
    for (const [k, x] of Object.entries({ スキル: path.join(HERE, '..', '..'), ...pass })) put.run(k, x === undefined ? null : JSON.stringify(x));
    db.exec(fs.readFileSync(path.join(common, '決まり/表の受け渡し.sql'), 'utf8'));
    return Object.fromEntries(db.prepare('SELECT 名前, 値 FROM 出力').all().map((r) => [r.名前, r.値 === null ? null : JSON.parse(r.値)]));
  } finally { db.close(); }
}
const read = (file, schema, more = {}) => handOver({ 動作: '読む', パス: file, 形: schema, ...more }).受け;
const stopped = (r) => { assert.ok(r.止める, '止まらない'); return r.止める; };
// 表の手順と同じく、字を作り、中身が違うときだけ書いて、書いた直後に確かめる
function writeChecked(file, value, schema) {
  const { 字, 同じ } = handOver({ 動作: '字', パス: file, 値: value });
  const wrote = 同じ !== 1 && writeChanged(file, 字);
  return { wrote, 止める: handOver({ 動作: '書いた', パス: file, 形: schema, 字 }).受け.止める };
}
const thrown = (fn) => { try { fn(); } catch (e) { assert.ok(e.reason !== undefined, String(e)); return e; } return assert.fail('止まらない'); };

test('ない、読めない、JSON でない、形に合わない、を別の理由で止める', { skip: AJV_SKIP }, () => {
  const next = 'step 3-2 から、もう一度返事をする。';
  const none = stopped(read(at('ない.json'), SCHEMA, { 次: next }));
  // 理由が、ファイルがないことだけを述べることを見る
  assert.match(none.理由, /ない\.json がない。$/);
  assert.equal(none.次, next);
  fs.mkdirSync(at('フォルダ.json'));
  // 理由が、読めない原因の番号を持つことを見る
  assert.match(stopped(read(at('フォルダ.json'), SCHEMA)).理由, /を読めない\(EISDIR\)/);
  fs.writeFileSync(at('壊れ.json'), '{');
  // 理由が、JSON の書き方の誤りを述べることを見る
  assert.match(stopped(read(at('壊れ.json'), SCHEMA)).理由, /を JSON として読めない/);
  fs.writeFileSync(at('外れ.json'), '[{"path":"/a"}]');
  const bad = stopped(read(at('外れ.json'), SCHEMA, { 終了: 1 }));
  assert.equal(bad.終了, 1);
  assert.deepEqual(bad.行, ['/0/backup: 必須の欄がない。直し方: 欄を足す']);
  // 理由が、合わない形のファイルの名前を持つことを見る
  assert.match(bad.理由, /形のファイル 元のファイルの一覧\.schema\.json に合わない/);
});

test('書いた中身を返し、形に合わない値は、書いた直後に止める', { skip: AJV_SKIP }, () => {
  const value = [{ path: '/a', backup: '/b' }];
  assert.deepEqual(writeChecked(at('書く.json'), value, SCHEMA), { wrote: true, 止める: null });
  assert.deepEqual(read(at('書く.json'), SCHEMA), { 中身: value, 止める: null });
  stopped(writeChecked(at('書く.json'), [], SCHEMA));
});

test('中身が同じファイルを書かず、書いた中身が違うときと書けないときは、パスを持つ理由で止まる', () => {
  const file = at('画面.css');
  assert.equal(writeChanged(file, '.a {}\r\n'), true);
  const old = new Date(2020, 0, 1);
  fs.utimesSync(file, old, old);
  assert.equal(writeChanged(file, '.a {}\r\n'), false);
  assert.equal(fs.statSync(file).mtimeMs, old.getTime());
  // 途中までしか書けないファイル
  const half = { ...fs, readFileSync: fs.readFileSync, writeFileSync: (f, b) => fs.writeFileSync(f, b.subarray(0, 2)) };
  const cut = thrown(() => writeChanged(file, '.b {}\n', half));
  assert.ok(cut.reason.includes(file) && cut.reason.includes('書くはずだった中身と違う'), cut.reason);
  // 理由が、書けない原因の番号を持つことを見る
  assert.match(thrown(() => writeChanged(at('ないフォルダ/a.css'), 'x')).reason, /を書けない\(ENOENT\)/);
});

test('表の手順の想定していない誤りは、2 行の表示と終了コード 2 で終わり、受けの止めは、その終了コードで終わる', () => {
  fs.writeFileSync(at('部品.js'), 'exports.boom = () => null.x;\n');
  const stop = [{ もし: { 値: '{{受け.止める}}' }, なら: [{ ごと: 'l', 元: '{{受け.止める.行}}', 手順: [{ 誤りに出す: '{{l}}\n' }] }, { 止める: { 終了: '{{受け.止める.終了}}', 理由: '{{受け.止める.理由}}', 次: '{{受け.止める.次}}' } }] }];
  fs.writeFileSync(at('表.json'), JSON.stringify({
    誤り: { 想定外: '例.mjs', 手順: [{ 呼ぶ: at('部品.js'), 関数: 'boom' }] },
    止め: { 想定外: '例.mjs', 部分: { 受けを止める: stop }, 手順: [{ 置く: '受け', 値: { 止める: { 終了: 1, 理由: '例の理由。', 次: '例の次。', 行: ['外れの行'] } } }, { 使う: '受けを止める' }] },
  }));
  const run = (name) => spawnSync(process.execPath, [path.join(common, 'shared', 'e2eを動かす.mjs'), at('表.json'), name], { encoding: 'utf8' });
  const r = run('誤り');
  assert.equal(r.status, 2);
  // 標準エラーが、誤りの場所と 2 行だけであることを見る
  assert.match(r.stderr, /^誤りの場所: at .+\n理由: 例\.mjs が、想定していない誤りで止まった\(.+\)。\nユーザーが次にすること: .+\n$/);
  const t = run('止め');
  assert.equal(t.status, 1);
  assert.equal(t.stderr, '外れの行\n理由: 例の理由。\nユーザーが次にすること: 例の次。\n');
});

test('直した行の形は、余りの欄、絶対パスでない target、空の行の範囲を、欄の場所つきで外れにする', { skip: AJV_SKIP }, () => {
  const ok = { target: '/a/指摘の一覧.json', fixed_numbers: [1], files: [{ path: '/x', file: 'x', lines: [[1, 1]] }] };
  const check = (value) => { fs.writeFileSync(at('直した行-外れ.json'), JSON.stringify(value)); return read(at('直した行-外れ.json'), '直した行', { 次: 'step 3-2 から、もう一度返事をする。' }); };
  assert.equal(check(ok).止める, null);
  for (const [value, where] of [[{ ...ok, 余分: 1 }, '/余分: '], [{ ...ok, target: 'a' }, '/target: '], [{ ...ok, files: [{ ...ok.files[0], lines: [] }] }, '/files/0/lines: ']]) {
    const bad = stopped(check(value));
    assert.ok(bad.理由.includes(where), bad.理由);
  }
});

const script = path.join(common, '直しを書く.mjs');

test('直しを書く.mjs は、直しの案.json がない、読めない、JSON でない、形に合わない、を別の理由で止める', { skip: AJV_SKIP }, () => {
  const run = (name, make) => {
    const tmp = fs.mkdtempSync(at('案-'));
    make?.(path.join(tmp, '直しの案.json'));
    const r = spawnSync(process.execPath, [script, '指摘', '書く', tmp], { encoding: 'utf8' });
    assert.notEqual(r.status, 0, name);
    return r;
  };
  assert.match(run('ない').stderr, /直しの案\.json がない。\nユーザーが次にすること: /);
  assert.match(run('読めない', (f) => fs.mkdirSync(f)).stderr, /直しの案\.json を読めない\(EISDIR\)。/);
  assert.match(run('壊れ', (f) => fs.writeFileSync(f, '{')).stderr, /直しの案\.json を JSON として読めない/);
  const bad = run('外れ', (f) => fs.writeFileSync(f, '{}'));
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^\/folder: 必須の欄がない。直し方: 欄を足す\n/);
  assert.match(bad.stderr, /形のファイル 直しの案\.schema\.json に合わない/);
});

// 直しの案.json の道を作る所で、想定していない誤りを起こす
const BOOM = `data:text/javascript,${encodeURIComponent("import path from 'node:path'; const join = path.join; path.join = (...a) => { if (a.at(-1) === '直しの案.json') null.x; return join(...a); };")}`;
const unexpected = (file, args, name) => {
  const r = spawnSync(process.execPath, ['--import', BOOM, file, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.ok(new RegExp(`^誤りの場所: at .+\\n理由: ${name} が、想定していない誤りで止まった\\(.+\\)。\\nユーザーが次にすること: .+\\n$`).test(r.stderr), r.stderr);
};

test('直しを書く.mjs の想定していない誤りは、2 行の表示と終了コード 2 で終わる', () => {
  unexpected(script, ['指摘', '書く', base], '直しを書く\\.mjs');
});

test('append-skip-list.mjs の想定していない誤りは、2 行の表示と終了コード 2 で終わる', () => {
  unexpected(path.join(HERE, '..', 'append-skip-list.mjs'), [base], 'append-skip-list\\.mjs');
});

test('決まり/make-fix-draft.sql は、選んだ指摘の 2 つの JSON の外れを、外れの行を先に出して止める', { skip: AJV_SKIP }, () => {
  const run = (make) => {
    const tmp = fs.mkdtempSync(at('下書き-'));
    make(path.join(tmp, '選んだ指摘.json'));
    return spawnSync(process.execPath, [path.join(common, 'shared', '書き出す.mjs'), path.join(HERE, '..', '決まり/make-fix-draft.sql'), `一時:=${tmp}`, `指摘:=${tmp}`, `プロジェクト:=${tmp}`], { encoding: 'utf8' });
  };
  for (const [make, want] of [
    [() => {}, /^理由: .+選んだ指摘\.json がない。\nユーザーが次にすること: step 3-1 から、もう一度返事をする。\n$/],
    [(f) => fs.mkdirSync(f), /を読めない\(EISDIR\)。/],
    [(f) => fs.writeFileSync(f, '{'), /を JSON として読めない/],
    [(f) => fs.writeFileSync(f, '{"fix":[],"skip":[]}'), /^\/plans: 必須の欄がない。直し方: 欄を足す\n理由: .+形のファイル 選んだ指摘\.schema\.json に合わない/],
  ]) {
    const r = run(make);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, want);
  }
});
