// レポートの操作。結果.json と写真は、id が data の要素が持つ。文字は textContent だけで入れる。
const data = JSON.parse(document.getElementById('data').textContent);
const result = data.result;
const state = { screen: 0, width: 0, side: '後', paint: false, fixes: false, same: false, pick: 1, all: false, follow: false, kind: 'すべて' };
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
// 画面か幅を選び直したときに、選んだ変更点と開いた一覧を初めに戻す。
const fresh = { side: '後', pick: 1, all: false, follow: false, kind: 'すべて' };

function item(i) {
  const s = result.画面[i];
  const many = Math.max(0, ...s.幅ごと.map((w) => w.変更点?.一覧.length ?? 0));
  return el('button', { type: 'button', 'aria-current': String(i === state.screen), onclick: () => { Object.assign(state, fresh, { screen: i, width: 0, fixes: false }); draw(); } },
    el('span', { textContent: s.名前 }), many ? el('span', { className: 'fix', textContent: `変更点 ${many}` }) : null);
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
const LIST = 12;
const kinds = ['変わった', '増えた', '消えた'];
const colorOf = { 変わった: 'edit', 消えた: 'gone', 増えた: 'born' };
// 変更点の枠は、写真の幅を 100cqw とした長さで置く。写真が縮んでも、番号の字の大きさは変わらない。
const place = (e, width, [x, y, w, h]) => {
  const at = (v) => `${(v / width) * 100}cqw`;
  Object.assign(e.style, { left: at(x), top: at(y), width: at(w), height: at(h) });
  return e;
};
const grownBy = (a, b) => [b[2] - a[2], b[3] - a[3]].map(Math.round);
// 増えた長さと減った長さの文。大きさが同じときは空。
const sizeText = ({ 前: a, 後: b }) => (a && b ? [['幅', grownBy(a, b)[0]], ['高さ', grownBy(a, b)[1]]].filter(([, v]) => v).map(([k, v]) => `${k} ${v > 0 ? '+' : '−'}${Math.abs(v)}`).join('、') : '');
// 大きさが同じで位置だけが違うときの、動いた向きと長さの文。
const moveText = ({ 前: a, 後: b }) => (a && b && [2, 3].every((n) => Math.abs(a[n] - b[n]) < 1) ? [['左へ', '右へ'], ['上へ', '下へ']].flatMap(([less, more], n) => (Math.abs(b[n] - a[n]) >= 1 ? [`${b[n] < a[n] ? less : more} ${Math.round(Math.abs(b[n] - a[n]))}`] : [])).join('、') : '');
// 選んだ部品の、増えた所の斜線と、減る前の大きさの点線を作る。
function measure(kind, { 前: a, 後: b }, width) {
  if (!a || !b) return [];
  const out = [];
  const grown = grownBy(a, b);
  // 右の端が同じ位置のままなら、左へ伸びたとする。
  const left = Math.abs(a[0] + a[2] - b[0] - b[2]) < 1 && Math.abs(a[0] - b[0]) >= 1;
  if (grown[0] > 0) out.push(place(el('span', { className: `hatch ${kind}` }), width, [left ? b[0] : b[0] + a[2], b[1], grown[0], b[3]]));
  if (grown[1] > 0) out.push(place(el('span', { className: `hatch ${kind}` }), width, [b[0], b[1] + a[3], b[2], grown[1]]));
  if (grown[0] < 0 || grown[1] < 0) out.push(place(el('span', { className: `old ${kind}` }), width, [left ? b[0] + b[2] - a[2] : b[0], b[1], a[2], a[3]]));
  return out;
}
// 写真の上に置く、変更点の番号の枠。only に番号を渡すと、その変更点だけを置く。
function layer(w, after, only) {
  const out = el('div', { className: 'layer', 'aria-hidden': 'true' });
  for (const c of w.変更点.一覧) {
    if (only !== null && c.番号 !== only) continue;
    const on = c.番号 === (only ?? state.pick);
    const kind = colorOf[c.種類];
    c.場所.forEach((p, n) => {
      const spot = after ? p.後 ?? p.前 : p.前;
      if (!spot) return;
      // 右に番号の字が入る空きがある低い部品は、番号を外の右に置く。部品の中身にも、左に並ぶ図にも重ねない。
      const beside = spot[3] < 40 && spot[0] + spot[2] <= w.幅 * (w.幅 > 700 ? 0.96 : 0.9);
      // 高い部品の番号は、左の端の部品なら枠の左の外に置く。左の端でない 2 か所目からは、隣の文字に重なるので枠だけにする。
      const outer = !beside && spot[0] < w.幅 * 0.05;
      const badge = beside || outer || n === 0 ? el('b', { textContent: String(c.番号) }) : null;
      out.append(place(el('span', { className: `mark ${kind}${on ? ' on' : ''}${beside ? ' beside' : ''}${outer ? ' outer' : ''}${after && p.後 ? '' : ' was'}` }, badge), w.幅, spot));
      if (on && after && only === null) out.append(...measure(kind, p, w.幅));
    });
  }
  return out;
}
// 写真の枠。内側の余白に、部品の外の枠と番号を収める。写真と重ねる層は、内側の要素に置く。
function framed(w, ...children) {
  const box = el('div', { className: 'marked' }, el('div', { className: 'canvas' }, ...children.slice(0, 2)), ...children.slice(2));
  box.style.maxWidth = `calc(${w.幅}px + var(--so-space-2xl) * 2)`;
  return box;
}
// 作業の前か後の写真を 1 枚で見せ、ボタンで入れ替える。変更点があるときは、番号の枠を重ねる。
function photo(w) {
  const after = state.side === '後';
  const file = after ? w.後の写真 : w.前の写真;
  const title = `作業の${state.side}`;
  const sides = el('div', { className: 'seg' }, ...['前', '後'].map((k) => el('button', { type: 'button', 'aria-pressed': String(state.side === k), textContent: `作業の${k}`, onclick: () => { state.side = k; draw(); } })));
  if (!file) return el('section', { className: 'photo' }, sides, el('p', { className: 'none', textContent: w.理由 || '写真がない' }));
  const over = after && state.paint ? w.違う所 : null;
  const srcs = [data.images[file], ...(over ? [data.images[over]] : [])];
  const button = el('button', { type: 'button', className: 'shot', title: '元の大きさで見る', onclick: () => zoom(srcs, title) }, ...srcs.map((src, n) => el('img', { src, alt: n ? '' : title, className: n ? 'over' : '' })));
  const list = w.変更点?.一覧 ?? [];
  // 増えた長さの札は、写真の文字を隠さないように、写真の下に置く。作業の前に入れ替えても写真が動かないように、場所は残す。
  const picked = list.find((c) => c.番号 === state.pick);
  const text = picked ? sizeText(picked.場所[0]) : '';
  const tag = text ? el('p', { className: `size ${colorOf[picked.種類]}` }, el('span', { textContent: `変更点 ${picked.番号}` }), el('b', { textContent: text })) : null;
  if (tag && !after) tag.style.visibility = 'hidden';
  const box = framed(w, button, list.length ? layer(w, after, null) : null, tag);
  const legend = kinds.filter((k) => list.some((c) => c.種類 === k)).map((k) => el('span', { className: colorOf[k], textContent: k }));
  return el('section', { className: 'photo' }, sides, box, legend.length ? el('p', { className: 'legend' }, ...legend) : null);
}
const short = (t) => (t.length > 40 ? `${t.slice(0, 40)}…` : t || 'なし');
const isColor = (t) => /^(#[0-9a-f]{3,8}|rgba?\([0-9., %/]+\))$/i.test(t);
// 色の値は、色の四角を値の前に置く。
function value(t, full) {
  const text = full ? t || 'なし' : short(t);
  if (!isColor(t)) return [text];
  const sw = el('i', { className: 'sw', 'aria-hidden': 'true' });
  sw.style.background = t;
  return [sw, text];
}
const wording = (c) => (c.種類 === '消えた' ? ['作業の後の画面にない'] : c.種類 === '増えた' ? ['作業の前の画面にない'] : c.変更.flatMap((x, n) => [`${n ? '、' : ''}${x.項目} `, ...value(x.前), ' → ', ...value(x.後)]));
function changes(s, w) {
  if (!w.変更点) return w.違う所 || w.結果 === '変わった' ? el('p', { className: 'reason', textContent: '作業の前の証跡に部品の記録がないため、変更点を出せない。' }) : null;
  const list = w.変更点.一覧;
  const follow = w.変更点.つられて変わった部品;
  const has = kinds.filter((k) => list.some((c) => c.種類 === k));
  if (!has.includes(state.kind)) state.kind = 'すべて';
  const picked = state.kind === 'すべて' ? list : list.filter((c) => c.種類 === state.kind);
  const shown = state.all ? picked : picked.slice(0, LIST);
  const names = [...new Set(follow)].map((n) => { const many = follow.filter((x) => x === n).length; return many > 1 ? `${n} ${many} か所` : n; });
  const filter = has.length > 1 ? el('div', { className: 'seg' }, ...['すべて', ...has].map((k) => el('button', { type: 'button', 'aria-pressed': String(k === state.kind), textContent: `${k} ${k === 'すべて' ? list.length : list.filter((c) => c.種類 === k).length}`, onclick: () => { Object.assign(state, { kind: k, all: false }); draw(); } }))) : null;
  return el('section', { className: 'changes' }, el('h3', { textContent: `変更点 ${list.length} 件` }),
    list.length ? null : el('p', { textContent: follow.length ? '大きさ、色、文字が変わった部品はなく、位置か大きさがつられて変わった部品だけがある。' : '写真は違うが、部品の大きさ、色、文字、状態の違いは見つからなかった。違う所は、色を付けて確かめられる。' }),
    filter,
    el('div', { className: 'items' }, ...shown.map((c) => el('button', { type: 'button', 'aria-pressed': String(c.番号 === state.pick), onclick: () => { state.pick = c.番号; draw(); detail(s, w, picked, c); } },
      el('b', { className: `no ${colorOf[c.種類]}`, textContent: String(c.番号) }),
      el('span', {}, el('strong', {}, c.種類 === '変わった' ? null : el('span', { className: `so-tag so-tag-${c.種類 === '増えた' ? 'ok' : 'fix'}`, textContent: c.種類 }), c.部品), el('span', {}, ...wording(c)), c.場所.length > 1 ? el('small', { textContent: `同じ変更 ${c.場所.length} か所` }) : null),
      el('span', { className: 'go', 'aria-hidden': 'true', textContent: '›' })))),
    picked.length > shown.length ? el('button', { type: 'button', textContent: `残り ${picked.length - shown.length} 件の変更点を開く`, onclick: () => { state.all = true; draw(); } }) : null,
    follow.length ? el('button', { type: 'button', className: 'follow', 'aria-expanded': String(state.follow), textContent: `位置か大きさがつられて変わった部品 ${follow.length} 件を${state.follow ? '閉じる' : '開く'}`, onclick: () => { state.follow = !state.follow; draw(); } }) : null,
    follow.length && state.follow ? el('p', { textContent: names.join('、') }) : null);
}
// 部品の周りの、切り出す範囲。左、上、幅、高さの順。端の部品でも外の枠が切れないように、写真の外まで余白を取る。
function around([x, y, w, h]) {
  const pad = 12;
  return [x - pad, y - pad, w + pad * 2, h + pad * 2];
}
// 位置だけが動いた部品は、前と後の両方が入る 1 つの範囲にする。遠くへ動いて範囲が重ならないときは、分ける。
function ranges(p, rects) {
  const each = rects.map(around);
  if (each.length < 2 || !moveText(p)) return each;
  const [[ax, ay, aw, ah], [bx, by, bw, bh]] = each;
  if (bx >= ax + aw || ax >= bx + bw || by >= ay + ah || ay >= by + bh) return each;
  const x = Math.min(ax, bx);
  const y = Math.min(ay, by);
  const both = [x, y, Math.max(ax + aw, bx + bw) - x, Math.max(ay + ah, by + bh) - y];
  return [both, both];
}
// 切り出した範囲が、決まった大きさに入る倍率。作業の前と後は、小さいほうの倍率にそろえる。
const fit = (list) => Math.min(3, ...list.flatMap(([, , cw, ch]) => [Math.min(400, innerWidth - 96) / cw, 220 / ch]));
// 部品の周りだけを、写真から切り出して拡大する。部品の幅に、寸法の線を付ける。
function crop(title, file, rect, w, kind, scale, extra, [x0, y0, cw, ch], moved) {
  const px = (v) => `${v * scale}px`;
  const inner = el('div', { className: 'cropin' }, el('img', { src: data.images[file], alt: title }),
    el('div', { className: 'layer', 'aria-hidden': 'true' }, place(el('span', { className: `mark ${kind} on` }), w.幅, rect), ...extra));
  Object.assign(inner.style, { width: px(w.幅), left: px(-x0), top: px(-y0) });
  const box = el('div', { className: 'crop' }, inner);
  Object.assign(box.style, { width: px(cw), height: px(ch) });
  const dim = el('div', { className: 'dim', 'aria-hidden': 'true' });
  Object.assign(dim.style, { marginLeft: px(rect[0] - x0), width: px(rect[2]) });
  return el('figure', { className: 'cropbox' }, el('figcaption', { textContent: `${title}(${Number(scale.toFixed(1))} 倍)` }), box, dim,
    el('p', { className: 'so-sub', textContent: `幅 ${Math.round(rect[2])}、高さ ${Math.round(rect[3])}` }),
    moved ? el('p', { className: `moved ${kind}` }, el('b', { textContent: moved })) : null);
}
// 変更点 1 件の詳細を、モーダルに出す。list は、一覧に出ている変更点の並び。
function detail(s, w, list, c) {
  const dialog = document.getElementById('detail');
  const kind = colorOf[c.種類];
  const at = list.indexOf(c);
  const go = (step) => { const next = list[at + step]; state.pick = next.番号; if (at + step >= LIST) state.all = true; draw(); detail(s, w, list, next); (dialog.querySelector(step > 0 ? '.next' : '.prev') ?? dialog.querySelector('.close')).focus(); };
  const items = c.変更.map((x) => x.項目);
  const title = c.種類 === '増えた' ? `${c.部品}が増えた` : c.種類 === '消えた' ? `${c.部品}が消えた` : `${c.部品}の${items.slice(0, 3).join('、')}${items.length > 3 ? 'など' : ''}が変わった`;
  const p = c.場所[0];
  // 位置だけが動いたときは、作業の後の絵に、前の位置の点線と、動いた向きと長さを出す。
  const moved = moveText(p);
  const from = moved ? [place(el('span', { className: `from ${kind}` }), w.幅, p.前)] : [];
  const sides = [p.前 && w.前の写真 ? ['作業の前', w.前の写真, p.前, [], ''] : null, p.後 && w.後の写真 ? ['作業の後', w.後の写真, p.後, [...measure(kind, p, w.幅), ...from], moved] : null].filter(Boolean);
  const views = ranges(p, sides.map((x) => x[2]));
  const scale = fit(views);
  const crops = sides.map(([name, photoFile, rect, extra, text], n) => crop(name, photoFile, rect, w, kind, scale, extra, views[n], text));
  const chips = c.変更.filter((x) => isColor(x.前) || isColor(x.後)).map((x) => el('div', { className: 'chips' }, el('span', { textContent: x.項目 }),
    ...[x.前, x.後].flatMap((v, n) => [n ? el('span', { 'aria-hidden': 'true', textContent: '→' }) : null, el('span', { className: 'chip' }, ...value(v, true))])));
  const after = Boolean(w.後の写真);
  const file = after ? w.後の写真 : w.前の写真;
  const where = file ? framed(w, el('img', { src: data.images[file], alt: `変更点の位置を示した、${after ? '作業の後' : '作業の前'}の写真`, className: 'shot' }), layer(w, after, c.番号)) : null;
  const table = c.変更.length ? el('table', { className: 'so-table' },
    el('thead', {}, el('tr', {}, ...['項目', '作業の前', '作業の後'].map((t) => el('th', { scope: 'col', textContent: t })))),
    el('tbody', {}, ...c.変更.map((x) => el('tr', {}, el('th', { scope: 'row', textContent: x.項目 }), el('td', {}, ...value(x.前, true)), el('td', {}, ...value(x.後, true)))))) : el('p', {}, ...wording(c));
  const widths = s.幅ごと.filter((x) => x.変更点?.一覧.some((o) => o.部品 === c.部品 && o.種類 === c.種類)).map((x) => x.幅);
  dialog.replaceChildren(el('div', { className: 'sheet' },
    el('div', { className: 'dhead' }, el('b', { className: `no ${kind} on`, textContent: String(c.番号) }),
      el('div', {}, el('h2', { id: 'detail-title', textContent: title }), el('p', { className: 'where' }, el('span', { textContent: s.名前 }), s.名前 !== s.パス ? el('span', { textContent: s.パス }) : null, el('span', { textContent: `幅 ${w.幅}px` }))),
      el('button', { type: 'button', className: 'close', textContent: '閉じる', onclick: () => dialog.close() })),
    el('div', { className: 'dbody' },
      el('div', {}, crops.length ? el('div', { className: 'crops' }, ...crops) : null, ...chips, where ? el('h3', { textContent: '画面の中の位置' }) : null, where),
      el('div', {}, table,
        c.場所.length > 1 ? el('h3', { textContent: '同じ変更の数' }) : null, c.場所.length > 1 ? el('p', { textContent: `${c.場所.length} か所` }) : null,
        widths.length > 1 ? el('h3', { textContent: '同じ部品が変わった幅' }) : null, widths.length > 1 ? el('p', { className: 'same' }, ...widths.map((x) => el('span', { textContent: `幅 ${x}px` }))) : null)),
    el('div', { className: 'dfoot' }, el('span', { className: 'so-sub', textContent: `${list.length} 件のうち ${at + 1} 件目` }),
      at > 0 ? el('button', { type: 'button', className: 'prev', textContent: '前の変更点を見る', onclick: () => go(-1) }) : null,
      at < list.length - 1 ? el('button', { type: 'button', className: 'next so-btn-primary', textContent: '次の変更点を見る', onclick: () => go(1) }) : null)));
  dialog.setAttribute('aria-labelledby', 'detail-title');
  if (!dialog.open) dialog.showModal();
}
// モーダルの外の暗い所を押すと、モーダルを閉じる。
document.getElementById('detail').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
function panel() {
  const s = result.画面[state.screen];
  const w = s.幅ごと[state.width];
  const tools = s.幅ごと.map((x, n) => el('button', { type: 'button', 'aria-pressed': String(n === state.width), textContent: `幅 ${x.幅}px`, onclick: () => { Object.assign(state, fresh, { width: n }); draw(); } }));
  if (w.違う所) tools.push(el('button', { type: 'button', className: 'paint', 'aria-pressed': String(state.paint), textContent: '違う所に色を付ける', onclick: () => { state.paint = !state.paint; if (state.paint) state.side = '後'; draw(); } }));
  const list = changes(s, w);
  return [
    el('div', { className: 'head' }, el('div', {}, el('h2', { textContent: s.名前 }), s.名前 !== s.パス ? el('p', { className: 'path', textContent: s.パス }) : null), el('div', { className: 'tools' }, ...tools)),
    w.理由 ? el('p', { className: 'reason', textContent: w.結果 === '比べられない' ? `比べられない理由: ${w.理由}` : w.理由 }) : null,
    el('div', { className: `view${list ? '' : ' solo'}` }, photo(w), list, fixes(s)),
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
