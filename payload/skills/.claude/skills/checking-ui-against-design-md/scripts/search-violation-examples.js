#!/usr/bin/env node
// 目的: DESIGN.md の、確かめる場所が「コード」か「コードと画面」の規則の、違反の例と合格の例の逆引用符の中のコードから、CSS の書き方と、JS の style のオブジェクトの書き方(キャメルケースの名前、引用符で囲んだ値、単位 px を省いた数)の両方に当たる検索の形(文字の並び、CSS のプロパティと値、タグの属性の名前)を作り、画面のファイルの 1 行ごとに当て、当たった行を件数の上限なしですべて書く。あわせて、ボタンの位置の決まり(節によらず、規則の文にボタンと位置の語を持つ規則)には、CSS の位置を決める指定のうち、ボタンを持つ要素に当たる行を、使う場所と一緒に出す。テンプレートの区切り、クラスを組み立てる属性の名前の形、見た目のファイルの拡張子は、共通の設定の JSON(../共通/assets/画面のファイルの書き方.json)の値で見分ける
// 引数: --design "<DESIGN.md のパス>" --out "<書く JSON のパス>" "<画面のファイルのパス>"...
// 読むもの: スキルのフォルダの ../共通/assets/画面のファイルの書き方.json(list-ui-files.js を通して読む)、<DESIGN.md のパス>、画面のファイル、references/ の形のファイル(下調べで当たった箇所.schema.json)と決まり(まとめ.sql/下調べの呼び出しの確かめ.sql、まとめ.sql/下調べの対象.sql)
// 書くもの: <書く JSON のパス>(規則の番号、ファイル、行、行の文の組の配列)。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常(当たった箇所が 0 件のときも 0)。2 は呼び出しの誤りか、ファイルを読めないか書けない
const fs = require("fs");
const path = require("path");
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { StopError, writeShaped, reportStopOnBoth } = require("./json-files.mjs");
const { readDesign } = require("./merge-findings.js");
const { judgeSync, 字を替える } = require("../../共通/scripts/shared/確かめる.mjs");
const { 正規表現に逃がす } = require('../../共通/scripts/shared/決まった値.mjs');
const { STYLE_FILE, TEMPLATE_SPAN, TEMPLATE_LT_OPENERS, isClassAttr } = require("./list-ui-files.js");

// 違反の例の値の 16 進の色を、どの 16 進の色にも当たる形にするため、16 進の色の語を見分ける。
const HEX = /^#[0-9a-f]{3,8}$/i;

function esc(text) {
  // 違反の例の括弧や点を、正規表現の記号でなく文字として探すため、記号の前に逆スラッシュを追加する。
  return 正規表現に逃がす(text);
}

