'use strict';
// ファイルの中身と説明(左に、ファイルの中身を見せる窓、右に、窓の見出しの行にそろえた説明を、引き出し線でつないで置く)。見本: examples/file-with-notes.data.json
const makeParts = require('../parts');

module.exports = {
  name: 'file-with-notes',
  when: '1 つのファイルに何を書くかを、中身の例で見せ、書いたまとまり(見出し)ごとに、それが何をするかを言う。左に、ファイルの中身を見せる窓(部品「中身の窓」)を置く。窓は、上に、濃い面のファイルの名前の行、その下に、薄い塗りの面の中身の行(本文の字。「## 」で始まる行は見出しとして太字)を持つ。右に、見出しの行ごとの説明(部品「窓の見出しの説明」)を、その見出しの行と同じ高さに置き、窓の右端から説明の左端へ、横の引き出し線でつなぐ。説明は、見出しの行だけが持つ。結論の一文が指す見出し(focus。1 つ以上)は、強調の色にする。結論の一文が、書くまとまりをすべて言うときは、すべての見出しを focus にして、見出しの集まりを強調の 1 まとまりにする。見出しの一部だけが focus のときは、その説明を太字にして、色のほかに太さでも見分けさせる。すべての見出しが focus のときは、見分ける相手の見出しがないので、説明はふつうの太さにする。行が入らないときは、字を小さくせずに、行の数を減らす。フォルダの中のどこに置くかを見せる中身は、この型でなく、tree-table にする。打つコマンドを 1 行だけ見せる中身は、numbered-flow の端末の絵にする。',
  parts: ['中身の窓', '窓の見出しの説明'],
  schema: {
    file: { type: 'text', required: true, maxChars: '中身の窓の名前の字数の上限' },
    lines: {
      type: 'list', required: true, maxItems: '中身の窓の行の数の上限',
      item: {
        type: 'object',
        fields: {
          text: { type: 'text', required: true, maxChars: '中身の窓の行の字数の上限' },
          note: { type: 'text', maxChars: '窓の見出しの説明の字数の上限' },
        },
      },
    },
    focus: { type: 'list', item: { type: 'text' } },
  },
  render(data, tokens, h) {
    const P = makeParts(tokens, h);
    const { V, T, W, e, px, r2 } = P;
    const c = data.content;
    const isHead = (l) => String(l.text).startsWith('## ');
    for (const l of c.lines) if (l.note && !isHead(l)) throw new Error(`note は、「## 」で始まる見出しの行だけに置く: ${l.text}`);
    const focus = c.focus || [];
    for (const ft of focus) if (!c.lines.some((l) => isHead(l) && l.text === ft)) throw new Error(`focus が、lines の見出しの行の text にない: ${ft}`);
    const part = focus.length < c.lines.filter(isHead).length; // 見出しの一部だけが focus か(説明を太字で見分けさせるか)
    const winW = V('中身の窓の幅'), nameH = V('中身の窓の名前の行の高さ'), pad = V('カードの余白'), rad = V('カードの角丸');
    const lineH = V('文字の行の高さ.本文'), labH = V('文字の行の高さ.ラベル'), rule = V('表の罫線の太さ');
    const leadGap = V('置き場の表の引き出し線と字の間'), leadLen = V('置き場の表の引き出し線の長さの下限');
    const bodyH = pad + c.lines.length * lineH + pad; // 値でない: 中身の行を積んだ高さの上下に、カードの余白を置く
    const total = nameH + bodyH;
    const noteX = winW + leadGap + leadLen + leadGap; // 値でない: 窓の右端から、間、引き出し線、間の順に置いた右
    // 窓: 上に、濃い面の名前の行(字は、行の上下の中央)。下に、薄い塗りの面の中身の行。
    let win = `<div style="position:absolute;left:0;top:0;width:${px(winW)};height:${px(nameH)};background:var(--ink);border-radius:${rad}px ${rad}px 0 0"><div ${T('ラベル')} style="position:absolute;left:${pad}px;top:${r2((nameH - labH) / 2)}px;white-space:nowrap;color:var(--bg)">${e(c.file)}</div></div>` +
      `<div style="position:absolute;left:0;top:${nameH}px;width:${px(winW)};height:${px(bodyH)};background:var(--tint);border-radius:0 0 ${rad}px ${rad}px"></div>`;
    let notes = '';
    c.lines.forEach((l, k) => {
      const y = nameH + pad + k * lineH, f = focus.includes(l.text);
      win += `<div ${T(isHead(l) ? '図の中のカードの名前' : '本文')}${f && l.text === focus[0] ? ' data-emphasis' : ''} style="position:absolute;left:${pad}px;top:${y}px;white-space:nowrap${f ? ';color:var(--accent)' : ''}">${e(l.text)}</div>`;
      if (l.note) {
        // 説明: 見出しの行と同じ高さ。引き出し線は、行の上下の中央の高さに、窓の右端と説明の左端から同じ間をあけて引く。
        notes += `<div data-part="窓の見出しの説明" style="left:0;top:0">` +
          `<div style="position:absolute;left:${winW + leadGap}px;top:${r2(y + (lineH - rule) / 2)}px;width:${px(leadLen)};height:${px(rule)};background:var(--sub)"></div>` +
          `<div ${T(f && part ? '図の中のカードの名前' : '本文')} style="position:absolute;left:${noteX}px;top:${y}px;white-space:nowrap">${e(l.note)}</div></div>`;
      }
    });
    const html = `<div data-part="中身の窓" style="left:0;top:0;width:${px(winW)};height:${px(total)}">${win}</div>${notes}`;
    return { css: '', body: `<div class="fg" data-full-width style="width:${W}px;height:${total}px">${html}</div>` };
  },
};
