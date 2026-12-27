#!/usr/bin/env node
// 目的: 確定した入力から、調べる画面、e2e/ のフォルダ、利用者の順、DESIGN.md を決め、e2e/ の 3 つのファイルがそろうかを確かめて、調べる範囲を書く。前の一覧があるときは、その一覧が持つ画面と利用者を使う
// 引数: --tmp "<一時フォルダ>" --project "<作業フォルダ>" --screen "<画面のパス>"(画面ごとに 1 つ) [--e2e "<フォルダ>"] [--user "<利用者の名前>"] [--parts "<開く部品の名前>"] [--design "<DESIGN.md>"] [--end 報告まで|修正まで] [--previous "<前の一覧>"] [--line "<番号>=<案の番号>"(選んだ線ごとに 1 つ)]
// 読むもの: <e2e/ のフォルダ>/e2e.config.ts と lib/run-e2e.mjs(あるかだけ)、lib/users.mjs(利用者の名前と権限のグループだけ)、前の一覧、references/ の形のファイル
// 書くもの: <一時フォルダ>/調べる範囲.json
// 終了コード: 0 は書いた。6 は書いて、前の一覧がある(調べ直しへ進む)。2 は、引数の誤りか、e2e/ のファイルがないか、前の一覧を読めない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { readList } from './alignment-list.mjs';
import { listUsers, missingFiles } from './open-in-e2e.mjs';
import { TempError, isMain, parseArgs, runMain, writeChecked } from './temp-json.mjs';

export const MAX_SCREENS = 10;
// ファイルの名前に使えるように、パスの「?」と「#」から後ろを除き、「/」の区切りを「-」に替える
export const screenName = (p) => p.replace(/[?#].*$/, '').split('/').filter(Boolean).join('-') || 'top';

export async function decide({ project, screens = [], e2e = null, user = null, parts = null, design = null, end = '報告まで', previous = null, lines = [] }) {
  const root = path.resolve(project);
  if (!fs.existsSync(root)) throw new TempError(`作業フォルダ ${root} がない`, '作業フォルダを確かめてから、もう一度依頼する');
  if (!['報告まで', '修正まで'].includes(end)) throw new TempError(`終わり方「${end}」が、「報告まで」と「修正まで」のどちらでもない`, '終わり方を「報告まで」か「修正まで」で書いて、もう一度依頼する');
  // 「5=2」のように、数字だけの番号と案を「=」でつないだ形だけを受ける
  const chosen = lines.map((l) => { const m = /^(\d+)=(\d+)$/.exec(l); if (!m) throw new TempError(`選んだ線「${l}」が、「<番号>=<案の番号>」の形でない`, '「選んだ線: 5 は案 2」の形で、もう一度依頼する'); return { 番号: Number(m[1]), 案: Number(m[2]) }; });
  let asked = [...new Set(screens)];
  let folder = path.resolve(root, e2e ?? 'e2e');
  let users = null;
  if (previous) {
    const list = readList(path.resolve(previous));
    asked = [list.props.画面のパス];
    folder = list.e2e;
    users = [list.props.利用者];
  }
  const bad = asked.filter((p) => !p.startsWith('/'));
  if (asked.length === 0 || bad.length > 0) throw new TempError(bad.length > 0 ? `画面のパス ${bad.join('、')} が、/ で始まらない` : '画面のパスがない', '画面のパスを、/orders の形で書いて、もう一度依頼する');
  const missing = missingFiles(folder);
  if (missing.length > 0) throw new TempError(`${folder} に、${missing.join('、')} がない`, 'setting-up-e2e-test-harness で e2e/ を作ってから、もう一度頼む');
  const known = await listUsers(folder, { all: true });
  if (user && !known.includes(user)) throw new TempError(`利用者「${user}」が、${folder}/lib/users.mjs にいない`, `利用者の名前を ${known.join('、')} のどれかにして、もう一度依頼する`);
  users ??= user ? [user] : await listUsers(folder);
  if (users.length === 0) throw new TempError(`${folder}/lib/users.mjs に、利用者が 1 人もいない`, 'generating-e2e-users-template で利用者を用意してから、もう一度依頼する');
  const guide = path.resolve(root, design ?? 'DESIGN.md');
  if (design && !fs.existsSync(guide)) throw new TempError(`DESIGN.md ${guide} がない`, 'DESIGN.md のパスを確かめてから、もう一度依頼する');
  // 同じ名前になる画面(/a-b と /a/b)の出力が重ならないように、2 つ目から番号を付ける
  const used = new Map();
  const named = asked.slice(0, MAX_SCREENS).map((p, i) => { const n = screenName(p); const k = (used.get(n) ?? 0) + 1; used.set(n, k); return { id: `S${i + 1}`, パス: p, 名前: k > 1 ? `${n}-${k}` : n }; });
  return { 作業フォルダ: root, e2eのフォルダ: folder, 画面の一覧: named, 調べない画面: asked.slice(MAX_SCREENS), 利用者の一覧: users, DESIGNのパス: fs.existsSync(guide) ? guide : null, 開く部品の指定: parts, 終わり方: end, 前の一覧のパス: previous ? path.resolve(previous) : null, 選んだ線: chosen };
}

async function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/decide-inputs.mjs --tmp "<一時フォルダ>" --project "<作業フォルダ>" --screen "<画面のパス>"', ['tmp', 'project', 'screen', 'e2e', 'user', 'parts', 'design', 'end', 'previous', 'line']);
  if (a.project.length !== 1) throw new TempError('引数 --project が 1 つでない');
  const scope = await decide({ project: a.project[0], screens: a.screen, e2e: a.e2e[0], user: a.user[0], parts: a.parts[0] ?? null, design: a.design[0], end: a.end[0], previous: a.previous[0], lines: a.line });
  writeChecked('調べる範囲', path.join(a.tmp, '調べる範囲.json'), scope);
  if (scope.前の一覧のパス) return 6;
  console.log(`調べる画面: ${scope.画面の一覧.map((s) => `${s.id} ${s.パス}`).join('、')}`);
  if (scope.調べない画面.length > 0) console.log(`1 回の上限 ${MAX_SCREENS} 画面を超えたので調べない画面: ${scope.調べない画面.join('、')}`);
  console.log(`利用者の順: ${scope.利用者の一覧.join('、')}`);
  console.log(`DESIGN.md: ${scope.DESIGNのパス ?? 'なし'}`);
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
