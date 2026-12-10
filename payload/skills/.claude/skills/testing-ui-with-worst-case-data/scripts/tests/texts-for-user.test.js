#!/usr/bin/env node
// 目的: texts-for-user.js のテスト。ユーザーに見せる文面(step 1-4、2-2、3-12、4-26、5-7、8-11、8-12 と、宣言、中止の表示、完了の報告)が、今の手順書と全スキル共通の決まりの文面と一字一句同じになること、宣言を一時フォルダを作る前に依頼の記入の引用から作ること、置き場の質問が出る場面と出ない場面(レポートの置き場は聞かずに e2e/ の reports/ にする)、答えの語のパスへの直し方、前の形の一式を移す手順の塊(完了の報告だけ)、DB の確認の採番の行、中止の表示の組み立て、compare.json への記録を、架空の値で確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の対象のスクリプトと、scripts/tests/.fixtures/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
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

const REQ = { target: 'sample/members/list.html', writeTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', range: 'すべての流れ' };
const TARGET = { route: 'ブラウザ側', dataFile: 'sample/members/data/members.js', project: 'プロジェクトがある', projectDir: 'sample/members', componentName: 'list', readFiles: ['sample/members/list.html', 'sample/members/data/members.js'], reportsDir: 'e2e/reports' };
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
  '対象のパス': 'sample/members/list.html', '書く先のパス': 'sample/members/data', 'レポートの置き場': 'e2e/reports', '作る範囲': 'すべての流れ',
  '開発サーバーの URL': 'なし', '点検する範囲': null, '点検の道': 'ブラウザ側', 'ふだんのデータのファイルのパス': 'sample/members/data/members.js',
  'プロジェクトの有無': 'プロジェクトがある', 'プロジェクトのフォルダ': 'sample/members', '部品の名前': 'list',
  '対象のファイル': ['sample/members/list.html', 'sample/members/data/members.js'],
  '準備の一式のフォルダ': 'なし', '準備の一式の形': 'なし', '移す手順': [], 'アダプタの置き場': 'なし',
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

// ---- step 3-10 で作り、step 3-12 で聞く置き場の質問 ----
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
  call('place-answer', tmp, '--answer', '確かめる部品のファイルと同じフォルダ');
  const j = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8'));
  assert.deepStrictEqual([j['書く先のパス'], j['レポートの置き場']], ['sample/members', 'e2e/reports']);
  const tmp2 = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp2, '--answer', '書く先のパス=ふだんのデータのファイルと同じフォルダ');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp2, 'confirmed-input.json'), 'utf8'))['書く先のパス'], 'sample/members/data');
  const tmp3 = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  call('place-answer', tmp3, '--answer', './out/data');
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
t('答えの語: 答えがないとき、2 つ以上の答えを付けたときは、失敗で止まる', () => {
  const tmp = mk({ 'confirmed-request.json': REQ, 'target.json': TARGET });
  throwsFail(() => call('place-answer', tmp), /答えがない/);
  throwsFail(() => call('place-answer', tmp, '--answer', 'a', '--answer', 'b'), /使い方/);
});

