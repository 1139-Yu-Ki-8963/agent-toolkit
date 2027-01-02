#!/usr/bin/env node
// 目的: テストの架空の入力(架空のスキル summarizing-logs と、そのテスト計画書と、実行役と判定者の架空の返り値)で、このスキルの step のスクリプトを順に流し、書く中身を作るスクリプトの書く一覧の書く中身を書くパスに写して(スキルを流すときに実行者がファイルを書くツールで書くところ)、最終出力の見本(実行日時のフォルダ、実行のフォルダ、実行の記録、判定者の返り値、判定の記録)を書く。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の入力は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/tests/2026-12-09-1030/ の下の最終出力。流す間だけ、<見本のフォルダ>/skills/summarizing-logs/ に架空のスキルとテスト計画書を置き、終わる前に消す。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は流したスクリプトが 0 と 3 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [outArg] = process.argv.slice(2);
if (!outArg) {
  process.stderr.write('呼び出しの誤り: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const out = path.resolve(outArg);
const skill = 'skills/summarizing-logs';
const planPath = `${skill}/tests/テスト計画書.md`;
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
  fs.writeFileSync(path.join(out, rel), text);
};
const RECORD = [
  '## 通った step', '1-1、2-1、2-2、3-1、3-2、4-1', '',
  '## チャットへの表示', 'ログの要約', '- エラーの件数: 2 件', '- 警告の件数: 3 件', '',
  '## 書いたファイル', 'なし', '',
  '## 中止した step', 'なし', '',
  '## step ごとの記述', 'step 1-1: 全スキル共通の決まりを全文読んだ。', 'step 3-1: count-log-levels.mjs を実行し、エラーと警告の行の一覧を作った。', 'step 3-2: ログの要約を表示した。', '',
].join('\n');

put(`${skill}/SKILL.md`, '---\nname: summarizing-logs\ndescription: ログファイルを読み、エラーと警告を抜き出して、要約をチャットに表示する。発動する場面は、ログファイル 1 本の中身をその場で調べるとき。\n---\n\n# ログの要約\n');
put(`${skill}/scripts/tests/count-log-levels.test.mjs`, '#!/usr/bin/env node\n');
put(planPath, [
  '# テスト計画書: summarizing-logs', '',
  '## 対象と環境', '', `- テスト対象のスキルのフォルダ: ${skill}`, '- 範囲: シナリオテスト', '',
  '## テストの対象の一覧', '',
  '| 対象の番号 | 対象の種類 | 対象の文 | 確かめるケースの番号 | 確かめない理由 |', '|---|---|---|---|---|',
  '| SC-1 | スクリプト | scripts/count-log-levels.mjs | 1 | なし |',
  '| IN-1 | 入力 | ログファイルのパス(SKILL.md:39) | 2、5 | なし |',
  '| OUT-1 | 出力 | ログの要約(SKILL.md:45) | 3、4、8 | なし |',
  '| P3-1 | phase の合格の条件 | エラーと警告の件数が一致する | 6、7 | なし |', '',
  '## テストケースの一覧', '',
  '| 番号 | 観点の番号 | 確かめ方 | 種別 | 対象の番号 | 前提の状況 | 依頼の文 | 回答 | 実行の回数 | 期待する結果 | 期待の根拠 | 判定 | phase |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  '| 1 | V-1 | スクリプトで確かめる | 保守性 | SC-1 | なし | `scripts/tests/count-log-levels.test.mjs` | なし | 1 | 終了コード 0 | scripts/count-log-levels.mjs | 値を比べる | なし |',
  '| 2 | V-2 | スキルを流して確かめる | 正常 | IN-1 | なし | logs/app.log を要約して。 | なし | 1 | 比べる{見出し:中止した step; 一致; なし} | SKILL.md の step 2-1 | 値を比べる | 2 |',
  '| 3 | V-3 | スキルを流して確かめる | 正常 | OUT-1 | なし | logs/app.log を要約して。 | なし | 1 | 比べる{見出し:チャットへの表示; 含む; エラーの件数: 2 件} | assets/合格の条件.md の phase 3 | 値を比べる | 3 |',
  '| 4 | V-3 | スキルを流して確かめる | 正常 | OUT-1 | なし | logs/app.log を要約して。 | なし | 1 | 比べる{見出し:チャットへの表示; 含む; 警告の件数: 3 件} | assets/合格の条件.md の phase 3 | 値を比べる | 3 |',
  '| 5 | V-2 | スキルを流して確かめる | 正常 | IN-1 | なし | logs/app.log を要約して。 | なし | 1 | 通った step が 2-1 を持つ | SKILL.md の step 2-1 | AI が読んで判定する | 2 |',
  '| 6 | V-4 | スキルを流して確かめる | 正常 | P3-1 | なし | logs/app.log を要約して。 | なし | 1 | step ごとの記述が、エラーと警告の行の一覧を作ったと書く | assets/合格の条件.md の phase 3 | AI が読んで判定する | 3 |',
  '| 7 | V-4 | スキルを流して確かめる | 正常 | P3-1 | なし | logs/app.log を要約して。 | なし | 1 | チャットへの表示が、見出し「ログの要約」を持つ | assets/合格の条件.md の phase 3 | AI が読んで判定する | 3 |',
  '| 8 | V-3 | スキルを流して確かめる | 正常 | OUT-1 | なし | logs/app.log を要約して。 | なし | 1 | 比べる{見出し:チャットへの表示; 含む; 件数の多い内容の上位 3 つ} | assets/合格の条件.md の phase 3 | 値を比べる | 3 |', '',
  '## 前提の状況として置くファイルとコマンド', '', 'なし', '',
  '## 合否と中断の基準', '', '- 中断する step の番号: なし', '',
  '## シナリオテストの表', '',
  '| シナリオの番号 | 流す順 | 流すか | 流さない理由 | 含むケース | 通す phase | 終わり方 | 前提の状況 | 依頼の文 | 回答 | 実行の回数 |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  '| 1 | 1 | 流す | なし | 2、3、4、5、6、7、8 | 1、2、3、4 | 最終出力まで | なし | logs/app.log を要約して。 | なし | 1 |', '',
].join('\n'));

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'testing-skill-sample-'));
const run = (name, ...args) => {
  const r = spawnSync(process.execPath, [path.join(here, name), ...args], { encoding: 'utf8', cwd: out });
  if (r.status !== 0 && r.status !== 3) throw new Error(`${name} が終了コード ${r.status} で終わった(${String(r.stderr).split('\n')[0]})`);
  return r;
};
// 書く中身を作るスクリプトの標準出力の書く一覧の 1 件ごとに、書く中身を書くパスに写す(スキルを流すときは、実行者がファイルを書くツールで書く)
const place = (r) => {
  for (const { 書くパス: to, 一時フォルダの中のパス: from } of JSON.parse(r.stdout)['書く一覧']) fs.copyFileSync(from, to);
};
try {
  run('read-test-plan.mjs', planPath, '流すとしたすべての行', tmp);
  const runDir = run('make-run-list.mjs', tmp, 'テスト計画書のフォルダ', '2026-12-09-1030').stdout.trim();
  run('place-preconditions.mjs', tmp);
  run('copy-skill.mjs', tmp);
  run('record-script-results.mjs', tmp, '{"1":0}');
  run('make-prompts.mjs', 'runner', tmp);
  fs.writeFileSync(path.join(tmp, '実行役の返り値.md'), RECORD);
  place(run('record-run.mjs', tmp, '1-1'));
  fs.writeFileSync(path.join(tmp, '値を比べたケースの合否.json'), run('compare-expected-values.mjs', planPath, runDir).stdout);
  run('make-prompts.mjs', 'judge', tmp);
  const answer = (ケース, 行, 引用) => ({ ケース, シナリオ: '1', 何回目: 1, 合否: '合格', 根拠: { パス: '1-1-実行の記録.md', 行, 引用 } });
  const answers = `${JSON.stringify([answer('5', 2, '1-1、2-1、2-2、3-1、3-2、4-1'), answer('6', 17, 'エラーと警告の行の一覧を作った'), answer('7', 5, 'ログの要約')], null, 2)}\n`;
  for (const n of [1, 2]) fs.writeFileSync(path.join(tmp, `判定者の返り値-${n}.json`), answers);
  place(run('save-answers.mjs', tmp, '1', '2'));
  fs.writeFileSync(path.join(tmp, '判定の結果.json'), run('check-judgments.mjs', planPath, runDir, `${runDir}/判定者の返り値-1.json`, `${runDir}/判定者の返り値-2.json`).stdout);
  place(run('write-judgment-record.mjs', tmp));
  // 架空の入力を消し、最終出力だけを見本に残す
  for (const rel of [`${skill}/SKILL.md`, `${skill}/scripts`, planPath]) fs.rmSync(path.join(out, rel), { recursive: true, force: true });
  process.stdout.write(`書いた: ${path.join(out, runDir)}\n`);
} catch (e) {
  process.stderr.write(`${e.message}\n`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
