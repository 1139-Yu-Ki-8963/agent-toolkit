#!/usr/bin/env node
// 目的: make-adjust-prompt.js が、測る段と測る前の段の委任の指示文の空欄を、状況の行だけで埋め、確かめるコマンドを止まった段ごとに並べ、親の AI から伝えることを、ユーザーが決めた続け方、記録の外れ、親の確かめで外れたこと、なしの順に選び、前の形の一式に古い方法の文を足し、呼び出しの誤りを中止の 2 行で返すかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../make-adjust-prompt.js、../../references/調べて合わせる.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'make-adjust-prompt.js');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-adjust-prompt-test-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
const put = (d, name, v) => fs.writeFileSync(path.join(d, name), typeof v === 'string' ? v : JSON.stringify(v));
const RUN = { cwd: '/kit', measure: 'MEASURE-CMD', probe: 'PROBE-CMD', normalRow: 'NORMAL-CMD', photos: 'PHOTOS-CMD' };
function tmp(layout) {
  const d = path.join(root, 'w' + (n++)); fs.mkdirSync(d);
  put(d, 'target.json', { kitDir: '/kit', kitLayout: layout || '新しい形' });
  put(d, 'target-scan.json', { kit: { items: { dir: '/scan-kit', layout: '新しい形' } } });
  put(d, 'db-run.json', RUN);
  return d;
}
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: root });
const state = d => JSON.parse(fs.readFileSync(path.join(d, 'adjust-rounds.json'), 'utf8'));

test('測る段の指示文は、状況の行の空欄を埋め、adapter-notes.json の形の例の山かっこを残す', () => {
  const d = tmp();
  put(d, 'failure.json', { tag: 'not-shown' });
  const r = run(['--tmp', d, '--failure', '行が出ない']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^この指示文を受けた者は、画面の崩れを測るテストを/);
  assert.match(r.stdout, /- 測るテストのコマンド: MEASURE-CMD\n/);
  assert.match(r.stdout, /- 測るテストの失敗の 1 行目: 行が出ない\n/);
  assert.match(r.stdout, /- 失敗の種類を書いた failure.json: ある\(失敗の種類 not-shown\)\n/);
  assert.match(r.stdout, /- 調べるテストの結果 probe.json: ない\n/);
  assert.match(r.stdout, /--verify --tmp ".*" --kit "\/kit"/);
  assert.match(r.stdout, /- 親の AI から伝えること: なし\n/);
  assert.match(r.stdout, /"failure": "<測るテストの失敗の 1 行目>"/);
});

test('親の AI から伝えることは、ユーザーが決めた続け方を先に使い、記録の外れ(pendingTell)は 1 回使って消す', () => {
  const d = tmp();
  put(d, 'adjust-rounds.json', { rounds: [{ called: null, result: '記録の外れ' }], notesMissed: true, pendingTell: '記録の外れ: 外れ: hooks: 空' });
  const a = run(['--tmp', d, '--failure', 'x', '--user-way', '待ちを長くする']);
  assert.match(a.stdout, /- 親の AI から伝えること: ユーザーが決めた続け方: 待ちを長くする\n/);
  assert.equal(state(d).pendingTell, null);
  put(d, 'adjust-rounds.json', { rounds: [], notesMissed: true, pendingTell: '記録の外れ: 外れ: hooks: 空' });
  assert.match(run(['--tmp', d, '--failure', 'x']).stdout, /- 親の AI から伝えること: 記録の外れ: 外れ: hooks: 空\n/);
  assert.match(run(['--tmp', d, '--failure', 'x']).stdout, /- 親の AI から伝えること: なし\n/);
});

test('測る前の段の指示文は、止まった段ごとの確かめるコマンドを並べ、前に合格した同じ段がまた止まったときは、親の確かめで外れたことを伝える', () => {
  const d = tmp();
  const a = run(['--tmp', d, '--called', '4-4', '--stopped', 'ふだんの 1 行を作れない']);
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /- 止まった step: 4-4\n/);
  assert.match(a.stdout, /- 確かめるコマンド: 作業フォルダで node ".*\/scripts\/make-db-tests.js" --tmp ".*" --kit "\/kit"、\/kit で NORMAL-CMD\n/);
  assert.match(a.stdout, /- 親の AI から伝えること: なし\n/);
  put(d, 'adjust-rounds.json', { rounds: [{ called: '4-4', result: '合格' }], notesMissed: false, pendingTell: null });
  assert.match(run(['--tmp', d, '--called', '4-4', '--stopped', 'まだ作れない']).stdout, /- 親の AI から伝えること: 親の確かめで外れた: まだ作れない\n/);
  const s = run(['--tmp', d, '--called', '3-2', '--stopped', 'サーバーのコードがない']);
  assert.match(s.stdout, /- 準備の一式のフォルダ: \/scan-kit\n/);
  assert.match(s.stdout, /read-target.js" --decide/);
});

test('準備の一式が前の形のときは、古い方法の文を、親の AI から伝えることの「なし」と置き換える', () => {
  const d = tmp('前の形');
  assert.match(run(['--tmp', d, '--failure', 'x']).stdout, /- 親の AI から伝えること: 準備の一式は前の形です。/);
});

