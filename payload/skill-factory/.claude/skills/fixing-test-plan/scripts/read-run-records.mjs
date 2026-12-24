#!/usr/bin/env node
// 目的: 直すケースの 1 件ごとに、そのケースを「含むケース」に持つシナリオの、実行の回数の分の実行の記録を、判定の記録があるフォルダの直下から読み、見出し「## 中止した step」の値と、中止したときの中止の理由の文を取り出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/読んだ判定の記録.json と 読んだテスト計画書.json、<判定の記録があるフォルダ>/<シナリオの番号>-<何回目か>-実行の記録.md。形の確かめのための references/ の、読んだ判定の記録.schema.json、読んだテスト計画書.schema.json、読んだテスト計画書.つながり.json、実行の記録の中止の理由.schema.json、実行の記録の中止の理由.つながり.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: <一時フォルダのパス>/実行の記録の中止の理由.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は取り出した。1 は中止(読めない実行の記録がある、見出し「## 中止した step」かその値がない、読む JSON か書いた JSON が形に合わない)。2 は引数の誤りか、形の確かめを実行できない(Ajv 一式がない)
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, writeJson, joinList } from './lib-plan.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) usage('node scripts/read-run-records.mjs "<一時フォルダのパス>"');
const record = readJson(tmp, FILES.record);
const plan = readJson(tmp, FILES.plan);
const scenarios = plan['シナリオテストの表'];

// 見出し「## <名前>」の下の、空でない行(次の「## 」の行の前まで)
const section = (lines, name) => {
  const i = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (i < 0) return null;
  const out = [];
  for (let k = i + 1; k < lines.length && !lines[k].startsWith('## '); k++) if (lines[k].trim() !== '') out.push(lines[k]);
  return out;
};

const unreadable = [];
const broken = [];
const cases = record['直すケースの番号'].map((n) => {
  const judged = record['ケースごとの判定'].find((j) => j['ケースの番号'] === n);
  const row = plan['直すケース'].find((r) => r['番号'] === n);
  const scn = Array.isArray(scenarios) ? scenarios.find((s) => s['含むケース'].split('、').map((x) => x.trim()).includes(n)) : null;
  // 実行の記録を読まないケースは、実行の記録を「なし」にし、その理由を添える
  let none = null;
  if (judged['実施したか'] === '未実施') none = '判定の記録で未実施';
  else if (row['確かめ方'] === 'スクリプトで確かめる') none = '確かめ方が「スクリプトで確かめる」';
  else if (!Array.isArray(scenarios)) none = 'テスト計画書に章「シナリオテストの表」がない';
  else if (!scn) none = 'シナリオテストの表の「含むケース」にない';
  if (none) return { ケースの番号: n, シナリオの番号: 'なし', 実行の記録: 'なし', なしの理由: none };
  const times = Math.max(1, Number(scn['実行の回数']) || 1);
  const runs = [];
  for (let k = 1; k <= times; k++) {
    const name = `${scn['シナリオの番号']}-${k}-実行の記録.md`;
    const shown = `${record['判定の記録があるフォルダ']}/${name}`;
    let text;
    try { text = fs.readFileSync(path.join(record['判定の記録があるフォルダの絶対パス'], name), 'utf8'); } catch { unreadable.push(shown); continue; }
    const lines = text.split('\n');
    const stopped = section(lines, '中止した step');
    if (!stopped || stopped.length === 0) { broken.push(shown); continue; }
    const value = stopped.join(' ').trim();
    // 中止したときは、「## チャットへの表示」の「**step <番号> で中止しました**」の塊の「- 理由:」の行を中止の理由とする
    let reason = 'なし';
    if (value !== 'なし') {
      const shownLines = section(lines, 'チャットへの表示') ?? [];
      // step の番号は記録ごとに違うので、番号の所だけをどの文字でも受けて、中止の表示の見出しを探す
      const at = shownLines.findIndex((l) => /^\*\*step \S+ で中止しました\*\*/.test(l.trim()));
      const r = at < 0 ? null : shownLines.slice(at + 1).find((l) => l.trim().startsWith('- 理由:'));
      if (r) reason = r.trim().slice('- 理由:'.length).trim();
    }
    runs.push({ パス: shown, '中止した step': value, 中止の理由: reason });
  }
  return { ケースの番号: n, シナリオの番号: scn['シナリオの番号'], 実行の記録: runs, なしの理由: 'なし' };
});
if (unreadable.length > 0) stop(`${joinList(unreadable)} を読めない。`, '判定の記録があるフォルダに実行の記録があるかを確かめてから、もう一度実行する。');
if (broken.length > 0) stop(`${joinList(broken)} が、見出し「## 中止した step」と、その下の値を持たない。`, 'testing-skill-with-template が書いた実行の記録かを確かめてから、もう一度実行する。');
try { writeJson(tmp, FILES.runs, { ケース: cases }); } catch { stop(`${tmp} に書けない。`, '一時ファイルを置くフォルダ(環境変数 TMPDIR のフォルダ)に書けるかを確かめてから、もう一度実行する。'); }
