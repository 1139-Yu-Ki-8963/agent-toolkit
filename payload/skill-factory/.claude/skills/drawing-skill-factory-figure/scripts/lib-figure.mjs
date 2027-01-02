#!/usr/bin/env node
// 目的: 図の種類の対応表、元の成果物と段階の番号の対応表、SVG の共通の決まり(幅、16 の色、文字の折り返し、文字の置き換え、矢印)と、4 つの雛形の置き方の式で「図の要素」から SVG の文字列を作る部品を、ほかのスクリプトに渡す
// 引数: なし(import して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使う部品で、単独では実行しない)

// 図の種類の対応表。15 種類の図のうち、雛形の章が null の 11 種類は、まだ描けない図である。
export const FIGURE_KINDS = [
  ['作業の流れ図', null],
  ['値の出どころの図', null],
  ['入出力の契約の図', null],
  ['phase と step の流れ図', 'phase と step の流れ図の雛形'],
  ['シーケンス図', null],
  ['受け渡す値と中間成果物の寿命の図', null],
  ['中止の一覧', null],
  ['階層の図', null],
  ['突き合わせと修正の輪と指摘の色分け', null],
  ['シナリオテストが受け持つテストケース', 'シナリオテストが受け持つテストケースの雛形'],
  ['シナリオの経路の図', 'シナリオの経路の図の雛形'],
  ['判定の結果の図', '判定の結果の図の雛形'],
  ['配置図', null],
  ['成果物の対応の図', null],
  ['成果物の状態の図', null],
];

// 元の成果物と段階の番号の対応表。元の成果物のファイル名から、図のファイル名の段階の番号を決める。
export const SOURCE_STAGES = { '構成の案.md': 3, 'SKILL.md': 4, 'テスト計画書.md': 7, '判定の記録.md': 8 };

// 雛形の章ごとの添える成果物。パスは、元の成果物のパスのフォルダからの相対パスとする。
// テスト計画書は <スキルのフォルダ>/tests/ にあり、構成の案は <スキルのフォルダ>/ にあり、
// <スキルのフォルダ> は <作業のフォルダ>/skills/<スキルの名前>/ で、要件定義書は <作業のフォルダ>/ にある。
export const COMPANIONS = {
  'シナリオの経路の図の雛形': [['構成の案', '../構成の案.md'], ['要件定義書', '../../../要件定義書.md']],
};

// 16 の色。値は、skill-factory の design-systems/skill-output/DESIGN.md の色の値と同じにする。ルートの <svg> が fill に C.black を持つので、色を書いていない文字は、C.black で描かれる。
export const C = {
  blue: '#1f4e8c', lightBlue: '#e8eef7', darkBlue: '#1f4e8c',
  yellow: '#8a5300', lightYellow: '#fff4e0', darkYellow: '#8a5300',
  red: '#b42318', lightRed: '#fdecea', green: '#166c2f', lightGreen: '#e6f4ea',
  gray: '#5b6470', borderGray: '#9aa1ab', lightGray: '#eef1f5', bandGray: '#f0f2f5',
  black: '#1f2328', white: '#ffffff',
};

// 文字の中の &、<、> は、実体参照に置き換える。& を先に置き換えないと、置き換えた < の & がもう一度置き換わる
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 半角の文字(U+0000 から U+00FF と、半角のカタカナ U+FF61 から U+FF9F)は 0.5 字に数える
const charWidth = (ch) => {
  const cp = ch.codePointAt(0);
  return cp <= 0xff || (cp >= 0xff61 && cp <= 0xff9f) ? 0.5 : 1;
};
export const textWidth = (s) => Array.from(String(s)).reduce((a, ch) => a + charWidth(ch), 0);

