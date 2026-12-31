#!/usr/bin/env node
// 目的: 入力の定義から読む範囲を確定し、流れの表から数え、シナリオの JSON と HTML を書くまでを、空白、日本語、かっこ、#、% を含むフォルダで流して確かめる。定義の外れが 1 回で全部出ること、同じ流れの表から 2 回作ると件数と区分が同じになること、決めごとの値で数える流れが変わること、受注のあとに返品を作っても受注の出力が変わらないこと、総合の条件の表の確かめも確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../ の各スクリプト、../../assets/入力の定義の記入例.json と ひな形、../../../共通/assets/テストの決めごと.json、../../../managing-test-input-definition/scripts/definition.mjs(あるとき)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { rowsArgs } from './行の表の呼び方.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { countFlows } from '../count-flows.mjs';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { placesToHeadings } from '../places-to-headings.mjs';

const require = createRequire(import.meta.url);
const { validateScenarios } = require('./シナリオの決まりの呼び方.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const scripts = path.join(skill, 'scripts');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'definition-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const rules = read(path.join(skill, 'assets', 'テストの決めごと.json'));
const example = read(path.join(skill, 'assets', '入力の定義の記入例.json'));

const put = (root, rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof text === 'string' ? text : JSON.stringify(text, null, 2)); return f; };
const run = (cwd, script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd, env: { ...process.env, SKILL_ROW_CHECK_LOG: path.join(tmp, '記録.jsonl') } });
const ok = (cwd, script, ...args) => { const r = run(cwd, script, ...args); assert.equal(r.status, 0, `${script}: ${r.stderr}${r.stdout}`); return r; };
// SKILL.md の step と同じく、部分の JSON を書いてから形を確かめる
const assemble = (cwd, dir, n) => ok(cwd, '../../共通/scripts/shared/確かめる.mjs', '形', path.join(scripts, '..', 'references', '部分の形.schema.json'), ok(cwd, '../../共通/scripts/shared/書き出す.mjs', '決まり/assemble-part.sql', `一時:=${dir}`, `番号:=${n}`).stdout.trim());

const split = (cwd, dir) => ok(cwd, '../../共通/scripts/shared/書き出す.mjs', '決まり/split-bundles.sql', '--事実', 'places-to-headings.mjs', `一時:=${dir}`, `作業:=${cwd}`);

// 記入例の定義が指す、架空の資料を持つ作業フォルダ
function workFolder(name) {
  const root = path.join(tmp, name);
  for (const business of ['受注', '返品']) {
    put(root, `資料/業務/${business}の業務フロー.md`, `# 1 ${business}の業務フロー\n\n## 流れ\n\n- ${business}担当者が登録の画面で登録すると、上長の承認に回る。[承認の定義](../設計/承認/通常.md)\n- 上長が承認の画面で承認すると、${business}の状態は「承認済み」になる。\n- [一覧](連携の一覧.md)\n`);
  }
  put(root, '資料/業務/連携の一覧.md', '# 連携の一覧\n\n- 承認のメールを送る。\n');
  put(root, '資料/業務/受注の条件.md', '# 受注の条件\n\n| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 支払の方法 | 前払い | 入金を確かめてから出荷する | 受注の決まり |\n| 支払の方法 | 後払い | 出荷の後に請求する | 受注の決まり |\n');
  put(root, '資料/設計/承認/通常.md', '# 通常の承認\n\n## 経路\n\n- 上長が承認する。\n');
  put(root, '資料/設計/画面/受注.md', '# 受注の画面\n\n## 登録するデータ\n\n- 受注の内容\n');
  put(root, '定義 (案).json', example);
  return root;
}

const SELECTION = (root, business) => [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: `資料/業務/${business}の業務フロー.md`, 行: 5 }] }] }];

function resolve(root, business, phase, dir = fs.mkdtempSync(path.join(root, 'tmp-')), definition = '定義 (案).json') {
  put(dir, '値の選び.json', SELECTION(root, business));
  // 束を切らないテストは、束が 0 件の一覧で流れを数える。束を切るテストは、決まり/split-bundles.sql が上書きする
  put(dir, '束の一覧.json', []);
  return { dir, r: run(root, 'read-definition.mjs', dir, root, definition, business, phase) };
}

