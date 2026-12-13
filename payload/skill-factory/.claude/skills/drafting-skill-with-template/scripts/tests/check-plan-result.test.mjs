#!/usr/bin/env node
// 目的: check-plan-result.mjs が、形に合う 5 つの結果の JSON で 0、「決まらない」の値と欄の外れと選択肢の外れと全体の案との phase の番号の食い違いと読めない JSON で 1 と中止の 2 行、引数の誤りと結果のファイルがないときに 2 で終わるかを確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-plan-result.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-plan-result-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const put = (name, v) => fs.writeFileSync(path.join(tmp, `${name}.json`), typeof v === 'string' ? v : JSON.stringify(v));
const stopped = (r) => { assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /^理由: .*\nユーザーが次にすること: .*\n$/); };
try {
  const whole = {
    名前: 'summarizing-logs', description: 'ログを要約する。', 題名: 'ログの要約', 目的: 'ログを要約して表示する。',
    全体の決まり: [], 開始時の入力の表: [{ 項目: 'ログファイル' }], 最終出力の表: [{ 名前: 'ログの要約' }], 前提ツールの表: [],
    'phase の一覧': [
      { 番号: '1', 名前: '全スキル共通の決まりの読み込み', 'phase の入力': 'なし', 'phase の出力': 'なし' },
      { 番号: '2', 名前: '最終出力の確認とユーザーへの完了の報告', 'phase の入力': 'ログの要約', 'phase の出力': 'ユーザーへの完了の報告' },
    ],
    別のスキルにするもの: [],
  };
  put('全体の案', whole);
  assert.equal(run(tmp, '全体の案').status, 0);
  const steps = {
    'step の一覧': [
      { 番号: '1-1', 名前: '全スキル共通の決まりを読む', 種別: '固定の手順', 流れのパターン: '直列' },
      { 番号: '2-1', 名前: '最終出力を確かめる', 種別: '固定の手順', 流れのパターン: 'ユーザー確認', 選択肢: ['はい', 'やめる'] },
    ],
    付属のファイルの一覧: [],
  };
  put('step の案', steps);
  assert.equal(run(tmp, 'step の案').status, 0);
  put('受け渡す値と中間成果物の表', { 受け渡す値の表: 'なし', 中間成果物の表: [{ 名前: '一時フォルダ', 置き場: '<一時フォルダのパス>', '作る step': '1-1', '消す step': '2-1' }] });
  assert.equal(run(tmp, '受け渡す値と中間成果物の表').status, 0);
  put('合格の条件', { 合格の条件: [{ phase: '1', 条件: ['全スキル共通の決まりが、文脈に読み込まれている。'] }, { phase: 2, 条件: ['ユーザーへの完了の報告が、チャットに 1 回表示されている。'] }] });
  assert.equal(run(tmp, '合格の条件').status, 0);
  const items = ['名前と description', '題名', '目的', '全体の決まり', '出力先のフォルダ', '前提ツールの表', '書くすべてのファイルのパスの一覧', '全体像の表', 'phase の欄', 'step の一覧', '付属のファイルの一覧', '省ける部分の選択', '別のスキルにするもの'];
  put('構成の案', { 構成の案: '# ログの要約\n', 項目: items });
  assert.equal(run(tmp, '構成の案').status, 0);

  // 構成の案から写した形(全体の決まりが「なし」、別のスキルにするものがない、選択肢が文、行のない表)も合う。
  const { 別のスキルにするもの: _omit, ...copied } = whole;
  put('全体の案', { ...copied, 全体の決まり: 'なし', 前提ツールの表: 'なし' });
  assert.equal(run(tmp, '全体の案').status, 0);
  put('step の案', { ...steps, 'step の一覧': [steps['step の一覧'][0], { ...steps['step の一覧'][1], 選択肢: 'はい、やめる' }], 付属のファイルの一覧: 'なし' });
  assert.equal(run(tmp, 'step の案').status, 0);
  put('受け渡す値と中間成果物の表', { 受け渡す値の表: [], 中間成果物の表: [] });
  assert.equal(run(tmp, '受け渡す値と中間成果物の表').status, 0);
  put('全体の案', whole);

  put('構成の案', { 構成の案: '# ログの要約\n', 項目: items.slice(1) });
  stopped(run(tmp, '構成の案'));
  put('全体の案', { ...whole, 目的: '決まらない' });
  stopped(run(tmp, '全体の案'));
  put('全体の案', whole);
  put('step の案', { ...steps, 'step の一覧': [{ ...steps['step の一覧'][0], 流れのパターン: '順次' }, steps['step の一覧'][1]] });
  stopped(run(tmp, 'step の案'));
  put('step の案', { ...steps, 'step の一覧': [steps['step の一覧'][0], { ...steps['step の一覧'][1], 選択肢: ['はい'] }] });
  stopped(run(tmp, 'step の案'));
  put('step の案', { ...steps, 'step の一覧': [steps['step の一覧'][0], { ...steps['step の一覧'][1], 番号: '3-1' }] });
  stopped(run(tmp, 'step の案'));
  put('合格の条件', { 合格の条件: [{ phase: '1', 条件: ['全スキル共通の決まりが、文脈に読み込まれている。'] }] });
  stopped(run(tmp, '合格の条件'));
  put('受け渡す値と中間成果物の表', '{');
  stopped(run(tmp, '受け渡す値と中間成果物の表'));

  fs.rmSync(path.join(tmp, '構成の案.json'));
  assert.equal(run(tmp, '構成の案').status, 2, '結果のファイルがないときは 2');
  assert.equal(run(tmp, 'ほか').status, 2, '結果の名前が 5 つのどれでもないときは 2');
  assert.equal(run(tmp).status, 2, '引数が足りないときは 2');
  console.log('check-plan-result.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
