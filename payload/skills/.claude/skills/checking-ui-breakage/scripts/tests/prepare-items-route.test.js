#!/usr/bin/env node
// 目的: prepare-items-route.js が、点検の道ごとに準備を行うかを確かめる。ブラウザ側は何もしない。DB は前の実行のアダプタと記録を、一時フォルダにないものだけ写し(adapter-notes.json は fills を除く)、雛形の版が新しいときだけ比べた文面を出す。API は測る設定と応答の取得の失敗を、標準エラーの文で見分けた理由の 2 行にする。measure-breaks.js と project-parts.mjs は偽のスクリプトに置き換える。
// 引数: なし
// 読むもの: ../prepare-items-route.js、../e2e-layout.mjs、../../../共通/assets/e2e-layout.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'prepare-items-route-test-'));
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + String(e.message).split('\n')[0] + ')\n'); } }
try {
  const bin = path.join(root, 'skill', 'scripts');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(root, 'skill', 'assets'));
  for (const n of ['prepare-items-route.js', 'e2e-layout.mjs']) fs.copyFileSync(path.join(__dirname, '..', n), path.join(bin, n));
  fs.copyFileSync(path.join(__dirname, '..', '..', 'assets', 'e2e-layout.json'), path.join(root, 'skill', 'assets', 'e2e-layout.json'));
  // 偽の measure-breaks.js: FAKE_CONFIG と FAKE_CAPTURE に文があれば、その文で失敗する。
  fs.writeFileSync(path.join(bin, 'measure-breaks.js'), "const a=process.argv[2];const m=a==='--config-from'?process.env.FAKE_CONFIG:process.env.FAKE_CAPTURE;if(m){process.stderr.write('失敗: '+m+'\\n');process.exit(2)}require('fs').appendFileSync(require('path').join(__dirname,'calls.txt'),a+'\\n');\n");
  // 偽の project-parts.mjs: FAKE_PARTS が 1 なら差分の文面を出して 1、2 なら失敗する。
  fs.writeFileSync(path.join(bin, 'project-parts.mjs'), "const c=Number(process.env.FAKE_PARTS||0);if(c===1){process.stdout.write('雛形が新しい: 1.1.0\\n直す提案: x\\n')}if(c===2){process.stderr.write('失敗: adapter.ts を読めない\\n')}process.exit(c);\n");
  const tmp = path.join(root, 'tmp');
  const kit = path.join(root, 'e2e');
  const screen = path.join(kit, 'screens', '会員');
  fs.mkdirSync(screen, { recursive: true });
  const setTarget = (route) => { fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp); fs.writeFileSync(path.join(tmp, 'target.json'), JSON.stringify({ route, kitDir: kit, componentName: '会員' })); };
  const run = env => spawnSync(process.execPath, [path.join(bin, 'prepare-items-route.js'), '--tmp', tmp], { encoding: 'utf8', env: Object.assign({}, process.env, { FAKE_CONFIG: '', FAKE_CAPTURE: '', FAKE_PARTS: '' }, env) });

  t('ブラウザ側の道は、何も書かず何も出さずに 0', () => {
    setTarget('ブラウザ側');
    const r = run({});
    assert.deepStrictEqual([r.status, r.stdout, fs.readdirSync(tmp)], [0, '', ['target.json']]);
  });
  t('DB の道は、前の実行のファイルのうち一時フォルダにないものだけを写し、adapter-notes.json の fills を除く', () => {
    setTarget('DB');
    fs.writeFileSync(path.join(screen, 'adapter.ts'), '// 前の実行\n');
    fs.writeFileSync(path.join(screen, 'adapter-notes.json'), JSON.stringify({ hooks: [1], fills: [2] }));
    fs.writeFileSync(path.join(tmp, 'adapter.ts'), '// この実行\n');
    const r = run({});
    assert.deepStrictEqual([r.status, r.stdout], [0, ''], r.stderr);
    assert.strictEqual(fs.readFileSync(path.join(tmp, 'adapter.ts'), 'utf8'), '// この実行\n');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'adapter-notes.json'), 'utf8')), { hooks: [1] });
    assert.ok(!fs.existsSync(path.join(tmp, 'adjust.json')));
  });
  t('DB の道で雛形の版が新しいときは、比べた文面を標準出力に出して 0。比べられないときは 2 と理由の 2 行', () => {
    setTarget('DB');
    const a = run({ FAKE_PARTS: '1' });
    assert.deepStrictEqual([a.status, a.stdout], [0, '雛形が新しい: 1.1.0\n直す提案: x\n']);
    const b = run({ FAKE_PARTS: '2' });
    assert.ok(b.status === 2 && /^理由: プロジェクトのアダプタと雛形の版を比べられない\(失敗: adapter.ts を読めない\)$/m.test(b.stderr) && /^ユーザーが次にすること: .*screens\/会員\/adapter.ts を読めるか/m.test(b.stderr), b.stderr);
  });
  t('API の道は、測る設定を書いてから応答を取り、0', () => {
    setTarget('API');
    fs.rmSync(path.join(bin, 'calls.txt'), { force: true });
    const r = run({});
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(fs.readFileSync(path.join(bin, 'calls.txt'), 'utf8'), '--config-from\n--capture\n');
  });
  t('API の道の失敗は、標準エラーの文で理由とユーザーが次にすることを分ける', () => {
    setTarget('API');
    const cases = [
      [{ FAKE_CONFIG: 'measure がない' }, /^理由: 測る設定を書けない\(失敗: measure がない\)$/m, /^ユーザーが次にすること: 理由の行が挙げたこと/m],
      [{ FAKE_CAPTURE: 'ログインの状態で画面を開けない(/login に移った)' }, /^理由: ログインの状態で画面を開けない\(/m, /global setup/],
      [{ FAKE_CAPTURE: '/api/members に当たる応答が 15 秒で来ない' }, /^理由: 失敗: \/api\/members に当たる応答が 15 秒で来ない$/m, /開発サーバーと API のサーバー/],
      [{ FAKE_CAPTURE: '/api/members の応答に、オブジェクトの配列がない(行が 1 件もないときも含む)' }, /^理由: 失敗: \/api\/members の応答に、オブジェクトの配列がない/m, /開発 DB に、この画面が描く行を/],
      [{ FAKE_CAPTURE: 'listen EPERM' }, /^理由: API の応答を取れない\(失敗: listen EPERM\)$/m, /同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する/],
    ];
    for (const [env, reason, next] of cases) {
      const r = run(env);
      assert.ok(r.status === 2 && reason.test(r.stderr) && next.test(r.stderr), r.stderr);
    }
  });
  t('API の道で、ブラウザのパッケージがないときは、呼んだ先の 2 行のまま 127', () => {
    setTarget('API');
    fs.writeFileSync(path.join(bin, 'measure-breaks.js'), "if(process.argv[2]==='--capture'){process.stderr.write('理由: パッケージがない: playwright(架空)。\\nユーザーが次にすること: step 1-2 へ進む(架空)。\\n');process.exit(127)}\n");
    const r = run({});
    assert.strictEqual(r.status, 127, r.stderr);
    assert.match(r.stderr, /^理由: パッケージがない: playwright\(架空\)/m);
    assert.match(r.stderr, /^ユーザーが次にすること: step 1-2 へ進む/m);
  });
  t('target.json がないときと、知らない点検の道と、呼び出しの誤りは 2', () => {
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
    assert.ok(/^理由: target.json を読めない/m.test(run({}).stderr));
    setTarget('ほか');
    assert.strictEqual(run({}).status, 2);
    assert.strictEqual(spawnSync(process.execPath, [path.join(bin, 'prepare-items-route.js')], { encoding: 'utf8' }).status, 2);
  });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