// 1 行の字数(半角は 0.5 字)を超える前で行を送り、行の先頭と末尾の空白を消す
export const wrap = (text, perLine) => {
  const lines = [];
  let line = '';
  let w = 0;
  for (const ch of Array.from(String(text).trim())) {
    const cw = charWidth(ch);
    if (w + cw > perLine && line !== '') {
      lines.push(line.trim());
      line = '';
      w = 0;
    }
    line += ch;
    w += cw;
  }
  lines.push(line.trim());
  return lines;
};

// 箱の幅から、1 行の字数(箱の幅から 20 を引いて 12 で割った数の切り捨て)を出す
export const perLineOf = (boxWidth) => Math.floor((boxWidth - 20) / 12);

// 字の数で切る。長いときは、末尾に「…」を付ける
const cut = (s, n, mark = '…') => (Array.from(s).length > n ? Array.from(s).slice(0, n).join('') + mark : s);
const head = (s, n) => Array.from(s).slice(0, n).join('');

const DEFS = `<defs>${[['arrow', C.gray], ['arrow-blue', C.blue], ['arrow-red', C.red]].map(([id, fill]) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${fill}"/></marker>`).join('')}</defs>`;

const root = (w, h, body) => [
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="${C.black}" font-family="'Noto Sans JP', system-ui, sans-serif">`,
  DEFS,
  ...body,
  '</svg>',
  '',
].join('\n');

// 1 行目のあとの行を、<tspan x="<左の位置>" dy="<行の送り>"> に置く
const lines = (arr, x, dy) => esc(arr[0]) + arr.slice(1).map((l) => `<tspan x="${x}" dy="${dy}">${esc(l)}</tspan>`).join('');

