#!/usr/bin/env node
// 目的: step 4-7 で実行者が書いた、ルールの文書 1 件の決まりの取り出しの結果の JSON を、リファレンス DESIGN.mdの下書きの作り方.md の章「決まりの取り出しの結果の JSON の形」の形と選択肢で確かめ、引用がルールの文書の本文にあるか、重さが read-rule-document.js の重さと食い違わないかを確かめる
// 引数: "<決まりの取り出しの結果の JSON のパス>" "<step 4-6 が書いた read-rule-document.js の出力の JSON のパス>"
// 読むもの: 引数の 2 つの JSON
// 書くもの: 標準出力に JSON の 1 行(rules は規則の件数、excluded は入れなかった決まりの件数、conflicts は食い違う決まりの組の件数)。外れたときと中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は形と選択肢と引用と重さが合う。1 は外れた箇所があるか、「決まらない」を持つ。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SECTIONS = ['Colors', 'Typography', 'Layout', 'Elevation & Depth', 'Shapes', 'Motion', 'Components', 'Accessibility'];
export const WEIGHTS = ['直す', 'できれば直す'];
export const PLACES = ['コード', '画面', 'コードと画面'];
const UNDECIDED = '決まらない';

// 引用は、ルールの文書の文を一字一句写すが、タグ、文字の参照、Markdown の記法、記号、空白、改行、強調、エスケープは写し方で揺れるので、両方から次の順に外し、文字と数字だけにして比べる。
// 名前の参照のうち、表にない名前は、元の文字を決められないので、どの 1 字か 2 字にも当たる印(U+FFFC)に替える。
const WILD = '\uFFFC';
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', divide: '÷', middot: '·', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', copy: '©', reg: '®', trade: '™', deg: '°', plusmn: '±', micro: 'µ', yen: '¥', euro: '€', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', le: '≤', ge: '≥', ne: '≠', minus: '−', bull: '•', sect: '§', para: '¶', thinsp: ' ', ensp: ' ', emsp: ' ' };
// keepTags が true のときは、地の文の a<b … > のような、タグに見える並びを消さずに照らす
export function norm(s, keepTags = false) {
  return String(s ?? '')
    // 1. 画像の説明の文から写した引用を照らせるように、img のタグは alt の文に置き換える。
    .replace(/<img\b[^<>]*?\balt\s*=\s*(["'])([\s\S]*?)\1[^<>]*>/gi, (m, qt, alt) => (keepTags ? m : alt))
    // < のすぐ後ろが英字か / か ! のものだけをタグとみなし、中に < を含まないタグを消す(< だけを持つ文は消さない)。属性の途中で改行したタグも消せるように、改行はまたいでよい。
    .replace(/<[\/!]?[A-Za-z][^<>]*>/g, (m) => (keepTags ? m : ''))
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e] ?? WILD;
    })
    // 2. リンクと画像の記法の後ろ半分(](...) と ][...] の括弧の中身)を消して、表示される文と画像の説明の文を残す。
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/\]\[[^\]]*\]/g, ']')
    // 3. 記号、空白、改行、強調、エスケープの違いを照らさないように、文字と数字と印のほかをすべて消す。
    .replace(/[^\p{L}\p{N}\uFFFC]/gu, '');
}

// body の中に q があるかを見る。body の印は、q の 1 字か 2 字に当たる。
export function contains(body, q) {
  if (!body.includes(WILD)) return body.includes(q);
  const at = (i, k) => {
    if (k === q.length) return true;
    if (i >= body.length) return false;
    if (body[i] === WILD) return at(i + 1, k + 1) || (k + 2 <= q.length && at(i + 1, k + 2));
    return body[i] === q[k] && at(i + 1, k + 1);
  };
  for (let i = 0; i < body.length; i++) if ((body[i] === q[0] || body[i] === WILD) && at(i, 0)) return true;
  return false;
}

// 図や画像だけの決まりの引用は、リファレンスの「図「<説明の文>」(<ファイルの名前か URL>)」の形で書き、本文の文ではないので、本文と照らさない(alt が空の画像の説明の文も、この形の「」の中に書く)。
export const FIGURE = /^図「[^」]*」[(（][^)）]*[)）]$/;

