// レポートの操作。結果.json と写真は、id が data の要素が持つ。文字は textContent だけで入れる。
const data = JSON.parse(document.getElementById('data').textContent);
const result = data.result;
const state = { screen: 0, width: 0, paint: false, fixes: false, same: false, pick: 1, all: false, follow: false };
const el = (tag, props = {}, ...children) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e) e[k] = v; else e.setAttribute(k, v);
  e.append(...children.filter((c) => c !== null && c !== false));
  return e;
};
const groups = ['変わった', '比べられない', '変わらない'];
const indexes = (g) => result.画面.map((s, i) => (s.結果 === g ? i : -1)).filter((i) => i >= 0);
const first = groups.flatMap(indexes)[0] ?? 0;
state.screen = first;
state.same = result.画面[first]?.結果 === '変わらない';

function item(i) {
  const s = result.画面[i];
  return el('button', { type: 'button', 'aria-current': String(i === state.screen), onclick: () => { Object.assign(state, { screen: i, width: 0, fixes: false, pick: 1, all: false, follow: false }); draw(); } },
    el('span', { textContent: s.名前 }), s.修正 ? el('span', { className: 'fix', textContent: `修正 ${s.修正.length} 件` }) : null);
}
function nav() {
  const out = [];
  for (const g of ['変わった', '比べられない']) if (indexes(g).length) out.push(el('h2', { textContent: `${g}画面` }), ...indexes(g).map(item));
  const same = indexes('変わらない');
  if (same.length) {
    out.push(el('button', { type: 'button', className: 'open', 'aria-expanded': String(state.same), textContent: state.same ? `変わらない画面 ${same.length} 件を閉じる` : `変わらない画面 ${same.length} 件を開く`, onclick: () => { state.same = !state.same; draw(); } }));
    if (state.same) out.push(...same.map(item));
  }
  return out;
}
function zoom(srcs, label) {
  const dialog = document.getElementById('zoom');
  const imgs = srcs.map((src, n) => el('img', { src, alt: n ? '' : label, className: n ? 'over' : '' }));
  dialog.replaceChildren(el('div', { className: 'bar' }, el('button', { type: 'button', textContent: '閉じる', onclick: () => dialog.close() })), el('div', { className: 'full' }, ...imgs));
  dialog.showModal();
}
function shot(title, file, over, missing, width) {
  if (!file) return el('section', {}, el('h3', { textContent: title }), el('p', { className: 'none', textContent: missing }));
  const srcs = [data.images[file], ...(over ? [data.images[over]] : [])];
  const button = el('button', { type: 'button', className: 'shot', title: '元の大きさで見る', onclick: () => zoom(srcs, title) }, ...srcs.map((src, n) => el('img', { src, alt: n ? '' : title, className: n ? 'over' : '' })));
  button.style.maxWidth = `${width}px`;
  return el('section', {}, el('h3', { textContent: title }), button);
}
// 修正は、文か、番号とファイルを持つ形。番号とファイルがあるときは、文の前と後ろに出す。
const fixLine = (f) => (typeof f === 'string' ? el('li', { textContent: f }) : el('li', {}, el('b', { textContent: `番号 ${f.番号}` }), ` ${f.文}`, f.ファイル.length ? el('small', { textContent: f.ファイル.join('、') }) : null));
function fixes(s) {
  if (s.修正 === null) return el('section', { className: 'fixes' }, el('h3', { textContent: '修正の記録なし' }));
  if (!s.修正.length) return el('section', { className: 'fixes' }, el('h3', { textContent: '修正 0 件' }));
  const shown = state.fixes ? s.修正 : s.修正.slice(0, 5);
  const rest = s.修正.length - shown.length;
  return el('section', { className: 'fixes' }, el('h3', { textContent: `このページで行った修正 ${s.修正.length} 件` }),
    el('ol', { className: shown.every((f) => typeof f === 'string') ? '' : 'numbered' }, ...shown.map(fixLine)),
    rest > 0 ? el('button', { type: 'button', textContent: `残り ${rest} 件を開く`, onclick: () => { state.fixes = true; draw(); } }) : null);
}
const LIST = 20;
const colorOf = { 変わった: 'edit', 消えた: 'gone', 増えた: 'born' };
// 変更点の枠は、写真の幅を 100cqw とした長さで置く。写真が縮んでも、番号の字の大きさは変わらない。
const place = (e, width, [x, y, w, h]) => {
  const at = (v) => `${(v / width) * 100}cqw`;
  Object.assign(e.style, { left: at(x), top: at(y), width: at(w), height: at(h) });
  return e;
};
// 選んだ部品の、増えた所の斜線と、減る前の大きさの点線と、増えた長さの札を作る。
function measure(kind, { 前: a, 後: b }, width, first) {
  if (!a || !b) return [];
  const out = [];
  const grown = [b[2] - a[2], b[3] - a[3]].map(Math.round);
  // 右の端が同じ位置のままなら、左へ伸びたとする。
  const left = Math.abs(a[0] + a[2] - b[0] - b[2]) < 1 && Math.abs(a[0] - b[0]) >= 1;
  if (grown[0] > 0) out.push(place(el('span', { className: `hatch ${kind}` }), width, [left ? b[0] : b[0] + a[2], b[1], grown[0], b[3]]));
  if (grown[1] > 0) out.push(place(el('span', { className: `hatch ${kind}` }), width, [b[0], b[1] + a[3], b[2], grown[1]]));
  if (grown[0] < 0 || grown[1] < 0) out.push(place(el('span', { className: `old ${kind}` }), width, [left ? b[0] + b[2] - a[2] : b[0], b[1], a[2], a[3]]));
  const text = [['幅', grown[0]], ['高さ', grown[1]]].filter(([, v]) => v).map(([k, v]) => `${k} ${v > 0 ? '+' : '−'}${Math.abs(v)}`).join('、');
  if (first && text) {
    const tag = place(el('span', { className: `size ${kind}${b[1] < 60 ? ' below' : ''}` }, el('b', { textContent: text })), width, b);
    out.push(tag);
  }
  return out;
}
function marked(w) {
  const layer = el('div', { className: 'layer', 'aria-hidden': 'true' });
  for (const c of w.変更点.一覧) {
    const on = c.番号 === state.pick;
    const kind = colorOf[c.種類];
    c.場所.forEach((p, n) => {
      const spot = p.後 ?? p.前;
      // 左に番号の字が入る空きがある低い部品は、番号を外の左に置いて、部品の中身に重ねない。
      const beside = spot[3] < 40 && spot[0] >= w.幅 * (w.幅 > 700 ? 0.018 : 0.055);
      layer.append(place(el('span', { className: `mark ${kind}${on ? ' on' : ''}${beside ? ' beside' : ''}` }, el('b', { textContent: String(c.番号) })), w.幅, spot));
      if (on) layer.append(...measure(kind, p, w.幅, n === 0));
    });
  }
  const box = el('div', { className: 'marked' }, el('img', { src: data.images[w.後の写真], alt: '変わった部品に番号を付けた、作業の後の写真' }), layer);
  box.style.maxWidth = `${w.幅}px`;
  return el('section', { className: 'diff' }, el('h3', { textContent: '変更点' }), box);
}
const short = (t) => (t.length > 40 ? `${t.slice(0, 40)}…` : t || 'なし');
const wording = (c) => (c.種類 === '消えた' ? '作業の後の画面にない' : c.種類 === '増えた' ? '作業の前の画面にない' : c.変更.map((x) => `${x.項目} ${short(x.前)} → ${short(x.後)}`).join('、'));
function changes(w) {
  if (!w.変更点) return w.違う所 || w.結果 === '変わった' ? el('p', { className: 'reason', textContent: '作業の前の証跡に部品の記録がないため、変更点を出せない。' }) : null;
  const list = w.変更点.一覧;
  const follow = w.変更点.つられて変わった部品;
  const shown = state.all ? list : list.slice(0, LIST);
  const names = [...new Set(follow)].map((n) => { const many = follow.filter((x) => x === n).length; return many > 1 ? `${n} ${many} か所` : n; });
  return el('section', { className: 'changes' }, el('h3', { textContent: `変更点 ${list.length} 件` }),
    list.length ? null : el('p', { textContent: follow.length ? '大きさ、色、文字が変わった部品はなく、位置か大きさがつられて変わった部品だけがある。' : '写真は違うが、部品の大きさ、色、文字、状態の違いは見つからなかった。違う所は、色を付けて確かめられる。' }),
    el('div', { className: 'items' }, ...shown.map((c) => el('button', { type: 'button', 'aria-pressed': String(c.番号 === state.pick), onclick: () => { state.pick = c.番号; draw(); } },
      el('b', { className: `no ${colorOf[c.種類]}`, textContent: String(c.番号) }),
      el('span', {}, el('strong', {}, c.種類 === '変わった' ? '' : el('span', { className: colorOf[c.種類], textContent: `${c.種類} ` }), c.部品), el('span', { textContent: wording(c) }), c.場所.length > 1 ? el('small', { textContent: `同じ変更 ${c.場所.length} か所` }) : null)))),
    list.length > shown.length ? el('button', { type: 'button', textContent: `残り ${list.length - shown.length} 件の変更点を開く`, onclick: () => { state.all = true; draw(); } }) : null,
    follow.length ? el('button', { type: 'button', className: 'follow', 'aria-expanded': String(state.follow), textContent: `位置か大きさがつられて変わった部品 ${follow.length} 件を${state.follow ? '閉じる' : '開く'}`, onclick: () => { state.follow = !state.follow; draw(); } }) : null,
    follow.length && state.follow ? el('p', { textContent: names.join('、') }) : null);
}
function panel() {
  const s = result.画面[state.screen];
  const w = s.幅ごと[state.width];
  const tools = s.幅ごと.map((x, n) => el('button', { type: 'button', 'aria-pressed': String(n === state.width), textContent: `幅 ${x.幅}px`, onclick: () => { Object.assign(state, { width: n, pick: 1, all: false, follow: false }); draw(); } }));
  if (w.違う所) tools.push(el('button', { type: 'button', className: 'paint', 'aria-pressed': String(state.paint), textContent: '違う所に色を付ける', onclick: () => { state.paint = !state.paint; draw(); } }));
  const missing = w.理由 || '写真がない';
  return [
    el('div', { className: 'head' }, el('div', {}, el('h2', { textContent: s.名前 }), s.名前 !== s.パス ? el('p', { className: 'path', textContent: s.パス }) : null), el('div', { className: 'tools' }, ...tools)),
    w.理由 ? el('p', { className: 'reason', textContent: w.結果 === '比べられない' ? `比べられない理由: ${w.理由}` : w.理由 }) : null,
    el('div', { className: `pair${w.変更点?.一覧.length ? ` three${w.幅 > 700 ? ' wide' : ''}` : ''}` }, shot('作業の前', w.前の写真, null, missing, w.幅), shot('作業の後', w.後の写真, state.paint ? w.違う所 : null, missing, w.幅), w.変更点?.一覧.length ? marked(w) : null),
    changes(w),
    fixes(s),
  ].filter(Boolean);
}
function draw() {
  // 書き直すとボタンが作り直されるので、押していたボタンの位置を覚えて、同じ位置のボタンに戻す。
  const buttons = () => [...document.querySelectorAll('nav button,main button')];
  const at = buttons().indexOf(document.activeElement);
  document.querySelector('nav').replaceChildren(...nav());
  document.querySelector('main').replaceChildren(...panel());
  if (at >= 0) buttons()[at]?.focus({ preventScroll: true });
}
draw();