// phase と step の流れ図の雛形の置き方
export const drawFlow = (el) => {
  const bands = [];
  const boxes = [];
  const pos = new Map();
  let top = 0;
  el.phase.forEach((ph, pi) => {
    const steps = el.step.filter((s) => s.番号.split('-')[0] === ph.番号);
    const h = 16 + 96 * steps.length - 36;
    const last = pi === el.phase.length - 1;
    bands.push(`<rect x="0" y="${top}" width="900" height="${h}" rx="10" fill="${last ? C.lightBlue : C.bandGray}"/>`);
    bands.push(`<text x="12" y="${top + 28}" font-size="12" font-weight="700" fill="${C.gray}">phase ${esc(ph.番号)}</text>`);
    bands.push(`<text x="12" y="${top + 44}" font-size="11" fill="${C.gray}">${lines(wrap(ph.名前, 9), 12, 14)}</text>`);
    steps.forEach((s, k) => {
      pos.set(s.番号, top + 8 + 96 * k);
      boxes.push(s);
    });
    top += h + 8;
  });
  const bottom = top - 8;
  const out = [];
  let right = 0;
  let left = 0;
  boxes.forEach((s, i) => {
    const y = pos.get(s.番号);
    const pattern = s.流れのパターン;
    if (pattern === '分岐') out.push(`<polygon points="160,${y} 440,${y} 450,${y + 30} 440,${y + 60} 160,${y + 60} 150,${y + 30}" fill="${C.white}" stroke="${C.gray}"/>`);
    else if (pattern === '委任') out.push(`<rect x="150" y="${y}" width="300" height="60" rx="8" fill="${C.white}" stroke="${C.gray}" stroke-dasharray="4 3"/>`);
    else if (pattern === 'ユーザー確認') out.push(`<rect x="150" y="${y}" width="300" height="60" rx="8" fill="${C.lightYellow}" stroke="${C.yellow}" stroke-width="2"/>`);
    else out.push(`<rect x="150" y="${y}" width="300" height="60" rx="8" fill="${C.white}" stroke="${C.borderGray}"/>`);
    const label = `${s.番号} ${s.名前}${pattern === '直列' ? '' : ` [${pattern}]`}`;
    out.push(`<text x="160" y="${y + 18}" font-size="12">${lines(wrap(label, 23).slice(0, 3), 160, 16)}</text>`);
    const next = boxes[i + 1];
    const toNext = next ? s.行き先.find((d) => d.行き先 === `step ${next.番号}`) : undefined;
    if (next && (toNext || s.行き先.length === 0)) {
      out.push(`<line x1="300" y1="${y + 60}" x2="300" y2="${pos.get(next.番号) - 1}" stroke="${C.gray}" stroke-width="1.5" marker-end="url(#arrow)"/>`);
      if (toNext && toNext.選択肢) out.push(`<text x="306" y="${y + 82}" font-size="11" fill="${C.gray}">${esc(toNext.選択肢)}</text>`);
    }
    for (const d of s.行き先) {
      if (d.行き先 === '中止') {
        out.push(`<line x1="450" y1="${y + 30}" x2="510" y2="${y + 30}" stroke="${C.red}" stroke-width="1.5" marker-end="url(#arrow-red)"/>`);
        out.push(`<text x="516" y="${y + 34}" font-size="11" fill="${C.red}">${esc(d.選択肢)} → 中止</text>`);
        continue;
      }
      const target = d.行き先.replace(/^step /, '');
      if (next && target === next.番号) continue;
      const ty = pos.get(target);
      if (ty > y) {
        out.push(`<path d="M450,${y + 30} H${540 + 18 * right} V${ty + 30} H451" fill="none" stroke="${C.gray}" stroke-width="1.5" marker-end="url(#arrow)"/>`);
        out.push(`<text x="456" y="${y + 24}" font-size="11" fill="${C.gray}">${esc(d.選択肢)} → step ${esc(target)}</text>`);
        right += 1;
      } else {
        out.push(`<path d="M150,${y + 30} H${126 - 16 * left} V${ty + 30} H149" fill="none" stroke="${C.blue}" stroke-width="1.5" marker-end="url(#arrow-blue)"/>`);
        out.push(`<text x="${122 - 16 * left}" y="${y + 22}" text-anchor="end" font-size="11" fill="${C.blue}">${esc(d.選択肢)}(戻る)</text>`);
        left += 1;
      }
    }
    // 条件で起きる中止は、中止の条件が「なし」でない step で、選択肢の中止がないときだけ置く
    if (s.中止の条件 !== 'なし' && !s.行き先.some((d) => d.行き先 === '中止')) {
      out.push(`<line x1="450" y1="${y + 48}" x2="510" y2="${y + 48}" stroke="${C.red}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#arrow-red)"/>`);
      out.push(`<text x="516" y="${y + 52}" font-size="11" fill="${C.red}">中止: ${esc(cut(s.中止の条件, 26))}</text>`);
    }
  });
  out.push(`<text x="0" y="${bottom + 20}" font-size="11" fill="${C.gray}">白の箱: 直列。六角の箱: 分岐。点線の箱: 委任。黄色の箱: ユーザー確認。青の帯: 最終出力を出す phase。<tspan x="0" dy="16">灰の線: 次へ進む、先へ飛ぶ。青の線: 前の step へ戻る。赤の線: 中止(点線は条件で起きる中止)。</tspan></text>`);
  return root(900, bottom + 48, [...bands, ...out]);
};

