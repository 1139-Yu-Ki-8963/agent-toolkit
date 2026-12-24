#!/usr/bin/env node
// 目的: 画面を開いたブラウザの中で、要素ごとの計算された見た目と、その値を決めている css を集める部品(ページの中で動かす関数と、その結果を直す関数)
// 引数: なし(部品。実行しない。ほかのスクリプトが import する)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
// 使い方: pageScript(opts) の文字列を、ブラウザの evaluate に渡して集め、finishElements(raw, ctx) で色の書き方と css の分類を直す
// 注意: 相対 import は同じフォルダの中だけ。写し先のスキルのスクリプトのフォルダに、そのまま置いて動く

// 測る見た目の 10 の欄の名前。順は、結果の JSON の欄の順と同じ
export const APPEARANCE_NAMES = ['背景の色', '文字の色', '書体', '文字の大きさ', '文字の太さ', '行の高さ', '内側の余白', '外側の余白', '枠線', '角の丸み'];

// css のセレクタ 1 つの詳細度を [id の数, クラスと属性と擬似クラスの数, タグと擬似要素の数] で返す
export function specificity(selector) {
  // 文字列と属性の中の記号を数えないために、先に消す
  let s = String(selector).replace(/"[^"]*"|'[^']*'/g, '""').replace(/\[[^\]]*\]/g, '[]');
  let a = 0;
  let b = 0;
  let c = 0;
  // :not() と :is() の中は、中のセレクタの詳細度を数える(丸括弧の外の擬似クラスは 1 つとして数える)
  s = s.replace(/:(?:not|is|where|has)\(([^()]*)\)/g, (m, inner) => {
    if (m.startsWith(':where')) return ' ';
    const parts = inner.split(',').map((p) => specificity(p));
    const max = parts.reduce((x, y) => (y[0] > x[0] || (y[0] === x[0] && (y[1] > x[1] || (y[1] === x[1] && y[2] > x[2]))) ? y : x), [0, 0, 0]);
    a += max[0];
    b += max[1];
    c += max[2];
    return ' ';
  });
  // CSS の詳細度は、id、クラスと属性と疑似クラス、要素と疑似要素の 3 つの数で比べるので、記号の形ごとに分けて数える。:: を : と 2 重に数えないように、前後の : を外す
  a += (s.match(/#[\w-]+/g) || []).length;
  b += (s.match(/\.[\w-]+/g) || []).length + (s.match(/\[\]/g) || []).length + (s.match(/(?<!:):(?!:)[\w-]+/g) || []).length;
  c += (s.match(/::[\w-]+/g) || []).length;
  // クラスや id の名前の中の英字を要素の名前と数えないように、先に消してから、つなぎの記号で分ける
  const tags = s.replace(/#[\w-]+|\.[\w-]+|\[\]|::?[\w-]+(?:\([^)]*\))?/g, ' ').split(/[\s>+~]+/).filter((t) => /^[a-zA-Z][\w-]*$/.test(t));
  c += tags.length;
  return [a, b, c];
}

// 色の文字列 1 つを、#rrggbb(アルファが 1 のとき)か rgba(r, g, b, a) の形にする。色でない文字列は、そのまま返す
export function normalizeColor(text) {
  // ブラウザは、同じ色を「,」区切りと空白と「/」区切りのどちらでも返すので、両方を同じ値として読む
  const m = String(text).trim().match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
  if (!m) return String(text);
  const [r, g, b] = [m[1], m[2], m[3]].map((v) => Math.round(Number(v)));
  let alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : Number(m[4]);
  if (alpha >= 1) return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  alpha = Math.round(alpha * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// 文字列の中の rgb() と rgba() をすべて normalizeColor の形にする(枠線や影のように、色が文の中にあるとき)
export function normalizeColorsIn(text) {
  // 枠線や影の値は、色のほかに長さも持つので、色の部分だけを換えて、長さを残す
  return String(text).replace(/rgba?\([^)]*\)/gi, (m) => normalizeColor(m));
}

// スタイルシートの URL か印を、「ファイル」と「種類」にする。origin は画面の origin、cssFiles はアプリのリポジトリの css のパス(リポジトリからの相対)の一覧
// cssFiles が undefined のとき、同じ origin のスタイルシートは案件の css とする。cssFiles があるとき、リポジトリの中に同じパスのファイルがあるものだけを案件の css とする
export function classifySheet(source, { origin, cssFiles } = {}) {
  if (source === '(style 属性)') return { ファイル: '(style 属性)', 種類: 'style 属性' };
  if (source === null || source === undefined || source === '(画面の中の style)') return { ファイル: '(画面の中の style)', 種類: '案件の css' };
  let u;
  try { u = new URL(source); } catch { return { ファイル: String(source), 種類: '外の css' }; }
  if (origin && u.origin !== origin) return { ファイル: String(source), 種類: '外の css' };
  // リポジトリの css のパスは相対で始まるので、比べられるように先頭の / を外す
  const p = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  if (!Array.isArray(cssFiles)) return { ファイル: p, 種類: '案件の css' };
  // URL のパスの後ろから短くしていき、リポジトリの css のパスの終わりと合う最初のものを探す(公開のパスの頭が、リポジトリのフォルダと違うことがあるため)
  const segs = p.split('/');
  let hit;
  for (let k = 0; k < segs.length && !hit; k++) {
    const tail = segs.slice(k).join('/');
    hit = cssFiles.find((f) => f === tail || f.endsWith(`/${tail}`));
  }
  return hit ? { ファイル: hit, 種類: '案件の css' } : { ファイル: String(source), 種類: '外の css' };
}

// ブラウザの中で動かす関数。外の変数を使わない(specificity だけは、pageScript が同じ文字列に入れる)。文字列にして evaluate に渡す
export function collectInPage(opts) {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'HEAD', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'HTML', 'BASE', 'COL', 'COLGROUP', 'DATALIST']);
  const INHERITED = new Set(['color', 'font-family', 'font-size', 'font-weight', 'line-height']);
  // 欄の名前、計算された値の読み方、値を決めている宣言を探す css のプロパティ
  const FIELDS = [
    ['背景の色', ['background-color']],
    ['文字の色', ['color']],
    ['書体', ['font-family']],
    ['文字の大きさ', ['font-size']],
    ['文字の太さ', ['font-weight']],
    ['行の高さ', ['line-height']],
    ['内側の余白', ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']],
    ['外側の余白', ['margin-top', 'margin-right', 'margin-bottom', 'margin-left']],
    ['枠線', ['border-top-width', 'border-top-style', 'border-top-color', 'border-right-width', 'border-bottom-width', 'border-left-width']],
    ['角の丸み', ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius']],
  ];
  const rules = [];
  const unreadable = [];
  let order = 0;
  const walk = (list, info) => {
    for (const r of Array.from(list)) {
      if (r.selectorText !== undefined && r.style) rules.push({ r, info, order: order++ });
      else if (r.cssRules) {
        if (r.media && !matchMedia(r.media.mediaText).matches) continue;
        if (r.conditionText !== undefined && r.media === undefined && typeof CSS !== 'undefined' && CSS.supports && !CSS.supports(r.conditionText)) continue;
        walk(r.cssRules, info);
      }
    }
  };
  const sheets = [...document.styleSheets, ...(document.adoptedStyleSheets || [])];
  for (const sh of sheets) {
    let list;
    try { list = sh.cssRules; } catch (e) { unreadable.push(sh.href || '(読めないスタイルシート)'); continue; }
    walk(list, sh.href ? sh.href : '(画面の中の style)');
  }
  // セレクタの一覧(カンマで分ける。丸括弧の中のカンマでは分けない)
  const splitSelectors = (text) => {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of text) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  const cmp = (x, y) => {
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  };
  const matchedCache = new Map();
  const matchedOf = (el) => {
    if (matchedCache.has(el)) return matchedCache.get(el);
    const list = [];
    for (const item of rules) {
      let best = null;
      for (const sel of splitSelectors(item.r.selectorText)) {
        let ok = false;
        try { ok = el.matches(sel); } catch (e) { ok = false; }
        if (ok) {
          const sp = specificity(sel);
          if (!best || cmp(sp, best.sp) > 0) best = { sel, sp };
        }
      }
      if (best) list.push({ item, sel: best.sel, sp: best.sp });
    }
    matchedCache.set(el, list);
    return list;
  };
  // 要素 1 つの、css のプロパティ 1 つの値を決めている宣言(なければ null)
  const winnerOf = (el, prop) => {
    let win = null;
    // ブラウザが値を決める css の優先の順(!important、style 属性、詳細度、後に書いた宣言)と同じ順で比べ、画面に出た値を決めた宣言を選ぶ
    const better = (c) => {
      if (!win) return true;
      if (c.imp !== win.imp) return c.imp;
      if (c.inline !== win.inline) return c.inline;
      const k = cmp(c.sp, win.sp);
      if (k !== 0) return k > 0;
      return c.order > win.order;
    };
    for (const m of matchedOf(el)) {
      const v = m.item.r.style.getPropertyValue(prop);
      if (v === '') continue;
      const c = { imp: m.item.r.style.getPropertyPriority(prop) === 'important', inline: false, sp: m.sp, order: m.item.order, v, from: m.item.info, sel: m.sel };
      if (better(c)) win = c;
    }
    const iv = el.style ? el.style.getPropertyValue(prop) : '';
    if (iv !== '') {
      const c = { imp: el.style.getPropertyPriority(prop) === 'important', inline: true, sp: [1, 0, 0], order: Infinity, v: iv, from: '(style 属性)', sel: '(style 属性)' };
      if (better(c)) win = c;
    }
    return win;
  };
  const sourceOf = (el, props) => {
    for (const prop of props) {
      let cur = el;
      for (let depth = 0; cur && depth < 40; depth++) {
        const w = winnerOf(cur, prop);
        // これらの語は、親か初めの値を使う指定で、値を決めた css ではないので、親へたどり続ける
        if (w && !/^(inherit|initial|unset|revert)/.test(w.v)) return { 元: w.from, セレクタ: w.sel };
        if (!INHERITED.has(prop)) break;
        cur = cur.parentElement;
      }
    }
    return null;
  };
  const visible = (el, cs) => {
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const read = (cs, el) => {
    const four = (names) => names.map((n) => cs.getPropertyValue(n));
    const same = (a) => (a.every((v) => v === a[0]) ? a[0] : a.join(' '));
    const out = {};
    for (const [name, props] of FIELDS) {
      let value;
      if (name === '内側の余白' || name === '外側の余白') value = four(props).join(' ');
      else if (name === '角の丸み') value = same(four(props));
      else if (name === '枠線') {
        // 太さが最大の辺の、太さと線の種類と色
        const sides = ['top', 'right', 'bottom', 'left'].map((s) => ({ w: cs.getPropertyValue(`border-${s}-width`), st: cs.getPropertyValue(`border-${s}-style`), c: cs.getPropertyValue(`border-${s}-color`) }));
        const big = sides.reduce((x, y) => (parseFloat(y.w) > parseFloat(x.w) ? y : x), sides[0]);
        value = `${big.w} ${big.st} ${big.c}`;
      } else value = cs.getPropertyValue(props[0]);
      const src = sourceOf(el, name === '枠線' ? ['border-top-width', 'border-top-style', 'border-top-color', 'border-right-width', 'border-bottom-width', 'border-left-width'] : props);
      out[name] = { 値: value, 元: src };
    }
    return out;
  };
  const all = [document.body, ...document.body.querySelectorAll('*')];
  const elements = [];
  let skipped = 0;
  for (const el of all) {
    if (SKIP.has(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (!visible(el, cs)) continue;
    if (elements.length >= opts.limit) { skipped++; continue; }
    // HTML の改行と字下げは画面に出ないので、1 つの空白にそろえ、見えている文と同じ形で残す
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim().slice(0, 30);
    const tag = el.tagName.toLowerCase();
    elements.push({
      タグ: tag,
      クラス: Array.from(el.classList),
      種類の属性: el.getAttribute('type'),
      文字: own,
      独自のタグ: tag.includes('-'),
      祖先のタグ: (() => { const t = []; for (let p = el.parentElement; p && t.length < 6; p = p.parentElement) t.push(p.tagName.toLowerCase()); return t; })(),
      見た目: read(cs, el),
    });
  }
  return { 要素: elements, 読めなかったcss: unreadable, 数えなかった要素の数: skipped };
}

// ブラウザの evaluate に渡す文字列(specificity と collectInPage を 1 つの式に入れる)
export function pageScript(opts) {
  return `(() => { ${specificity.toString()}; return (${collectInPage.toString()})(${JSON.stringify(opts)}); })()`;
}

// ブラウザの中で、画面が開けているかの材料を集める式の文字列
export function stateScript() {
  const fn = () => {
    const nav = performance.getEntriesByType('navigation')[0];
    const pw = Array.from(document.querySelectorAll('input[type=password]')).some((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    // 見出しの改行や連続の空白で、権限の誤りの文の途中が切れて見つからなくなるのを防ぐため、1 つの空白にそろえる
    return { origin: location.origin, 最終のパス: location.pathname, 応答の状態: nav && nav.responseStatus ? nav.responseStatus : 0, パスワード欄あり: pw, 見出し: (document.title + ' ' + (document.body ? document.body.innerText : '')).replace(/\s+/g, ' ').slice(0, 300) };
  };
  return `(${fn.toString()})()`;
}

// 画面が開けたかを決める。state は stateScript の結果、requested は依頼の画面のパス。開けたときは null、開けなかったときは理由の文を返す
export function judgeOpened(state, requested) {
  // 検索の条件や末尾の / だけが違う同じ画面を、別の画面に移ったと取り違えないため、外してから比べる
  const strip = (p) => String(p).split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (state.応答の状態 >= 400) return `応答の状態が ${state.応答の状態} だった`;
  if (strip(state.最終のパス) !== strip(requested)) return `別の画面(${state.最終のパス})に移った`;
  // ログインの画面そのものを頼まれたときは、パスワードの欄があっても正しく開けているため、除く
  if (state.パスワード欄あり && !/login|signin|sign-in|ログイン/i.test(requested)) return 'ログインの画面が出た';
  // 権限の誤りを、応答の状態 200 のまま文だけで出すアプリがあるので、文でも見分ける。403 は、金額などの数字の一部に当てないため、語の境目を付ける
  if (/権限がありません|権限がない|アクセスできません|アクセス権|許可されていません|閲覧できません|Forbidden|Access Denied|Not Authorized|Unauthorized|\b403\b/i.test(state.見出し)) return '権限の誤りの画面が出た';
  return null;
}

// collectInPage の結果の要素を、色の書き方をそろえ、css の元を「ファイル」と「種類」にして、結果の JSON の形にする
export function finishElements(raw, ctx) {
  const toCss = (src) => (src ? { ...classifySheet(src.元, ctx), セレクタ: src.セレクタ } : null);
  return raw.要素.map((e) => {
    const 見た目 = {};
    for (const name of APPEARANCE_NAMES) {
      const f = e.見た目[name];
      見た目[name] = { 値: normalizeColorsIn(f.値), css: toCss(f.元) };
    }
    return { タグ: e.タグ, クラス: e.クラス, 種類の属性: e.種類の属性, 文字: e.文字, 独自のタグ: e.独自のタグ, 祖先のタグ: e.祖先のタグ, 見た目 };
  });
}
