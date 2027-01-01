#!/usr/bin/env node
// 目的: 指摘の識別コード(ファイルと引用から作る fileQuote/v1)を作り、前の回と今の回の SARIF を識別コードで比べて、指摘の増減を報告する
// 引数: make <ファイル> <引用> / compare <前の回の SARIF> <今の回の SARIF> [<直さない記録の JSON>]
// 読むもの: compare のとき、引数の JSON のファイル。入力で止める文と終了コードを決める 決まり/まとめ.sql/指紋の入力の確かめ.sql
// 書くもの: なし(標準出力に指紋 1 行か、比べた結果の JSON を出す)
// 終了コード: 0 は正常(指摘に差があっても 0)。1 は入力の形の違い。2 は引数の誤りか、読めないファイル、SARIF の version の違い
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 直接か } from './shared/動作を選ぶ.mjs';

const KEY = 'fileQuote/v1';

export function fileQuote(file, quote) {
  // 空白の数や種類が違うだけの引用で指紋が変わらないように、空白(全角空白を含む)の連続を 1 つの半角空白にし、前後を除く
  const q = String(quote).replace(/\s+/g, ' ').trim();
  // OS が違っても同じファイルの指紋が同じになるように、Windows の \ を / にそろえる
  const f = String(file).replace(/\\/g, '/');
  const h = crypto.createHash('sha256').update(`${f}\n${q}`).digest('hex').slice(0, 32);
  return `fileQuote/v1:${h}`;
}

class InputError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// 止めるかと、止める文、終了コードは、決まり/まとめ.sql/指紋の入力の確かめ.sql が決める。NUL と片方だけのサロゲートは、SQL を通すと欠けるので、私用領域の字に替えて渡し、戻す。SQLite の入れ子の上限に当たらないように、判定が見ない深さの中身は渡さない
function check(材料) {
  // make は SQLite を使わないので、compare で止まりを調べるときに読み込む
  const { judgeSync, 字を替える } = createRequire(import.meta.url)('./shared/確かめる.mjs');
  const map = (v, str, depth = 0) => {
    if (typeof v === 'string') return str(v);
    if (v === null || typeof v !== 'object') return v;
    if (depth > 6) return 0;
    return Array.isArray(v) ? v.map((x) => map(x, str, depth + 1)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [str(k), map(x, str, depth + 1)]));
  };
  const cut = map(材料, (x) => x);
  const { 替える, 戻す } = 字を替える(cut);
  const sent = map(cut, 替える);
  const [p] = judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '決まり/まとめ.sql/指紋の入力の確かめ.sql'), inputs: { 材料: { 中身: sent } } }).問題;
  if (p) throw new InputError(p.終了, 戻す(p.理由));
}

function readJson(p, what) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { check({ 段: '読む', 名: what, 道: p, 誤り: e.message }); }
}

// SARIF の results を、指紋ごとの Map にする。同じ指紋が 2 件以上あるときは、最初の 1 件を使う
function collect(sarif, p, label) {
  check({ 段: 'sarif', 名: label, 道: p, 中身: sarif });
  const map = new Map();
  sarif.runs.forEach((run) => {
    const results = run && Array.isArray(run.results) ? run.results : [];
    results.forEach((res) => {
      const fp = res.partialFingerprints[KEY];
      if (!map.has(fp)) {
        map.set(fp, {
          ruleId: res.ruleId ?? null,
          メッセージ: res.message && typeof res.message.text === 'string' ? res.message.text : null,
          level: res.level ?? null,
        });
      }
    });
  });
  return map;
}

export function compare(prevPath, curPath, ignorePath) {
  const prev = collect(readJson(prevPath, '前の回の SARIF'), prevPath, '前の回');
  const cur = collect(readJson(curPath, '今の回の SARIF'), curPath, '今の回');
  const 指摘 = [];
  for (const [fp, c] of cur) {
    const p = prev.get(fp);
    let 状態 = '新しく出た';
    if (p) 状態 = (p.ruleId === c.ruleId && p.メッセージ === c.メッセージ && p.level === c.level) ? '変わらない' : '変わった';
    指摘.push({ 指紋: fp, 状態, ruleId: c.ruleId, メッセージ: c.メッセージ });
  }
  for (const [fp, p] of prev) {
    if (!cur.has(fp)) 指摘.push({ 指紋: fp, 状態: 'なくなった', ruleId: p.ruleId, メッセージ: p.メッセージ });
  }
  let 古い記録 = [];
  if (ignorePath) {
    const rec = readJson(ignorePath, '直さない記録');
    check({ 段: '記録', 道: ignorePath, 中身: rec });
    古い記録 = rec.記録.filter((r) => !cur.has(r.指紋));
  }
  return { 指摘, 古い記録 };
}

function main(args) {
  const [cmd, ...rest] = args;
  try {
    if (cmd === 'make' && rest.length === 2) { console.log(fileQuote(rest[0], rest[1])); return 0; }
    if (cmd === 'compare' && (rest.length === 2 || rest.length === 3)) {
      console.log(JSON.stringify(compare(rest[0], rest[1], rest[2]), null, 2));
      return 0;
    }
  } catch (e) {
    if (e instanceof InputError) { console.error(e.message); return e.code; }
    throw e;
  }
  console.error('引数が合わない。直し方: node fingerprint.mjs make "<ファイル>" "<引用>" か、node fingerprint.mjs compare "<前の回の SARIF>" "<今の回の SARIF>" ["<直さない記録の JSON>"] の形で渡す');
  return 2;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) process.exit(main(process.argv.slice(2)));
