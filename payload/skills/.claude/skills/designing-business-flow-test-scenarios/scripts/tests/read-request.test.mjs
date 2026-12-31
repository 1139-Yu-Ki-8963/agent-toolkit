#!/usr/bin/env node
// 目的: read-request.mjs が、依頼の文面と回答の文から、この定義のファイル、業務の名前、工程、出力先のフォルダ、テストケースまでの依頼を読み取り、出力のパスを出力先の下の業務の名前のフォルダに決めることを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: ../read-request.mjs、../../../managing-test-input-definition/assets/表示の名前.json(あるとき)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'read-request.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-request-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ask = (text, ...answers) => {
  const r = spawnSync(process.execPath, [script, tmp, text, ...answers.flatMap((a) => ['--answer', a])], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const pick = (j) => [j['この定義のファイル'], j['業務の名前'], j['工程の選択'], j['出力先のフォルダ']];

test('この定義のファイル、業務の名前、工程、出力先を読み、出力先の下の業務の名前のフォルダを書く先にする', () => {
  const j = ask('入力の定義は 設定/定義.json、業務は返品、工程は結合、出力先は docs/テスト/。');
  assert.deepEqual(pick(j), ['設定/定義.json', '返品', '結合', 'docs/テスト']);
  assert.equal(j['シナリオの JSON のパス'], path.join('docs/テスト', '返品', 'シナリオ-結合.json'));
  assert.equal(j['シナリオの HTML のパス'], path.join('docs/テスト', '返品', 'シナリオ-結合.html'));
  assert.equal(j['テストケースまでの依頼'], '頼まれていない');
  assert.deepEqual(j['足りない項目'], []);
});

test('空白、日本語、かっこ、#、% を含むパスを読む', () => {
  const dir = '資料 (案)#1 100%';
  assert.deepEqual(pick(ask(`定義は ${dir}/入力の定義.json。業務は受注。工程は総合。出力先は ${dir}/出力 先/`)), [`${dir}/入力の定義.json`, '受注', '総合', `${dir}/出力 先`]);
  assert.deepEqual(pick(ask(`「${dir}/定義.json」から受注の総合テストのシナリオを作って。出力先は「${dir}/出力」。`)), [`${dir}/定義.json`, '受注', '総合', `${dir}/出力`]);
  // 見出しの語も引用の記号も無いときは、実在するファイルのパスを空白ごと読む
  fs.mkdirSync(path.join(tmp, dir), { recursive: true });
  fs.writeFileSync(path.join(tmp, dir, '定義.json'), '{}');
  assert.deepEqual(pick(ask(`${dir}/定義.json から返品の結合テストのシナリオを作って。出力先は 出力/。`)), [`${dir}/定義.json`, '返品', '結合', '出力']);
});

test('足りない項目を挙げ、回答の文で補える。出力先は無いと足りない', () => {
  assert.deepEqual(ask('シナリオを作って')['足りない項目'], ['この定義のファイル', '業務の名前', '工程', '出力先のフォルダ']);
  const j = ask('定義.json から返品の結合テストのシナリオを作って。');
  assert.deepEqual(j['足りない項目'], ['出力先のフォルダ']);
  assert.equal(j['シナリオの JSON のパス'], null);
  assert.equal(ask('定義.json から返品の結合テストのシナリオを作って。', '出力/')['出力先のフォルダ'], '出力');
  assert.deepEqual(ask('シナリオを作って', '定義.json。返品。結合。出力/')['足りない項目'], []);
});

test('言い添え、名前の中の「も」、読点を含む出力先を読み違えない', () => {
  assert.deepEqual(pick(ask('定義.json。業務は受注で、工程は結合。出力先は出力です')), ['定義.json', '受注', '結合', '出力']);
  assert.equal(ask('定義.json から見積もりの結合テストのシナリオを作って。出力先は 出力/。')['業務の名前'], '見積もり');
  assert.equal(ask('定義.json で見積もりの結合テストのシナリオを作って。出力先は 出力/。')['業務の名前'], '見積もり');
  assert.equal(ask('定義.json から返品の結合テストのシナリオを作って。出力先は docs/見積、受注/出力/。')['出力先のフォルダ'], 'docs/見積、受注/出力');
  assert.equal(ask('定義.json から返品の結合テストのシナリオを作って。出力先は 出力/、テストケースまで作って。')['出力先のフォルダ'], '出力');
  assert.equal(ask('定義.json から返品の結合テストのシナリオを作って。出力先は 出力、よろしく。')['出力先のフォルダ'], '出力');
  assert.equal(ask('シナリオを作って', '定義.json。返品。結合。出力/見積、受注/')['出力先のフォルダ'], '出力/見積、受注');
  for (const lead of ['定義.json をもとに', '定義.json を基に', '定義.json を元に', '定義.json に沿って', '定義.json をもとに、', '「定義.json」を使って']) {
    assert.equal(ask(`${lead}受注の結合テストのシナリオを作って。出力先は 出力/。`)['業務の名前'], '受注', lead);
  }
  for (const lead of ['', '定義.json で', '定義.json で、']) assert.equal(ask(`${lead}はがき発注の結合テストのシナリオを作って。出力先は 出力/。`)['業務の名前'], 'はがき発注', lead);
  fs.mkdirSync(path.join(tmp, '控え、返品'), { recursive: true });
  assert.equal(ask('定義は 定義.json、業務は受注、工程は結合、出力先は 控え、返品。')['出力先のフォルダ'], '控え、返品');
});

test('業務が 2 つ以上のとき、フォルダの区切りを持つとき、業務の名前にしない。テストケースまでの依頼を読む', () => {
  const two = ask('定義.json から返品と受注の結合テストのシナリオを作って。出力先は 出力/。');
  assert.equal(two['業務の名前'], null);
  assert.equal(two['業務が2つ以上'], true);
  assert.equal(ask('定義は 定義.json、業務は../外、工程は結合、出力先は 出力/')['業務の名前'], null);
  assert.equal(ask('定義.json から返品の結合テストのテストケースまで作って。出力先は 出力/。')['テストケースまでの依頼'], '頼まれた');
});

const names = path.join(here, '..', '..', '..', 'managing-test-input-definition', 'assets', '表示の名前.json');
test('入力の定義を管理するスキルが画面に出す依頼の文の例は、足りない項目が無い', { skip: !fs.existsSync(names) && '表示の名前.json が無い' }, () => {
  for (const text of JSON.parse(fs.readFileSync(names, 'utf8'))['チャットに入力する文の例']) assert.deepEqual(ask(text)['足りない項目'], [], text);
});

test('引数が足りないとき、終了コード 2 と理由を返す', () => {
  const r = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.ok(r.stderr.startsWith('理由:'));
});

test('SKILL.md の使い方の例の依頼の文は、足りない項目が無い', () => {
  const md = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'SKILL.md'), 'utf8');
  const lines = md.split('## 使い方の例')[1].split('```text\n')[1].split('\n```')[0].split('\n');
  assert.equal(lines.length, 3);
  for (const line of lines) {
    const out = ask(line);
    assert.deepEqual([out['足りない項目'], out['出力先のフォルダ']], [[], '出力'], line);
  }
});
