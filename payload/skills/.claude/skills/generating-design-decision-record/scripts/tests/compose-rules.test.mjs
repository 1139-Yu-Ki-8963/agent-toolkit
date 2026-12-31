#!/usr/bin/env node
// 目的: 食い違う 2 つの文を持つ架空のルールの文書で、選ぶ画面の先頭に組が出て選ばないと文を作れないこと、compose-rules.mjs が採らなかった文を理由と一緒に残すこと、外れたときに保存した選択が次の画面の初めの選択に残ることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の compose-rules.mjs、build-choices.mjs、決まり/classify-sentences.sql、make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { writeFixture, proposedSelection, readRuleDocuments, composeRules, saveProposed } from '../make-sample.mjs';
import { build } from '../build-choices.mjs';
import { canonical, fnv } from '../choices.mjs';
import ruleDocument from '../read-rule-document.js';

// 決まり/順に動かす.json の行 read-rule-documents の 決まり/classify-sentences.sql の手と同じ引数で、文の振り分けの決まりを流す
const STEP = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '決まり/順に動かす.json'), 'utf8'))['read-rule-documents'].件ごと.動かす.find(([, a]) => a[0] === '決まり/classify-sentences.sql');
const classifyRun = (tmp, n) => spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', STEP[0]), ...STEP[1].map((a) => a.replaceAll('{{tmp}}', tmp).replaceAll('{{番号}}', String(n)))], { encoding: 'utf8' });

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'compose-rules.mjs');
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'compose-rules-'));
after(() => fs.rmSync(D, { recursive: true, force: true }));

function setup() {
  const project = writeFixture(path.join(D, 'project'));
  const tmp = path.join(D, 'tmp');
  const result = path.join(project, 'design-decision-results', '2026-01-01-0000');
  fs.mkdirSync(tmp);
  fs.mkdirSync(result, { recursive: true });
  const md = path.join(D, 'a.md');
  fs.writeFileSync(md, '本文の色は青にすること。\n本文の色は赤にすること。\n');
  fs.writeFileSync(path.join(tmp, 'rule-1.json'), JSON.stringify(ruleDocument.read([md], 'a')));
  assert.equal(classifyRun(tmp, 1).status, 0);
  fs.writeFileSync(path.join(tmp, '食い違い.json'), JSON.stringify({ 組: [{ 文: ['1:1', '1:2'], 答え: 'はい', 理由: '本文の色が違う' }] }));
  return { project, tmp, result };
}

