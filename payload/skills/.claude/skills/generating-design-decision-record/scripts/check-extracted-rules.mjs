#!/usr/bin/env node
// 目的: compose-rules.mjs が組み立てた、ルールの文書 1 件の決まりの取り出しの結果の JSON を、形のファイル references/決まりの取り出しの結果.schema.json の形と選択肢で確かめ、引用がルールの文書の本文にあるか、重さが read-rule-document.js の重さと食い違わないか、トークンの定義と Overview の文の引用が本文にあるか、本文のすべての候補が規則か入れなかった決まりか決まりでない文にあるかを確かめる
// 引数: "<決まりの取り出しの結果の JSON のパス>" "<step 4-1 が書いた read-rule-document.js の出力の JSON のパス>"
// 読むもの: 引数の 2 つの JSON、references/ の 決まりの取り出しの結果.schema.json と ルールの文書の読み取り.schema.json(check-data.mjs 経由)
// 書くもの: なし(標準出力に JSON の 1 行(rules は規則の件数、excluded は入れなかった決まりの件数、conflicts は食い違う決まりの組の件数、tokens はトークンの定義の件数))。外れたときと中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は形と選択肢と引用と重さが合う。1 は外れた箇所があるか、「決まらない」を持つ。2 は呼び出しの誤りか、JSON を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FORMS, shapeLines } from './check-data.mjs';
import { TOKEN_NAME } from './decision-record.mjs';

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
    // HTML のコメントは画面に出ない文で、候補の文にも入らないので、本文の側でも外す。
    .replace(/<!--[\s\S]*?-->/g, (m) => (keepTags ? m : ''))
    // 1. 画像の説明の文から写した引用を照らせるように、img のタグは alt の文に置き換える。
    .replace(/<img\b[^<>]*?\balt\s*=\s*(["'])([\s\S]*?)\1[^<>]*>/gi, (m, qt, alt) => (keepTags ? m : alt))
    // < のすぐ後ろが英字か / か ! のものだけをタグとみなし、中に < を含まないタグを消す(< だけを持つ文は消さない)。属性の途中で改行したタグも消せるように、改行はまたいでよい。
    .replace(/<[\/!]?[A-Za-z][^<>]*>/g, (m) => (keepTags ? m : ''))
    // 16 進の番号、10 進の番号、名前の 3 つの形の文字の参照に当てる
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e] ?? WILD;
    })
    // 2. リンクと画像の記法の後ろ半分(](...) と ][...] の括弧の中身)を消して、表示される文と画像の説明の文を残す。
    .replace(/\]\([^)]*\)/g, ']')
    // 参照の形のリンクの、参照の名前を除き、表示の文字だけを残す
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
  // 箇条書きと番号の頭の記号を除き、引用と文だけで比べる
  const sentences = (doc.sentences ?? []).map((s) => ({ t: norm(s.text.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, '')), weight: s.weight }));
  if (!result || typeof result !== 'object') return ['結果が JSON のオブジェクトでない'];
  for (const k of ['規則', '入れなかった決まり', '食い違う決まりの組', 'トークンの定義', 'Overview の文']) if (!Array.isArray(result[k])) out.push(`欄「${k}」が配列でない`);
  if (out.length) return out;
  result.規則.forEach((r, i) => {
    const at = `規則 ${i + 1}`;
    for (const [k, list] of [['置く節', SECTIONS], ['重さ', WEIGHTS], ['確かめる場所', PLACES]]) {
      if (r[k] === UNDECIDED) out.push(`${at} の「${k}」が「決まらない」`);
      else if (!list.includes(r[k])) out.push(`${at} の「${k}」の値 ${JSON.stringify(r[k])} が、選択肢(${list.join('、')})にない`);
    }
    for (const k of ['規則の文', '引用', '合格の例', '違反の例']) {
      if (typeof r[k] !== 'string' || !r[k].trim()) out.push(`${at} の「${k}」が空`);
      // 決定の記録の 1 行に書くので、改行を持たない。
      else if (/\n/.test(r[k].trim())) out.push(`${at} の「${k}」が改行を持つ(1 行にする)`);
    }
    // 決定の記録の 1 行に書けるように、改行を持つ値を外れにする
    if (r.決まりの対象 !== undefined && (typeof r.決まりの対象 !== 'string' || /\n/.test(r.決まりの対象))) out.push(`${at} の「決まりの対象」が、文字列でないか改行を持つ(空は許す)`);
    if (r.例文の出どころ !== undefined && !['元の文から作った', '実行者が書いた'].includes(r.例文の出どころ)) out.push(`${at} の「例文の出どころ」の値 ${JSON.stringify(r.例文の出どころ)} が、選択肢(元の文から作った、実行者が書いた)にない`);
    if (!Array.isArray(r.トークン)) out.push(`${at} の「トークン」が配列でない`);
    else for (const t of r.トークン) if (!TOKEN_NAME.test(String(t))) out.push(`${at} のトークン ${JSON.stringify(t)} が、トークンの名前の形(colors.<名前>、typography.<名前>.<プロパティ>、rounded.<名前>、spacing.<名前>、components.<名前>.<プロパティ>)でない`);
    if (typeof r.引用 === 'string' && r.引用.trim()) {
      if (!has(r.引用)) out.push(`${at} の引用「${r.引用}」が、ルールの文書の本文にない`);
      // 強さの語を持つ行の重さは read-rule-document.js が決めるので、引用がその行に当たるときは同じ重さにする。当たらないときは「直す」とする決まり。
      // 引用を含む行を先に探す。ないときは、引用の半分以上の長さを持ち、引用に含まれる行を当てる(「Do」のような短い行が、長い引用の一部の文字に当たらないようにする)。
      const q = norm(r.引用);
      // 同じ文が、強さの語を持つ行と持たない行の両方にあるときは、どちらの行から引用したかを決められないので、当たる行の重さのどれかと同じなら通す。
      const hits = q ? sentences.filter((s) => s.t && s.t.includes(q)) : [];
      // 引用が 2 つ以上の文を含むときに、最も長い文を引用の元とみなすため、長い順に並べる
      const near = q && !hits.length ? sentences.filter((s) => s.t && q.includes(s.t) && s.t.length * 2 >= q.length).sort((x, y) => y.t.length - x.t.length).slice(0, 1) : [];
      const wants = [...new Set([...hits, ...near].map((s) => s.weight))];
      // 行の頭の箇条書きと番号の記号を除いて、強さの語を持つ文と比べる
      if (!wants.length || (hits.length && raw.split('\n').some((l) => norm(l).includes(q) && !sentences.some((s) => s.t === norm(l.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, '')))))) wants.push('直す');
      // 番号の文が候補にあるときは、重さはその文の強さの語だけで決まるので、行の重さでなく文の重さと同じにする。
      const own = Array.isArray(r.番号) ? (doc.candidates ?? []).find((c) => c.番号 === r.番号[0]) : null;
      if (own) wants.splice(0, wants.length, own.weight || '直す');
      if (WEIGHTS.includes(r.重さ) && !wants.includes(r.重さ)) out.push(`${at} の重さ「${r.重さ}」が、強さの語で決まる重さ「${wants.join('」か「')}」と違う`);
    }
  });
  const seenTokens = new Set();
  result.トークンの定義.forEach((t, i) => {
    const at = `トークンの定義 ${i + 1}`;
    if (!TOKEN_NAME.test(String(t?.名前))) out.push(`${at} の名前 ${JSON.stringify(t?.名前)} が、トークンの名前の形でない`);
    else if (seenTokens.has(t.名前)) out.push(`${at} の名前 ${t.名前} が重なっている`);
    else seenTokens.add(t.名前);
    // 決定の記録の 1 行に書けるように、改行を持つ値を外れにする
    if (typeof t?.値 !== 'string' || !t.値.trim() || /\n/.test(t.値)) out.push(`${at} の「値」が、空か改行を持つ`);
    // 決定の記録の 1 行に書けるように、改行を持つ引用を外れにする
    if (typeof t?.引用 !== 'string' || !t.引用.trim() || /\n/.test(t.引用)) out.push(`${at} の「引用」が、空か改行を持つ`);
    else if (!has(t.引用)) out.push(`${at} の引用「${t.引用}」が、ルールの文書の本文にない`);
  });
  if (result['Overview の文'].length > 3) out.push(`欄「Overview の文」が ${result['Overview の文'].length} 件ある(3 件までにする)`);
  result['Overview の文'].forEach((o, i) => {
    const at = `Overview の文 ${i + 1}`;
    // 決定の記録の 1 行に書けるように、改行を持つ引用を外れにする
    if (typeof o?.引用 !== 'string' || !o.引用.trim() || /\n/.test(o.引用)) out.push(`${at} の「引用」が、空か改行を持つ`);
    else if (!has(o.引用)) out.push(`${at} の引用「${o.引用}」が、ルールの文書の本文にない`);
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

// 決まりでない文の理由。決まりが黙って落ちないように、この中の理由だけで外せる。
export const NOT_RULE_REASONS = ['背景・由来', '印象', '部品の名前の一覧', '使う場所だけ', 'トークンの説明の文', '例', '目次・案内', '点検の問い'];

// 候補の文が、食い違う決まりの採らなかった側の引用に当たるか。
export function isRejected(text, result) {
  const t = norm(text);
  return (result?.食い違う決まりの組 ?? []).map((x) => norm(x.採らなかった側の引用)).some((q) => q && t && (t.includes(q) || q.includes(t)));
}

// すべての候補が、規則か、入れなかった決まりか、決まりでない文のどれかにあるかと、規則 1 件が採らなかった側を除いて 1 文だけを持つかを確かめる。候補を持たない JSON は確かめない。
export function coverage(result, doc) {
  if (!Array.isArray(doc.candidates)) return [];
  const out = [];
  if (!Array.isArray(result?.決まりでない)) return ['欄「決まりでない」が配列でない'];
  const byNumber = new Map(doc.candidates.map((c) => [c.番号, c]));
  const used = new Set();
  for (const [k, list] of [['規則', result.規則], ['入れなかった決まり', result.入れなかった決まり]]) {
    (list ?? []).forEach((r, i) => {
      if (!Array.isArray(r.番号)) { out.push(`${k} ${i + 1} の「番号」が配列でない`); return; }
      // 番号だけを書いて文が残らないことを防ぐため、番号の文は、引用か追加の引用のどれかと重なる。
      const quotes = [r.引用, ...(Array.isArray(r.追加の引用) ? r.追加の引用 : [])].map((q) => norm(q)).filter(Boolean);
      const own = r.番号.filter((n) => !isRejected(byNumber.get(n)?.text, result));
      if (k === '規則' && own.length > 1) out.push(`規則 ${i + 1} が ${own.length} 文を持つ(番号 ${own.join('、')}。規則は 1 文を 1 件にする)`);
      for (const n of r.番号) {
        if (used.has(n)) out.push(`番号 ${n} の文が、規則か入れなかった決まりに 2 回ある`);
        used.add(n);
        const c = byNumber.get(n);
        const t = c ? norm(c.text) : '';
        if (c && !quotes.some((q) => t.includes(q) || q.includes(t))) out.push(`${k} ${i + 1} の番号 ${n} の文が、引用にも追加の引用にもない`);
      }
    });
  }
  const not = new Set();
  result.決まりでない.forEach((r, i) => {
    const at = `決まりでない ${i + 1}(番号 ${r.番号})`;
    if (!NOT_RULE_REASONS.includes(r.理由)) out.push(`${at} の理由「${r.理由}」が、選択肢(${NOT_RULE_REASONS.join('、')})にない`);
    if (byNumber.get(r.番号)?.weight) out.push(`${at} は強さの語を持つので、規則か入れなかった決まりにする`);
    if (used.has(r.番号)) out.push(`${at} が、規則か入れなかった決まりにもある`);
    not.add(r.番号);
  });
  const unknown = [...used, ...not].filter((n) => !byNumber.has(n));
  if (unknown.length) out.push(`ない番号 ${unknown.slice(0, 30).join('、')} を書いている`);
  const missing = [...byNumber.keys()].filter((n) => !used.has(n) && !not.has(n));
  if (missing.length) out.push(`どの欄にもない番号が ${missing.length} 件ある(${missing.slice(0, 30).join('、')})`);
  return out;
}

function main() {
  const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
  const args = process.argv.slice(2);
  if (args.length !== 2) stop(2, '引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-extracted-rules.mjs" "<決まりの取り出しの結果の JSON のパス>" "<read-rule-document.js の出力の JSON のパス>" の形で、もう一度実行する。');
  let result;
  let doc;
  try {
    result = JSON.parse(fs.readFileSync(args[0], 'utf8'));
    doc = JSON.parse(fs.readFileSync(args[1], 'utf8'));
  } catch (e) {
    stop(2, `JSON を読めない(${e.message.split('\n')[0]})。`, '一時フォルダの 2 つの JSON があり、JSON の形かを確かめてから、もう一度依頼する。');
  }
  const p = [...shapeLines(FORMS.extracted, args[0]), ...shapeLines(FORMS.document, args[1])];
  if (!p.length) p.push(...problems(result, doc));
  if (!p.length) p.push(...coverage(result, doc));
  if (p.length) stop(1, `決まりの取り出しの結果が、決めた形と合わない(${p.join('。')})。`, 'ルールの文書の決まりの文を、決まりの取り出し方の章で決められる文に直すか、ルールの文書の場所を確かめてから、もう一度依頼する。');
  console.log(JSON.stringify({ rules: result.規則.length, excluded: result.入れなかった決まり.length, conflicts: result.食い違う決まりの組.length, tokens: result.トークンの定義.length }));
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
