#!/usr/bin/env node
// 目的: DESIGN.md の、確かめる場所が「コード」か「コードと画面」の規則の、違反の例と合格の例の逆引用符の中のコードから、CSS の書き方と、JS の style のオブジェクトの書き方(キャメルケースの名前、引用符で囲んだ値、単位 px を省いた数)の両方に当たる検索の形(文字の並び、CSS のプロパティと値、タグの属性の名前)を作り、画面のファイルの 1 行ごとに当て、当たった行を件数の上限なしですべて書く。あわせて、ボタンの位置の決まり(節によらず、規則の文にボタンと位置の語を持つ規則)には、CSS の位置を決める指定のうち、ボタンを持つ要素に当たる行を、使う場所と一緒に出す。テンプレートの区切り、クラスを組み立てる属性の名前の形、見た目のファイルの拡張子は、共通の設定の JSON(assets/画面のファイルの書き方.json)の値で見分ける
// 引数: --design "<DESIGN.md のパス>" --out "<書く JSON のパス>" "<画面のファイルのパス>"...
// 読むもの: スキルのフォルダの assets/画面のファイルの書き方.json(list-ui-files.js を通して読む)、<DESIGN.md のパス>、画面のファイル、references/ の形のファイル(下調べで当たった箇所.schema.json)
// 書くもの: <書く JSON のパス>(規則の番号、ファイル、行、行の文の組の配列)。止まったときは、標準出力に誤りの 1 行と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常(当たった箇所が 0 件のときも 0)。2 は呼び出しの誤りか、ファイルを読めないか書けない
const fs = require("fs");
const path = require("path");
const { StopError, writeShaped, reportStopOnBoth } = require("./json-files.mjs");
const { readDesign } = require("./merge-findings.js");
const { STYLE_FILE, TEMPLATE_SPAN, TEMPLATE_LT_OPENERS, isClassAttr } = require("./list-ui-files.js");

// 違反の例の値の 16 進の色を、どの 16 進の色にも当たる形にするため、16 進の色の語を見分ける。
const HEX = /^#[0-9a-f]{3,8}$/i;

function esc(text) {
  // 違反の例の括弧や点を、正規表現の記号でなく文字として探すため、記号の前に逆スラッシュを追加する。
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

function places(prop, value) {
  // margin の数の値は間隔の指定で、位置をそろえる指定でないため、auto のときだけ数える
  if (/^margin/i.test(prop)) return /\bauto\b/i.test(value);
  // inherit などの値は、向きを自分で決めないため、寄せる向きの値だけを数える
  if (/^text-align$/i.test(prop)) return /\b(?:left|right|center|start|end)\b/i.test(value);
  // none や inherit などの値は、位置を決めない指定なので除く。
  return !/\b(?:none|inherit|initial|unset)\b/i.test(value);
}

// CSS の指定ごとに、セレクタと行を出す。コメントは、行の番号を保つため、改行を残して空白にする。
function placingRules(css) {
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
        if (!selector || !places(m[1], m[2])) continue;
        // 下調べの結果は 1 件を 1 行で渡すため、2 行以上のセレクタの改行を空白にする
        out.push({ selector: selector.replace(/\s+/g, " "), decl: `${m[1]}: ${m[2].trim()}`, line: text.slice(0, from + m.index).split("\n").length });
      }
      if (c === "}") stack.pop();
    }
    from = i + 1;
  }
  return out;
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

// ボタンの位置の決まりは、DESIGN.md を作るたびに置く節が変わるので、節でなく規則の文で決める。ボタンの大きさや数の決まりを除くため、位置の語も見る。
function isPlacementRule(rule) {
  const text = rule.text ?? "";
  // 節によらずボタンの位置の規則を見つけるため、規則の文がボタンの語と位置の語の両方を持つかを見る。
  return /ボタン|\bbutton/i.test(text) && /中央|左|右|端|上部|下部|配置|置く|揃え|そろえ|並べ|\b(?:center|left|right|align)/i.test(text);
}

function buttonPlacementHits(rules, files) {
  // 突き合わせの束は、確かめる場所が「画面」の規則もコードの突き合わせに渡すので、確かめる場所では絞らない。
  const targets = rules.filter(isPlacementRule);
  if (targets.length === 0) return [];
  // コメントの中のボタンを拾わないため、HTML のコメントは、行の番号を保って改行だけにする。
  const read = (file) => ({ file, text: fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, "")) });
  const screens = files.filter((f) => !STYLE_FILE.test(f)).map(read);
  const uses = new Map();
  const hits = [];
  // HTML や .vue の中の <style> も見る。行の番号を保つため、<style> の外は改行だけを残す。
  const inline = screens.filter((s) => /<style\b/i.test(s.text)).map((s) => ({ file: s.file, text: s.text.split(/(<style\b[^>]*>[\s\S]*?<\/style>)/i).map((p, i) => (i % 2 ? p.replace(/^<style\b[^>]*>|<\/style>$/gi, "") : p.replace(/[^\n]/g, ""))).join("") }));
  for (const { file, text } of [...files.filter((f) => STYLE_FILE.test(f)).map(read), ...inline]) {
    for (const r of placingRules(text)) {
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
  // 画面だけで確かめる規則をコードで探さないため、確かめる場所に「コード」を含む規則だけを選ぶ。
  const targets = rules.filter((r) => /コード/.test(r.where)).map((r) => ({ id: r.id, res: examplePatterns(r) })).filter((t) => t.res.length > 0);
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
  if (!a.design || !a.out || a.files.length === 0) throw new StopError(2, "呼び出しの誤り: --design、--out と、画面のファイルが 1 つ以上要る", 'node "<SKILL.md があるフォルダ>/scripts/search-violation-examples.js" --design "<DESIGN.md のパス>" --out "<書く JSON のパス>" "<画面のファイルのパス>"... の形で、もう一度実行する。');
  return a;
}

function main() {
  try {
    const a = parseArgs(process.argv.slice(2));
    const files = [...new Set(a.files)];
    for (const f of files) {
      try { fs.accessSync(f, fs.constants.R_OK); } catch (e) { throw new StopError(2, `画面のファイル ${f} を読めない(${e.code ?? e.message})`, "画面のファイルのパスと権限を確かめ、画面のファイルと当てる節の組.json を直してから、もう一度実行する。"); }
    }
    const hits = search(readDesign(a.design), files);
    writeShaped(a.out, "下調べで当たった箇所", hits, "step 5-3 の search-violation-examples.js");
    console.log(`当たった: ${hits.length} 件`);
  } catch (e) {
    process.exitCode = reportStopOnBoth(e, "search-violation-examples.js");
  }
}

if (require.main === module) main();
module.exports = { patternsOf, attributePatterns, examplePatterns, search, isPlacementRule, STYLE_FILE };
