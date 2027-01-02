// 共通の SQL の部品 10 個。呼ぶ側(.mjs)と同じく、材料を渡して、返る行と文と終了コードを比べる
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { judgeSync, judgeValue } from '../確かめる.mjs';
import { SHARED } from './部品.mjs';

const run = (name, inputs) => judgeSync({ rules: path.join(SHARED, name), inputs });

test('まとめ.sql/読めない入力.sql: 道と誤りから、止まる理由と次にすることを作る', () => {
  assert.deepEqual(judgeValue('まとめ.sql/読めない入力.sql', { 道: 'a.json', 誤り: 'ENOENT' }),
    { 理由: 'a.json を読めない(ENOENT)', 次: 'JSON のパスと中身の書き方を確かめてから、もう一度実行する', 終了: 1 });
  const own = judgeValue('まとめ.sql/読めない入力.sql', { 道: 'a.json', 誤り: 'x', 読めないとき: '作り直す', 中止の終了: 4 });
  assert.deepEqual([own.次, own.終了], ['作り直す', 4]);
});

test('まとめ.sql/つながりの一覧の形の外れ.sql: 空の道は / にし、順を保ち、終了は 2', () => {
  const r = judgeValue('まとめ.sql/つながりの一覧の形の外れ.sql', { 外れ: [{ 道: '', 文: 'm1' }, { 道: '/a', 文: 'm2' }] });
  assert.deepEqual(r.形.required, ['つながり']);
  assert.equal(r.形.additionalProperties, false);
  assert.deepEqual({ 行: r.行, 終了: r.終了 }, { 行: [
    '/: つながりの一覧の形が違う(m1)。直し方: 一覧の欄を内蔵の形に合わせる',
    '/a: つながりの一覧の形が違う(m2)。直し方: 一覧の欄を内蔵の形に合わせる'], 終了: 2 });
});

test('まとめ.sql/形のファイルの不備.sql: 閉じていない、必須がない、空の字を許す、を挙げ、整った節は挙げない', () => {
  const r = judgeValue('まとめ.sql/形のファイルの不備.sql', { 節: [
    { 場所: '', 中: { type: 'object', properties: { a: {} } } },
    { 場所: '/properties/a', 中: { type: 'string' } },
    { 場所: '/ok', 中: { type: 'object', additionalProperties: false, required: ['a'], properties: { a: {} } } },
    { 場所: '/ok2', 中: { type: 'string', minLength: 1 } }] });
  assert.deepEqual(r.行.map((l) => l.split('。')[0]), [
    '/: 形のファイルの / が閉じていない',
    '/: 形のファイルの / に必須がない',
    '/properties/a: 形のファイルの /properties/a が空の文字列を許す']);
});

test('まとめ.sql/形の外れの問題.sql: 不備と外れの文を、場所、理由、直し方の行にする', () => {
  const r = judgeValue('まとめ.sql/形の外れの問題.sql', { 名: '元', 形: 's.json', 不備: ['閉じていない'], 外れ: ['/a: 型が違う。直し方: 字にする', '/b: 欄がない'] });
  assert.deepEqual(r.行, [
    { 場所: 's.json', 理由: '閉じていない', 直し方: '形のファイルを直す', 終了: 1 },
    { 場所: '元 の /a', 理由: '型が違う', 直し方: '字にする', 終了: 1 },
    { 場所: '元 の /b', 理由: '欄がない', 直し方: '値を直す', 終了: 1 }]);
});

test('まとめ.sql/書いた中身.sql: 書けないときと中身が違うときは 2 で止め、同じなら問題なし', () => {
  const f = (誤り, 同じ) => run('まとめ.sql/書いた中身.sql', { 道: { 値: '/d/f' }, 親: { 値: '/d' }, 誤り: { 値: 誤り }, 同じ: { 値: 同じ } }).問題;
  assert.deepEqual(f('', '1'), []);
  assert.deepEqual(f('EACCES', '').map((p) => [p.理由, p.終了]), [['/d/f を書けない(EACCES)。', 2]]);
  assert.deepEqual(f('', '0').map((p) => [p.理由, p.終了]), [['/d/f に書いた中身が、書くはずだった中身と違う。', 2]]);
});

test('まとめ.sql/書き出しの消すファイル.sql: 宣言したフォルダの直下の普通のファイルだけを消せる', () => {
  const 宣言 = [{ 値: [], 固定: true, フォルダ: true }];
  const one = { 道: 'o/a.json', 型: 'string', 末尾が区切り: false, 合う: [{ 宣言: 0, 親: '/p/o' }], 親: '/p/o', 誤り: null, 有る: true, ファイル: true, リンク: false };
  const why = (x, d = 宣言) => judgeValue('まとめ.sql/書き出しの消すファイル.sql', { 宣言: d, 消す: [{ ...one, ...x }] }).理由;
  assert.equal(why({}), null);
  assert.equal(why({ 道: 'o/../a.json' }), 'o/../a.json は消さない(道の形が違う)');
  assert.equal(why({ 合う: [] }), 'o/a.json は消さない(消してよいフォルダの直下の、決まった名前のファイルでない)');
  assert.equal(why({ ファイル: false, リンク: true }), 'o/a.json は消さない(リンク)');
  assert.equal(why({ 親: '/else' }), 'o/a.json は消さない(リンクをたどった先が、消してよいフォルダの外)');
  assert.equal(why({}, []), 'o/a.json は消さない(決まりに、消してよいフォルダの宣言がない)');
});

