#!/usr/bin/env node
// 目的: テストが使う、形のファイルに合う比べた結果、撮影の計画、基準の記録の見本を作る部品
// 引数: なし(import して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品)
import { identityOf, screenId, sha256 } from '../vrt-lib.mjs';

export const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };

// 形のファイル「比べた結果」に合う項目 1 件。n は 1 から数える通し番号。
export function fullItem(n, status, extra = {}) {
  const url = `/p${n}`;
  return {
    identity: sha256(`r${n}`), number: `R${String(n).padStart(3, '0')}`, baselineIdentity: identityOf(url, 1280, 'light'), id: `p${n}-1280px-light`, screen: screenId(url), url, width: 1280, scheme: 'light',
    status, diffPixels: 0, diffRatio: 0, baselineSize: null, currentSize: null, box: null, baselineFile: null, currentFile: null, diffFile: null, baselineSha256: null, currentSha256: null, note: '備考', ...extra,
  };
}

// 形のファイル「比べた結果」に合う結果。件数は、項目から数える。
export function fullResult(items, mode = '比べる') {
  const same = items.filter((i) => i.status === '同じ').length;
  const diff = items.filter((i) => i.status === '差あり' || i.status === '大きさが違う').length;
  return { version: 1, mode, environment: ENV, summary: { total: items.length, same, diff, other: items.length - same - diff }, items };
}

// 形のファイル「撮影の計画」に合う計画(写真なし)。
export const fullPlan = (e2eDir, mode = '比べる') => ({ mode, e2eDir, repeats: 1, captures: [] });

// 形のファイル「基準の記録」に合う記録。items は { identity, width, scheme, file, sha256, imageWidth, imageHeight } の配列。
export function fullManifest(url, environment, items = []) {
  return {
    version: 1, url, screen: screenId(url), environment,
    items: items.map((i, k) => ({ number: `V${String(k + 1).padStart(3, '0')}`, truncated: false, ...i })),
    masks: [], approvals: [],
  };
}
