#!/usr/bin/env node
// texts-for-user.js のテスト。ユーザーに見せる文面(step 1-4、2-5、2-10、3-15、4-6、7-8、7-10 と、宣言、中止の表示、完了の報告)が、今の手順書と全スキル共通の決まりの文面と一字一句同じになること、置き場の質問が出る場面と出ない場面、答えの語のパスへの直し方、DB の確認の採番の行、中止の表示の組み立て、compare.json への記録を、架空の値で確かめる。
// 使い方: node texts-for-user.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const tu = require('../texts-for-user.js');

const SCRIPT = path.join(__dirname, '..', 'texts-for-user.js');
const SK = path.join(__dirname, '..', '..');
const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'texts-for-user-test-'));
let failed = 0, seq = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

const REQ = { target: 'sample/members/list.html', writeTo: 'ない', reportTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', range: 'すべての流れ' };
const TARGET = { route: 'ブラウザ側', dataFile: 'sample/members/data/members.js', project: 'プロジェクトがある', projectDir: 'sample/members', componentName: 'list', readFiles: ['sample/members/list.html', 'sample/members/data/members.js'] };
// 一時フォルダを作り、JSON を書く。
function mk(files) {
  const tmp = path.join(root, 't' + (seq++));
  fs.mkdirSync(tmp, { recursive: true });
  for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(tmp, n), JSON.stringify(v));
  return tmp;
}
const call = (kind, tmp, ...rest) => tu.run([kind, '--tmp', tmp, '--cwd', root, ...rest]);
const throwsFail = (fn, re) => assert.throws(fn, e => e.fail && re.test(e.message));
const INPUT = {
  '対象のパス': 'sample/members/list.html', '書く先のパス': 'sample/members/data', 'レポートの置き場': 'sample/members/data', '作る範囲': 'すべての流れ',
  '開発サーバーの URL': 'なし', '点検する範囲': null, '点検の道': 'ブラウザ側', 'ふだんのデータのファイルのパス': 'sample/members/data/members.js',
  'プロジェクトの有無': 'プロジェクトがある', 'プロジェクトのフォルダ': 'sample/members', '部品の名前': 'list',
  '対象のファイル': ['sample/members/list.html', 'sample/members/data/members.js'],
};

// ---- step 1-4 と 2-2 ----
t('step 1-4 の質問の文は、手順書の文面と同じで、不足しているツールの一覧を読点で区切る', () => {
  const tmp = mk({});
  assert.strictEqual(call('tools-question', tmp, '--missing', 'playwright,mustache', '--tools-dir', '/work/skill/.tools'),
    'playwright、mustache がないか、版が表と違います。インストールしますか。\n'
    + 'スキルごとのツールは、"/work/skill/.tools" に入ります。そのフォルダに、.gitignore、package.json、package-lock.json、node_modules/、.npm-cache/ ができます。\n'
    + 'playwright と @playwright/browser-chromium(Chromium)は、画面の要素ごとの数を測り、崩れのレポートに埋め込む画面写真を撮るためだけに使います。Chromium の本体は、利用者のホームのフォルダの下の playwright のキャッシュのフォルダに入ります。\n');
  throwsFail(() => call('tools-question', tmp), /使い方/);
});
t('step 2-2 の質問の文は、手順書の文面と同じ', () => assert.strictEqual(call('target-question', mk({})), '確かめる部品のファイルか、画面のフォルダのパスを教えてください。\n'));