// 依頼の文から出力までを流す。実行者が書くファイルは、決まった中身を置く
function produce(root, business, out, flowsOf = flowTable) {
  const asked = JSON.parse(ok(root, 'read-request.mjs', root, `定義は 定義 (案).json、業務は${business}、工程は結合、出力先は ${out}/。`).stdout);
  assert.deepEqual(asked['足りない項目'], []);
  const { dir, r } = resolve(root, business, '結合', undefined, asked['この定義のファイル']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  split(root, dir);
  assemble(root, dir, '1');
  ok(root, ...rowsArgs('決まり/extract-rows.sql', dir, '2'));
  const draft = read(path.join(dir, '束-2-行の下書き.json'));
  put(dir, '束-2-行の分類.json', { 行: draft['行'].map((x) => ({ 番号: x['番号'], 分類: ['どれでもない'], どれでもない: { 理由: '見本' } })) });
  ok(root, '../../共通/scripts/shared/書き出す.mjs', '決まり/make-rows.sql', `フォルダ:=${dir}`, `番号:=${'2'}`);
  ok(root, ...rowsArgs('決まり/check-rows.sql', dir, '2'));
  assemble(root, dir, '2');
  const table = flowsOf(business);
  put(dir, '流れの表.json', table);
  ok(root, 'count-flows.mjs', dir, root);
  const counted = read(path.join(dir, '数えた流れ.json'))['数えた流れ'].filter((f) => f['数える']);
  put(dir, 'シナリオの案.json', {
    シナリオ: counted.map((f) => ({ 流れの番号: f['番号'], 名前: f['流れ'], 担い手: '担当者', 流れ: [{ 種類: '画面', 名前: '登録の画面', 担い手: '担当者', 出典: f['出典'][0] }], 始まりの状態: '登録がない', 期待する業務の結果: '状態が「承認済み」になる。', 出典: f['出典'], 覆う: ['分-1'], シナリオ文: '登録の画面から、内容が表へ渡り、状態が更新される。', 受け渡すデータ: ['内容'] })),
    仮に決めた点: [],
  });
  put(dir, '覆うべきもの.json', { 覆うべきもの: [{ key: '分-1', 種類: '業務の流れ(主要業務)', 確かめるべきもの: '承認の順の経路' }], 足りない箇所: [] });
  assemble(root, dir, '3');
  ok(root, 'write-scenarios-json.js', asked['シナリオの JSON のパス'], '結合', '--parts-dir', dir, '--root', root);
  { const r = spawnSync(process.execPath, require('./シナリオの確かめ.js').command(asked['シナリオの JSON のパス']), { encoding: 'utf8', cwd: root }); assert.equal(r.status, 0, r.stderr + r.stdout); }
  ok(root, '../../共通/scripts/shared/書き出す.mjs', '決まり/シナリオの決まり.sql', `対象=${asked['シナリオの JSON のパス']}`, `根:=${root}`);
  ok(root, '../../共通/scripts/shared/HTMLを作る.mjs', fileURLToPath(new URL('../../assets/シナリオの画面.json', import.meta.url)), asked['シナリオの JSON のパス'], asked['シナリオの HTML のパス']);
  const report = ok(root, '../../共通/scripts/shared/書き出す.mjs', '決まり/show-report.sql', `シナリオ=${asked['シナリオの JSON のパス']}`, `html:=${asked['シナリオの HTML のパス']}`).stdout;
  const json = read(path.resolve(root, asked['シナリオの JSON のパス']));
  return { json, html: fs.readFileSync(path.resolve(root, asked['シナリオの HTML のパス']), 'utf8'), report, dir };
}

const flow = (n, over, business = '受注') => ({
  番号: n, 流れ: `流れ${n}`, 経路の種類: '承認の順', 出どころ: '業務の資料', 申請の種類: '通常', 段: [{ 名前: '上長の承認', 種類: '承認' }],
  承認する人: ['上長'], 渡すもの: ['内容'], 外部との連携: false, 例か決まりがある: true, 通常の扱い: true,
  出典: [{ ファイル: `資料/業務/${business}の業務フロー.md`, 見出し: '流れ', 行の範囲: '5' }], ...over,
});
function flowTable(business = '受注') {
  const design = { 出どころ: '詳細設計', 出典: [{ ファイル: '資料/設計/承認/通常.md', 見出し: '経路', 行の範囲: '5' }] };
  return { 確かめる範囲: `${business}の承認の経路を確かめる。`, 流れ: [
    flow(1, {}, business),
    flow(2, { 経路の種類: '処理と連携', きっかけ: '承認', 相手: ['メール'], 段: [{ 名前: '承認処理', 種類: '処理' }, { 名前: 'メール', 種類: '外部' }] }, business),
    flow(3, { 経路の種類: '差戻し', 段: [{ 名前: '承認の画面', 種類: '画面' }, { 名前: '差戻し処理', 種類: '処理' }], 例か決まりがある: false }, business),
    flow(4, { 経路の種類: '失敗', 段: [{ 名前: '登録の画面', 種類: '画面' }], 渡すもの: [] }, business),
    flow(5, { 経路の種類: '画面の流れ', 始まる画面: '一覧の画面', 操作: '検索', 行き先: '一覧の画面', 段: [{ 名前: '一覧の画面', 種類: '画面' }], 渡すもの: [] }, business),
    flow(6, { ...design, 申請の種類: '特別' }, business),
    flow(7, { ...design, 承認する人: ['部長'], 食い違い: { 相手: [1], 項目: '承認する人' } }, business),
  ], できない操作: [{ 承認する人: '部長', 操作: '差戻し', 出典: design.出典[0] }] };
}

test('定義の外れが複数あるとき、1 回の実行で全部出し、何も書かない', { skip: AJV_SKIP }, () => {
  const root = workFolder('外れ (案)#1');
  const broken = structuredClone(example);
  broken['資料のフォルダ']['図面'] = 'x';
  broken['パスの中の値'].push({ 値: '{期}', 決まり方: '勘で決める' });
  broken['資料との対応']['結合'][0]['資料'].push({ 種類: '業務の資料', パス: '無い資料.md' }, { 種類: '業務の資料', パス: '{知らない値}.md' }, { 種類: '業務の資料', パス: '../外.md' });
  broken['テストの決めごと']['結合'].push({ 決めごと: 'シナリオの区分', 値: '全部' }, { 決めごと: '無い決めごと', 値: 'x' });
  put(root, '壊れた定義.json', broken);
  const { dir, r } = resolve(root, '受注', '結合', undefined, '壊れた定義.json');
  assert.equal(r.status, 1, r.stdout);
  for (const word of ['図面', '勘で決める', '無い資料.md', '{知らない値}', '../外.md', '全部', '無い決めごと']) assert.ok(r.stderr.includes(word), `${word} が出ていない: ${r.stderr}`);
  assert.ok(!fs.existsSync(path.join(dir, '置き場.json')));
});

test('知らない情報の名前は知らせて使わず、業務のページが 0 件か 2 件のときは止める', { skip: AJV_SKIP }, () => {
  const root = workFolder('知らせ');
  const extra = structuredClone(example);
  extra['資料との対応']['結合'].push({ 情報: '知らない情報', 資料: [] });
  put(root, '足した定義.json', extra);
  let { r } = resolve(root, '受注', '結合', undefined, '足した定義.json');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout)['知らせ'].some((x) => x.includes('知らない情報')));
  ({ r } = resolve(root, '出荷', '結合'));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('業務「出荷」のページが'), r.stderr);
  put(root, '資料/業務/古い受注の業務フロー.md', '# 受注\n');
  ({ r } = resolve(root, '受注', '結合'));
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('2 件'), r.stderr);
});

// 公開中の版で通る定義を、形のファイルの確かめを足したあとも止めないことを、外れの種類ごとに確かめる
const PASSING = [
  ['知らない情報の名前', (d) => { d['チャットで渡す情報'].push({ 情報: '急ぎかどうか', 必須: false }); d['資料との対応']['結合'].push({ 情報: '知らない情報', 資料: [] }); }, ['急ぎかどうか', '知らない情報']],
  ['知らない欄', (d) => { d['メモ'] = 'x'; d['チャットで渡す情報'][0]['説明'] = 'x'; d['パスの中の値'][0]['例'] = 'x'; d['資料との対応']['結合'][0]['担当'] = 'x'; d['資料との対応']['結合'][0]['資料'][0]['版'] = 'x'; d['テストの決めごと']['結合'][0]['日付'] = 'x'; }, ['メモ', '説明', '例', '担当', '版', '日付']],
  ['空の備考と見出しと根拠', (d) => { const row = d['資料との対応']['結合'][0]; row['備考'] = ''; row['資料'][0]['見出し'] = ''; d['テストの決めごと']['結合'][0]['根拠'] = ''; }, ['備考', '見出し', '根拠']],
];
for (const [name, change, words] of PASSING) {
  test(`公開中の版で通る定義(${name})は、今も通り、外れを 1 件 1 行で知らせる`, { skip: AJV_SKIP }, () => {
    const root = workFolder(`通る定義 ${name}`);
    const def = structuredClone(example);
    change(def);
    put(root, '定義.json', def);
    const { dir, r } = resolve(root, '受注', '結合', undefined, '定義.json');
    assert.equal(r.status, 0, r.stderr);
    const notices = JSON.parse(r.stdout)['知らせ'];
    for (const w of words) assert.equal(notices.filter((x) => x.includes(`「${w}」`) || x.includes(`/${w} が空`)).length, 1, `${w}: ${notices.join('\n')}`);
    assert.ok(notices.every((x) => !x.includes('\n')));
    assert.ok(fs.existsSync(path.join(dir, '置き場.json')));
  });
}

test('BOM を付けて保存した定義は、今も通る', { skip: AJV_SKIP }, () => {
  const root = workFolder('BOM の定義');
  put(root, '定義.json', `\uFEFF${JSON.stringify(example)}`);
  assert.equal(resolve(root, '受注', '結合', undefined, '定義.json').r.status, 0);
});

test('型の違う値と、必須の欄の欠けは、知らせに回さず、理由と直し方を出して止める', { skip: AJV_SKIP }, () => {
  const root = workFolder('読めない定義');
  const def = structuredClone(example);
  delete def['チャットで渡す情報'][0]['必須'];
  def['資料との対応']['結合'][0]['備考'] = 1;
  put(root, '定義.json', def);
  const { dir, r } = resolve(root, '受注', '結合', undefined, '定義.json');
  assert.equal(r.status, 1, r.stdout);
  for (const w of ['理由: ', 'ユーザーが次にすること: ', '{情報, 必須} でない', '備考が文字列でない']) assert.ok(r.stderr.includes(w), `${w}: ${r.stderr}`);
  assert.ok(!fs.existsSync(path.join(dir, '置き場.json')));
});