// シナリオテストが受け持つテストケースの雛形の置き方
export const drawCoverage = (el) => {
  const cases = el.テストケース.map((t) => t.番号);
  const script = el.テストケース.filter((t) => t.確かめ方 === 'スクリプトで確かめる').map((t) => t.番号);
  const run = el.シナリオ.filter((s) => s.流すか === '流す');
  const covered = new Set([...script, ...run.flatMap((s) => s.含むケース)]);
  const coveredCount = cases.filter((c) => covered.has(c)).length;
  const leaks = cases.filter((c) => !covered.has(c));
  const out = [];
  const leakList = leaks.join('、');
  out.push(`<text x="0" y="16" font-size="13" font-weight="700">シナリオ ${el.シナリオ.length} 本のうち流すのは ${run.length} 本。テストケース ${cases.length} 件のうち、受け持つのは ${coveredCount} 件、漏れは ${leaks.length} 件${leaks.length ? `(ケース ${esc(leakList)})` : ''}</text>`);
  const u = 880 / cases.length;
  let x = 0;
  for (const [name, count, fill] of [['スクリプト', script.length, C.darkBlue], ['流すシナリオが受け持つ', coveredCount - script.length, C.blue], ['漏れ', leaks.length, C.red]]) {
    const w = u * count;
    out.push(`<rect x="${x}" y="28" width="${w}" height="26" fill="${fill}"/>`);
    if (w > 90) out.push(`<text x="${x + 8}" y="46" font-size="12" font-weight="700" fill="${C.white}">${name} ${count}</text>`);
    x += w;
  }
  if (leaks.length) out.push(`<text x="878" y="72" text-anchor="end" font-size="11" font-weight="700" fill="${C.red}">漏れ ${leaks.length}: ケース ${esc(leakList)}</text>`);
  out.push(`<text x="0" y="88" font-size="12" font-weight="700">シナリオテストが受け持つテストケース(箱の数字がケースの番号。ケースの番号は件数だけ増え、行の中で折り返す)</text>`);
  const rows = [
    { name: 'スクリプト(先に流す)', boxes: script, kind: 'script' },
    ...el.シナリオ.map((s) => ({ name: `${s.番号} ${s.流すか === '流す' ? '流す' : '流さない'}(${s.終わり方.replace(/^step /, '')})`, boxes: s.含むケース, kind: s.流すか === '流す' ? 'run' : 'skip' })),
  ];
  let top = 98;
  for (const row of rows) {
    const r = Math.max(1, Math.ceil(row.boxes.length / 15));
    const h = r * 26 + 8;
    out.push(`<rect x="0" y="${top}" width="900" height="${h}" fill="${row.kind === 'skip' ? C.bandGray : C.white}"/>`);
    out.push(`<text x="4" y="${top + 19}" font-size="11" font-weight="700" fill="${row.kind === 'skip' ? C.gray : C.darkBlue}">${esc(row.name)}</text>`);
    row.boxes.forEach((b, i) => {
      const bx = 170 + 48 * (i % 15);
      const by = top + 4 + 26 * Math.floor(i / 15);
      const style = row.kind === 'script' ? `fill="${C.darkBlue}" stroke="${C.blue}"` : row.kind === 'run' ? `fill="${C.blue}" stroke="${C.blue}"` : `fill="${C.lightGray}" stroke="${C.borderGray}"`;
      out.push(`<rect x="${bx}" y="${by}" width="44" height="22" rx="4" ${style}/>`);
      out.push(`<text x="${bx + 22}" y="${by + 15}" text-anchor="middle" font-size="11" fill="${row.kind === 'skip' ? C.gray : C.white}">${esc(b)}</text>`);
    });
    top += h;
  }
  if (leaks.length) {
    const y = top + 8;
    out.push(`<rect x="0" y="${y}" width="900" height="30" fill="${C.lightRed}"/>`);
    out.push(`<text x="4" y="${y + 19}" font-size="11" font-weight="700" fill="${C.red}">漏れ</text>`);
    leaks.forEach((c, i) => {
      out.push(`<rect x="${170 + 48 * i}" y="${y + 4}" width="44" height="22" rx="4" fill="${C.white}" stroke="${C.red}" stroke-width="2"/>`);
      out.push(`<text x="${170 + 48 * i + 22}" y="${y + 19}" text-anchor="middle" font-size="11" font-weight="700" fill="${C.red}">${esc(c)}</text>`);
    });
    const why = leaks.map((c) => {
      const holders = el.シナリオ.filter((s) => s.含むケース.includes(c));
      return holders.length ? holders.map((s) => `ケース ${c}: ${s.番号}、${s.流さない理由}`).join('。') : `ケース ${c}: どのシナリオにもない`;
    }).join('。');
    out.push(`<text x="${170 + 48 * leaks.length + 8}" y="${y + 19}" font-size="11" fill="${C.red}">${esc(why)}</text>`);
    top = y + 30;
  }
  const ly = top + 8;
  out.push(`<text x="0" y="${ly + 12}" font-size="11" fill="${C.gray}">青のケースの番号: 流すシナリオが受け持つケース。灰のケースの番号: 流さないシナリオのケース。赤の枠: どのシナリオでも流さないケース(漏れ)。</text>`);
  return root(900, ly + 28, out);
};