// 外れた箇所の一覧を返す。0 件なら合う。
export function problems(result, doc) {
  const out = [];
  const raw = (doc.texts ?? []).map((t) => t.text).join('\n');
  // 本文をそのまま一字一句写した引用(alt が空の画像の記法のように、文字を持たない引用を含む)と、タグを消した本文か消さない本文のどちらかにある引用を通す
  const bodies = [norm(raw), norm(raw, true)];
  const has = (q) => FIGURE.test(String(q).trim()) || (String(q).trim().length > 0 && raw.includes(String(q).trim())) || (norm(q).length > 0 && bodies.some((b) => contains(b, norm(q))));
  const sentences = (doc.sentences ?? []).map((s) => ({ t: norm(s.text.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, '')), weight: s.weight }));
  if (!result || typeof result !== 'object') return ['結果が JSON のオブジェクトでない'];
  for (const k of ['規則', '入れなかった決まり', '食い違う決まりの組']) if (!Array.isArray(result[k])) out.push(`欄「${k}」が配列でない`);
  if (out.length) return out;
  result.規則.forEach((r, i) => {
    const at = `規則 ${i + 1}`;
    for (const [k, list] of [['置く節', SECTIONS], ['重さ', WEIGHTS], ['確かめる場所', PLACES]]) {
      if (r[k] === UNDECIDED) out.push(`${at} の「${k}」が「決まらない」`);
      else if (!list.includes(r[k])) out.push(`${at} の「${k}」の値 ${JSON.stringify(r[k])} が、選択肢(${list.join('、')})にない`);
    }
    for (const k of ['規則の文', '引用', '合格の例', '違反の例']) if (typeof r[k] !== 'string' || !r[k].trim()) out.push(`${at} の「${k}」が空`);
    if (!Array.isArray(r.トークン)) out.push(`${at} の「トークン」が配列でない`);
    if (typeof r.引用 === 'string' && r.引用.trim()) {
      if (!has(r.引用)) out.push(`${at} の引用「${r.引用}」が、ルールの文書の本文にない`);
      // 強さの語を持つ行の重さは read-rule-document.js が決めるので、引用がその行に当たるときは同じ重さにする。当たらないときは「直す」とする決まり。
      // 引用を含む行を先に探す。ないときは、引用の半分以上の長さを持ち、引用に含まれる行を当てる(「Do」のような短い行が、長い引用の一部の文字に当たらないようにする)。
      const q = norm(r.引用);
      // 同じ文が、強さの語を持つ行と持たない行の両方にあるときは、どちらの行から引用したかを決められないので、当たる行の重さのどれかと同じなら通す。
      const hits = q ? sentences.filter((s) => s.t && s.t.includes(q)) : [];
      const near = q && !hits.length ? sentences.filter((s) => s.t && q.includes(s.t) && s.t.length * 2 >= q.length).sort((x, y) => y.t.length - x.t.length).slice(0, 1) : [];
      const wants = [...new Set([...hits, ...near].map((s) => s.weight))];
      if (!wants.length || (hits.length && raw.split('\n').some((l) => norm(l).includes(q) && !sentences.some((s) => s.t === norm(l.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, '')))))) wants.push('直す');
      if (WEIGHTS.includes(r.重さ) && !wants.includes(r.重さ)) out.push(`${at} の重さ「${r.重さ}」が、強さの語で決まる重さ「${wants.join('」か「')}」と違う`);
    }
  });
  result.入れなかった決まり.forEach((r, i) => {
    const at = `入れなかった決まり ${i + 1}`;
    if (typeof r.引用 !== 'string' || !r.引用.trim()) out.push(`${at} の「引用」が空`);
    if (typeof r.理由 !== 'string' || !r.理由.trim()) out.push(`${at} の「理由」が空`);
    if (r.理由 === UNDECIDED) out.push(`${at} の「理由」が「決まらない」`);
  });
  result.食い違う決まりの組.forEach((r, i) => {
    const at = `食い違う決まりの組 ${i + 1}`;
    for (const k of ['勧める側の引用', '採らなかった側の引用']) {
      if (typeof r[k] !== 'string' || !r[k].trim()) out.push(`${at} の「${k}」が空`);
      else if (!has(r[k])) out.push(`${at} の「${k}」「${r[k]}」が、ルールの文書の本文にない`);
    }
    if (typeof r.理由 !== 'string' || !r.理由.trim()) out.push(`${at} の「理由」が空`);
  });
  return out;
}

function main() {
  const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
  const args = process.argv.slice(2);
  if (args.length !== 2) stop(2, '引数が 2 つでない。', 'node scripts/check-extracted-rules.mjs "<決まりの取り出しの結果の JSON のパス>" "<read-rule-document.js の出力の JSON のパス>" の形で、もう一度実行する。');
  let result;
  let doc;
  try {
    result = JSON.parse(fs.readFileSync(args[0], 'utf8'));
    doc = JSON.parse(fs.readFileSync(args[1], 'utf8'));
  } catch (e) {
    stop(2, `JSON を読めない(${e.message.split('\n')[0]})。`, '一時フォルダの 2 つの JSON があり、JSON の形かを確かめてから、もう一度依頼する。');
  }
  const p = problems(result, doc);
  if (p.length) stop(1, `決まりの取り出しの結果が、決めた形と合わない(${p.join('。')})。`, 'ルールの文書の決まりの文を、決まりの値の決め方の章で決められる文に直すか、ルールの文書の場所を確かめてから、もう一度依頼する。');
  console.log(JSON.stringify({ rules: result.規則.length, excluded: result.入れなかった決まり.length, conflicts: result.食い違う決まりの組.length }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