// 1 行だけのページのその行を根拠にした答えが、リンクだけの行の外れになるか
const linkOnly = (line) => {
  const page = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'link-only-')), 'p.md');
  fs.writeFileSync(page, line);
  try {
    return judgeSync({ rules: fileURLToPath(new URL('../決まり/値の選びの確かめ.sql', import.meta.url)), inputs: { 選び: { 中身: { 選び: [{ 中身: 'あ', 使う: 'はい', 理由: 'x', 根拠: [{ ファイル: page, 行: 1 }] }] } }, 答える候補: { 中身: ['あ'] }, 合う候補: { 中身: ['あ'] }, 名: { 値: '{a}' }, 作業: { 値: path.dirname(page) }, ページ: { 値: page }, ページの表示: { 値: page } } })
      .問題.some((p) => p.理由.includes('リンクだけの行'));
  } finally { fs.rmSync(path.dirname(page), { recursive: true, force: true }); }
};

test('業務のページから決まらない値は候補を出し、根拠がリンクだけの行の選びは外れにする', { skip: AJV_SKIP }, () => {
  const root = workFolder('選び');
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  let r = run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合');
  assert.equal(r.status, 3, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['選ぶ値'], [{ 値: '{申請の種類}', 候補: ['通常'] }]);
  put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: '資料/業務/受注の業務フロー.md', 行: 7 }] }] }]);
  r = run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合');
  assert.equal(r.status, 6, '値の選びの外れは、定義の外れと違う終了コード');
  assert.ok(r.stderr.includes('リンクだけの行'), r.stderr);
  assert.equal(linkOnly('- [一覧](連携の一覧.md)'), true);
  assert.equal(linkOnly('- 上長が承認する。[定義](a.md)'), false);
});

test('候補に答えの無いもの、理由の無いもの、同じ候補の 2 つ目の答えは外れにし、「いいえ」は根拠の行が無くてもよい', { skip: AJV_SKIP }, () => {
  const root = workFolder('答え');
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  const answer = (選び) => {
    put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び }]);
    return run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合');
  };
  const no = { 中身: '通常', 使う: 'いいえ', 理由: '行が無い', 根拠: [] };
  let r = answer([]);
  assert.equal(r.status, 6, r.stderr + r.stdout);
  assert.ok(r.stderr.includes('候補「通常」に答えが無い'), r.stderr);
  r = answer([{ ...no, 理由: '' }]);
  assert.ok(r.status === 6 && r.stderr.includes('理由が無い'), r.stderr);
  r = answer([no, no]);
  assert.ok(r.status === 6 && r.stderr.includes('答えが 2 つある'), r.stderr);
  r = answer([no]);
  assert.notEqual(r.status, 6, r.stderr);
  assert.notEqual(r.status, 3, r.stderr);
});

test('候補から選ぶ値が 2 つあり、先の選びで後の値の候補が絞られても、出した候補の全件への答えは外れにしない', { skip: AJV_SKIP }, () => {
  const root = workFolder('2 つ');
  put(root, '資料/設計/経路/通常/上長.md', '# 上長\n');
  put(root, '資料/設計/経路/特別/社長.md', '# 社長\n');
  const definition = structuredClone(example);
  definition['パスの中の値'].push({ 値: '{経路}', 決まり方: '業務の流れのページから' });
  definition['資料との対応']['結合'].push({ 情報: '処理対象者の決まり', 資料: [{ 種類: '詳細設計', パス: '経路/{申請の種類}/{経路}.md' }] });
  put(root, '定義 (案).json', definition);
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  const resolveNow = () => run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合');
  const first = resolveNow();
  assert.equal(first.status, 3, first.stderr);
  const basis = [{ ファイル: '資料/業務/受注の業務フロー.md', 行: 5 }];
  const selection = JSON.parse(first.stdout)['選ぶ値'].map((x) => ({ 値: x.値, 選び: x.候補.map((c) => (['通常', '上長'].includes(c)
    ? { 中身: c, 使う: 'はい', 理由: '行が書いている', 根拠: basis }
    : { 中身: c, 使う: 'いいえ', 理由: '行が無い', 根拠: [] })) }));
  assert.ok(selection.some((x) => x.選び.some((c) => c.中身 === '社長')), JSON.stringify(selection));
  put(dir, '値の選び.json', selection);
  const r = resolveNow();
  assert.equal(r.status, 0, r.stderr);
});

test('その業務にだけ無いファイルは知らせて進み、止める情報の資料が無いときは終了コード 5、足りない箇所の情報は指摘にする', { skip: AJV_SKIP }, () => {
  const root = workFolder('無いとき');
  const { dir, r } = resolve(root, '返品', '結合');
  assert.equal(r.status, 0, r.stderr);
  const places = read(path.join(dir, '置き場.json'));
  assert.ok(places['知らせ'].some((x) => x.includes('画面/{業務}.md')));
  assert.deepEqual(places['仮に決めた点にする情報'], ['各段で登録・更新・表示されるデータ', '失敗したときの扱い']);
  assert.ok(places['情報の項目の指摘'].some((x) => x['項目'] === '処理対象者の決まり'));
  const none = structuredClone(example);
  none['資料との対応']['総合'] = [];
  put(root, '空の定義.json', none);
  const stop = resolve(root, '受注', '総合', undefined, '空の定義.json').r;
  assert.equal(stop.status, 5, stop.stdout);
});

test('確定した置き場から見出しを引き直しても、同じ置き場になる', { skip: AJV_SKIP }, () => {
  const root = workFolder('引き直し');
  const { dir, r } = resolve(root, '受注', '結合');
  assert.equal(r.status, 0, r.stderr);
  const places = read(path.join(dir, '置き場.json'))['確定した置き場'];
  const first = placesToHeadings(places, root).headings;
  const again = placesToHeadings(first.flatMap((h) => h.情報.map((情報) => ({ ...h, 情報 }))), root).headings;
  assert.deepEqual(again, first);
});

test('決めごとの値ごとに、数える流れが変わる', () => {
  const flows = flowTable().流れ;
  const counted = (name, value, phase = '結合') => countFlows(flows, phase, rules['結合'].map((x) => ({ 決めごと: x['決めごと'], 値: x['決めごと'] === name ? value : x['既定'] }))).filter((c) => c['数える']).map((c) => c['番号']);
  const base = counted();
  assert.deepEqual(base, [1, 2]);
  assert.deepEqual(counted('シナリオの区分', '内部結合だけ'), [1]);
  assert.deepEqual(counted('シナリオの区分', '外部結合だけ'), [2]);
  assert.deepEqual(counted('詳細設計にだけある申請の種類', 'いつも数える'), [1, 2, 6]);
  assert.deepEqual(counted('詳細設計にだけある申請の種類', '数えない'), [1, 2]);
  assert.deepEqual(counted('資料に例も決まりも無い流れ', 'シナリオにする'), [1, 2, 3]);
  assert.deepEqual(counted('次の段へ何も渡らない失敗', 'シナリオにする'), [1, 2, 4]);
  assert.deepEqual(counted('1 つの画面の中だけで終わる操作', 'シナリオにする'), [1, 2, 5]);
  assert.deepEqual(counted('資料どうしが食い違う所', '両方作る'), [1, 2, 7]);
  const all = countFlows(flows, '総合', rules['総合'].map((x) => ({ 決めごと: x['決めごと'], 値: x['既定'] })));
  assert.ok(all.every((c) => c['区分'] === ''));
  assert.equal(all.find((c) => c['番号'] === 3)['種類'], '例外');
});

test('流れの表に、数えるか、区分、種類の欄を書くと外れになる', { skip: AJV_SKIP }, () => {
  const root = workFolder('欄');
  const { dir } = resolve(root, '受注', '結合');
  const table = flowTable();
  table.流れ[0].区分 = '外部結合';
  table.流れ[0].数えるか = true;
  put(dir, '流れの表.json', table);
  const r = run(root, 'count-flows.mjs', dir, root);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('区分') && r.stderr.includes('数えるか'), r.stderr);
});

