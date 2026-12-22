#!/usr/bin/env node
// 目的: ユーザーのチャットの答えの文(「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」「決めてもらう指摘は、勧める案で」「決めてもらう指摘は、案 2 で」と、その組み合わせ)から、直す番号、案の番号、直さない番号と理由を読み取る部品。答えの文は、実行者が 1 字も変えずに渡した文とし、読めないときは、読めない文と一覧にない番号を返す。make-fix-request.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));

// 「。」と改行で文に分ける(丸括弧の中では、入れ子も含めて切らない)
function sentences(text) {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (c === '。' || c === '\n')) out.push('');
    else out[out.length - 1] += c;
  }
  return out.filter((s) => s !== '');
}

// 丸括弧の外の文だけを置き換える
function outside(text, re, fn) {
  let out = '';
  let plain = '';
  let depth = 0;
  for (const c of text) {
    if (c === '(') {
      if (depth === 0) { out += plain.replace(re, fn); plain = ''; }
      depth++;
    }
    if (depth > 0) out += c;
    else plain += c;
    if (c === ')' && depth > 0) depth--;
  }
  return out + plain.replace(re, fn);
}

// items は選べる指摘(number、weight、decision_needed、options(案の数)、recommended(勧める案の番号か null)、needs_value(「値」「手」かなし))の配列
export function parseAnswer(reply, items) {
  const by = new Map(items.map((e) => [e.number, e]));
  const fix = new Set();
  const skip = new Map();
  const plans = {};
  const values = {};
  const bad = [];
  let all = false;
  let useRec = false;
  let allPlan = null;
  // 全角の数字と括弧と読点を半角にそろえ、「。」と改行で文に分けて 1 文ずつ読む(括弧の中の「。」では切らない)
  for (const raw of sentences(String(reply).normalize('NFKC'))) {
    let s = outside(raw.trim(), /(\d+)\s*は?\s*案\s*(\d+)/g, (_, n, k) => { plans[n] = Number(k); fix.add(Number(n)); return ''; });
    s = outside(s, /(\d+)\s*は\s*(\d+)\s*(?:文字)?\s*で/g, (_, n, v) => { values[n] = Number(v); fix.add(Number(n)); return ''; });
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
  const asked = new Set(fix);
  if (all) items.forEach((e) => { if (!e.needs_value) fix.add(e.number); });
  skip.forEach((reason, n) => {
    fix.delete(n);
    asked.delete(n);
    if (reason === '') bad.push(`${n} は直さない理由が要る(「${n} は直さない(理由)」の形)`);
  });
  for (const n of fix) {
    const need = by.get(n)?.needs_value;
    if (!by.has(n)) continue;
    if (need === '手' && asked.has(n)) bad.push(`${n} は、値の決まらない箇所を手で直す指摘なので、番号で頼めない`);
    else if (need === '値' && values[n] === undefined) bad.push(`${n} は値が要る指摘なので、「${n} は (値) で直して」の形で値を添える`);
    else if (!need && values[n] !== undefined) bad.push(`${n} は値が要らない指摘なので、値を指定できない`);
    else if (values[n] < 1) bad.push(`${n} の値は 1 以上の整数にする`);
  }
  const waiting = items.find((e) => e.needs_value === '値');
  if (waiting && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(`直す指摘がない。値が要る指摘は「${waiting.number} は (値) で直して」の形で値を添える`);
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
    fix: fixList.map((number) => ({ number, ...(plans[number] !== undefined ? { plan: plans[number] } : {}), ...(values[number] !== undefined ? { value: values[number] } : {}) })),
    skip: [...skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => ({ number, reason })),
    useRec,
  };
}
