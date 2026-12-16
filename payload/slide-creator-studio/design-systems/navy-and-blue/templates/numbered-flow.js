'use strict';
// 番号付きの流れ(手順の 1 つずつを、絵と番号を持つカードで左から右へ並べ、右向きの矢印でつなぐ)。見本: examples/numbered-flow.data.json
const makeParts = require('../parts');
const illustration = require('../illustration');

module.exports = {
  name: 'numbered-flow',
  when: '1 人の読者が、どの順に何をするか(手順 2〜4 つ)を言い、手順のすべてを、手順の中身を表す絵で見せる。手順のカードを、本文領域の幅いっぱいに、左から右へ同じ幅で並べ、カードとカードの間を、順を示す右向きの矢印でつなぐ。カードは、上から、白い枠に入れた絵、手順の番号、手順の名前(2 行まで)を持つ。絵(picture)は、素材のイラスト(kind: illustration)か、単色の形で描いた絵(部品「手順の絵」。kind: changes は変更の行を持つファイル、terminal は打ったコマンドを 1 行見せる端末の窓、findings は指摘の行が並んだ一覧)から、手順の中身を表すものを選ぶ。絵を必ず持たせるのは、絵のないカードが、原則「文を枠で区切っただけのスライドを置かない」の、文を枠に入れただけの形になるからである。カードは、説明の行を持たない。手順の中身は、絵が見せる。結論の一文が 1 つの手順を指すときは、その手順の名前を focus にして、カードを、薄い青の塗りと青い枠にする。手順が 3 つまでで番号が要らないときは steps-illustrated を、役割が 2 つ以上あるときは swimlane を、何をすると次へ移るかを矢印の名前で言うときは state-transition を使う。矢印は、順を示す矢印なので、名前を持たない(原則「矢印を、順番かつながりの意味がある所だけに置く」)。',
  parts: ['番号付きの流れのカード', '主役のカード', 'イラストの枠', 'イラスト', '手順の絵', '矢印'],
  schema: {
    steps: {
      type: 'list', required: true, maxItems: '番号付きの流れのカードの数の上限',
      item: {
        type: 'object',
        fields: {
          picture: {
            type: 'object', required: true,
            fields: {
              kind: { type: 'text', required: true },
              image: { type: 'image' },
              text: { type: 'text', maxChars: '手順の絵の端末の字数の上限' },
            },
          },
          name: { type: 'text', required: true, maxChars: '番号付きの流れの名前の字数の上限' },
        },
      },
    },
    focus: { type: 'text' },
  },
  render(data, tokens, h) {
    const P = makeParts(tokens, h);
    const { V, T, W, S, e, px, r2 } = P;
    const c = data.content;
    const n = c.steps.length;
    if (n < 2) throw new Error('steps は、2 つ以上');
    if (c.focus && !c.steps.some((s) => s.name === c.focus)) throw new Error(`focus が steps の name にない: ${c.focus}`);
    const gap = V('番号付きの流れのカードの間'), pad = V('カードの余白'), arrowGap = V('番号付きの流れの矢印とカードの間');
    const cardW = (W - (n - 1) * gap) / n;
    const numH = V('文字の行の高さ.カードの見出し'), nameH = V('文字の行の高さ.図の中のカードの名前') * V('番号付きの流れの名前の行の数');
    const numGap = V('間隔.番号と手順の名前');
    // 上から、絵の枠、番号、名前(2 行の高さ)を積む。絵の枠の上端と、番号と名前の上端が、すべてのカードでそろう。
    const boxH = V('番号付きの流れの絵の枠の高さ'), picGap = V('絵と、絵が表す名前の間'), inner = cardW - pad * 2; // 値でない: 左右の余白
    const cardH = pad + boxH + picGap + numH + numGap + nameH + pad; // 値でない: カードの高さは、中身と、上下のカードの余白を追加した高さ
    const aH = V('矢じりの底辺') + V('矢印の図の上下の余り');
    // 形で描いた絵(部品「手順の絵」): 白い枠の左右と上下の中央に、同じ高さの形を置く。
    const shH = V('手順の絵の形の高さ'), bar = V('手順の絵の棒の太さ'), rad = V('カードの角丸');
    const frame = (w, inner2) => `<div data-part="イラストの枠" style="position:relative;flex:none;width:${px(inner)};height:${px(boxH)};background:var(--bg)"><div data-part="手順の絵" style="position:absolute;left:${r2((inner - w) / 2)}px;top:${r2((boxH - shH) / 2)}px;width:${px(w)};height:${px(shH)}">${inner2}</div></div>`; // 値でない: 枠の中央に置く
    const svg = (w, shapes) => `<svg width="${w}" height="${shH}" viewBox="0 0 ${w} ${shH}" style="position:absolute;left:0;top:0" aria-hidden="true">${shapes}</svg>`;
    const rows = (count, pitch) => (shH - (count * bar + (count - 1) * (pitch - bar))) / 2; // 値でない: 行のまとまりを、形の上下の中央に置く
    const picture = (p) => {
      if (p.kind === 'illustration') {
        if (!p.image) throw new Error('picture.kind が illustration のときは、image が要る');
        return illustration(P, h, p.image, inner, boxH, { valign: 'bottom' });
      }
      if (p.kind === 'changes') {
        // 変更の行を持つファイル: 右上の角を折ったファイルの形の中に、行の棒を積み、変えた行の棒を濃くする。
        const w = V('手順の絵のファイルの形の幅'), fold = V('手順の絵のファイルの形の折り返し'), count = V('手順の絵の変更の行の数'), pitch = bar * 2; // 値でない: 棒と棒の間を、棒の太さと同じにする
        let s = `<path d="M0 0H${w - fold}L${w} ${fold}V${shH}H0Z" style="fill:var(--tint)"/>`;
        const y0 = rows(count, pitch);
        for (let k = 0; k < count; k++) {
          const changed = k === 1 || k === 2; // 値でない: 上から 2 本目と 3 本目を、変えた行とする
          s += `<rect x="${pad}" y="${r2(y0 + k * pitch)}" width="${k === count - 1 ? V('手順の絵の変更の最後の行の長さ') : r2(w - pad * 2)}" height="${bar}" style="fill:${changed ? 'var(--ink)' : 'var(--line)'}"/>`;
        }
        return frame(w, svg(w, s));
      }
      if (p.kind === 'terminal') {
        // 端末の窓: 濃い紺の面の左上に、打ったコマンドを 1 行置く。
        if (!p.text) throw new Error('picture.kind が terminal のときは、text が要る');
        const w = V('手順の絵の面の幅');
        return frame(w, `<div style="position:absolute;left:0;top:0;width:${px(w)};height:${px(shH)};background:var(--ink);border-radius:${rad}px"><div ${T('ラベル')} style="position:absolute;left:${pad}px;top:${pad}px;white-space:nowrap;color:var(--bg)">${e(p.text)}</div></div>`);
      }
      if (p.kind === 'findings') {
        // 指摘の一覧: 薄い塗りの面に、印の四角と横の棒の行を積む。
        const w = V('手順の絵の面の幅'), count = V('手順の絵の指摘の行の数'), pitch = bar * 3; // 値でない: 行と行の間を、棒の太さの 2 倍にする
        let s = `<rect x="0" y="0" width="${w}" height="${shH}" rx="${rad}" style="fill:var(--tint)"/>`;
        const y0 = rows(count, pitch);
        for (let k = 0; k < count; k++) {
          const y = r2(y0 + k * pitch), bx = pad + bar * 2; // 値でない: 印の四角の右に、棒の太さと同じ間を空ける
          s += `<rect x="${pad}" y="${y}" width="${bar}" height="${bar}" style="fill:var(--ink)"/><rect x="${bx}" y="${y}" width="${k === 1 ? V('手順の絵の指摘の短い行の長さ') : r2(w - pad - bx)}" height="${bar}" style="fill:var(--sub)"/>`; // 値でない: 2 行目を、短い行にする
        }
        return frame(w, svg(w, s));
      }
      throw new Error(`picture.kind は、illustration、changes、terminal、findings のどれか: ${p.kind}`);
    };
    let html = '';
    c.steps.forEach((s, i) => {
      const f = s.name === c.focus, x = i * (cardW + gap);
      html += `<div ${f ? 'data-part="主役のカード" data-emphasis' : 'data-part="番号付きの流れのカード"'} class="nf${f ? ' mn' : ''}" style="left:${r2(x)}px;top:0;width:${px(cardW)};height:${cardH}px;padding:${pad}px ${pad}px 0">` +
        picture(s.picture) +
        `<div ${T('カードの見出し', 'nm')} style="margin-top:${picGap}px">${i + 1}</div>` + // 値でない: 手順の番号は、1 から数える
        `<div ${T('図の中のカードの名前', 'nm')} style="margin-top:${numGap}px;min-height:${nameH}px;white-space:pre-line">${e(s.name)}</div></div>`;
      if (i < n - 1) {
        // 矢印は、絵の枠の上下の中央の高さに置く。
        html += `<svg data-part="矢印" style="left:${r2(x + cardW)}px;top:${r2(pad + boxH / 2 - aH / 2)}px" width="${r2(gap)}" height="${aH}" viewBox="0 0 ${r2(gap)} ${aH}" aria-hidden="true">${P.rightArrowShapes(arrowGap, gap - arrowGap, aH / 2, 'var(--ink)')}</svg>`;
      }
    });
    const css = `.nf{box-sizing:border-box;background:var(--tint);border-radius:${V('カードの角丸')}px}.nf.mn{background:var(--accent-tint);outline:${V('主役のカードの枠線の太さ')}px solid var(--accent);outline-offset:-${V('主役のカードの枠線の太さ')}px}`;
    return { css, body: `<div class="fg" data-full-width style="width:${W}px;height:${cardH}px">${html}</div>` };
  },
};