// ---- 宣言 ----
// 依頼の記入の引用を、step 2-2 の宣言のコマンドの引数の形で渡す。
const decl = (o = {}, cwd = root) => tu.run(['declare', '--tmp', path.join(root, 'ない一時フォルダ'), '--cwd', cwd, '--target', o.target || 'sample/members/list.html の画面', '--write-to', o.writeTo || 'ない', '--dev-url', o.devUrl || 'ない', '--scope', o.scope || 'ない', '--no-report', o.noReport || 'いいえ']);
const TOOLS_ROW = () => '- 成果物: ツールのフォルダ(' + path.join(SK, '.tools').split(path.sep).join('/') + '/)';
t('作業の開始の宣言: 一時フォルダを読まずに、依頼の記入の引用から、見出し、目的、開始時の入力の 6 項目と、最終出力の表の見分け方の書き方と点検の道の条件を持つ成果物の行を出す', () => {
  const md = fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8');
  // SKILL.md の目的の 1 文を、期待値にするため。
  const purpose = /^- 目的: (.*)$/m.exec(md)[1];
  const first = purpose.slice(0, purpose.indexOf('。') + 1);
  const out = decl().split('\n');
  assert.deepStrictEqual(out.slice(0, 8), [
    '**次の内容で始めます**', '- 目的: ' + first, '- 対象のパス: sample/members/list.html', '- 書く先のパス: 依頼の文にない(対象のファイルを読んだあとに決める)', '- 作る範囲: すべての流れ',
    '- 開発サーバーの URL: なし', '- 点検する範囲: スクリプトが決める', '- 対象のファイル: 対象のパスの中のファイル(対象のファイルを読んだあとに集める)',
  ]);
  assert.deepStrictEqual(out.slice(8).filter(Boolean), [
    TOOLS_ROW(),
    '- 成果物: 表示する値の一覧(チャットに表示)',
    '- 成果物: 点検用のデータ(`<書く先のパス>/<ふだんのデータのファイルの名前>.worst-case.<拡張子>`。点検の道が「ブラウザ側」のときだけ)',
    '- 成果物: 切り替えの組み込み(`<書く先のパス>/worst-case-switch.js`。点検の道が「ブラウザ側」のときだけ)',
    '- 成果物: 崩れのレポート(`<レポートの置き場>/<部品の名前>.崩れのレポート.html`)',
    '- 成果物: アダプタ(`<準備の一式のフォルダ>/screens/<部品の名前>/adapter.ts`。点検の道が「DB」のときだけ)',
    '- 成果物: 調べて合わせた記録(`<準備の一式のフォルダ>/screens/<部品の名前>/adapter-notes.json`。点検の道が「DB」のときだけ)',
    '- 成果物: 合わせ方(`<準備の一式のフォルダ>/screens/<部品の名前>/adjust.json`。点検の道が「DB」のときだけ)',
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
  throwsFail(() => tu.run(['declare', '--tmp', root, '--target', 'a.html']), /使い方/);
});
const LEGACY_INPUT = Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/e2e/work/worst-case', 'レポートの置き場': 'k/e2e/reports', '準備の一式のフォルダ': 'k/e2e', '準備の一式の形': '前の形', '移す手順': [{ from: '準備情報.json', to: 'info/準備情報.json' }, { from: 'prep/data.ts', to: 'lib/data.ts' }], 'アダプタの置き場': 'k/e2e/screens/list' });
const MIGRATE = '\n**準備の一式を新しい形へ移す手順**\n- 一式のフォルダ: k/e2e\n- 準備情報.json → info/準備情報.json\n- prep/data.ts → lib/data.ts\n- 移し方: 使う人が、書いたファイルを消さずに上の行のとおりに移し、setting-up-e2e-testing を実行し直して e2e.config.ts の読み込み(./services/ を ./lib/services/)と tests の探す先(lib/ と cases/)を書き直す。リポジトリの外に置いた前のパスワードのファイルは、中身を secrets/users.env の利用者ごとの 3 行の形に書き直して置く。\n- この実行: 前の形のパスのまま点検し、点検のテストを k/e2e/work/worst-case/ に、アダプタを k/e2e/screens/ に、崩れのレポートを k/e2e/reports/ に書く。\n';
t('準備の一式が前の形のときは、完了の報告の最後に、一式にある行だけの移す手順の塊を出し、新しい形のときは出さない。宣言は、一式を読む前に出すので、塊を持たない', () => {
  const tmp = mk({ 'confirmed-input.json': LEGACY_INPUT });
  assert.ok(call('done', tmp).endsWith('list.崩れのレポート.html\n' + MIGRATE));
  const fresh = mk({ 'confirmed-input.json': Object.assign({}, LEGACY_INPUT, { '準備の一式の形': '新しい形', '移す手順': [] }) });
  assert.ok(!call('done', fresh).includes('移す手順'));
  assert.ok(!decl().includes('移す手順'));
});

// ---- step 5-7 ----
t('step 5-7 の文面: 比べた結果が「違う」のファイルだけを「- <パス>: <変える箇所>」で並べ、質問の文を続ける', () => {
  const tmp = mk({ 'compare.json': {
    '点検用のデータ': [{ path: 'a/x.worst-case.js', result: 'なし', change: '新しく書く' }],
    '切り替えの組み込み': [{ path: 'a/worst-case-switch.js', result: 'なし', change: '写し' }, { path: 'a/index.html', result: '違う', change: '行 6 の <script src> の直後に 3 行を足す' }],
  } });
  assert.strictEqual(call('overwrite-files', tmp), '**書き換える既存のファイル**\n- a/index.html: 行 6 の <script src> の直後に 3 行を足す\n\n次の既存のファイルを書き換えて、点検用のデータと切り替えを組み込んでよいですか。\n');
  throwsFail(() => call('overwrite-files', mk({ 'compare.json': { '点検用のデータ': [{ path: 'a', result: 'なし', change: 'x' }] } })), /「違う」のファイルがない/);
});

// ---- step 4-26 ----
const DBP = { tables: ['members', 'teams'], rowCount: 30, env: 'テスト用の DB(sample.db)', files: [{ path: 'kit/work/worst-case/list.worst-case.measure.e2e.ts', result: 'なし', change: '新しく書く' }, { path: 'kit/work/worst-case/e2e.config.ts', result: 'なし', change: '新しく書く' }], seqTables: [] };
const DB_Q = '\n\nこの表に、点検用の行を入れてよいですか。入れた行は、テストの終わりに消し、件数が入れる前と同じかを確かめます。\n';
t('step 4-26 の文面: 入れる表、行の数、使う環境、足すファイル、書き換えるファイル(0 件は「なし」)、採番を、手順書の形で出す', () => {
  assert.strictEqual(call('db-confirm', mk({ 'db-plan.json': DBP })), '**テスト用の DB に入れる行**\n- 入れる表: members、teams\n- 行の数: 30\n- 使う環境: テスト用の DB(sample.db)\n- 足すファイル: kit/work/worst-case/list.worst-case.measure.e2e.ts、kit/work/worst-case/e2e.config.ts\n- 書き換えるファイル: なし\n- 採番: 進まない' + DB_Q);
});
t('step 4-26 の採番の行: 「<表の一覧> の採番が、入れた行の数だけ進む」の 1 通りで、旧方式の collideTables は読まない', () => {
  const line = plan => call('db-confirm', mk({ 'db-plan.json': Object.assign({}, DBP, plan) })).split('\n').find(l => l.startsWith('- 採番: '));
  assert.strictEqual(line({ seqTables: ['members'] }), '- 採番: members の採番が、入れた行の数だけ進む');
  assert.strictEqual(line({ seqTables: ['members', 'teams'] }), '- 採番: members、teams の採番が、入れた行の数だけ進む');
  assert.strictEqual(line({ seqTables: ['members'], collideTables: ['members'] }), '- 採番: members の採番が、入れた行の数だけ進む');
});
t('step 4-26 の足すファイルと書き換えるファイル: 比べた結果が「なし」は足すファイル、「違う」は「<パス>: <変える箇所>」で書き換えるファイル', () => {
  const out = call('db-confirm', mk({ 'db-plan.json': Object.assign({}, DBP, { files: [{ path: 'k/a.ts', result: 'なし', change: 'x' }, { path: 'k/b.ts', result: '違う', change: '行 3 を書き換える' }, { path: 'k/c.ts', result: '同じ', change: 'x' }] }) }));
  assert.ok(out.includes('- 足すファイル: k/a.ts\n- 書き換えるファイル: k/b.ts: 行 3 を書き換える\n'));
});

// ---- step 8-9 と 8-11 ----
t('既にある崩れのレポートの上書きの質問は SKILL.md の step 8-9 の文面で出し、texts-for-user.js は種類 report-overwrite と preset report-declined を持たない', () => {
  throwsFail(() => call('report-overwrite', mk({ 'confirmed-input.json': INPUT })), /使い方/);
  throwsFail(() => call('stop', mk({}), '--preset', 'report-declined'), /preset/);
});
t('step 8-11 の崩れの一覧: 見出しと 4 行で、3 つの数は render-report.js の「書いた:」の行か --counts から取る。崩れのレポートのパスは、レポートの置き場(reports/)と部品の名前から作る', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  const want = '**崩れの一覧**\n- 直すところ: 3 件\n- 決めてほしいこと: 1 件\n- 問題がなかった値: 12 件\n- 崩れのレポート: e2e/reports/list.崩れのレポート.html\n';
  assert.strictEqual(call('summary-list', tmp, '--render-line', '書いた: r.html(直すところ 3 件、決めてほしいこと 1 件、問題がなかった値 12 件)'), want);
  assert.strictEqual(call('summary-list', tmp, '--counts', '3,1,12'), want);
  throwsFail(() => call('summary-list', tmp, '--render-line', '書いた: r.html'), /形でない/);
  throwsFail(() => call('summary-list', tmp, '--counts', '3,x,1'), /3 つの数でない/);
  throwsFail(() => call('summary-list', tmp), /使い方/);
});

// ---- 完了の報告 ----
t('完了の報告: 見出しの題名は SKILL.md の最初の「# 」の見出しで、その実行で作るファイルとフォルダの行を出し、書く中身と同じファイルには「(変更なし)」、違うファイルには「(書き換えた)」を添える', () => {
  // front matter を除いた SKILL.md の題名を、期待の見出しにするため。
  const title = /^# (.+)$/m.exec(fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, ''))[1];
  const tmp = mk({ 'confirmed-input.json': INPUT, 'compare.json': {
    '点検用のデータ': [{ path: 'd/members.worst-case.js', result: '同じ' }],
    '切り替えの組み込み': [{ path: 'd/worst-case-switch.js', result: '同じ' }, { path: 'd/index.html', result: '違う' }],
    '崩れのレポート': [{ path: 'd/list.崩れのレポート.html', result: 'なし' }],
  } });
  const toolsDir = path.join(SK, '.tools').split(path.sep).join('/') + '/';
  assert.ok(!toolsDir.startsWith('..'));
  assert.strictEqual(call('done', tmp), '**' + title + ' が完了しました**\n- ツールのフォルダ: ' + toolsDir + '\n- 点検用のデータ: d/members.worst-case.js(変更なし)\n- 切り替えの組み込み: d/worst-case-switch.js(変更なし)、d/index.html(書き換えた)\n- 崩れのレポート: d/list.崩れのレポート.html\n');
});
t('完了の報告: 作る範囲が切り替えだけのときは崩れのレポートの行を出さず、DB の道は点検用のデータと切り替えと点検のテストの行を出さない', () => {
  const only = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '作る範囲': '点検用のデータと切り替えだけ' }) }));
  assert.ok(!only.includes('崩れのレポート') && only.includes('- 点検用のデータ: '));
  const db = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/work/worst-case' }) }));
  assert.ok(!db.includes('- 点検用のデータ') && !db.includes('- 切り替えの組み込み') && !db.includes('- 点検のテスト') && db.includes('- ツールのフォルダ: ') && db.includes('- 崩れのレポート: '));
});