test('空白、日本語、かっこ、#、% を含むフォルダで出力まで流せて、同じ流れの表から 2 回作ると件数と区分が同じ。受注のあとに返品を作っても受注の出力は変わらない', { skip: AJV_SKIP }, () => {
  const root = workFolder('資料 (案)#1 100%');
  const first = produce(root, '受注', '出力 先');
  const folder = path.join(root, '出力 先', '受注');
  // フォルダを読む順は OS で変わるので、名前の順にして前後を比べる
  const snapshot = () => fs.readdirSync(folder).sort().map((f) => [f, fs.readFileSync(path.join(folder, f), 'utf8')]);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['シナリオ-結合.html', 'シナリオ-結合.json']);
  const before = snapshot();
  const second = produce(root, '受注', '出力 2');
  const shape = (j) => j['シナリオ'].map((s) => [s['区分'], s['種類'], s['名前']]);
  assert.deepEqual(shape(second.json), shape(first.json));
  assert.equal(first.json['シナリオ'].length, 3);
  produce(root, '返品', '出力 先');
  assert.deepEqual(snapshot(), before);
  assert.ok(fs.existsSync(path.join(root, '出力 先', '返品', 'シナリオ-結合.json')));

  const j = first.json;
  assert.deepEqual(j['入力の定義'], { パス: '定義 (案).json', 業務の名前: '受注' });
  assert.equal(j['テストの決めごと'].length, rules['結合'].length);
  assert.equal(j['テストの決めごと'].find((x) => x['決めごと'] === '次の段へ何も渡らない失敗')['値'], 'シナリオにする');
  assert.deepEqual(j['パスの中の値'].find((x) => x['値'] === '{申請の種類}')['根拠'], [{ ファイル: '資料/業務/受注の業務フロー.md', 行: 5 }]);
  assert.equal(j['数えた流れ'].length, 7);
  assert.equal(j['数えた流れ'].filter((f) => f['数える']).length, j['シナリオ'].length);
  assert.ok(first.html.includes('数えなかった流れと理由') && first.html.includes('使った決めごと'));
  // 同じファイル名の資料(業務の資料と詳細設計の 受注 の画面など)は、上のフォルダを付けて出す
  assert.match(first.report, /- 指摘: 欠落 \d+ 件、矛盾 1 件/);
  assert.match(first.report, /- 読んだ範囲: \d+ ファイル/);
  assert.match(first.report, /- 数えなかった流れ: 4 件/);
  // ファイルを URL にするときは、URL に直す関数を使う
  assert.ok(pathToFileURL(path.join(folder, 'シナリオ-結合.html')).href.includes('%23'));
});

test('同じファイル名の資料は、見分けが付くところまで上のフォルダを付ける', { skip: AJV_SKIP }, () => {
  const root = workFolder('同じ名前');
  put(root, '資料/設計/画面/通常.md', '# 通常の画面\n\n## 登録するデータ\n\n- 内容\n');
  const definition = structuredClone(example);
  definition['資料との対応']['結合'][1]['資料'] = [{ 種類: '詳細設計', パス: '画面/通常.md' }];
  put(root, '定義 (案).json', definition);
  const { html } = produce(root, '受注', '出力');
  assert.ok(html.includes('承認/通常.md') && html.includes('画面/通常.md'));
});

test('総合の条件の表は、列の数、1 行の値の数、行の数、出典に持つシナリオが無い行を確かめ、結合と表が無いときは通す', () => {
  const root = workFolder('条件の表');
  const file = '資料/業務/受注の条件.md';
  const source = (range) => ({ ファイル: file, 見出し: '受注の条件', 行の範囲: range });
  const obj = (phase, ranges) => ({ 工程: phase, 確定した置き場: [{ 情報: '業務の結果を変える条件', 種類: '業務の資料', ファイル: file, 見出し: '', 行の範囲: '1-6' }], シナリオ: ranges.map((r, i) => ({ ID: `SC-00${i + 1}`, 名前: `n${i}`, 出典: [source(r)] })), 節: {} });
  // 見本は業務とドメインの欄を持たないので、その外れを除き、条件の表の外れだけを見る
  const table = (o) => validateScenarios(o, root).filter((m) => !/\.業務|\.ドメイン/.test(m));
  assert.deepEqual(table(obj('総合', ['5', '6'])), []);
  assert.match(table(obj('総合', ['5'])).join('\n'), /後払い/);
  assert.equal(table(obj('総合', ['5-6'])).length, 2, '2 行にまたがる出典は数えない');
  assert.deepEqual(table(obj('結合', ['5'])), []);
  put(root, file, '# 受注の条件\n\n| 条件 | 値 | 根拠 |\n|---|---|---|\n| 支払 | 前払い | x |\n| 支払 | 後払い | x |\n');
  assert.match(table(obj('総合', ['5', '6'])).join('\n'), /4 つでない/);
  put(root, file, '# 受注の条件\n\n| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 支払 | 前払い、後払い | x | y |\n| 納期 | 急ぎ | x | y |\n');
  const messages = table(obj('総合', ['5', '6'])).join('\n');
  assert.match(messages, /値が 2 つ以上/);
  assert.match(messages, /1 行しかない/);
  put(root, file, '# 受注の条件\n\n条件は文で書く。\n');
  assert.deepEqual(table(obj('総合', ['3'])), []);
});

const managing = path.join(skill, '..', 'managing-test-input-definition', 'scripts', 'definition.mjs');
test('記入例とひな形は、入力の定義を管理するスキルの確かめに通る', { skip: !fs.existsSync(managing) && 'managing-test-input-definition が無い' }, async () => {
  const { validate } = await import(pathToFileURL(managing).href);
  const voc = read(path.join(skill, '..', 'managing-test-input-definition', 'assets', '言葉の一覧.json'));
  const root = workFolder('管理');
  assert.deepEqual(validate(example, voc, root).errors, []);
  const template = read(path.join(skill, 'assets', '入力の定義のひな形.json'));
  template['資料のフォルダ'] = example['資料のフォルダ'];
  assert.deepEqual(validate(template, voc, root).errors, []);
});

test('値が 2 つ以上あり一部の値だけファイルが無いときは「見つからない資料」に出し、フォルダにあるものを全部の値はファイルから集める', { skip: AJV_SKIP }, () => {
  const root = workFolder('一部の値');
  put(root, '資料/設計/権限/営業.md', '# 営業の権限\n');
  put(root, '資料/設計/組織/営業.md', '# 営業の組織\n');
  put(root, '資料/設計/権限/倉庫.md', '# 倉庫の権限\n');
  const definition = structuredClone(example);
  definition['パスの中の値'].push({ 値: '{部署}', 決まり方: 'フォルダにあるものを全部' });
  definition['資料との対応']['結合'].push({ 情報: '処理対象者の決まり', 資料: [{ 種類: '詳細設計', パス: '権限/{部署}.md' }, { 種類: '詳細設計', パス: '組織/{部署}.md' }] });
  put(root, '定義 (案).json', definition);
  const { dir, r } = resolve(root, '受注', '結合');
  assert.equal(r.status, 0, r.stderr);
  const places = read(path.join(dir, '置き場.json'));
  assert.deepEqual(places['パスの中の値'].find((x) => x['値'] === '{部署}')['中身'], ['倉庫', '営業']);
  assert.deepEqual(places['見つからない資料'], [{ 情報: '処理対象者の決まり', 種類: '詳細設計', パス: '組織/{部署}.md', 値: '{部署}=倉庫' }]);
});