function valuePattern(value) {
  // CSS の書き方と style のオブジェクトの書き方で、引用符のあるなしが違っても当てるため、語の前後の引用符を除く。
  const tokens = value.trim().split(/\s+/).map((t) => t.replace(/^['"]|['"]$/g, "")).filter((t) => t !== "");
  return tokens.map((t) => {
    // 違反の例の色は例で、画面のファイルに直に書かれた色は別の値のことが多いため、どの 16 進の色にも当てる。
    if (HEX.test(t)) return "#[0-9A-Fa-f]{3,8}\\b";
    // JS の style のオブジェクト(キャメルケースの名前、単位を省いた数)は単位 px を書かない数(borderRadius: 8)で書けるため、px のない数にも当てる。
    if (/^-?\d+(?:\.\d+)?px$/.test(t)) return `${esc(t.slice(0, -2))}(?:px)?`;
    return esc(t);
  // 値の後ろに語の続き(英数字、点、%、ハイフン)が来る行に当てないため(0 が 0.5 に当たらないようにするため)、末尾に否定の先読みを追加する。
  }).join("['\"]?\\s+['\"]?") + "(?![\\w.%-])";
}

function patternsOf(bad) {
  const out = [];
  // 逆引用符の外の文は説明なので、逆引用符の中のコードだけを検索の形にする。
  for (const m of String(bad ?? "").matchAll(/`([^`]+)`/g)) {
    const code = m[1];
    // 語 1 つだけの違反の例(table、size など)は、どの文にも出る語なので、要素の名前(<table)、属性の名前(size=" か size=')、CSS の指定の名前(size:)として書かれた行だけに当てる。
    if (/^[A-Za-z][\w-]*$/.test(code.trim())) {
      const w = esc(code.trim());
      // 語が、タグ、属性の名前、CSS のプロパティのどれとして書かれても当てるため、3 つの形を作る。
      out.push(new RegExp(`<${w}(?![\\w-])`, "i"), new RegExp(`(?<![\\w-])${w}=["']`, "i"), new RegExp(`(?<![\\w-])${w}\\s*:`, "i"));
      continue;
    }
    // 違反の例は、2 つ以上の宣言を 1 行に書くことがある。どれか 1 つだけを持つ行も見つけるため、宣言ごとに分ける
    const decls = [...code.matchAll(/(?<![\w-])([a-z][a-z-]*)\s*:\s*([^;]+);?/g)];
    if (decls.length === 0) {
      // 空白のあるなしで書き方が分かれても当てるため、空白の連なりを 0 個以上の空白にする。
      out.push(new RegExp(code.trim().split(/\s+/).map(esc).join("\\s*"), "i"));
      continue;
    }
    for (const d of decls) {
      const v = valuePattern(d[2]);
      // JS の style のオブジェクトの名前の書き方(キャメルケースの名前)に当てるため、border-radius を borderRadius のようにキャメルケースにする。
      const camel = d[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      // 名前の前が英数字かハイフンの行(background-color と backgroundColor の中の color)に当てないため、後読みを付ける。
      out.push(new RegExp(`(?<![\\w-])${esc(d[1])}\\s*:\\s*['"\`]?${v}`, "i"));
      // style のオブジェクトのキャメルケースの書き方にも当てるため、その名前の形も作る。
      if (camel !== d[1]) out.push(new RegExp(`(?<![\\w-])${esc(camel)}\\s*:\\s*['"\`]?${v}`));
    }
  }
  return out;
}

// ボタンの位置の決まりは、違反の例のコードを持たないことが多く、CSS の行だけではその指定がボタンを入れる要素に当たると分からない。大きな CSS でレビュアーが見落とさないように、位置を決める指定のうち、ボタンを持つ要素に当たる行を、使う場所と一緒に出す。
// 見た目のファイル(STYLE_FILE)は、設定の JSON の「スタイル」の拡張子のファイルとする。
const PLACING = /(?<![\w-])(text-align|float|justify-content|justify-self|align-self|align-items|margin(?:-left|-right|-inline[\w-]*)?)\s*:\s*([^;{}]+)/gi;
// 開きタグの属性。引用符、波括弧の式 {}、テンプレートの区切り(設定の JSON の「テンプレートの区切り」)の中の ">" (onClick={() => …} や <?php … ?> など)でタグが終わったとみなさないため、まとめて読む。
// 引用符の中のテンプレートのタグ(<tpl:msg key="…" /> や、テンプレートの区切りで囲んだ式)は、中に引用符を持つので、まとめて読む。
const TPL = `${TEMPLATE_SPAN}|<[\\w:.-]+[^<>]*>`;
const ATTR = `(?:"(?:${TPL}|[^"<]|<)*"|'(?:${TPL}|[^'<]|<)*'|${TEMPLATE_SPAN}|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|[^<>"'{}])`;
// ボタンは、button の要素、type が submit、button、reset の input の要素と、タグの名前に button か btn を持つ要素(部品や独自のタグ。generating-design-md-and-system-html の sample-screen.mjs の TAG_HINTS と同じ形)とする。
const BUTTON = new RegExp(`<(?<tag>(?=[A-Za-z])[\\w:.-]*(?:button|btn)[\\w:.-]*)(?![\\w:.-])${ATTR}*?(?:/>|>(?<body>[\\s\\S]*?)</\\k<tag>\\s*>)|<input\\b${ATTR}*?\\btype\\s*=\\s*["'](?:submit|button|reset)["']${ATTR}*>`, "i");
// 開きタグと、その属性の名前と値の組。値のない「class:名前」の形も、属性として読む。
const OPEN_TAG = new RegExp(`<([A-Za-z][\\w:.-]*)(?![\\w:.-])(${ATTR}*?)/?>`, "g");
// 開きタグの中の「名前=値」と、値を持たない属性を、テンプレートの区切りの中の = や > で区切らずに読む。
const ATTR_PAIR = new RegExp(`([^\\s=<>"'/{}]+)\\s*=\\s*("(?:${TPL}|[^"<]|<)*"|'(?:${TPL}|[^'<]|<)*'|${TEMPLATE_SPAN}|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|[^\\s<>"'{}]+)|(?<![\\w:-])(class:[\\w-]+)`, "g");
// ボタンの文字から HTML のタグを除くときに、テンプレートのタグ(名前に「:」を持つタグと、「<」で始まるテンプレートの区切り)を残す。
const NOT_TEXT = new RegExp(`<(?![\\w:.-]*:${TEMPLATE_LT_OPENERS.map((o) => `|${o}`).join("")})[^>]*>`, "g");

// ボタンの位置の規則、コードを探す規則、位置を決める指定は、references/まとめ.sql/下調べの対象.sql が選ぶ。戻り値は、渡した配列の中の位置の集まり。
function select(name, material) {
  // NUL と片方だけのサロゲートは SQL を通すと変わる。どちらも決まりの語に当たらない字なので、U+FFFD に替えて渡す。
  const sent = JSON.parse(JSON.stringify(material), (_, v) => (typeof v === "string" ? v.toWellFormed().replaceAll("\0", "\ufffd") : v));
  return new Set(judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/下調べの対象.sql"), inputs: { 対象: { 中身: sent } } }).出す物[name]);
}

// CSS の指定ごとに、セレクタを出す。コメントは、行の番号を保つため、改行を残して空白にする。
function declarations(css) {
  // コメントの中の指定に当てないため、行の番号が変わらないように、改行だけを残して空白にする。
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const out = [];
  const stack = [];
  let from = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c !== "{" && c !== "}" && c !== ";" && i !== text.length) continue;
    const part = text.slice(from, i);
    if (c === "{") stack.push(part.trim());
    else {
      const selector = [...stack].reverse().find((s) => !s.startsWith("@"));
      for (const m of part.matchAll(PLACING)) {
        if (!selector) continue;
        out.push({ selector, prop: m[1], value: m[2], text, at: from + m.index });
      }
      if (c === "}") stack.pop();
    }
    from = i + 1;
  }
  return out;
}

// CSS ごとに、位置を決める指定を、セレクタと行にして出す。決まりを 1 回で流すため、すべての CSS をまとめて受ける。
function placingRules(sheets) {
  const found = sheets.map(declarations);
  const all = found.flat();
  const chosen = select("位置の指定", { 指定: all.map((d) => [d.prop, d.value]) });
  const placing = new Set(all.filter((_, i) => chosen.has(i)));
  // 下調べの結果は 1 件を 1 行で渡すため、2 行以上のセレクタの改行を空白にする
  return found.map((list) => list.filter((d) => placing.has(d)).map((d) => ({ selector: d.selector.replace(/\s+/g, " "), decl: `${d.prop}: ${d.value.trim()}`, line: d.text.slice(0, d.at).split("\n").length })));
}

// セレクタが指す要素のクラスと id。最後の部分にないとき(「.foot td」)は、手前のクラスと id を使う。
function namesOf(selector) {
  return selector.split(",").flatMap((s) => {
    // ボタンに最も近い要素のクラスを探すため、セレクタを要素ごとに分けて、後ろから見る。
    const parts = s.trim().split(/[\s>+~]+/).reverse();
    // 要素の並びから、クラスか ID を持つ最初の要素を選ぶ。
    const hit = parts.map((p) => p.match(/[.#][\w-]+/g)).find(Boolean);
    return hit ?? [];
  });
}

// 開きタグの要素の中身(同じ名前の閉じタグまで)を返す。
function elementAt(text, at, tag) {
  // 入れ子の同じタグを数えて、対になる閉じタグを見つけるため、開きタグと閉じタグの両方に当てる。
  const re = new RegExp(`<(/?)${tag}(?![\\w.-])${ATTR}*?(/?)>`, "g");
  re.lastIndex = at;
  let depth = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[1]) depth--;
    else if (!m[2]) depth++;
    if (depth <= 0) return text.slice(at, re.lastIndex);
  }
  return text.slice(at, at + 2000);
}

// クラスか id を持つ要素のうち、中にボタンがある箇所を、ボタンの文字が違うものから 3 件まで返す。最初の 1 件だけだと、同じクラスを「戻る」と「登録」に使う共通の CSS で、「登録」の違反をレビュアーが見ないため。
// 画面のファイルの開きタグを、タグの名前、位置、属性の名前と値の組にする(ファイルごとに 1 回だけ読む)。
const tagCache = new WeakMap();
function openTags(screen) {
  if (!tagCache.has(screen)) tagCache.set(screen, [...screen.text.matchAll(OPEN_TAG)].map((m) => ({ tag: m[1], index: m.index, attrs: [...m[2].matchAll(ATTR_PAIR)].map((a) => ({ name: a[1] ?? a[3], value: a[2] ?? "" })) })));
  return tagCache.get(screen);
}

// 要素がクラスか id を使うか。クラスは、クラスを書く属性(class、className と、設定の JSON の「クラスを組み立てる属性の名前の形」に合う属性)の名前と値の中に、クラスの名前が語として出るかで見る。値の中のテンプレートの式(class="a {{ x ? 'foot' : '' }}")、モジュールの参照(className={styles.foot}、class={styles.foot}、:class="$style.foot")、属性の名前の中のクラス(class:foot、[class.foot])も、この見方で当たる。
function usesName(attrs, name) {
  // クラスの名前の一部だけが同じ別のクラスに当てないため、前後が名前の文字でないことを見る。
  const word = new RegExp(`(?<![\\w-])${esc(name.slice(1))}(?![\\w-])`);
  if (name[0] === "#") return attrs.some((a) => a.name === "id" && word.test(a.value));
  return attrs.some((a) => isClassAttr(a.name) && word.test(`${a.name} ${a.value}`));
}

function buttonUses(name, screens) {
  const found = new Map();
  for (const screen of screens) {
    const { file, text } = screen;
    for (const m of openTags(screen).filter((o) => usesName(o.attrs, name))) {
      const button = elementAt(text, m.index, esc(m.tag)).match(BUTTON);
      if (!button) continue;
      // value の値は、中にテンプレートのタグがあっても、値の終わりの引用符まで読む。
      const value = button[0].match(new RegExp(`\\bvalue\\s*=\\s*(["'])((?:${TPL}|(?!\\1)[^<]|<)*)\\1`));
      // ボタンの見分けは、文字の全体で行い、表示だけを 60 文字に縮める。テンプレートのタグは、ボタンを見分ける文字として残す。
      const label = (button.groups.body ?? value?.[2] ?? "").replace(NOT_TEXT, "").replace(/\s+/g, " ").trim();
      if (!found.has(label)) found.set(label, `${path.basename(file)}:${text.slice(0, m.index).split("\n").length} のボタン「${label.slice(0, 60)}」`);
      if (found.size === 3) return [...found.values()];
    }
  }
  return [...found.values()];
}

function placementRules(rules) {
  const chosen = select("位置の規則", { 文: rules.map((r) => String(r.text ?? "")) });
  return rules.filter((_, i) => chosen.has(i));
}

function buttonPlacementHits(rules, files) {
  // 突き合わせの束は、確かめる場所が「画面」の規則もコードの突き合わせに渡すので、確かめる場所では絞らない。
  const targets = placementRules(rules);
  if (targets.length === 0) return [];
  // コメントの中のボタンを拾わないため、HTML のコメントは、行の番号を保って改行だけにする。
  const read = (file) => ({ file, text: fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, "")) });
  const screens = files.filter((f) => !STYLE_FILE.test(f)).map(read);
  const uses = new Map();
  const hits = [];
  // HTML や .vue の中の <style> も見る。行の番号を保つため、<style> の外は改行だけを残す。
  const inline = screens.filter((s) => /<style\b/i.test(s.text)).map((s) => ({ file: s.file, text: s.text.split(/(<style\b[^>]*>[\s\S]*?<\/style>)/i).map((p, i) => (i % 2 ? p.replace(/^<style\b[^>]*>|<\/style>$/gi, "") : p.replace(/[^\n]/g, ""))).join("") }));
  const sheets = [...files.filter((f) => STYLE_FILE.test(f)).map(read), ...inline];
  const placing = placingRules(sheets.map((s) => s.text));
  for (const [k, { file }] of sheets.entries()) {
    for (const r of placing[k]) {
      for (const name of namesOf(r.selector)) {
        if (!uses.has(name)) uses.set(name, buttonUses(name, screens));
        const use = uses.get(name);
        if (use.length === 0) continue;
        const note = `${r.selector.slice(0, 60)} { ${r.decl} } はボタンを持つ要素に当たる(${use.join("、")})`;
        for (const t of targets) hits.push({ rule_id: t.id, file, line: r.line, text: note });
        break;
      }
    }
  }
  return hits;
}

// 例のコードのタグに書かれた属性の名前(`<table border="1">` の border)が、画面のファイルのタグの属性として書かれた行に当てるため、属性の名前ごとの検索の形を作る。
function attributePatterns(text) {
  const out = [];
  // 規則の文は、コードを逆引用符で囲むので、その中身を取り出す。
  for (const m of String(text ?? "").matchAll(/`([^`]+)`/g)) {
    // 属性の順はファイルごとに違い、タグの文のままでは当たらない。属性ごとに比べるため、並びを取り出す
    for (const tag of m[1].matchAll(/<[A-Za-z][\w:.-]*((?:\s+[^<>]*)?)>?/g)) {
      // 属性の値が違っても当てるため、属性の名前と = と囲みの記号だけの形を作る。
      for (const a of tag[1].matchAll(/(?<=\s)([A-Za-z][\w:.-]*)\s*=\s*["'{]/g)) out.push(new RegExp(`(?<![\\w-])${esc(a[1])}\\s*=\\s*["'{]`, "i"));
    }
  }
  return out;
}