// ---- step 2-4 の置き場の質問 ----
const DEST_Q = ['点検用のデータを書くフォルダを教えてください。', '候補 1(推奨): ふだんのデータのファイルと同じフォルダ。理由: ふだんのデータと並べて置くと、切り替えからふだんのデータと同じ形で読み込めるため。', '候補 2: 確かめる部品のファイルと同じフォルダ。'];
const REPORT_Q = ['崩れのレポートを書くフォルダを教えてください。', '候補 1(推奨): ふだんのデータのファイルと同じフォルダ。理由: 点検用のデータと同じ場所にまとまり、レポートを探しやすいため。', '候補 2: 確かめる部品のファイルと同じフォルダ。'];
t('置き場の質問: ブラウザ側で依頼の文に置き場がないときは、書く先とレポートの置き場を 1 回の質問にまとめ、候補 2 を添える', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  assert.strictEqual(call('place-question', tmp), DEST_Q.concat(REPORT_Q).join('\n') + '\n');
  const d = JSON.parse(fs.readFileSync(path.join(tmp, 'place-question.json'), 'utf8'));
  assert.deepStrictEqual(d.items.map(i => i.key), ['書く先のパス', 'レポートの置き場']);
});
t('置き場の質問: 候補 1 と候補 2 が同じフォルダに直るとき(プロジェクトがない)は、候補 2 の行を出さない', () => {
  const tmp = mk({ 'confirmed-request.json': Object.assign({}, REQ, { target: 'sample/board.html' }), 'target.json': Object.assign({}, TARGET, { dataFile: null, project: 'プロジェクトがない' }) });
  assert.strictEqual(call('place-question', tmp), [DEST_Q[0], DEST_Q[1], REPORT_Q[0], REPORT_Q[1]].join('\n') + '\n');
});
t('置き場の質問: ふだんのデータのファイルが .json のときは書く先を聞かず、API の道も書く先を聞かず、DB の道は書く先を .e2e/worst-case に決めて聞かない', () => {
  assert.strictEqual(call('place-question', mk({ 'confirmed-request.json': REQ, 'target.json': Object.assign({}, TARGET, { dataFile: 'sample/members/data/members.json' }) })), REPORT_Q.join('\n') + '\n');
  assert.strictEqual(call('place-question', mk({ 'confirmed-request.json': REQ, 'target.json': { route: 'API', dataFile: null, project: 'プロジェクトがない', componentName: 'list' } })).split('\n')[0], REPORT_Q[0]);
  const db = mk({ 'confirmed-request.json': REQ, 'target.json': { route: 'DB', dataFile: null, kitDir: 'sample/kit', componentName: 'list' } });
  assert.strictEqual(call('place-question', db), [REPORT_Q[0], REPORT_Q[1]].join('\n') + '\n');
});
t('置き場の質問: 作る範囲が「点検用のデータと切り替えだけ」のときはレポートの置き場を聞かず、依頼の文に両方あるときは何も出さず、needed が false', () => {
  assert.strictEqual(call('place-question', mk({ 'confirmed-request.json': Object.assign({}, REQ, { range: '点検用のデータと切り替えだけ' }), 'target.json': TARGET })), DEST_Q.join('\n') + '\n');
  const tmp = mk({ 'confirmed-request.json': Object.assign({}, REQ, { writeTo: 'out/a', reportTo: 'out/b' }), 'target.json': TARGET });
  assert.strictEqual(call('place-question', tmp), '');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'place-question.json'), 'utf8')).needed, false);
});
t('答えの語のパスへの直し方: 候補の語は、ふだんのデータのファイルのフォルダか、対象のパスのフォルダに直り、自分で入れたパスはそのまま使う', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp, '--answer', '書く先のパス=確かめる部品のファイルと同じフォルダ', '--answer', 'レポートの置き場=./out/reports');
  const j = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([j['書く先のパス'], j['レポートの置き場']], ['sample/members', './out/reports']);
  const tmp2 = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp2, '--answer', '書く先のパス=ふだんのデータのファイルと同じフォルダ', '--answer', 'レポートの置き場=ふだんのデータのファイルと同じフォルダ');
  const k = JSON.parse(fs.readFileSync(path.join(tmp2, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([k['書く先のパス'], k['レポートの置き場']], ['sample/members/data', 'sample/members/data']);
});
t('答えの語: 1 項目だけ質問したときは --answer に答えだけを付け、依頼の文のパスは依頼の文の形のまま confirmed-input.json に入る', () => {
  const tmp = mk({ 'confirmed-request.json': Object.assign({}, REQ, { writeTo: './mine/data' }), 'target.json': TARGET });
  call('place-answer', tmp, '--answer', '確かめる部品のファイルと同じフォルダ');
  const j = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([j['書く先のパス'], j['レポートの置き場'], j['対象のパス'], j['部品の名前'], j['点検の道']], ['./mine/data', 'sample/members', 'sample/members/list.html', 'list', 'ブラウザ側']);
  assert.deepStrictEqual([j['開発サーバーの URL'], j['点検する範囲'], j['作る範囲']], ['なし', null, 'すべての流れ']);
});
t('答えの語: 決まる項目(API の書く先「なし」、DB の書く先、.json のフォルダ、範囲が切り替えだけのレポート「なし」)は、答えなしで決まる', () => {
  const api = mk({ 'confirmed-request.json': Object.assign({}, REQ, { range: '点検用のデータと切り替えだけ' }), 'target.json': { route: 'API', dataFile: null, componentName: 'list' } });
  call('place-answer', api);
  const a = JSON.parse(fs.readFileSync(path.join(api, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([a['書く先のパス'], a['レポートの置き場']], ['なし', 'なし']);
  const db = mk({ 'confirmed-request.json': Object.assign({}, REQ, { reportTo: 'r' }), 'target.json': { route: 'DB', dataFile: null, kitDir: 'sample/kit', componentName: 'list' } });
  call('place-answer', db);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(db, 'confirmed-input.json'), 'utf8'))['書く先のパス'], 'sample/kit/.e2e/worst-case');
  const js = mk({ 'confirmed-request.json': Object.assign({}, REQ, { reportTo: 'r' }), 'target.json': Object.assign({}, TARGET, { dataFile: 'sample/members/data/members.json' }) });
  call('place-answer', js);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(js, 'confirmed-input.json'), 'utf8'))['書く先のパス'], 'sample/members/data');
});
t('答えの語: 答えがないとき、2 項目で答えの形が違うときは、失敗で止まる', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  throwsFail(() => call('place-answer', tmp), /答えがない/);
  throwsFail(() => call('place-answer', tmp, '--answer', 'どこか'), /使い方/);
});

