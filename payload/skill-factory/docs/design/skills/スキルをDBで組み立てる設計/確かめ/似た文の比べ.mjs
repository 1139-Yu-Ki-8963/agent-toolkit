// 目的: 2 つの文が似ている度合い(0〜1)を返す。比べ方を替えるときは、この関数だけを差し替える。引数: なし(部品)。a と b は、vectors が作る「単語 → 重み」
export const THRESHOLD = 0.6;
// 文ごとの単語の並びから、珍しい語を重くした重みを作る(長さ 1 にそろえる)。引数は Map(文 → 単語の並び)
export function vectors(toks) {
  const df = new Map(); for (const w of toks.values()) for (const x of new Set(w)) df.set(x, (df.get(x) ?? 0) + 1);
  const out = new Map(); for (const [t, w] of toks) { const v = new Map(); for (const x of [...new Set(w)].sort()) v.set(x, Math.log(1 + toks.size / df.get(x)));
    let n = 0; for (const q of v.values()) n += q * q; n = Math.sqrt(n) || 1; for (const [k, q] of v) v.set(k, q / n); out.set(t, v); }
  return out;
}
export function similarity(a, b) { let s = 0; for (const [k, q] of a) { const r = b.get(k); if (r) s += q * r; } return s; }