// 規則 1 つの確かめる対象の行を決める検索の形。違反の例と合格の例の、引用の文字の並びと、CSS のプロパティと値と、属性の名前に当てる。
function examplePatterns(rule) {
  return [...patternsOf(rule.bad), ...patternsOf(rule.good), ...attributePatterns(rule.bad), ...attributePatterns(rule.good)];
}

function search(rules, files) {
  const all = rules.map((r) => ({ id: r.id, where: String(r.where), res: examplePatterns(r) }));
  const chosen = select("探す規則", { 探す: all.map((t) => [t.where, t.res.length]) });
  const targets = all.filter((_, i) => chosen.has(i));
  const hits = [];
  for (const file of files) {
    // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
    fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((text, i) => {
      for (const t of targets) if (t.res.some((re) => re.test(text))) hits.push({ rule_id: t.id, file, line: i + 1, text: text.trim().slice(0, 200) });
    });
  }
  // 突き合わせる人が、挙げた行の 1 件ずつに答えを返すので、当たった行は、件数の上限を持たずにすべて返す。
  return [...hits, ...buttonPlacementHits(rules, files)];
}

function parseArgs(argv) {
  const a = { design: null, out: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--design") a.design = argv[++i];
    else if (argv[i] === "--out") a.out = argv[++i];
    else a.files.push(argv[i]);
  }
  return a;
}

