#!/usr/bin/env node
// 目的: write-decisions.mjs が、--write なしでは何も書かず、--write のときだけプロジェクトの直下の最終の置き場に決定の記録(JSON)を直接書き(一時フォルダに作って写さず、書く一覧も作らない)、読み直せる記録にし、次の回は決定の番号と前の決定を保ち、選びを外した決定を消し、前の記録の決まった項目のほかの項目は残さず、既にある DESIGN.md の出典と規則の番号を引き継ぎ、値の選びを値の内容の番号で持ち、版の合わない選択では中止し、終了コードで新規と上書きと変更なしを分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-decisions.mjs、build-choices.mjs、choices.mjs、read-decisions.mjs、decision-record.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture, proposedSelection, readRuleDocuments, composeRules, saveProposed, valueNumber, partNumber, groupNumber } from '../make-sample.mjs';
import { appendApproval } from '../approval-record.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv, sha64 } from '../choices.mjs';
import { recordProblems } from '../decision-record.mjs';
import { parseRecord } from './記録を読み直す.mjs';
import { placeOfQuote } from '../write-decisions.mjs';
import { addSelectionIds } from '../read-decisions.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'write-decisions.mjs');
const checkArgs = (s) => [path.join(here, '..', '../../共通/scripts/shared', '書き出す.mjs'), '決まり/check-decision-record.sql', `記録:=${s.file}`, `結果:=${s.result}`, `一時:=${s.tmp}`];
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));
const RECORD = 'DESIGN.mdの決定の記録.json';
// 見本の画面の見た目の現状調査結果の、部品の内容の番号(部品の並びの順)とまとまりの内容の番号。
const FIXTURE_PARTS = [['btn'], ['btn', 'btn-small'], ['btn', 'order-only'], ['ext-only']].map((c) => partNumber('button', null, c));
const FIXTURE_GROUP = groupNumber(FIXTURE_PARTS);
const MAX = Object.fromEntries(['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'].map((k) => [k, 0]));
// 前の決定の記録として書く、形のファイルに合う全文(値と部品のほかの 9 個の項目は、最小の中身)。
const FULL = (parts) => ({ ...parts, プロジェクト: { name: '前の見本', description: '前の説明', 'Overview の文': [] }, 出典: [{ '文書の id': 'S1', 題名: 'DESIGN.mdの決定の記録', 場所: 'DESIGN.mdの決定の記録.json', version: 'なし', 状態: '決定の記録' }], '既にある DESIGN.md': { 形: 'なし', 出典: [], 規則の最大の番号: MAX, sha256: 'なし' }, ルールの文書のトークン: [], 規則: [], 消す規則: [], 入れなかった決まり: [], 雛形: null, 規則の番号の最大: MAX });

// 架空のプロジェクトと、読んだルールの文書 2 つ(docs/button.md、docs/color.md)を持つ一時フォルダを作る。
function setup(name, existingDesign = null) {
  const project = writeFixture(path.join(D, name, 'project'));
  fs.mkdirSync(path.join(project, 'docs'), { recursive: true });
  for (const f of ['button', 'color']) fs.copyFileSync(path.join(here, 'sample', `${f}.md`), path.join(project, 'docs', `${f}.md`));
  if (existingDesign) fs.writeFileSync(path.join(project, 'DESIGN.md'), existingDesign);
  const result = path.join(D, name, 'result');
  const tmp = path.join(D, name, 'tmp');
  fs.mkdirSync(result, { recursive: true });
  fs.mkdirSync(tmp, { recursive: true });
  assert.equal(readRuleDocuments(project, tmp), null);
  // flags に '--write' を渡すと、最終の置き場に書く。
  const run = (date, ...flags) => spawnSync(process.execPath, [script, project, result, tmp, date, ...flags], { encoding: 'utf8' });
  // 人が画面で選んだ答えの文を読むスクリプトが、選択と承認を残す代わりに、選択と承認を書く。
  const save = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(Array.isArray(sel['値']) ? addSelectionIds(sel) : sel)); appendApproval(result, sha64(fs.readFileSync(path.join(tmp, '決定の候補.json'))), sel['確かめの印'], '2026-01-01'); };
  const file = path.join(project, RECORD);
  const text = () => fs.readFileSync(file, 'utf8');
  const record = () => JSON.parse(text());
  const choose = () => { build(project, tmp, result); saveProposed(tmp, result, '2026-01-01'); assert.equal(composeRules(tmp, result), null); };
  return { project, result, tmp, run, save, file, text, record, choose };
}

