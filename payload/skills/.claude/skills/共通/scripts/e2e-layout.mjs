#!/usr/bin/env node
// 目的: assets/e2e-layout.json(e2e/ の決まりの定義)を読み、ほかのスクリプトに、定義の置き場のパスと、公開パスの頭と試しのファイルの持ち主の決まりを渡す部品
// 引数: なし(import して使う)
// 読むもの: このスクリプトの 1 つ上のフォルダの assets/e2e-layout.json、共通/scripts/決まり/まとめ.sql/試しの持ち主.sql
// 書くもの: なし
// 終了コード: なし
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from './shared/確かめる.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const LAYOUT_PATH = スキル.part(path.join(スキル.dir(), 'assets', 'e2e-layout.json'));
export const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf8'));

// 定義の置き場のパス(e2e/ からの相対)を、山かっこの値で埋めて e2e のフォルダの下のパスにする。定義にないパスは誤りとして投げる。
export function e2ePath(e2eDir, pattern, values = {}) {
  if (!layout.places.some((p) => p.path === pattern)) throw new Error(`置き場 ${pattern} が assets/e2e-layout.json にない。定義の places の path を使ってください。`);
  // 末尾の「/**」は「その下のすべて」という指定なので、フォルダのパスにする。
  const rel = pattern.replace(/\/\*\*$/, '/').replace(/<([^<>]+)>/g, (m, name) => {
    if (!(name in values)) throw new Error(`置き場 ${pattern} の <${name}> の値がない。e2ePath の values に ${name} の値を渡してください。`);
    return values[name];
  });
  return path.join(e2eDir, rel);
}

// 公開パスの頭の形(/ で始まり、/ で終わらず、空白と ? と # を持たない)。build-preparation-info.mjs の確かめと同じ正規表現で、形が崩れた値(/shop/、shop、空白を持つ値、/)を見分ける。
export const PUBLIC_PREFIX_SHAPE = /^\/[^\s?#]*[^/\s?#]$/u;

// テストケースの「画面:」の URL に、準備情報の 画面.facts の行「公開パスの頭」を付ける。頭が空か「なし」のとき、頭の形が崩れているとき、origin 付きの URL、/ で始まらない URL、// で始まる URL、頭で始まる URL(頭のあとが /、?、# か終わり)は、そのまま返す。
// 例: 頭が /shop で URL が /orders?page=2 なら /shop/orders?page=2、/shopping なら /shop/shopping。URL が https://app.example.com/shop/orders のように origin を持つときは、そのまま返す。
// 頭の形が崩れているとき(/shop/ は /shop//x を、shop は shop/x を作る)は、直さずに頭なしとして扱う。形の誤りは、準備情報の確かめが別に直し方を出す。
// app.open('/x') は、アプリの URL のパスを捨ててサーバーの頭から開くので、頭を付けた URL を開く。
export function withPublicPrefix(url, prefix) {
  if (typeof url !== 'string' || typeof prefix !== 'string') return url;
  if (!PUBLIC_PREFIX_SHAPE.test(prefix)) return url;
  if (!url.startsWith('/') || url.startsWith('//')) return url;
  if (url === prefix || ['/', '?', '#'].some((c) => url.startsWith(prefix + c))) return url;
  return prefix + url;
}

// 試しのテストのファイルの持ち主の工程と ID を返す。名前が 試し-<工程>-<ID>.e2e.* のファイルは名前から、旧い名前 試し-<ID>.e2e.* のファイルは中のテスト名「試し <工程>-<ID>」から決める。
// どちらでも決まらないとき(テスト名がないか、工程が 2 つ以上あるとき)と、名前が試しのファイルの形でないときは null。どの工程に決めるかは 決まり/まとめ.sql/試しの持ち主.sql が決め、ここは工程の候補を集める。
const judgeOwner = (名前の工程, テスト名の工程) => judgeSync({ rules: path.join(here, '決まり/まとめ.sql/試しの持ち主.sql'), inputs: { 事実: { 中身: { 名前の工程, テスト名の工程 } } } }).出す物;
export function tryFileOwner(name, text = '') {
  // 試しのテストのファイルの名前から、「試し-」と拡張子の間の字を取り出すため
  const rest = String(name).match(/^試し-(.+)\.e2e\.[a-z]+$/u)?.[1];
  if (!rest) return null;
  // 間の字が「<工程>-<ID>」の形のときに、工程と ID に分けるため
  const named = rest.match(/^(単体|結合|総合)-(.+)$/u);
  // 旧い名前のファイルの中のテスト名「試し <工程>-<ID>」から、ID がファイル名と同じ件の工程を集めるため
  const found = named ? [] : [...String(text).matchAll(/['"`]試し (単体|結合|総合)-([^\s'"`()]+)/gu)].filter((m) => m[2] === rest).map((m) => m[1]);
  const stage = judgeOwner(named?.[1] ?? null, found).持ち主;
  return stage === null ? null : { stage, id: named ? named[2] : rest };
}
// 工程が決まらない試しのファイルの違反と案内の文。スキルは、このファイルを消さない。
export const tryUnknown = () => judgeOwner(null, []).案内;
