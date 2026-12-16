'use strict';
// 工程と印(順に並ぶ工程を時間の線の上の点で見せ、その下の 1 本の帯に、担い手が加わる工程だけを、青い大きい点の印で示す)。見本: examples/phase-marks.data.json
const makeParts = require('../parts');

module.exports = {
  name: 'phase-marks',
  when: '1 つの流れの工程(3〜7 つ)のうち、どの工程で、ある担い手(人、道具)が加わるかを言う。上に、工程の番号と名前(部品「工程の番号」「工程の名前」)を、時間の線の上の点の列として左から右へ置き、その下の 1 本の役割の帯に、担い手が加わる工程の列だけ、青い大きい点の印(部品「担い手の印」)と、印の下に、担い手の名前(太字。任意)と、そこで何をするかの説明(部品「担い手の印の説明」。本文の字で 4 行まで)を置く。帯の下に、その流れを使う場面を言う 1 行(部品「使う場面の行」。任意)を置いてよい。印の左端を、その工程の点の左端にそろえ、どの工程の印かを、縦の位置で読ませる。結論の一文が、担い手が加わる工程の全体(何か所か、どの工程か)を言うので、印のすべてを強調の 1 まとまりにする。結論の一文は、印が見せること(どの工程に、誰が加わるか)を言い、印が見せない動き(止まる、同時に動く)を言わない。工程が 4 つまでで、工程ごとに絵があるときは numbered-flow を、役割ごとに別の手順があるときは swimlane を使う。工程は順だけを持つので、時間の線の点を、本文領域を同じ幅の列に分けた列の左端に置く(部品「時間の線」の、順だけを持つ時点)。',
  parts: ['時間の線', '点', '工程の番号', '工程の名前', '行の見出し', '役割の帯', '担い手の印', '担い手の印の説明', '使う場面の行'],
  schema: {
    phases: { type: 'list', required: true, maxItems: '工程の数の上限', item: { type: 'text', maxChars: '工程の名前の字数の上限' } },
    lane: { type: 'text', required: true, maxChars: '役割の名前の字数の上限' },
    scope: {
      type: 'object',
      fields: {
        header: { type: 'text', required: true, maxChars: '役割の名前の字数の上限' },
        text: { type: 'text', required: true, maxChars: '使う場面の行の字数の上限' },
      },
    },
    marks: {
      type: 'list', required: true, maxItems: '工程の数の上限',
      item: {
        type: 'object',
        fields: {
          phase: { type: 'text', required: true },
          name: { type: 'text' },
          lines: { type: 'list', required: true, maxItems: '担い手の印の説明の行の数の上限', item: { type: 'text' } },
        },
      },
    },
  },
  render(data, tokens, h) {
    const P = makeParts(tokens, h);
    const { V, T, W, S, e, px, r2 } = P;
    const c = data.content;
    const n = c.phases.length;
    if (n < V('工程の数の下限')) throw new Error('phases は、値「工程の数の下限」以上');
    const idx = c.marks.map((m) => {
      const k = Number(m.phase) - 1; // 値でない: phase は、1 から数えた工程の番号
      if (!(k >= 0 && k < n)) throw new Error(`marks の phase が、工程の番号にない: ${m.phase}`);
      return k;
    });
    for (let i = 1; i < idx.length; i++) if (idx[i] <= idx[i - 1]) throw new Error('marks は、工程の番号の小さい順に、1 つの工程に 1 つまで');
    const hdW = V('行の見出しの列の幅'), x0 = hdW + V('間隔.行の見出しの列と図'), figW = W - x0;
    const colGap = V('時間の線の点の列と列の間');
    const colW = (figW - (n - 1) * colGap) / n;
    const colLeft = (k) => x0 + k * (colW + colGap);
    // 上から、工程の番号、工程の名前(いちばん行の多い名前の行の高さ)、時間の線の点の行を積む。
    const numH = V('文字の行の高さ.カードの見出し'), numGap = V('間隔.番号と手順の名前');
    const nameLines = Math.max(...c.phases.map((p) => String(p).split('\n').length)); // 値でない: 名前の行の数は、データの改行から数える
    if (nameLines > V('工程の名前の行の数')) throw new Error('工程の名前は、値「工程の名前の行の数」の行まで');
    const nameH = V('文字の行の高さ.図の中のカードの名前') * nameLines;
    const toLine = V('間隔.時間の線と点の文字'), tlH = V('時間の線の点の行の高さ');
    const lineTop = numH + numGap + nameH + toLine;
    const d = V('点の直径');
    const tl = P.timeline(c.phases.map((_, k) => ({ left: colLeft(k), d })), W).replace('<svg ', `<svg style="left:0;top:${r2(lineTop)}px" `);
    // 帯: 時間の線の行の下に、まとまりとまとまりの間を空けて置く。帯の中は、上から、カードの余白、印、印と説明の間、名前と説明の行、カードの余白。
    const B = V('間隔.まとまりとまとまり'), pad = V('カードの余白');
    const md = V('見てほしい点の直径'), toText = V('間隔.時間の線と点の文字'), rH = V('文字の行の高さ.本文'), nmH = V('文字の行の高さ.図の中のカードの名前');
    const textH = Math.max(...c.marks.map((m) => (m.name ? nmH : 0) + m.lines.length * rH)); // 値でない: 説明のまとまりの高さは、名前の行と説明の行を追加した高さ
    const laneTop = lineTop + tlH + B;
    const laneH = pad + md + toText + textH + pad; // 値でない: 帯の高さは、中身と、上下のカードの余白を追加した高さ
    // 使う場面の行(任意): 帯の下に、まとまりとまとまりの間を空けて、行の見出しと本文の 1 行を置く。
    const scopeTop = laneTop + laneH + B;
    const total = c.scope ? scopeTop + rH : laneTop + laneH;
    const lbH = V('文字の行の高さ.行の見出し');
    let html = tl;
    c.phases.forEach((name, k) => {
      html += `<div style="left:${r2(colLeft(k))}px;top:0">` +
        `<div ${T('カードの見出し')} data-part="工程の番号" style="width:max-content">${k + 1}</div>` + // 値でない: 工程の番号は、1 から数える
        `<div ${T('図の中のカードの名前')} data-part="工程の名前" style="margin-top:${numGap}px;width:max-content;white-space:pre-line">${e(name)}</div></div>`;
    });
    // 帯は、1 列目の左端よりカードの余白だけ左から、本文領域の右端まで。印と説明の左右に、カードの余白を残す。
    html += `<div data-part="役割の帯" style="left:${x0 - pad}px;top:${r2(laneTop)}px;width:${px(figW + pad)};height:${r2(laneH)}px;background:var(--tint);border-radius:${V('カードの角丸')}px"></div>`;
    html += `<div ${T('行の見出し')} data-part="行の見出し" style="left:0;top:${r2(laneTop + (laneH - lbH) / 2)}px">${e(c.lane)}</div>`; // 値でない: 帯の上下の中央
    // 印は、1 つの svg にまとめて、強調の 1 まとまりにする。
    let dots = '';
    c.marks.forEach((m, i) => {
      const k = idx[i], left = colLeft(k);
      dots += `<circle cx="${r2(left + md / 2)}" cy="${r2(pad + md / 2)}" r="${r2(md / 2)}" style="fill:var(--accent)"/>`; // 値でない: 円の中心は、直径の半分
      // 説明の幅は、次の印の列の左端の、名前と中身の間だけ左まで。最後の印は、帯の右端のカードの余白の内側まで。
      const right = i < idx.length - 1 ? colLeft(idx[i + 1]) - S : W - pad;
      html += `<div data-part="担い手の印の説明" style="left:${r2(left)}px;top:${r2(laneTop + pad + md + toText)}px;width:${px(right - left)}">` +
        (m.name ? `<div ${T('図の中のカードの名前')} style="white-space:nowrap">${e(m.name)}</div>` : '') +
        m.lines.map((l) => `<div ${T('本文')} style="white-space:nowrap">${e(l)}</div>`).join('') + '</div>';
    });
    if (c.scope) {
      html += `<div ${T('行の見出し')} data-part="行の見出し" style="left:0;top:${r2(scopeTop + (rH - lbH) / 2)}px">${e(c.scope.header)}</div>`; // 値でない: 本文の行の上下の中央
      html += `<div ${T('本文')} data-part="使う場面の行" style="left:${x0}px;top:${r2(scopeTop)}px;white-space:nowrap">${e(c.scope.text)}</div>`;
    }
    html += `<svg data-part="担い手の印" data-emphasis style="left:0;top:${r2(laneTop)}px" width="${W}" height="${r2(pad + md)}" viewBox="0 0 ${W} ${r2(pad + md)}" aria-hidden="true">${dots}</svg>`;
    return { css: '', body: `<div class="fg" style="width:${W}px;height:${r2(total)}px">${html}</div>` };
  },
};
