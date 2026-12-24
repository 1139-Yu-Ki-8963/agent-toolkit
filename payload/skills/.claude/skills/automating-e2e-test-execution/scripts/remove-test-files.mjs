#!/usr/bin/env node
// 目的: 「上書きと削除の一覧」の削除の件(この工程の試しのファイル work/.e2e/try-files/試し-<工程>-<ID>.e2e.ts と、cases/<工程>/<工程>-<ID>.e2e.ts のテストのファイル)を消す(step 3-8)
// 引数: <工程> "<消すパス>"...(<e2e のフォルダ> をカレントのフォルダにして実行する。消すパスは e2e のフォルダからのパスで、この工程の work/.e2e/try-files/ の試しのファイルか cases/<工程>/<工程>-<ID>.e2e.ts の形だけを受ける)
// 読むもの: なし
// 書くもの: 消すパスのファイルとフォルダを消す。標準出力に、消したパスごとの「消した: <パス>」の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて消した(はじめからないパスも消したとする。try-files の .e2e.ts のファイルでない「試し-」のものは、消さずに「案内: 」の行を出す)。1 は消せないパスがある。2 は呼び出しの誤り(消すパスが受ける形でない)
import fs from 'node:fs';
import { e2ePath, tryFileOwner } from './e2e-layout.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [stage, ...paths] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを消さないため。
if (!stage || paths.length === 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, 'ファイルを消すスクリプトの呼び出しが誤っている(引数が <工程> と 1 つ以上の "<消すパス>" でない)。', 'node "<SKILL.md があるフォルダ>/scripts/remove-test-files.mjs" <工程> "<消すパス>"... を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。');
}
// 消してよい置き場は、定義 assets/e2e-layout.json の置き場から作る。末尾の / を外して、引数の形と比べる。
const TRY = e2ePath('', 'work/.e2e/try-files/**').replace(/\/$/, '');
// テストのファイルの置き場を定義から作り、末尾の / を外すため
const CASES = e2ePath('', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
// パスの中の正規表現の記号を、ただの字として当てるために \ を付けるため
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// テストのファイルの名前は <工程>-<ID>.e2e.ts で、ID は区切りの字を持たない。
const TEST_FILE = new RegExp(`^${escape(CASES)}/${escape(stage)}-[^/\\\\]+\\.e2e\\.ts$`);
// 試しのファイルは、持ち主がこの工程のものだけを受ける。ないファイルは、名前がほかの工程のものでなければ、消したとする。
const TRY_FILE = new RegExp(`^${escape(TRY)}/試し-[^/\\\\]+\\.e2e\\.ts$`, 'u');
const ownTry = (p) => {
  if (!TRY_FILE.test(p)) return false;
  const exists = fs.existsSync(p);
  const owner = tryFileOwner(p.slice(TRY.length + 1), exists ? fs.readFileSync(p, 'utf8') : '');
  return owner ? owner.stage === stage : !exists;
};
// try-files の直下の「試し-」で始まるもののうち、.e2e.ts のファイルでないもの(ほかの拡張子のファイルとフォルダ)は、消さずに案内する
const oddTry = (p) => {
  // 引数のパスの末尾の / を外し、フォルダを指す書き方も同じに扱うため
  const q = p.replace(/\/+$/, '');
  // try-files の直下の「試し-」で始まるものでないか、その下の階層を指すパスを除くため
  if (!q.startsWith(`${TRY}/試し-`) || /[/\\]/.test(q.slice(TRY.length + 1))) return false;
  return !TRY_FILE.test(q) || (fs.existsSync(q) && fs.statSync(q).isDirectory());
};
const odd = paths.filter(oddTry);
const rest = paths.filter((p) => !odd.includes(p));
const bad = rest.filter((p) => !ownTry(p) && !TEST_FILE.test(p));
if (bad.length > 0) stop(2, `消すパス ${bad.join('、')} が、この工程の試しのファイル ${TRY}/試し-${stage}-<ID>.e2e.ts か、テストのファイル ${CASES}/${stage}-<ID>.e2e.ts の形でない。`, '「上書きと削除の一覧」の削除の件のパスだけを渡して、もう一度実行する。');
const failed = [];
for (const p of odd) console.log(`案内: ${p}: 試しのファイルの形(試し-<工程>-<ID>.e2e.ts のファイル)でないので、消さない。要らなければ e2e のフォルダの外に移す`);
for (const p of rest) {
  try { fs.rmSync(p, { recursive: true, force: true }); console.log(`消した: ${p}`); } catch (e) { failed.push(`${p}(${e.code ?? e.message})`); }
}
if (failed.length > 0) stop(1, `${failed.join('、')} を消せない。`, 'そのパスの権限を確かめてから、もう一度実行する。');
process.exit(0);
