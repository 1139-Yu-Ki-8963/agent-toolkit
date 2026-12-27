#!/usr/bin/env node
// 目的: ユーザーが直さないと決めたずれを、理由と指紋を付けて、直さないと決めたずれの一覧に追加する。同じ画面の同じ指紋の件は、番号と識別を残して、理由と決めた日を新しい値に替える
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/選んだ指摘.json、<プロジェクトのフォルダ>/ui-check-results/直さないと決めたずれの一覧.json(あるとき)
// 書くもの: 直さない指摘が 1 件以上のときだけ、<プロジェクトのフォルダ>/ui-check-results/直さないと決めたずれの一覧.json
// 終了コード: 0 は書いたか、追加する件がない。2 は引数か読む JSON の誤りか、書けないか、想定していない誤り
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { onUnexpected, readChecked, stop, writeChecked } from './checked-json.js';
import sarif from './sarif-findings.js';
import { SKIP_LIST } from './select-misalignments.mjs';

onUnexpected('append-skipped.mjs');
const tmp = process.argv[2];
if (!tmp || process.argv.length !== 3) stop(2, 'append-skipped.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/append-skipped.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘');
if (chosen.skip.length === 0) { console.log('書かなかった: 追加する件が 0 件'); process.exit(0); }
const file = path.join(chosen.project, SKIP_LIST);
const rows = fs.existsSync(file) ? readChecked(file, '直さないと決めたずれの一覧', { next: `${file} の外れの行の欄を直してから、もう一度依頼する。` }).記録 : [];
const day = sarif.today();
let last = Math.max(0, ...rows.map((x) => Number(x.番号.slice(1))));
for (const x of chosen.skip) {
  const old = rows.find((y) => y.画面のパス === chosen.screen && y.指紋 === x.fingerprint);
  if (old) Object.assign(old, { 呼び名: x.name, 理由: x.reason, 決めた日: day });
  // 識別は、作り直しても同じ値になるように、画面と指紋だけから作る
  else rows.push({ 番号: `A${String(++last).padStart(3, '0')}`, 識別: crypto.createHash('sha256').update(`${chosen.screen}\n${x.fingerprint}`).digest('hex'), 画面のパス: chosen.screen, 指紋: x.fingerprint, 呼び名: x.name, 理由: x.reason, 決めた日: day });
}
fs.mkdirSync(path.dirname(file), { recursive: true });
writeChecked(file, { 記録: rows }, '直さないと決めたずれの一覧');
console.log(`書いた: ${file}`);
