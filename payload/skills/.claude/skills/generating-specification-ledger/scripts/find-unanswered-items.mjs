#!/usr/bin/env node
// 目的: 上流か下流のつながりがなく、承認も、却下の答えも、今は決めないの答えもない記載(上流なしか下流なしの答えを持たない記載)を、作業中の spec.db から見つける部品。対象は、有効な仕様、関数、テストケースのすべて。ただし、上流か下流の工程が対象外(読んだファイルが 1 本もない)の対は見ない。つながりの案を出す組に入らなかった記載と、AI の案のどれにも入らなかった記載も、この部品が見つける。decide-ask-mode.mjs が、見つけた記載を「上流なし」か「下流なし」の候補として pending の表に書いて人に聞き、check-ledger-ready.mjs が、答えのない記載が 1 件でもあれば書き出しを止める
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の source_file、find-unlinked-groups.mjs の PAIRS が決める仕様の表、code_symbol、test_case、つながりの表、no_downstream、no_upstream、approval、pending
// 書くもの: insertUnansweredPending が、pending の表に「下流なしの案」と「上流なしの案」の行を書く(findUnansweredItems は書かない)
// 終了コード: 0 は正常
import { contentHash, isMain } from './ledger-db.mjs';
import { pairsInUse } from './find-unlinked-groups.mjs';
import { reqOfSpec } from './assign-spec-numbers.mjs';

const cut = (s) => (String(s).length > 50 ? `${String(s).slice(0, 50)}…` : String(s));
const place = (doc, line) => `${doc} ${line} 行`;
// 却下の答えの種類。同じ指紋の却下は、答えを持つ記載として数える(却下した記載は、抜けとして仕様管理票に残る)
const REJECT_KINDS = ["下流なし却下", "上流なし却下", "聞き直し却下"];

// 答えを持たない記載の一覧。pair は対の名前、side は 'up'(下流のつながりがない上流の記載)か 'down'(上流のつながりがない下流の記載)
export function findUnansweredItems(db) {
  const rejected = new Set(db.prepare(`SELECT content_hash AS h FROM approval WHERE kind IN (${REJECT_KINDS.map(() => '?').join(', ')})`).all(...REJECT_KINDS).map((r) => r.h));
  const pendingUp = new Set(db.prepare('SELECT up_no, col FROM pending WHERE up_no IS NOT NULL').all().map((r) => `${r.up_no}\u0000${r.col}`));
  const pendingDown = new Set(db.prepare('SELECT down_no, col FROM pending WHERE down_no IS NOT NULL').all().map((r) => `${r.down_no}\u0000${r.col}`));
  // 承認したときの指紋が今と違う「書かない」の承認は、聞き直しの候補が持つので、ここでは数えない
  const hasApproval = (table, key, layer) => db.prepare(`SELECT 1 FROM ${table} WHERE no = ? AND layer = ? LIMIT 1`).get(key, layer) !== undefined;
  const out = [];
  for (const pair of pairsInUse(db)) {
    for (const [side, sql] of [['up', pair.upSql], ['down', pair.downSql]]) {
      for (const it of db.prepare(sql).all()) {
        const col = pair.down;
        if (side === 'up') {
          if (rejected.has(contentHash('下流なし', it.key, it.fp, col)) || pendingUp.has(`${it.key}\u0000${col}`) || hasApproval('no_downstream', it.key, col)) continue;
        } else if (rejected.has(contentHash('上流なし', it.key, it.fp, col)) || pendingDown.has(`${it.key}\u0000${col}`) || hasApproval('no_upstream', it.key, col)) continue;
        out.push({ pair: pair.name, up: pair.up, down: pair.down, side, key: it.key, doc: it.doc, line: it.line, text: it.text, fp: it.fp });
      }
    }
  }
  return out;
}

// 答えを持たない記載を、「下流なし」か「上流なし」の候補として pending の表に書く。書いた件数を返す
export function insertUnansweredPending(db) {
  const items = findUnansweredItems(db);
  const ins = db.prepare('INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES(?, ?, ?, ?, ?, ?, ?)');
  for (const it of items) {
    if (it.side === 'up') {
      ins.run('下流なしの案', it.down, reqOfSpec(db, it.up, it.key), it.key, null, `${place(it.doc, it.line)}「${cut(it.text)}」は、${it.down}につながる記載がありません。${it.down}に書かなくてよいですか(つながりの案に入らなかった記載)。`, JSON.stringify({ 組: null, 上流の工程: it.up, 下流の工程: it.down, 上流の指紋: it.fp, 根拠の引用: '' }));
    } else {
      ins.run('上流なしの案', it.down, null, null, it.key, `${place(it.doc, it.line)}「${cut(it.text)}」は、上流の${it.up}につながる記載がありません。上流の${it.up}に書かれなくてよいですか(つながりの案に入らなかった記載)。`, JSON.stringify({ 組: null, 上流の工程: it.up, 下流の工程: it.down, 下流の指紋: it.fp, 根拠の引用: '' }));
    }
  }
  return items.length;
}

if (isMain(import.meta.url)) process.exit(0);