test('引数が足りないときと、測る前の段の番号が違うときは、終了コード 2 と中止の 2 行', () => {
  const d = tmp();
  for (const args of [['--tmp', d], ['--tmp', d, '--called', '9-9', '--stopped', 'x'], ['--bad', 'x']]) {
    const r = run(args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+\n$/);
  }
});

test('状況の行「伏せて読むコマンド」は、read-masked.mjs を準備の一式のフォルダを --secrets にして呼ぶ形で埋め(準備の一式がないときは --secrets を付けない)、読むファイルを伏せて読む決まりと、行を探すときの --grep の決まりが指示文にある', () => {
  const skill = path.resolve(__dirname, '..', '..').split(path.sep).join('/');
  for (const args of [['--failure', '行が出ない'], ['--called', '4-2', '--stopped', 'x']]) {
    const d = tmp();
    if (args[0] === '--failure') put(d, 'failure.json', { tag: 'not-shown' });
    const r = run(['--tmp', d, ...args]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes('- 伏せて読むコマンド: node "' + skill + '/scripts/read-masked.mjs" --secrets "/kit" <ファイル>...\n'), r.stdout);
    assert.match(r.stdout, /ファイルを読むツールで開かない/);
    assert.match(r.stdout, /ファイルを名前で探すツールで.*--grep <正規表現>/);
  }
});

test('指示文は、利用者を勝手に変えない決まりと「変えたい利用者:」の行を持ち、呼ぶ前の kit.json の利用者を控える(最初の 1 回だけ)', () => {
  const d = tmp();
  put(d, 'kit.json', { authState: { value: '店員' } });
  const a = run(['--tmp', d, '--failure', 'x']);
  assert.match(a.stdout, /画面を開く利用者は、調べ役が決めない/);
  assert.match(a.stdout, /変えたい利用者: <役割の名前/);
  assert.equal(state(d).kitUser, '店員');
  put(d, 'kit.json', { authState: { value: '店長' } });
  run(['--tmp', d, '--failure', 'x']);
  assert.equal(state(d).kitUser, '店員');
});

test('準備の一式のフォルダがないとき(target-scan.json の kit.items がない測る前の最初の段)は、「伏せて読むコマンド」に --secrets を付けない', () => {
  const skill = path.resolve(__dirname, '..', '..').split(path.sep).join('/');
  const d = tmp();
  put(d, 'target-scan.json', { kit: {} });
  const r = run(['--tmp', d, '--called', '3-2', '--stopped', 'x']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('- 伏せて読むコマンド: node "' + skill + '/scripts/read-masked.mjs" <ファイル>...\n'), r.stdout);
  assert.ok(!r.stdout.includes('--secrets'), r.stdout);
});

test('--named は、かぎかっこの中の字が役割の呼び名と全部同じときだけ、その役割を screen-user.json に書いて指示文を出す', () => {
  const d = tmp();
  const kit = path.join(root, 'kit-named' + (n++));
  fs.mkdirSync(path.join(kit, 'info'), { recursive: true });
  put(path.join(kit, 'info'), '準備情報.json', { categories: { アカウント: { roles: ['店員', '店長'].map((name, i) => ({ id: 'role-' + (i + 1), name, canDo: 'x', evidence: [] })) } } });
  put(d, 'target.json', { kitDir: kit, kitLayout: '新しい形', componentName: '注文' });
  const r = run(['--tmp', d, '--failure', 'x', '--user-way', '画面を開く利用者を回答の役割に変えた', '--named', '利用者は「店長」にして']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'screen-user.json'), 'utf8')), { role: '店長', source: 'ユーザーの指定' });
  assert.match(r.stdout, /- 親の AI から伝えること: ユーザーが決めた続け方: 画面を開く利用者を回答の役割に変えた\n/);
});

test('--named の回答の文に、役割の呼び名と全部同じ字のかぎかっこがないときは、終了コード 5 と「聞く:」「理由:」の 2 行を出し、指示文も screen-user.json も adjust-rounds.json も書かない', () => {
  const d = tmp();
  const kit = path.join(root, 'kit-named' + (n++));
  fs.mkdirSync(path.join(kit, 'info'), { recursive: true });
  put(path.join(kit, 'info'), '準備情報.json', { categories: { アカウント: { roles: [{ id: 'role-1', name: '店長', canDo: 'x', evidence: [] }] } } });
  put(d, 'target.json', { kitDir: kit, kitLayout: '新しい形', componentName: '注文' });
  const r = run(['--tmp', d, '--failure', 'x', '--named', '利用者は「店」にして']);
  assert.equal(r.status, 5);
  assert.equal(r.stdout, '聞く: 画面を開く利用者\n理由: 回答の文に、役割の呼び名と全部同じ字をかぎかっこに入れた利用者がない(選べる役割: 店長)\n');
  assert.ok(!fs.existsSync(path.join(d, 'screen-user.json')) && !fs.existsSync(path.join(d, 'adjust-rounds.json')));
});
