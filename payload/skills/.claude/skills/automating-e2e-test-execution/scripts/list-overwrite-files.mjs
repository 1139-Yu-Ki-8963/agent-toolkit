#!/usr/bin/env node
// 目的: テストのファイルの案の JSON から(試しのファイルは、持ち主の工程がこの工程のものだけを削除の件にする)、テストのファイルを書く前に上書きか消すか作り直すファイルとフォルダを探し、「上書きと削除の一覧」を出す(step 3-6)。探す範囲は、cases/<工程>/ の直下と、work/results/ の下の all-1/、all-2/、single/、repeat/、retry/ の 5 つのフォルダと、試しのファイルの置き場 work/.e2e/try-files/ だけとする
// 引数: <工程> "<案の JSON>"(<e2e のフォルダ> をカレントのフォルダにして実行する。案の JSON は、step 3-1 で check-test-file-plan.mjs が合格にした JSON)
// 読むもの: 案の JSON(欄「戻ったとき」と「実行しない行」)、戻ったときが false のときの cases/<工程>/テストケースの場所.json が指す元のテストケースの JSON(欄「ID」だけ)、探す範囲のファイルとフォルダがあるか、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: なし(標準出力に、1 件 1 行で「<削除か上書きか作り直し>: <e2e のフォルダからのパス>」を出す。フォルダのパスは末尾に / を付ける。終了コード 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 はどの件も 0 件。2 は呼び出しの誤りか、読むファイルを読めない。4 は削除の件が 0 件で、上書きか作り直しの件が 1 件以上。5 は削除の件が 1 件以上
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { e2ePath, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { caseIds, placeFile } from './test-cases.mjs';

// 上書きする実行の結果のフォルダは、全行の実行、1 ファイルずつの実行、続けての実行、retries の実行の output だけとし、準備の検査の output(setup、prep)は残す。
const RESULT_DIRS = ['all-1', 'all-2', 'single', 'repeat', 'retry'];
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const NEXT_PLAN = 'step 3-1 で、テストのファイルの案を書き直し、check-test-file-plan.mjs で確かめてから、もう一度実行する。';

export function main(argv) {
  const [stage, json] = argv;
  // 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外を探さないため。
  if (argv.length !== 2 || !stage || !json || !/^[^/\\.][^/\\]*$/.test(stage)) stop(2, '上書きか消すファイルを探すスクリプトの呼び出しが誤っている(引数が <工程> と "<案の JSON>" の 2 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/list-overwrite-files.mjs" <工程> "<案の JSON>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。');
  let r;
  try { r = JSON.parse(fs.readFileSync(json, 'utf8')); } catch (e) { stop(2, `${json} を JSON として読めない(${e.code ?? e.message})。`, NEXT_PLAN); }
  if (r?.工程 !== stage) stop(2, `${json} の欄「工程」(${r?.工程 ?? 'なし'})が、引数の工程 ${stage} と違う。`, '引数の工程を、確定した依頼の工程にするか、' + NEXT_PLAN);
  if ((r.戻ったとき !== true && r.戻ったとき !== false) || !Array.isArray(r.実行しない行)) stop(2, `${json} の欄「戻ったとき」が true か false でないか、欄「実行しない行」が配列でない。`, NEXT_PLAN);
  const skips = r.実行しない行;
  const casesDir = e2ePath('', 'cases/<工程>/', { 工程: stage });
  const testFile = (id) => e2ePath('', 'cases/<工程>/<工程>-<ID>.e2e.ts', { 工程: stage, ID: id });
  const found = [];

  if (r.戻ったとき) {
    // 戻ったときは、この実行で書いたテストのファイルのうち、実行しない行にした行のファイルだけを消す。
    // ID が区切りの字を持つと cases/<工程>/ の外を指すので、その ID は探さない。
    for (const id of skips) if (typeof id === 'string' && /^[^/\\]+$/.test(id) && fs.existsSync(testFile(id))) found.push(['削除', testFile(id)]);
  } else {
    const place = placeFile('', stage);
    let ids;
    try { ids = caseIds('', stage); } catch (e) { stop(2, `${place} か、それが指す元のテストケースの JSON を読めない(${e.message})。`, '<e2e のフォルダ> をカレントのフォルダにしているかと、工程を確かめてから、もう一度実行する。'); }
    let names = [];
    try { names = fs.readdirSync(casesDir); } catch (e) { if (e.code !== 'ENOENT') stop(2, `${casesDir} を読めない(${e.code ?? e.message})。`, 'フォルダの権限を確かめてから、もう一度実行する。'); }
    const head = `${stage}-`, tail = '.e2e.ts';
    // テストのファイルを名前の順に並べ、一覧の順を毎回同じにするため
    for (const name of names.sort()) {
      if (!name.startsWith(head) || !name.endsWith(tail) || name.length <= head.length + tail.length) continue;
      const id = name.slice(head.length, -tail.length);
      const rel = path.join(casesDir, name);
      if (!fs.statSync(rel).isFile()) continue;
      found.push([ids.includes(id) && !skips.includes(id) ? '上書き' : '削除', rel]);
    }
    const tryDir = e2ePath('', 'work/.e2e/try-files/**');
    // この工程の試しのファイルだけを 1 件ずつ消す。工程が決まらないファイルは消さず、標準エラーに案内を出す。
    for (const name of fs.existsSync(tryDir) ? fs.readdirSync(tryDir).sort() : []) {
      const file = path.join(tryDir, name);
      if (!name.startsWith('試し-')) continue;
      // 名前が .e2e.ts で終わらないものを選び、消さずに案内するため
      if (!/\.e2e\.ts$/u.test(name) || !fs.statSync(file).isFile()) { console.error(`案内: ${file}: 試しのファイルの形(試し-<工程>-<ID>.e2e.ts のファイル)でないので、消さない。要らなければ e2e のフォルダの外に移す`); continue; }
      const owner = tryFileOwner(name, fs.readFileSync(file, 'utf8'));
      if (!owner) console.error(`案内: ${file}: ${TRY_UNKNOWN}`);
      else if (owner.stage === stage) found.push(['削除', file]);
    }
    const triage = e2ePath('', 'cases/<工程>/仕分け.json', { 工程: stage });
    if (fs.existsSync(triage)) found.push(['作り直し', triage]);
    const results = e2ePath('', 'work/results/**');
    for (const d of RESULT_DIRS) if (fs.existsSync(path.join(results, d))) found.push(['上書き', `${path.join(results, d)}/`]);
  }

  for (const [kind, p] of found) console.log(`${kind}: ${p}`);
  if (found.some(([k]) => k === '削除')) return 5;
  return found.length > 0 ? 4 : 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
