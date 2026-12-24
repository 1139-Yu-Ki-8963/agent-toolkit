#!/usr/bin/env node
// 目的: 調べるスキルのいちばん新しい日時のフォルダの画面の見た目の現状調査結果.json を写し、画面で測った値、値の使いみちごとの見つかり方の判定、画面に出た部品、測った画面、測れなかった画面を追加した補った版を、新しい日時のフォルダに書き、画面の写真を結果のフォルダの 画面の写真/ に写す。元の結果は書き換えない
// 引数: "<元の結果のフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>" "<開始日時 YYYY-MM-DDTHH:MM:SS>"
// 読むもの: <元の結果のフォルダ>/画面の見た目の現状調査結果.json、<一時フォルダのパス>/測定の一覧.json と、その一覧が指す測定の JSON と写真、references/ の 測定の一覧.schema.json と 測定の結果.schema.json(temp-json.mjs 経由)、画面の見た目の現状調査結果.schema.json(inventory-file.mjs 経由)、assets/ の 値の使いみちの表.json と 部品の使いみちの表.json と、その形のファイル(read-asset.mjs 経由)
// 書くもの: <結果のフォルダ>/画面の見た目の現状調査結果.json、<結果のフォルダ>/画面の写真/<番号>-<名前>.png、<結果のフォルダ>/.gitignore。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は元の結果が古い形か、形のファイルに合わないか、結果のフォルダが既にある。2 は呼び出しの誤りか、読めないか書けないか、一時フォルダの JSON か assets/ の設定が形のファイルに合わないか確かめられない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberMeasure } from './content-id.mjs';
import { INVENTORY_NAME, InventoryError, readInventory, writeInventory } from './inventory-file.mjs';
import { groupParts } from './group-parts.mjs';
import { factsOf, mergeFindings, mergeValues } from './merge-measured.mjs';
import { AssetError } from './read-asset.mjs';
import { readTemp, TempError } from './temp-json.mjs';
import { FINDINGS_KEY } from './usage-table.mjs';

export const PHOTO_DIR = '画面の写真';
// 画面のパスは「/」や「?」を持ち、ファイルの名前にできないので、名前に使えない字の並びを「-」1 つに置き換える
const slug = (p) => String(p).replace(/^\/+/, '').replace(/[^\w぀-ヿ一-鿿-]+/g, '-').replace(/^-+|-+$/g, '') || 'root';

// 元の結果(オブジェクト)と測定の一覧(測定のフォルダの読み込み済みの形)から、補った版のオブジェクトと、写す写真の一覧を作る。ファイルを書かない
export function augment(original, measured, ctx) {
  const facts = factsOf(measured.測った画面);
  const next = JSON.parse(JSON.stringify(original));
  next.値 = mergeValues(original.値, facts);
  next[FINDINGS_KEY] = mergeFindings(original[FINDINGS_KEY], facts);
  const photos = [];
  const shots = measured.測った画面.map((s, i) => {
    const rel = `${PHOTO_DIR}/${String(i + 1).padStart(3, '0')}-${slug(s.画面のパス)}.png`;
    photos.push({ 元: s.写真ファイル, 先: rel });
    return { 画面のパス: s.画面のパス, 利用者: s.利用者, 最終のパス: s.最終のパス, 幅: s.幅, 高さ: s.高さ, 測った要素の数: s.要素.length, 写真: rel };
  });
  next.画面の測定 = numberMeasure({
    版: 'screenMeasure/v1',
    元の結果のフォルダ: ctx.originalName,
    日時: ctx.nowText,
    測った画面: shots,
    測れなかった画面: measured.測れなかった画面,
    画面に出た部品: groupParts(measured.測った画面),
  });
  return { next, photos };
}

// 一時フォルダの測定の一覧を、要素まで読み込んだ形にする
export function loadMeasured(temp) {
  const list = readTemp('測定の一覧', path.join(temp, '測定の一覧.json'));
  return {
    測れなかった画面: list.測れなかった画面,
    測った画面: list.測った画面.map((s) => ({ ...s, 要素: readTemp('測定の結果', path.join(temp, s.結果ファイル)).要素, 写真ファイル: path.join(temp, s.写真ファイル) })),
  };
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 4) return stop(2, 'build-augmented.mjs の引数が 4 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/build-augmented.mjs" "<元の結果のフォルダ>" "<一時フォルダのパス>" "<結果のフォルダ>" "<開始日時>" の形で、もう一度実行する。');
  const [orig, temp, out, nowText] = argv;
  if (fs.existsSync(path.join(out, INVENTORY_NAME))) return stop(1, `結果のフォルダ ${out} に、補った版が既にある。`, '1 分待ってから、もう一度依頼する。');
  try {
    const original = readInventory(path.join(orig, INVENTORY_NAME));
    const { next, photos } = augment(original, loadMeasured(temp), { originalName: `design-inventory-results/${path.basename(orig)}`, nowText });
    fs.mkdirSync(path.join(out, PHOTO_DIR), { recursive: true });
    fs.writeFileSync(path.join(out, '.gitignore'), '*\n');
    for (const p of photos) fs.copyFileSync(p.元, path.join(out, p.先));
    writeInventory(path.join(out, INVENTORY_NAME), next);
    console.log(`書いた: ${path.join(out, INVENTORY_NAME)}`);
    return 0;
  } catch (e) {
    if (e instanceof InventoryError) return stop(1, e.reason, e.next);
    if (e instanceof TempError || e instanceof AssetError) return stop(2, e.reason, e.next);
    return stop(2, `build-augmented.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダの測定の一覧.json と結果のフォルダの権限を確かめてから、もう一度依頼する。');
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