t('完了の報告: DB の道ですべての流れのときは、screens/<部品の名前>/ にある adapter.ts、adapter-notes.json、adjust.json を、崩れのレポートの後ろに最終出力の表の順で並べる', () => {
  const scr = 'screens-db-' + (seq++);
  fs.mkdirSync(path.join(root, scr), { recursive: true });
  for (const f of ['adapter.ts', 'adapter-notes.json', 'adjust.json']) fs.writeFileSync(path.join(root, scr, f), '架空\n');
  const out = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/work/worst-case', 'アダプタの置き場': scr }) })).split('\n').filter(Boolean).slice(2);
  assert.deepStrictEqual(out, ['- 崩れのレポート: e2e/reports/list.崩れのレポート.html', '- アダプタ: ' + scr + '/adapter.ts', '- 調べて合わせた記録: ' + scr + '/adapter-notes.json', '- 合わせ方: ' + scr + '/adjust.json']);
});
t('完了の報告: DB の道の 3 つのファイルは、screens/<部品の名前>/ になく、一時フォルダに step 8-18 が写す元もないときは出さず、一時フォルダの adjust.json だけがあるときは合わせ方の行だけを出す', () => {
  const inp = Object.assign({}, INPUT, { '点検の道': 'DB', '書く先のパス': 'k/work/worst-case', 'アダプタの置き場': 'screens-none-' + (seq++) });
  const none = call('done', mk({ 'confirmed-input.json': inp }));
  assert.ok(!none.includes('- アダプタ') && !none.includes('- 調べて合わせた記録') && !none.includes('- 合わせ方') && none.includes('- 崩れのレポート: '));
  const adj = call('done', mk({ 'confirmed-input.json': inp, 'adjust.json': {} }));
  assert.ok(!adj.includes('- アダプタ') && !adj.includes('- 調べて合わせた記録') && adj.endsWith('- 合わせ方: ' + inp['アダプタの置き場'] + '/adjust.json\n'));
  const notes = call('done', mk({ 'confirmed-input.json': inp, 'adapter-notes.json': {} }));
  assert.ok(notes.includes('- アダプタ: ' + inp['アダプタの置き場'] + '/adapter.ts\n- 調べて合わせた記録: ' + inp['アダプタの置き場'] + '/adapter-notes.json\n') && !notes.includes('- 合わせ方'));
});
t('完了の報告: DB の道でないときと、作る範囲が切り替えだけのときは、screens/<部品の名前>/ に 3 つのファイルがあっても出さない', () => {
  const scr = 'screens-other-' + (seq++);
  fs.mkdirSync(path.join(root, scr), { recursive: true });
  for (const f of ['adapter.ts', 'adapter-notes.json', 'adjust.json']) fs.writeFileSync(path.join(root, scr, f), '架空\n');
  const browser = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { 'アダプタの置き場': scr }), 'adjust.json': {} }));
  const only = call('done', mk({ 'confirmed-input.json': Object.assign({}, INPUT, { '点検の道': 'DB', '作る範囲': '点検用のデータと切り替えだけ', 'アダプタの置き場': scr }), 'adjust.json': {} }));
  for (const out of [browser, only]) assert.ok(!out.includes('- アダプタ') && !out.includes('- 調べて合わせた記録') && !out.includes('- 合わせ方'));
});