test('食い違う組は画面の先頭に出て、選ばないと文を作れず、採らなかった文は理由と一緒に残り、外れても選択は残る', { skip: AJV_SKIP }, () => {
  const s = setup();
  build(s.project, s.tmp, s.result);
  const page = () => fs.readFileSync(path.join(s.result, '決定の選択.html'), 'utf8');
  assert.ok(page().indexOf('id="conflicts"') > 0 && page().indexOf('id="conflicts"') < page().indexOf('id="values"'));

  // 画面が文を作る前の確かめを、架空の画面の部品で実行する。
  const source = page().match(/(function conflictProblem[\s\S]*?)\nfunction msg/)[1];
  const radios = [{ value: '1:1' }, { value: '1:2' }];
  const li = { getAttribute: () => '1', querySelectorAll: () => radios };
  const check = (out) => vm.runInNewContext(`${source}\nconflictProblem(${JSON.stringify(out)})`, { document: { querySelectorAll: () => [li] } });
  assert.match(check({ 食い違い: {}, 文: {} }), /どちらの文を採るかを選んでください/);
  assert.match(check({ 食い違い: { 1: '1:2' }, 文: { '1:2': '保留' } }), /規則にしてください/);
  assert.equal(check({ 食い違い: { 1: '1:2' }, 文: { '1:2': '規則: Colors' } }), '');

  const sel = proposedSelection(s.tmp);
  sel['食い違い'] = { 1: '1:2' };
  sel['文']['1:2'] = '規則: Typography';
  sel['確かめの印'] = fnv(canonical(sel));
  fs.writeFileSync(path.join(s.result, '決定の選択.json'), JSON.stringify(sel));
  const values = (確かめる場所) => fs.writeFileSync(path.join(s.tmp, 'values-1.json'), JSON.stringify({ 規則: [{ 番号: 2, 規則の文: '本文の色は赤とする', 確かめる場所, 合格の例: 'a', 違反の例: 'b', トークン: [] }], トークンの定義: [], 'Overview の文': [] }));
  const compose = () => spawnSync(process.execPath, [script, s.tmp, s.result], { encoding: 'utf8' });

  fs.writeFileSync(path.join(s.tmp, 'values-1.json'), '{');
  assert.equal(compose().status, 1, '壊れた値の JSON は中止にしない');
  assert.match(compose().stderr, /values-1\.json の .*を読めない/);
  fs.writeFileSync(path.join(s.tmp, 'values-1.json'), JSON.stringify({ 規則: [{ 番号: 2, 規則の文: '本文の色は赤とする' }], トークンの定義: [], 'Overview の文': [] }));
  const lacking = compose();
  assert.equal(lacking.status, 1);
  assert.match(lacking.stderr, /values-1\.json の \/規則\/0\/確かめる場所: 必須の欄がない。直し方: 欄を足す/);
  assert.match(lacking.stderr, /ユーザーが次にすること: values-<番号>\.json を、標準エラーの直し方のとおりに直して/);
  values('決まらない');
  const bad = compose();
  assert.equal(bad.status, 5, '「決まらない」は、書き方の誤りと違う終了コードで止まる');
  assert.match(bad.stderr, /確かめる場所が「決まらない」の文が 1 件ある\(文「本文の色は赤にすること。」/);
  assert.match(bad.stderr, /ユーザーが次にすること: 決定の記録を作るスキルをもう一度依頼し、決定の選択の画面で選び直す\(直す所: 文「本文の色は赤にすること。」/);
  assert.doesNotMatch(bad.stderr, /step\s*\d/);
  const none = spawnSync(process.execPath, [script, s.tmp, path.join(D, 'ない')], { encoding: 'utf8' });
  assert.equal(none.status, 2);
  assert.doesNotMatch(none.stderr, /で選び直|step\s*\d/);
  assert.ok(fs.existsSync(path.join(s.result, '決定の選択.json')));
  // 流し直した新しい結果のフォルダでも、前の選択が初めの選択になる。
  const next = path.join(s.project, 'design-decision-results', '2026-01-02-0000');
  fs.mkdirSync(next);
  build(s.project, s.tmp, next);
  const html = fs.readFileSync(path.join(next, '決定の選択.html'), 'utf8');
  assert.match(html, /value="1:2" checked/);
  assert.match(html, /<option value="規則: Typography" selected>/);
  build(s.project, s.tmp, s.result);

  const wrong = JSON.parse(fs.readFileSync(path.join(s.tmp, 'values-1.json'), 'utf8'));
  wrong.規則[0].番号 = 99;
  fs.writeFileSync(path.join(s.tmp, 'values-1.json'), JSON.stringify(wrong));
  const unknown = compose();
  assert.equal(unknown.status, 1, '振り分けにない番号の値は、書き方の誤りとして止まる');
  assert.match(unknown.stderr, /values-1\.json の \/規則\/0\/番号: 値 99 の指す番号 99 が 振り分け-1\.json にない/);

  values('コード');
  const ok = compose();
  assert.equal(ok.status, 0, ok.stderr);
  const rules = JSON.parse(fs.readFileSync(path.join(s.tmp, 'rules-1.json'), 'utf8'));
  assert.deepEqual(rules.規則.map((r) => r.番号), [[2]]);
  assert.equal(rules.入れなかった決まり[0].引用, '本文の色は青にすること。');
  assert.match(rules.入れなかった決まり[0].理由, /人が「本文の色は赤にすること。」を採った\(食い違い: 本文の色が違う\)/);
  assert.ok(page().includes('<li class="so-card undecided" data-conflict="1">'));
});

test('表で決まらなかった文は、後ろにあっても文の一覧の先頭に、色を付ける class を持って並ぶ', { skip: AJV_SKIP }, () => {
  const project = writeFixture(path.join(D, 'first', 'project'));
  const tmp = path.join(D, 'first', 'tmp');
  const result = path.join(D, 'first', 'result');
  fs.mkdirSync(tmp);
  fs.mkdirSync(result);
  fs.writeFileSync(path.join(D, 'first', 'b.md'), '本文の色は青にすること。\n1 つにすること。\n');
  fs.writeFileSync(path.join(tmp, 'rule-1.json'), JSON.stringify(ruleDocument.read([path.join(D, 'first', 'b.md')], 'b')));
  assert.equal(classifyRun(tmp, 1).status, 0);
  build(project, tmp, result);
  const html = fs.readFileSync(path.join(result, '決定の選択.html'), 'utf8');
  assert.match(html.slice(html.indexOf('id="sentences"')), /^[^<]*<\/h2><ul><li class="so-card undecided" data-sentence="1:2"/);
});

test('食い違う組で外した文は、決定の記録の「入れなかった決まり」に理由と一緒に残り、記録の確かめを通る', { skip: AJV_SKIP }, () => {
  const out = path.join(D, 'record', 'project');
  const project = writeFixture(out);
  const tmp = path.join(D, 'record', 'tmp');
  const result = path.join(D, 'record', 'result');
  fs.mkdirSync(tmp);
  fs.mkdirSync(result);
  fs.mkdirSync(path.join(project, 'docs'));
  for (const f of ['button', 'color']) fs.copyFileSync(path.join(here, 'sample', `${f}.md`), path.join(project, 'docs', `${f}.md`));
  fs.appendFileSync(path.join(project, 'docs', 'color.md'), '\n本文の文字の色は、黒を使用すること。\n');
  const override = { 規則: [{ 番号: 1, 規則の文: '本文の文字の色は `colors.text` とする', 確かめる場所: 'コード', 合格の例: 'a', 違反の例: 'b', トークン: [] }], トークンの定義: [], 'Overview の文': [] };
  assert.equal(readRuleDocuments(project, tmp, ['button', 'color'], { color: override }), null);
  fs.writeFileSync(path.join(tmp, '食い違い.json'), JSON.stringify({ 組: [{ 文: ['2:1', '2:3'], 答え: 'はい', 理由: '色が「黒」と違う(本文)' }] }));
  build(project, tmp, result);
  saveProposed(tmp, result, '2026-02-01');
  assert.equal(composeRules(tmp, result), null);
  const node = (name, ...a) => spawnSync(process.execPath, [path.join(here, '..', name), ...a], { encoding: 'utf8' });
  const w = node('write-decisions.mjs', project, result, tmp, '2026-02-01', '--write');
  assert.equal(w.status, 0, w.stderr);
  const record = path.join(project, 'DESIGN.mdの決定の記録.json');
  const excluded = JSON.parse(fs.readFileSync(record, 'utf8')).入れなかった決まり.find((x) => x.文 === '本文の文字の色は、黒を使用すること。');
  assert.equal(excluded.入れなかった理由, '食い違う決まりで、人が「本文の文字の色は、Ink-900 を使用すること。」を採った(食い違い: 色が「黒」と違う(本文))');
  assert.ok(Number.isInteger(excluded.行));
  const checked = node('../../共通/scripts/shared/書き出す.mjs', '決まり/check-decision-record.sql', `記録:=${record}`, `結果:=${result}`, `一時:=${tmp}`);
  assert.equal(checked.status, 0, checked.stderr);
});
