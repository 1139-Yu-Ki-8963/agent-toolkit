#!/usr/bin/env node
// 目的: 調べる画面を 1 つずつ、利用者の順に開いて測り、最初に開けた利用者の計測の結果をまとめて書く
// 引数: --tmp "<一時フォルダ>" [--bare する|しない](開閉の属性がない部品を操作してよいか。既定は「しない」) [--outside yes](サンドボックスの外で流し直すときに付ける)
// 読むもの: <一時フォルダ>/調べる範囲.json、<一時フォルダ>/画面の部品の記入.json、open-in-e2e.mjs が読む e2e/ の一式
// 書くもの: <一時フォルダ>/計測の結果.json、<一時フォルダ>/写真/、open-in-e2e.mjs が書く e2e/ の一時のテスト(終わりに消す)と実行の出力
// 終了コード: 0 はすべての画面を測った。6 は測れなかった画面がある。8 は、測れた画面が 1 つもない。5 は、OS がポートの待ち受けかブラウザの起動を拒んだ。7 は、--outside yes を付けても、OS が拒んだ。2 は呼び出しの誤り(0 と 6 のほかは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import path from 'node:path';
import { measureScreen, wrongScreen } from './open-in-e2e.mjs';
import { TempError, isMain, parseArgs, readChecked, runMain, writeChecked } from './temp-json.mjs';

export const WIDTHS = [1440, 390];
// コマンドを実行するツールの上限の 10 分より先に、測れた分を書いて終わるため
const BUDGET_MS = 540000;

export async function measureAll({ scope, form, bare, tmp, lines = null, head = '', open = measureScreen, now = Date.now }) {
  const start = now();
  const screens = [];
  for (const s of scope.画面の一覧) {
    // 「決まらない」は、測る材料でないので渡さない(1 件以上あるときは、check-parts.mjs が先に止める)
    const { id: _, 決まらない: __, ...entry } = form.画面.find((x) => x.id === s.id);
    const base = { id: s.id, パス: s.パス, 名前: s.名前, 記入: entry };
    const reasons = [];
    let done = null;
    for (const [n, user] of scope.利用者の一覧.entries()) {
      const left = BUDGET_MS - (now() - start);
      if (left < 10000) { reasons.push('1 回の実行の時間の上限(9 分)を超えたので、開かなかった'); break; }
      const r = await open({ e2e: scope.e2eのフォルダ, tmp, timeoutMs: Math.min(150000, left), job: { 画面: s.パス, 利用者: user, 幅の一覧: WIDTHS, 記入: entry, 前の線: lines, 属性がない操作: bare, 写真の頭: `${head}${s.id}-${n + 1}` } });
      if (r.止められた) return { denied: r.止められた };
      const wrong = r.状態 ? wrongScreen(s.パス, r.状態) : null;
      if (r.開けた && !r.理由 && !wrong) { done = { ...base, 利用者: user, 開けた: true, 理由: null, 測った状態: r.測った状態, 開けなかった部品: r.開けなかった部品 }; break; }
      reasons.push(`${user}: ${wrong ?? r.理由 ?? '画面を開けなかった'}`);
    }
    screens.push(done ?? { ...base, 利用者: null, 開けた: false, 理由: reasons.join('、'), 測った状態: [], 開けなかった部品: [] });
  }
  return { 属性がない操作: bare, 画面: screens };
}

async function main() {
  const a = parseArgs(process.argv.slice(2), 'node scripts/measure-screens.mjs --tmp "<一時フォルダ>" [--bare する|しない] [--outside yes]', ['tmp', 'bare', 'outside']);
  const bare = a.bare[0] ?? 'しない';
  if (!['する', 'しない'].includes(bare)) throw new TempError(`引数 --bare の値「${bare}」が、「する」と「しない」のどちらでもない`);
  const scope = readChecked('調べる範囲', path.join(a.tmp, '調べる範囲.json'));
  const result = await measureAll({ scope, form: readChecked('画面の部品の記入', path.join(a.tmp, '画面の部品の記入.json')), bare, tmp: a.tmp });
  if (result.denied) throw new TempError(`OS がポートの待ち受けかブラウザの起動を拒んだ(${result.denied})`, 'サンドボックスの外でポートの待ち受けとブラウザの起動ができる環境で、もう一度依頼する', a.outside[0] === 'yes' ? 7 : 5);
  writeChecked('計測の結果', path.join(a.tmp, '計測の結果.json'), result);
  const failed = result.画面.filter((s) => !s.開けた);
  if (failed.length === result.画面.length) throw new TempError(`開けた画面が 1 つもない(${failed.map((s) => `${s.パス}: ${s.理由}`).join('。')})`, 'その画面を開ける利用者の名前か、画面のパスを書いて、もう一度依頼する', 8);
  for (const s of failed) console.log(`測れなかった画面: ${s.パス}(${s.理由})`);
  return failed.length > 0 ? 6 : 0;
}

if (isMain(import.meta.url)) runMain(main);