// ---- 宣言 ----
t('作業の開始の宣言: 見出し、目的、開始時の入力の 7 項目、成果物の行が、全スキル共通の決まりの形で、スキルの SKILL.md の目的の 1 文目を使う', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  const md = fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8');
  const purpose = /^- 目的: (.*)$/m.exec(md)[1];
  const first = purpose.slice(0, purpose.indexOf('。') + 1);
  const out = call('declare', tmp).split('\n');
  assert.deepStrictEqual(out.slice(0, 9), [
    '**次の内容で始めます**', '- 目的: ' + first, '- 対象のパス: sample/members/list.html', '- 書く先のパス: sample/members/data', '- レポートの置き場: sample/members/data', '- 作る範囲: すべての流れ',
    '- 開発サーバーの URL: なし', '- 点検する範囲: スクリプトが決める', '- 対象のファイル: sample/members/list.html、sample/members/data/members.js',
  ]);
  const rows = out.slice(9).filter(Boolean);
  assert.deepStrictEqual(rows, [
    '- 成果物: ツールのフォルダ(' + path.join(SK, '.tools').split(path.sep).join('/') + '/)',
    '- 成果物: 表示する値の一覧(チャットに表示)',
    '- 成果物: 点検用のデータ(sample/members/data/members.worst-case.js)',
    '- 成果物: 切り替えの組み込み(sample/members/data/worst-case-switch.js)',
    '- 成果物: 崩れのレポート(sample/members/data/list.崩れのレポート.html)',
    '- 成果物: 崩れの一覧(チャットに表示)',
  ]);
});
t('作業の開始の宣言: DB の道は点検用のデータと切り替えと点検のテストの行を出さず、作る範囲が切り替えだけのときはレポートと一覧を出さない。点検する範囲が依頼にあるときはその値', () => {
  const db = mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'kit/.e2e/worst-case', '点検する範囲': 'main' }) });
  const out = call('declare', db);
  assert.ok(out.includes('- 点検する範囲: main\n'));
  assert.ok(!out.includes('点検用のデータ(') && !out.includes('切り替えの組み込み(') && !out.includes('点検のテスト') && !out.includes('measure.e2e.ts'));
  assert.ok(out.includes('- 成果物: ツールのフォルダ(') && out.includes('- 成果物: 崩れのレポート('));
  const only = call('declare', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '作る範囲': '点検用のデータと切り替えだけ', 'レポートの置き場': 'なし' }) }));
  assert.ok(!only.includes('成果物: 崩れのレポート') && !only.includes('成果物: 崩れの一覧') && only.includes('- レポートの置き場: なし\n'));
  const api = call('declare', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'API', '書く先のパス': 'なし' }) }));
  assert.ok(!api.includes('点検用のデータ(') && !api.includes('点検のテスト('));
});