test('--write なしでは何も書かず、--write のときだけ最終の置き場に直接書き、一時フォルダと結果のフォルダに決定の記録も書く一覧も作らない', { skip: AJV_SKIP }, () => {
  const s = setup('basic');
  s.choose();
  // フォルダの中の名前を、前後で比べられるように、名前の順に並べる
  const tmpBefore = fs.readdirSync(s.tmp).sort();
  const plan = s.run('2026-01-20');
  assert.equal(plan.status, 0, plan.stderr);
  assert.equal(fs.existsSync(s.file), false, '--write なしでは、決定の記録を書かない');
  assert.equal(JSON.parse(plan.stdout).書いた, false);
  const r = s.run('2026-01-20', '--write');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).書いた, true);
  assert.deepEqual(fs.readdirSync(s.result).sort(), ['承認の記録.json', '決定の選択.html', '決定の選択.json']);
  assert.deepEqual(fs.readdirSync(s.tmp).sort(), [...tmpBefore, '決定の記録の組み立て.json'].sort(), '一時フォルダに増えるのは、書く前に形を確かめる組み立てた全文だけ');
  const rec = parseRecord(s.text());
  assert.deepEqual(recordProblems(s.text()), []);
  assert.equal(s.text(), `${JSON.stringify(s.record(), null, 2)}\n`);
  assert.deepEqual(rec.values.map((v) => [v.id, v.role, v.token, v.value, v.valueNumber, v.count]), [['D1', '主の色', 'colors.primary', '#1A5FB4', valueNumber('色', '#1A5FB4'), 3], ['D2', '主の色の上の文字の色', 'colors.on-primary', '#FFFFFF', valueNumber('色', '#FFFFFF'), 2]]);
  assert.deepEqual(rec.parts.map((p) => [p.id, p.groupNumber, p.builds.map((b) => `${b.kind}:${b.build}:${b.number}`)]), [['D3', FIXTURE_GROUP, ['基本:button.btn', '変種:button.btn.btn-small', '変種:button.btn.order-only', '変種:button.ext-only'].map((x, i) => `${x}:${FIXTURE_PARTS[i]}`)]]);
  // 規則の文は、人が読む通し番号を持たない。
  assert.equal(rec.rules.find((x) => x.origin === '部品の決定 D3').quote, 'D3: button の部品');
  assert.match(rec.rules.find((x) => x.origin === '部品の決定 D3').text, /^button の部品は、対象を `button\.btn`、/);
  assert.doesNotMatch(s.text(), /G00\d|C00\d|V00\d/);
  assert.deepEqual(rec.values[0].evidence, { file: 'css/main.css', line: 2, quote: '.btn{background:#1A5FB4;color:#FFFFFF;padding:8px}' });
  assert.deepEqual(rec.rules.map((x) => `${x.prefix}-${x.number}`), ['Colors-1', 'Layout-1', 'Layout-2', 'Layout-3', 'Components-1', 'Components-2']);
  assert.deepEqual(rec.sources.map((x) => [x.id, x.state]), [['S1', '新規'], ['S2', '新規'], ['S3', '決定の記録']]);
  assert.deepEqual(rec.tokens.map((x) => [x.name, x.value, x.source]), [['colors.text', '#1A1A1C', 'S2']]);
  assert.deepEqual(rec.project.overview.map((x) => x.source), ['S1']);
  // 規則の出典は、文書の id、行、文そのものを持つ。
  const color = s.record().規則.find((x) => x.見出し === 'Colors-01');
  assert.equal(color.出典['文書の id'], 'S2');
  assert.ok(Number.isInteger(color.出典.行));
  assert.match(color.出典.文, /Ink-900/);
  // 書いたあとの確かめ(step 6-4)を通る。
  const checked = spawnSync(process.execPath, checkArgs(s), { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
});

