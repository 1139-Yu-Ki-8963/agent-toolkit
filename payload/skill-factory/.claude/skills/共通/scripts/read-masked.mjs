#!/usr/bin/env node
// 目的: パスワードを持ちうるファイル(テストケースの md、テストベース、アプリのファイル、準備のファイル、テストのファイル、e2e の実行の結果)と CLI の出力を、パスワードの字を <パスワードの字> に伏せて、行の番号付きで出す。AI がパスワードの字を読まずに読むために使う。SQL は、行でなく文ごとに読み(行の分け方、1 行に 2 つの文、コメント、'' と \' と E'' を持つ値、INSERT と REPLACE の書き方、INSERT ... SELECT と UNION ALL によらない)、パスワードの列(password、pass_word、passphrase、pwd など)と同じ位置の値と、<パスワードの列> = <値> の値(UPDATE と ON CONFLICT の SET)と、pg_dump の COPY のデータの値を伏せる。INSERT の文の中では、パスワードの語のあとの文字列を伏せる決まりを使わない。列の並びを持たない INSERT は、渡したファイルの CREATE TABLE で列の位置を決め、表の定義がなく、表の名前がログインする人の表のときは、その INSERT の値をすべて伏せる(ほかのファイルには広げない)。パスワードの語を持つ式と比べる文字列(===、!==、==、!=、<>、eq、ne の左右と、:= の右)は、同じ値がほかのところになくても伏せ、比べる相手が文字列でないときと、空の文字列と、同じ行のエラーの文言と、記号そのものは伏せない。
// 引数: [--secrets <e2e のフォルダ>] [--lines <開始>-<終わり>] [--grep <正規表現>] [--out <書くフォルダ>] ([--stdin] <ファイル>... | --run <コマンド> [<引数>...])
// 読むもの: 共通/scripts/決まり/まとめ.sql/渡すファイルの確かめ.sql (読まないファイルと止まる文)、引数のファイル、--stdin のときは標準入力、--run のときはコマンドの標準出力と標準エラー、--secrets のときは <e2e のフォルダ>/secrets/users.env と secrets/generated.env(値は出さない)
// 書くもの: --out がないときはなし(伏せた行と、ファイルごとの「伏せた行:」の行を標準出力に出す)。--out のときは、<書くフォルダ> の前の回の 伏せて読んだ中身-*.txt を消してから、標準出力に出す行を、<書くフォルダ>/伏せて読んだ中身-<3 桁の番号>.txt の、1 つ 40 KB 以下で 1000 行以下の複数のファイルに分けて書き(20 KB を超える 1 行だけは字の境目で切る)、標準出力には、書いたファイルのパスの一覧だけを 1 行に 1 つ出す。--run のときは、環境変数 TMPDIR(ないときは OS の一時フォルダ)の下に、コマンドの出力を受ける一時フォルダを作り、読んだら消す
// 終了コード: 0 は全部のファイルを出した。1 は読めないファイルがあった。2 は呼び出しの誤りか、secrets の下のファイルか .env のファイルを渡したか、secrets のファイルを読めないか、--out のフォルダか --run の出力を受ける一時フォルダに書けないか、--run のコマンドを起こせない。5 は --run のコマンドが 0 でない終了コードで終わった(伏せた出力は出す)
//   --run は、残りの引数をコマンドとその引数として、シェルを通さずに起こし、標準出力と標準エラーを出た順に 1 つにまとめた出力を、見出し「==> <コマンドの出力> <==」の 1 つの入力として、--stdin と同じ決まりで伏せて出す。--run は最後の選択肢とし、ファイルと --stdin と一緒には渡さない。
//   --stdin は、標準入力(`set -o pipefail; <コマンド> 2>&1 | node read-masked.mjs --stdin` の形で渡す CLI の出力)を、見出し「==> <標準入力> <==」の 1 つの入力として、ファイルより先に伏せて出す。
//   標準入力では、ファイルの決まりに加えて、名前に key、secret、token、jwt を持つ欄の値と、鍵の形の字(eyJ で始まる JWT、sk_、rk_、sb_secret_、sb_publishable_ で始まる鍵)も伏せる。
// 出力: ファイルごとに見出し「==> <ファイル> <==」と、cat -n と同じ形の行(6 桁に右寄せした行の番号、タブ、伏せたあとの行)を出し、
//   最後に、ファイルごとに「伏せた行: <ファイル>: <行>(値 <番号>)、…」か「伏せた行: <ファイル>: なし」を出す。
// 伏せた字は、<パスワードの字> に置き換える。値の番号は、1 回の呼び出しで渡したすべてのファイルを通して、同じ値に同じ番号を付ける(比べたいファイルは 1 回でまとめて渡す)。
// 2 周目: 1 回の呼び出しで、字の形の決まりで伏せた 4 字以上の値(型と属性の語を除く)を集め、渡したすべての入力のすべての行で、同じ字の並び(前後が英数字と _ でないもの)も伏せる。
// --lines は出す行の範囲を、--grep は伏せたあとの行が当たる行だけを出す(伏せる判断と、伏せた行の一覧は、ファイルの全体で決める)。
// --secrets は、<e2e のフォルダ>/secrets/users.env と secrets/generated.env の E2E_USER_<名前>_ID と _PASSWORD の 4 字以上の値を、どの行でも伏せる(ないファイルは飛ばす)。
// 終了コード 2 の .env のファイルは、名前が .env で始まる見本でないファイルと、名前が .env で終わるファイルで、どのファイルも読まずに止まる。
// ほかのスクリプトは、関数 maskText(1 行を伏せる)と maskLines(全文を行ごとに伏せる)と定数 MASK を読み込んで使う。関数 valuesOf は、2 周目で伏せる値を集める。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
// node:util の parseEnv がない版でも版の確かめまで進めるように、名前を指して import せず、使うときに引く
import util from 'node:util';
import { fileURLToPath } from 'node:url';
// 確かめる.mjs もこのファイルを読み込むので、judgeSync は関数の中だけで使う
import { judgeSync } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

