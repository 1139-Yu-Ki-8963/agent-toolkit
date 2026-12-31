#!/usr/bin/env node
// 目的: 確定した入力から、調べる画面、e2e/ のフォルダ、利用者の順、DESIGN.md を決め、e2e/ の 3 つのファイルがそろうかを確かめて、調べる範囲を書く。前の一覧があるときは、その一覧が持つ画面と利用者を使う
// 引数: --tmp "<一時フォルダ>" --project "<作業フォルダ>" --screen "<画面のパス>"(画面ごとに 1 つ) [--e2e "<フォルダ>"] [--user "<利用者の名前>"] [--parts "<開く部品の名前>"] [--design "<DESIGN.md>"] [--end 報告まで|修正まで] [--previous "<前の一覧>"] [--line "<番号>=<案の番号>"(選んだ線ごとに 1 つ)]
// 読むもの: <e2e/ のフォルダ>/e2e.config.ts と lib/run-e2e.mjs(あるかだけ)、lib/users.mjs(利用者の名前と権限のグループだけ)、前の一覧、references/ の形のファイル
// 書くもの: <一時フォルダ>/調べる範囲.json
// 終了コード: 0 は書いた。6 は書いて、前の一覧がある(調べ直しへ進む)。2 は、引数の誤りか、e2e/ のファイルがないか、前の一覧を読めない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { TempError, judged, parseArgs, readList, runMain, send } from './alignment-list.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { listUsers, missingFiles } from './measure-screens.mjs';

export const MAX_SCREENS = 10;
// ファイルの名前に使えるように、パスの「?」と「#」から後ろを除き、「/」の区切りを「-」に替える
export const screenName = (p) => p.replace(/[?#].*$/, '').split('/').filter(Boolean).join('-') || 'top';

export async function decide({ project, screens = [], e2e = null, user = null, parts = null, design = null, end = '報告まで', previous = null, lines = [] }) {
  const root = path.resolve(project);
  const guide = path.resolve(root, design ?? 'DESIGN.md');
  const facts = { 作業フォルダ: root, 終わり方: end, 線: lines, 画面: null, e2e: null, 足りない: null, 名簿: null, 利用者: user || null, 前の利用者: null, DESIGN: design ? guide : null };
  // 分かった値を足して、決まりに渡す。止まるときの文は、決まり/まとめ.sql/調べる入力の確かめ.sql が決める
  const judge = (more) => judged('決まり/まとめ.sql/調べる入力の確かめ.sql', Object.assign(facts, more));
  judge({});
  const list = previous ? readList(path.resolve(previous)) : null;
  const asked = list ? [list.props.画面のパス] : [...new Set(screens)];
  const folder = list ? list.e2e : path.resolve(root, e2e ?? 'e2e');
  judge({ 画面: asked, e2e: folder, 足りない: missingFiles(folder), 前の利用者: list?.props.利用者 ?? null });
  judge({ 名簿: await listUsers(folder, { all: true }) });
  const users = list ? [list.props.利用者] : user ? [user] : await listUsers(folder);
  const chosen = lines.map((l) => { const [番号, 案] = l.split('=').map(Number); return { 番号, 案 }; });
  // 同じ名前になる画面(/a-b と /a/b)の出力が重ならないように、2 つ目から番号を付ける
  const used = new Map();
  const named = asked.slice(0, MAX_SCREENS).map((p, i) => { const n = screenName(p); const k = (used.get(n) ?? 0) + 1; used.set(n, k); return { id: `S${i + 1}`, パス: p, 名前: k > 1 ? `${n}-${k}` : n }; });
  return { 作業フォルダ: root, e2eのフォルダ: folder, 画面の一覧: named, 調べない画面: asked.slice(MAX_SCREENS), 利用者の一覧: users, DESIGNのパス: fs.existsSync(guide) ? guide : null, 開く部品の指定: parts, 終わり方: end, 前の一覧のパス: previous ? path.resolve(previous) : null, 選んだ線: chosen };
}

async function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/decide-inputs.mjs --tmp "<一時フォルダ>" --project "<作業フォルダ>" --screen "<画面のパス>"', ['tmp', 'project', 'screen', 'e2e', 'user', 'parts', 'design', 'end', 'previous', 'line']);
  if (a.project.length !== 1) throw new TempError('引数 --project が 1 つでない');
  const scope = await decide({ project: a.project[0], screens: a.screen, e2e: a.e2e[0], user: a.user[0], parts: a.parts[0] ?? null, design: a.design[0], end: a.end[0], previous: a.previous[0], lines: a.line });
  send('調べる範囲', path.join(a.tmp, '調べる範囲.json'), scope);
  if (scope.前の一覧のパス) return 6;
  console.log(`調べる画面: ${scope.画面の一覧.map((s) => `${s.id} ${s.パス}`).join('、')}`);
  if (scope.調べない画面.length > 0) console.log(`1 回の上限 ${MAX_SCREENS} 画面を超えたので調べない画面: ${scope.調べない画面.join('、')}`);
  console.log(`利用者の順: ${scope.利用者の一覧.join('、')}`);
  console.log(`DESIGN.md: ${scope.DESIGNのパス ?? 'なし'}`);
  return 0;
}

if (直接か(import.meta.url)) runMain(main);