test('規則か入れなかった決まりに振り分けた文が記録から欠けると、書いたあとの確かめが終了コード 1 で挙げる', { skip: AJV_SKIP }, () => {
  const s = setup('missing');
  s.choose();
  assert.equal(s.run('2026-01-20', '--write').status, 0);
  const j = s.record();
  j.規則 = j.規則.filter((x) => x.見出し !== 'Colors-01');
  fs.writeFileSync(s.file, `${JSON.stringify(j, null, 2)}\n`);
  const r = spawnSync(process.execPath, checkArgs(s), { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(JSON.parse(r.stdout).uncovered.join(), /規則か入れなかった決まりに振り分けたのに、記録の文にない/);
});

test('次の回は、決定の番号と前の決定を保ち、選びを外した決定を消し、前の記録の 11 個の項目のほかの項目は残さず、終了コードで変更なしと上書きを分ける', { skip: AJV_SKIP }, () => {
  const s = setup('again');
  s.choose();
  assert.equal(s.run('2026-01-20', '--write').status, 0);
  const first = s.text();
  s.choose();
  const same = s.run('2026-02-01', '--write');
  assert.equal(same.status, 3, same.stderr);
  assert.equal(s.text(), first, '中身が同じときは、書き換えない');

  const sel = proposedSelection(s.tmp);
  // 値の選びは、値の内容の番号で持つ。
  sel['値'] = [{ 値の使いみちのキー: 'colors.border', 値の内容の番号: valueNumber('色', '#000000') }];
  s.save(sel);
  const plan = s.run('2026-02-01');
  assert.equal(plan.status, 4, plan.stderr);
  assert.deepEqual(JSON.parse(plan.stdout).上書きするパス, [s.file]);
  const r = s.run('2026-02-01', '--write');
  assert.equal(r.status, 0, r.stderr);
  const rec = parseRecord(s.text());
  assert.deepEqual(rec.values.map((v) => [v.id, v.token, v.value, v.valueNumber]), [['D4', 'colors.border', '#000000', valueNumber('色', '#000000')]]);
  assert.deepEqual(Object.keys(JSON.parse(s.text())), ['値', '部品', 'プロジェクト', '出典', '既にある DESIGN.md', 'ルールの文書のトークン', '規則', '消す規則', '入れなかった決まり', '雛形', '規則の番号の最大'], '決まった 11 個の項目だけを持つ');
  assert.deepEqual(recordProblems(s.text()), []);

  fs.writeFileSync(path.join(s.result, '決定の選択.json'), JSON.stringify({ ...sel, 版: 'a'.repeat(64) }));
  const old = s.run('2026-02-02', '--write');
  assert.equal(old.status, 1);
  assert.ok(old.stderr.includes('ユーザーが次にすること: 決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す'), old.stderr);
  assert.doesNotMatch(old.stderr, /step\s*\d/);
  assert.equal(s.text(), `${JSON.stringify(JSON.parse(s.text()), null, 2)}\n`, '中止のときは、決定の記録を書き換えない');
});

test('値の選びが、形に合わないときと、画面の見た目の現状調査結果にない値の内容の番号と、候補にない値の組のときは、終了コード 1 で、決定の記録を書かない', { skip: AJV_SKIP }, () => {
  const s = setup('ids');
  s.choose();
  const n1 = valueNumber('色', '#1A5FB4');
  const n2 = valueNumber('色', '#FFFFFF');
  for (const bad of ['1', [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: 'v-ffffffffffffffff' }], [{ 値の使いみちのキー: 'colors.primary', 値の内容の番号: n1 }, { 値の使いみちのキー: 'colors.primary', 値の内容の番号: n2 }]]) {
    const sel = proposedSelection(s.tmp);
    sel['値'] = bad;
    s.save(sel);
    const r = s.run('2026-01-20', '--write');
    assert.equal(r.status, 1, JSON.stringify(bad));
    assert.equal(fs.existsSync(s.file), false);
  }
});

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('既にある DESIGN.md の出典と規則の番号を引き継ぎ、版が変わった出典の消えた決まりの規則を消す規則に入れ、作り直さない出典は決まりを取り出さない', { skip: AJV_SKIP }, () => {
  const here2 = path.join(D, 'exist', 'project', 'docs');
  fs.mkdirSync(here2, { recursive: true });
  const buttonSha = sha(path.join(here, 'sample', 'button.md'));
  const design = [
    '---', 'version: alpha', 'name: 見本の店', 'description: 見本の説明', 'colors:', '  primary: "#1A5FB4"', '---', '', '# 見本の店 のデザインの決まり', '',
    '## Colors', '',
    '### Colors-01: 本文の文字の色は `colors.text` とする', '- 出典: S1 「本文の文字の色は、Ink-900 を使用すること。」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `a`', '- 違反の例: `b`', '',
    '### Colors-02: 昔の規則', '- 出典: S1 「昔の文。」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `a`', '- 違反の例: `b`', '',
    '## Components', '',
    '### Components-04: button の部品のうち、クラス `btn` をすべて持つ要素は、`button.btn`(基本) のどれかの作りにする', '- 出典: S3 「D9: button の部品」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `a`', '- 違反の例: `b`', '',
    '## Sources', '',
    '- S1: 色(場所: docs/color.md、version: 0000)', `- S2: ボタン(場所: docs/button.md、version: ${buttonSha})`, '- S3: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.json、version: 1111)', '',
  ].join('\n');
  const s = setup('exist', design);
  // 前の記録の部品の決定 D9 は、まとまりの番号が前の画面のもので、作りの部品の内容の番号で、今のまとまりと結び付く。
  const part = { 決定の番号: 'D9', タグ: 'button', まとまりの内容の番号: 'g-eeeeeeeeeeeeeeee', 作り: [{ 作りの名前: 'button.btn', タグ: 'button', 種類の属性: null, クラス: ['btn'], 区分: '基本', 別のまとまりに移った: false, 部品の内容の番号: FIXTURE_PARTS[0] }], 根拠: { ファイル: 'src/order.html', 行: 1, 引用: 'x' }, 決めた日: '2026-01-10' };
  fs.writeFileSync(s.file, JSON.stringify(FULL({ 値: [], 部品: [part] })));
  s.choose();
  const r = s.run('2026-03-01', '--write');
  assert.equal(r.status, 0, r.stderr);
  const rec = parseRecord(s.text());
  assert.deepEqual(recordProblems(s.text()), []);
  assert.equal(rec.existing.form, 'front matter のトークンの形');
  assert.deepEqual(rec.existing.sources.map((x) => x.id), ['S1', 'S2', 'S3']);
  assert.deepEqual(rec.sources.map((x) => [x.id, x.location, x.state]), [['S2', 'docs/button.md', '作り直さない'], ['S1', 'docs/color.md', '版更新'], ['S3', 'DESIGN.mdの決定の記録.json', '決定の記録']]);
  // 色の規則は、同じ出典と同じ文の規則の番号 01 を保ち、文が新しい版にない規則 02 は消す。作り直さないボタンの文書の規則は取り出さない。
  assert.deepEqual(rec.rules.map((x) => [`${x.prefix}-${String(x.number).padStart(2, '0')}`, x.origin]), [['Colors-01', '既にある規則 Colors-01'], ['Components-04', '部品の決定 D9']]);
  assert.deepEqual(rec.removed, ['Colors-02']);
  assert.equal(rec.max.Colors, 2);
  assert.equal(rec.max.Components, 4);
  assert.equal(rec.project.name, '見本の店');
  assert.equal(rec.project.description, '見本の説明');
  // 前の決定の番号を保ち、まとまりの内容の番号は今のまとまりの番号にし、作りが変わった決定の根拠は、今の基本の作りの出現にする。
  assert.deepEqual([rec.parts[0].id, rec.parts[0].groupNumber], ['D9', FIXTURE_GROUP]);
  assert.deepEqual(rec.parts[0].evidence, { file: 'src/order.html', line: 1, quote: '<button class="btn">送信</button>' });
});

test('引数の数が違うときは終了コード 2、選択がないときも中止の 2 行、読めない前の記録も終了コード 2 で書き換えない', { skip: AJV_SKIP }, () => {
  const r = spawnSync(process.execPath, [script, D], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  const s = setup('noselect');
  s.choose();
  fs.rmSync(path.join(s.result, '決定の選択.json'));
  const none = s.run('2026-01-20', '--write');
  assert.equal(none.status, 2);
  assert.match(none.stderr, /ユーザーが次にすること: 決定の記録を作るスキルをもう一度依頼して/);
  assert.doesNotMatch(none.stderr, /で選び直|step\s*\d/);
  const b = setup('broken');
  b.choose();
  fs.writeFileSync(b.file, '{ 壊れた記録');
  const broken = b.run('2026-01-20', '--write');
  assert.equal(broken.status, 2);
  assert.match(broken.stderr, /既にある決定の記録 .* が読めない.*読めない/);
  assert.equal(fs.readFileSync(b.file, 'utf8'), '{ 壊れた記録');
});

test('雛形を使うルールの文書は、規則を持たず、項目「雛形」と出典の状態「雛形を使う」を書き、作り直さないときは状態を保つ', { skip: AJV_SKIP }, () => {
  const s = setup('template');
  const T = { 場所: '/x/sample-ds-20260101', 種類: 'ZIP を展開したフォルダ', 雛形: '使う', 題名: '見本のデザインシステム', 出典の場所: 'https://example.com/ds/sample-ds-20260101.zip', version: 'a'.repeat(64), 状態: '雛形を使う' };
  fs.writeFileSync(path.join(s.tmp, 'source-3.json'), JSON.stringify({ 番号: 3, ...T }));
  s.choose();
  assert.equal(s.run('2026-04-01', '--write').status, 0);
  let rec = parseRecord(s.text());
  assert.deepEqual(recordProblems(s.text()), []);
  assert.deepEqual(rec.sources.map((x) => [x.id, x.state]), [['S1', '新規'], ['S2', '新規'], ['S3', '雛形を使う'], ['S4', '決定の記録']]);
  assert.deepEqual(rec.template, { state: '使う', source: 'S3', location: T.出典の場所, version: T.version });
  fs.writeFileSync(path.join(s.tmp, 'source-3.json'), JSON.stringify({ 番号: 3, ...T, 雛形: '作り直さない', 状態: '作り直さない' }));
  assert.equal(s.run('2026-04-01', '--write').status, 0);
  rec = parseRecord(s.text());
  assert.equal(rec.template.state, '作り直さない');
  assert.equal(rec.sources[2].state, '作り直さない');
});

test('同じ強さの語の文が 2 つのルールの文書にあるときも、行ごとに 1 か所に入って、組み立てられる', { skip: AJV_SKIP }, () => {
  const s = setup('dup');
  // 文書 2 の文を、文書 1 と同じ強さの語を持つ文にする。重複の文は前の文の振り分けと値を写すので、値は書かない。
  const sentence = '主ボタンは、原則として 1 画面に 1 つとします。';
  fs.writeFileSync(path.join(s.project, 'docs', 'color.md'), `# 色\n\n${sentence}\n`);
  assert.equal(readRuleDocuments(s.project, s.tmp, ['button', 'color'], { color: { 規則: [], トークンの定義: [], 'Overview の文': [] } }), null);
  s.choose();
  const r = s.run('2026-05-01', '--write');
  assert.equal(r.status, 0, r.stderr);
  const rec = parseRecord(s.text());
  assert.deepEqual(recordProblems(s.text()), []);
  const found = [...rec.rules.flatMap((x) => [x, ...x.rejected]), ...rec.excluded].filter((x) => x.quote === sentence);
  assert.equal(found.length, 2);
  assert.notEqual(found[0].source, found[1].source);
});

test('ルールの文書の front matter のトークンは、実行者が挙げなくても、すべて項目「ルールの文書のトークン」に書く', { skip: AJV_SKIP }, () => {
  const s = setup('front');
  fs.writeFileSync(path.join(s.project, 'docs', 'color.md'), '---\nname: 色\ncolors:\n  surface: "#102030"\n  light:\n    ink: "#111111"\ntypography:\n  body-md:\n    fontSize: 16px\n---\n# 色\n\n本文の文字の色は、Ink-900 を使用すること。\n\nInk-900 は #1A1A1C です。\n');
  assert.equal(readRuleDocuments(s.project, s.tmp), null);
  s.choose();
  assert.equal(s.run('2026-05-02', '--write').status, 0);
  const rec = parseRecord(s.text());
  assert.deepEqual(recordProblems(s.text()), []);
  const by = Object.fromEntries(rec.tokens.map((t) => [t.name, t]));
  assert.equal(by['colors.surface'].value, '#102030');
  assert.equal(by['colors.surface'].quote, 'surface: "#102030"');
  assert.equal(by['colors.light.ink'].value, '#111111');
  assert.equal(by['typography.body-md.fontSize'].value, '16px');
  // 実行者が挙げたトークンは、重ねて書かない。
  assert.equal(rec.tokens.filter((t) => t.name === 'colors.text').length, 1);
});

test('強さの語を持つ見出しは、決まりでない文(目次・案内)になって画面に出ず、記録にも入らず、下の文の節は見出しの語で決まる', { skip: AJV_SKIP }, () => {
  const s = setup('heading');
  fs.writeFileSync(path.join(s.project, 'docs', 'color.md'), '# 色\n\n## 色の禁止事項\n\nInk-900 を使用すること。\n\nInk-900 は #1A1A1C です。\n');
  const value = JSON.parse(fs.readFileSync(path.join(here, 'sample', 'values-2.json'), 'utf8'));
  value.規則[0].番号 = 2;
  assert.equal(readRuleDocuments(s.project, s.tmp, ['button', 'color'], { color: value }), null);
  const classes = JSON.parse(fs.readFileSync(path.join(s.tmp, '振り分け-2.json'), 'utf8')).文;
  assert.deepEqual(classes.slice(0, 2).map((c) => [c.text, c.案, c.順]), [['色の禁止事項', '決まりでない: 目次・案内', 0], ['Ink-900 を使用すること。', '規則: Colors', 5]]);
  s.choose();
  assert.doesNotMatch(fs.readFileSync(path.join(s.result, '決定の選択.html'), 'utf8'), /<br>色の禁止事項<br>/);
  const r = s.run('2026-05-03', '--write');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!s.record().規則.some((x) => x.出典.文 === '色の禁止事項'), '見出しは規則の出典にならない(後ろの文の決まりの対象には入る)');
  const checked = spawnSync(process.execPath, checkArgs(s), { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
});

test('種類の属性を持つ部品は、作りの名前に [type=値] を持ち、記録の作りに種類の属性とクラスを別の項目で持つ', { skip: AJV_SKIP }, () => {
  const s = setup('attr');
  const invPath = path.join(s.project, 'design-inventory-results', '2026-01-10-0900', '画面の見た目の現状調査結果.json');
  const inv = JSON.parse(fs.readFileSync(invPath, 'utf8'));
  inv.部品[1].種類の属性 = 'submit';
  inv.部品[1].内容の番号 = partNumber('button', 'submit', inv.部品[1].クラス);
  inv.部品のまとまり[0].内容の番号 = groupNumber(inv.部品.map((p) => p.内容の番号));
  fs.writeFileSync(invPath, JSON.stringify(inv, null, 2));
  s.choose();
  assert.equal(s.run('2026-06-01', '--write').status, 0);
  const rec = s.record();
  const builds = rec.部品[0].作り;
  assert.deepEqual(builds.map((b) => b.作りの名前), ['button.btn', 'button[type=submit].btn.btn-small', 'button.btn.order-only', 'button.ext-only']);
  assert.deepEqual(builds.map((b) => b.種類の属性), [null, 'submit', null, null]);
  assert.deepEqual(builds[1].クラス, ['btn', 'btn-small']);
  assert.match(rec.規則.find((x) => x.番号の由来 === '部品の決定 D3').規則の文, /button\[type=submit\]\.btn\.btn-small/);
  assert.deepEqual(recordProblems(s.text()), []);
});

test('変わらない決定の根拠は、画面のファイルのその行に引用がないときだけ、今の出現から作り直し、決定の番号と決めた日は保つ', { skip: AJV_SKIP }, () => {
  const s = setup('evidence');
  s.choose();
  assert.equal(s.run('2026-01-20', '--write').status, 0);
  const first = s.record();
  // 前の根拠の行だけが古い記録にする(引用は今のファイルの別の行にある)。
  const stale = structuredClone(first);
  stale.値[0].根拠.行 = 1;
  stale.部品[0].根拠.行 = 5;
  fs.writeFileSync(s.file, JSON.stringify(stale, null, 2) + '\n');
  s.choose();
  const r = s.run('2026-02-01', '--write');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([s.record().値, s.record().部品], [first.値, first.部品]);
});

test('前の決定の記録が先頭に BOM を持つときは、--write があってもなくても終了コード 2 で止まり、前の記録を 1 バイトも変えない', { skip: AJV_SKIP }, () => {
  const s = setup('bom');
  s.choose();
  assert.equal(s.run('2026-01-20', '--write').status, 0);
  const before = Buffer.from(`\uFEFF${s.text()}`);
  fs.writeFileSync(s.file, before);
  for (const flags of [[], ['--write']]) {
    const r = s.run('2026-02-01', ...flags);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /^理由: 既にある決定の記録 .* が読めない\(確かめる JSON /);
    assert.ok(fs.readFileSync(s.file).equals(before), '前の記録が変わった');
  }
});

test('今の選択の承認が承認の記録にないときは、聞き直すための終了コード 5 で止まり、決定の記録を書かない', { skip: AJV_SKIP }, () => {
  const s = setup('unapproved');
  s.choose();
  fs.rmSync(path.join(s.result, '承認の記録.json'));
  for (const flags of [[], ['--write']]) {
    const r = s.run('2026-01-20', ...flags);
    assert.equal(r.status, 5, r.stderr);
    assert.match(r.stderr, /^理由: 承認の記録に、今の決定の候補.*の承認がない。\nユーザーが次にすること: .*決定の選択\.html で選び直して/);
  }
  assert.equal(fs.existsSync(s.file), false);
});

test('引用が始まる行を、1 行に収まる引用と、2 行以上にまたがる引用で決め、本文にない引用は null にする', () => {
  const doc = { texts: [{ file: '/d/a.md', text: '# 題\n\n始めの文は、\r\n次の行に続く。\n終わりの文。\n' }] };
  assert.deepEqual(placeOfQuote(doc, '終わりの文。'), { file: '', line: 5 });
  assert.deepEqual(placeOfQuote(doc, '始めの文は、次の行に続く。'), { file: '', line: 3 });
  assert.deepEqual(placeOfQuote(doc, 'ない文。'), { file: '', line: null });
});
