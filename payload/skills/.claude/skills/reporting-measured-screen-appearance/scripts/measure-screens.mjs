#!/usr/bin/env node
// 目的: 画面ごとに開く利用者を、画面の権限.json の権限のグループの利用者(e2e/lib/users.mjs の利用者)から選んで順に試し(決まらない画面は、ログインできる利用者を順に試す)、open-screen.mjs で画面を開いて測り、開けた結果と写真を一時フォルダの 測定/ に、開けなかった画面を理由つきで 測定の一覧.json に書く。決まらない画面は、開けたときも権限のグループを null(決まらない)とし、開けなかったときは決まらない理由も書く
// 引数: "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/画面の権限.json、<e2e/ のフォルダ>/lib/users.mjs(関数 listLoginUsers だけ)、open-screen.mjs が e2e で開く画面、references/ の 画面の権限.schema.json、測定の生の結果.schema.json、測定の結果.schema.json、測定の一覧.schema.json、測定の一覧.つながり.json と、利用者の根拠の引用が指すアプリのリポジトリの文書(temp-json.mjs 経由)
// 書くもの: <一時フォルダのパス>/測定/<番号>-<利用者の名前>.json と .png、<一時フォルダのパス>/測定の一覧.json、open-screen.mjs が画面を開く間だけ書いて消す <e2e/ のフォルダ>/cases/screen-measure-<乱数>/measure.e2e.ts と <一時フォルダのパス>/測定/.screen-measure-<乱数>.json と .raw。標準出力に {"測った画面の数", "測れなかった画面の数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は 1 つ以上の画面を測った。1 は 1 つの画面も測れなかった。2 は呼び出しの誤りか、読めないか書けないか、一時フォルダの JSON が形かつながりの確かめに外れたか確かめられない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listLoginUsers, openScreen } from './open-screen.mjs';
import { readTemp, TempError, writeTemp } from './temp-json.mjs';

// 画面 1 つの、試す利用者の順。権限のグループがあるときは、そのグループの利用者だけ。決まらないときは、すべての利用者
export function candidates(users, group) {
  return group === null ? users : users.filter((u) => u.role === group);
}

// どの利用者でも開けなかった画面の理由。利用者ごとの応答の状態と、最後に表示された画面のパスと見出しを持ち、全員が応答 500 のときは、画面の開き方による見込みを添える。undecided は、権限のグループが決まらない理由(決まっているときは null)
export function missedReason(reasons, states, last, undecided = null) {
  let text = `どの利用者でも開けなかった(${reasons.join('。')})`;
  if (undecided) text += `。権限のグループが「決まらない」(${undecided})ので、ログインできる利用者を順に試した`;
  if (states.length > 0) text += `。利用者ごとの応答の状態: ${states.map((x) => `${x.名前}=${x.状態}`).join('、')}`;
  if (last) text += `。最後に表示された画面のパス: ${last.パス ?? 'なし'}、見出し: ${last.見出し ? `「${last.見出し}」` : 'なし'}`;
  if (states.length > 0 && states.every((x) => x.状態 === 500)) text += '。権限でなく、画面の開き方(引数が要る、別の画面から開くなど)による見込み。画面のパスに要る引数を付けて渡すと測れる';
  return text;
}

async function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  const [project, e2e, temp] = argv;
  if (argv.length !== 3) return stop(2, 'measure-screens.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/measure-screens.mjs" "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" の形で、もう一度実行する。');
  let access;
  let users;
  try { access = readTemp('画面の権限', path.join(temp, '画面の権限.json')); } catch (e) { if (e instanceof TempError) return stop(2, e.reason, e.next); throw e; }
  try { users = await listLoginUsers(e2e); } catch (e) { return stop(2, `e2e/lib/users.mjs を読めない(${String(e.message).split('\n')[0]})。`, 'setting-up-e2e-test-harness で、E2E テストを実行する仕組みを確かめてから、もう一度依頼する。'); }
  const todo = [...access.判定した画面.map((s) => ({ 画面のパス: s.画面のパス, group: s.権限のグループ, 根拠: { ファイル: s.ファイル, 行: s.行, 引用: s.引用 }, undecided: null })), ...access.決まらない画面.map((s) => ({ 画面のパス: s.画面のパス, group: null, 根拠: null, undecided: s.理由 }))];
  fs.mkdirSync(path.join(temp, '測定'), { recursive: true });
  const shot = [];
  const missed = [];
  let n = 0;
  for (const s of todo) {
    n += 1;
    const tried = [];
    const reasons = [];
    const states = [];
    let last = null;
    let done = null;
    const list = candidates(users, s.group);
    if (list.length === 0) reasons.push(s.group === null ? 'ログインできる利用者が e2e/ にいない' : `権限のグループ「${s.group}」の利用者が e2e/ にいない`);
    for (const u of list) {
      const name = `${String(n).padStart(3, '0')}-${u.name}`;
      tried.push(u.name);
      let r;
      try {
        r = await openScreen({ e2eDir: e2e, screen: s.画面のパス, user: u.name, outDir: path.join(temp, '測定'), name, projectDir: project, checkRaw: (f) => readTemp('測定の生の結果', f) });
        if (r.jsonPath) readTemp('測定の結果', r.jsonPath);
      } catch (e) {
        if (e instanceof TempError) return stop(2, e.reason, e.next);
        return stop(2, `画面 ${s.画面のパス} を測る途中で止まった(${String(e?.message ?? e).split('\n')[0]})。`, '一時フォルダと e2e/ に書けるかを確かめてから、もう一度依頼する。');
      }
      if (r.code === 0) { done = { u, name, r }; break; }
      reasons.push(`${u.name}: ${r.reason}`);
      states.push({ 名前: u.name, 状態: r.result?.応答の状態 ?? 0 });
      if (r.result) last = { パス: r.result.最終のパス, 見出し: r.最後の見出し };
      fs.rmSync(path.join(temp, '測定', `${name}.json`), { force: true });
      fs.rmSync(path.join(temp, '測定', `${name}.png`), { force: true });
    }
    if (done) {
      shot.push({ 画面のパス: s.画面のパス, 利用者: { 名前: done.u.name, 権限のグループ: s.group, 根拠: s.根拠 }, 最終のパス: done.r.result.最終のパス, 幅: done.r.result.幅, 高さ: done.r.result.高さ, 測った要素の数: done.r.result.要素.length, 結果ファイル: `測定/${done.name}.json`, 写真ファイル: `測定/${done.name}.png` });
    } else {
      missed.push({ 画面のパス: s.画面のパス, 理由: missedReason(reasons, states, last, s.undecided), 試した利用者: tried });
    }
  }
  try { writeTemp('測定の一覧', path.join(temp, '測定の一覧.json'), { 測った画面: shot, 測れなかった画面: missed }, project); } catch (e) { if (e instanceof TempError) return stop(2, e.reason, e.next); throw e; }
  process.stdout.write(`${JSON.stringify({ 測った画面の数: shot.length, 測れなかった画面の数: missed.length })}\n`);
  if (shot.length === 0) return stop(1, `1 つの画面も測れなかった(${missed.map((m) => `${m.画面のパス}: ${m.理由}`).join('。')})。`, '理由の画面と利用者を確かめ(sandbox がポートを開けないときは、sandbox の外で実行する)、もう一度依頼する。');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
