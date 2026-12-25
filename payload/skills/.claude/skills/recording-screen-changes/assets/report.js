// レポートの操作。結果.json と写真は、id が data の要素が持つ。文字は textContent だけで入れる。
const data = JSON.parse(document.getElementById('data').textContent);
const result = data.result;
const state = { screen: 0, width: 0, paint: false, fixes: false, same: false };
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
  return el('button', { type: 'button', 'aria-current': String(i === state.screen), onclick: () => { Object.assign(state, { screen: i, width: 0, fixes: false }); draw(); } },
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
function fixes(s) {
  if (s.修正 === null) return el('section', { className: 'fixes' }, el('h3', { textContent: '修正の記録なし' }));
  if (!s.修正.length) return el('section', { className: 'fixes' }, el('h3', { textContent: '修正 0 件' }));
  const shown = state.fixes ? s.修正 : s.修正.slice(0, 5);
  const rest = s.修正.length - shown.length;
  return el('section', { className: 'fixes' }, el('h3', { textContent: `このページで行った修正 ${s.修正.length} 件` }),
    el('ol', {}, ...shown.map((t) => el('li', { textContent: t }))),
    rest > 0 ? el('button', { type: 'button', textContent: `残り ${rest} 件を開く`, onclick: () => { state.fixes = true; draw(); } }) : null);
}
function panel() {
  const s = result.画面[state.screen];
  const w = s.幅ごと[state.width];
  const tools = s.幅ごと.map((x, n) => el('button', { type: 'button', 'aria-pressed': String(n === state.width), textContent: `幅 ${x.幅}px`, onclick: () => { state.width = n; draw(); } }));
  if (w.違う所) tools.push(el('button', { type: 'button', className: 'paint', 'aria-pressed': String(state.paint), textContent: '違う所に色を付ける', onclick: () => { state.paint = !state.paint; draw(); } }));
  const missing = w.理由 || '写真がない';
  return [
    el('div', { className: 'head' }, el('div', {}, el('h2', { textContent: s.名前 }), s.名前 !== s.パス ? el('p', { className: 'path', textContent: s.パス }) : null), el('div', { className: 'tools' }, ...tools)),
    w.理由 ? el('p', { className: 'reason', textContent: w.結果 === '比べられない' ? `比べられない理由: ${w.理由}` : w.理由 }) : null,
    el('div', { className: 'pair' }, shot('作業の前', w.前の写真, null, missing, w.幅), shot('作業の後', w.後の写真, state.paint ? w.違う所 : null, missing, w.幅)),
    fixes(s),
  ].filter(Boolean);
}
function draw() {
  document.querySelector('nav').replaceChildren(...nav());
  document.querySelector('main').replaceChildren(...panel());
}
draw();