const FIXED_NAMES = ['入力の確定', '最終出力の確認とユーザーへの完了の報告'];
const isFixed = (ph) => ph.番号 === '1' || FIXED_NAMES.includes(ph.名前);

// シナリオの経路の図の雛形の置き方
export const drawRoute = (el) => {
  const n = el.phase.length;
  const W = Math.max(900, 80 + 136 * n);
  const w = Math.floor((W - 88 - 16 * (n - 1)) / n);
  const per = perLineOf(w);
  const xs = el.phase.map((_, i) => 88 + (w + 16) * i);
  const pass = new Set(el.正常系のシナリオ['通す phase']);
  const excluded = new Set(el['正常系で除いた phase'].値);
  const missing = el.phase.map((p) => p.番号).filter((no) => !pass.has(no) && !excluded.has(no));
  const m = n - el.phase.filter((p) => excluded.has(p.番号)).length;
  const withWork = el.作業の番号の読み方 !== '読めない';
  const sc = el.正常系のシナリオ;
  const out = [];
  out.push(`<text x="0" y="16" font-size="14" font-weight="700">業務フローと正常系のシナリオの一致</text>`);
  out.push(`<text x="0" y="36" font-size="11" fill="${C.gray}">${withWork ? '上の 2 段が業務フロー(要件定義の作業の順と phase の順)' : '上の段が phase の順'}、下の帯が、正常系 ${esc(sc.番号)}(${esc(sc.流すか)})が当たる phase。</text>`);
  // 当たらない phase の番号は、数として小さい順に並べる
  const missingSorted = [...missing].sort((a, b) => Number(a) - Number(b));
  if (missing.length === 0) {
    out.push(`<rect x="0" y="48" width="${W}" height="32" rx="8" fill="${C.lightGreen}"/>`);
    out.push(`<text x="12" y="69" font-size="13" font-weight="700" fill="${C.green}">✓ 正常系 ${esc(sc.番号)} は、${m} つの phase のすべてに当たる(当たらない phase: なし)</text>`);
  } else {
    out.push(`<rect x="0" y="48" width="${W}" height="32" rx="8" fill="${C.lightRed}" stroke="${C.red}" stroke-width="2"/>`);
    out.push(`<text x="12" y="69" font-size="13" font-weight="700" fill="${C.red}">✗ 正常系 ${esc(sc.番号)} は、${m} つの phase のすべてには当たらない(当たらない phase: ${esc(missingSorted.join('、'))})</text>`);
  }
  const T1 = 96;
  let T2 = 96;
  if (withWork) {
    const works = new Map(el.作業.map((x) => [x.番号, x.作業]));
    const cols = el.phase.map((ph) => {
      if (ph.作業の番号.length > 0) {
        const full = ph.作業の番号.map((no) => works.get(no)).join('。');
        let body = wrap(full, per);
        // 3 行を超えるときは、3 行目を、1 行の字数から 1 を引いた字数までの文の後ろに「…」を付けたものにする
        if (body.length > 3) body = [body[0], body[1], wrap(body.slice(2).join(''), per - 1)[0] + '…'];
        return { kind: 'work', title: full, lines: [`作業 ${ph.作業の番号.join('、')}`, ...body] };
      }
      if (!isFixed(ph)) return { kind: 'none', title: ph.名前, lines: ['作業にない', ...wrap(ph.名前, per)] };
      return null;
    });
    const L1 = Math.max(2, ...cols.filter(Boolean).map((c) => c.lines.length));
    const H1 = 16 * L1 + 16;
    cols.forEach((c, i) => {
      if (!c) return;
      const x = xs[i];
      const first = c.kind === 'work' ? C.blue : C.gray;
      const rest = c.kind === 'work' ? C.black : C.gray;
      out.push(`<g><title>${esc(c.title)}</title><rect x="${x}" y="${T1}" width="${w}" height="${H1}" rx="8" fill="${C.white}" stroke="${C.borderGray}"${c.kind === 'none' ? ' stroke-dasharray="4 3"' : ''}/><text x="${x + 8}" y="${T1 + 18}" font-size="11"><tspan font-weight="700" fill="${first}">${esc(c.lines[0])}</tspan>${c.lines.slice(1).map((l) => `<tspan x="${x + 8}" dy="16" fill="${rest}">${esc(l)}</tspan>`).join('')}</text></g>`);
    });
    out.push(`<text x="0" y="${T1 + H1 / 2}" font-size="11" font-weight="700" fill="${C.gray}">要件定義の<tspan x="0" dy="16">作業の順</tspan></text>`);
    T2 = T1 + H1 + 8;
  }
  const pcols = el.phase.map((ph) => [ph.番号, ...wrap(ph.名前, per)]);
  const L2 = Math.max(...pcols.map((c) => c.length));
  const H2 = 16 * L2 + 16;
  el.phase.forEach((ph, i) => {
    const x = xs[i];
    const fixed = isFixed(ph);
    out.push(`<rect x="${x}" y="${T2}" width="${w}" height="${H2}" rx="8" stroke="${C.borderGray}" fill="${fixed ? C.bandGray : C.white}"/>`);
    out.push(`<text x="${x + 8}" y="${T2 + 18}" font-size="11" fill="${fixed ? C.gray : C.black}"><tspan font-weight="700">${esc(pcols[i][0])}</tspan>${pcols[i].slice(1).map((l) => `<tspan x="${x + 8}" dy="16">${esc(l)}</tspan>`).join('')}</text>`);
    if (i < n - 1) out.push(`<line x1="${x + w + 2}" y1="${T2 + H2 / 2}" x2="${x + w + 14}" y2="${T2 + H2 / 2}" stroke="${C.gray}" stroke-width="1.5" marker-end="url(#arrow)"/>`);
  });
  out.push(`<text x="0" y="${T2 + H2 / 2}" font-size="11" font-weight="700" fill="${C.gray}">skill の<tspan x="0" dy="16">phase の順</tspan></text>`);
  const T3 = T2 + H2 + 8;
  el.phase.forEach((ph, i) => {
    const x = xs[i];
    const cx = x + w / 2;
    if (pass.has(ph.番号)) {
      out.push(`<rect x="${x}" y="${T3}" width="${w}" height="32" rx="8" fill="${C.green}"/>`);
      out.push(`<text x="${cx}" y="${T3 + 21}" text-anchor="middle" font-size="13" font-weight="700" fill="${C.white}">✓</text>`);
    } else if (excluded.has(ph.番号)) {
      out.push(`<rect x="${x}" y="${T3}" width="${w}" height="32" rx="8" fill="${C.lightGray}" stroke="${C.borderGray}"/>`);
      out.push(`<text x="${cx}" y="${T3 + 21}" text-anchor="middle" font-size="11" fill="${C.gray}">除く</text>`);
    } else {
      out.push(`<rect x="${x}" y="${T3}" width="${w}" height="32" rx="8" fill="${C.lightRed}" stroke="${C.red}" stroke-width="2" stroke-dasharray="4 3"/>`);
      out.push(`<text x="${cx}" y="${T3 + 21}" text-anchor="middle" font-size="13" font-weight="700" fill="${C.red}">✗</text>`);
    }
  });
  out.push(`<text x="0" y="${T3 + 12}" font-size="11" font-weight="700" fill="${C.gray}">正常系 ${esc(sc.番号)}<tspan x="0" dy="16">(${esc(sc.流すか)})</tspan></text>`);
  const legend = [`緑の ✓: 正常系 ${sc.番号} が当たる phase。`, '赤の点線の ✗: 当たらない phase。', '灰の帯の「除く」: 条件を満たしたときだけ入り、正常系で除いた phase。', '灰の箱: どのスキルにもある固定の phase。'];
  if (withWork) legend.push('点線の箱: 作業に当たらない phase。');
  out.push(`<text x="0" y="${T3 + 56}" font-size="11" fill="${C.gray}">${legend.map((l, i) => `<tspan x="0"${i === 0 ? '' : ' dy="16"'}>${esc(l)}</tspan>`).join('')}</text>`);
  return root(W, T3 + 56 + 16 * (legend.length - 1) + 16, out);
};