// ---- step 4-6 ----
t('step 4-6 の文面: 比べた結果が「違う」のファイルだけを「- <パス>: <変える箇所>」で並べ、質問の文を続ける', () => {
  const tmp = mk({ 'compare.json': {
    '点検用のデータ': [{ path: 'a/x.worst-case.js', result: 'なし', change: '新しく書く' }],
    '切り替えの組み込み': [{ path: 'a/worst-case-switch.js', result: 'なし', change: '写し' }, { path: 'a/index.html', result: '違う', change: '行 6 の <script src> の直後に 3 行を足す' }],
  } });
  assert.strictEqual(call('overwrite-files', tmp), '**書き換える既存のファイル**\n- a/index.html: 行 6 の <script src> の直後に 3 行を足す\n\n次の既存のファイルを書き換えて、点検用のデータと切り替えを組み込んでよいですか。\n');
  throwsFail(() => call('overwrite-files', mk({ 'compare.json': { '点検用のデータ': [{ path: 'a', result: 'なし', change: 'x' }] } })), /「違う」のファイルがない/);
});

// ---- step 3-15 ----
const DBP = { tables: ['members', 'teams'], rowCount: 30, env: 'テスト用の DB(sample.db)', files: [{ path: 'kit/.e2e/worst-case/list.worst-case.measure.e2e.ts', result: 'なし', change: '新しく書く' }, { path: 'kit/.e2e/worst-case/e2e.config.ts', result: 'なし', change: '新しく書く' }], seqTables: [] };
const DB_Q = '\n\nこの表に、点検用の行を入れてよいですか。入れた行は、テストの終わりに消し、件数が入れる前と同じかを確かめます。\n';
t('step 3-15 の文面: 入れる表、行の数、使う環境、足すファイル、書き換えるファイル(0 件は「なし」)、採番を、手順書の形で出す', () => {
  assert.strictEqual(call('db-confirm', mk({ 'db-plan.json': DBP })), '**テスト用の DB に入れる行**\n- 入れる表: members、teams\n- 行の数: 30\n- 使う環境: テスト用の DB(sample.db)\n- 足すファイル: kit/.e2e/worst-case/list.worst-case.measure.e2e.ts、kit/.e2e/worst-case/e2e.config.ts\n- 書き換えるファイル: なし\n- 採番: 進まない' + DB_Q);
});
t('step 3-15 の採番の行: 「<表の一覧> の採番が、入れた行の数だけ進む」の 1 通りで、旧方式の collideTables は読まない', () => {
  const line = plan => call('db-confirm', mk({ 'db-plan.json': Object.assign({}, DBP, plan) })).split('\n').find(l => l.startsWith('- 採番: '));
  assert.strictEqual(line({ seqTables: ['members'] }), '- 採番: members の採番が、入れた行の数だけ進む');
  assert.strictEqual(line({ seqTables: ['members', 'teams'] }), '- 採番: members、teams の採番が、入れた行の数だけ進む');
  assert.strictEqual(line({ seqTables: ['members'], collideTables: ['members'] }), '- 採番: members の採番が、入れた行の数だけ進む');
});
t('step 3-15 の足すファイルと書き換えるファイル: 比べた結果が「なし」は足すファイル、「違う」は「<パス>: <変える箇所>」で書き換えるファイル', () => {
  const out = call('db-confirm', mk({ 'db-plan.json': Object.assign({}, DBP, { files: [{ path: 'k/a.ts', result: 'なし', change: 'x' }, { path: 'k/b.ts', result: '違う', change: '行 3 を書き換える' }, { path: 'k/c.ts', result: '同じ', change: 'x' }] }) }));
  assert.ok(out.includes('- 足すファイル: k/a.ts\n- 書き換えるファイル: k/b.ts: 行 3 を書き換える\n'));
});

