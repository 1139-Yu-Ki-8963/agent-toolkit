#!/usr/bin/env node
// 目的: 書いた画面のファイルの中身が、書いた直後のハッシュと同じで、直さないと決めたずれの一覧と、直しの承認の記録が、形のファイルに合い、この回の件を持つかを確かめる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json、選んだ指摘.json、承認する直し.json、元のファイルの一覧.json(書いたファイルがあるとき)、書いた画面のファイル、<プロジェクトのフォルダ>/ui-check-results/直さないと決めたずれの一覧.json と 整列の直しの承認の記録.json
// 書くもの: なし
// 終了コード: 0 は同じ。1 は、ファイルがないか、中身が違うか、この回の件がない。2 は引数か読む JSON の誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { approvalFile, readRecord } from './approval-record.mjs';
import { shaOf } from './build-fix-plan.mjs';
import { onUnexpected, readChecked, stop } from './checked-json.js';
import { SKIP_LIST } from './select-misalignments.mjs';

onUnexpected('check-written.mjs');
const tmp = process.argv[2];
if (!tmp || process.argv.length !== 3) stop(2, 'check-written.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-written.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const NEXT = '同じファイルに書くほかの処理がないかを確かめてから、もう一度依頼する。';
const read = (name) => readChecked(path.join(tmp, `${name}.json`), name);
const targets = read('直しの案').files.filter((f) => f.status === '書く'), chosen = read('選んだ指摘');
const wrote = targets.length ? read('元のファイルの一覧') : [];
for (const f of targets) {
  if (!fs.existsSync(f.path)) stop(1, `書いた ${f.path} がない。`, NEXT);
  if (shaOf(f.path) !== wrote.find((x) => x.path === f.path)?.written) stop(1, `${f.path} の中身が、この回に書いた中身と違う。`, NEXT);
}
if (chosen.skip.length) {
  const file = path.join(chosen.project, SKIP_LIST);
  const rows = readChecked(file, '直さないと決めたずれの一覧').記録;
  const lost = chosen.skip.filter((x) => !rows.some((y) => y.画面のパス === chosen.screen && y.指紋 === x.fingerprint));
  if (lost.length) stop(1, `${file} に、直さないと決めたずれ ${lost.map((x) => x.number).join('、')} がない。`, NEXT);
}
const file = approvalFile(chosen.project);
const hashes = readRecord(file).記録.at(-1).ファイル.map((x) => x.直しの組のハッシュ);
if (hashes.join() !== read('承認する直し').map((x) => x.edits).join()) stop(1, `${file} の最後の件が、この回に承認した直しと違う。`, NEXT);
