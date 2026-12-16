#!/usr/bin/env node
// 目的: write-decisions.mjs が、決定の記録を一時フォルダに書き(結果のフォルダには書かない)、読み直せる記録にし、次の回は D 番号と前の行を保ち、選びを外した決定を消し、前の記録の決まった形の章は引き継がず、既にある DESIGN.md の出典と規則の番号を引き継ぎ、版の合わない選択では中止し、終了コードで新規と上書きと変更なしを分けることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の write-decisions.mjs、build-choices.mjs、choices.mjs、read-decisions.mjs、decision-record.mjs、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFixture, proposedSelection, readRuleDocuments, composeRules } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv } from '../choices.mjs';
import { parseDecisions } from '../read-decisions.mjs';
import { parseRecord, recordProblems } from '../decision-record.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'write-decisions.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'write-decisions-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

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
  const run = (date) => spawnSync(process.execPath, [script, project, result, tmp, date], { encoding: 'utf8' });
  const save = (sel) => { sel['確かめの印'] = fnv(canonical(sel)); fs.writeFileSync(path.join(result, '決定の選択.json'), JSON.stringify(sel)); };
  const record = () => fs.readFileSync(path.join(tmp, 'DESIGN.mdの決定の記録.md'), 'utf8');
  const choose = () => { build(project, tmp, result); save(proposedSelection(tmp)); assert.equal(composeRules(tmp, result), null); };
  return { project, result, tmp, run, save, record, choose };
}

test('決定の記録を一時フォルダに書き、結果のフォルダには書かず、読み直せて、書く一覧を作る', () => {
  const s = setup('basic');
  s.choose();
  const r = s.run('2026-01-20');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(s.result).sort(), ['決定の選択.html', '決定の選択.json']);
  const rec = parseRecord(s.record());
  assert.deepEqual(recordProblems(rec), []);
  assert.deepEqual(rec.values.map((v) => [v.id, v.role, v.token, v.value, v.count]), [['D1', '主の色', 'colors.primary', '#1A5FB4', 3], ['D2', '主の色の上の文字の色', 'colors.on-primary', '#FFFFFF', 2]]);
  assert.deepEqual(rec.parts.map((p) => [p.id, p.group, p.builds.map((b) => `${b.kind}:${b.build}`)]), [['D3', 'G001', ['基本:button.btn', '変種:button.btn.btn-small', '変種:button.btn.order-only', '変種:button.ext-only']]]);
  assert.match(rec.values[0].evidence, /^css\/main\.css:2 /);
  assert.deepEqual(rec.rules.map((x) => `${x.prefix}-${x.number}`), ['Colors-1', 'Components-1', 'Components-2']);
  assert.deepEqual(rec.sources.map((x) => [x.id, x.state]), [['S1', '新規'], ['S2', '新規'], ['S3', '決定の記録']]);
  assert.deepEqual(rec.tokens.map((x) => [x.name, x.value, x.source]), [['colors.text', '#1A1A1C', 'S2']]);
  assert.deepEqual(rec.project.overview.map((x) => x.source), ['S1']);
  const list = JSON.parse(fs.readFileSync(path.join(s.tmp, '書く一覧.json'), 'utf8'));
  assert.deepEqual(list.書く一覧.map((x) => x.書くパス), [path.join(s.project, 'DESIGN.mdの決定の記録.md')]);
  assert.deepEqual(list.上書きするパス, []);
});