// ---- step 7-8 と 7-10 ----
t('step 7-8 の質問の文: 崩れのレポートのパスは、レポートの置き場と部品の名前から作る', () => assert.strictEqual(call('report-overwrite', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { 'レポートの置き場': 'out/reports/' }) })), 'out/reports/list.崩れのレポート.html が既にあり、中身が違います。上書きしてよいですか。\n'));
t('step 7-10 の崩れの一覧: 見出しと 4 行で、3 つの数は render-report.js の「書いた:」の行か --counts から取る', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  const want = '**崩れの一覧**\n- 直すところ: 3 件\n- 決めてほしいこと: 1 件\n- 問題がなかった値: 12 件\n- 崩れのレポート: sample/members/data/list.崩れのレポート.html\n';
  assert.strictEqual(call('summary-list', tmp, '--render-line', '書いた: r.html(直すところ 3 件、決めてほしいこと 1 件、問題がなかった値 12 件)'), want);
  assert.strictEqual(call('summary-list', tmp, '--counts', '3,1,12'), want);
  throwsFail(() => call('summary-list', tmp, '--render-line', '書いた: r.html'), /形でない/);
  throwsFail(() => call('summary-list', tmp, '--counts', '3,x,1'), /3 つの数でない/);
  throwsFail(() => call('summary-list', tmp), /使い方/);
});

// ---- 完了の報告 ----
t('完了の報告: 見出しの題名は SKILL.md の最初の「# 」の見出しで、その実行で作るファイルとフォルダの行を出し、書く中身と同じファイルには「(変更なし)」を添える', () => {
  const title = /^# (.+)$/m.exec(fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, ''))[1];
  const tmp = mk({ 'confirmed-input.json': INPUT, 'compare.json': {
    '点検用のデータ': [{ path: 'd/members.worst-case.js', result: '同じ' }],
    '切り替えの組み込み': [{ path: 'd/worst-case-switch.js', result: '同じ' }, { path: 'd/index.html', result: '違う' }],
    '崩れのレポート': [{ path: 'd/list.崩れのレポート.html', result: 'なし' }],
  } });
  const toolsDir = path.join(SK, '.tools').split(path.sep).join('/') + '/';
  assert.ok(!toolsDir.startsWith('..'));
  assert.strictEqual(call('done', tmp), '**' + title + ' が完了しました**\n- ツールのフォルダ: ' + toolsDir + '\n- 点検用のデータ: d/members.worst-case.js(変更なし)\n- 切り替えの組み込み: d/worst-case-switch.js(変更なし)、d/index.html\n- 崩れのレポート: d/list.崩れのレポート.html\n');
});
t('完了の報告: 作る範囲が切り替えだけのときは崩れのレポートの行を出さず、DB の道は点検用のデータと切り替えと点検のテストの行を出さない', () => {
  const only = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '作る範囲': '点検用のデータと切り替えだけ' }) }));
  assert.ok(!only.includes('崩れのレポート') && only.includes('- 点検用のデータ: '));
  const db = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/.e2e/worst-case' }) }));
  assert.ok(!db.includes('- 点検用のデータ') && !db.includes('- 切り替えの組み込み') && !db.includes('- 点検のテスト') && db.includes('- ツールのフォルダ: ') && db.includes('- 崩れのレポート: '));
});

