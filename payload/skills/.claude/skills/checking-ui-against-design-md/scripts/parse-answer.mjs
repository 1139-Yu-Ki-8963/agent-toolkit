#!/usr/bin/env node
// 目的: ユーザーのチャットの答えの文(「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」「決めてもらう指摘は、勧める案で」「決めてもらう指摘は、案 2 で」と、その組み合わせ)から、直す番号、案の番号、直さない番号と理由を読み取る部品。答えの文は、実行者が 1 字も変えずに渡した文とし、読めないときは、読めない文と一覧にない番号を返す。make-fix-request.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));

// items は選べる指摘(number、weight、decision_needed、options(案の数)、recommended(勧める案の番号か null))の配列
export function parseAnswer(reply, items) {
  const by = new Map(items.map((e) => [e.number, e]));
  const fix = new Set();
  const skip = new Map();
  const plans = {};
  const bad = [];
  let all = false;
  let useRec = false;
  let allPlan = null;
  // 全角の数字と括弧と読点を半角にそろえ、「。」と改行で文に分けて 1 文ずつ読む(括弧の中の「。」では切らない)
  for (const raw of String(reply).normalize('NFKC').match(/(?:\([^)]*\)|[^。\n(])+/g) || []) {
    let s = raw.trim().replace(/(\d+)\s*は?\s*案\s*(\d+)/g, (_, n, k) => { plans[n] = Number(k); fix.add(Number(n)); return ''; });
    s = s.replace(/決めて[^\d。]*?案\s*(\d+)\s*で?/g, (_, k) => { allPlan = Number(k); return ''; }).replace(/(?:決めて[^。]*?)?(?:勧める|おすすめ|お勧め|推奨)\s*の?\s*案\s*で?/g, () => { useRec = true; return ''; });
    const no = s.match(/^(.*?)直さない\s*(?:\(([^)]*)\))?/);
    if (/全部|すべて|全て/.test(no ? no[1] : s) && /直/.test(s)) all = true;
    if (no) {
      const cut = no[1].lastIndexOf('直');
      nums(no[1].slice(0, cut + 1)).forEach((n) => fix.add(n));
      nums(no[1].slice(cut + 1)).forEach((n) => skip.set(n, (no[2] || '').trim()));
    } else if (/直/.test(s) || /^[\d\s、,~〜-]+$/.test(s)) nums(s).forEach((n) => fix.add(n));
    else if (/\d/.test(s)) bad.push(s);
  }
  if (!all && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(String(reply).trim());
  if (all) items.forEach((e) => fix.add(e.number));
  skip.forEach((reason, n) => {
    fix.delete(n);
    if (reason === '') bad.push(`${n} は直さない理由が要る(「${n} は直さない(理由)」の形)`);
  });
  for (const n of fix) {
    const e = by.get(n);
    if (!e || e.decision_needed !== true || plans[n] !== undefined) continue;
    if (allPlan !== null) plans[n] = allPlan;
    else if (useRec) plans[n] = e.recommended >= 1 && e.recommended <= e.options ? e.recommended : 1;
    else bad.push(`${n} は、決めてもらう指摘なので、案の番号か「勧める案で」が要る`);
  }
  const unknown = [...new Set([...fix, ...skip.keys(), ...Object.keys(plans).map(Number)])].filter((n) => !by.has(n)).sort((a, b) => a - b);
  for (const [n, k] of Object.entries(plans)) {
    const e = by.get(Number(n));
    if (e && fix.has(Number(n)) && (e.decision_needed !== true || k < 1 || k > e.options)) bad.push(`${n} は案 ${k}`);
  }
  if (unknown.length > 0 || bad.length > 0) return { ok: false, unknown, bad };
  const rank = (n) => (by.get(n).weight === '直す' ? 0 : 1);
  const fixList = [...fix].sort((a, b) => rank(a) - rank(b) || a - b);
  return {
    ok: true,
    fix: fixList.map((number) => (plans[number] !== undefined ? { number, plan: plans[number] } : { number })),
    skip: [...skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => ({ number, reason })),
    useRec,
  };
}