t('ツールのフォルダの行: 作業フォルダの外にあるときは絶対パス(../ の列にしない)、作業フォルダの中にあるときは相対パスで、宣言と完了の報告の両方が同じ', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  const abs = path.join(SK, '.tools').split(path.sep).join('/') + '/';
  const rel = path.relative(path.dirname(SK), path.join(SK, '.tools')).split(path.sep).join('/') + '/';
  for (const kind of ['declare', 'done']) {
    const out = kind === 'declare' ? decl() : tu.run([kind, '--tmp', tmp, '--cwd', root]);
    assert.ok(out.includes('ツールのフォルダ' + (kind === 'declare' ? '(' : ': ') + abs), kind);
    assert.ok(!out.includes('../'), kind);
    const inside = kind === 'declare' ? decl({}, path.dirname(SK)) : tu.run([kind, '--tmp', tmp, '--cwd', path.dirname(SK)]);
    assert.ok(inside.includes('ツールのフォルダ' + (kind === 'declare' ? '(' : ': ') + rel), kind);
  }
});

// ---- 中止の表示 ----
t('中止の表示: 見出しは「step <番号> で中止しました」で、理由、ユーザーが次にすること、中止までの成果物の 3 行を、手順書の文のまま出す', () => {
  const tmp = mk({ 'compare.json': { '点検用のデータ': [{ path: 'd/x.worst-case.js', result: 'なし' }], '切り替えの組み込み': [{ path: 'd/i.html', result: '違う' }, { path: 'd/w.js', result: '同じ' }] } });
  assert.strictEqual(call('stop', tmp, '--preset', 'tools-declined', '--step', '1-4', '--missing', 'playwright,ajv'), '**step 1-4 で中止しました**\n- 理由: playwright、ajv がないか、版が表と違う。\n- ユーザーが次にすること: インストールしてから、もう一度実行する。\n- 中止までの成果物: なし\n');
  assert.strictEqual(call('stop', tmp, '--preset', 'overwrite-declined'), '**step 5-7 で中止しました**\n- 理由: ユーザーが既存のファイルの書き換えをやめた。\n- ユーザーが次にすること: 組み込むときは、もう一度実行する。\n- 中止までの成果物: なし\n');
  assert.strictEqual(call('stop', tmp, '--preset', 'db-declined'), '**step 4-26 で中止しました**\n- 理由: ユーザーがテスト用の DB に行を入れることをやめた。\n- ユーザーが次にすること: 入れる表と環境を確かめてから、もう一度実行する。\n- 中止までの成果物: なし\n');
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
  // 使い方の誤りの形を見るため。
  assert.strictEqual(a.status, 2); assert.match(a.stderr, /^使い方:/);
  const b = spawnSync(process.execPath, [SCRIPT, 'done', '--tmp', path.join(root, 'ない')], { encoding: 'utf8' });
  // 失敗の形を見るため。
  assert.strictEqual(b.status, 2); assert.match(b.stderr, /^失敗: confirmed-input\.json を読めない/);
  const c = spawnSync(process.execPath, [SCRIPT, 'target-question', '--tmp', root], { encoding: 'utf8' });
  assert.strictEqual(c.status, 0);
});
t('同じ入力で、同じ文面(2 回作った宣言と完了の報告が 1 字も変わらない)', () => {
  const tmp = mk({ 'confirmed-input.json': INPUT });
  assert.strictEqual(decl(), decl());
  assert.strictEqual(call('done', tmp), call('done', tmp));
});

fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