test('次の回は、D 番号と前の行を保ち、選びを外した決定を消し、前の記録の決まった形の章は作り直して決まった形でない章は後ろに残し、終了コードで変更なしと上書きを分ける', () => {
  const s = setup('again');
  s.choose();
  assert.equal(s.run('2026-01-20').status, 0);
  const keep = () => fs.writeFileSync(path.join(s.project, 'DESIGN.mdの決定の記録.md'), s.record());
  keep();
  const first = s.record();
  s.choose();
  const same = s.run('2026-02-01');
  assert.equal(same.status, 4, same.stderr);
  assert.equal(s.record(), first);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.tmp, '書く一覧.json'), 'utf8')).書く一覧, []);

  // 前の記録に、決まった形でない章(メモ)があるときは、決まった形の章の後ろに、そのまま残る。
  fs.writeFileSync(path.join(s.project, 'DESIGN.mdの決定の記録.md'), `${first}\n## メモ\n\n残す文\n`);
  const sel = proposedSelection(s.tmp);
  sel['値'] = { 'colors.border': '1' };
  s.save(sel);
  const r = s.run('2026-02-01');
  assert.equal(r.status, 3, r.stderr);
  assert.deepEqual(parseDecisions(s.record()).values.map((v) => [v.id, v.token, v.value]), [['D4', 'colors.border', '#000000']]);
  assert.match(s.record(), /\n## メモ\n\n残す文\n$/);
  assert.deepEqual(parseRecord(s.record()).extra, ['メモ']);
  assert.deepEqual(recordProblems(parseRecord(s.record())), []);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.tmp, '書く一覧.json'), 'utf8')).上書きするパス, [path.join(s.project, 'DESIGN.mdの決定の記録.md')]);

  fs.writeFileSync(path.join(s.result, '決定の選択.json'), JSON.stringify({ ...sel, 版: 'x' }));
  const old = s.run('2026-02-02');
  assert.equal(old.status, 1);
  assert.ok(old.stderr.includes(`ユーザーが次にすること: ${path.join(s.result, '決定の選択.html')} で選び直して、もう一度保存する`), old.stderr);
  assert.doesNotMatch(old.stderr, /step\s*\d/);
});

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('既にある DESIGN.md の出典と規則の番号を引き継ぎ、版が変わった出典の消えた決まりの規則を消す規則に入れ、作り直さない出典は決まりを取り出さない', () => {
  const here2 = path.join(D, 'exist', 'project', 'docs');
  fs.mkdirSync(here2, { recursive: true });
  const buttonSha = sha(path.join(here, 'sample', 'button.md'));
  const design = [
    '---', 'version: alpha', 'name: 見本の店', 'description: 見本の説明', 'colors:', '  primary: "#1A5FB4"', '---', '', '# 見本の店 のデザインの決まり', '',
    '## Colors', '',
    '### Colors-01: 本文の文字の色は `colors.text` とする', '- 出典: S1 「本文の文字の色は、Sumi-900 を使用すること。」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `a`', '- 違反の例: `b`', '',
    '### Colors-02: 昔の規則', '- 出典: S1 「昔の文。」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `a`', '- 違反の例: `b`', '',
    '## Components', '',
    '### Components-04: button の部品 G001 は、`button.btn` のどれかの作りにする', '- 出典: S3 「D9: button の部品 G001」', '- 重さ: 直す', '- 確かめる場所: コード', '- 合格の例: `a`', '- 違反の例: `b`', '',
    '## Sources', '',
    '- S1: 色(場所: docs/color.md、version: 0000)', `- S2: ボタン(場所: docs/button.md、version: ${buttonSha})`, '- S3: DESIGN.mdの決定の記録(場所: DESIGN.mdの決定の記録.md、version: 1111)', '',
  ].join('\n');
  const s = setup('exist', design);
  // 前の記録の部品の決定 D9 が、まとまりの番号 G001 を保つ。
  fs.writeFileSync(path.join(s.project, 'DESIGN.mdの決定の記録.md'), '## 部品\n\n- D9: button の部品 G001は、`button.btn`(基本) のどれかの作りにしなければならない(画面専用: なし、使わない: なし)。根拠: src/order.html:1。決めた日: 2026-01-10。\n');
  s.choose();
  const r = s.run('2026-03-01');
  assert.equal(r.status, 3, r.stderr);
  const rec = parseRecord(s.record());
  assert.deepEqual(recordProblems(rec), []);
  assert.equal(rec.existing.form, 'front matter のトークンの形');
  assert.deepEqual(rec.existing.sources.map((x) => x.id), ['S1', 'S2', 'S3']);
  assert.deepEqual(rec.sources.map((x) => [x.id, x.location, x.state]), [['S2', 'docs/button.md', '作り直さない'], ['S1', 'docs/color.md', '版更新'], ['S3', 'DESIGN.mdの決定の記録.md', '決定の記録']]);
  // 色の規則は、同じ出典と同じ引用の規則の番号 01 を保ち、引用が新しい版にない規則 02 は消す。作り直さないボタンの文書の規則は取り出さない。
  assert.deepEqual(rec.rules.map((x) => [`${x.prefix}-${String(x.number).padStart(2, '0')}`, x.origin]), [['Colors-01', '既にある規則 Colors-01'], ['Components-04', '部品の決定 D9']]);
  assert.deepEqual(rec.removed, ['Colors-02']);
  assert.equal(rec.max.Colors, 2);
  assert.equal(rec.max.Components, 4);
  assert.equal(rec.project.name, '見本の店');
  assert.equal(rec.project.description, '見本の説明');
});

test('引数の数が違うときは終了コード 2、選択がないときも中止の 2 行', () => {
  const r = spawnSync(process.execPath, [script, D], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/);
  const s = setup('noselect');
  s.choose();
  fs.rmSync(path.join(s.result, '決定の選択.json'));
  const none = s.run('2026-01-20');
  assert.equal(none.status, 2);
  assert.match(none.stderr, /ユーザーが次にすること: 決定の記録を作るスキルをもう一度依頼して/);
  assert.doesNotMatch(none.stderr, /で選び直|step\s*\d/);
});

