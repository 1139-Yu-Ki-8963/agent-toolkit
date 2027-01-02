#!/usr/bin/env node
// 目的: 指摘の識別コード(ファイルと引用から作る fileQuote/v1)を作り、前の回と今の回の SARIF を識別コードで比べて、指摘の増減を報告する
// 引数: make <ファイル> <引用> / compare <前の回の SARIF> <今の回の SARIF> [<直さない記録の JSON>]
// 読むもの: compare のとき、引数の JSON のファイル
// 書くもの: なし(標準出力に識別コード 1 行か、比べた結果の JSON を出す)
// 終了コード: 0 は正常(指摘に差があっても 0)。1 は入力の形の違い。2 は引数の誤りか、読めないファイル、SARIF の version の違い
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const KEY = 'fileQuote/v1';
// 欄の名前に含まれる ~ と / を、外れの場所を示すパスの区切りと取り違えないように、決まった文字に置き換える
const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');

export function fileQuote(file, quote) {
  // 空白の数や種類が違うだけの引用で識別コードが変わらないように、空白(全角空白を含む)の連続を 1 つの半角空白にし、前後を除く
  const q = String(quote).replace(/\s+/g, ' ').trim();
  // OS が違っても同じファイルの識別コードが同じになるように、Windows の \ を / にそろえる
  const f = String(file).replace(/\\/g, '/');
  const h = crypto.createHash('sha256').update(`${f}\n${q}`).digest('hex').slice(0, 32);
  return `fileQuote/v1:${h}`;
}

class InputError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function readJson(p, what) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { throw new InputError(2, `${what} ${p} を読めない(${e.message})。直し方: パスと JSON の書き方を確かめる`); }
}

// SARIF の results を、識別コードごとの Map にする。同じ識別コードが 2 件以上あるときは、最初の 1 件を使う
function collect(sarif, p, label) {
  if (sarif === null || typeof sarif !== 'object' || sarif.version !== '2.1.0') {
    throw new InputError(2, `/version: ${label}の SARIF ${p} の version が "2.1.0" でない。直し方: SARIF 2.1.0 の形で出す`);
  }
  if (!Array.isArray(sarif.runs)) throw new InputError(1, `/runs: ${label}の SARIF ${p} に runs の配列がない。直し方: runs を追加する`);
  const map = new Map();
  sarif.runs.forEach((run, ri) => {
    const results = run && Array.isArray(run.results) ? run.results : [];
    results.forEach((res, i) => {
      const fp = res && res.partialFingerprints && res.partialFingerprints[KEY];
      if (typeof fp !== 'string' || fp === '') {
        throw new InputError(1, `/runs/${ri}/results/${i}/partialFingerprints/${esc(KEY)}: ${label}の SARIF ${p} の指摘に識別コードがない。直し方: 識別コードを fingerprint.mjs make で作って追加する`);
      }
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
    指摘.push({ 識別コード: fp, 状態, ruleId: c.ruleId, メッセージ: c.メッセージ });
  }
  for (const [fp, p] of prev) {
    if (!cur.has(fp)) 指摘.push({ 識別コード: fp, 状態: 'なくなった', ruleId: p.ruleId, メッセージ: p.メッセージ });
  }
  let 古い記録 = [];
  if (ignorePath) {
    const rec = readJson(ignorePath, '直さない記録');
    const ok = rec && typeof rec === 'object' && Array.isArray(rec.記録);
    if (!ok) throw new InputError(1, `/記録: 直さない記録 ${ignorePath} に記録の配列がない。直し方: { "記録": [] } の形にする`);
    rec.記録.forEach((r, i) => {
      for (const k of ['識別コード', '理由', '決めた日']) {
        if (!r || typeof r[k] !== 'string' || r[k] === '') throw new InputError(1, `/記録/${i}/${k}: 直さない記録の欄がないか、空。直し方: 欄を追加する`);
      }
      // 記録の日付の書き方が 1 つにそろうように、YYYY-MM-DD の形だけを受ける
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.決めた日)) throw new InputError(1, `/記録/${i}/決めた日: 日付が YYYY-MM-DD の形でない。直し方: 値を直す`);
    });
    古い記録 = rec.記録.filter((r) => !cur.has(r.識別コード));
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
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
