#!/usr/bin/env node
// 目的: check-required-lines.mjs が、決まった行をそろえる SKILL.md で 0 を、目的の行、できないことの 2 行、依頼の文の例の行、表か「なし」の行、質問に回答する文、中止の文と行き先の形(SKILL.md と assets/手順の進め方/流れ.md)、前提ツールの表の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空の SKILL.md と assets/ のファイルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-required-lines.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-required-lines-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
const STOP_LINE = '読めないときは、中止する。理由: 読めない。ユーザーが次にすること: 置き直す。';
const OK = [
  '# 架空', '', '## 全体像', '', '- 目的: ログを要約する。', '- 全体の決まり:', '  - 読めないファイルがあれば、step 1-1 で中止する。', '',
  '### 最終出力', '',
  '| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |', '|---|---|---|---|',
  '| 要約の表 | ファイル | `<出力先>/要約.md` | いいえ |',
  '| ツールのフォルダ | フォルダ | `<ツールのフォルダのパス>/.tools/` | いいえ |',
  '| ユーザーへの完了の報告 | チャットへの表示(ユーザーへの完了の報告) | 完了の 1 行 | いいえ |', '',
  '## できないこと', '', '- 扱わない依頼: ログを消すこと', '- 扱えない入力: なし', '',
  '## 使い方の例', '', '依頼の文の例:', '', '```text', 'ログを要約して。', '```', '',
  '## 前提ツール', '', 'なし', '',
  '## phase 1 読み込み', '', '実行の途中のどの時点でも、ユーザーからの質問に回答する。', '', STOP_LINE, '',
  '### step 1-2 数える [固定]', '', '`node "<SKILL.md があるフォルダ>/scripts/count.mjs"` を実行する。', '終了コード 0 → step 1-3、ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。', '',
  '### step 1-3 進めるかを聞く [ユーザー確認]', '', '質問: 進めますか。(1 つだけ選ぶ。選択肢にない回答: 同じ質問をもう一度表示する)',
  '- 進める(推奨)→ step 2-1。理由: 要約を出すため。', '- やめる → 中止。理由: ユーザーがやめた。ユーザーが次にすること: もう一度依頼する。', '',
].join('\n');
const put = (name, text, extra = {}) => {
  const p = path.join(tmp, name, 'SKILL.md');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  for (const [rel, body] of Object.entries(extra)) { const q = path.join(tmp, name, rel); fs.mkdirSync(path.dirname(q), { recursive: true }); fs.writeFileSync(q, body); }
  return p;
};
const CALLS = ['', ' --prepare', ' --installed'].map((m) => `\`node "<SKILL.md があるフォルダ>/scripts/check-tools.mjs" "<SKILL.md があるフォルダ>"${m}\` を実行する。`).join('\n');
const TOOLS = '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル |\n|---|---|---|---|\n| node | 前提 | なし | なし |\n| npm | 前提 | なし | なし |\n| example-pkg | スキルごとのツール | 1.2.3 | index.js |';
const FLOW_OK = '# 手順の進め方のスクリプト next.mjs が行う step\n\n## 目次\n\n- step 1-4 書く [固定]\n\n### step 1-4 書く [固定]\n\n`node "<SKILL.md があるフォルダ>/scripts/write.mjs"` を実行する。\n終了コード 0 → step 2-1、ほか → 中止。\n';
try {
  const r0 = run(put('ok', OK, { 'assets/手順の進め方/流れ.md': FLOW_OK }));
  assert.equal(r0.status, 0, `決まった行をそろえれば 0: ${r0.stdout}`);
  assert.equal(run(put('quoted', OK.replace('- 扱えない入力: なし', '- 扱えない入力: 「node scripts/<名前>」の形でない行'))).status, 0, 'かぎ括弧の中の山かっこは欄でない');
  // 質問に回答する文が、構成.md の使用するリファレンスの表で「なし(ファイル全体)」とした全スキル共通の決まりにあれば、SKILL.md になくてよい。
  const askMoved = OK.replace('実行の途中のどの時点でも、ユーザーからの質問に回答する。', '全スキル共通の決まりを読む。');
  const layout = '# guide.html の元のデータ\n\n## 使用するリファレンス\n\n| パス | 章 | 章の種類 | 外に出す理由 | 内容 | 使う step |\n|---|---|---|---|---|---|\n| `references/全スキル共通の決まり.md` | なし(ファイル全体) | 全スキル共通の決まり | 全スキル共通の決まり | 決まり | すべて |\n';
  const r1 = run(put('ask-in-layout', askMoved, { 'assets/guide/構成.md': layout, 'references/全スキル共通の決まり.md': '# 全スキル共通の決まり\n\n## 3. ユーザーからの質問\n\n実行の途中のどの時点でも、ユーザーからの質問に回答する。\n' }));
  assert.equal(r1.status, 0, `構成.md の表が指す全スキル共通の決まりの文を読む: ${r1.stdout}`);
  const r2 = run(put('tools-ok', OK.replace('## 前提ツール\n\nなし', TOOLS).replace(STOP_LINE, `${STOP_LINE}\n${CALLS}`)));
  assert.equal(r2.status, 0, `スキルごとのツールがあり、check-tools.mjs を 3 つの形で呼べば 0: ${r2.stdout}`);
  const cases = [
    ['no-purpose', OK.replace('- 目的: ログを要約する。', '- 狙い: ログを要約する。'), {}, '「目的:」か「- 目的:」で始まる行がない'],
    ['no-cant', OK.replace('- 扱えない入力: なし\n', ''), {}, '「- 扱えない入力:」の行がない'],
    ['todo', OK.replace('- 扱わない依頼: ログを消すこと', '- 扱わない依頼: TODO'), {}, '「- 扱わない依頼:」の値が'],
    ['hole', OK.replace('- 扱えない入力: なし', '- 扱えない入力: <入力の一覧>'), {}, '「- 扱えない入力:」の値が'],
    ['no-request', OK.replace('依頼の文の例:', '依頼の例:'), {}, '「依頼の文の例:」で始まる行がない'],
    ['ask', askMoved, {}, '文「実行の途中のどの時点でも'],
    ['stop', OK.replace(STOP_LINE, '読めないときは、中止する。'), {}, '「中止する。」の文が、同じ行に'],
    ['stop-old-paragraph', OK.replace(STOP_LINE, '読めないときは、中止する。\n理由: 読めない。\nユーザーが次にすること: 置き直す。'), {}, '「中止する。」の文が、同じ行に'],
    ['option', OK.replace('- やめる → 中止。理由: ユーザーがやめた。ユーザーが次にすること: もう一度依頼する。', '- やめる → 中止。'), {}, '中止の選択肢の行が'],
    ['dest', OK.replace('ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。', 'ほか → 中止。'), {}, '行き先「→ 中止」が'],
    ['flow-paren', OK, { 'assets/手順の進め方/流れ.md': FLOW_OK.replace('ほか → 中止。', 'ほか → 中止(理由と次にすることは、スクリプトが標準エラーに出す)。') }, '流れ.md の行き先「→ 中止」が括弧を持つ'],
    ['final-table', OK.replace('### 最終出力\n\n|', '### 最終出力\n\n表は次のとおり。\n\n|'), {}, '見出し「### 最終出力」の下に、表か「なし」の 1 行がない'],
    ['pre-kind', OK.replace('## 前提ツール\n\nなし', '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル |\n|---|---|---|---|\n| node | 必須 | なし | なし |'), {}, '区分「必須」が'],
    ['pre-tools', OK.replace('## 前提ツール\n\nなし', '## 前提ツール\n\n| ツール | 区分 | 版 | 有無を見るファイル |\n|---|---|---|---|\n| node | 前提 | なし | なし |\n| example-pkg | スキルごとのツール | 1.2.3 | index.js |').replace(STOP_LINE, `${STOP_LINE}\n${CALLS}`), {}, '前提」の node と npm の行がない'],
    ['pre-calls', OK.replace('## 前提ツール\n\nなし', TOOLS).replace(STOP_LINE, `${STOP_LINE}\n${CALLS.replace(' --installed', '')}`), {}, '--installed`」の行がない'],
  ];
  for (const [name, text, extra, want] of cases) {
    const r = run(put(name, text, extra));
    assert.equal(r.status, 1, `${name} は 1`);
    assert.ok(r.stdout.includes(want), `${name} は「${want}」を出す: ${r.stdout}`);
    assert.equal(rows(r).length, 1, `${name} は 1 行: ${r.stdout}`);
  }
  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-required-lines.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-required-lines.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
