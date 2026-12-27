#!/usr/bin/env node
// 目的: 開いた画面の中で動かす 3 つの関数を持つ部品。容器(見える子が 3 つ以上並ぶ要素)ごとの項目の位置を集める collect、頼まれた画面かを決める材料を返す readState、写真に写す補助線を引く drawLines
// 引数: なし(import して使う。関数の本文を、文字列にしてページの中で実行する)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使う部品)

// ページの中で実行するので、外の変数を使わない
export function collect(asked) {
  const SKIP = ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'CANVAS', 'HEAD', 'OPTION'];
  const visible = (e) => {
    const s = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return !SKIP.includes(e.tagName) && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1;
  };
  // 中の文字の位置でなく、見える四角の端でそろえる要素
  const solid = (e) => ['svg', 'IMG', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'VIDEO'].includes(e.tagName);
  // 背景か枠を持つ要素は、四角の端も人の目に見える
  const paints = (e) => {
    const s = getComputedStyle(e);
    return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || ['Left', 'Right', 'Top', 'Bottom'].some((d) => parseFloat(s[`border${d}Width`]) > 0 && s[`border${d}Style`] !== 'none');
  };
  const box = (r) => ({ l: r.left + scrollX, r: r.right + scrollX, t: r.top + scrollY, b: r.bottom + scrollY });
  const join = (a, b) => (a ? { l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) } : b);
  const content = (e) => {
    if (solid(e)) return box(e.getBoundingClientRect());
    let out = null;
    for (const n of e.childNodes) {
      if (n.nodeType === 3 && n.data.trim()) {
        const g = document.createRange();
        g.selectNodeContents(n);
        for (const r of g.getClientRects()) if (r.width >= 0.5 && r.height >= 0.5) out = join(out, box(r));
      } else if (n.nodeType === 1 && visible(n)) {
        const c = content(n);
        if (c) out = join(out, c);
      }
    }
    return out;
  };
  // 背景か枠を持つ、いちばん外側の四角。自分が持たないときは、最初の子をたどる
  const painted = (e) => {
    for (let n = e, i = 0; n && i < 4; n = [...n.children].find(visible), i += 1) if (paints(n) || solid(n)) return box(n.getBoundingClientRect());
    return null;
  };
  const selector = (e) => {
    const parts = [];
    for (let n = e; n && n !== document.documentElement; n = n.parentElement) {
      if (n.id && document.querySelectorAll(`#${CSS.escape(n.id)}`).length === 1) { parts.unshift(`#${CSS.escape(n.id)}`); break; }
      const same = [...n.parentElement.children].filter((c) => c.tagName === n.tagName);
      parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
    }
    return parts.join(' > ');
  };
  // 字下げと改行の違いで呼び名が変わらないように、文字の中の空白の連続を 1 つにする。文字のない要素は null にする
  const about = (e) => ({ セレクタ: selector(e), タグ: e.tagName.toLowerCase(), クラス: [...e.classList].slice(0, 6), 文字: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) || null });
  const item = (e) => {
    const c = content(e);
    return c && { ...about(e), 中身: c, 箱: painted(e), 四角: box(e.getBoundingClientRect()) };
  };
  const out = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (e.closest('svg') || !visible(e)) continue;
    // absolute と fixed の子は、並びの外に置かれるので、並びに数えない
    const kids = [...e.children].filter((k) => visible(k) && !['absolute', 'fixed'].includes(getComputedStyle(k).position));
    const items = kids.map((k) => ({ k, i: item(k) })).filter((x) => x.i);
    if (items.length < 3) continue;
    const pairs = items.slice(1).map((x, n) => [items[n].i.四角, x.i.四角]);
    const tall = pairs.every(([a, b]) => b.t >= a.b - 1);
    const wide = pairs.every(([a, b]) => b.l >= a.r - 1 && Math.min(a.b, b.b) > Math.max(a.t, b.t));
    if (!tall && !wide) continue;
    out.push({
      ...about(e),
      並び: tall ? '縦' : '横',
      四角: box(e.getBoundingClientRect()),
      親: e.parentElement ? selector(e.parentElement) : '',
      項目: items.map(({ k, i }) => ({ ...i, 列: tall ? [...k.children].filter(visible).map(item).filter(Boolean) : [] })),
    });
  }
  // 記入のセレクタを、この集まりのセレクタの書き方に直す。書き方の誤りは、0 件として返す
  const found = {};
  for (const s of asked) { try { found[s] = [...document.querySelectorAll(s)].filter(visible).map(selector); } catch { found[s] = []; } }
  return { 容器: out, 解いたセレクタ: found };
}

// ページの中で実行するので、外の変数を使わない
export function readState() {
  return {
    パス: location.pathname,
    見出し: [document.title, ...[...document.querySelectorAll('h1, h2')].map((e) => e.textContent.trim())].join('\n').slice(0, 500),
    // 本文の長さを、改行や字下げの違いによらず数えられるように、空白の連続を 1 つにする
    本文: (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
    パスワード欄: [...document.querySelectorAll('input[type="password"]')].some((e) => e.getBoundingClientRect().width > 0),
  };
}

// ページの中で実行するので、外の変数を使わない。lines は { 向き: '縦' か '横', 位置: px, 色 }、marks は { 四角, 番号 }
export function drawLines({ area, lines, marks }) {
  document.getElementById('ui-alignment-overlay')?.remove();
  const root = document.createElement('div');
  root.id = 'ui-alignment-overlay';
  root.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
  const add = (css, text = '') => { const d = document.createElement('div'); d.style.cssText = `position:absolute;box-sizing:border-box;${css}`; d.textContent = text; root.append(d); };
  for (const x of lines) add(x.向き === '縦' ? `left:${x.位置 - 0.5}px;top:${area.t}px;width:1px;height:${area.b - area.t}px;background:${x.色}` : `top:${x.位置 - 0.5}px;left:${area.l}px;height:1px;width:${area.r - area.l}px;background:${x.色}`);
  for (const m of marks) {
    add(`left:${m.四角.l - 1}px;top:${m.四角.t - 1}px;width:${m.四角.r - m.四角.l + 2}px;height:${m.四角.b - m.四角.t + 2}px;outline:1px dashed #d00000`);
    // 札が容器の右にはみ出すときは、隣の文字を隠さないように、項目の左に置く
    const at = m.四角.r + 40 > area.r ? Math.max(area.l, m.四角.l - 38) : m.四角.r + 3;
    add(`left:${at}px;top:${m.四角.t - 2}px;font:bold 11px/14px sans-serif;color:#fff;background:#d00000;padding:0 3px;white-space:nowrap`, m.番号);
  }
  document.body.append(root);
  return true;
}