const JUDGE = {
  合格: [`fill="${C.lightBlue}" stroke="${C.blue}"`, C.darkBlue],
  不合格: [`fill="${C.white}" stroke="${C.red}" stroke-width="2"`, C.red],
  判定できない: [`fill="${C.lightYellow}" stroke="${C.yellow}"`, C.darkYellow],
  未実施: [`fill="${C.lightGray}" stroke="${C.borderGray}"`, C.gray],
};

// 判定の結果の図の雛形の置き方
export const drawJudgement = (el) => {
  const out = [];
  el.合計.forEach((t, i) => {
    const [style, color] = JUDGE[t.名前];
    const x = 228 * i;
    out.push(`<rect x="${x}" y="0" width="216" height="40" rx="8" ${style}/>`);
    out.push(`<text x="${x + 12}" y="25" font-size="13" font-weight="700" fill="${color}">${esc(t.名前)} ${esc(t.値)}</text>`);
  });
  el.ケース.forEach((c, i) => {
    const x = 91 * (i % 10);
    const y = 56 + 46 * Math.floor(i / 10);
    // 実施したかが「実施した」でない箱と、合否が 3 つの名前のどれでもない箱は、未実施の色にする
    const key = c.実施したか === '実施した' && JUDGE[c.合否] ? c.合否 : '未実施';
    const [style, color] = JUDGE[key];
    out.push(`<rect x="${x}" y="${y}" width="81" height="36" rx="6" ${style}/>`);
    out.push(`<text x="${x + 8}" y="${y + 22}" font-size="11" fill="${color}">ケース ${esc(c.番号)}</text>`);
  });
  const r = Math.max(1, Math.ceil(el.ケース.length / 10));
  out.push(`<text x="0" y="${56 + 46 * r + 12}" font-size="11" fill="${C.gray}">青: 合格。赤の枠: 不合格。黄: 判定できない。灰: 未実施。</text>`);
  const bad = el.ケース.filter((c) => c.合否 === '不合格' || c.合否 === '判定できない');
  bad.forEach((c, j) => {
    out.push(`<text x="0" y="${56 + 46 * r + 34 + 18 * j}" font-size="11" fill="${c.合否 === '不合格' ? C.red : C.darkYellow}">ケース ${esc(c.番号)} · ${esc(c.実行ごとの合否)} · ${esc(head(c.根拠か未実施の理由, 60))}</text>`);
  });
  return root(900, 56 + 46 * r + 24 + 18 * bad.length, out);
};

const DRAW = {
  'phase と step の流れ図の雛形': drawFlow,
  'シナリオテストが受け持つテストケースの雛形': drawCoverage,
  'シナリオの経路の図の雛形': drawRoute,
  '判定の結果の図の雛形': drawJudgement,
};

// 雛形の章の名前と「図の要素」から、SVG の文字列を作る
export const renderFigure = (template, elements) => {
  const draw = DRAW[template];
  if (!draw) throw new Error(`雛形の章「${template}」の置き方がない`);
  return draw(elements);
};