test('チャットで渡す値は、無いと終了コード 4、依頼の文か --value で渡すと確定する', { skip: AJV_SKIP }, () => {
  const root = workFolder('チャットの値');
  put(root, '資料/設計/年度/2026.md', '# 2026 の決まり\n');
  const definition = structuredClone(example);
  definition['パスの中の値'].push({ 値: '{年度}', 決まり方: 'チャットで渡す' });
  definition['資料との対応']['結合'].push({ 情報: '処理対象者の決まり', 資料: [{ 種類: '詳細設計', パス: '年度/{年度}.md' }] });
  put(root, '定義 (案).json', definition);
  const { dir, r } = resolve(root, '受注', '結合');
  assert.equal(r.status, 4, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { 足りない値: ['{年度}'] });
  for (const extra of [['--value', '{年度}=2026'], ['--request', '受注の結合テストのシナリオを作って。年度は 2026。'], ['--request', '年度は2026で作って'], ['--request', '年度は「2026」にして']]) {
    const again = run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合', ...extra);
    assert.equal(again.status, 0, again.stderr);
    assert.ok(read(path.join(dir, '置き場.json'))['確定した置き場'].some((p) => p['ファイル'] === '資料/設計/年度/2026.md'));
  }
});

test('定義の決めごとの値の外れと見出しの外れは、同じ回に出る', { skip: AJV_SKIP }, () => {
  const root = workFolder('同時');
  const broken = structuredClone(example);
  broken['資料との対応']['結合'][1]['資料'][0]['見出し'] = '無い見出し';
  broken['テストの決めごと']['結合'].push({ 決めごと: 'シナリオの区分', 値: '全部' });
  put(root, '壊れた定義.json', broken);
  const { r } = resolve(root, '受注', '結合', undefined, '壊れた定義.json');
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stderr.includes('全部') && r.stderr.includes('無い見出し'), r.stderr);
});

test('値が 1 つだけでもファイルが無いパスと、業務のページが指すがファイルの無い値は、「見つからない資料」に出る', { skip: AJV_SKIP }, () => {
  const root = workFolder('無い値');
  put(root, '資料/設計/組織/特別.md', '# 特別の組織\n');
  const definition = structuredClone(example);
  definition['資料との対応']['結合'].push({ 情報: '処理対象者の決まり', 資料: [{ 種類: '詳細設計', パス: '組織/{申請の種類}.md' }] });
  put(root, '定義 (案).json', definition);
  const page = '資料/業務/受注の業務フロー.md';
  fs.appendFileSync(path.join(root, page), '- 急ぎの申請は、至急の扱いで部長が承認する。\n');
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  const basis = (行) => [{ ファイル: page, 行 }];
  put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: basis(5) }, { 中身: '特別', 使う: 'いいえ', 理由: '行が無い', 根拠: [] }], ファイルが無い: [{ 中身: '至急', 根拠: basis(8) }] }]);
  let r = run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合');
  assert.equal(r.status, 0, r.stderr);
  // 見つからない資料の並びでなく、中身だけを比べる
  const lost = read(path.join(dir, '置き場.json'))['見つからない資料'].map((x) => `${x['パス']} ${x['値']}`).sort();
  assert.deepEqual(lost, ['承認/{申請の種類}.md {申請の種類}=至急', '組織/{申請の種類}.md {申請の種類}=至急', '組織/{申請の種類}.md {申請の種類}=通常']);
  put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'いいえ', 理由: '行が無い', 根拠: [] }, { 中身: '特別', 使う: 'いいえ', 理由: '行が無い', 根拠: [] }], ファイルが無い: [{ 中身: '存在しない種類', 根拠: basis(8) }] }]);
  r = run(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '結合');
  assert.equal(r.status, 6, r.stderr + r.stdout);
});

test('業務の資料の側が別の決めごとで数えられないときは、食い違う詳細設計の側を数える', () => {
  const flows = flowTable().流れ.filter((f) => f.番号 === 1 || f.番号 === 7);
  flows[0] = { ...flows[0], 例か決まりがある: false };
  const got = countFlows(flows, '結合', rules['結合'].map((x) => ({ 決めごと: x['決めごと'], 値: x['既定'] })));
  assert.deepEqual(got.filter((c) => c['数える']).map((c) => c['番号']), [7]);
});

test('指摘.json に書いた食い違いは、流れの表の欄で指すと指摘が 1 件になる。指さないと外れになる', { skip: AJV_SKIP }, () => {
  const root = workFolder('食い違い');
  const { dir } = resolve(root, '受注', '結合');
  const finding = { key: '指-1', 種類: '矛盾', 場所: '経路', ファイル: '資料/設計/承認/通常.md', 行: 5, 問題: '承認する人が食い違う。', 直し方の案: '直す。', 確かめる相手: '書いた人', 影響: '決まらない。' };
  put(dir, '指摘.json', { 指摘: [finding] });
  const table = flowTable();
  put(dir, '流れの表.json', table);
  assert.equal(run(root, 'count-flows.mjs', dir, root).status, 1);
  table.流れ[6].食い違い.指摘 = '指-1';
  put(dir, '流れの表.json', table);
  ok(root, 'count-flows.mjs', dir, root);
  assert.deepEqual(read(path.join(dir, '数えた流れ.json'))['指摘'], []);
  table.流れ[6].食い違い.指摘 = '';
  put(dir, '流れの表.json', table);
  ok(root, 'count-flows.mjs', dir, root);
  assert.equal(read(path.join(dir, '数えた流れ.json'))['指摘'].length, 1);
});

test('総合の条件の表は、数値の桁区切りと日付を 1 つの値とし、数えなかった流れの出典にあるだけの行を外れにし、列名の誤りを外れにする', () => {
  const root = workFolder('条件の値');
  const file = '資料/業務/受注の条件.md';
  const head = '| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n';
  const source = (range) => ({ ファイル: file, 見出し: '受注の条件', 行の範囲: range });
  const obj = (ranges, uncounted = []) => ({ 工程: '総合', 確定した置き場: [{ 情報: '業務の結果を変える条件', 種類: '業務の資料', ファイル: file, 見出し: '', 行の範囲: '1-6' }], シナリオ: ranges.map((r, i) => ({ ID: `SC-00${i + 1}`, 名前: `n${i}`, 出典: [source(r)] })), 数えた流れ: uncounted.map((r) => ({ 数える: false, 出典: [source(r)] })), 節: {} });
  // 見本は業務とドメインの欄を持たないので、その外れを除き、条件の表の外れだけを見る
  const table = (o) => validateScenarios(o, root).filter((m) => !/\.業務|\.ドメイン/.test(m));
  put(root, file, `# 受注の条件\n\n${head}| 金額 | 10,000円未満 | 課長が承認する | 決まり |\n| 金額 | 2026/12/31まで | 部長が承認する | 決まり |\n`);
  assert.deepEqual(table(obj(['5', '6'])), []);
  const dropped = table(obj(['5'], ['6'])).join('\n');
  assert.ok(dropped.includes('2026/12/31まで') && dropped.includes('の 6 行'), `数えなかった流れの出典にあるだけの行を、行を示して外れにする: ${dropped}`);
  put(root, file, `# 受注の条件\n\n| 場合 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 支払 | 前払い | a | b |\n`);
  assert.match(table(obj(['5'])).join('\n'), /4 つでない/);
  put(root, '資料/業務/返品.json', {});
  const json = put(root, 'x.json', obj([]));
  const r = run(root, '../../共通/scripts/shared/書き出す.mjs', '決まり/シナリオの決まり.sql', `対象=${json}`, `根:=${root}`);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`資料 ${file} の条件の表を直してから`), r.stderr);
});

test('流れの段の出典が確定した置き場の外を指すと外れになる', () => {
  const root = workFolder('段の出典');
  const src = (range) => ({ ファイル: '資料/業務/受注の業務フロー.md', 見出し: '流れ', 行の範囲: range });
  const obj = { 工程: '結合', 確定した置き場: [{ 情報: 'a', 種類: '業務の資料', ...src('3-6') }], シナリオ: [{ ID: 'SC-001', 出典: [src('5')], 流れ: [{ 出典: src('1') }] }], 節: {} };
  assert.ok(validateScenarios(obj, root).some((m) => m.includes('流れ[0].出典') && m.includes('置き場の外')));
});