t('完了の報告: DB の道ですべての流れのときは、レポートの置き場にある <部品の名前>.adapter.ts、.adapter-notes.json、.adjust.json を、崩れのレポートの後ろに最終出力の表の順で並べる', () => {
  const rep = 'reports-db-' + (seq++);
  fs.mkdirSync(path.join(root, rep), { recursive: true });
  for (const f of ['list.adapter.ts', 'list.adapter-notes.json', 'list.adjust.json']) fs.writeFileSync(path.join(root, rep, f), '架空\n');
  const out = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/.e2e/worst-case', 'レポートの置き場': rep }) })).split('\n').filter(Boolean).slice(2);
  assert.deepStrictEqual(out, ['- 崩れのレポート: ' + rep + '/list.崩れのレポート.html', '- アダプタ: ' + rep + '/list.adapter.ts', '- 調べて合わせた記録: ' + rep + '/list.adapter-notes.json', '- 合わせ方: ' + rep + '/list.adjust.json']);
});
t('完了の報告: DB の道の 3 つのファイルは、レポートの置き場になく、一時フォルダに step 7-14 が写す元もないときは出さず、一時フォルダの adjust.json だけがあるときは合わせ方の行だけを出す', () => {
  const inp = Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/.e2e/worst-case', 'レポートの置き場': 'reports-none-' + (seq++) });
  const none = call('done', mk({ 'confirmed-input.json': inp }));
  assert.ok(!none.includes('- アダプタ') && !none.includes('- 調べて合わせた記録') && !none.includes('- 合わせ方') && none.includes('- 崩れのレポート: '));
  const adj = call('done', mk({ 'confirmed-input.json': inp, 'adjust.json': {} }));
  assert.ok(!adj.includes('- アダプタ') && !adj.includes('- 調べて合わせた記録') && adj.endsWith('- 合わせ方: ' + inp['レポートの置き場'] + '/list.adjust.json\n'));
  const notes = call('done', mk({ 'confirmed-input.json': inp, 'adapter-notes.json': {} }));
  assert.ok(notes.includes('- アダプタ: ' + inp['レポートの置き場'] + '/list.adapter.ts\n- 調べて合わせた記録: ' + inp['レポートの置き場'] + '/list.adapter-notes.json\n') && !notes.includes('- 合わせ方'));
});
t('完了の報告: DB の道でないときと、作る範囲が切り替えだけのときは、レポートの置き場に 3 つのファイルがあっても出さない', () => {
  const rep = 'reports-other-' + (seq++);
  fs.mkdirSync(path.join(root, rep), { recursive: true });
  for (const f of ['list.adapter.ts', 'list.adapter-notes.json', 'list.adjust.json']) fs.writeFileSync(path.join(root, rep, f), '架空\n');
  const browser = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { 'レポートの置き場': rep }), 'adjust.json': {} }));
  const only = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '作る範囲': '点検用のデータと切り替えだけ', 'レポートの置き場': rep }), 'adjust.json': {} }));
  for (const out of [browser, only]) assert.ok(!out.includes('- アダプタ') && !out.includes('- 調べて合わせた記録') && !out.includes('- 合わせ方'));
});

t('ツールのフォルダの行: 作業フォルダの外にあるときは絶対パス(../ の列にしない)、作業フォルダの中にあるときは相対パスで、宣言と完了の報告の両方が同じ', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  const abs = path.join(SK, '.tools').split(path.sep).join('/') + '/';
  const rel = path.relative(path.dirname(SK), path.join(SK, '.tools')).split(path.sep).join('/') + '/';
  for (const kind of ['declare', 'done']) {
    const out = tu.run([kind, '--tmp', tmp, '--cwd', root]);
    assert.ok(out.includes('ツールのフォルダ' + (kind === 'declare' ? '(' : ': ') + abs), kind);
    assert.ok(!out.includes('../'), kind);
    const inside = tu.run([kind, '--tmp', tmp, '--cwd', path.dirname(SK)]);
    assert.ok(inside.includes('ツールのフォルダ' + (kind === 'declare' ? '(' : ': ') + rel), kind);
  }
});

