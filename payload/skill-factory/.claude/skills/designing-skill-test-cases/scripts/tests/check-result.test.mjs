#!/usr/bin/env node
// 目的: check-result.mjs が、見本の結果を 2-4、2-8、3-1、3-3、3-4、3-6、4-1 のすべてで形のとおりとし、閉じた選択肢の外れ、「決まらない」、件数の食い違い、ほかの結果との食い違い、テスト観点の一覧の元との食い違い、規約がないことを終了コード 1 と直す箇所で外れとするかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の check-result.mjs と make-views.mjs と make-coverage.mjs、scripts/tests/見本/ の結果のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-result-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'check-result.mjs'), ...a], { encoding: 'utf8' });
const sample = path.join(here, '見本');
let count = 0;
// 見本の結果のファイルを、新しい一時フォルダに写す。change は、ファイルの名前ごとに中身を変える関数
const copy = (change = {}) => {
  const d = path.join(tmp, `case-${++count}`);
  fs.mkdirSync(d);
  for (const n of fs.readdirSync(sample)) {
    const text = fs.readFileSync(path.join(sample, n), 'utf8');
    const f = change[n];
    fs.writeFileSync(path.join(d, n), f ? (n.endsWith('.json') ? JSON.stringify(f(JSON.parse(text)), null, 2) : f(text)) : text);
  }
  // step 3-5 のスクリプトが書くテスト観点の一覧の元も置く
  spawnSync(process.execPath, [path.join(here, '..', 'make-views.mjs'), d]);
  return d;
};
const target = path.join(tmp, 'target');
fs.mkdirSync(target);
fs.writeFileSync(path.join(target, 'SKILL.md'), Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n') + '\n');
const withCoverage = (d) => { spawnSync(process.execPath, [path.join(here, '..', 'make-coverage.mjs'), d]); return d; };
const FILE = { '2-4': 'テストの規約の有無.json', '2-8': '操作を決める要件定義書の値.json', '3-1': 'テストの対象の一覧.json', '3-3': 'ケースと求める件数の一覧.json', '3-4': 'テストケースの表.json', '3-6': '計画の項目.json', '4-1': 'テスト計画書の下書き.md' };
const check = (step, d) => run(step, path.join(d, FILE[step]), ...(step === '3-1' ? [target] : []));

test('見本の結果は、7 つの step のすべてで形のとおり', () => {
  const d = withCoverage(copy());
  for (const step of Object.keys(FILE)) {
    const r = check(step, d);
    assert.equal(r.status, 0, `${step}: ${r.stderr}`);
  }
});

test('2-4: 規約が「ない」ときは規約が読み込まれていない理由で中止し、「決まらない」は外れ', () => {
  const d = copy({ 'テストの規約の有無.json': (j) => { j['テストの規約の有無']['テストケースの選び方'] = 'ない'; return j; } });
  const r = check('2-4', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 規約集 skill-template-rule のテストの規約が読み込まれていない。\nユーザーが次にすること: /);
  const d2 = copy({ 'テストの規約の有無.json': (j) => { j['テストの規約の有無']['テストケースの選び方'] = '決まらない'; return j; } });
  assert.match(check('2-4', d2).stderr, /「決まらない」/);
});

test('2-8: 8 つの欄を持つ件は合い、空の欄と「決まらない」は外れ', () => {
  const full = { '15-1': 'logs/app.log を要約して。', 26: 'なし', 25: 'なし', '11-1': 'なし', 10: 'なし', '4-1': '運用の担当者', '17-1': '障害の連絡を受けたとき', 見本のパス: 'なし' };
  const d = copy({ '操作を決める要件定義書の値.json': () => ({ 操作を決める要件定義書の値: full }) });
  assert.equal(check('2-8', d).status, 0);
  const d2 = copy({ '操作を決める要件定義書の値.json': () => ({ 操作を決める要件定義書の値: { ...full, 26: '', 25: '決まらない' } }) });
  const r = check('2-8', d2);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /「26」が空/);
  assert.match(r.stderr, /「25」が「決まらない」/);
});

test('3-6: テスト観点の一覧の元の行を書き換えたときは外れ', () => {
  const d = copy({ '計画の項目.json': (j) => { j['テスト観点の一覧'][2]['見る対象'] = ['OUT-1']; j['使わなかった技法と理由'][0]['理由'] = 'IN-9'; return j; } });
  const r = check('3-6', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /観点 V-3 の行が、テスト観点の一覧の元の行と違う/);
  assert.match(r.stderr, /技法「同値分割」の理由が、テスト観点の一覧の元の理由と違う/);
});

test('3-1: 対象の種類が「決まらない」と、行がファイルの範囲の外のときは外れ', () => {
  const d = copy({ 'テストの対象の一覧.json': (j) => { j['テストの対象の一覧'][0]['対象の種類'] = '決まらない'; j['テストの対象の一覧'][1]['行'] = 99; return j; } });
  const r = check('3-1', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /対象の種類 が「決まらない」|対象の種類が「決まらない」/);
  assert.match(r.stderr, /行 99 が、SKILL\.md の行の範囲/);
  assert.match(r.stderr, /\nユーザーが次にすること: /);
});