test('行を拾って確かめるスクリプトは、作業フォルダの引数で、今のフォルダに頼らずに読む', { skip: AJV_SKIP }, () => {
  const root = workFolder('今のフォルダ');
  const { dir } = resolve(root, '受注', '結合');
  split(root, dir);
  ok(tmp, ...rowsArgs('決まり/extract-rows.sql', dir, '2', root));
  const draft = read(path.join(dir, '束-2-行の下書き.json'));
  put(dir, '束-2-行の分類.json', { 行: draft['行'].map((x) => ({ 番号: x['番号'], 分類: ['どれでもない'], どれでもない: { 理由: '見本' } })) });
  ok(tmp, '../../共通/scripts/shared/書き出す.mjs', '決まり/make-rows.sql', `フォルダ:=${dir}`, `番号:=${'2'}`);
  ok(tmp, ...rowsArgs('決まり/check-rows.sql', dir, '2', root));
});

test('流れの表の確かめ役への指示文は、返す書式を持つ', () => {
  const md = fs.readFileSync(path.join(skill, 'references', '流れの表の確かめの委任の指示文.md'), 'utf8');
  const prompt = md.split('## 流れの表の確かめの委任の指示文')[1].split('\n```text\n')[1].split('\n```')[0];
  assert.ok(prompt.includes('指摘なし') && prompt.includes('| 番号 | 種類 | 中身 | 出典 |'));
});

test('業務の資料の行を指す別の矛盾の指摘があっても、欄 指摘 が "" の食い違いの指摘は 1 件残る', { skip: AJV_SKIP }, () => {
  const root = workFolder('別の矛盾');
  const { dir } = resolve(root, '受注', '結合');
  put(dir, '指摘.json', { 指摘: [{ key: '指-1', 種類: '矛盾', 場所: '流れ', ファイル: '資料/業務/受注の業務フロー.md', 行: 5, 問題: '差戻し先が食い違う。', 直し方の案: '直す。', 確かめる相手: '書いた人', 影響: '決まらない。' }] });
  const table = flowTable();
  table.流れ[6].食い違い.指摘 = '';
  put(dir, '流れの表.json', table);
  ok(root, 'count-flows.mjs', dir, root);
  assert.deepEqual(read(path.join(dir, '数えた流れ.json'))['指摘'].map((x) => x['key']), ['食-1-7']);
});

// 総合を、流れの表の数え、まとめ、シナリオの JSON の書き込み(step 5-1)まで流して、書き込みの結果を返す
function writeOverall(root) {
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  ok(root, 'read-definition.mjs', dir, root, '定義 (案).json', '受注', '総合');
  split(root, dir);
  assemble(root, dir, '1');
  const numbers = read(path.join(dir, '束の一覧.json')).map((b) => b['部分の番号']);
  for (const n of numbers) {
    ok(root, ...rowsArgs('決まり/extract-rows.sql', dir, String(n), root));
    const draft = read(path.join(dir, `束-${n}-行の下書き.json`));
    put(dir, `束-${n}-行の分類.json`, { 行: draft['行'].map((x) => ({ 番号: x['番号'], 分類: ['どれでもない'], どれでもない: { 理由: '見本' } })) });
    ok(root, '../../共通/scripts/shared/書き出す.mjs', '決まり/make-rows.sql', `フォルダ:=${dir}`, `番号:=${String(n)}`);
    assemble(root, dir, String(n));
  }
  const row = (n, line, over) => flow(n, { 経路の種類: '業務の結果', 出典: [{ ファイル: '資料/業務/受注の条件.md', 見出し: '受注の条件', 行の範囲: line }], ...over });
  put(dir, '流れの表.json', { 確かめる範囲: '受注の条件を確かめる。', 流れ: [row(1, '5', {}), row(2, '6', { 例か決まりがある: false })] });
  ok(root, 'count-flows.mjs', dir, root);
  const counted = read(path.join(dir, '数えた流れ.json'))['数えた流れ'].filter((f) => f['数える']);
  put(dir, 'シナリオの案.json', { シナリオ: counted.map((f) => ({ 流れの番号: f['番号'], 名前: f['流れ'], 担い手: '担当者', 流れ: [{ 種類: '画面', 名前: '登録の画面', 担い手: '担当者', 出典: f['出典'][0] }], 始まりの状態: '登録がない', 期待する業務の結果: '状態が「承認済み」になる。', 出典: f['出典'], 覆う: ['分-1'], シナリオ文: '登録の画面から、内容が表へ渡り、状態が更新される。', 条件: [{ 名前: '支払の方法', 値: '前払い' }], 業務の結果: ['受注が出荷される'], 前のシナリオ: [], 次のシナリオ: [] })), 仮に決めた点: [] });
  put(dir, '覆うべきもの.json', { 覆うべきもの: [{ key: '分-1', 種類: '業務の流れ(主要業務)', 確かめるべきもの: '条件の組み合わせ' }], 足りない箇所: [] });
  assemble(root, dir, String(Math.max(1, ...numbers) + 1));
  return run(root, 'write-scenarios-json.js', path.join('出力', '受注', 'シナリオ-総合.json'), '総合', '--parts-dir', dir, '--root', root);
}

test('総合の step 5-1 は、決めごとで数えない見込みの流れが条件の表の行を持っても、その流れを数えて書ける', { skip: AJV_SKIP }, () => {
  const r = writeOverall(workFolder('総合の書き込み'));
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

test('条件の表の行を出典に持つ流れは、1 つの画面の中だけで終わる操作でも、数える流れになる', () => {
  const screenOnly = { 経路の種類: '画面遷移', 段: [{ 名前: '一覧の画面', 種類: '画面' }], 渡すもの: [] };
  const flows = [flow(1, {}), flow(2, screenOnly)];
  assert.equal(screenOnly.経路の種類, '画面遷移', '総合の種類は変えない');
  const decided = rules['総合'].map((x) => ({ 決めごと: x['決めごと'], 値: x['既定'] }));
  const counted = (held) => countFlows(flows, '総合', decided, held).filter((c) => c['数える']).map((c) => c['番号']);
  assert.deepEqual(counted(), [1], '条件の表の行を持たない流れは、決めごとで数えない');
  assert.deepEqual(counted((f) => f['番号'] === 2), [1, 2]);
});

test('総合の step 5-1 は、条件の表の形の外れで、直す資料を指す', { skip: AJV_SKIP }, () => {
  const root = workFolder('総合の表の形');
  const file = path.join(root, '資料/業務/受注の条件.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('| 条件 |', '| 場合 |'));
  const r = writeOverall(root);
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stderr.includes('資料 資料/業務/受注の条件.md の条件の表を直してから'), r.stderr);
});

// 定義と資料を「入力/」にまとめた作業フォルダ。資料のフォルダは、定義のフォルダからの相対で書く
function packedFolder(name, change) {
  const root = workFolder(name);
  fs.mkdirSync(path.join(root, '入力'));
  fs.renameSync(path.join(root, '資料'), path.join(root, '入力', '資料'));
  const def = structuredClone(example);
  change?.(def);
  put(root, '入力/入力の定義.json', def);
  return { root, def };
}
function resolvePacked(root, phase) {
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: '入力/資料/業務/返品の業務フロー.md', 行: 5 }] }] }]);
  return { dir, r: run(root, 'read-definition.mjs', dir, root, '入力/入力の定義.json', '返品', phase) };
}
const managingSkill = path.join(skill, '..', 'managing-test-input-definition');
const checkByManaging = async (root, def) => {
  const { validate } = await import(pathToFileURL(managing).href);
  return validate(def, read(path.join(managingSkill, 'assets', '言葉の一覧.json')), path.join(root, '入力')).errors;
};

