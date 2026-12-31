#!/usr/bin/env node
// 目的: 測れた画面ごとに、整列の指摘の一覧と整列のレポートを組み立て、出力先に書く。中身の違う同名のファイルがあるときは、書かずに上書きの確認が要ると伝える。中身が同じファイルは書かない。今回の計測で見つからなくなった「直さない」の記録は、レポートに出して、直さないと決めたずれの一覧から消す
// 引数: --tmp "<一時フォルダ>" [--overwrite yes](中身の違うファイルを上書きしてよいとユーザーが答えたときだけ付ける)
// 読むもの: <一時フォルダ>/ の 調べる範囲.json、計測の結果.json、ずれの候補の一覧.json、決まった候補の一覧.json(候補が 0 件のときは読まない)、直す場所の記入.json(指摘が 0 件のときは読まない)、写真/、<作業フォルダ>/ui-check-results/直さないと決めたずれの一覧.json(あるとき)、出力先の同名のファイル
// 書くもの: <e2e/ のフォルダ>/reports/<画面の名前>.整列の指摘の一覧.json、<画面の名前>.整列のレポート.html、<一時フォルダ>/書いたファイルの記録.json、消す記録があるときだけ <作業フォルダ>/ui-check-results/直さないと決めたずれの一覧.json
// 終了コード: 0 は 1 つ以上のファイルを書いた。3 は、すべて同じ中身なので書かなかった。4 は、中身の違うファイルがあり、上書きの確認が要る(標準出力に、そのパスを 1 行ずつ出す)。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { countsOf, describe, listOf, nameOf, parseArgs, placesFrom, readPhotos, receive, renderReport, resultOf, runMain, send, sha256 } from './alignment-list.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { mergeCandidates } from './build-candidates.mjs';
import { WIDTHS } from './measure-screens.mjs';

const skipFile = (project) => path.join(project, 'ui-check-results', '直さないと決めたずれの一覧.json');
const readRecords = (project) => (fs.existsSync(skipFile(project)) ? receive('直さないと決めたずれの一覧', skipFile(project), `${skipFile(project)} の外れの欄を直してから、もう一度依頼する`).記録 : []);
// 直さないと決めたずれの、指紋 → 理由
export const readSkipped = (project, screen) => new Map(readRecords(project).filter((x) => x.画面のパス === screen).map((x) => [x.指紋, x.理由]));

// 今回の計測で見つからなくなった「直さない」の記録。どれがそうかは、決まり/まとめ.sql/当たらなくなった記録.sql が決める
export function staleRecords(project, screen) {
  const records = readRecords(project);
  const material = { 開けない: screen.開けなかった部品.length, 画面: screen.パス, 記録: records, 今回: mergeCandidates(screen).map((c) => c.指紋) };
  const { 位置 } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/当たらなくなった記録.sql', import.meta.url)), inputs: { 材料: { 中身: material } }, 守る: ['材料'] }).出す物;
  return 位置.map((i) => records[i]);
}

export const flatLines = (states) => states.flatMap((s) => s.線.map((l) => ({ 幅: s.幅, 開いた部品: s.開いた部品, ...l })));

// 画面 1 つの一覧と、番号ごとの写真を組み立てる。番号は、画面ごとに 1 から付ける
export function buildList({ screen, measured, found, settled, places, file, scope, photoDir }) {
  const mine = found.候補.filter((c) => c.id === screen.id && !settled.対象外.some((x) => x.番号 === c.番号));
  const photos = new Map();
  const results = mine.map((c, i) => {
    photos.set(i + 1, readPhotos(photoDir, c.幅ごと));
    return resultOf(i + 1, c, places.件.find((x) => x.番号 === c.番号) ?? null, { split: settled.人が決める件.includes(c.番号) });
  });
  const notes = found.参考.filter((c) => c.id === screen.id);
  const none = settled.対象外.filter((x) => found.候補.find((c) => c.番号 === x.番号)?.id === screen.id).map(({ 指紋, 理由 }) => ({ 指紋, 理由 }));
  const list = listOf(results, {
    画面のパス: screen.パス, 画面の名前: screen.名前, 利用者: screen.利用者, 幅の一覧: WIDTHS,
    ...placesFrom(file, { project: scope.作業フォルダ, e2e: scope.e2eのフォルダ, design: scope.DESIGNのパス }),
    回: 0, 属性がない操作: measured.属性がない操作, 記入: screen.記入, 線: flatLines(screen.測った状態),
    対象外: [...none, ...notes.map((c) => ({ 指紋: c.指紋, 理由: '2px 未満の参考' }))],
    参考: notes.map((c) => ({ 呼び名: nameOf(c), 実際の表示: describe(c) })),
    確かめていない: found.確かめていない.filter((x) => x.画面のパス === screen.パス).map((x) => x.内容),
  });
  return { list, photos };
}

