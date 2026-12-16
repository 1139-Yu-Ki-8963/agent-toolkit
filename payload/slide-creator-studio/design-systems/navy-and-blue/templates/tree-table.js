'use strict';
// 置き場の木と表(左に、フォルダとファイルの置き場を枝の線でつないだ木、右に、木の行にそろえた表の列を置く)。見本: examples/tree-table.data.json
const makeParts = require('../parts');

module.exports = {
  name: 'tree-table',
  when: 'フォルダの親と子の中の、どこに何を置き、置いたものが何をするかを言う。左の列に、いちばん上の置き場(root)と、その下のフォルダとファイルを、子ほど右に字下げして 1 行に 1 つずつ積み、親と子を枝の線でつなぐ(部品「置き場の木」)。右の列に、行ごとの文を、木の行と同じ高さの行に置き、文を持つ行は、木の名前から文へ、横の引き出し線でつなぐ(部品「置き場と書くことの表」)。罫線は、見出し行の下の 1 本だけにする。フォルダとファイルは、形で見分ける。結論の一文が指す 1 つの行(focus)は、形と名前を青にし、名前と右の文を太字にする。左の列の幅は、いちばん長い名前の右端に、引き出し線の分を追加した幅とし、右の列を、その右の残りの幅にする。フォルダのように文を持たない行は、引き出し線を引かず、右の列を空ける。文の下に、補足の 2 行目(note)を持つ行は、ふつうの行の高さに本文の 1 行を追加した高さにし、2 行目を 1 行目の下に同じ左端で、ふつうの太さと補助の色で置く(2 行目を持つ行は、表が本文領域の高さに入る数まで)。フォルダの親と子は、道筋を「/」でつないで 1 行にまとめてよい。同じ役割のファイルの行(strong)は、名前を太字にする。絵と矢印は置かない。分類の親と子を、項目とともに見せる中身は、置き場でないので、ほかのデザインシステムの category-tree の組み方にする。',
  parts: ['置き場と書くことの表', '置き場の木'],
  schema: {
    headers: { type: 'list', required: true, maxItems: '置き場の表の列の数', item: { type: 'text', maxChars: '置き場の表の見出しの字数の上限' } },
    root: { type: 'text', required: true, maxChars: '置き場の木の名前の字数の上限' },
    nodes: {
      type: 'list', required: true, maxItems: '置き場の木の子の行の数の上限',
      item: {
        type: 'object',
        fields: {
          path: { type: 'text', required: true, maxChars: '置き場の道筋の字数の上限' },
          text: { type: 'text', maxChars: '置き場の表の文の字数の上限' },
          note: { type: 'text', maxChars: '置き場の表の文の字数の上限' },
        },
      },
    },
    strong: { type: 'list', item: { type: 'text', maxChars: '置き場の道筋の字数の上限' } },
    focus: { type: 'text' },
  },
  render(data, tokens, h) {
    const P = makeParts(tokens, h);
    const { V, T, W, S, e, px, r2 } = P;
    const c = data.content;
    if (c.headers.length !== V('置き場の表の列の数')) throw new Error('headers は、木の列と文の列の 2 つ');
    // 行: いちばん上の置き場(段 0)と、その下のフォルダとファイル。末尾が「/」の道筋(path)をフォルダとする。
    // 親は、前の行のフォルダのうち、道筋がこの行の道筋の頭に当たる、いちばん長いもの。名前は、親の道筋を除いた残り(「services/billing/」のように、フォルダの親と子を 1 行にまとめてよい)。
    const rows = [{ path: '', name: c.root, depth: 0, folder: true, parent: -1 }];
    for (const nd of c.nodes) {
      const path = String(nd.path), folder = path.endsWith('/');
      let parent = 0;
      rows.forEach((r, k) => { if (k > 0 && r.folder && path !== r.path && path.startsWith(r.path) && r.path.length > rows[parent].path.length) parent = k; });
      const name = path.slice(rows[parent].path.length);
      if (!name) throw new Error(`nodes の path が空: ${nd.path}`);
      if (nd.note && !nd.text) throw new Error(`note は、text を持つ行だけに置く: ${nd.path}`);
      rows.push({ path, name, depth: rows[parent].depth + 1, folder, parent, text: nd.text, note: nd.note });
    }
    const strong = c.strong || [];
    for (const sp of strong) if (!rows.some((r) => r.path === sp)) throw new Error(`strong が nodes の path にない: ${sp}`);
    if (c.focus && !rows.some((r) => r.path === c.focus)) throw new Error(`focus が nodes の path にない: ${c.focus}`);
    const treeMax = V('置き場の木の列の幅の上限'), leadGap = V('置き場の表の引き出し線と字の間'), leadMin = V('置き場の表の引き出し線の長さの下限');
    const hdH = V('文字の行の高さ.表の見出し'), rule = V('表の罫線の太さ'), rowH = V('置き場の木の行の高さ');
    const ind = V('置き場の木の字下げ'), gw = V('置き場の木の形の幅'), fh = V('置き場の木のフォルダの形の高さ'), tw = V('置き場の木のフォルダの形のつまみの幅'), th = V('置き場の木のフォルダの形のつまみの高さ');
    const fileW = V('置き場の木のファイルの形の幅'), fold = V('置き場の木のファイルの形の折り返し'), nameGap = V('置き場の木の形と名前の間'), branchGap = V('置き場の木の枝と形の間');
    const lw = V('置き場の木の枝の線の太さ'), textH = V('文字の行の高さ.本文');
    const padT = (rowH - textH) / 2; // 値でない: 字の行を、行の箱の上下の中央に置く
    // 行の高さ: 文の下に 2 行目(note。補足)を持つ行は、ふつうの行の高さに、本文の 1 行を追加した高さにする(2 行目の下にも、ほかの行の字の下と同じ空きを置く)。行の下の罫線は引かない(罫線は、見出し行の下の 1 本だけ)。
    const rowHOf = (r) => (r.note ? rowH + textH : rowH);
    const tops = []; let acc = 0;
    rows.forEach((r) => { tops.push(acc); acc += rowHOf(r); });
    const treeH = acc, top0 = hdH + S + rule, total = top0 + treeH;
    const cy = (i) => tops[i] + rowH / 2; // 値でない: 木の形と名前と 1 行目は、行の上端から、ふつうの行の高さの中央に置く
    // 木: フォルダの形(つまみを持つ四角)とファイルの形(右上の角を折った縦長の四角)と、枝の線。枝の線は、親の形の下の中央から子の行の中央の高さまで下り、子の形の左へ右に折れる。
    let shapes = '', maxDepth = 0;
    rows.forEach((r, i) => {
      const x = r.depth * ind, color = r.path === c.focus ? 'var(--accent)' : 'var(--sub)';
      maxDepth = Math.max(maxDepth, r.depth);
      // ファイルの形は、形の幅の枠の右に寄せて、名前との間を、フォルダと同じにする。枝の線は、形の左端の手前(枝と形の間)まで引く。
      const sx = r.folder ? x : x + gw - fileW;
      if (r.folder) {
        const y = cy(i) - fh / 2;
        shapes += `<path d="M${x} ${r2(y)}H${x + tw}V${r2(y + th)}H${x + gw}V${r2(y + fh)}H${x}Z" style="fill:${color}"/>`;
      } else {
        const y = cy(i) - gw / 2; // 値でない: ファイルの形の高さは、形の幅と同じ
        shapes += `<path d="M${r2(sx)} ${r2(y)}H${r2(sx + fileW - fold)}L${r2(sx + fileW)} ${r2(y + fold)}V${r2(y + gw)}H${r2(sx)}Z" style="fill:${color}"/>`;
      }
      if (r.parent >= 0) {
        const p = rows[r.parent], px0 = p.depth * ind + gw / 2;
        shapes += `<path d="M${r2(px0)} ${r2(cy(r.parent) + fh / 2)}V${r2(cy(i))}H${r2(sx - branchGap)}" fill="none" style="stroke:var(--sub)" stroke-width="${lw}"/>`;
      }
    });
    const svgW = maxDepth * ind + gw;
    let html = `<svg data-part="置き場の木" style="left:0;top:${top0}px" width="${svgW}" height="${treeH}" viewBox="0 0 ${svgW} ${treeH}" aria-hidden="true">${shapes}</svg>`;
    // 表: 左の列の幅は、いちばん長い名前の右端に、引き出し線の分(線の両端の間と、線の長さの下限)を追加した幅(上限つき)。右の列は、残りの幅。罫線は、見出し行の下の、幅いっぱいの 1 本だけ。
    // 文を持つ行は、名前の右端から文の左端へ、1 行目の上下の中央の高さに、罫線と同じ太さで、補助の色(木の枝の線と同じ色)の引き出し線を引く(両端は、名前と文から同じ間をあける)。文を持たない行は、同じ幅の空きだけを置く。
    let cells = `<div style="padding-bottom:${S}px"><div ${T('表の見出し')}>${e(c.headers[0])}</div></div><div style="padding-bottom:${S}px"><div ${T('表の見出し')}>${e(c.headers[1])}</div></div>`;
    cells += `<div style="grid-column:1/-1;height:0;border-top:${rule}px solid var(--line)"></div>`;
    rows.forEach((r) => {
      const f = r.path === c.focus, rh = rowHOf(r);
      const b = f || strong.includes(r.path); // 太字: 結論が指す行と、strong の行
      const box = `box-sizing:content-box;height:${r2(rh - padT)}px;padding-top:${r2(padT)}px`;
      const lead = `<div${r.text ? ' data-lead' : ''} style="flex:1;min-width:${leadMin}px;height:${rule}px;margin:0 ${leadGap}px${r.text ? ';background:var(--sub)' : ''}"></div>`;
      cells += `<div style="${box};padding-left:${r.depth * ind + gw + nameGap}px"><div style="display:flex;align-items:center;height:${textH}px"><div ${T(b ? '図の中のカードの名前' : '本文')}${f ? ' data-emphasis' : ''} style="flex:none;white-space:nowrap${f ? ';color:var(--accent)' : ''}">${e(r.name)}</div>${lead}</div></div>`;
      // 右の列: 行の文と、その下の 2 行目。結論が指す行の文は、1 行目だけを太字にし、2 行目は、どの行も本文のふつうの太さで、補助の色にする(1 行目が扱い、2 行目がその補足であることを、色で見分けさせる)。
      cells += `<div style="${box}">` +
        (r.text ? `<div ${T(f ? '図の中のカードの名前' : '本文')}>${e(r.text)}</div>` : '') +
        (r.note ? `<div ${T('本文')} style="color:var(--sub)">${e(r.note)}</div>` : '') + '</div>';
    });
    html += `<div style="left:0;top:0;width:${W}px;display:grid;grid-template-columns:fit-content(${treeMax + leadGap + leadMin + leadGap}px) 1fr">${cells}</div>`;
    return { css: '', body: `<div class="fg" data-part="置き場と書くことの表" data-full-width style="width:${W}px;height:${total}px">${html}</div>` };
  },
};