test('資料のフォルダの相対パスは、入力の定義のファイルがあるフォルダから数え、絶対パスはそのまま使う', { skip: AJV_SKIP }, async () => {
  const { root, def } = packedFolder('定義の隣');
  const { dir, r } = resolvePacked(root, '結合');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(read(path.join(dir, '置き場.json'))['確定した置き場'].every((p) => p.ファイル.startsWith('入力/資料/')), '確定した置き場は、作業フォルダから数えたパスで書く');
  assert.deepEqual(await checkByManaging(root, def), []);
  def['資料のフォルダ'] = { 業務の資料: path.join(root, '入力', '資料', '業務'), 詳細設計: path.join(root, '入力', '資料', '設計') };
  put(root, '入力/入力の定義.json', def);
  assert.equal(resolvePacked(root, '結合').r.status, 0);
});

test('業務の流れのページと同じ最初の見出しを持つ条件の表は、業務のページに数えず、総合の条件の置き場に入る', { skip: AJV_SKIP }, () => {
  const { root } = packedFolder('条件の表', (def) => { def['資料との対応']['総合'][1]['資料'] = [{ 種類: '業務の資料', パス: '条件/{業務}.md' }]; });
  put(root, '入力/資料/業務/条件/返品.md', '# 返品の業務フロー\n\n| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 返金の方法 | 現金 | 店で返す | 返品の決まり |\n| 返金の方法 | 振込 | 後で振り込む | 返品の決まり |\n');
  const joined = resolvePacked(root, '結合');
  assert.equal(joined.r.status, 0, joined.r.stderr);
  const all = resolvePacked(root, '総合');
  assert.equal(all.r.status, 0, all.r.stderr);
  const places = read(path.join(all.dir, '置き場.json'))['確定した置き場'];
  assert.ok(places.some((p) => p.情報 === '業務の結果を変える条件' && p.ファイル === '入力/資料/業務/条件/返品.md'), JSON.stringify(places));
  put(root, '入力/資料/業務/古い返品の業務フロー.md', '# 返品\n');
  const two = resolvePacked(root, '総合');
  assert.equal(two.r.status, 1);
  assert.ok(two.r.stderr.includes('2 件'), two.r.stderr);
});

// 業務の流れのページのファイルの名前が、業務の名前と違うプロジェクト(return.md と 条件の表/return.md)
for (const [label, table] of [['{業務}', '条件の表/{業務}.md'], ['業務の流れのページから決まる値', '条件の表/{流れ}.md']]) {
  test(`ファイルの名前が業務の名前と違っても、条件の表(パスの形は ${label})は業務のページに数えず、総合の条件の置き場に入る`, { skip: AJV_SKIP }, () => {
    const { root } = packedFolder(`別の名前-${label}`, (def) => {
      def['パスの中の値'].push({ 値: '{流れ}', 決まり方: '業務の流れのページから' });
      for (const rows of Object.values(def['資料との対応'])) for (const row of rows) for (const d of row['資料']) if (d['パス'] === '{業務}の業務フロー.md') d['パス'] = '{流れ}.md';
      def['資料との対応']['総合'][1]['資料'] = [{ 種類: '業務の資料', パス: table }];
    });
    const flow = path.join(root, '入力', '資料', '業務', '返品の業務フロー.md');
    fs.renameSync(flow, path.join(root, '入力', '資料', '業務', 'return.md'));
    put(root, '入力/資料/業務/条件の表/return.md', '# 返品\n\n| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 返金の方法 | 現金 | 店で返す | 返品の決まり |\n| 返金の方法 | 振込 | 後で振り込む | 返品の決まり |\n');
    put(root, '入力/資料/業務/条件の表/order.md', '# 受注\n');
    for (const phase of ['結合', '総合']) {
      const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
      put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: '入力/資料/業務/return.md', 行: 5 }] }] }]);
      const r = run(root, 'read-definition.mjs', dir, root, '入力/入力の定義.json', '返品', phase);
      assert.equal(r.status, 0, r.stderr + r.stdout);
      if (phase === '結合') continue;
      const places = read(path.join(dir, '置き場.json'))['確定した置き場'].filter((p) => p.情報 === '業務の結果を変える条件');
      assert.deepEqual([...new Set(places.map((p) => p.ファイル))], ['入力/資料/業務/条件の表/return.md']);
    }
  });
}

// 業務の流れのページと条件の表を置き換えた定義で、総合を読み、条件の置き場を返す
function readRenamed(name, { flowFile, flowPattern, tableFile, tablePattern, followPattern }) {
  const { root } = packedFolder(name, (def) => {
    def['パスの中の値'].push({ 値: '{流れ}', 決まり方: '業務の流れのページから' });
    for (const rows of Object.values(def['資料との対応'])) for (const row of rows) for (const d of row['資料']) if (d['パス'] === '{業務}の業務フロー.md') d['パス'] = flowPattern;
    def['資料との対応']['総合'][1]['資料'] = [{ 種類: '業務の資料', パス: tablePattern }];
    if (followPattern) def['資料との対応']['総合'][2]['資料'] = [{ 種類: '業務の資料', パス: followPattern }];
  });
  const base = path.join(root, '入力', '資料', '業務');
  fs.mkdirSync(path.dirname(path.join(base, flowFile)), { recursive: true });
  fs.renameSync(path.join(base, '返品の業務フロー.md'), path.join(base, flowFile));
  put(root, `入力/資料/業務/${tableFile}`, '# 返品\n\n| 条件 | 取る値 | その値で変わる業務の結果 | 根拠 |\n|---|---|---|---|\n| 返金の方法 | 現金 | 店で返す | 返品の決まり |\n| 返金の方法 | 振込 | 後で振り込む | 返品の決まり |\n');
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: `入力/資料/業務/${flowFile}`, 行: 5 }] }] }]);
  const r = run(root, 'read-definition.mjs', dir, root, '入力/入力の定義.json', '返品', '総合');
  const tables = () => [...new Set(read(path.join(dir, '置き場.json'))['確定した置き場'].filter((p) => p.情報 === '業務の結果を変える条件').map((p) => p.ファイル))];
  return { r, tables };
}

