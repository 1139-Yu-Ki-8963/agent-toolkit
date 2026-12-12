#!/usr/bin/env node
// 目的: 「上書きと削除の一覧」の削除の件(試しのファイルの置き場 work/.e2e/try-files/ と、cases/<工程>/<工程>-<ID>.e2e.ts のテストのファイル)を消す(step 3-8)
// 引数: <工程> "<消すパス>"...(<e2e のフォルダ> をカレントのフォルダにして実行する。消すパスは e2e のフォルダからのパスで、work/.e2e/try-files か cases/<工程>/<工程>-<ID>.e2e.ts の形だけを受ける)
// 読むもの: なし
// 書くもの: 消すパスのファイルとフォルダを消す。標準出力に、消したパスごとの「消した: <パス>」の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて消した(はじめからないパスも消したとする)。1 は消せないパスがある。2 は呼び出しの誤り(消すパスが受ける形でない)
import fs from 'node:fs';
import { e2ePath } from './e2e-layout.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [stage, ...paths] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを消さないため。
if (!stage || paths.length === 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, 'ファイルを消すスクリプトの呼び出しが誤っている(引数が <工程> と 1 つ以上の "<消すパス>" でない)。', 'node "<SKILL.md があるフォルダ>/scripts/remove-test-files.mjs" <工程> "<消すパス>"... を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。');
}
// 消してよい置き場は、定義 assets/e2e-layout.json の置き場から作る。末尾の / を外して、引数の形と比べる。
const TRY = e2ePath('', 'work/.e2e/try-files/**').replace(/\/$/, '');
const CASES = e2ePath('', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// テストのファイルの名前は <工程>-<ID>.e2e.ts で、ID は区切りの字を持たない。
const TEST_FILE = new RegExp(`^${escape(CASES)}/${escape(stage)}-[^/\\\\]+\\.e2e\\.ts$`);
const bad = paths.filter((p) => p.replace(/\/$/, '') !== TRY && !TEST_FILE.test(p));
if (bad.length > 0) stop(2, `消すパス ${bad.join('、')} が、試しのファイルの置き場 ${TRY} か、テストのファイル ${CASES}/${stage}-<ID>.e2e.ts の形でない。`, '「上書きと削除の一覧」の削除の件のパスだけを渡して、もう一度実行する。');
const failed = [];
for (const p of paths) {
  try { fs.rmSync(p, { recursive: true, force: true }); console.log(`消した: ${p}`); } catch (e) { failed.push(`${p}(${e.code ?? e.message})`); }
}
if (failed.length > 0) stop(1, `${failed.join('、')} を消せない。`, 'そのパスの権限を確かめてから、もう一度実行する。');
process.exit(0);
