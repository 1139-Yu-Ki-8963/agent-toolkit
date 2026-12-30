#!/usr/bin/env node
// 目的: 調べる場所の Markdown の文書を集め、文書のリンクを取り出し、リンク先のファイルか見出しがあるかを照らして、壊れたリンクの一覧の全文を作る
// 引数: "<調べる場所>"(Markdown の文書 1 つか、フォルダ 1 つのパス)
// 読むもの: <調べる場所> の文書(拡張子が .md か .markdown。フォルダのときは下の全階層。名前が . で始まるフォルダと node_modules を除く)と、リンク先の Markdown の文書
// 書くもの: なし(壊れたリンクの一覧を標準出力に出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は壊れたリンクの一覧を出した(壊れたリンクが 0 件のときも 0)。2 は引数の誤り。5 は調べられない(場所がない、文書でない、文書が 0 件、読めない)
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const ASK_AGAIN = '調べる文書かフォルダのパスを確かめて書き、もう一度頼む。';
// Windows でも同じ一覧になるように、パスの区切りを / にそろえる
const slash = (p) => p.split(path.sep).join('/');
// 拡張子が .MD の文書も集めるために、大文字と小文字を区別しない
const isDocument = (name) => /\.(?:md|markdown)$/i.test(name);

// 読めない場所を黙って飛ばすと、壊れたリンクがないように見えるので、読めないときは止まる
const readOrStop = (read, file) => {
  try { return read(); } catch (e) {
    return stop(5, `${slash(file)} を読めない(${e.code ?? e.message})。`, '読めないファイルかフォルダの権限を確かめて、もう一度頼む。');
  }
};
const statOrNull = (file) => { try { return fs.statSync(file); } catch { return null; } };

const collectDocuments = (dir) => readOrStop(() => fs.readdirSync(dir, { withFileTypes: true }), dir).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name.startsWith('.') || entry.name === 'node_modules' ? [] : collectDocuments(full);
  // 名前だけが残ったシンボリックリンクは、開ける文書でないので、中身がファイルのものだけを集める
  return isDocument(entry.name) && statOrNull(full)?.isFile() ? [full] : [];
});