test('ほかの情報のパスに業務の名前で当たるファイルが無くても、条件の表は業務のページに数えない', { skip: AJV_SKIP }, () => {
  const { r, tables } = readRenamed('後続なし', { flowFile: '返品の業務フロー.md', flowPattern: '{業務}の業務フロー.md', tableFile: '返品の条件.md', tablePattern: '{業務}の条件.md', followPattern: '{業務}.md' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(tables(), ['入力/資料/業務/返品の条件.md']);
});

test('ページのパスの形から取り出した値を {業務} に当てて、条件の表を読む', { skip: AJV_SKIP }, () => {
  const { r, tables } = readRenamed('接尾あり', { flowFile: 'return_flow.md', flowPattern: '{流れ}_flow.md', tableFile: '条件の表/return.md', tablePattern: '条件の表/{業務}.md' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(tables(), ['入力/資料/業務/条件の表/return.md']);
});

for (const [flowFile, flowPattern] of [['returnの業務フロー.md', '{流れ}の業務フロー.md'], ['return/flow.md', '{流れ}/flow.md']]) {
  test(`業務のページが ${flowFile} のときも、パスの形から取り出した値で条件の表を読む`, { skip: AJV_SKIP }, () => {
    // パスの形をテストごとのフォルダの名前に使うので、名前に使えない記号を除く
    const { r, tables } = readRenamed(flowPattern.replace(/[{}\/]/g, ''), { flowFile, flowPattern, tableFile: '条件の表/return.md', tablePattern: '条件の表/{業務}.md' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(tables(), ['入力/資料/業務/条件の表/return.md']);
  });
}

test('業務の名前と同じ見出しの条件の表があるのに、読む表が決まらないときは止める', { skip: AJV_SKIP }, () => {
  const { r } = readRenamed('決まらない', { flowFile: 'return_flow.md', flowPattern: '{流れ}_flow.md', tableFile: '条件の表/henpin.md', tablePattern: '条件の表/{業務}.md' });
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stderr.includes('条件の表/henpin.md'), r.stderr);
});

test('ファイルの名前が業務の名前と違っても、ほかの情報から指された条件の表は業務のページに数える', { skip: AJV_SKIP }, () => {
  const { r } = readRenamed('両方から指す', { flowFile: 'return.md', flowPattern: '{流れ}.md', tableFile: '条件の表/return.md', tablePattern: '条件の表/{業務}.md', followPattern: '条件の表/return.md' });
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stderr.includes('2 件'), r.stderr);
});

const FOUR = ['業務の名前', '工程', 'この定義のファイル', '出力先のフォルダ'].map((情報) => ({ 情報, 必須: true }));

test('チャットで渡す情報が 4 つだけの定義は、知らせも外れも出ない', { skip: AJV_SKIP }, async () => {
  const { root, def } = packedFolder('四つ', (d) => { d['チャットで渡す情報'] = FOUR; });
  const { r } = resolvePacked(root, '結合');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout)['知らせ'].filter((x) => x.includes('知らない')), []);
  assert.deepEqual(await checkByManaging(root, def), []);
});

test('画面の項目と操作の名前と状態の値は、確定した置き場とシナリオの JSON に入り、読むファイルと読む範囲には入らない', { skip: AJV_SKIP }, async () => {
  const names = ['画面の項目と操作の名前', '状態の値'];
  const root = workFolder('テストケースで読む');
  put(root, '資料/設計/言葉/項目.md', '# 画面の項目\n\n- 登録ボタン\n');
  put(root, '資料/設計/言葉/状態.md', '# 状態の値\n\n- 承認済み\n');
  const def = structuredClone(example);
  def['資料との対応']['結合'].push({ 情報: names[0], 資料: [{ 種類: '詳細設計', パス: '言葉/項目.md' }] }, { 情報: names[1], 資料: [{ 種類: '詳細設計', パス: '言葉/状態.md' }] });
  put(root, '定義 (案).json', def);
  const { validate } = await import(pathToFileURL(managing).href);
  assert.deepEqual(validate(def, read(path.join(managingSkill, 'assets', '言葉の一覧.json')), root).errors, []);
  const { json } = produce(root, '受注', '出力');
  assert.deepEqual(json['確定した置き場'].filter((p) => names.includes(p.情報)).map((p) => p.ファイル), ['資料/設計/言葉/項目.md', '資料/設計/言葉/状態.md']);
  const scope = JSON.stringify(json['節']['読んだ範囲']['見出しの分け方']) + JSON.stringify(json['節']['読んだ範囲']['ファイル']);
  assert.ok(!scope.includes('言葉/'), scope);
  const missing = produce(workFolder('言葉の資料なし'), '受注', '出力').json;
  for (const name of names) assert.ok(JSON.stringify(missing['節']['足りない箇所']).includes(name), name);
});

test('入力の定義を管理するスキルが新しく作った定義を、読む部品が知らせも外れもなしで読む', { skip: AJV_SKIP }, async () => {
  const { createDefinition } = await import(pathToFileURL(managing).href);
  const { root, def: written } = packedFolder('新しく作る');
  const def = createDefinition(read(path.join(managingSkill, 'assets', '言葉の一覧.json')));
  def['資料のフォルダ'] = written['資料のフォルダ'];
  for (const [phase, rows] of Object.entries(def['資料との対応'])) rows[0]['資料'].push({ 種類: '業務の資料', パス: '{業務}の業務フロー.md' });
  put(root, '入力/入力の定義.json', def);
  for (const phase of ['結合', '総合']) {
    const { r } = resolvePacked(root, phase);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout)['知らせ'], []);
  }
});

test('業務のページのファイルの名前が業務の名前と違っても、{領域} と {業務} をページのパスから決め、結合と総合で 2 つの資料を読む', { skip: AJV_SKIP }, () => {
  const { root } = packedFolder('領域と別の名前', (def) => {
    def['パスの中の値'].push({ 値: '{領域}', 決まり方: '業務の流れのページから' });
    for (const rows of Object.values(def['資料との対応'])) for (const row of rows) {
      if (row['資料'].some((d) => d['パス'] === '{業務}の業務フロー.md')) row['資料'] = ['流れ', '手順'].map((dir) => ({ 種類: '業務の資料', パス: `${dir}/{領域}/{業務}.md` }));
    }
  });
  const base = path.join(root, '入力', '資料', '業務');
  fs.mkdirSync(path.join(base, '流れ', '販売'), { recursive: true });
  fs.renameSync(path.join(base, '返品の業務フロー.md'), path.join(base, '流れ', '販売', 'return.md'));
  put(root, '入力/資料/業務/手順/販売/return.md', '# 返品の手順\n\n## 手順\n\n- 担当者が返品の品を確かめる。\n');
  for (const phase of ['結合', '総合']) {
    const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
    put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: '入力/資料/業務/流れ/販売/return.md', 行: 5 }] }] }]);
    const r = run(root, 'read-definition.mjs', dir, root, '入力/入力の定義.json', '返品', phase);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const out = read(path.join(dir, '置き場.json'));
    const value = (name) => out['パスの中の値'].find((x) => x['値'] === name)['中身'];
    assert.deepEqual(value('{領域}'), ['販売']);
    assert.deepEqual(value('{業務}'), ['return', '返品']);
    const files = new Set(out['確定した置き場'].map((p) => p.ファイル));
    for (const file of ['入力/資料/業務/流れ/販売/return.md', '入力/資料/業務/手順/販売/return.md']) assert.ok(files.has(file), file);
    assert.deepEqual(out['見つからない資料'], []);
  }
});

test('条件の表と業務のページが同じパスの形でも、ファイルの名前が違う業務のページを除かない', { skip: AJV_SKIP }, () => {
  const { root } = packedFolder('同じ形', (def) => {
    def['パスの中の値'].push({ 値: '{領域}', 決まり方: '業務の流れのページから' });
    for (const rows of Object.values(def['資料との対応'])) for (const row of rows) for (const d of row['資料']) if (d['パス'] === '{業務}の業務フロー.md') d['パス'] = '流れ/{領域}/{業務}.md';
    def['資料との対応']['総合'][1]['資料'] = [{ 種類: '業務の資料', パス: '流れ/{領域}/{業務}.md' }];
  });
  const base = path.join(root, '入力', '資料', '業務');
  fs.mkdirSync(path.join(base, '流れ', '販売'), { recursive: true });
  fs.renameSync(path.join(base, '返品の業務フロー.md'), path.join(base, '流れ', '販売', 'return.md'));
  const dir = fs.mkdtempSync(path.join(root, 'tmp-'));
  put(dir, '値の選び.json', [{ 値: '{申請の種類}', 選び: [{ 中身: '通常', 使う: 'はい', 理由: '業務のページの行が、この扱いの承認を書いている', 根拠: [{ ファイル: '入力/資料/業務/流れ/販売/return.md', 行: 5 }] }] }]);
  const r = run(root, 'read-definition.mjs', dir, root, '入力/入力の定義.json', '返品', '総合');
  assert.equal(r.status, 0, r.stderr + r.stdout);
});