export function writeOutputs(tmp, overwrite) {
  const load = (form, name) => receive(form, path.join(tmp, name));
  const scope = load('調べる範囲', '調べる範囲.json');
  const measured = load('計測の結果', '計測の結果.json');
  const found = load('ずれの候補の一覧', 'ずれの候補の一覧.json');
  const settled = found.候補.length > 0 ? load('決まった候補の一覧', '決まった候補の一覧.json') : { 指摘: [], 人が決める件: [], 対象外: [] };
  const places = settled.指摘.length + settled.人が決める件.length > 0 ? load('直す場所の記入', '直す場所の記入.json') : { 件: [] };
  const dir = path.join(scope.e2eのフォルダ, 'reports');
  const files = [];
  const screens = [];
  const gone = [];
  for (const screen of measured.画面.filter((s) => s.開けた)) {
    const listFile = path.join(dir, `${screen.名前}.整列の指摘の一覧.json`);
    const reportFile = path.join(dir, `${screen.名前}.整列のレポート.html`);
    const { list, photos } = buildList({ screen, measured, found, settled, places, file: listFile, scope, photoDir: path.join(tmp, '写真') });
    const text = `${JSON.stringify(list, null, 2)}\n`;
    const skipped = readSkipped(scope.作業フォルダ, screen.パス);
    const stale = staleRecords(scope.作業フォルダ, screen);
    gone.push(...stale.map((x) => x.識別));
    const html = renderReport({ list, version: sha256(text), listPlace: path.relative(scope.作業フォルダ, listFile).split(path.sep).join('/'), photos, skipped, stale });
    const { results, properties } = list.runs[0];
    const pair = [[listFile, text], [reportFile, html]].map(([file, body]) => {
      // 使う人が置いた中身を黙って消さないように、書く前に、今の中身を読んで比べる
      const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      return { file, body, status: now === null ? '新しく書いた' : now === body ? '変更なし' : '上書きした' };
    });
    files.push(...pair);
    screens.push({ パス: screen.パス, 名前: screen.名前, 一覧: listFile, レポート: reportFile, 一覧のハッシュ: sha256(text), レポートのハッシュ: sha256(html), 一覧の状態: pair[0].status, レポートの状態: pair[1].status, ...countsOf(results, properties.参考), 選べる指摘: results.filter((r) => !r.properties.直せない理由 && !skipped.has(r.partialFingerprints['uiAlignment/v1'])).length });
  }
  const { 止める } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/上書きの確認.sql', import.meta.url)), made: { 入力: { 上書き: Boolean(overwrite), 状態: files.map((f) => f.status) } } }).出す物;
  if (止める.番号.length > 0) return { code: 止める.終了, differ: 止める.番号.map((i) => files[i].file) };
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) if (f.status !== '変更なし') fs.writeFileSync(f.file, f.body);
  for (const s of screens) receive('整列の指摘の一覧', s.一覧, 'スキルを入れ直してから、もう一度依頼する', 1);
  if (gone.length > 0) send('直さないと決めたずれの一覧', skipFile(scope.作業フォルダ), { 記録: readRecords(scope.作業フォルダ).filter((x) => !gone.includes(x.識別)) });
  const skippedScreens = [...measured.画面.filter((s) => !s.開けた).map((s) => ({ パス: s.パス, 理由: s.理由 })), ...scope.調べない画面.map((p) => ({ パス: p, 理由: '1 回の上限 10 画面を超えた' }))];
  send('書いたファイルの記録', path.join(tmp, '書いたファイルの記録.json'), { 画面: screens, 調べなかった画面: skippedScreens });
  return { code: files.some((f) => f.status !== '変更なし') ? 0 : 3 };
}

function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/write-outputs.mjs --tmp "<一時フォルダ>" [--overwrite yes]', ['tmp', 'overwrite']);
  const r = writeOutputs(a.tmp, a.overwrite[0] === 'yes');
  for (const f of r.differ ?? []) console.log(f);
  return r.code;
}

if (直接か(import.meta.url)) runMain(main);