test('雛形を使うルールの文書は、規則を持たず、章「雛形」と出典の状態「雛形を使う」を書き、作り直さないときは状態を保つ', () => {
  const s = setup('template');
  const T = { 場所: '/x/dads-markdown-20261127', 種類: 'ZIP を展開したフォルダ', 雛形: '使う', 題名: 'デジタル庁デザインシステム', 出典の場所: 'https://design.digital.go.jp/dads/dads-markdown-20261127.zip', version: 'a615792d1ddcf0f27e21e0a744e92436329f41db8ecf1c5d47365fb5b58d01f9', 状態: '雛形を使う' };
  fs.writeFileSync(path.join(s.tmp, 'source-3.json'), JSON.stringify({ 番号: 3, ...T }));
  s.choose();
  assert.equal(s.run('2026-04-01').status, 0);
  let rec = parseRecord(s.record());
  assert.deepEqual(recordProblems(rec), []);
  assert.deepEqual(rec.sources.map((x) => [x.id, x.state]), [['S1', '新規'], ['S2', '新規'], ['S3', '雛形を使う'], ['S4', '決定の記録']]);
  assert.deepEqual(rec.template, { state: '使う', source: 'S3', location: T.出典の場所, version: T.version });
  fs.writeFileSync(path.join(s.tmp, 'source-3.json'), JSON.stringify({ 番号: 3, ...T, 雛形: '作り直さない', 状態: '作り直さない' }));
  assert.equal(s.run('2026-04-01').status, 0);
  rec = parseRecord(s.record());
  assert.equal(rec.template.state, '作り直さない');
  assert.equal(rec.sources[2].state, '作り直さない');
});

test('同じ強さの語の文が 2 つのルールの文書にあるときも、文の数と同じ回数の引用で、組み立てられる', () => {
  const s = setup('dup');
  // 文書 2 の文を、文書 1 と同じ強さの語を持つ文にする。重複の文は前の文の振り分けと値を写すので、値は書かない。
  const sentence = '塗りボタンは、原則として 1 画面に 1 つとします。';
  fs.writeFileSync(path.join(s.project, 'docs', 'color.md'), `# 色\n\n${sentence}\n`);
  assert.equal(readRuleDocuments(s.project, s.tmp, ['button', 'color'], { color: { 規則: [], トークンの定義: [], 'Overview の文': [] } }), null);
  s.choose();
  const r = s.run('2026-05-01');
  assert.equal(r.status, 0, r.stderr);
  const rec = parseRecord(s.record());
  assert.deepEqual(recordProblems(rec), []);
  assert.equal(rec.sentences.filter((x) => x.quote === sentence).length, 2);
});

test('ルールの文書の front matter のトークンは、実行者が挙げなくても、すべて章「ルールの文書のトークン」に書く', () => {
  const s = setup('front');
  fs.writeFileSync(path.join(s.project, 'docs', 'color.md'), '---\nname: 色\ncolors:\n  surface: "#102030"\n  light:\n    ink: "#111111"\ntypography:\n  body-md:\n    fontSize: 16px\n---\n# 色\n\n本文の文字の色は、Sumi-900 を使用すること。\n\nSumi-900 は #1A1A1C です。\n');
  assert.equal(readRuleDocuments(s.project, s.tmp), null);
  s.choose();
  assert.equal(s.run('2026-05-02').status, 0);
  const rec = parseRecord(s.record());
  assert.deepEqual(recordProblems(rec), []);
  const by = Object.fromEntries(rec.tokens.map((t) => [t.name, t]));
  assert.equal(by['colors.surface'].value, '#102030');
  assert.equal(by['colors.surface'].quote, 'surface: "#102030"');
  assert.equal(by['colors.light.ink'].value, '#111111');
  assert.equal(by['typography.body-md.fontSize'].value, '16px');
  // 実行者が挙げたトークンは、重ねて書かない。
  assert.equal(rec.tokens.filter((t) => t.name === 'colors.text').length, 1);
});

test('強さの語を持つ見出しは、決まりでない文(目次・案内)になって画面に出ず、引用にも要らず、下の文の節は見出しの語で決まる', () => {
  const s = setup('heading');
  fs.writeFileSync(path.join(s.project, 'docs', 'color.md'), '# 色\n\n## 色の禁止事項\n\nSumi-900 を使用すること。\n\nSumi-900 は #1A1A1C です。\n');
  const value = JSON.parse(fs.readFileSync(path.join(here, 'sample', 'values-2.json'), 'utf8'));
  value.規則[0].番号 = 2;
  assert.equal(readRuleDocuments(s.project, s.tmp, ['button', 'color'], { color: value }), null);
  const classes = JSON.parse(fs.readFileSync(path.join(s.tmp, '振り分け-2.json'), 'utf8')).文;
  assert.deepEqual(classes.slice(0, 2).map((c) => [c.text, c.案, c.順]), [['色の禁止事項', '決まりでない: 目次・案内', 0], ['Sumi-900 を使用すること。', '規則: Colors', 5]]);
  s.choose();
  assert.doesNotMatch(fs.readFileSync(path.join(s.result, '決定の選択.html'), 'utf8'), /色の禁止事項/);
  const r = s.run('2026-05-03');
  assert.equal(r.status, 0, r.stderr);
  const record = path.join(s.tmp, 'DESIGN.mdの決定の記録.md');
  assert.doesNotMatch(fs.readFileSync(record, 'utf8'), /色の禁止事項/);
  const checked = spawnSync(process.execPath, [path.join(here, '..', 'check-decision-record.mjs'), record, '--result', s.result, '--tmp', s.tmp], { encoding: 'utf8' });
  assert.equal(checked.status, 0, checked.stderr);
});