export const MASK = '<パスワードの字>';
// ラベル、変数の名前、日本語の文の、どの書き方のパスワードの語も見つけるため(前後に英字のない pw だけを語とする)
const WORD = '(?:パスワード|暗証番号|[A-Za-z_]*(?:password|passwd|pwd)[A-Za-z0-9_]*|(?<![A-Za-z])pw(?![A-Za-z]))';
// 行の中の語ごとに、あとの値を見るため
const KEY = new RegExp(WORD, 'gi');
// 語を持つ行と字だけを見るため
const HAS_KEY = new RegExp(WORD, 'i');
// 日本語を持つ字(文言と説明)を、値として伏せないため
const JA = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;
// コードのファイルでは、引用符の中の字だけを伏せるため
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rb|go|java|kt|php|cs|rs|vue|svelte|swift|scala)$/i;
// 「」、『』、"、'、` の中の字を取り出すため
const LIT = /「([^」]*)」|『([^』]*)』|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`/g;
// .env の見本と設定のファイルの、行の頭の秘密の値を見つけるため
const ENV_LINE = /^(\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*(?:PASSWORD|PASSWD|PWD|SECRET|TOKEN|_KEY|JWT)[A-Za-z0-9_]*\s*=\s*)(.*?)\s*$/i;
// md の ` の中の `E2E_USER_ADMIN_PASSWORD=…` のような、行の途中の .env の形も見つけるため
const ENV_ANY = /(?<![A-Za-z0-9_])[A-Z][A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|_KEY|JWT)[ \t]*=[ \t]*/g;
// 接続の文字列の中のパスワードを見つけ、名前と同じ字かを見るため
const URL_CRED = /[a-z][a-z0-9+.-]*:\/\/([^/\s:@]+):([^@\s/]+)@/gi;
// CLI の出力に出る鍵の値を伏せるため、標準入力だけで使う形: 名前に key、secret、token、jwt を持つ欄のあとの区切り(:、=、│、|)に続く値と、鍵の形の字。
const STDIN_LABEL = /(?<![A-Za-z])(?:key|secret|token|jwt)(?![A-Za-z])[^:=│|\n]{0,20}?[ \t]*[:=│|][ \t]*/gi;
// 欄の名前を持たない行の、JWT と鍵の形の字も伏せるため
const STDIN_SHAPE = /eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*){0,2}|(?<![A-Za-z0-9])(?:sk|rk)_[A-Za-z0-9_]{8,}|(?<![A-Za-z0-9])sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g;
// 2 周目で、英数字と _ の中の字の並び(postgresql の postgres、team_blue7 の blue7)を伏せないため。_ でつないだ ID と権限の一部を伏せると、ID と権限が欠けるため
const ALNUM = /[A-Za-z0-9_]/;
// 画面の欄に入れる字を見つけるため
const CALL_FILL = /\b(?:fill|type|pressSequentially)\s*\(/g;
// seed の `crypt('…', …)` のような、パスワードを渡す関数の字を見つけるため
const CALL_HASH = /[A-Za-z_.]*(?:crypt|hash|password|passwd)[A-Za-z0-9_]*\s*\(/gi;
// 値として伏せてよい字か。空、日本語を持つ字、置き場の字(<…>、{…}、${…})と、URL の道は伏せない。
const valueLike = (v) => v.trim() !== '' && !JA.test(v) && !/^\s*[<{$]/.test(v) && !/^\s*(\/|https?:)/.test(v);
// 語を - か _ で区切った 1 つの語として持ち、数字を持たない名前(password、login-password、user_pwd)。属性と id の値として伏せない。
const keyName = (v) => /(^|[-_])(password|passwd|pwd|pw)([-_]|$)/i.test(v) && !/\d/.test(v);
// 型と属性の語(string、required)。語だけのセルの右のセルと、最初の引用符の形では、値でないので伏せない。
const PLAIN = /^(string|number|boolean|null|undefined|true|false|required|optional|text|password|hidden|none)$/i;
// 語を持つラベルとセレクタ(語だけの字、空白を持つ字、#、.、[、= を持つ字)。最初の引用符の形では、値でなくラベルとして伏せない。
const labelLike = (v) => HAS_KEY.test(v) && (/\s/.test(v) || /^[#.[]/.test(v) || /[=[\]]/.test(v) || new RegExp(`^\\W*${WORD}\\W*$`, 'i').test(v));
// 文字列のあとに「と出る」「が出る」「と表示」「が表示」が続くか(画面に出る文言で、入れる値でない)。
const shown = (line, lit) => /^[ \t]*(?:と|が)[ \t]*(?:出|表示)/.test(line.slice(lit.e));

// パスワードの語を持つ式と比べる記号(===、!==、==、!=、<>、eq、ne)と、:= で入れる記号。式のあとの記号は右側、式の前の記号は左側として読む。
const CMP = '(?:===|!==|==|!=|<>|(?<![A-Za-z0-9_])(?:eq|ne)(?![A-Za-z0-9_]))';
// 記号が右側にあるときに、式の残り(] と、.toBe(...) のような呼び出し)と記号を飛ばして、値の始まりを決めるため
const CMP_RIGHT = new RegExp(`^\\]?(?:\\.\\w+\\([^()]*\\))?(?:\\([^()]*\\))?[ \\t]*(?:${CMP}|:=)[ \\t]*`, 'i');
// 記号が左側にあるときに、記号とその後ろの式の頭を取り、値の終わりを決めるため
const CMP_LEFT = new RegExp(`[ \\t]*${CMP}[ \\t]*[\\w$.?!\\[\\]]*$`, 'i');
// 同じ行のエラーの文言(空白を持つ字)は、値でないので伏せない。
const ERROR_LINE = /error|exception|throw|raise|fail|エラー|失敗/i;

// 位置 at が、要素の中身(=> でない > のあとで、次の < の前で、{ と } を間に持たない字)の中にあるか。
function inText(line, at) {
  const gt = line.lastIndexOf('>', at);
  if (gt < 0 || line[gt - 1] === '=' || line.lastIndexOf('<', at) > gt) return false;
  // {…} の式の中と、閉じない字を、要素の中身と見なさないため
  return !/[{}]/.test(line.slice(gt + 1, at)) && line.indexOf('<', at) > at;
}

// 1 行の中の文字列の字の位置(中身の始まりと終わり)の一覧を返す。
function literals(line) {
  return [...line.matchAll(LIT)].map((m) => ({ s: m.index, e: m.index + m[0].length, is: m.index + 1, ie: m.index + m[0].length - 1 }));
}

// 開きかっこの位置から、閉じかっこまでの、深さ 1 の文字列と、深さ 1 の最初の , の位置を返す。
function argsOf(line, open, lits) {
  let depth = 0;
  let comma = -1;
  const inside = [];
  for (let i = open; i < line.length; i += 1) {
    const lit = lits.find((l) => l.s === i);
    if (lit) { if (depth === 1) inside.push(lit); i = lit.e - 1; continue; }
    if (line[i] === '(') depth += 1;
    else if (line[i] === ')') { depth -= 1; if (depth === 0) break; }
    else if (line[i] === ',' && depth === 1 && comma < 0) comma = i;
  }
  return { inside, comma };
}

// 1 行の INSERT の列の並びと VALUES までを見つけるため
const INSERT = /insert\s+into\s+[`"[\]\w.]+\s*\(([^)]*)\)\s*values\s*/gi;

// VALUES のあとの値の組を、組ごとに、深さ 1 の値の位置({ s, e }、前後の空白を除く)の一覧にする。文字列の中の , と ( ) では分けない
function tuplesAfter(line, from, lits) {
  const tuples = [];
  let i = from;
  while (i < line.length) {
    // 値の組と組の間の空白とカンマを飛ばすため
    while (i < line.length && /[\s,]/.test(line[i])) i += 1;
    if (line[i] !== '(') break;
    const items = [];
    let depth = 0;
    let start = i + 1;
    for (; i < line.length; i += 1) {
      const lit = lits.find((l) => l.s === i);
      if (lit) { i = lit.e - 1; continue; }
      if (line[i] === '(') depth += 1;
      else if (line[i] === ')') { depth -= 1; if (depth === 0) { items.push({ s: start, e: i }); i += 1; break; } }
      else if (line[i] === ',' && depth === 1) { items.push({ s: start, e: i }); start = i + 1; }
    }
    tuples.push(items.map(({ s, e }) => {
      const raw = line.slice(s, e);
      const lead = raw.length - raw.trimStart().length;
      return { s: s + lead, e: s + lead + raw.trim().length };
    }));
  }
  return tuples;
}

// 1 行の伏せる範囲を集める。spans は { s, e, v }(e は含まない)。known は、--secrets の 2 つのファイル(secrets/users.env と secrets/generated.env)の _ID と _PASSWORD の 4 字以上の値。
// seen は、2 周目で伏せる、1 周目に字の形の決まりで伏せた 4 字以上の値。stdin は、標準入力だけの形も使うか。
function spansOf(line, { code = false, cells = [], known = [], seen = [], stdin = false } = {}) {
  const spans = [];
  // local は、その場だけで伏せ、2 周目で広げない値(URL の名前と同じ字のパスワード)。
  const add = (s, e, force = false, local = false) => {
    const v = line.slice(s, e);
    if (v === MASK || (!force && !valueLike(v))) return;
    if (spans.some((x) => s < x.e && x.s < e)) return;
    spans.push({ s, e, v, local });
  };
  // --secrets の 2 つのファイルの値は、語のない行(trace.md の入れた字)でも伏せる。
  for (const v of known) for (let at = line.indexOf(v); at >= 0; at = line.indexOf(v, at + v.length)) add(at, at + v.length, true);
  // 1 周目に伏せた値は、語のない行(同じ行のほかのセル、ほかのファイル、「2 回目は <値>」)でも伏せる。英数字と _ の中の字の並び(postgresql の postgres、team_blue7 の blue7)は伏せない。
  for (const v of seen) {
    for (let at = line.indexOf(v); at >= 0; at = line.indexOf(v, at + 1)) {
      const before = at > 0 && ALNUM.test(v[0]) && ALNUM.test(line[at - 1]);
      const behind = ALNUM.test(v[v.length - 1]) && ALNUM.test(line[at + v.length] ?? '');
      if (!before && !behind) add(at, at + v.length, true);
    }
  }
  const lits = literals(line);
  if (!code) {
    const env = ENV_LINE.exec(line);
    if (env && env[2] !== '') {
      const s = env[1].length;
      // 引用符で囲んだ値は、引用符を残して中身だけを伏せるため
      const q = /^(["'])(.*)\1$/.exec(env[2]);
      if (q) add(s + 1, s + 1 + q[2].length); else add(s, s + env[2].length);
    }
    // md の ` の中のような、行の途中の .env の形(`E2E_USER_ADMIN_PASSWORD=…`)。
    for (const m of line.matchAll(ENV_ANY)) {
      const at = m.index + m[0].length;
      const lit = lits.find((l) => l.s === at);
      if (lit) add(lit.is, lit.ie);
      // ` で囲んだ字の閉じる ` と、表の縦棒を伏せないため
      else { const w = /^[^\s`|]+/.exec(line.slice(at)); if (w) add(at, at + w[0].length); }
    }
  }
  // 名前と同じ字のパスワード(postgres:postgres@)は、同じ行に名前の字が残るので、2 周目で広げない(postgres の語を持つほかの行を読めるようにするため)。
  for (const m of line.matchAll(URL_CRED)) { const s = m.index + m[0].length - 1 - m[2].length; add(s, s + m[2].length, false, m[1] === m[2]); }
  if (stdin) {
    for (const m of line.matchAll(STDIN_SHAPE)) add(m.index, m.index + m[0].length);
    for (const m of line.matchAll(STDIN_LABEL)) {
      const at = m.index + m[0].length;
      const lit = lits.find((l) => l.s === at);
      if (lit) add(lit.is, lit.ie);
      // 表の形の出力の、欄の値だけを伏せるため
      else { const w = /^[^\s│|"'`]+/.exec(line.slice(at)); if (w) add(at, at + w[0].length); }
    }
  }
  for (const c of cells) if (!c.skip) add(c.s, c.e, false, Boolean(c.local));
  for (const m of line.matchAll(CALL_HASH)) {
    const { inside, comma } = argsOf(line, m.index + m[0].length - 1, lits);
    const first = inside[0];
    if (first && (comma < 0 || first.s < comma)) add(first.is, first.ie);
  }
  if (HAS_KEY.test(line)) {
    for (const m of line.matchAll(CALL_FILL)) {
      const { inside } = argsOf(line, m.index + m[0].length - 1, lits);
      const last = inside[inside.length - 1];
      if (last) add(last.is, last.ie);
    }
  }
  // 1 行の INSERT INTO <表> (<列>...) VALUES (<値>...) は、パスワードの語を持つ列と同じ位置の値を伏せ、列の並びの中の語で、次の文字列(ID の値など)を伏せない
  const colLists = cells.filter((c) => c.skip);
  for (const ins of line.matchAll(INSERT)) {
    // 列の名前を囲む引用符と角括弧を除き、名前だけでパスワードの列かを見分けるため
    const cols = ins[1].split(',').map((c) => c.trim().replace(/[`"[\]]/g, ''));
    const pwIdx = cols.map((c, k) => (HAS_KEY.test(c) ? k : -1)).filter((k) => k >= 0);
    colLists.push({ s: ins.index, e: ins.index + ins[0].length });
    if (pwIdx.length === 0) continue;
    for (const tuple of tuplesAfter(line, ins.index + ins[0].length, lits)) {
      for (const k of pwIdx) {
        const item = tuple[k];
        const lit = item && lits.find((l) => l.s === item.s && l.e === item.e);
        if (lit) add(lit.is, lit.ie, true);
      }
    }
  }
  for (const m of line.matchAll(KEY)) {
    if (spans.some((x) => x.s <= m.index && m.index < x.e)) continue;
    if (colLists.some((x) => x.s <= m.index && m.index < x.e)) continue;
    const end = m.index + m[0].length;
    const own = lits.find((l) => l.is <= m.index && end <= l.ie);
    const after = own ? own.e : end;
    // パスワードの語を持つ式と文字列を比べる式(右側は := も)。比べる相手が文字列でないときと、空の文字列と、エラーの文言は伏せず、記号も伏せない。
    // 語だけの文字列(row['password'])は式の一部とし、md の ` で囲んだ式のような長い文字列は、その中の式として読む。
    const key = own && new RegExp(`^\\W*${WORD}\\W*$`, 'i').test(line.slice(own.is, own.ie)) ? own : null;
    const exprEnd = key ? key.e : end;
    const right = CMP_RIGHT.exec(line.slice(exprEnd));
    const left = right ? null : CMP_LEFT.exec(line.slice(0, key ? key.s : m.index));
    if (right || left) {
      // 文字列は、md の ` の中の引用符も読むため、LIT とは別に、引用符の組で読む
      let is = -1;
      let ie = -1;
      if (right) {
        const at = exprEnd + right[0].length;
        // 記号の直後の引用符の組の中の字を、逃がした引用符を含めて値として取るため
        const q = /^(["'`])((?:(?!\1)[^\\]|\\.)*)\1/.exec(line.slice(at));
        if (q) { is = at + 1; ie = is + q[2].length; }
      // 記号の直前が引用符のときだけ、左側の値を引用符の組として読むため
      } else if (/["'`]/.test(line[left.index - 1] ?? '')) {
        const open = line.lastIndexOf(line[left.index - 1], left.index - 2);
        if (open >= 0) { is = open + 1; ie = left.index - 1; }
      }
      const v = is >= 0 ? line.slice(is, ie) : '';
      // 誤りの行の空白を持つ文字列は、値でなく表示の文なので、伏せる値から除くため
      if (v !== '' && !(ERROR_LINE.test(line) && /\s/.test(v))) add(is, ie);
      continue;
    }
    // 「パスワードの欄に入れる値: …」のように、語のあとの 15 字までに区切りがある形も値として見つけるため
    const sep = /^(["'`]?)([^:：=「」『』"'`|\n。]{0,15}?)\s*([:：=]|は|\bis\b)\s*/i.exec(line.slice(after));
    // 区切りが「は」か is のときは、説明の文を伏せないように値の形を分けるため
    const soft = sep && (sep[3] === 'は' || /^is$/i.test(sep[3]));
    // 語が文字列の中にあるときと、コードのファイルでは、語と区切りの字の間に、ほかの字を置かない(className= のようなほかの名前の値を伏せないため)。
    if (sep && !(own && sep[1]) && !((own || code) && sep[2].trim() !== '')) {
      const vs = after + sep[0].length;
      const lit = lits.find((l) => l.s === vs);
      if (lit) { if (!shown(line, lit)) add(lit.is, lit.ie); continue; }
      // コードのファイルの、JSX と HTML の要素の中身(> と < の間)の「PW: <値>」「パスワード: <値>」。{…} の式と、次の要素は伏せない。
      if (code && !soft && inText(line, m.index)) {
        // {…} の式と次の要素を伏せないため
        const word = /^[^\s<>{}]+/.exec(line.slice(vs));
        if (word) { add(vs, vs + word[0].length); continue; }
      }
      if (!code) {
        // 「は」と is のあとは英数字と記号の 3 字以上の字だけを、「:」「=」のあとは区切りの字までを取り、文の続きを値として伏せないため
        const word = soft ? /^[!-~]{3,}/.exec(line.slice(vs).replace(/\|[\s\S]*$/, '')) : /^[^\s、。，,;|)）」』`]+/.exec(line.slice(vs));
        // 語を持つ値(type=password、id=login-password)と、「は」のあとの数字も記号も持たない英語の語と、関数の呼び出しの「(」を持つ字は、値でないので伏せない。
        if (word && !keyName(word[0]) && (!soft || (/[0-9!-/:-@[-`{-~]/.test(word[0]) && !word[0].includes('(')))) { add(vs, vs + word[0].length); continue; }
      }
      if (!soft) continue;
    }
    const next = lits.find((l) => l.s >= after && l.s - after <= 40 && !line.slice(after, l.s).includes('。'));
    // コードのファイルと ` の中では、語が文字列の中にあるとき(ラベル、セレクタ、属性の値、名前)は、ほかの文字列を値と見なさない。
    if (own && (code || line[own.s] === '`')) continue;
    // 空白を持つ字は、文言かラベルなので伏せない。画面に出る文言(「…」と出る)も伏せない。
    const nv = next ? line.slice(next.is, next.ie) : '';
    // 文言とラベルを伏せず、値だけを伏せるため
    if (next && !labelLike(nv) && !/\s/.test(nv) && !PLAIN.test(nv) && !shown(line, next)) add(next.is, next.ie);
  }
  // 後ろから置き換えられるように、範囲を位置の順に並べるため
  return spans.sort((a, b) => a.s - b.s);
}

// md の表の行を、セルの位置に分ける(\ で逃がした | と、` の中の | では分けない)。
function cellsOf(line) {
  // | で始まり | で終わる行だけを、md の表の行として読むため
  if (!/^\s*\|.*\|\s*$/.test(line)) return null;
  const out = [];
  let start = line.indexOf('|') + 1;
  let tick = false;
  for (let i = start; i < line.length; i += 1) {
    if (line[i] === '`') tick = !tick;
    else if (line[i] === '|' && line[i - 1] !== '\\' && !tick) { out.push({ s: start, e: i }); start = i + 1; }
  }
  return out.map(({ s, e }) => {
    const raw = line.slice(s, e);
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    return { s: s + lead, e: s + lead + text.length, text };
  });
}

// 表の行ごとに、伏せるセルの位置を決める(列の名前が語を持つ列のセルと、語だけのセルの右のセル)。コードの囲みの中の行は、表として読まない。
function tableCells(lines, code) {
  const out = lines.map(() => []);
  if (code) return out;
  let header = null;
  let fence = false;
  // - が 2 つ以上の区切りの行を、表の見出しの下の行として見分けるため
  const sepRow = (cells) => cells && cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.text));
  // セルの語を、太字の記号と ` を外した字で見分けるため
  const bare = (t) => t.replace(/[*`]/g, '').trim();
  for (let i = 0; i < lines.length; i += 1) {
    // コードの囲みの中の字を、表として読まないため
    if (/^\s*(?:```|~~~)/.test(lines[i])) { fence = !fence; header = null; continue; }
    const cells = fence ? null : cellsOf(lines[i]);
    if (!cells) { header = null; continue; }
    if (sepRow(cellsOf(lines[i + 1] ?? ''))) { header = cells.map((c) => HAS_KEY.test(c.text)); continue; }
    if (sepRow(cells)) continue;
    cells.forEach((c, k) => {
      if (header?.[k] && c.text !== '') out[i].push(c);
      const t = bare(c.text);
      const v = cells[k + 1] ? bare(cells[k + 1].text) : '';
      // 前後 6 字までの字と語だけのセルを語のセルとし、その右の値のセルを伏せるため
      if (/^\S{0,6}(パスワード|暗証番号|password|passwd|pwd|pw)\S{0,6}$/i.test(t) && !/[:：=「」"']/.test(t) && v !== '' && !/\s/.test(v) && !PLAIN.test(v)) out[i].push(cells[k + 1]);
    });
  }
  return out;
}

// ---- SQL の INSERT を、行でなく文ごとに読む(行をまたぐ形、1 行に 2 つの文、コメント、'' を持つ値も、同じ決まりで伏せるため) ----

// 制約や索引の定義を列に数えて、列の位置がずれるのを防ぐための、CREATE TABLE の列でない定義の頭の語
const NOT_COLUMN = /^(primary|foreign|unique|constraint|check|key|index)$/i;
// パスワードの列の値だけを伏せるために見分ける、列の名前(password、passwd、pass_word、passphrase、pwd、_pw、pass と、それを語に持つ名前)。SQL の列の名前だけに使う
const PW_COLUMN = /password|passwd|pass_?word|passphrase|pwd|(^|_)pw(_|$)|(^|_)pass(_|$)/i;
// 列の並びも表の定義もない INSERT では、どの値がパスワードかが分からないため、ログインする人の表と見なして値をすべて伏せる、表の名前の語
const USER_TABLE = /user|account|member|staff|login|operator|employee|admin|customer|person|people|auth/i;
// 表の名前を、スキーマを除いた小文字の名前にする(public.users と users を同じ表として扱うため)
const tableName = (s) => String(s).split('.').pop().toLowerCase();
const isWord = (t, re) => Boolean(t && t.t === 'word' && re.test(t.v));

// 全文を、SQL の語、文字列、かっこと , と ; と = に分ける。コメント(-- と /* */)は飛ばす。
// 文字列は '' の逃がしと、\' の逃がし(MySQL。\' のあとが区切りの字(, ) ; 空白)か終わりのときは、\ を字として読み、' で閉じる。PostgreSQL の 'C:\' を読むため)と、
// E'…' と N'…' の前置きと、$$ と $<名前>$ の囲みを扱う。文字列の字の範囲は、s + qs から e - qe とする
function sqlTokens(text) {
  const out = [];
  let i = 0;
  const quoted = (start, qs) => {
    let j = start + qs;
    while (j < text.length) {
      if (text[j] === '\\') {
        if (text[j + 1] === '\\') { j += 2; continue; }
        // \' のあとが区切りの字のときは、\ を字として読み、' で文字列を閉じるため
        if (text[j + 1] === "'" && j + 2 < text.length && !/[,);\s]/.test(text[j + 2])) { j += 2; continue; }
        j += 1;
        continue;
      }
      if (text[j] === "'") { if (text[j + 1] === "'") { j += 2; continue; } break; }
      j += 1;
    }
    return { t: 'str', s: start, e: Math.min(j + 1, text.length), qs, qe: 1 };
  };
  while (i < text.length) {
    const c = text[i];
    // 語の間の空白を飛ばすため
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '-' && text[i + 1] === '-') { const n = text.indexOf('\n', i); i = n < 0 ? text.length : n; continue; }
    if (c === '/' && text[i + 1] === '*') { const n = text.indexOf('*/', i + 2); i = n < 0 ? text.length : n + 2; continue; }
    if (c === "'") { const tok = quoted(i, 1); out.push(tok); i = tok.e; continue; }
    // E'…' や N'…' の前置きの字が、前の語の一部でないときだけ、文字列の始まりとして読むため
    if (/[EeNnBbXx]/.test(c) && text[i + 1] === "'" && !/[A-Za-z0-9_]/.test(text[i - 1] || '')) { const tok = quoted(i, 2); out.push(tok); i = tok.e; continue; }
    // $$ か $<名前>$ の囲みの始まりを見つけ、同じ字の囲みまでを 1 つの文字列として読むため
    const dollar = /^\$([A-Za-z_]*)\$/.exec(text.slice(i, i + 40));
    if (dollar) {
      const close = text.indexOf(dollar[0], i + dollar[0].length);
      const e = close < 0 ? text.length : close + dollar[0].length;
      out.push({ t: 'str', s: i, e, qs: dollar[0].length, qe: dollar[0].length });
      i = e;
      continue;
    }
    if (c === '"' || c === '`' || c === '[') {
      const close = text.indexOf(c === '[' ? ']' : c, i + 1);
      const e = close < 0 ? text.length : close + 1;
      out.push({ t: 'word', v: text.slice(i + 1, e - 1), s: i, e });
      i = e;
      continue;
    }
    // 英数字と _ と $ が続く範囲を、SQL の 1 つの語として読むため
    const w = /^[A-Za-z0-9_$]+/.exec(text.slice(i, i + 200));
    if (w) { out.push({ t: 'word', v: w[0], s: i, e: i + w[0].length }); i += w[0].length; continue; }
    out.push({ t: c, s: i, e: i + 1 });
    i += 1;
  }
  return out;
}

// 語の並び(<スキーマ>.<表> のように . でつないだもの)を 1 つの名前として読み、名前と次の位置を返す
function readName(tk, k) {
  if (!tk[k] || tk[k].t !== 'word') return null;
  let name = tk[k].v;
  let j = k + 1;
  while (tk[j] && tk[j].t === '.' && tk[j + 1] && tk[j + 1].t === 'word') { name = tk[j + 1].v; j += 2; }
  return { name, next: j };
}

// かっこの中を、深さ 1 の , で分けた項目(トークンの並び)の配列と、閉じかっこの次の位置を返す
function readGroup(tk, k) {
  const items = [[]];
  let depth = 0;
  let j = k;
  for (; j < tk.length; j += 1) {
    const t = tk[j].t;
    if (t === '(') { depth += 1; if (depth === 1) continue; }
    else if (t === ')') { depth -= 1; if (depth === 0) return { items, next: j + 1, s: tk[k].s, e: tk[j].e }; }
    else if (t === ',' && depth === 1) { items.push([]); continue; }
    else if (t === ';' && depth <= 1) break;
    items[items.length - 1].push(tk[j]);
  }
  return { items, next: j, s: tk[k].s, e: tk[Math.min(j, tk.length - 1)]?.e ?? tk[k].e };
}

// 全文の CREATE TABLE から、表の名前(スキーマを除いた小文字)ごとの列の名前の並びを返す(列の並びを持たない INSERT の、パスワードの列の位置を決めるため)
export function tablesOf(text) {
  const tk = sqlTokens(String(text));
  const out = new Map();
  for (let k = 0; k < tk.length; k += 1) {
    // CREATE の語から始まる文だけを、表の定義の候補として読むため
    if (!isWord(tk[k], /^create$/i)) continue;
    let j = k + 1;
    // CREATE と TABLE の間の TEMPORARY か TEMP を飛ばすため
    if (isWord(tk[j], /^(temporary|temp)$/i)) j += 1;
    // CREATE INDEX のような、表でない定義を除くため
    if (!isWord(tk[j], /^table$/i)) continue;
    j += 1;
    // IF NOT EXISTS の 3 語を飛ばして、表の名前まで進むため
    if (isWord(tk[j], /^if$/i)) j += 3;
    const n = readName(tk, j);
    if (!n || !tk[n.next] || tk[n.next].t !== '(') continue;
    const g = readGroup(tk, n.next);
    const cols = g.items.map((it) => (it[0] && it[0].t === 'word' ? it[0].v : '')).filter((h) => h && !NOT_COLUMN.test(h)).map((h) => h.toLowerCase());
    out.set(tableName(n.name), cols);
  }
  return out;
}

// pg_dump の COPY <表> (<列>...) FROM stdin; のあとの、タブで区切ったデータの行(\. の行まで)の、パスワードの列の値の範囲を返し、データの行を空白に置き換えた全文を返す
// (データの行を SQL として読まないため。値の \N は値がないことを表すので伏せない)
function copyMasks(text) {
  const masks = [];
  const lines = text.split('\n');
  let at = 0;
  let idx = null;
  const blank = [];
  for (const line of lines) {
    if (idx !== null) {
      // COPY のデータの終わりの行(\.)を見つけるため
      if (/^\\\.\s*$/.test(line)) idx = null;
      else {
        let pos = 0;
        line.split('\t').forEach((f, k) => { if (idx.includes(k) && f !== '\\N' && f !== '') masks.push({ s: at + pos, e: at + pos + f.length, local: false }); pos += f.length + 1; });
        blank.push([at, at + line.length]);
      }
    } else {
      // COPY <表> (<列>...) FROM stdin の行から、列の並びを取るため
      const m = /^\s*copy\s+[\w."]+\s*\(([^)]*)\)\s+from\s+stdin\b/i.exec(line);
      // 列の名前を囲む引用符を除き、パスワードの列の位置を決めるため
      if (m) idx = m[1].split(',').map((c, k) => (PW_COLUMN.test(c.replace(/["`]/g, '').trim()) ? k : -1)).filter((k) => k >= 0);
    }
    at += line.length + 1;
  }
  let out = text;
  for (const [s, e] of blank) out = out.slice(0, s) + ' '.repeat(e - s) + out.slice(e);
  return { masks, text: out };
}

// 全文の SQL の文ごとに、パスワードの値の範囲(伏せる範囲)と、INSERT の文の範囲(パスワードの語の決まりで、ほかの文字列を伏せない範囲)を返す。範囲は全文の中の位置
// - INSERT と REPLACE(INTO なし、IGNORE、AS <別名>、OVERRIDING … VALUE、VALUES と VALUE、ROW(…)、SELECT と UNION ALL SELECT を含む): パスワードの列と同じ位置の項目の文字列を伏せる。
//   列の並びがないときは、tables(CREATE TABLE の列の並び)で列の位置を決める。表の定義もなく、表の名前がログインする人の表のときは、パスワードの列を決められないので、
//   その文の文字列の値をすべて伏せ、その場だけの伏せ方にする(ID も伏せるが、ほかのファイルの同じ字には広げない)。表の名前がログインする人の表でないときは伏せない
// - <パスワードの列> = <値>(UPDATE の SET、ON CONFLICT DO UPDATE SET、WHERE): 値の文字列を伏せる
// - pg_dump の COPY: パスワードの列のデータを伏せる
export function sqlMasks(text, tables = new Map()) {
  const copy = copyMasks(String(text));
  const tk = sqlTokens(copy.text);
  const masks = [...copy.masks];
  const skips = [];
  const strIn = (items, local) => { for (const t of items) if (t.t === 'str') masks.push({ s: t.s + t.qs, e: t.e - t.qe, local }); };
  for (let k = 0; k < tk.length; k += 1) {
    // <パスワードの列> = <値>: , ; ) か、次の語の区切り(WHERE、RETURNING、FROM)までの文字列を伏せる(INSERT の ON CONFLICT … SET の中も見るため、INSERT とは別に全文を見る)
    if (tk[k].t === 'word' && PW_COLUMN.test(tk[k].v) && tk[k + 1] && tk[k + 1].t === '=' && !(tk[k + 2] && tk[k + 2].t === '=')) {
      const items = [];
      let depth = 0;
      for (let j = k + 2; j < tk.length; j += 1) {
        const t = tk[j];
        // 値の式が終わる語で止め、次の句や次の条件の文字列を、パスワードの値に含めないため
        if (depth === 0 && (t.t === ',' || t.t === ';' || t.t === ')' || isWord(t, /^(where|returning|from|and|or|set|on)$/i))) break;
        if (t.t === '(') depth += 1;
        if (t.t === ')') depth -= 1;
        items.push(t);
      }
      strIn(items, false);
    }
  }
  for (let k = 0; k < tk.length; k += 1) {
    // INSERT か REPLACE で始まる文だけを読むため
    if (!isWord(tk[k], /^(insert|replace)$/i)) continue;
    const start = tk[k].s;
    let j = k + 1;
    // 表の名前の前に置ける語を飛ばすため
    while (isWord(tk[j], /^(ignore|low_priority|delayed|high_priority|into)$/i)) j += 1;
    const n = readName(tk, j);
    if (!n) continue;
    j = n.next;
    // AS <別名> の 2 語を飛ばして、列の並びまで進むため
    if (isWord(tk[j], /^as$/i)) j += 2;
    let cols = null;
    if (tk[j] && tk[j].t === '(') {
      const g = readGroup(tk, j);
      cols = g.items.map((it) => (it[0] && it[0].t === 'word' ? it[0].v : ''));
      j = g.next;
    }
    // OVERRIDING SYSTEM VALUE か OVERRIDING USER VALUE の 3 語を飛ばすため
    if (isWord(tk[j], /^overriding$/i)) j += 3;
    if (!cols) cols = tables.get(tableName(n.name)) || null;
    let idx;
    let local = false;
    if (cols) idx = cols.map((c, i) => (PW_COLUMN.test(c) ? i : -1)).filter((i) => i >= 0);
    else if (USER_TABLE.test(tableName(n.name))) { idx = 'all'; local = true; } else idx = [];
    // パスワードの列の項目は、項目の中のすべての文字列を伏せる('Pw' || 'x' と crypt('Pw', …) のため)
    const mark = (items) => { for (const i of idx === 'all' ? items.map((_, x) => x) : idx) if (items[i]) strIn(items[i], local); };
    // VALUES と VALUE(MySQL)のどちらでも、値の組の始まりとして読むため
    if (isWord(tk[j], /^values?$/i)) {
      j += 1;
      for (;;) {
        // MySQL の ROW(...) の ROW を飛ばして、かっこの中を値の組として読むため
        if (isWord(tk[j], /^row$/i)) j += 1;
        if (!tk[j] || tk[j].t !== '(') break;
        const g = readGroup(tk, j);
        mark(g.items);
        j = g.next;
        if (tk[j] && tk[j].t === ',') j += 1; else break;
      }
    // 値を SELECT の項目で渡す INSERT を見分けるため
    } else if (isWord(tk[j], /^select$/i)) {
      // INSERT ... SELECT <値>, <値> は、FROM か WHERE か ; までの項目を、値の組として読む。UNION [ALL] SELECT のあとも、同じく読む
      while (isWord(tk[j], /^select$/i)) {
        const items = [[]];
        let depth = 0;
        for (j += 1; j < tk.length; j += 1) {
          const t = tk[j];
          // SELECT の項目の並びの終わりを決めるため
          if (t.t === ';' || (depth === 0 && isWord(t, /^(from|union|where)$/i))) break;
          if (t.t === '(') depth += 1;
          if (t.t === ')') depth -= 1;
          if (t.t === ',' && depth === 0) { items.push([]); continue; }
          items[items.length - 1].push(t);
        }
        mark(items);
        // UNION か UNION ALL の後ろの SELECT も、値の組として読み続けるため
        if (isWord(tk[j], /^union$/i)) { j += 1; if (isWord(tk[j], /^all$/i)) j += 1; } else break;
      }
    }
    // ON CONFLICT … SET password = … と RETURNING のあとも、; までを同じ文とする
    while (tk[j] && tk[j].t !== ';') j += 1;
    skips.push({ s: start, e: tk[j] ? tk[j].e : copy.text.length });
    k = Math.max(k, j - 1);
  }
  return { masks, skips };
}

// 全文の中の範囲を、行ごとの範囲({ s, e }、行の中の位置)に分ける。範囲の始まりの行を、行の始まりの位置の二分探索で決める
function perLine(lines, ranges, extra) {
  const out = lines.map(() => []);
  const starts = [];
  let at = 0;
  for (const l of lines) { starts.push(at); at += l.length + 1; }
  const lineOf = (pos) => { let lo = 0; let hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; };
  for (const r of ranges) {
    for (let i = lineOf(r.s); i < lines.length && starts[i] <= r.e; i += 1) {
      const ls = starts[i];
      const le = ls + lines[i].length;
      const s = Math.max(r.s, ls);
      const e = Math.min(r.e, le);
      if (s < e) out[i].push({ s: s - ls, e: e - ls, ...extra(r) });
    }
  }
  return out;
}

// 表の行のセルと、SQL の伏せる範囲と、INSERT の文の範囲を、行ごとに合わせる。表の定義は、この全文と、ほかのファイルから渡された tables の両方から取る。コードのファイルは、SQL として読まない
function cellsWithSql(lines, code, tables) {
  const table = tableCells(lines, code);
  if (code) return table;
  const text = lines.join('\n');
  const { masks, skips } = sqlMasks(text, new Map([...tables, ...tablesOf(text)]));
  const m = perLine(lines, masks, (r) => ({ local: r.local }));
  const k = perLine(lines, skips, () => ({ skip: true }));
  return table.map((c, i) => [...c, ...m[i], ...k[i]]);
}

// 前の範囲の位置がずれないように、後ろの範囲から置き換えるため
const replace = (line, spans) => [...spans].reverse().reduce((t, sp) => t.slice(0, sp.s) + MASK + t.slice(sp.e), line);

// 1 行(か 1 つの文)を、表の決まりを使わずに伏せる。ほかのスクリプトとテストが、1 行を伏せるために使う。
export function maskText(s, { code = false, known = [], seen = [], stdin = false } = {}) {
  const line = String(s);
  return replace(line, spansOf(line, { code, known, seen, stdin }));
}

// 2 周目で伏せる値か(4 字以上で、伏せた字を含まず、型と属性の語でも、_ でつないだ名前(E2E_USER_ADMIN_PASSWORD、lower_upper_letters_digits)でも、. でつないだ名前(process.env.X)でもない)。
const NAME_LIKE = /^(?:[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|[a-z][a-z0-9]*(?:_[a-z0-9]+)+|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)$/;
const spread = (v) => v.length >= 4 && !v.includes(MASK) && !PLAIN.test(v) && !NAME_LIKE.test(v);
// 短い値が長い値の一部を先に伏せないように、長い順に並べるため
const longFirst = (vs) => [...new Set(vs)].sort((a, b) => b.length - a.length);

// 全文の 1 周目で、字の形の決まりで伏せた値のうち、2 周目で伏せる値の配列を返す。main は、渡したすべての入力の値を集めて、maskLines の seen に渡す。
export function valuesOf(text, { code = false, known = [], stdin = false, tables = new Map() } = {}) {
  // 改行が CRLF の入力も同じ行に分けるため
  const lines = String(text).split(/\r?\n/);
  const cells = cellsWithSql(lines, code, tables);
  const out = new Set();
  lines.forEach((line, i) => { for (const sp of spansOf(line, { code, cells: cells[i], known, stdin })) if (!sp.local && spread(sp.v) && !known.includes(sp.v)) out.add(sp.v); });
  return [...out];
}

// 全文を行ごとに伏せる。返り値は、伏せたあとの行の配列と、伏せた行の番号(1 から)の配列と、行の番号ごとの伏せた値の配列。
// 2 周目として、この全文の 1 周目で伏せた値と seen の値を、どの行でも伏せる。
export function maskLines(text, { code = false, known = [], seen = [], stdin = false, tables = new Map() } = {}) {
  // 改行が CRLF の入力も同じ行に分けるため
  const lines = String(text).split(/\r?\n/);
  // 末尾の改行のあとの空の行は、行に数えない。
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const cells = cellsWithSql(lines, code, tables);
  const again = longFirst([...seen, ...valuesOf(lines.join('\n'), { code, known, stdin, tables })]).filter((v) => !known.includes(v));
  const out = [];
  const masked = [];
  const values = new Map();
  lines.forEach((line, i) => {
    const spans = spansOf(line, { code, cells: cells[i], known, seen: again, stdin });
    out.push(replace(line, spans));
    if (spans.length > 0) { masked.push(i + 1); values.set(i + 1, [...new Set(spans.map((sp) => sp.v))]); }
  });
  return { lines: out, masked, values };
}

// --out のときの、分けたファイル 1 つの大きさ(UTF-8 のバイト)と行の数の上限。ファイルを読むツールが 1 回で最後の行まで返せる大きさに収めるため
export const PART_BYTES = 40 * 1024;
export const PART_LINES = 1000;
// --out のときの、分けたファイルの名前の頭
export const PART_PREFIX = '伏せて読んだ中身-';

// 出す行の配列を、1 つ PART_BYTES 以下で PART_LINES 行以下の部分の配列に分ける。行は途中で切らず、1 行で上限の半分(20 KB)を超える行だけを字の境目で切る。
// 2 つ目からの部分は、前の部分の最後の見出し「==> <ファイル> <==」を、「(続き)」を付けて頭に置く(どのファイルの行かを、部分ごとに読めるようにするため)。「伏せた行:」の行のあとは、見出しを置かない(まとめの行を、最後のファイルの行と読み違えないため)
// 切った 1 行の 2 つ目からの断片は、頭に「(<ファイル> の <行の番号> 行目の続き)」か、行の番号のない行では「(<元の行の頭の 20 字> の続き)」を付ける(どの行の続きかを読めるようにするため)
export function splitParts(lines, maxBytes = PART_BYTES, maxLines = PART_LINES) {
  const bytes = (s) => Buffer.byteLength(s, 'utf8') + 1;
  const half = maxBytes / 2;
  const pieces = [];
  let heading = null;
  for (const line of lines) {
    // 「==> <ファイル> <==」の見出しの行を覚え、分けた断片にファイルの名前を付けるため
    if (/^==> .* <==$/.test(line)) heading = line;
    else if (line.startsWith('伏せた行: ')) heading = null;
    if (bytes(line) <= half) { pieces.push({ text: line, heading }); continue; }
    // 切った 1 行の後半だけを読んでも元の行が分かるように、断片の頭に付ける字(行の番号の行は「<見出し> の <番号> 行目」、ほかは元の行の頭の 20 字)
    const num = /^\s*(\d+)\t/.exec(line);
    const mark = num && heading ? `(${heading.slice(4, -4)} の ${num[1]} 行目の続き)` : `(${[...line].slice(0, 20).join('')} の続き)`;
    let cur = '';
    for (const ch of line) {
      if (bytes(cur + ch) > half - bytes(mark)) { pieces.push({ text: cur, heading }); cur = mark; }
      cur += ch;
    }
    pieces.push({ text: cur, heading });
  }
  const parts = [];
  let part = [];
  let size = 0;
  for (const { text: p, heading: h } of pieces) {
    if (part.length > 0 && (size + bytes(p) > maxBytes || part.length + 1 > maxLines)) {
      parts.push(part);
      part = [];
      size = 0;
      if (h && !p.startsWith('==> ')) { const c = `${h}(続き)`; part.push(c); size += bytes(c); }
    }
    part.push(p);
    size += bytes(p);
  }
  if (part.length > 0) parts.push(part);
  return parts;
}

function main(args) {
  const stop = (m, fix, code = 2) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); console.error(止まる文(`呼び出しの誤り(${m})。`, `${fix}。`)); process.exit(code); };
  let range = null;
  let grep = null;
  let secretsDir = '';
  let stdin = false;
  let run = null;
  let outDir = '';
  const files = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--lines') {
      // --lines の値を <開始>-<終わり> の 2 つの数で読むため
      const m = /^(\d+)-(\d+)$/.exec(args[i + 1] ?? '');
      if (!m) stop('--lines の値が <開始>-<終わり> の形でない', '--lines 1-300 のように、開始の行と終わりの行を - でつないで渡し直す');
      range = [Number(m[1]), Number(m[2])];
      i += 1;
    } else if (args[i] === '--grep') {
      if (!args[i + 1]) stop('--grep のあとに正規表現がない', '--grep のすぐあとに正規表現を 1 つ渡し直す');
      // --grep の字を、大文字と小文字を区別しない正規表現として読むため
      try { grep = new RegExp(args[i + 1], 'i'); } catch { stop('--grep の正規表現が読めない', '括弧と逆斜線を閉じた正規表現に直して渡し直す'); }
      i += 1;
    } else if (args[i] === '--secrets') {
      if (!args[i + 1]) stop('--secrets のあとに e2e のフォルダがない', '--secrets のすぐあとに e2e のフォルダのパスを渡し直す');
      secretsDir = args[i + 1];
      i += 1;
    } else if (args[i] === '--out') {
      if (!args[i + 1]) stop('--out のあとに書くフォルダがない', '--out のすぐあとに、分けたファイルを書くフォルダのパスを渡し直す');
      outDir = args[i + 1];
      i += 1;
    } else if (args[i] === '--run') {
      if (!args[i + 1]) stop('--run のあとにコマンドがない', '--run のすぐあとに、実行するコマンドとその引数を渡し直す');
      run = args.slice(i + 1);
      break;
    } else if (args[i] === '--stdin') stdin = true;
    else files.push(args[i]);
  }
  if (run && (files.length > 0 || stdin)) stop('--run を、ファイルか --stdin と一緒に渡した', '--run を使うときは、ファイルと --stdin を除き、--run を最後の選択肢にして実行し直す');
  if (files.length === 0 && !stdin && !run) stop('読むファイルが渡されていない', 'node read-masked.mjs [--secrets <e2e のフォルダ>] [--lines <開始>-<終わり>] [--grep <正規表現>] [--out <書くフォルダ>] ([--stdin] <ファイル>... | --run <コマンド> [<引数>...]) の形で、ファイルを 1 つ以上か、--run のコマンドを渡して実行し直す');
  if (outDir && (!fs.existsSync(outDir) || !fs.statSync(outDir).isDirectory())) stop('--out のフォルダがない', '--out に、今あるフォルダのパスを渡し直す');
  // --out のときは、標準出力に出す行を集めて、最後に分けたファイルに書く
  const emitted = [];
  const emit = (line) => { if (outDir) emitted.push(line); else console.log(line); };
  // 読んではいけないファイルかと、止まる文と終了コードは、まとめ.sql/渡すファイルの確かめ.sql が決める
  const given = files.map((f) => ({ 段: path.resolve(f).split(path.sep), 名前: path.basename(f) }));
  const [refused] = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/渡すファイルの確かめ.sql', import.meta.url)), inputs: { 渡すファイル: { 中身: given } } }).問題;
  if (refused) stop(refused.理由, refused.直し方, refused.終了);
  // secrets の 2 つのファイル(ないファイルは飛ばす)の _ID と _PASSWORD の 4 字以上の値を、長い順に集める。値は出さない。
  let known = [];
  if (secretsDir) {
    for (const name of ['users.env', 'generated.env']) {
      const p = path.join(secretsDir, 'secrets', name);
      if (!fs.existsSync(p)) continue;
      let t;
      try { t = fs.readFileSync(p, 'utf8'); } catch (e) { stop(`secrets のファイルを読めない: ${p}(${e.code ?? 'エラー'})`, '--secrets に渡した e2e のフォルダのパスと、secrets/ の読み取りの権限を直して実行し直す。EPERM のときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する'); }
      // 追加した利用者の ID は、利用者の名前(<名前> を英小文字にし _ を - にした字)と同じ字になるので、名前と同じ ID は伏せない。
      const sameAsName = (k, v) => /_ID$/.test(k) && v === k.slice(9, -3).toLowerCase().replaceAll('_', '-');
      // E2E_USER_<名前>_ID と _PASSWORD の、4 字以上の値だけを伏せる値に集めるため
      known.push(...Object.entries(util.parseEnv(t)).filter(([k, v]) => /^E2E_USER_[A-Za-z0-9_]+_(ID|PASSWORD)$/.test(k) && v.length >= 4 && !sameAsName(k, v)).map(([, v]) => v));
    }
    // 短い値が長い値の一部を先に伏せないように、長い順に並べるため
    known = [...new Set(known)].sort((a, b) => b.length - a.length);
  }
  const ids = new Map();
  const idOf = (v) => { if (!ids.has(v)) ids.set(v, ids.size + 1); return ids.get(v); };
  // 先に、標準入力とすべてのファイルを読み、1 周目で伏せた値を、すべての入力から集める(2 周目は、ファイルをまたいで伏せる)。
  const inputs = [];
  if (stdin) inputs.push({ name: '<標準入力>', buf: fs.readFileSync(0), stdin: true });
  for (const file of files) {
    try { inputs.push({ name: file, buf: fs.readFileSync(file), code: CODE.test(file) }); } catch (e) { inputs.push({ name: file, error: e.code ?? e.message }); }
  }
  let runStatus = 0;
  if (run) {
    // 標準出力と標準エラーを出た順にまとめるため、同じ一時ファイルに 2 つを書かせ、読んだら消す。
    const tmpBase = process.env.TMPDIR || os.tmpdir();
    let tmpDir;
    try { tmpDir = fs.mkdtempSync(path.join(tmpBase, 'read-masked-')); } catch (e) { stop(`--run の出力を受ける一時フォルダを作れない: ${tmpBase}(${e.code ?? 'エラー'})`, '環境変数 TMPDIR に、書ける今あるフォルダのパスを入れて実行し直す'); }
    const out = path.join(tmpDir, 'out');
    const fd = fs.openSync(out, 'w');
    let r;
    try { r = spawnSync(run[0], run.slice(1), { stdio: ['ignore', fd, fd] }); } finally { fs.closeSync(fd); }
    const buf = fs.readFileSync(out);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (r.error) stop(`--run のコマンドを起こせない: ${run[0]}(${r.error.code ?? r.error.message})`, 'コマンドの名前とパスを直して実行し直す');
    runStatus = r.status ?? 1;
    inputs.push({ name: '<コマンドの出力>', buf, stdin: true });
  }
  const texts = inputs.filter((x) => x.buf && !x.buf.includes(0));
  // 列の並びを持たない INSERT のために、渡したすべてのファイルの CREATE TABLE の列の並びを集める(表の定義と seed が別のファイルのときも伏せるため)
  const tables = new Map(texts.filter((x) => !x.code && !x.stdin).flatMap((x) => [...tablesOf(x.buf.toString('utf8'))]));
  const seen = longFirst(texts.flatMap((x) => valuesOf(x.buf.toString('utf8'), { code: x.code, known, stdin: x.stdin, tables })));
  let unreadable = false;
  const summary = [];
  for (const { name: file, buf, error, code, stdin: fromStdin } of inputs) {
    if (error) { console.error(`読めない: ${file}(${error})。直し方: パスと読み取りの権限を直して実行し直す。EPERM か Operation not permitted のときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する`); unreadable = true; continue; }
    emit(`==> ${file} <==`);
    if (buf.includes(0)) { emit('読まない(バイナリのファイル)'); summary.push(`伏せた行: ${file}: なし`); continue; }
    const { lines, masked, values } = maskLines(buf.toString('utf8'), { code, known, seen, stdin: fromStdin, tables });
    lines.forEach((text, i) => {
      const n = i + 1;
      if (range && (n < range[0] || n > range[1])) return;
      if (grep && !grep.test(text)) return;
      emit(`${String(n).padStart(6)}\t${text}`);
    });
    const marks = masked.map((n) => `${n}(${values.get(n).map((v) => `値 ${idOf(v)}`).join('、')})`);
    summary.push(`伏せた行: ${file}: ${marks.length > 0 ? marks.join('、') : 'なし'}`);
  }
  for (const s of summary) emit(s);
  if (run && runStatus !== 0) emit(`コマンドの終了コード: ${runStatus}`);
  if (outDir) {
    // 分けたファイルに書き、標準出力には、書いたファイルのパスだけを出す(標準出力が大きくなり、1 回で読み切れなくなるのを防ぐため)
    // 前の回に同じフォルダへ書いた分けたファイルは、今の回のファイルと混ざらないように先に消す
    const written = [];
    try {
      for (const f of fs.readdirSync(outDir)) if (f.startsWith(PART_PREFIX) && f.endsWith('.txt')) fs.rmSync(path.join(outDir, f), { force: true });
      splitParts(emitted).forEach((part, i) => {
        const file = path.join(outDir, `${PART_PREFIX}${String(i + 1).padStart(3, '0')}.txt`);
        fs.writeFileSync(file, part.join('\n') + '\n');
        written.push(file);
      });
    } catch (e) { stop(`--out のフォルダに書けない: ${outDir}(${e.code ?? 'エラー'})`, '書ける今あるフォルダのパスを --out に渡し直す'); }
    // OS が違っても同じ形のパスを出すため、Windows の \ の区切りを / にそろえる
    for (const file of written) console.log(path.resolve(file).split(path.sep).join('/'));
  }
  if (unreadable) {
    console.error(止まる文('読むファイルを、パスワードの字を伏せて読めない(上の「読めない:」の行)。', '上の行が指すファイルのパスと読み取りの権限を確かめてから、もう一度実行する。'));
  }
  if (run && runStatus !== 0) process.exitCode = 5;
  else process.exitCode = unreadable ? 1 : 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる。実在しないパスのときは、import されたものとして扱う
if (直接か(import.meta.url)) main(process.argv.slice(2));
