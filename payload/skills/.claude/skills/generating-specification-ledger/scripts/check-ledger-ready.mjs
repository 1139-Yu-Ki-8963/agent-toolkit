#!/usr/bin/env node
// 目的: 仕様管理票を書き出す前に、作業中の spec.db に、人の答えがまだない項目が残っていないかを確かめる部品。次の 3 つのどれかが 1 件でもあれば、外れとする。(1) 印が「有効」のつながりと、「上流なし」「下流なし」の承認のうち、承認したときの指紋が今の中身と違い、今は決めないの答えもないもの。(2) 有効な仕様、関数、テストケースのうち、上流か下流のつながりがなく、今の指紋の「上流なし」「下流なし」の承認も却下もなく、今は決めないの答えもないもの。(3) 答えを待つ、問い合わせ中の候補(同じ仕様か、つながりの案、上流なしの案、下流なしの案)
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の pending、approval、つながりの表、no_downstream、no_upstream、仕様の表、code_symbol、test_case、source_file、run、entry_version、機能の表
// 書くもの: なし
// 終了コード: 0 は正常
import { isMain } from './ledger-db.mjs';
import { collectCandidates } from './decide-ask-mode.mjs';
import { findUnansweredItems } from './find-unanswered-items.mjs';

const sample = (xs) => xs.slice(0, 3).join('、') + (xs.length > 3 ? `、ほか ${xs.length - 3} 件` : '');
// 外れた箇所の一覧を返す。0 件なら、書き出してよい
export function findOpenItems(db) {
  const errors = [];
  const cands = collectCandidates(db);
  const stale = cands.filter((c) => c.種類 === '聞き直し');
  if (stale.length > 0) errors.push(`承認したときの指紋が今の中身と違い、聞き直しの答えも、今は決めないの答えもない承認(つながり、上流なし、下流なし)が ${stale.length} 件ある(${sample(stale.map((c) => `${c.上流の記載}${c.下流の記載 ? ` と ${c.下流の記載}` : ''}`))})`);
  const asking = cands.filter((c) => c.種類 !== '聞き直し');
  if (asking.length > 0) errors.push(`答えを待つ候補が ${asking.length} 件ある(${sample(asking.map((c) => `${c.種類}: ${c.上流の記載 ?? ''} ${c.下流の記載 ?? ''}`.trim()))})`);
  const open = findUnansweredItems(db);
  if (open.length > 0) errors.push(`上流か下流のつながりがなく、上流なしか下流なしの答えも、今は決めないの答えもない記載が ${open.length} 件ある(${sample(open.map((x) => `${x.key}(${x.pair})`))})`);
  return errors;
}

if (isMain(import.meta.url)) process.exit(0);