// NUL と片方だけのサロゲートは SQL を通すと変わるので、文にない私用領域の字に替えて渡し、戻す。
function swapForSql(material) {
  const { 替える, 戻す } = 字を替える(material);
  const sent = 替える(material);
  return { sent, restore: 戻す };
}

// 呼び出しの誤りと読めない画面のファイルで止めるかは、references/まとめ.sql/下調べの呼び出しの確かめ.sql が決める。
function stopIfBadCall(a, files) {
  let unreadable = null;
  for (const f of files) {
    try { fs.accessSync(f, fs.constants.R_OK); } catch (e) { unreadable = { 道: f, 理由: String(e.code ?? e.message) }; break; }
  }
  const { sent, restore } = swapForSql({ design: a.design, out: a.out, 数: files.length, 読めない: unreadable });
  const [bad] = judgeSync({ rules: path.join(__dirname, "..", "references", "まとめ.sql/下調べの呼び出しの確かめ.sql"), inputs: { 呼び出し: { 中身: sent } } }).問題;
  if (bad) throw new StopError(2, restore(bad.理由), bad.直し方);
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const files = [...new Set(a.files)];
    stopIfBadCall(a, files);
    const hits = search(readDesign(a.design), files);
    writeShaped(a.out, "下調べで当たった箇所", hits, "step 5-3 の search-violation-examples.js");
    console.log(`当たった: ${hits.length} 件`);
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "search-violation-examples.js");
  }
}

if (require.main === module) main();
module.exports = { patternsOf, attributePatterns, examplePatterns, search, placementRules, STYLE_FILE };
