#!/usr/bin/env node
// 目的: 開いている画面の、見えている部品の名前、位置、大きさ、色、文字の大きさ、オンとオフの状態を集める関数を持つ。画面の中で実行する。
// 引数: なし(capture-screens.mjs が import して、文字列にして画面に渡す)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使うので、単独では実行しない)

// a は { masks: 隠す箇所のセレクタの配列, maxHeight: 写真の高さの上限 }。戻り値は、文書の順の部品の配列。
// 入力欄に入っている値は集めない。隠す箇所と、その中の部品も集めない。
// 文は 1000 字までで返す。呼び出す側が、ID とパスワードを伏せてから短くする。
// 画面に文字列で渡すので、この関数の外の値は使わない。
export const collectParts = (a) => {
  const LIMIT = 3000;
  const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colors = new Map();
  // どの書き方の色も、1 つの点に塗って読み、#rrggbb にそろえる。透明は「なし」とする。
  const color = (c) => {
    if (!colors.has(c)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data;
      const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      colors.set(c, alpha === 0 ? 'なし' : alpha === 255 ? hex : `${hex}(不透明度 ${Math.round(alpha / 2.55)}%)`);
    }
    return colors.get(c);
  };
  const num = (v) => Math.round((parseFloat(v) || 0) * 10) / 10;
  const sides = (...v) => { const n = v.map(num); return n.every((x) => x === n[0]) ? String(n[0]) : n.join(' '); };
  const masked = (e) => a.masks.some((m) => { try { return e.matches(m); } catch (err) { return false; } });
  const out = [];
  const kindOf = (e, tag, role, own) => {
    if (/^h[1-6]$/.test(tag) || role === 'heading') return '見出し';
    if (tag === 'button' || role === 'button' || role === 'tab' || (tag === 'input' && ['button', 'submit', 'reset'].includes(e.type))) return 'ボタン';
    if (role === 'switch' || role === 'checkbox' || role === 'radio' || (tag === 'input' && ['checkbox', 'radio'].includes(e.type))) return '切り替え';
    if (['input', 'textarea', 'select'].includes(tag)) return '入力欄';
    if (tag === 'a' && e.hasAttribute('href')) return 'リンク';
    if (['img', 'svg', 'canvas', 'video', 'picture'].includes(tag)) return '画像';
    return own ? '文字' : '囲み';
  };
  const stateOf = (e, kind) => {
    const s = [];
    const checked = e.getAttribute('aria-checked') ?? (e.tagName === 'INPUT' && kind === '切り替え' ? String(e.checked) : null) ?? e.getAttribute('aria-pressed');
    if (checked !== null) s.push(checked === 'true' ? 'オン' : checked === 'mixed' ? '一部オン' : 'オフ');
    if (e.getAttribute('aria-expanded') !== null) s.push(e.getAttribute('aria-expanded') === 'true' ? '開いている' : '閉じている');
    if (e.getAttribute('aria-selected') === 'true' || (e.getAttribute('aria-current') ?? 'false') !== 'false') s.push('選択中');
    if (e.disabled || e.getAttribute('aria-disabled') === 'true') s.push('押せない');
    return s.join('、') || 'なし';
  };
  const walk = (e, path, parent) => {
    if (out.length >= LIMIT || masked(e)) return;
    const tag = e.localName;
    if (['script', 'style', 'noscript', 'template', 'br', 'option'].includes(tag)) return;
    const css = getComputedStyle(e);
    if (css.display === 'none' || Number(css.opacity) === 0) return;
    let here = parent;
    let leaf = tag === 'svg';
    const box = e.getBoundingClientRect();
    if (css.display !== 'contents' && css.visibility === 'visible' && box.width >= 1 && box.height >= 1) {
      const role = e.getAttribute('role');
      const own = cut([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' '), 1000);
      const kind = kindOf(e, tag, role, own !== '');
      const background = color(css.backgroundColor);
      const lined = ['Top', 'Right', 'Bottom', 'Left'].filter((s) => parseFloat(css[`border${s}Width`]) > 0 && css[`border${s}Style`] !== 'none' && color(css[`border${s}Color`]) !== 'なし');
      const boxed = background !== 'なし' || lined.length > 0 || css.boxShadow !== 'none' || css.backgroundImage !== 'none' || ['入力欄', '切り替え', '画像'].includes(kind);
      const whole = cut(e.innerText, 1000);
      // ボタンと、短い文だけのリンクは、中の文字ごと 1 つの部品にする。
      if (kind === 'ボタン' || (kind === 'リンク' && whole.length <= 40 && !e.querySelector('img,svg,picture'))) leaf = true;
      if (kind !== '囲み' || boxed) {
        let r = box;
        if (!boxed && kind !== 'ボタン') {
          // 地の色も枠もない文字は、行の幅いっぱいの箱でなく、文字がある所の大きさを使う。
          const range = document.createRange();
          range.selectNodeContents(e);
          const t = range.getBoundingClientRect();
          if (t.width >= 1 && t.height >= 1) r = t;
        }
        const x = r.left + scrollX;
        const y = r.top + scrollY;
        if (y < a.maxHeight && x < innerWidth && x + r.width > 0 && y + r.height > 0) {
          const label = e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || (tag === 'input' && kind === 'ボタン' ? e.value : '') || e.getAttribute('placeholder') || e.getAttribute('alt') || (kind === '入力欄' ? '' : whole) || e.getAttribute('title');
          const written = kind === 'ボタン' || leaf ? whole : own;
          here = out.length;
          out.push({
            種類: kind, 名前: cut(label, 1000), 道筋: path, 目印: e.id || e.getAttribute('data-testid') || null, 親: parent,
            箱: boxed || kind === 'ボタン', 場所: [r.left + scrollX, y, r.width, r.height].map((v) => Math.round(v * 10) / 10),
            値: {
              文字: tag === 'svg' ? '' : written,
              ...(written || kind === '入力欄' ? { 文字の大きさ: num(css.fontSize), 文字の太さ: css.fontWeight, 書体: cut(css.fontFamily, 80), 文字の色: color(css.color) } : {}),
              背景の色: background,
              角丸: sides(css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius),
              枠の線: lined.length ? `${sides(css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth)} ${color(css[`border${lined[0]}Color`])}` : 'なし',
              影: css.boxShadow === 'none' ? 'なし' : cut(css.boxShadow, 80),
              不透明度: num(css.opacity),
              内側の余白: sides(css.paddingTop, css.paddingRight, css.paddingBottom, css.paddingLeft),
              状態: stateOf(e, kind),
            },
          });
        }
      }
    }
    if (leaf) return;
    const nth = {};
    for (const c of e.children) { nth[c.localName] = (nth[c.localName] ?? 0) + 1; walk(c, `${path}>${c.localName}${nth[c.localName]}`, here); }
  };
  walk(document.body, 'body', null);
  return out;
};
