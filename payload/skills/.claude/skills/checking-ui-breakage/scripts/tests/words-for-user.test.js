#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/declare.sql、決まり/まとめ.sql/confirm-write-to.sql、決まり/まとめ.sql/db-confirm.sql、決まり/まとめ.sql/show-results.sql のテスト。ユーザーに見せる文面(step 2-2 の宣言、3-4 の置き場の質問、4-9 の DB の確認、8-11 の崩れの一覧と移す手順の塊、完了の報告の文面)が、今の手順書と全スキル共通の決まりの文面と一字一句同じになること、宣言を一時フォルダを作る前に依頼の記入の引用から作ること、置き場の質問が出る場面と出ない場面(レポートの置き場は聞かずに e2e/ の reports/ にする)、答えの語のパスへの直し方、前の形の一式を移す手順の塊(完了の報告だけ)、DB の確認の採番の行、compare.json への記録を、架空の値で確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
// 使い方: node words-for-user.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RUN = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const SK = path.join(__dirname, '..', '..');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'words-for-user-test-'));
let failed = 0, seq = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

const REQ = { target: 'sample/members/list.html', writeTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', range: 'すべての流れ' };
const TARGET = { route: 'ブラウザ側', dataFile: 'sample/members/data/members.js', project: 'プロジェクトがある', projectDir: 'sample/members', componentName: 'list', readFiles: ['sample/members/list.html', 'sample/members/data/members.js'], reportsDir: 'e2e/reports' };
// 一時フォルダを作り、JSON を書く。
function mk(files) {
  const tmp = path.join(root, 't' + (seq++));
  fs.mkdirSync(tmp, { recursive: true });
  for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(tmp, n), JSON.stringify(v));
  return tmp;
}
const run = (args, cwd = root) => spawnSync(process.execPath, [RUN, ...args], { cwd, encoding: 'utf8' });
const KIND = { 'place-question': '決まり/まとめ.sql/confirm-write-to.sql', 'place-answer': '決まり/まとめ.sql/confirm-write-to.sql', done: '決まり/まとめ.sql/show-results.sql' };
// 聞くときは質問の文を返し、聞かないときは空の字を返す
const call = (kind, tmp, ...rest) => {
  const r = run(kind === 'db-confirm' ? ['決まり/まとめ.sql/db-confirm.sql', '計画=' + path.join(tmp, 'db-plan.json')] : [KIND[kind], 'tmp:=' + tmp, ...rest]);
  assert.ok([0, 5].includes(r.status), r.stderr);
  return kind === 'place-question' && r.status === 0 ? '' : r.stdout;
};
const INPUT = {
  '対象のパス': 'sample/members/list.html', '書く先のパス': 'sample/members/data', 'レポートの置き場': 'e2e/reports', '作る範囲': 'すべての流れ',
  '開発サーバーの URL': 'なし', '点検する範囲': null, '点検の道': 'ブラウザ側', 'ふだんのデータのファイルのパス': 'sample/members/data/members.js',
  'プロジェクトの有無': 'プロジェクトがある', 'プロジェクトのフォルダ': 'sample/members', '部品の名前': 'list',
  '対象のファイル': ['sample/members/list.html', 'sample/members/data/members.js'],
  '準備の一式のフォルダ': 'なし', '準備の一式の形': 'なし', '移す手順': [], 'アダプタの置き場': 'なし',
};