test('3-3: 求める件数とケースの数が違うときと、観点の番号の順が違うときは外れ', () => {
  const d = copy({ 'ケースと求める件数の一覧.json': (j) => { j['求める件数'][0]['数'] = 2; j['ケース'][1]['観点の番号'] = 'V-9'; return j; } });
  const r = check('3-3', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /表の行「突き合わせのスクリプト 1 本」のケースが 1 件で、求める件数 2 と違う/);
  assert.match(r.stderr, /V-2 と違う/);
});

test('3-4: スクリプトで確かめるケースの期待する結果と、どこにもないケースを外れとする', () => {
  const d = copy({ 'テストケースの表.json': (j) => { j['テストケース'][0]['期待する結果'] = '合格'; j['テストケース'] = j['テストケース'].filter((c) => c['番号'] !== 7); return j; } });
  const r = check('3-4', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /期待する結果が「終了コード 0」でない/);
  assert.match(r.stderr, /ケースの番号 7 が、テストケースにも実行環境で作れない状況にもない/);
});

test('3-6: 分類の行がないときと、使ったかが使う技法と合わないときは外れ', () => {
  const d = copy({ '計画の項目.json': (j) => { j['テスト観点の一覧'] = j['テスト観点の一覧'].filter((v) => v['分類'] !== '環境'); j['使わなかった技法と理由'][1]['使ったか'] = '使った'; return j; } });
  const r = check('3-6', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /分類「環境」の行を持たない/);
  assert.match(r.stderr, /技法「境界値分析」の使ったかが/);
});

test('4-1: 章が足りないときと、結論の行が違うときは外れ', () => {
  const d = withCoverage(copy({ 'テスト計画書の下書き.md': (t) => t.replace('## テストの成果物', '## 成果物').replace('未対応 0', '未対応 1') }));
  const r = check('4-1', d);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /9 つでない/);
  assert.match(r.stderr, /結論の行「対象 6 のうち、ケースあり 6、実行環境で作れない 0、未対応 0」を持たない/);
});

// 前提の状況に置くファイルの中身(コードブロックの中)が、見出しと結論の形の行を持つ下書き
const fenced = (t) => t.replace('- 中身:\n\n```\n', '- 中身:\n\n```\n## 全体像\n対象 1 のうち、ケースあり 0、実行環境で作れない 0、未対応 1\n| 番号 | x |\n');
test('4-1: コードブロックの中の見出しと結論の形の行は、章と結論に数えない', () => {
  const d = withCoverage(copy({ 'テスト計画書の下書き.md': fenced }));
  assert.match(fs.readFileSync(path.join(d, 'テスト計画書の下書き.md'), 'utf8'), /\n## 全体像\n/);
  const r = check('4-1', d);
  assert.equal(r.status, 0, r.stderr);
});

test('3-4、3-6: ケースがすべて実行環境で作れない状況に入った観点は、作ったケースが空で理由が「なし」のまま合う', () => {
  const d = copy({
    'テストケースの表.json': (j) => ({ ...j, テストケース: j['テストケース'].filter((c) => c['番号'] !== 5), 実行環境で作れない状況: [{ ケースの番号: 5, 対象の番号: ['AB-3-1-1'], 理由: '前提ツールがない' }] }),
    '計画の項目.json': (j) => { j['テスト観点の一覧'].find((v) => v['観点の番号'] === 'V-5')['作ったケースの番号'] = []; return j; },
  });
  for (const step of ['3-4', '3-6']) { const r = check(step, d); assert.equal(r.status, 0, `${step}: ${r.stderr}`); }
});

test('3-3: 過去の判定の記録の行をスクリプトで確かめるケースに数えるとき、表の行を配列で 2 つの行に数える', () => {
  const d = copy({ 'ケースと求める件数の一覧.json': (j) => {
    j['ケース'][1]['表の行'] = ['スクリプト 1 本', '過去の判定の記録の、不合格か判定できないの行 1 つ'];
    j['求める件数'].find((w) => w['表の行'] === '過去の判定の記録の、不合格か判定できないの行 1 つ')['数'] = 1;
    return j;
  } });
  const r = check('3-3', d);
  assert.equal(r.status, 0, r.stderr);
});

test('結果のファイルがないときは、終了コード 1 と中止の 2 行。引数の誤りは終了コード 2', () => {
  const r = run('3-3', path.join(tmp, 'none.json'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*を読めない。\nユーザーが次にすること: /);
  assert.equal(run('9-9', path.join(tmp, 'x.json')).status, 2);
  assert.equal(run('3-1', path.join(tmp, 'x.json')).status, 2);
});
