#!/usr/bin/env node
// 目的: ユーザーが直さないと決めた崩れを、理由と指紋を付けて、直さないと決めた崩れの一覧に追加する。同じ部品の同じ指紋の件は、新しい理由に置き換える
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/選んだ指摘.json、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた崩れの一覧.json(あるとき)
// 書くもの: 直さない指摘が 1 件以上のときだけ、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた崩れの一覧.json
// 終了コード: 0 は書いたか、追加する件がない。2 は引数か読む JSON の誤りか、書けないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { onUnexpected, readChecked, stop, writeChecked } from './checked-json.js';
import { SKIP_LIST } from './select-breaks.mjs';

onUnexpected('append-skipped-breaks.mjs');
const tmp = process.argv[2];
if (!tmp || process.argv.length !== 3) stop(2, 'append-skipped-breaks.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/append-skipped-breaks.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const chosen = readChecked(path.join(tmp, '選んだ指摘.json'), '選んだ指摘');
if (chosen.skip.length === 0) { console.log('書かなかった: 追加する件が 0 件'); process.exit(0); }
const file = path.join(chosen.project, SKIP_LIST);
const old = fs.existsSync(file) ? readChecked(file, '直さないと決めた崩れの一覧', { next: `${file} の外れの行の欄を直してから、もう一度依頼する。` }).記録 : [];
const d = new Date(), two = (n) => String(n).padStart(2, '0');
const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const added = chosen.skip.map((x) => ({ 部品の名前: chosen.part, 種類: x.kind, 問題: x.problem, 理由: x.reason, 指紋: x.fingerprint, 決めた日: day }));
const same = (a) => added.some((b) => a.部品の名前 === b.部品の名前 && a.指紋 === b.指紋);
fs.mkdirSync(path.dirname(file), { recursive: true });
writeChecked(file, { 記録: [...old.filter((x) => !same(x)), ...added] }, '直さないと決めた崩れの一覧');
console.log(`書いた: ${file}`);