// ---- step 3-4 で作り、step 3-5 で聞く置き場の質問 ----
const DEST_Q = ['点検用のデータを書くフォルダを教えてください。', '候補 1(推奨): ふだんのデータのファイルと同じフォルダ。理由: ふだんのデータと並べて置くと、切り替えからふだんのデータと同じ形で読み込めるため。', '候補 2: 確かめる部品のファイルと同じフォルダ。'];
const KIT_TARGET = { route: 'DB', dataFile: null, kitDir: 'sample/kit/e2e', componentName: 'list', reportsDir: 'sample/kit/e2e/reports', screensDir: 'sample/kit/e2e/screens/list', kitLayout: '新しい形', kitMigrate: [] };
t('置き場の質問: ブラウザ側で依頼の文に書く先のパスがないときは、書く先だけを聞き、候補 2 を添える。崩れのレポートを書くフォルダは聞かない', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  assert.strictEqual(call('place-question', tmp), DEST_Q.join('\n') + '\n');
  const d = JSON.parse(fs.readFileSync(path.join(tmp, 'place-question.json'), 'utf8'));
  assert.deepStrictEqual(d.items.map(i => i.key), ['書く先のパス']);
});
t('置き場の質問: 候補 1 と候補 2 が同じフォルダに直るとき(プロジェクトがない)は、候補 2 の行を出さない', () => {
  const tmp = mk({ 'confirmed-request.json': Object.assign({}, REQ, { target: 'sample/board.html' }), 'target.json': Object.assign({}, TARGET, { dataFile: null, project: 'プロジェクトがない' }) });
  assert.strictEqual(call('place-question', tmp), [DEST_Q[0], DEST_Q[1]].join('\n') + '\n');
});
t('置き場の質問: ふだんのデータのファイルが .json のとき、API の道、DB の道(書く先を work/worst-case に決める)、依頼の文に書く先があるときは、何も出さず、needed が false', () => {
  assert.strictEqual(call('place-question', mk({ 'confirmed-request.json': REQ, 'target.json': Object.assign({}, TARGET, { dataFile: 'sample/members/data/members.json' }) })), '');
  assert.strictEqual(call('place-question', mk({ 'confirmed-request.json': REQ, 'target.json': { route: 'API', dataFile: null, project: 'プロジェクトがない', componentName: 'list', reportsDir: 'e2e/reports' } })), '');
  assert.strictEqual(call('place-question', mk({ 'confirmed-request.json': REQ, 'target.json': KIT_TARGET })), '');
  const tmp = mk({ 'confirmed-request.json': Object.assign({}, REQ, { writeTo: 'out/a' }), 'target.json': TARGET });
  assert.strictEqual(call('place-question', tmp), '');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'place-question.json'), 'utf8')).needed, false);
});
t('答えの語のパスへの直し方: 候補の語は、ふだんのデータのファイルのフォルダか、対象のパスのフォルダに直り、自分で入れたパスはそのまま使う。レポートの置き場は target.json の reportsDir', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp, 'answer:=確かめる部品のファイルと同じフォルダ');
  const j = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([j['書く先のパス'], j['レポートの置き場']], ['sample/members', 'e2e/reports']);
  const tmp2 = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp2, 'answer:=書く先のパス=ふだんのデータのファイルと同じフォルダ');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp2, 'confirmed-input.json'), 'utf8'))['書く先のパス'], 'sample/members/data');
  const tmp3 = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp3, 'answer:=./out/data');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp3, 'confirmed-input.json'), 'utf8'))['書く先のパス'], './out/data');
});
t('答えの語: 依頼の文のパスは依頼の文の形のまま confirmed-input.json に入り、準備の一式の欄はないとき「なし」', () => {
  const tmp = mk({ 'confirmed-request.json': Object.assign({}, REQ, { writeTo: './mine/data' }), 'target.json': TARGET });
  call('place-answer', tmp);
  const j = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([j['書く先のパス'], j['レポートの置き場'], j['対象のパス'], j['部品の名前'], j['点検の道']], ['./mine/data', 'e2e/reports', 'sample/members/list.html', 'list', 'ブラウザ側']);
  assert.deepStrictEqual([j['開発サーバーの URL'], j['点検する範囲'], j['作る範囲']], ['なし', null, 'すべての流れ']);
  assert.deepStrictEqual([j['準備の一式のフォルダ'], j['準備の一式の形'], j['移す手順'], j['アダプタの置き場']], ['なし', 'なし', [], 'なし']);
});
t('答えの語: 決まる項目(API の書く先「なし」、DB の書く先と一式の欄、.json のフォルダ、範囲が切り替えだけのレポート「なし」)は、答えなしで決まる', () => {
  const api = mk({ 'confirmed-request.json': Object.assign({}, REQ, { range: '点検用のデータと切り替えだけ' }), 'target.json': { route: 'API', dataFile: null, componentName: 'list', reportsDir: 'e2e/reports' } });
  call('place-answer', api);
  const a = JSON.parse(fs.readFileSync(path.join(api, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([a['書く先のパス'], a['レポートの置き場']], ['なし', 'なし']);
  const db = mk({ 'confirmed-request.json': REQ, 'target.json': Object.assign({}, KIT_TARGET, { kitLayout: '前の形', kitMigrate: [{ from: 'prep/data.ts', to: 'lib/data.ts' }] }) });
  call('place-answer', db);
  const d = JSON.parse(fs.readFileSync(path.join(db, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([d['書く先のパス'], d['レポートの置き場'], d['準備の一式のフォルダ'], d['準備の一式の形'], d['移す手順'], d['アダプタの置き場']], ['sample/kit/e2e/work/worst-case', 'sample/kit/e2e/reports', 'sample/kit/e2e', '前の形', [{ from: 'prep/data.ts', to: 'lib/data.ts' }], 'sample/kit/e2e/screens/list']);
  const js = mk({ 'confirmed-request.json': REQ, 'target.json': Object.assign({}, TARGET, { dataFile: 'sample/members/data/members.json' }) });
  call('place-answer', js);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(js, 'confirmed-input.json'), 'utf8'))['書く先のパス'], 'sample/members/data');
});
t('答えの語: 答えがないときは、質問の文を出して終了コード 5 で、確定した入力を書かない。空の答えは、中止で止まる', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  assert.strictEqual(run(['決まり/まとめ.sql/confirm-write-to.sql', 'tmp:=' + tmp]).status, 5);
  const r = run(['決まり/まとめ.sql/confirm-write-to.sql', 'tmp:=' + tmp, 'answer:= ']);
  assert.strictEqual(r.status, 2); assert.match(r.stderr, /答えが空/);
  assert.ok(!fs.existsSync(path.join(tmp, 'confirmed-input.json')));
});

// ---- 宣言 ----
// 依頼の記入の引用を、step 2-2 の宣言のコマンドの引数の形で渡す。
const declOf = (o = {}, cwd = root) => run(['決まり/まとめ.sql/declare.sql', 'target:=' + (o.target || 'sample/members/list.html の画面'), 'writeTo:=' + (o.writeTo || 'ない'), 'devUrl:=' + (o.devUrl || 'ない'), 'scope:=' + (o.scope || 'ない'), 'normalWidth:=' + (o.normalWidth || 'ない'), 'wideWidth:=' + (o.wideWidth || 'ない'), 'noReport:=' + (o.noReport || 'いいえ')], cwd);
const decl = (o, cwd) => declOf(o, cwd).stdout;
const TOOLS_ROW = () => '- 成果物: ツールのフォルダ(' + path.join(SK, '.tools').split(path.sep).join('/') + '/)';
t('作業の開始の宣言: 一時フォルダを読まずに、依頼の記入の引用から、見出し、目的、開始時の入力の 9 項目と、最終出力の表の見分け方の書き方と点検の道の条件を持つ成果物の行を出す', () => {
  const md = fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8');
  // SKILL.md の目的の 1 文を、期待値にするため。
  const purpose = /^- 目的: (.*)$/m.exec(md)[1];
  const first = purpose.slice(0, purpose.indexOf('。') + 1);
  const out = decl().split('\n');
  assert.deepStrictEqual(out.slice(0, 11), [
    '**次の内容で始めます**', '- 目的: ' + first, '- 対象のパス: sample/members/list.html', '- 書く先のパス: 依頼の文にない(対象のファイルを読んだあとに決める)', '- 作る範囲: すべての流れ',
    '- 開発サーバーの URL: なし', '- 点検する範囲: スクリプトが決める', '- ふだんの幅: なし', '- 広い画面の幅: なし', '- 対象のファイル: 対象のパスの中のファイル(対象のファイルを読んだあとに集める)',
    '- E2E テストの準備の一式: 点検の道が「DB」のときだけ読む(対象のファイルを読んだあとに見分ける)',
  ]);
  assert.deepStrictEqual(out.slice(11).filter(Boolean), [
    TOOLS_ROW(),
    '- 成果物: 表示する値の一覧(チャットに表示)',
    '- 成果物: 点検用のデータ(`<書く先のパス>/<ふだんのデータのファイルの名前>.worst-case.<拡張子>`。点検の道が「ブラウザ側」のときだけ)',
    '- 成果物: 切り替えの組み込み(`<書く先のパス>/worst-case-switch.js`。点検の道が「ブラウザ側」のときだけ)',
    '- 成果物: 崩れのレポートの置き場(`<レポートの置き場>/`)',
    '- 成果物: 崩れのレポート(`<レポートの置き場>/<部品の名前>.崩れのレポート.html`)',
    '- 成果物: 崩れの指摘の一覧(`<レポートの置き場>/<部品の名前>.崩れの指摘の一覧.json`)',
    '- 成果物: アダプタの置き場(`<準備の一式のフォルダ>/screens/<部品の名前>/`。点検の道が「DB」のときだけ)',
    '- 成果物: アダプタ(`<準備の一式のフォルダ>/screens/<部品の名前>/adapter.ts`。点検の道が「DB」のときだけ)',
    '- 成果物: 調べて合わせた記録(`<準備の一式のフォルダ>/screens/<部品の名前>/adapter-notes.json`。点検の道が「DB」のときだけ)',
    '- 成果物: 合わせ方(`<準備の一式のフォルダ>/screens/<部品の名前>/adjust.json`。点検の道が「DB」のときだけ)',
    '- 成果物: 点検の作業用のフォルダ(`<準備の一式のフォルダ>/work/`。点検の道が「DB」のときだけ)',
    '- 成果物: プロジェクトが持つ部品の記録(`<準備の一式のフォルダ>/info/準備情報.json`。点検の道が「DB」のときだけ)',
    '- 成果物: 崩れの一覧(チャットに表示)',
  ]);
});
t('作業の開始の宣言: 依頼の文の書く先のパス、URL、点検する範囲は引用から取り出した値で書き、書く先のパスを成果物の行に埋める。作る範囲が切り替えだけのときはレポートと DB の行と一覧を出さない。対象のパスがあるファイルなら対象のファイルはそのファイル', () => {
  const file = 'decl-target-' + (seq++) + '.html';
  fs.writeFileSync(path.join(root, file), '<p>架空</p>\n');
  const out = decl({ target: file + ' の画面', writeTo: '書く先は out/data に', devUrl: 'http://localhost:3000/members で開く', scope: '範囲は `main` だけ', noReport: 'はい' });
  assert.ok(out.includes('- 書く先のパス: out/data\n') && out.includes('- 作る範囲: 点検用のデータと切り替えだけ\n'));
  assert.ok(out.includes('- 開発サーバーの URL: http://localhost:3000/members\n') && out.includes('- 点検する範囲: main\n') && out.includes('- 対象のファイル: ' + file + '\n'));
  assert.ok(out.includes('- 成果物: 点検用のデータ(`out/data/<ふだんのデータのファイルの名前>.worst-case.<拡張子>`。'));
  assert.ok(!out.includes('崩れのレポート(') && !out.includes('崩れの一覧(') && !out.includes('アダプタ(') && !out.includes('準備情報.json'));
});
t('作業の開始の宣言: 引用の引数がそろわないときは、使い方の失敗で止まる', () => {
  const r = run(['決まり/まとめ.sql/declare.sql', 'target:=a.html']); assert.strictEqual(r.status, 2); assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: /);
});
const LINE = '書いた: r.html(直すところ 3 件、決めてほしいこと 1 件、問題がなかった値 12 件)\n';
const LEGACY_INPUT = Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/e2e/work/worst-case', 'レポートの置き場': 'k/e2e/reports', '準備の一式のフォルダ': 'k/e2e', '準備の一式の形': '前の形', '移す手順': [{ from: '準備情報.json', to: 'info/準備情報.json' }, { from: 'prep/data.ts', to: 'lib/data.ts' }], 'アダプタの置き場': 'k/e2e/screens/list' });
const MIGRATE = '\n**準備の一式を新しい形へ移す手順**\n- 一式のフォルダ: k/e2e\n- 準備情報.json → info/準備情報.json\n- prep/data.ts → lib/data.ts\n- 移し方: 使う人が、書いたファイルを消さずに上の行のとおりに移し、setting-up-e2e-test-harness を実行し直して e2e.config.ts の読み込み(./services/ を ./lib/services/)と tests の探す先(lib/ と cases/)を書き直す。リポジトリの外に置いた前のパスワードのファイルは、中身を secrets/users.env の利用者ごとの 3 行の形に書き直して置く。\n- この実行: 前の形のパスのまま点検し、点検のテストを k/e2e/work/worst-case/ に、アダプタを k/e2e/screens/ に、崩れのレポートを k/e2e/reports/ に書く。\n';
t('準備の一式が前の形のときは、完了の報告の最後に、一式にある行だけの移す手順の塊を出し、新しい形のときは出さない。宣言は、一式を読む前に出すので、塊を持たない', () => {
  const tmp = mk({ 'confirmed-input.json': LEGACY_INPUT }); fs.writeFileSync(path.join(tmp, 'report-line.txt'), LINE);
  assert.ok(call('done', tmp).endsWith('できた文をチャットに貼る\n' + MIGRATE));
  const fresh = mk({ 'confirmed-input.json': Object.assign({}, LEGACY_INPUT, { '準備の一式の形': '新しい形', '移す手順': [] }) });
  fs.writeFileSync(path.join(fresh, 'report-line.txt'), LINE);
  assert.ok(!call('done', fresh).includes('移す手順'));
  assert.ok(!decl().includes('移す手順'));
});

// ---- step 4-9 ----
const DBP = { tables: ['members', 'teams'], rowCount: 30, env: 'テスト用の DB(sample.db)', files: [{ path: 'kit/work/worst-case/list.worst-case.measure.e2e.ts', result: 'なし', change: '新しく書く' }, { path: 'kit/work/worst-case/e2e.config.ts', result: 'なし', change: '新しく書く' }], seqTables: [] };
t('step 4-9 の文面: 入れる表、行の数、使う環境、追加するファイル、書き換えるファイル(0 件は「なし」)、採番を、手順書の形で出す', () => {
  assert.strictEqual(call('db-confirm', mk({ 'db-plan.json': DBP })), '**テスト用の DB に入れる行**\n- 入れる表: members、teams\n- 行の数: 30\n- 使う環境: テスト用の DB(sample.db)\n- 追加するファイル: kit/work/worst-case/list.worst-case.measure.e2e.ts、kit/work/worst-case/e2e.config.ts\n- 書き換えるファイル: なし\n- 採番: 進まない' + '\n');
});
t('step 4-9 の採番の行: 「<表の一覧> の採番が、入れた行の数だけ進む」の 1 通りで、旧方式の collideTables は読まない', () => {
  const line = draftList => call('db-confirm', mk({ 'db-plan.json': Object.assign({}, DBP, draftList) })).split('\n').find(l => l.startsWith('- 採番: '));
  assert.strictEqual(line({ seqTables: ['members'] }), '- 採番: members の採番が、入れた行の数だけ進む');
  assert.strictEqual(line({ seqTables: ['members', 'teams'] }), '- 採番: members、teams の採番が、入れた行の数だけ進む');
  assert.strictEqual(line({ seqTables: ['members'], collideTables: ['members'] }), '- 採番: members の採番が、入れた行の数だけ進む');
});
t('step 4-9 の追加するファイルと書き換えるファイル: 比べた結果が「なし」は追加するファイル、「違う」は「<パス>: <変える箇所>」で書き換えるファイル', () => {
  const out = call('db-confirm', mk({ 'db-plan.json': Object.assign({}, DBP, { files: [{ path: 'k/a.ts', result: 'なし', change: 'x' }, { path: 'k/b.ts', result: '違う', change: '行 3 を書き換える' }, { path: 'k/c.ts', result: '同じ', change: 'x' }] }) }));
  assert.ok(out.includes('- 追加するファイル: k/a.ts\n- 書き換えるファイル: k/b.ts: 行 3 を書き換える\n'));
});

t('ツールのフォルダの行: 作業フォルダの外にあるときは絶対パス(../ の列にしない)、作業フォルダの中にあるときは相対パスで書く', () => {
  const abs = path.join(SK, '.tools').split(path.sep).join('/') + '/';
  const rel = path.relative(path.dirname(SK), path.join(SK, '.tools')).split(path.sep).join('/') + '/';
  assert.ok(decl().includes('ツールのフォルダ(' + abs)); assert.ok(!decl().includes('../'));
  assert.ok(decl({}, path.dirname(SK)).includes('ツールのフォルダ(' + rel));
});

t('作業の開始の宣言: 依頼の文のふだんの幅と広い画面の幅は、引用の「<数>px」の数で書く', () => {
  const out = decl({ normalWidth: 'ふだんの幅は 1366px', wideWidth: '広い画面は 2560px で' });
  assert.ok(out.includes('- ふだんの幅: 1366px\n') && out.includes('- 広い画面の幅: 2560px\n'));
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