// ---- 中止の表示 ----
t('中止の表示: 見出しは「step <番号> で中止しました」で、理由、ユーザーが次にすること、中止までの成果物の 3 行を、手順書の文のまま出す', () => {
  const tmp = mk({ 'compare.json': { '点検用のデータ': [{ path: 'd/x.worst-case.js', result: 'なし' }], '切り替えの組み込み': [{ path: 'd/i.html', result: '違う' }, { path: 'd/w.js', result: '同じ' }] } });
  assert.strictEqual(call('stop', tmp, '--preset', 'tools-declined', '--step', '1-4', '--missing', 'playwright,ajv'), '**step 1-4 で中止しました**\n- 理由: playwright、ajv がないか、版が表と違う。\n- ユーザーが次にすること: インストールしてから、もう一度実行する。\n- 中止までの成果物: なし\n');
  assert.strictEqual(call('stop', tmp, '--preset', 'overwrite-declined'), '**step 4-6 で中止しました**\n- 理由: ユーザーが既存のファイルの書き換えをやめた。\n- ユーザーが次にすること: 組み込むときは、もう一度実行する。\n- 中止までの成果物: なし\n');
  assert.strictEqual(call('stop', tmp, '--preset', 'db-declined'), '**step 3-15 で中止しました**\n- 理由: ユーザーがテスト用の DB に行を入れることをやめた。\n- ユーザーが次にすること: 入れる表と環境を確かめてから、もう一度実行する。\n- 中止までの成果物: なし\n');
  assert.strictEqual(call('stop', tmp, '--preset', 'report-declined'), '**step 7-8 で中止しました**\n- 理由: ユーザーが崩れのレポートのファイルの上書きをやめた。\n- ユーザーが次にすること: 既にあるファイルを残すときは、レポートの置き場に別のフォルダを書いて、もう一度実行する。\n- 中止までの成果物: d/x.worst-case.js、d/i.html\n');
});
t('中止の表示: 理由などを引数で渡す形と、make-switch.js が書いた stop.json から作る形がある。足りない引数と知らない preset は失敗する', () => {
  const tmp = mk({ 'stop.json': { step: '4-2', reason: 'a に、切り替えを置く場所を決められない(x)。', next: 'y する。', artifacts: 'なし' } });
  assert.strictEqual(call('stop', tmp, '--from-file'), '**step 4-2 で中止しました**\n- 理由: a に、切り替えを置く場所を決められない(x)。\n- ユーザーが次にすること: y する。\n- 中止までの成果物: なし\n');
  assert.strictEqual(call('stop', tmp, '--step', '2-3', '--reason', 'r。', '--next', 'n。', '--artifacts', 'p1、p2'), '**step 2-3 で中止しました**\n- 理由: r。\n- ユーザーが次にすること: n。\n- 中止までの成果物: p1、p2\n');
  throwsFail(() => call('stop', tmp, '--step', '2-3', '--reason', 'r。'), /そろっていない/);
  throwsFail(() => call('stop', tmp, '--preset', 'ない', '--step', '1'), /preset/);
});

// ---- compare.json への記録 ----
t('compare.json への記録: 書く先がないときは「なし」、同じ中身は「同じ」、違う中身は「違う」。同じパスは置き換える', () => {
  const tmp = mk({});
  const w = path.join(tmp, 'w.html'), dest = path.join(tmp, 'dest.html');
  fs.writeFileSync(w, '<p>架空</p>\n');
  const rec = () => call('record-compare', tmp, '--output', '崩れのレポート', '--path', dest, '--write', w);
  assert.strictEqual(rec(), 'なし\n');
  fs.writeFileSync(dest, '<p>架空</p>\n');
  assert.strictEqual(rec(), '同じ\n');
  fs.writeFileSync(dest, '<p>別</p>\n');
  assert.strictEqual(rec(), '違う\n');
  const j = JSON.parse(fs.readFileSync(path.join(tmp, 'compare.json'), 'utf8'));
  assert.deepStrictEqual(j['崩れのレポート'].map(e => e.result), ['違う']);
});

// ---- 呼び出しの誤り ----
t('呼び出しの誤り: 種類が違う、一時フォルダの入力がないときは、標準エラーに「失敗:」か「使い方:」を出して終了コード 2', () => {
  const a = spawnSync(process.execPath, [SCRIPT, 'ない種類', '--tmp', root], { encoding: 'utf8' });
  assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/);
  const b = spawnSync(process.execPath, [SCRIPT, 'declare', '--tmp', path.join(root, 'ない')], { encoding: 'utf8' });
  assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗: confirmed-input\.json を読めない/);
  const c = spawnSync(process.execPath, [SCRIPT, 'target-question', '--tmp', root], { encoding: 'utf8' });
  assert.strictEqual(c.status, 0);
});
t('同じ入力で、同じ文面(2 回作った宣言と完了の報告が 1 字も変わらない)', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  assert.strictEqual(call('declare', tmp), call('declare', tmp));
  assert.strictEqual(call('done', tmp), call('done', tmp));
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