// 数えない場所(コードと HTML のコメント)は、行の番号と文字の位置を変えないように、同じ長さの印に置き換える
const HIDDEN = '\u0000';
// 見出しの前の段落を区切るコードブロックと、段落の中に入るコードを見分けるために、コードブロックの行の印を別にする
const HIDDEN_BLOCK = '\u0001';
// 行の番号がずれないように、改行だけを残して置き換える
const hide = (text, mark = HIDDEN) => text.replace(/[^\n]/g, mark);
// 引用の記号と箇条書きの記号の後ろにもコードブロックを書けるので、先頭の記号を読み飛ばしてから ``` か ~~~ を探す
const FENCE = /^(?:[ \t]*(?:>|[-*+][ \t]|\d+[.)][ \t]))*[ \t]*(`{3,}|~{3,})([^\n]*)/;
// 閉じていない ` が後ろの項目のコードを終わりとみなさないように、空行、次の箇条書き、次の見出しで段落を区切る
const PARAGRAPH_END = /\n(?=[ \t>]*(?:\n|(?:[-*+]|\d+[.)])[ \t]|#{1,6}[ \t]))/;
// 字下げが箇条書きの続きかコードかを見分けるために、箇条書きの行を探す
const LIST_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]/;

const hideFrontMatter = (text) => {
  // 設定の欄は、--- の行から、次の --- か ... の行までとする
  const head = text.match(/^---[ \t]*\n(?:[^\n]*\n)*?(?:---|\.\.\.)[ \t]*(?:\n|$)/);
  // 先頭の --- は区切りの線のこともあるので、次の行が「名前:」で始まるときだけ、設定の欄とみなす
  return head && /^---[ \t]*\n[\w-]+[ \t]*:/.test(text) ? hide(head[0], HIDDEN_BLOCK) + text.slice(head[0].length) : text;
};

const hideCodeAndComments = (source) => {
  const text = hideFrontMatter(source);
  let out = '';
  let i = 0;
  let inList = false;
  let afterBlank = true;
  const lineEnd = (from) => { const end = text.indexOf('\n', from); return end < 0 ? text.length : end; };
  const take = (to, mark) => { const part = text.slice(i, to); out += mark ? hide(part, mark) : part; i = to; };
  while (i < text.length) {
    if (i === 0 || text[i - 1] === '\n') {
      const line = text.slice(i, lineEnd(i));
      const fence = line.match(FENCE);
      // ``` の後ろに ` があるときは、1 行で閉じるコードなので、コードブロックの始まりにしない
      if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
        let end = lineEnd(i);
        // コードブロックは、始まりと同じ記号が同じ数以上並ぶ行で終わる
        const close = new RegExp(`^[ \\t>]*${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
        while (end < text.length) {
          const from = end + 1;
          end = lineEnd(from);
          if (close.test(text.slice(from, end))) break;
        }
        take(end, HIDDEN_BLOCK);
        afterBlank = false;
        continue;
      }
      if (line.trim() === '') {
        take(Math.min(lineEnd(i) + 1, text.length));
        afterBlank = true;
        continue;
      }
      // 空行の後ろの字下げのない行は、箇条書きの続きでないので、そこで箇条書きが終わったとみなす
      if (LIST_ITEM.test(line)) inList = true;
      else if (afterBlank && !/^[ \t]/.test(line)) inList = false;
      // 箇条書きの続きの字下げはコードでないので、箇条書きの外の、空行の後ろの字下げだけをコードとみなす
      if (!inList && afterBlank && /^(?: {4}|\t)/.test(line)) {
        take(lineEnd(i), HIDDEN_BLOCK);
        if (i < text.length) take(i + 1);
        continue;
      }
      afterBlank = false;
    }
    if (text[i] === '\\') { take(Math.min(i + 2, text.length)); continue; }
    if (text[i] === '`') {
      // コードは、始まりと同じ数の ` で終わるので、始まりの ` の並びを取り出す
      const run = text.slice(i).match(/^`+/)[0];
      const paragraphEnd = text.slice(i).search(PARAGRAPH_END);
      const rest = text.slice(i + run.length, paragraphEnd < 0 ? text.length : i + paragraphEnd);
      // 同じ数の ` だけが、コードの終わりになる
      const close = rest.match(new RegExp(`(?<!\`)${run}(?!\`)`));
      if (close) take(i + run.length + close.index + run.length, HIDDEN);
      else take(i + run.length);
      continue;
    }
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      // 行の先頭から始まるコメントは、前の段落と後ろの段落を区切る
      const alone = text.slice(text.lastIndexOf('\n', i - 1) + 1, i).trim() === '';
      take(end < 0 ? text.length : end + 3, alone ? HIDDEN_BLOCK : HIDDEN);
      continue;
    }
    take(i + 1);
  }
  // 引用の中の見出しとリンクも、引用の外と同じ形で読めるように、行の先頭の > を空白に置き換える
  return out.replace(/^(?:[ \t]*>)+/gm, (marks) => marks.replace(/>/g, ' '));
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
// 文書が記号を &amp; や &#35; の形で書いていても、画面に出る文字で比べるために、元の文字へ戻す
const decodeEntities = (text) => text.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos|nbsp));/g, (all, dec, hex, name) => {
  if (name) return ENTITIES[name];
  const code = dec ? Number(dec) : parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
// 記号の前の \ は、画面に出ず、リンク先にも入らないので除く
const PUNCTUATION_ESCAPE = /\\([!-/:-@[-`{-~])/g;
const unescape = (text) => decodeEntities(text.replace(PUNCTUATION_ESCAPE, '$1'));

// 角括弧の後ろの、リンク先と題の丸括弧か、名前の角括弧。文の中の「[名前](値, 値)」のような、リンクでない括弧を除かないために、リンク先の形まで見る
const LINK_TAIL = String.raw`(?:\(\s*(?:<[^<>]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)|\[[^\[\]]*\])`;
// 画像は見出しの名前に入らず、リンクは文字だけが入るので、2 つを別に探す
const IMAGE = new RegExp(String.raw`!\[[^\[\]]*\]${LINK_TAIL}`, 'g');
const LINK = new RegExp(String.raw`\[([^\[\]]*)\]${LINK_TAIL}`, 'g');
// 「Promise<A | B>」のような、タグの形でない < > の中の文字を残すために、属性の形まで見る
const TAG = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[a-zA-Z_:][\w.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>/g;
// 見出しの名前は、画面に出る文字から作るので、飾りの記号とリンクの先を除く。
// コードの中の文字と、\ を付けた記号は飾りでないので、番号の印に置き換えてから除き、最後に元の文字へ戻す
const visibleText = (heading) => {
  const kept = [];
  const keep = (text) => `\u0001${kept.push(text) - 1}\u0002`;
  return heading
    // コードは、始まりと同じ数の ` で終わるので、同じ数の ` の組だけを探す
    .replace(/(?<![`\\])(`+)(?!`)(.*?)(?<!`)\1(?!`)/g, (all, mark, code) => keep(code))
    .replace(PUNCTUATION_ESCAPE, (all, sign) => keep(sign))
    // 画面に出ないコメント、画像、リンクの先、タグを除く
    .replace(/<!--.*?-->/g, '')
    .replace(IMAGE, '')
    .replace(LINK, '$1')
    .replace(TAG, '')
    // 語の途中の _ は飾りでないので残し、語の外側を囲む _ だけを除く
    .replace(/(?<![\p{L}\p{N}_])(_{1,3})(\S|\S.*?\S)\1(?![\p{L}\p{N}_])/gu, '$2')
    // &ndash; のような、記号を表す書き方は、見出しの名前に入らないので除く
    .replace(/&[a-zA-Z]+;/g, (entity) => { const text = decodeEntities(entity); return text === entity ? '' : text; })
    // 番号の印を、しまっておいた文字へ戻す
    .replace(/\u0001(\d+)\u0002/g, (all, n) => kept[Number(n)]);
};
// GitHub の決まり: 小文字にし、文字と数字と _ と - と空白のほかを除き、空白を - に変える
const headingName = (heading) => decodeEntities(visibleText(heading)).trim().toLowerCase()
  .replace(/[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\- ]/gu, '').replace(/ /g, '-').normalize('NFC');

const collectNames = (source, masked) => {
  const names = new Set(['', 'top']);
  const counts = new Map();
  const add = (heading) => {
    const base = headingName(heading);
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    names.add(count === 0 ? base : `${base}-${count}`);
  };
  const lines = source.split('\n');
  const maskedLines = masked.split('\n');
  let paragraph = [];
  maskedLines.forEach((line, n) => {
    // 引用と箇条書きの中の見出しも見つけるために、行の先頭の記号を読み飛ばしてから # を探す
    const sharp = line.match(/^(?:[ \t]*(?:>|[-*+][ \t]|\d+[.)][ \t]))*[ \t]*#{1,6}(?=[ \t]|$)/);
    if (line.includes(HIDDEN_BLOCK) || line.trim() === '') {
      paragraph = [];
    } else if (sharp) {
      // 見出しの終わりに飾りとして並べた # は、見出しの文に入らないので除く
      add(lines[n].slice(sharp[0].length).replace(/[ \t]+#+[ \t]*$/, ''));
      paragraph = [];
    // 文のすぐ下の、= か - だけの行は、その文を見出しにする
    } else if (/^ {0,3}(?:=+|-+)[ \t]*$/.test(line) && paragraph.length > 0) {
      add(paragraph.join('\n'));
      paragraph = [];
    } else if (paragraph.length > 0 || !/^[ \t]*(?:\||[-*+][ \t]|\d+[.)][ \t]|(?:-{3,}|\*{3,}|_{3,})[ \t]*$)/.test(line)) {
      // 箇条書き、表、区切りの線から始まる行の集まりは、下線の見出しの文にならない
      // 引用の中の下線の見出しに引用の記号が入らないように、行の先頭の > を除く
      paragraph.push(lines[n].replace(/^(?:[ \t]*>)+/, '').trim());
    }
  });
  for (const tag of masked.matchAll(HTML_TAG)) {
    for (const key of ['id', 'name']) {
      const value = attribute(tag[0], key);
      if (value !== null) names.add(decodeEntities(value).normalize('NFC'));
    }
  }
  return names;
};

// 属性の値の中の > でタグを終わりにしないように、引用符で囲んだ値をまとめて読む
const HTML_TAG = /<([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/g;
const attribute = (tag, key) => {
  // 属性の値は、2 種類の引用符で囲む形と、囲まない形があるので、3 つの形を読む
  const found = tag.match(new RegExp(`\\s${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i'));
  return found ? found[1] ?? found[2] ?? found[3] : null;
};

// 参照の名前は、大文字と小文字、空白の数が違っても同じ名前とみなされるので、そろえてから比べる
const labelKey = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();
// リンク先の定義の行: [名前]: リンク先 "題"。リンク先は次の行にも書ける。[^名前]: は脚注なので除く
const DEFINITION = /^[ \t]*\[(?!\^)((?:\\.|[^\]\\])+)\]:[ \t]*\n?[ \t]*(?:<([^<>\n]*)>|(\S+))[ \t]*(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\))?[ \t]*$/gm;

// 「](」の後ろから、リンク先と、閉じる括弧の次の位置を読む。形がリンクでなければ null
const readDestination = (text, from) => {
  let i = from;
  // リンク先と題の前後には、空白と改行を書けるので、読み飛ばす
  const skipSpace = () => { while (i < text.length && /\s/.test(text[i])) i += 1; };
  skipSpace();
  let target = '';
  if (text[i] === '<') {
    // < で始まるリンク先は、空白を含められ、同じ行の > で終わる
    const end = text.slice(i).search(/[>\n]/);
    if (end < 0 || text[i + end] !== '>') return null;
    target = text.slice(i + 1, i + end);
    i += end + 1;
  } else {
    const start = i;
    // リンク先は、対になった括弧を含められるので、開いた括弧の数を数える
    for (let depth = 0; i < text.length && !/\s/.test(text[i]); i += 1) {
      if (text[i] === '\\') { i += 1; continue; }
      if (text[i] === '(') depth += 1;
      if (text[i] === ')') { if (depth === 0) break; depth -= 1; }
    }
    target = text.slice(start, i);
  }
  const afterTarget = i;
  skipSpace();
  // リンク先の後ろに空白を置いて書いた題は、リンク先に入らないので、題の閉じる記号まで読み飛ばす
  if (i > afterTarget && /["'(]/.test(text[i] ?? '')) {
    const close = text[i] === '(' ? ')' : text[i];
    i += 1;
    while (i < text.length && text[i] !== close) i += text[i] === '\\' ? 2 : 1;
    i += 1;
    skipSpace();
  }
  // コードかコメントを置き換えた印を含むリンク先は、画面でリンクにならないので、リンクとみなさない
  return text[i] === ')' && !/[\u0000\u0001]/.test(target) ? { target: unescape(target), end: i + 1 } : null;
};

// 名前の中のコードは masked では消えているので、名前は、同じ位置の元の文字 source から読む
const collectLinks = (source, masked) => {
  const definitions = new Map();
  const text = masked.replace(DEFINITION, (line, label, angled, plain, at) => {
    const labelAt = at + line.indexOf('[') + 1;
    const key = labelKey(source.slice(labelAt, labelAt + label.length));
    if (!definitions.has(key)) definitions.set(key, unescape(angled ?? plain));
    return hide(line);
  });
  const links = [];
  let open = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    // リンクは空行をまたがないので、空行で、閉じていない [ を忘れる
    if (text[i] === '\n' && /^\n[ \t]*\n/.test(text.slice(i, i + 200))) { open = []; continue; }
    if (text[i] === '[') { open.push({ at: i, image: text[i - 1] === '!' && text[i - 2] !== '\\', active: true }); continue; }
    if (text[i] !== ']' || open.length === 0) continue;
    const opener = open.pop();
    const label = source.slice(opener.at + 1, i);
    let link = null;
    if (text[i + 1] === '(') link = readDestination(text, i + 2);
    if (!link && !label.startsWith('^')) {
      // [文字][名前] の、後ろの名前の角括弧を読む
      const full = text.slice(i + 1).match(/^\[((?:\\.|[^\[\]\\])*)\]/);
      const key = labelKey(full && full[1].trim() !== '' ? source.slice(i + 2, i + 2 + full[1].length) : label);
      if (definitions.has(key)) link = { target: definitions.get(key), end: i + 1 + (full ? full[0].length : 0) };
    }
    // リンクの中にリンクは入らないので、内側がリンクになった外側の [ ] は、リンクにしない
    if (!link || (!opener.active && !opener.image)) continue;
    if (!opener.image) open.forEach((o) => { if (!o.image) o.active = false; });
    links.push({ at: opener.at - (opener.image ? 1 : 0), end: link.end, target: link.target });
    i = link.end - 1;
  }
  for (const tag of masked.matchAll(HTML_TAG)) {
    const key = { a: 'href', img: 'src' }[tag[1].toLowerCase()];
    const value = key ? attribute(tag[0], key) : null;
    if (value !== null) links.push({ at: tag.index, end: tag.index + tag[0].length, target: decodeEntities(value).trim() });
  }
  // 一覧を文書に出る順に並べるために、位置の順にする
  return links.sort((a, b) => a.at - b.at);
};

const directories = new Map();
const namesIn = (dir) => {
  if (!directories.has(dir)) {
    let names;
    try { names = fs.readdirSync(dir); } catch (e) { names = e.code === 'EACCES' || e.code === 'EPERM' ? 'unreadable' : []; }
    directories.set(dir, names);
  }
  return directories.get(dir);
};
// macOS と Windows は大文字と小文字の違う名前でも開けるが、公開先では開けないので、フォルダの中の名前と 1 字ずつ比べる。
// macOS が濁点を分けて持つ名前と同じとみなすために、NFC にそろえて比べる
const findTarget = (baseDir, relative) => {
  let current = baseDir;
  for (const part of relative.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') { current = path.dirname(current); continue; }
    const names = namesIn(current);
    const name = names === 'unreadable' ? part : names.find((n) => n === part) ?? names.find((n) => n.normalize('NFC') === part.normalize('NFC'));
    if (name === undefined) return null;
    current = path.join(current, name);
  }
  return statOrNull(current) ? current : null;
};
const decodePercent = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

const documents = new Map();
const readDocument = (file) => {
  if (!documents.has(file)) {
    // 文書の先頭の印(BOM)と改行の形の違いで行の番号と見出しがずれないように、また、印に使う文字と混ざらないように、そろえてから読む
    const source = readOrStop(() => fs.readFileSync(file, 'utf8'), file).replace(/^\uFEFF/, '').replace(/[\u0000-\u0002]/g, '\uFFFD').replace(/\r\n?/g, '\n');
    const masked = hideCodeAndComments(source);
    documents.set(file, { source, masked, names: collectNames(source, masked) });
  }
  return documents.get(file);
};

const NO_FILE = 'リンク先のファイルがない';
const NO_HEADING = 'リンク先の見出しがない';
// 結果は、調べなかったリンクが null、開けるリンクが { reason: null }、壊れたリンクが理由と表示するリンク先を持つ組
const checkLink = (file, shownFile, target) => {
  // 「英字:」で始まる Web のアドレスとメールの宛先と、/ で始まるパスは、文書の置き場からたどれないので調べない
  if (/^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/)/.test(target)) return null;
  if (target === '') return { reason: `${NO_FILE}(リンク先が空)`, shown: 'なし' };
  // リンク先を、ファイルのパス、? の後ろ、# の後ろの 3 つに分ける
  const [, rawPath, query, rawName] = target.match(/^([^?#]*)(\?[^#]*)?(?:#([\s\S]*))?$/);
  const relative = decodePercent(rawPath);
  const name = decodePercent(rawName ?? '').normalize('NFC');
  const shownPath = relative === '' ? shownFile : slash(path.join(path.dirname(shownFile), relative));
  const found = relative === '' ? file : findTarget(path.dirname(file), relative) ?? findTarget(path.dirname(file), rawPath);
  if (!found) return { reason: NO_FILE, shown: shownPath };
  // 「?plain=1#L10」の形は、GitHub が行を指す書き方で、見出しの名前でない
  if (query && /^L\d/.test(name)) return { reason: null };
  if (name === '' || !isDocument(found) || !statOrNull(found).isFile()) return { reason: null };
  return readDocument(found).names.has(name) ? { reason: null } : { reason: NO_HEADING, shown: `${shownPath}#${name}` };
};

// リンクの文字がチャットでリンクや飾りに変わらないように、中の ` より多い数の ` で囲む
const asCode = (text) => {
  // 行をまたぐリンクも 1 行で見せるために、続く空白と改行を 1 つの空白にする
  const line = text.replace(/\s+/g, ' ').trim();
  const longest = Math.max(0, ...[...line.matchAll(/`+/g)].map((m) => m[0].length));
  const mark = '`'.repeat(longest + 1);
  return longest > 0 ? `${mark} ${line} ${mark}` : `${mark}${line}${mark}`;
};

const args = process.argv.slice(2);
if (args.length !== 1 || args[0].trim() === '') {
  stop(2, '壊れたリンクの一覧を作るスクリプトの引数が、"<調べる場所>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/report-broken-links.mjs" "<調べる場所>" の形で、もう一度実行する。');
}
const place = path.normalize(args[0]);
const placeStat = statOrNull(place);
if (!placeStat) stop(5, `調べる場所 ${args[0]} がない。`, ASK_AGAIN);
if (!placeStat.isDirectory() && !isDocument(place)) stop(5, `調べる場所 ${args[0]} は、拡張子が .md か .markdown の文書でない。`, ASK_AGAIN);
// PC の言語の設定で並びが変わらないように、文字の番号の順で比べる
const byName = (a, b) => (slash(a) < slash(b) ? -1 : 1);
const files = placeStat.isDirectory() ? collectDocuments(place).sort(byName) : [place];
if (files.length === 0) stop(5, `調べる場所 ${args[0]} に、拡張子が .md か .markdown の文書がない。`, ASK_AGAIN);

let checked = 0;
let skipped = 0;
const broken = [];
for (const shown of files) {
  const file = path.resolve(shown);
  const { source, masked } = readDocument(file);
  for (const link of collectLinks(source, masked)) {
    const result = checkLink(file, slash(shown), link.target);
    if (result === null) { skipped += 1; continue; }
    checked += 1;
    if (result.reason) broken.push({ ...result, file: slash(shown), line: source.slice(0, link.at).split('\n').length, link: source.slice(link.at, link.end) });
  }
}
const out = [
  '**壊れたリンクの一覧**',
  `- 調べた文書: ${files.length} 件`,
  `- 調べたリンク: ${checked} 件`,
  `- 壊れたリンク: ${broken.length} 件`,
  `- 調べなかったリンク: ${skipped} 件(Web のアドレス、メールの宛先、/ で始まるパス)`,
];
if (broken.length === 0) out.push('', '壊れたリンクはありません。');
broken.forEach((b, n) => out.push(
  '',
  `**${n + 1}. ${b.file} の ${b.line} 行目**`,
  `- リンク: ${asCode(b.link)}`,
  `- リンク先: ${b.shown === 'なし' ? 'なし' : asCode(b.shown)}`,
  `- 壊れた理由: ${b.reason}`,
));
process.stdout.write(`${out.join('\n')}\n`);