test('まとめ.sql/ツールのフォルダを消す.sql: このスキルの中の .tools と .npm-cache だけを許す', () => {
  const why = (消すツール) => judgeValue('まとめ.sql/ツールのフォルダを消す.sql', { 消すツール, スキル: '/s', 区切り: '/' }).理由;
  assert.equal(why([{ 道: '/s/.tools', 名: '.tools', 親: '/s' }, { 道: '/s/x/.npm-cache', 名: '.npm-cache', 親: '/s/x' }]), null);
  assert.equal(why([{ 道: '/s2/.tools', 名: '.tools', 親: '/s2' }, { 道: '/s/src', 名: 'src', 親: '/s' }]),
    '消せるのは、このスキルの中の .tools と .npm-cache だけで、/s2/.tools、/s/src は消さない');
});

test('まとめ.sql/書く中身の形の外れ.sql: then の行と同じ行を除き、理由と次と終了を決める', () => {
  const r = judgeValue('まとめ.sql/書く中身の形の外れ.sql', { 外れ: ['/a: x', 'must match "then" schema', '/a: x', '/b: y'], 先: 'o.json', 形: 's.json', 指定: null });
  assert.deepEqual(r, { 行: ['/a: x', '/b: y'], 理由: 'o.json に書く中身が、形のファイル s.json に合わない(2 件。/a: x)。', 次: 'スキルを最初から実行し直す。', 終了: 2 });
  const s = judgeValue('まとめ.sql/書く中身の形の外れ.sql', { 外れ: ['/a: x'], 先: 'o', 形: 's', 指定: { 理由: '{先}は{件数}件', 次: '{形}を見る', 終了: 1 } });
  assert.deepEqual([s.理由, s.次, s.終了], ['oは1件', 'sを見る', 1]);
});

test('まとめ.sql/表の消す先.sql: 表に字で書いた相対パスだけを通す', () => {
  const f = (先, o = {}) => judgeValue('まとめ.sql/表の消す先.sql', { 型: typeof 先, 先: `${先}`, 絶対: false, 親が空: false, ...o }).文;
  assert.equal(f('a/b'), null);
  for (const x of ['', '.', 'a/../b', '{{x}}']) assert.equal(f(x), `消す先が、表に字で書いた相対パスでない: ${x}`);
  assert.equal(f('/a', { 絶対: true }), '消す先が、表に字で書いた相対パスでない: /a');
  assert.equal(f('a', { 親が空: true }), '消す先の親が空');
});

test('まとめ.sql/順に動かすの受け渡し.sql: ないとき、JSON でないとき、形に合わないときに 2 で止める', () => {
  const f = (m) => run('まとめ.sql/順に動かすの受け渡し.sql', { 材料: { 中身: { 道: 'v.json', 形: 'f', ...m } } });
  assert.deepEqual(f({ 外れ: { code: 0, lines: [] } }).問題, []);
  assert.deepEqual(f({ 符号: 'ENOENT' }).問題.map((p) => [p.理由, p.終了]), [['v.json がない。', 2]]);
  assert.equal(f({ 誤り: 'bad\nat 1' }).問題[0].理由, 'v.json を JSON として読めない(bad)。');
  const r = f({ 外れ: { code: 1, lines: ['/a: x', '/a: x'] }, 次: '直す' });
  assert.deepEqual(r.出す物.行, ['/a: x']);
  assert.deepEqual([r.問題[0].理由, r.問題[0].直し方], ['v.json の中身が、形のファイル f.schema.json に合わない(1 件。/a: x)。', '直す']);
});

test('まとめ.sql/ひな形の確かめ.sql: 閉じ忘れ、始まりのない終わり、ない名前とない部品の文を作り、整った札は NULL', () => {
  const 文 = (m) => judgeValue('まとめ.sql/ひな形の確かめ.sql', m).文;
  assert.equal(文({ 札: [['#', 'a'], ['#', 'b'], ['/', 'b'], ['/', 'a']] }), null);
  assert.equal(文({ 札: [['#', 'a']] }), 'ひな形の {{a}} が閉じていない');
  assert.equal(文({ 札: [['#', 'a'], ['/', 'b']] }), 'ひな形の {{/b}} に対応する始まりがない');
  assert.equal(文({ ない名前: 'x' }), 'ひな形の x に入れる値がない');
  assert.equal(文({ ない部品: 'p' }), 'ひな形の部品 p がない');
});
