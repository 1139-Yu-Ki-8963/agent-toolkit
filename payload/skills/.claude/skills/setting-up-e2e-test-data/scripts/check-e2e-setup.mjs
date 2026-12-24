#!/usr/bin/env node
// 目的: 準備の検査で実行する確かめ(pins、telemetry、schema、table、report、prep、crud、paths、teardown、link、undecided、accounts、needs、verified、proposals、urls、counts、secrets、passwords、tryfiles、info、parts)を、確かめの名前ごとに行う。秘密の値は出さない
// 引数: "<e2e のフォルダ>" <確かめの名前> [<確かめごとの引数>...]
// 読むもの: <e2e のフォルダ> の下の info/準備情報.json、cases/<工程>/ のファイル、lib/ のファイル、work/ の記録、secrets/ の 2 つのファイル(値は出さない)、テストケースの JSON
// 書くもの: なし(合格の行と注記を標準出力に、失敗の行と直し方を標準エラーに出す)
// 終了コード: 0 は合格。1 は不合格。2 は呼び出しの誤りか、読むファイルがない
// 確かめの名前: schema、table、report、prep、paths、link、undecided、accounts、needs、verified、proposals、urls、counts、secrets、passwords、pins、telemetry、tryfiles、crud、teardown、info、parts。
// accounts、needs、verified、urls、counts、passwords、paths、teardown、info は、引数の準備情報.json(info/準備情報.json。形は references/準備情報.schema.json)を読む。
// accounts、verified、secrets、passwords は、secrets/users.env と secrets/generated.env を check-users-env.mjs の readSecrets と inspectSecrets で読む(値は出さず、<名前>、呼び名、場所、数だけを出す)。
// accounts と urls は、テストケースの JSON の引数に - を受け、JSON を渡さない形(setting-up-e2e-test-harness)で確かめる。verified は、工程の引数に - を受け、データ.requiredData の行を確かめない。
// prep と verified は、任意の最後の引数でテストケースの JSON を受け、呼び名に当たる利用者のいない役割(inspectSecrets の missingRoles)の呼び名を持つ ID の群を求めない。accounts は、括弧の全角と半角だけが違う _ROLE の利用者がいる呼び名(inspectSecrets の widthByRole)を注記に出す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readSecrets, inspectSecrets } from './check-users-env.mjs';
import { e2ePath, withPublicPrefix, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { jsonTables, readJsonFile, rowHaystack, urlDecided } from './test-cases-json.mjs';
import { validatePlace, validatePlan, validateMatching } from './check-setup-json.mjs';
import { startOf, screenUrlMap, middleUrlsOf, heldMap } from './test-cases.mjs';

const [dir, cmd, ...args] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
const usage = (m, fix = '記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」のコマンドの形で実行し直す') => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
if (!dir || !cmd) usage('引数が足りない', 'node check-e2e-setup.mjs "<e2e のフォルダ>" <確かめの名前> [引数...] の形で実行し直す');
try { process.chdir(dir); } catch { usage(`フォルダがない: ${dir}`, 'アプリのリポジトリの e2e/ のパスを渡して実行し直す'); }
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return usage(`読めない: ${p}`, 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「戻る phase」が指す)'); } };
// 入れた部品、npm のキャッシュ、git、ログインの状態のフォルダの中を読まないため
const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// フォルダの下のファイルを集める。skip が null のときは、どのフォルダも飛ばさない。
function walk(roots, skip = SKIP) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!skip || !skip.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    // 大きな結果のファイルを読まないように、10 MB より小さいファイルだけを集めるため
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// JSON のファイル(テストケース、テストデータの計画、突き合わせ)を、列の名前と行の字を持つ表の形で読む。読めないときは呼び出しの誤りにする。
function loadTables(file) {
  try { return jsonTables(file); } catch (e) { return usage(e.message, 'そのファイルを作るか、パスを直してから実行し直す(ファイルを作る step は、記録と準備の検査.md の章の表の「0 でないときに戻る phase」が決める)'); }
}
// 見出し「-」は、ファイルの最初の表。
function table(file, heading) {
  const all = loadTables(file);
  const t = heading === '-' ? all[0] : all.find((x) => x.head === heading);
  if (!t) usage(`${file} に、見出し「${heading}」の下の表がない`);
  return t;
}
function col(t, name) {
  const c = t.cols.indexOf(name);
  if (c < 0) fail(`列「${name}」がない(見出し「${t.head || '(最初の表)'}」の表)`);
  return c;
}
const values = (t, name) => { const c = col(t, name); return c < 0 ? [] : t.rows.map((r) => r[c]); };
const results = (files) => files.flatMap((f) => JSON.parse(read(f)).run.results.filter((x) => x.selected));
const splitIds = (v) => (v ?? '').split('、').map((s) => s.trim()).filter(Boolean);
const notes = [];

// テストケースの JSON の前提条件から、呼び名ごとの ID と、「データ:」の文(dataSentences で分けた文。末尾の「。」を除く)ごとの ID を集める。
// 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけを使い、形に合わない行の ID は loose に入れる。
function needsOf(casesFile) { return needsFrom(table(casesFile, '-')); }
function needsFrom(t) {
  const ic = col(t, 'ID');
  const pc = col(t, '前提条件');
  const who = new Map();
  const data = new Map();
  const loose = [];
  const add = (m, k, id) => m.set(k, [...new Set([...(m.get(k) ?? []), id])]);
  if (ic < 0 || pc < 0) return { who, data, loose, formed: 0 };
  let formed = 0;
  for (const r of t.rows) {
    const pre = r[pc] ?? '';
    // 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行だけから、呼び名とデータの文を集めるため
    // 前提条件が別の行の ID か「前の行」を指す行は、行ごとに読めないので、提案に回る行(loose)とするため
    if (!/^だれ: [^。]+。画面: [^。]+。データ: .+。$/u.test(pre) || /([A-Za-z]+-[0-9]+|前の行)/u.test(pre.replace(/(?:画面|だれ): [^。]+。/gu, ''))) { loose.push(r[ic]); continue; }
    formed++;
    for (const n of whoNames(pre)) add(who, n, r[ic]);
    for (const d of dataSentences(pre)) add(data, d, r[ic]);
  }
  return { who, data, loose, formed };
}
// 要るデータの行から、ほかの工程の行を除いて返す。準備情報はアプリに 1 つで、先に準備した工程の行もデータ.requiredData に残るため。
// ほかの工程の行は、cases/<ほかの工程>/テストケースの場所.json が指すテストケースの JSON の前提条件から作った、文と ID の組に合い、いまの工程の組に合わない行とする。
// どの工程の組にも合わない行は残し、needs の違反にする。ほかの工程の JSON を読めないときも、その工程の行を残す。
const sameFile = (a, b) => { const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } }; return real(a) === real(b); };
// ID の重なりを除いて並べ替え、ID の順が違っても同じ組を同じキーにするため
const needKey = (name, ids) => JSON.stringify([name, [...new Set(ids)].sort()]);
function stageRows(rows, own, casesFile) {
  const keys = (data) => [...data].map(([name, ids]) => needKey(name, ids));
  const mine = new Set(keys(own));
  const others = new Set();
  for (const d of fs.existsSync('cases') ? fs.readdirSync('cases') : []) {
    try {
      const file = JSON.parse(fs.readFileSync(path.join('cases', d, 'テストケースの場所.json'), 'utf8'))['テストケースの JSON'].trim();
      if (!sameFile(file, casesFile)) keys(needsFrom(jsonTables(file)[0]).data).forEach((k) => others.add(k));
    } catch { /* 場所のファイルか JSON を読めない工程は、行を見分けられないので飛ばす */ }
  }
  return rows.filter((r) => { const k = needKey(r?.name, Array.isArray(r?.caseIds) ? r.caseIds : []); return mine.has(k) || !others.has(k); });
}
// 前提条件の「データ:」のあとの字を、括弧(半角と全角)と鉤括弧の外の「。」で文に分け、末尾の「。」を除いた文の配列を返す(「なし」と空の文を除く)。
// setting-up-e2e-test-data の、要る利用者とデータの一覧を決める step が「データ:」を文ごとに分け、準備情報の データ.requiredData が文ごとに 1 行を持つのと同じ分け方。
function dataSentences(pre) {
  const out = [''];
  let depth = 0;
  // 前提条件の「データ:」のあとの字だけを文に分けるため
  for (const c of pre.match(/データ: (.+)$/u)?.[1] ?? '') {
    // 括弧と鉤括弧の中の「。」で文を分けないように、深さを数えるため
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '。' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'なし');
}

// ── URL を開く呼び出しの確かめ。setting-up-e2e-test-data の check-e2e-setup.mjs と同じ形の写し。──
// 読むファイルの拡張子と、読むフォルダ(この中は node_modules と sessions も読む)。
// .ts のほかの .mts、.js のような部品からの呼び出しも見るため
const CODE_EXT = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;
// 読むフォルダは、assets/e2e-layout.json の定義の置き場から作り、末尾の / を外す。cases は、工程のフォルダの 1 つ上のフォルダとする。
const URL_ROOTS = [e2ePath('.', 'lib/'), path.dirname(e2ePath('.', 'cases/<工程>/', { 工程: '工程' })), e2ePath('.', 'work/.e2e/try-files/**')].map((p) => p.replace(/\/$/, ''));
// 画面の操作の受け手の名前(e2e の fixture の名前と、ブラウザの大域の名前)と、location を持つ大域の名前。
const SCREEN = ['app', 'page', 'window', 'location'];
const GLOBALS = ['window', 'document', 'globalThis', 'self'];
// 読んでよいパッケージ(node の組み込みと、e2e と、そのエンジン)。
// 確かめられない node_modules の部品から画面を開く抜け道をふさぐため
const PACKAGES = /^(node:|e2e(\/|$)|@e2e-dev\/web(\/|$))/;

// コメントを空白に置き換える。strings が true のときは、文字列と正規表現のリテラルの中身も空白にする。テンプレートの文字列の ${…} の中はコードとして残す。
// 字の位置と行の番号が変わらないように、改行を残す。
function blankCode(s, strings = false) {
  let out = '';
  let q = '';
  let cls = false;
  let prev = '';
  let word = '';
  const outer = [];
  let depth = 0;
  const REGEX_BEFORE = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', 'return']);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') { out += strings ? ' '.repeat(Math.min(2, s.length - i)) : c + (s[i + 1] ?? ''); i++; continue; }
      if (q === '`' && c === '$' && s[i + 1] === '{') { out += '${'; i++; outer.push(depth); depth = 0; q = ''; prev = '{'; continue; }
      if (q === '/' && c === '[') cls = true;
      else if (q === '/' && c === ']') cls = false;
      else if ((q === '/' && c === '/' && !cls) || (q !== '/' && c === q) || (q === '/' && c === '\n')) { q = ''; out += c; prev = ')'; continue; }
      out += strings && c !== '\n' ? ' ' : c;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { q = c; out += c; word = ''; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') { out += ' '; i++; } i--; continue; }
    if (c === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      const j = e < 0 ? s.length : e + 2;
      // 改行のほかの字を空白にして、行の番号を変えずにコメントを消すため
      out += s.slice(i, j).replace(/[^\n]/g, ' ');
      i = j - 1;
      continue;
    }
    if (c === '/' && REGEX_BEFORE.has(prev)) { q = '/'; cls = false; out += c; word = ''; continue; }
    if (c === '{') depth++;
    if (c === '}') {
      if (depth === 0 && outer.length > 0) { depth = outer.pop(); q = '`'; out += c; continue; }
      depth--;
    }
    out += c;
    // 直前の字か語を覚えて、行の頭と return のあとと記号のあとの / を正規表現の始まりと見るため
    if (c === '\n') { prev = ''; word = ''; } else if (/[\w$]/.test(c)) { word += c; prev = word; } else if (!/\s/.test(c)) { prev = c; word = ''; } else word = '';
  }
  return out;
}

// 呼び出しの括弧の中(開き括弧の位置から、対応する閉じ括弧まで)を、文字列の中身を空白にした字で数えて返す。
function argsSpan(bare, open) {
  let d = 0;
  for (let k = open; k < bare.length; k++) {
    if (bare[k] === '(') d++;
    else if (bare[k] === ')' && --d === 0) return [open, k + 1];
  }
  return [open, bare.length];
}

// 位置 end(. か [ の位置)の前の、. でつないだ名前の列を返す(例: window.location の [ 'window', 'location' ])。
// 前が ) か ] のとき(呼び出しの結果を受け手にする形)は null を返す。前に名前がないときは空の配列を返す。
function chainBefore(s, end) {
  const names = [];
  let k = end;
  for (;;) {
    // . の前後の空白を許すため
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] === '?') k--;
    // 呼び出しの結果を受け手にする形を、名前で見分けられない受け手として返すため
    if (names.length === 0 && /[)\]]/.test(s[k - 1] ?? '')) return null;
    // 位置の前の名前を取り出して、受け手の名前を知るため
    const m = s.slice(0, k).match(/[A-Za-z_$][\w$]*$/);
    if (!m) return names;
    names.unshift(m[0]);
    k -= m[0].length;
    // . の前の空白を許すため
    while (k > 0 && /\s/.test(s[k - 1])) k--;
    if (s[k - 1] !== '.' || s[k - 2] === '.') return names;
    k--;
  }
}

// ファイルの中で画面の操作の受け手を指す名前の集まりを返す。SCREEN の名前と、画面の受け手から分割代入か代入で受けた名前と、
// 分割代入で fixture の app か page を別の名前で受けた名前(({ app: ui }) の ui)を入れ、リテラル(文字列、数、テンプレート、配列、オブジェクト、true、false、null)で宣言した SCREEN の名前(const location = '受付')を外す。
function screenNames(s) {
  const names = new Set(SCREEN);
  const decls = [];
  // 受け手を別の名前で受けた形(const ui = app)と、受け手の名前を別の値で宣言した形(const location = '受付')を見つけるため
  for (const m of s.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?([^;\n]*)/g)) decls.push({ name: m[1], init: m[2] });
  const destr = [];
  // const { open } = app と、引数の分割の ({ app: ui }) を見つけるため
  for (const m of s.matchAll(/\{([^{}]*)\}\s*(=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)?|\)\s*=>|\)\s*\{|,)/g)) destr.push({ body: m[1], src: m[3] ?? '' });
  // 式の頭の名前が受け手の名前で、関数の呼び出しでないときだけ、受け手から受けた値とするため
  const fromScreen = (expr) => { const root = expr.match(/^\s*([A-Za-z_$][\w$]*)/)?.[1]; return Boolean(root) && names.has(root) && !/^\s*[A-Za-z_$][\w$]*\s*\(/.test(expr); };
  for (let pass = 0; pass < 3; pass++) {
    for (const d of decls) {
      if (fromScreen(d.init)) names.add(d.name);
      // const location = '受付' の location を画面の location と見ず、const page = await context.newPage() の page を受け手のままにするため
      else if (SCREEN.includes(d.name) && /^\s*(['"`\d[{]|true\b|false\b|null\b)/.test(d.init)) names.delete(d.name);
    }
    for (const d of destr) {
      for (const part of d.body.split(',')) {
        // 分割代入の項目のキーと、: のあとの名前を取り出して、受けた名前を知るため
        const m = part.trim().match(/^([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$]*))?/);
        if (!m) continue;
        if ((d.src && fromScreen(d.src)) || ['app', 'page'].includes(m[1])) names.add(m[2] ?? m[1]);
      }
    }
  }
  return names;
}

// 名前の列(chainBefore の値)が、画面の操作の受け手かを見る。null(呼び出しの結果を受け手にする形)は、受け手を決められないので画面の受け手とする。
function isScreen(chain, names) {
  if (chain === null) return true;
  if (chain.length === 0) return false;
  return names.has(chain[0]) || chain.slice(1).some((n) => n === 'app' || n === 'page');
}

// 画面を開く呼び出しを集める。拾う形: 受け手が画面の操作の受け手(isScreen)の .open、.goto、.navigate、.visit と、その名前の 1 つの文字列のリテラルの添字([ 'open' ])の呼び出しと、
// 画面の受け手から受けた名前の open( と goto( と、location.assign(、location.replace((location は、前に名前がないか、画面の受け手か GLOBALS の名前のあと)。
// 違反として拾う形: 画面の受け手の open、goto ほかの呼び出しでない参照、分割代入で画面の受け手から open、goto、location を受ける形、
// 画面の受け手の、添字が 1 つの文字列のリテラルでない呼び出し、history.pushState(、history.replaceState(、location を左辺に持つ代入(宣言を除く)、.setContent(、.route(、
// 文字列のリテラルの中に location か goto( か open( を持つ evaluate( と addInitScript(。コメントと、文字列と正規表現のリテラルの中は拾わない。
// 戻り値: { at, line, url, raw } の配列。url は、第 1 引数が文字列のリテラルだけで(末尾のカンマと、頭の process.env.<名前> + と ${process.env.<名前>} は許す)、
// ${…} の中に引用符と ? と # と & を持たないときだけ、${…} を \u0000 に置き換えた字を持つ。それ以外は null。
function findOpenCalls(text) {
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const lines = text.split('\n');
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const lineText = (i) => lines[lineOf(i) - 1].trim();
  const out = [];
  const bad = (i, raw) => out.push({ at: i, line: lineOf(i), url: null, raw });
  const code = (i) => bare[i] === s[i];
  const names = screenNames(s);
  const locScreen = (i) => { const c = chainBefore(s, i); return c !== null && (c.length === 0 ? names.has('location') : names.has(c[0]) || GLOBALS.includes(c[0])); };
  const N = 'open|goto|navigate|visit';
  // .open、.goto、.navigate、.visit と、その名前の 1 つの文字列の添字と、前に . のない open と goto と、location.assign と location.replace を拾い、受け手で選ぶため
  const re = new RegExp(`\\.\\s*(?:${N})(?![\\w$])|\\[\\s*(['"\`])(?:${N})\\1\\s*\\]|(?<![.\\w$])(?:open|goto)(?![\\w$])|\\blocation\\s*\\.\\s*(?:assign|replace)(?![\\w$])`, 'g');
  // URL の頭の process.env.<名前> + を外したパスで照らすため
  const ENV = /^process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\+\s*/;
  let m;
  while ((m = re.exec(s))) {
    if (!code(m.index)) continue;
    const head = m[0][0];
    if (head === '.' || head === '[') { if (!isScreen(chainBefore(s, m.index), names)) continue; }
    // データの項目の location の replace を違反にしないため
    else if (/^location/.test(m[0])) { if (!locScreen(m.index)) continue; }
    else if (!names.has(m[0])) continue;
    let at = m.index + m[0].length;
    // 括弧と引数の前の空白を許すため
    const skip = () => { while (/\s/.test(s[at] ?? '')) at++; };
    skip();
    // オブジェクトのキーの open と goto を呼び出しと見ないため
    if (/^(open|goto)$/.test(m[0]) && /^\??\s*:(?!:)/.test(s.slice(at))) continue;
    if (s[at] !== '(') { bad(m.index, lineText(m.index)); continue; }
    at++;
    skip();
    const env = s.slice(at).match(ENV);
    if (env) at += env[0].length;
    const q = s[at];
    let end = -1;
    if (q === "'" || q === '"' || q === '`') for (let k = at + 1; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === q) { end = k; break; } }
    // テンプレートの文字列の頭の ${process.env.<名前>} を外したパスで照らすため
    const lit = end < 0 ? '' : s.slice(at + 1, end).replace(/^\$\{\s*process\s*\.\s*env\s*\.\s*[A-Za-z_$][\w$]*\s*\}/, '');
    // 値の入る区切りに、引用符や ? や # や & で式を入れていないかを見るため
    const holes = q === '`' ? [...lit.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]) : [];
    // 第 2 引数と、式を続けた URL を違反にし、複数行の呼び出しの末尾のカンマを許すため
    if (end < 0 || !/^\s*,?\s*\)/.test(s.slice(end + 1)) || holes.some((h) => /['"`?#&]/.test(h))) { bad(m.index, s.slice(at).split('\n')[0].replace(/\)\s*;?\s*$/, '').trim()); continue; }
    // ${…} を \u0000 に置き換えて、値の入る区切りを型の :<名前> に当てるため
    out.push({ at: m.index, line: lineOf(m.index), url: q === '`' ? lit.replace(/\$\{[^}]*\}/g, '\u0000') : lit, raw: lit });
  }
  // 組み立てた添字で画面を開く呼び出し(app[m]( の形)を見つけるため
  for (const x of s.matchAll(/\[([^\]\n]*)\]\s*\(/g)) {
    // 文字列の中の字と、上の正規表現で拾った 1 つの文字列の添字を数えないため
    if (!code(x.index) || /^\s*(['"`])[^'"`]*\1\s*$/.test(bare.slice(x.index + 1, x.index + 1 + x[1].length))) continue;
    if (isScreen(chainBefore(s, x.index), names)) bad(x.index, lineText(x.index));
  }
  // location の値を変えて画面を移す形を見つけるため
  for (const x of s.matchAll(/\blocation\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    // 宣言(const location =)を除き、ローカルの変数の location への代入を違反にしないため
    if (code(x.index) && !/\b(?:const|let|var)\s+$/.test(s.slice(0, x.index)) && locScreen(x.index)) bad(x.index, lineText(x.index));
  }
  // 添字で location を変える形(window['location'] =)を見つけるため
  for (const x of s.matchAll(/\[\s*(['"`])location\1\s*\]\s*(?:(?:\.\s*[\w$]+|\[[^\]\n]*\])\s*)*=(?![=>])/g)) {
    const c = chainBefore(s, x.index);
    if (code(x.index) && (c === null || names.has(c[0]) || GLOBALS.includes(c[0]))) bad(x.index, lineText(x.index));
  }
  // 履歴と画面の中身と通信を差し替えて画面を移す形を見つけるため
  for (const r of [/\bhistory\s*\.\s*(?:pushState|replaceState)\s*\(/g, /\.\s*(?:setContent|route)\s*\(/g]) {
    for (const x of s.matchAll(r)) if (code(x.index)) bad(x.index, lineText(x.index));
  }
  // ブラウザの中で動かす字で画面を動かす呼び出しを見つけるため
  for (const x of s.matchAll(/\b(?:evaluate|addInitScript)\s*\(/g)) {
    if (!code(x.index)) continue;
    const [a, b] = argsSpan(bare, x.index + x[0].length - 1);
    const inStrings = [...s.slice(a, b)].map((ch, k) => (bare[a + k] === ch ? ' ' : ch)).join('');
    // 渡す文字列の中に location か goto( か open( を持つ呼び出しを、字で画面を動かす呼び出しとして見つけるため
    if (/location|goto\s*\(|open\s*\(/.test(inStrings)) bad(x.index, lineText(x.index));
  }
  // open、goto、location を受ける分割代入を見つけるため
  for (const x of s.matchAll(/\{([^{}]*)\}\s*=(?![=>])\s*(?:await\s+)?([A-Za-z_$][\w$.]*)/g)) {
    // 文字列の外で open か goto か location の名前を持たない組を飛ばし、分割代入でない組を見ないため
    if (!code(x.index) || !/(?<![.\w$])(?:open|goto|location)(?![\w$])/.test(bare.slice(x.index, x.index + x[0].length))) continue;
    if (isScreen(x[2].split('.').map((n) => n.trim()), names)) bad(x.index, lineText(x.index));
  }
  const seen = new Set();
  // 2 つの書き方に当たった同じ位置の呼び出しを除き、違反の行をファイルの上から順に 1 回ずつ出すため
  return out.sort((a, b) => a.at - b.at).filter((c) => (seen.has(`${c.at}`) ? false : seen.add(`${c.at}`)));
}

// ファイルが読む部品のパスを集める。型だけの import と export(import type、export type)は集めない。
// 戻り値: { at, line, spec } の配列。spec は、文字列のリテラルでないときと、createRequire の呼び出しのときは null。
function findImports(text) {
  const s = blankCode(text);
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  const out = [];
  // import と export の from、副作用だけの import、import( と require(、createRequire( の、読む部品のすべての書き方を拾うため
  const re = /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"\n]*)\1|\bimport\s*(['"])([^'"\n]*)\3|\b(?:import|require)\s*\(\s*(?:(['"])([^'"\n]*)\5\s*,?\s*\)|(?!['"]))|\bcreateRequire\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    // 型だけの import と export は部品のコードを動かさないので、飛ばすため
    if (/^(?:import|export)\s+type\b/.test(m[0])) continue;
    out.push({ at: m.index, line: lineOf(m.index), spec: m[0].startsWith('createRequire') ? null : m[2] ?? m[4] ?? m[6] ?? null });
  }
  return out;
}

// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  // テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」。行がないか「なし」のときは付けない)
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head.trim() : 'なし' };
}

// URL の origin(小文字)を返す。origin を持たないときは空の字。
// 開く URL の origin を、型の origin と比べるため
const originOf = (u) => u.trim().match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i)?.[0]?.toLowerCase() ?? '';

// URL の origin を外し、# と ? で分け、クエリの「キー=値」をキーの順に並べた字にする。
function normalizeUrl(u) {
  const bare = u.trim().slice(originOf(u).length) || '/';
  const [base, ...hash] = bare.split('#');
  const [p, ...q] = base.split('?');
  const key = (x) => x.split('=')[0];
  // 並びの順だけが違うクエリを同じと見るため
  const query = q.join('?').split('&').filter(Boolean).sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0)).join('&');
  return p + (query ? `?${query}` : '') + (hash.length > 0 ? `#${hash.join('#')}` : '');
}

// 型(値の入る区切りを :<名前> で書いた URL)に、開く URL(${…} を \u0000 にした字)が当たるかを見る。
// クエリも比べる。開く URL が origin を持つときは、型の origin と同じでなければ当たらない。
function urlMatches(pattern, url) {
  if (originOf(url) && originOf(url) !== originOf(pattern)) return false;
  // URL の文字をそのまま照らすため
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 型の :<名前> を、/ ? # & = を含まない 1 つ以上の文字に当て、値の入るパスの区切りとクエリの値を当てるため
  const re = normalizeUrl(pattern).split(/(:[A-Za-z_][A-Za-z0-9_]*)/).map((x, i) => (i % 2 ? '[^/?#&=]+' : esc(x))).join('');
  // クエリまで同じ URL だけを合格にするため
  return new RegExp(`^${re}$`, 'u').test(normalizeUrl(url));
}

// 前提条件の「だれ:」の語を、括弧(半角と全角)と鉤括弧の外の「、」で分け、空の語と「ログインしていない」を除いた呼び名の配列を返す。
// 括弧の中の「、」は、1 つの呼び名の説明の中の読点なので、呼び名を分けない。
function whoNames(pre) {
  const out = [''];
  let depth = 0;
  // 「だれ:」の語だけを 1 字ずつ見て、括弧の中かを見分けるため
  for (const c of pre.match(/だれ: ([^。]+)。/)?.[1] ?? '') {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === '、' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'ログインしていない');
}

// 行の始まり(startOf)は、3 本のスキルが同じ中身で持つ scripts/test-cases.mjs の関数を使う。

// テストケースの JSON の行から、ID ごとの開いてよい URL(startOf の urls)を作る。テストケースが始まりの URL を決めていない行は、
// どの URL も開かせない(その行は、表「テストケースの修正の提案」に回し、準備の検査 6 の undecided が確かめる)。戻り値: ID から URL の配列への Map。
function startUrls(cases, head = 'なし') {
  const urls = new Map();
  // テストのファイルは app.open に頭を付けた URL を渡すので、開いてよい URL も頭を付けた形にするため
  for (const { id, pre, steps, prep } of cases) urls.set(id, startOf(pre, steps, prep, head).urls);
  return urls;
}

// テストのファイルと準備の部品の、画面を開く呼び出しと、読む部品のパスを確かめる。
// 引数: stage は工程の語。cases はテストケースの JSON の行の { id, pre, steps, prep }(列「前提条件」「手順」「準備」の字)。
// files は { path, text } の配列(path は e2e のフォルダからの / で区切ったパス。lib/auth.setup.e2e.ts も入れる)。
// login は loginUrlsFrom の値({ login, home })。roots は読むフォルダ(既定は URL_ROOTS)。
// ID の目印は、cases/<工程>/ の直下の <工程>-<ID>.e2e.* と 試し-<ID>.e2e.* と、work/.e2e/try-files/ の直下の持ち主の工程(tryFileOwner が決める)が stage の試しのファイルと、
// cases/<工程>/準備の確かめ.e2e.* の中の describe('[準備] <工程>-<ID>' の呼び出しの括弧の中だけとする。
// ID のある呼び出しは、その ID の「画面:」の URL 1 つと、clearState( か credentials.user( の呼び出しのあとのログインの画面だけを開いてよい。
// lib/auth.setup.e2e.ts は、準備情報のログインの画面と、ログインのあとの最初の画面だけを開いてよい。ほかの呼び出しは、すべて違反。違反は、ファイルの 1 行に 1 つだけ出す。
// 読む部品のパスは、相対のパス(roots の中のファイルで、テストのファイルでないもの)と、PACKAGES のパッケージだけを許す(e2e のフォルダの直下は、型だけの import で読む)。
// 戻り値: 違反の行(「<ファイル>:<行>: <URL かリテラルでない引数の字>(<開いてよい URL>)」、読む部品の行、準備情報の欄の抜け)の配列。
// screens は、準備情報の 画面.caseScreens から作った { 画面の名前 → URL } の Map(screenUrlMap)。
// 工程が「総合」で、手順の文が「」で画面の名前を名指しし、その名前が screens にあるときだけ、その手順の注記(// <番号>. )の下で、その URL も開いてよい。
function checkOpenUrls({ stage, cases, files, login, roots = URL_ROOTS, screens = new Map() }) {
  const urls = startUrls(cases, login.head);
  // 手順の文を番号で引く配列にし(1 番目が手順 1)、middleUrlsOf が総合の手順ごとの URL を決める
  const stepList = (text) => { const a = []; for (const m of String(text ?? '').matchAll(/(?:^|\s)(\d+)\. ([\s\S]*?)(?=\s\d+\. |$)/g)) a[Number(m[1]) - 1] = m[2].trim(); return Array.from(a, (x) => x ?? ''); };
  const middle = new Map(cases.map((c) => [c.id, middleUrlsOf(stage, stepList(c.steps), screens, login.head)]));
  const out = [];
  for (const [k, v] of [['loginUrl', login.login], ['homeUrl', login.home]]) if (v === undefined) out.push(`準備情報.json に、ログイン.urls.${k} の値がない`);
  const loginUrl = login.login ?? null;
  // 工程と ID の字をそのまま照らすため
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = cases.map((c) => c.id);
  // 長い ID から並べ、短い ID が長い ID の頭に当たらないようにするため
  const alt = [...ids].sort((a, b) => b.length - a.length).map(esc).join('|');
  // テストのファイルの置き場を、assets/e2e-layout.json の定義から作り、末尾の / を外すため
  const caseDir = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
  // 置き場の定義から得たパスの末尾の / を外し、後ろに / を足してつなげるようにするため
  const tryDir = e2ePath('.', 'work/.e2e/try-files/**').replace(/\/$/, '');
  // テストのファイルの ID を、置き場と名前の両方で決めるため(ほかの置き場の同じ名前のファイルは、共有の部品とする)
  const byName = new RegExp(`^${esc(caseDir)}/(?:${esc(stage)}|試し)-(${alt})\\.e2e\\.[a-z]+$`, 'u');
  // try-files のファイルの ID は、持ち主の工程がこの工程のときだけ使うため
  const tryName = (f) => (path.posix.dirname(f.path) === tryDir && /^試し-.+\.e2e\.[a-z]+$/u.test(path.posix.basename(f.path)) ? path.posix.basename(f.path) : null);
  const tryId = (f) => { const o = tryName(f) ? tryFileOwner(tryName(f), f.text) : null; return o && o.stage === stage && ids.includes(o.id) ? o.id : undefined; };
  // ファイルの名前に ID を持たないファイルのうち、群ごとに ID を決めてよいファイルを限るため
  const prepFile = new RegExp(`^${esc(caseDir)}/準備の確かめ\\.e2e\\.[a-z]+$`, 'u');
  // 準備の確かめの群の ID を、群を作る呼び出しだけから決めるため(注記と文字列の中の字を目印にしない)
  const mark = new RegExp(`\\bdescribe\\s*\\(\\s*(['"\`])\\[準備\\] ${esc(stage)}-(${alt})\\1`, 'gu');
  const list = (us) => (us.length > 0 ? us.join('、') : 'なし');
  const inside = (p) => roots.some((r) => p === r || p.startsWith(`${r}/`));
  for (const f of files) {
    const s = blankCode(f.text);
    const bare = blankCode(f.text, true);
    const auth = f.path === e2ePath('.', 'lib/auth.setup.e2e.ts');
    if (tryName(f) && !tryFileOwner(tryName(f), f.text)) out.push(`${f.path}: ${TRY_UNKNOWN}`);
    const own = ids.length > 0 ? f.path.match(byName)?.[1] ?? tryId(f) : undefined;
    // 群を閉じたあとの最上段の呼び出しを、直前の群の ID のものとしないため
    const groups = !own && ids.length > 0 && prepFile.test(f.path) ? [...s.matchAll(mark)].map((m) => { const [a, b] = argsSpan(bare, s.indexOf('(', m.index)); return { a, b, id: m[2] }; }) : [];
    const said = new Set();
    for (const c of findOpenCalls(f.text)) {
      if (said.has(c.line)) continue;
      const id = own ?? groups.find((g) => g.a <= c.at && c.at < g.b)?.id;
      // 呼び出しの前の、最後の手順の注記(// <番号>. )の番号を、総合の手順の途中の URL を許す手順にするため
      const stepNo = id ? Number([...f.text.slice(0, c.at).matchAll(/^[ \t]*\/\/\s*(\d+)\.\s/gm)].pop()?.[1] ?? 0) : 0;
      const mid = id ? (middle.get(id) ?? []).filter((m) => m.no === stepNo).map((m) => m.url) : [];
      const allowed = auth ? [login.login, login.home].filter(Boolean) : id ? [...(urls.get(id) ?? []), ...mid] : [];
      // 状態を消してから入り直す行と、2 人目の利用者でログインする行に、ログインの画面を許すため
      const relogin = Boolean(id) && loginUrl !== null && /\b(clearState|credentials\s*\.\s*user)\s*\(/.test(bare.slice(0, c.at));
      if (c.url !== null && (allowed.some((p) => urlMatches(p, c.url)) || (relogin && urlMatches(loginUrl, c.url)))) continue;
      const note = auth ? `auth.setup が開いてよい URL: ${list(allowed)}` : id ? `${id} が開いてよい URL: ${list(allowed)}` : 'テストケースの ID を持たない部品は URL を開かない';
      out.push(`${f.path}:${c.line}: ${c.raw}(${note})`);
      said.add(c.line);
    }
    for (const x of findImports(f.text)) {
      const where = `${f.path}:${x.line}:`;
      if (x.spec === null) { const raw = s.slice(x.at).split('\n')[0].trim(); out.push(`${where} ${raw}(${raw.startsWith('createRequire') ? 'createRequire で部品を読まない' : '読む部品のパスが文字列のリテラルでない'})`); continue; }
      if (PACKAGES.test(x.spec)) continue;
      if (!x.spec.startsWith('.')) { out.push(`${where} import ${x.spec}(パッケージは node: と e2e と @e2e-dev/web だけを読み、ほかは ${roots.join('、')} の中の相対のパスで読む)`); continue; }
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(f.path), x.spec));
      if (!to.includes('/') && !to.startsWith('..')) out.push(`${where} import ${x.spec}(e2e のフォルダの直下は、e2e.config.ts の型だけを import type で読む)`);
      else if (!inside(to)) out.push(`${where} import ${x.spec}(${roots.join('、')} の外の部品を読まない)`);
      // テストのファイルを部品として読んで、目印の ID を借りる抜け道を見つけるため
      else if (/\.e2e(\.[a-z]+)?$/.test(to)) out.push(`${where} import ${x.spec}(テストのファイルを部品として読まない)`);
    }
  }
  return out;
}
// ── URL を開く呼び出しの確かめ、ここまで ──

// ── 値と画面の URL を決めていない行の確かめ。setting-up-e2e-test-harness と setting-up-e2e-test-data の check-e2e-setup.mjs と automating-e2e-test-execution の check-preparation-gates.mjs に、ここから undecidedRows までを同じ形で写す。──
// 引数: a はテストケースの JSON の最初の表、b は突き合わせの最初の表、p は表「テストケースの修正の提案」か undefined(どれも { cols, rows })。列があることは、呼ぶ側が確かめる。
// 値を決めていない行: 列「準備」「手順」「期待結果」と、前提条件の「画面:」のほかに仮-番号を持つ行。画面の URL を決めていない行: startOf の kind が
// undecided の行(仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」)。どちらも種類に「値を決めていない」を持ち、
// 値を決めていない行(種類に「値を決めていない」を持ち、画面の URL を決めていない行でない行を含む)は根拠が「テストケースが値を決めていない」で、
// 画面の URL を決めていない行は根拠が「テストケースが画面の URL を決めていない」で始まる、同じ ID の提案の行を持つ。
// 戻り値: 違反の行の配列。
function undecidedRows(a, b, p) {
  const at = (t, n) => (t ? t.cols.indexOf(n) : -1);
  const [ic, pc, kc, bid, pid, pr] = [at(a, 'ID'), at(a, '前提条件'), at(b, '種類'), at(b, 'ID'), at(p, 'ID'), at(p, '根拠')];
  const cells = ['準備', '手順', '期待結果'].map((n) => [n, at(a, n)]);
  const has = (id, word) => pid >= 0 && pr >= 0 && p.rows.some((x) => x[pid] === id && (x[pr] ?? '').startsWith(word));
  const out = [];
  for (const r of a.rows) {
    const row = b.rows.find((x) => x[bid] === r[ic]);
    if (!row) continue;
    const pre = r[pc] ?? '';
    const onScreen = startOf(pre, r[at(a, '手順')] ?? '', r[at(a, '準備')] ?? '').kind === 'undecided';
    // テストケースが値を決めていない欄を見つけるため
    const temp = cells.filter(([, c]) => /仮-\d+/.test(r[c] ?? '')).map(([n]) => n);
    // 「画面:」の字を除いた前提条件の仮-番号を見て、「データ:」の値を決めていない行も見つけるため
    if (/仮-\d+/.test(pre.replace(/画面: [^。]+。/, ''))) temp.push('前提条件');
    const kind = (row[kc] ?? '').split('、').includes('値を決めていない');
    const where = [...temp, ...(onScreen ? ['前提条件の「画面:」'] : [])];
    if (where.length > 0 && !kind) out.push(`${r[ic]}: 列「${where.join('」「')}」に、テストケースが決めていない値か画面の URL があり、種類が「値を決めていない」を持たない`);
    if ((temp.length > 0 || (kind && !onScreen)) && !has(r[ic], 'テストケースが値を決めていない')) out.push(`${r[ic]}: テストケースが値を決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが値を決めていない」で始まるこの ID の行がない`);
    if (onScreen && !has(r[ic], 'テストケースが画面の URL を決めていない')) out.push(`${r[ic]}: 前提条件の「画面:」の URL をテストケースが決めていない行で、表「テストケースの修正の提案」に、根拠が「テストケースが画面の URL を決めていない」で始まるこの ID の行がない`);
  }
  return out;
}
// ── 値と画面の URL を決めていない行の確かめ、ここまで ──

// 前提条件の「画面:」の URL をテストケースが決めていない行(startOf の kind が undecided の行)と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが
// 利用者かデータを決めていない行)が、試しのテストのファイルを持たないかを見る。試しのテストは、この行の始まりに届かないので書かず、その行は表「テストケースの修正の提案」だけで扱う。
// 戻り値: 違反の行の配列。
function untriedRows(a, stage) {
  // 列の位置を、ID、前提条件、手順、準備の順で受けるため
  const [ic, pc, sc, rc] = ['ID', '前提条件', '手順', '準備'].map((n) => a.cols.indexOf(n));
  const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => /^試し-.+\.e2e\.[a-z]+$/u.test(n) && fs.statSync(`${d}/${n}`).isFile()) : []);
  // この工程の試しのファイルと ID の組。try-files のファイルは、持ち主の工程がこの工程のものだけを見る。
  const tries = [
    // 試しのファイルの名前から、「試し-」と「.e2e.」の間の ID を取り出すため
    ...ls(`cases/${stage}`).map((n) => ({ file: `cases/${stage}/${n}`, id: n.match(/^試し-(.+)\.e2e\./u)[1] })),
    ...ls('work/.e2e/try-files').map((n) => { const file = `work/.e2e/try-files/${n}`; const o = tryFileOwner(n, fs.readFileSync(file, 'utf8')); return { file, id: o?.stage === stage ? o.id : null }; }),
  ];
  const out = [];
  for (const r of a.rows) {
    const pre = r[pc] ?? '';
    // 「だれ:」の呼び名か「データ:」の文が仮-番号を持つ行を、利用者かデータを決めていない行とするため
    const why = startOf(pre, r[sc] ?? '', r[rc] ?? '').kind === 'undecided' ? '前提条件の「画面:」の URL をテストケースが決めていない行' : [...whoNames(pre), pre.match(/データ: (.+)。\s*$/)?.[1] ?? ''].some((n) => /仮-\d+/.test(n)) ? '前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)' : '';
    if (!why) continue;
    for (const f of tries.filter((t) => t.id === r[ic])) out.push(`${r[ic]}: ${why}に、試しのテストのファイル ${f.file} がある(試しを書かず、修正の提案だけにする)`);
  }
  return out;
}

// ── 件数の確かめ。automating-e2e-test-execution の check-preparation-gates.mjs の準備の検査 5 に、ここから checkCounts までを同じ形で写す。──
// 引数: file は counts.json、report は試しを全件実行したときの report.json、infoFile は準備情報.json(どれも e2e のフォルダからのパス)。
// startedAt が report.json の実行(run.startedAt から report.json を書いた時刻まで)の中の時刻で、tables(DB のカタログから取った表の一覧)が 1 つ以上あり、
// before と after の表の集まりが tables と同じで、件数が 0 以上の整数で、表ごとに同じ。準備情報の データ.counting.dbFile がファイルを指すときは、
// そのファイルの表の一覧を node:sqlite で読み、tables と比べる。dbFile が「なし」のとき(サーバーの DB、コンテナの DB、起動済みの環境)は、
// lib/data.ts の listColumns で、データ.db.kind と データ.db.command の DB から表の一覧を取り直し、tables と比べる。データ.counting.listQuery の文が、counts.json の listQuery と同じで、lib/ の
// コードの中にあり、tables の表の名前を引用符で囲んで持たない。データ.cleanupRows(消す行がないときは空の配列)の行の表(name)が
// tables にあり、counts.json の removed(removeLoginRows の戻り値。表ごとの消した行の数)の表が、cleanupRows の表で、数が 0 以上の整数である。counts.json がないときも違反にする。
// 戻り値: 違反の行の配列。
// DB がファイルでないときに、lib/data.ts の listColumns で、表の一覧を DB から取り直す。戻り値は { names }(表の名前の配列)、{ error }(取り直せない理由)、{ skip }(取り直さない理由)のどれか。
async function listTablesFromDb(info) {
  const db = info?.categories?.データ?.db ?? {};
  const kind = db.kind?.value;
  const command = String(db.command?.value ?? '').trim();
  // DB の種類ごとの、listColumns に渡す db の形(write-db-crud.mjs が書く Db の型)に合わせるため
  const FIELD = { postgres: 'psql', mysql: 'mysql', sqlserver: 'sqlcmd' };
  if (kind === 'project') return { skip: 'データ.db.kind が project(プロジェクトが lib/data.ts を書く DB)で、接続の形が決まらない' };
  let conn;
  if (kind === 'sqlite') conn = { kind, file: command };
  else if (FIELD[kind]) {
    let argv = null;
    try { argv = JSON.parse(command); } catch { /* 配列でないときは、下で理由を返す */ }
    if (!Array.isArray(argv) || argv.length === 0 || !argv.every((x) => typeof x === 'string')) return { error: `データ.db.command が、コマンドと引数の JSON の配列(${kind} のクライアント)でない` };
    conn = { kind, [FIELD[kind]]: argv };
  } else return { error: `データ.db.kind「${kind}」が、sqlite、postgres、mysql、sqlserver、project のどれでもない` };
  const dataTs = e2ePath('.', 'lib/data.ts');
  if (!fs.existsSync(dataTs)) return { error: `${dataTs} がない` };
  try {
    const mod = await import(pathToFileURL(path.resolve(dataTs)).href);
    if (typeof mod.listColumns !== 'function') return { error: `${dataTs} が、listColumns を export しない` };
    return { names: Object.keys(mod.listColumns(conn)) };
  } catch (e) { return { error: `DB の表の一覧を取り直せない(${String(e.message ?? e).split('\n')[0].slice(0, 200)})` }; }
}
async function checkCounts(file, report, infoFile) {
  const out = [];
  const fail = (m) => out.push(m);
  let info;
  try { info = JSON.parse(read(infoFile)); } catch { fail(`${infoFile}: JSON でない`); return out; }
  const d = info?.categories?.データ ?? {};
  const val = (k) => { const v = d.counting?.[k]?.value; return typeof v === 'string' ? v.trim() : undefined; };
  const query = val('listQuery');
  const dbFile = val('dbFile');
  const removes = Array.isArray(d.cleanupRows) ? d.cleanupRows : null;
  for (const [label, ok] of [['データ.counting.listQuery', query], ['データ.counting.dbFile', dbFile], ['データ.cleanupRows', removes]]) if (!ok) fail(`${infoFile}: ${label} がない`);
  const run = JSON.parse(read(report)).run ?? {};
  let j;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fail(`${file}: 読めないか、JSON でない`); return out; }
  const from = Date.parse(run.startedAt ?? '');
  const to = fs.statSync(report).mtimeMs;
  const at = Date.parse(j.startedAt ?? '');
  if (Number.isNaN(at) || Number.isNaN(from) || at < from || at > to) fail(`${file}: startedAt「${j.startedAt}」が、${report} の実行(${run.startedAt} から report.json を書いた時刻まで)の中の時刻でない`);
  const tb = Array.isArray(j.tables) ? j.tables : [];
  const b = j.before ?? {};
  const a = j.after ?? {};
  if (tb.length === 0) fail(`${file}: tables に表がない`);
  for (const k of tb) {
    for (const [name, x] of [['before', b], ['after', a]]) {
      if (!(k in x)) fail(`${k}: 表の一覧にあり、${name} にない`);
      else if (!Number.isInteger(x[k]) || x[k] < 0) fail(`${k}: ${name} の件数「${x[k]}」が 0 以上の整数でない`);
    }
  }
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (!tb.includes(k)) fail(`${k}: before か after にあり、表の一覧にない`);
    else if (k in b && k in a && b[k] !== a[k]) fail(`${k}: 前 ${b[k]}、後 ${a[k]}`);
  }
  if (query) {
    if (j.listQuery !== query) fail(`${file}: listQuery「${j.listQuery ?? ''}」が、準備情報の データ.counting.listQuery と違う(サービスが listTables の問い合わせの文を書く)`);
    for (const k of tb) if (query.includes(`'${k}'`) || query.includes(`"${k}"`)) fail(`${k}: 準備情報の データ.counting.listQuery が、表の名前を書き並べている(DB のカタログに問い合わせる)`);
    // listTables がその文で問い合わせるかを、lib/ のコードのファイルの中身で見るため
    const code = walk([e2ePath('.', 'lib/').replace(/\/$/, '')]).filter((f) => CODE_EXT.test(f)).map((f) => read(f));
    if (!code.some((x) => x.includes(query))) fail(`準備情報の データ.counting.listQuery が、lib/ のコードの中にない(listTables が、この文で問い合わせる)`);
  }
  if (dbFile && dbFile !== 'なし') {
    if (!fs.existsSync(dbFile)) fail(`${dbFile}: 準備情報の データ.counting.dbFile のファイルがない(サービスは、止めるときに表の写し work/logs/counts-db.sqlite を残す)`);
    else {
      let names = null;
      try {
        const { DatabaseSync } = await import('node:sqlite');
        const db = new DatabaseSync(dbFile, { readOnly: true });
        names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
        db.close();
      } catch (e) { fail(`${dbFile}: 表の一覧を読めない(${e.message})`); }
      if (names) {
        for (const n of names) if (!tb.includes(n)) fail(`${n}: DB のファイルにあり、${file} の tables にない`);
        for (const n of tb) if (!names.includes(n)) fail(`${n}: ${file} の tables にあり、DB のファイルにない`);
      }
    }
  }
  else if (dbFile === 'なし') {
    const got = await listTablesFromDb(info);
    if (got.names) {
      for (const n of got.names) if (!tb.includes(n)) fail(`${n}: DB から取り直した表の一覧にあり、${file} の tables にない`);
      for (const n of tb) if (!got.names.includes(n)) fail(`${n}: ${file} の tables にあり、DB から取り直した表の一覧にない`);
    } else if (got.skip) notes.push(`表の一覧を取り直さなかった: ${got.skip}`);
    // 実行のたびに立てて止める環境は、止めたあとの DB に入れないので、取り直せないことを違反にしない
    else if (d?.db && info?.categories?.環境?.shape?.shape?.value === '実行のたびに立てて止める') notes.push(`表の一覧を取り直さなかった: ${got.error}(実行のたびに立てて止める環境は、実行のあとに DB がない)`);
    else fail(`${got.error}(データ.counting.dbFile が「なし」のときは、DB から表の一覧を取り直して tables と比べる)`);
  }
  if (removes) {
    const condTables = removes.map((r) => String(r?.name ?? ''));
    for (const t of condTables) if (!tb.includes(t)) fail(`${t}: 準備情報の データ.cleanupRows の表が、${file} の tables にない`);
    const rm = j.removed;
    if (!rm || typeof rm !== 'object' || Array.isArray(rm)) fail(`${file}: removed(removeLoginRows が表ごとに消した行の数)がない`);
    else for (const [k, v] of Object.entries(rm)) {
      if (!condTables.includes(k)) fail(`${k}: ${file} の removed にあり、準備情報の データ.cleanupRows にない`);
      else if (!Number.isInteger(v) || v < 0) fail(`${k}: removed の数「${v}」が 0 以上の整数でない`);
    }
  }
  return out;
}
// ── 件数の確かめ、ここまで ──

// 準備情報.json を読む。JSON でないときは、呼び出しの誤りとして止める(終了コード 2)。
const infoOf = (file) => { try { return JSON.parse(read(file)); } catch { return usage(`${file}: JSON でない`); } };
// secrets の 2 つのファイルの利用者を読む(readSecrets の users。値を持つので出さない)。ファイルを読めないときは、呼び出しの誤り(終了コード 2)として止める。
function secretUsers() {
  try { return readSecrets('.').users; } catch (e) { return usage(`secrets/ のファイルを読めない(${e.code ?? '.env の形でない'})`); }
}
// 利用者 u の ID と _ROLE の字。
const ownOf = (u) => [u.id, u.role].filter((v) => typeof v === 'string' && v !== '');
// 字 text が秘密の値 v を含むかを返す。v を含む同じ利用者の ID と _ROLE の字(own)を text から除いてから探す。
// パスワード keeper と同じ利用者の役割 shop_keeper のような、利用者自身の ID と役割の字の中の一致を違反にせず、ほかの所に出た値は今までどおり見つけるため
const hasSecret = (text, v, own) => own.filter((o) => o !== v && o.includes(v)).reduce((t, o) => t.split(o).join(''), text).includes(v);
// テストケースの JSON の行のうち、利用者のいない役割を持つ呼び名(inspectSecrets の missingByName の呼び名)を持つ行の ID の集まりを返す。JSON がないときは空。
// その ID のテストは、ログインできないので保留か未完了になり、prep と verified は、その ID の群を求めない。
function unusedIds(casesFile) {
  if (!casesFile) return new Set();
  let missing;
  try { missing = inspectSecrets('.', casesFile).missingByName; } catch (e) { return usage(`secrets/ のファイルかテストケースの JSON を読めない(${e.code ?? '.env の形でない'})`); }
  const out = new Set();
  for (const [name, ids] of needsOf(casesFile).who) if (missing[name]) ids.forEach((id) => out.add(id));
  // テストデータの計画の欄「保留にした行」の行も、群を求めない
  heldIds(casesFile).forEach((id) => out.add(id));
  return out;
}
// cases/<工程>/テストデータの計画.json の欄「保留にした行」の ID の集まりを返す。計画がないか読めないときは空。
function heldIds(casesFile) {
  if (!casesFile || casesFile === '-') return new Set();
  try {
    const stage = readJsonFile(casesFile).工程;
    return new Set(heldMap(readJsonFile(path.join('cases', stage, 'テストデータの計画.json'))).keys());
  } catch { return new Set(); }
}
// 準備情報のカテゴリー cat の配列の欄 key を返す。配列でないときは違反にし、空の配列を返す。
const listOf = (info, cat, key) => { const v = info?.categories?.[cat]?.[key]; if (Array.isArray(v)) return v; fail(`準備情報.json に、配列 ${cat}.${key} がない`); return []; };
// 行が欄 notCreated(作らない理由)を持ち、key(条件)が仮-番号を持つか。テストケースがデータを決めていない行は、作らずに残してよい。
// 仮の番号(仮-1 など)を持つ条件だけを、まだ決まっていないデータと見るため
const unmade = (key, r) => typeof r?.notCreated === 'string' && r.notCreated.trim() !== '' && /仮-\d+/.test(key ?? '');
const DONE = 'できている';
// 値を囲む ` を外した字と、中身が「<…>」の山かっこのまま(雛形の字のまま)かを見る関数。
// 雛形の山かっこは、値の全体が「<…>」で、引用符の外の中身が日本語の字(ひらがな、かたかな、漢字。語「か」を含む)を持つものとする。
// HTML のタグ(<html lang="ja">)と型(<T>)のような、引用符の外に日本語の字を持たないコードの字と、閉じるタグ「</」を持つ HTML の要素(<button>ログイン</button>)は、雛形の山かっこと見ない。
// 値を囲む ` は、読む人のための飾りで、値の字ではないので外す
const bare = (v) => String(v ?? '').trim().replace(/^`(.*)`$/u, '$1').trim();
// ひらがな、かたかな、漢字を、雛形の山かっこの中身の日本語の字として見分けるため
const JA_CHAR = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
// 値の全体が「<…>」で閉じるタグを持たず、引用符の外に日本語の字を持つものだけを雛形の山かっこと見なすため
const placeholder = (v) => { const b = bare(v); return /^<.*>$/su.test(b) && !b.includes('</') && JA_CHAR.test(b.slice(1, -1).replace(/"[^"]*"|'[^']*'/gu, '')); };
// 突き合わせの元の文で、テストケースの JSON が字のまま書いたパスワードの字の代わりに書く字。
const PASSWORD_MARK = '<パスワードの字>';
// アカウント.usersFile の値と、アカウント.addMethod の値の頭(形のファイル references/準備情報.schema.json の usersFile と addMethod と同じ)。
const USERS_FILE = 'e2e/secrets/users.env';
const ADD_METHODS = ['e2e の seed で追加する', 'サービスが起動のときに', 'テストの中で作る', '追加できない: '];
// lib/users.mjs が書き出す部品。
const USER_PARTS = ['users', 'userFor', 'credentialsFromSecrets', 'addUser', 'removeUsers'];
// アカウント.addMethod の頭のうち、追加した利用者をテストの中で作る追加の仕方。その利用者は、ログインの setup と verified の対象にしない。
const IN_TEST = 'テストの中で作る';
// ファイルのコード(注記を除いた字)が、名前を書き出す(export の const、let、function、async function か、export { … } の中の名前)かを見る。
const exports = (code, name) => new RegExp(`\\bexport\\s+(?:const|let|var|(?:async\\s+)?function\\*?)\\s+${name}\\b|\\bexport\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(code);
// lib/準備の確かめ.e2e.ts の群「[準備] テスト用の DB の操作」が持つ、題名の決まった 5 つのテスト。
const CRUD_GROUP = '[準備] テスト用の DB の操作';
const CRUD_TESTS = ['作成: 極端な値の行を追加して読める', '読み取り: 行を読み、数え、表と列の一覧を調べられる', '更新: 行の値を変えて読める', '削除: 目印を持つ行だけを消し、件数が前と同じに戻る', '誤り: 受け付けなかった行と DB の理由を返し、ほかの行を続ける'];
// lib/準備の確かめ.e2e.ts の、画面のパスを確かめる群。
const PATHS_GROUP = '[準備] 画面のパス';
// 画面の部品.components の欄 name が持つ行の種類。
const PART_KINDS = ['マウスを重ねると出る操作', '確認のダイアログ', '遅れて出る表示', '表示し終わったことの見分け方', '一覧を絞り込む操作'];

const COMMANDS = {
  // schema <place か plan か matching> <JSON>: 場所の JSON、テストデータの計画の JSON、突き合わせの JSON が、欄の抜け、空の値、決まった値の外の値、決まった欄の外の欄を持たない(check-setup-json.mjs と同じ検査)。
  schema() {
    const [kind, file] = args;
    const validators = { place: validatePlace, plan: validatePlan, matching: validateMatching };
    if (!validators[kind] || !file) usage('schema <place か plan か matching> <JSON>');
    let obj;
    try { obj = readJsonFile(file); } catch (e) { fail(e.message); return; }
    validators[kind](obj).forEach((e) => fail(`${file}: ${e}`));
  },
  // table <JSON> <見出し> [--allow-empty] [--keys <列> <基準の JSON> <基準の見出し> <基準の列>] [<列>=<正規表現> ...]
  table() {
    const [file, heading, ...rest] = args;
    if (!file || !heading) usage('table <JSON> <見出し> ...');
    const t = table(file, heading);
    let allowEmpty = false;
    for (let k = 0; k < rest.length; k++) {
      const a = rest[k];
      if (a === '--allow-empty') {
        allowEmpty = true;
      } else if (a === '--keys') {
        // --keys のあとの 4 つの引数(列、基準の JSON、基準の見出し、基準の列)を受けるため
        const [name, baseFile, baseHead, baseCol] = rest.slice(k + 1, k + 5);
        // 受けた 4 つの引数を、次の条件として読まないため
        k += 4;
        const base = values(table(baseFile, baseHead), baseCol);
        const got = values(t, name);
        for (const v of base) { const n = got.filter((x) => x === v).length; if (n !== 1) fail(`${v}: 行が ${n} 行ある(1 行のはず)`); }
        for (const v of new Set(got)) if (!base.includes(v)) fail(`${v}: 基準の表にない行`);
      } else {
        // 条件を「<列>=<正規表現>」の列の名前と正規表現に分けるため
        const m = a.match(/^([^=]+)=([\s\S]*)$/);
        if (!m) usage(`条件の形が違う: ${a}`);
        const c = col(t, m[1]);
        // 条件の正規表現を、日本語の字も 1 字として読む u の指定で作るため
        const re = new RegExp(m[2], 'u');
        // 列のすべての行の値が、条件の正規表現に合うかを見るため
        if (c >= 0) t.rows.forEach((r) => { if (!re.test(r[c] ?? '')) fail(`${r[0]}: 列「${m[1]}」が /${m[2]}/ に合わない`); });
      }
    }
    if (t.rows.length === 0 && !allowEmpty) fail(`見出し「${heading}」の表が 0 行`);
  },
  // report <report.json>...: 選んだテストのすべてが合格し、時々落ちたテストも、止まったテストもない。
  report() {
    if (args.length === 0) usage('report <report.json>...');
    for (const file of args) {
      const r = JSON.parse(read(file)).run;
      const s = r.summary;
      if (r.status !== 'passed') fail(`${file}: run.status が ${r.status}`);
      for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) fail(`${file}: summary.${k} が ${s[k]}`);
      if (s.selected === 0 || s.passed !== s.selected) fail(`${file}: summary.passed が ${s.passed}、selected が ${s.selected}`);
      if ((r.errors ?? []).length > 0) fail(`${file}: run.errors が ${r.errors.length} 件`);
    }
  },
  // prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]: 作るデータが「なし」でない行ごとに、群「[準備] <工程>-<ID>」のテストが合格。
  // テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行の ID(unusedIds)の群を求めない。
  prep() {
    const [plan, stage, report, casesFile] = args;
    if (!plan || !stage || !report) usage('prep <テストデータの計画> <工程> <report.json> [<テストケースの JSON>]');
    const skip = unusedIds(casesFile);
    const t = table(plan, '-');
    const c = col(t, '作るデータ');
    const rs = results([report]).filter((x) => x.kind === 'test');
    for (const r of t.rows) {
      if (c < 0 || r[c] === 'なし' || skip.has(r[0])) continue;
      const name = `[準備] ${stage}-${r[0]}`;
      const mine = rs.filter((x) => x.titlePath[0] === name);
      if (mine.length === 0) fail(`${r[0]}: 「${name}」のテストがない`);
      for (const x of mine) if (x.status !== 'passed') fail(`${r[0]}: ${x.status}`);
    }
  },
  // link <テストケースの JSON> <突き合わせ>: つながる前の行が「なし」の行は、つながりが「なし」。ほかの行は「合う」か「合わない」か「割れたまま」。
  // 「合わない」の行は、突き合わせの表「テストケースの修正の提案」に、同じ ID の行を持つ。
  // 「割れたまま」(判定者を追加しても同数のまま)は、setting-up-e2e-test-data の、判定の多数を決める step が今は書かない前の版の値(同数のまま残ったときは、ユーザーに続けるか中止するかを聞く)なので、値を許すだけとする。
  // 許すときは、その行が、根拠が「判定が割れたまま」で始まる同じ ID の提案の行を持つ。
  link() {
    const [casesFile, match] = args;
    if (!casesFile || !match) usage('link <テストケースの JSON> <突き合わせ>');
    const a = table(casesFile, '-');
    const b = table(match, '-');
    const prev = col(a, 'つながる前の行');
    const ln = col(b, 'つながり');
    const bid = col(b, 'ID');
    if (prev < 0 || ln < 0 || bid < 0) return;
    const p = loadTables(match).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    const pwhy = p ? p.cols.indexOf('根拠') : -1;
    const bug = b.cols.indexOf('不具合の候補');
    const split = (id) => pid >= 0 && pwhy >= 0 && p.rows.some((x) => x[pid] === id && String(x[pwhy] ?? '').startsWith('判定が割れたまま'));
    for (const r of a.rows) {
      const row = b.rows.find((x) => x[bid] === r[0]);
      if (!row) { fail(`${r[0]}: 突き合わせの行がない`); continue; }
      // 前の行につながる行だけが、つながりに「合う」「合わない」「割れたまま」のどれかを持つため
      const ok = r[prev] === 'なし' ? row[ln] === 'なし' : /^(合う|合わない|割れたまま)$/.test(row[ln]);
      if (!ok) fail(`${r[0]}: つながる前の行が「${r[prev]}」で、つながりが「${row[ln]}」`);
      if (row[ln] === '合わない' && !(pid >= 0 && p.rows.some((x) => x[pid] === r[0]))) fail(`${r[0]}: つながりが「合わない」で、表「テストケースの修正の提案」にこの ID の行がない`);
      for (const [label, v] of [['つながり', row[ln]], ['不具合の候補', bug >= 0 ? row[bug] : '']]) if (v === '割れたまま' && !split(r[0])) fail(`${r[0]}: ${label}が「割れたまま」で、表「テストケースの修正の提案」に、根拠が「判定が割れたまま」で始まるこの ID の行がない`);
    }
  },
  // undecided <テストケースの JSON> <突き合わせ>: undecidedRows の確かめ(テストケースが値か画面の URL を決めていない行が、種類「値を決めていない」と、根拠の合う提案の行を持つ)と、
  // 画面の URL を決めていない行が、試しのテストのファイル(cases/<工程>/ の 試し-<ID>.e2e.* と work/.e2e/try-files/ の 試し-<工程>-<ID>.e2e.*)を持たない確かめ。
  undecided() {
    const [casesFile, match] = args;
    if (!casesFile || !match) usage('undecided <テストケースの JSON> <突き合わせ>');
    const a = table(casesFile, '-');
    const b = table(match, '-');
    if ([['ID', a], ['前提条件', a], ['準備', a], ['手順', a], ['期待結果', a], ['種類', b], ['ID', b]].some(([n, t]) => col(t, n) < 0)) return;
    undecidedRows(a, b, loadTables(match).find((x) => x.head === 'テストケースの修正の提案')).forEach(fail);
    untriedRows(a, readJsonFile(casesFile).工程).forEach(fail);
  },
  // accounts <テストケースの JSON か -> <準備情報.json>: 準備情報の アカウント.usersFile が e2e/secrets/users.env で、アカウント.addMethod が ADD_METHODS のどれかで始まる。
  // e2e.config.ts が ./lib/users.mjs から credentialsFromSecrets を読み、credentials: credentialsFromSecrets() を持ち、process.loadEnvFile を持たない(注記を除いたコードで見る)。
  // lib/users.mjs が USER_PARTS の 5 つを書き出す。secrets の 2 つのファイルが、形の問題(inspectSecrets の problems)を持たず、合わせて 1 人以上の利用者を持つ。
  // addMethod が「テストの中で作る」で始まるときは、lib/users.mjs が loginUsers(テストの前にいる利用者)を書き出し、lib/auth.setup.e2e.ts が users でなく loginUsers を回す。
  // JSON を渡したときは、前提条件の「だれ:」の呼び名に当たる利用者のいない役割(missingRoles)がない。addMethod が「追加できない: 」で始まるときは、違反にせず「利用者のいない呼び名」として出す。
  // 仮-番号を持つ呼び名(テストケースが利用者を決めていない呼び名)は、この確かめから除く。出すのは、<名前>、呼び名、数だけ。
  async accounts() {
    const [casesFile, infoFile] = args;
    if (!casesFile || !infoFile) usage('accounts <テストケースの JSON か -> <準備情報.json>');
    const a = infoOf(infoFile)?.categories?.アカウント ?? {};
    const usersFile = bare(a.usersFile?.value);
    // 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける。
    const addMethod = bare(a.addMethod?.value).replace(/^足せない: /, '追加できない: ').replace(/^e2e の seed で足す/, 'e2e の seed で追加する');
    if (usersFile !== USERS_FILE) fail(`準備情報の アカウント.usersFile が「${usersFile}」で、${USERS_FILE} でない`);
    if (!ADD_METHODS.some((h) => addMethod.startsWith(h)) || addMethod === '追加できない:') fail(`準備情報の アカウント.addMethod が「${ADD_METHODS.join('」「')}」のどれでも始まらない(「追加できない: 」のあとには理由を書く)`);
    if (!fs.existsSync('e2e.config.ts')) fail('e2e.config.ts がない(credentialsFromSecrets で利用者を読むかを確かめられない)');
    else {
      const conf = blankCode(read('e2e.config.ts'));
      // e2e の credentials を、secrets/ の 2 つのファイルから作るため
      if (!/\bimport\s*\{[^}]*\bcredentialsFromSecrets\b[^}]*\}\s*from\s*(['"])\.\/lib\/users\.mjs\1/.test(conf)) fail('e2e.config.ts が、./lib/users.mjs から credentialsFromSecrets を import しない');
      // 読み込んだ部品を credentials に渡しているかを見るため
      if (!/\bcredentials\s*:\s*credentialsFromSecrets\s*\(\s*\)/.test(conf)) fail('e2e.config.ts が、credentials: credentialsFromSecrets() を持たない');
      // secrets/ のファイルを lib/users.mjs だけが読むようにするため
      if (/\bloadEnvFile\s*\(/.test(conf)) fail('e2e.config.ts が、process.loadEnvFile を持つ(secrets/ のファイルは lib/users.mjs だけが読む)');
    }
    if (!fs.existsSync('lib/users.mjs')) fail('lib/users.mjs がない');
    else {
      const code = blankCode(read('lib/users.mjs'));
      for (const n of USER_PARTS) if (!exports(code, n)) fail(`lib/users.mjs が、${n} を export しない`);
      if (addMethod.startsWith(IN_TEST) && !exports(code, 'loginUsers')) fail(`lib/users.mjs が、loginUsers を export しない(アカウント.addMethod が「${IN_TEST}」のときは、テストの中で作る利用者をログインの setup から外す)`);
    }
    if (addMethod.startsWith(IN_TEST)) {
      const auth = fs.existsSync('lib/auth.setup.e2e.ts') ? blankCode(read('lib/auth.setup.e2e.ts')) : '';
      // テストの中で作る利用者の setup を作り、まだいない利用者でログインする作りを見つけるため
      if (!/\bimport\s*\{[^}]*\bloginUsers\b[^}]*\}\s*from\s*(['"])\.\/users\.mjs\1/.test(auth) || /\bof\s+users\b/.test(auth)) fail(`lib/auth.setup.e2e.ts が、./users.mjs の loginUsers を回さない(アカウント.addMethod が「${IN_TEST}」のときは、テストの中で作る利用者の setup を作らない)`);
    }
    let found;
    try { found = inspectSecrets('.', casesFile === '-' ? undefined : casesFile); } catch (e) { return usage(`secrets/ のファイルかテストケースの JSON を読めない(${e.code ?? '.env の形でない'})`); }
    for (const p of found.problems) fail(`secrets/${p}`);
    // 役割の一覧が、users.env の役割と 1 行ずつ揃うかを見るため(画面を受け取るスキルが、画面を開く役割を選ぶ手がかりにする)
    const roleRows = Array.isArray(a.roles) ? a.roles.map((x) => x?.name) : [];
    for (const role of found.roles) {
      const n = roleRows.filter((x) => x === role).length;
      if (n !== 1) fail(`準備情報の アカウント.roles に、secrets/users.env の役割「${role}」の行が ${n} 行ある(1 行のはず)`);
    }
    for (const name of new Set(roleRows)) if (!found.roles.includes(name)) fail(`準備情報の アカウント.roles の行「${name}」が、secrets/users.env のどの利用者の _ROLE とも同じ字でない`);
    // 3 行がそろわない既存の利用者は、lib/users.mjs の users から除かれている。除いた利用者そのものは、違反にしない。
    if (found.excluded.length > 0 && fs.existsSync('lib/users.mjs')) {
      let loaded = null;
      try { loaded = (await import(pathToFileURL(path.resolve('lib/users.mjs')).href)).users; } catch { /* 読み込めないときは、5 つの export の確かめだけを違反にする */ }
      const left = readSecrets('.').excluded.filter((x) => Array.isArray(loaded) && loaded.some((u) => u?.name === x.name));
      for (const x of left) fail(`lib/users.mjs の users に、3 行がそろわない既存の利用者 ${x.key} がいる(ID、ROLE、PASSWORD の 3 行がそろわない利用者は、lib/users.mjs の readUsers が除く)`);
    }
    if (found.users.length + found.generated.length === 0) fail(`secrets/users.env と secrets/generated.env に、利用者が 1 人もいない(users.env が${found.usersFile === 'ない' ? 'ない' : 'ある'}、generated.env が${found.generatedFile === 'ない' ? 'ない' : 'ある'})`);
    if (casesFile === '-') return;
    for (const [role, near] of Object.entries(found.widthByRole ?? {})) notes.push(`利用者のいない呼び名: ${role}(括弧の全角と半角だけが違う _ROLE の利用者が ${near.join('、')} にいる。利用者は追加しない)`);
    // 全部の行が保留にした行である呼び名の、利用者のいない役割は、違反にせず注記に出す
    const held = heldIds(casesFile);
    const heldRoles = new Set();
    for (const [name, ids] of needsOf(casesFile).who) if (ids.length > 0 && ids.every((id) => held.has(id))) (found.missingByName?.[name] ?? []).forEach((r) => heldRoles.add(r));
    for (const role of found.missingRoles) {
      if (heldRoles.has(role)) notes.push(`利用者のいない呼び名: ${role}(この呼び名の行は、テストデータの計画の欄「保留にした行」にある)`);
      else if (addMethod.startsWith('追加できない: ')) notes.push(`利用者のいない呼び名: ${role}(アカウント.addMethod が「追加できない」)`);
      else fail(`呼び名「${role}」: _ROLE がこの呼び名の利用者が、secrets/users.env にも secrets/generated.env にもいない(テスト専用の利用者を追加する)`);
    }
  },
  // needs <テストケースの JSON> <準備情報.json> <突き合わせ>: テストケースの JSON の前提条件(形に合う行)から作った「データ:」の文ごとの ID が、
  // 準備情報の データ.requiredData(name が文と同じ 1 行の caseIds)と同じ。呼び名に当たる利用者は、accounts が見る。
  // 前提条件が形に合わない行は、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持ち、形に合う行は 1 行以上ある。
  needs() {
    const [casesFile, infoFile, match] = args;
    if (!casesFile || !infoFile || !match) usage('needs <テストケースの JSON> <準備情報.json> <突き合わせ>');
    const info = infoOf(infoFile);
    const { data, loose, formed } = needsOf(casesFile);
    if (formed === 0) fail('テストケースの JSON に、前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形の行がない');
    const p = loadTables(match).find((x) => x.head === 'テストケースの修正の提案');
    const pid = p ? p.cols.indexOf('ID') : -1;
    for (const id of loose) if (!(pid >= 0 && p.rows.some((x) => x[pid] === id))) fail(`${id}: 前提条件が「だれ: 〜。画面: 〜。データ: 〜。」の形でなく、突き合わせの表「テストケースの修正の提案」にこの ID の行がない`);
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const check = (label, rows0, keyName, want, one) => {
      for (const [k, ids] of want) {
        const rows = rows0.filter((r) => r[keyName] === k);
        // 同じ条件の 2 行以上の ID も合わせ、並びの順によらずに比べるため
        const got = [...new Set(rows.flatMap((r) => (Array.isArray(r.caseIds) ? r.caseIds : [])))].sort();
        // 並びの順によらずに比べるため
        const exp = [...ids].sort();
        if (rows.length === 0) fail(`${label}「${k}」の行がない(テストケースの JSON の ${exp.join('、')} が使う)`);
        else if (one && rows.length > 1) fail(`${label}「${k}」の行が ${rows.length} 行ある(1 行のはず)`);
        else if (!same(got, exp)) fail(`${label}「${k}」の欄 caseIds が ${got.join('、') || '空'} で、テストケースの JSON から作った ${exp.join('、')} と違う`);
      }
      for (const r of rows0) if (!want.has(r[keyName])) fail(`${label}「${r[keyName]}」は、テストケースの JSON の前提条件にない`);
    };
    // 先に準備したほかの工程の行(stageRows)は比べない。
    check('要るデータの条件(データ.requiredData)', stageRows(listOf(info, 'データ', 'requiredData'), data, casesFile), 'name', data, true);
  },
  // verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]: secrets の 2 つのファイルの利用者ごとに、
  // 題名「<利用者の名前> でログインする」のテストが合格している。アカウント.addMethod が「テストの中で作る」で始まるときは、generated.env の利用者
  // (テストの中で作るので、ログインの setup を持たない利用者)を求めず、users.env の利用者だけを見る。データ.requiredData の欄 status が、すべての行で「できている」で、行ごとに根拠のテストが合格している。
  // 要るデータの行の根拠は、欄 caseIds の ID ごとの群「[準備] <工程>-<ID>」で、群のテストがすべて合格し、題名「手順の最初の画面に対象のデータが出る」か「読む手段で対象のデータを読める」のテストを持つ。
  // 条件が仮-番号を持ち、欄 notCreated を持つ行(テストケースがデータを決めていない行)は、作らずに残してよい。仮-番号を持たない行の notCreated は違反。
  // テストケースの JSON を渡したときは、呼び名に当たる利用者のいない行の ID(unusedIds)の群を求めず、欄 caseIds のすべてがその ID の要るデータの行は、状態も求めない。
  // 工程が - のとき(JSON を渡さない setting-up-e2e-test-harness)は、利用者のログインだけを確かめ、データ.requiredData の行を確かめない。
  verified() {
    const [infoFile, stage, setup, prepReport, casesFile] = args;
    if (!infoFile || !stage || !setup || !prepReport) usage('verified <準備情報.json> <工程か -> <setup の report.json> <prep の report.json> [<テストケースの JSON>]');
    const info = infoOf(infoFile);
    const rs = results([setup, prepReport]);
    const title = (x) => x.titlePath[x.titlePath.length - 1];
    // 要るデータの「できている」の根拠にする 2 つのテストの題名を決めるため
    const EVIDENCE = ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'];
    const users = secretUsers();
    if (users.length === 0) fail('secrets/users.env と secrets/generated.env に、利用者が 1 人もいない');
    const inTest = bare(info?.categories?.アカウント?.addMethod?.value).startsWith(IN_TEST);
    for (const u of users.filter((x) => !(inTest && x.file === 'generated.env'))) if (!rs.some((x) => title(x) === `${u.name} でログインする` && x.status === 'passed')) fail(`${u.file} の ${u.key}: 合格した「${u.name} でログインする」のテストが report にない`);
    if (stage === '-') return;
    const skip = unusedIds(casesFile);
    // テストケースの JSON を渡したときは、先に準備したほかの工程の行(stageRows)も求めない。
    const required = listOf(info, 'データ', 'requiredData');
    for (const r of casesFile ? stageRows(required, needsOf(casesFile).data, casesFile) : required) {
      const ids = Array.isArray(r.caseIds) ? r.caseIds : [];
      if (r.notCreated !== undefined && !unmade(r.name, r)) fail(`データ.requiredData ${ids.join('、')}: 欄 notCreated を持ち、条件「${r.name}」が仮-番号を持たない`);
      const live = ids.filter((id) => !skip.has(id));
      if (unmade(r.name, r) || (ids.length > 0 && live.length === 0)) continue;
      if (r.status !== DONE) { fail(`データ.requiredData ${ids.join('、')}: 状態が「${r.status}」`); continue; }
      for (const id of live) {
        const mine = rs.filter((x) => x.titlePath[0] === `[準備] ${stage}-${id}`);
        if (mine.length === 0 || !mine.every((x) => x.status === 'passed') || !mine.some((x) => EVIDENCE.includes(title(x)))) fail(`データ.requiredData ${id}: 状態が「${DONE}」で、群「[準備] ${stage}-${id}」に、すべて合格し「${EVIDENCE.join('」か「')}」を持つテストがない`);
      }
    }
  },
  // proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>: 表「テストケースの修正の提案」の列「承認」が、空か、前の写しの同じ ID、元の文、直す案の行と同じ「する」か「しない」である。
  // 前の写しで承認を持つ行は、今の表に同じ 3 つの組と同じ承認の行を持つ。同じ ID の行の元の文か直す案が変わったときは、違反にせず「承認が外れた提案」として出す。
  // 前の写しがないときと、前の写しが見出し「テストケースの修正の提案」の表を持たないときは、違反とする(作業のフォルダを書く step の prepare-e2e-folder.mjs は、突き合わせがまだないときも、見出しと列の行だけの前の写しを作る)。
  // 元の文が、テストケースの JSON の同じ ID の行にない提案(人が designing-black-box-test-cases で元の JSON を直したか、行を消した提案)と、画面の URL を決めていない提案のうち、元の JSON がその画面の URL を決めたものを「元の JSON で片づいた提案」と呼ぶ。
  // 前の写しで承認を持つ行が、元の JSON で片づいた提案なら、今の表から消えてよく、違反にせず「元の JSON で片づいた提案」として出す。
  // 今の表で承認を持つ行が、元の JSON で片づいた提案なら、違反とする(承認が「する」の行が残ると、automating-e2e-test-execution の、承認が「する」の提案を数える step が中止し続ける)。
  proposals() {
    const [match, prev, casesFile] = args;
    if (!match || !prev || !casesFile) usage('proposals <突き合わせ> <前の突き合わせの写し> <テストケースの JSON>');
    const H = 'テストケースの修正の提案';
    // 前の突き合わせの行と、ID、元の文、直す案の 3 つの列の字で同じ行かを見るため
    const KEY = ['ID', '元の文', '直す案'];
    const t = table(match, H);
    const ac = col(t, '承認');
    if (ac < 0 || KEY.map((n) => col(t, n)).some((c) => c < 0)) return;
    const key = (tb, r) => KEY.map((n) => r[tb.cols.indexOf(n)] ?? '').join('\u0000');
    const idOf = (tb, r) => r[tb.cols.indexOf('ID')];
    const mt = table(casesFile, '-');
    const mi = mt.cols.indexOf('ID');
    // 元の文の字「<パスワードの字>」は、テストケースの JSON が字のまま書いたパスワードを写さずに置き換えた字で、JSON と比べるときは、空でない字の並び(空白を含む)に当たるものとする。
    const inMd = (text, from) => new RegExp(from.split(PASSWORD_MARK).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?'), 'u').test(text);
    const settled = (tb, r) => { const row = mi < 0 ? undefined : mt.rows.find((x) => x[mi] === idOf(tb, r)); const from = r[tb.cols.indexOf('元の文')] ?? ''; return !row || !inMd(rowHaystack(row), from) || urlDecided(row, from, r[tb.cols.indexOf('根拠')] ?? ''); };
    for (const r of t.rows) if ((r[ac] ?? '') !== '' && settled(t, r)) fail(`${idOf(t, r)}: 承認が「${r[ac]}」で、元の文が ${casesFile} の同じ ID の行にないか、画面の URL が決まった(元の JSON で片づいた提案は、今の突き合わせから消す)`);
    if (!fs.existsSync(prev)) { fail(`${prev}: 前の突き合わせの写しがない(作業のフォルダを書く step の prepare-e2e-folder.mjs が、突き合わせの写しか、見出しと列の行だけの写しを作る)`); return; }
    const p = loadTables(prev).find((x) => x.head === H);
    if (!p || ![...KEY, '承認'].every((n) => p.cols.includes(n))) { fail(`${prev}: 見出し「${H}」の下に、列 ID、元の文、直す案、承認の表がない`); return; }
    const pa = p.cols.indexOf('承認');
    for (const r of t.rows) {
      const v = r[ac] ?? '';
      if (v === '') continue;
      const before = p.rows.find((x) => key(p, x) === key(t, r));
      // 承認の値の形を確かめるため
      if (!/^(する|しない)$/.test(v)) fail(`${idOf(t, r)}: 承認が「${v}」で、「する」か「しない」か未承認でない`);
      else if (!before) fail(`${idOf(t, r)}: 承認が「${v}」で、前の突き合わせに ID、元の文、直す案が同じ行がない(このスキルが追加する行の承認は 未承認 にする)`);
      else if ((before[pa] ?? '') !== v) fail(`${idOf(t, r)}: 承認が「${v}」で、前の突き合わせの同じ行の承認「${before[pa] ?? ''}」と違う`);
    }
    for (const x of p.rows) {
      const v = x[pa] ?? '';
      if (v === '') continue;
      const now = t.rows.find((r) => key(t, r) === key(p, x));
      if (now && (now[ac] ?? '') === v) continue;
      if (!now && settled(p, x)) { notes.push(`元の JSON で片づいた提案: ${idOf(p, x)}(前の承認「${v}」。元の文が元の JSON の同じ ID の行にないか、画面の URL が決まった)`); continue; }
      if (!now && t.rows.some((r) => idOf(t, r) === idOf(p, x))) { notes.push(`承認が外れた提案: ${idOf(p, x)}(前の承認「${v}」。元の文か直す案が変わった)`); continue; }
      fail(`${idOf(p, x)}: 前の突き合わせの承認「${v}」の行が、${now ? '承認を 未承認 か別の値にして' : '消されて'}、今の突き合わせに残っていない`);
    }
  },
  // urls <テストケースの JSON か -> <準備情報.json>: lib/、cases/、work/.e2e/try-files/ の中の、コードの拡張子のすべてのファイル(lib/auth.setup.e2e.ts を含む)を、
  // 準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。
  // JSON の引数が - のとき(JSON を渡さない setting-up-e2e-test-harness)は、テストケースの行がないものとして確かめる(auth.setup は準備情報の 2 つの URL だけを開き、ほかのファイルは URL を開かない)。
  urls() {
    // 列「手順」と「準備」の位置を、この順で受けるため
    const casesOf = (t, ic, pc) => { const [sc, rc] = [t.cols.indexOf('手順'), t.cols.indexOf('準備')]; return t.rows.map((r) => ({ id: r[ic], pre: r[pc] ?? '', steps: (r[sc] ?? '').replaceAll('<br>', ' '), prep: r[rc] ?? '' })); };
    const [casesFile, infoFile] = args;
    if (!casesFile || !infoFile) usage('urls <テストケースの JSON か -> <準備情報.json>');
    const info = infoOf(infoFile);
    const login = loginUrlsFrom(info);
    const screens = screenUrlMap(info);
    const files = walk(URL_ROOTS.map((r) => path.join(...r.split('/'))), null)
      .filter((f) => CODE_EXT.test(f))
      .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
    if (casesFile === '-') { checkOpenUrls({ stage: '-', cases: [], files, login }).forEach(fail); return; }
    // 1 行目の見出し「# <工程>のテストケース」から、テストのファイルのパスに入れる工程を取り出すため
    let stage;
    try { stage = readJsonFile(casesFile).工程; } catch (e) { usage(e.message); }
    if (typeof stage !== 'string' || stage === '') usage(`テストケースの JSON の欄「工程」が空か、文字列でない: ${casesFile}`);
    const t = table(casesFile, '-');
    const ic = col(t, 'ID');
    const pc = col(t, '前提条件');
    if (ic < 0 || pc < 0) return;
    // try-files のファイルの持ち主の工程を引くため
    const tryOwner = (f) => (path.posix.dirname(f.path) === 'work/.e2e/try-files' ? tryFileOwner(path.posix.basename(f.path), f.text) : null);
    // 先に準備したほかの工程の置き場(cases/<ほかの工程>/)のファイルと、その工程の試しのファイルは、その工程の場所のファイルが指すテストケースの JSON の行で確かめる。
    // 場所のファイルか JSON を読めない置き場のファイルは、いまの工程の行で確かめる(ID を持たないので、URL を開くと違反になる)。
    for (const d of fs.existsSync('cases') ? fs.readdirSync('cases') : []) {
      if (d === stage) continue;
      let other;
      try { other = jsonTables(JSON.parse(fs.readFileSync(path.join('cases', d, 'テストケースの場所.json'), 'utf8'))['テストケースの JSON'].trim())[0]; } catch { continue; }
      if (!other) continue;
      const [oi, op] = [other.cols.indexOf('ID'), other.cols.indexOf('前提条件')];
      if (oi < 0 || op < 0) continue;
      const theirs = files.filter((f) => f.path.startsWith(`cases/${d}/`) || tryOwner(f)?.stage === d);
      checkOpenUrls({ stage: d, cases: casesOf(other, oi, op), files: theirs, login, screens }).forEach(fail);
      for (const f of theirs) files.splice(files.indexOf(f), 1);
    }
    const cases = casesOf(t, ic, pc);
    checkOpenUrls({ stage, cases, files, login, screens }).forEach(fail);
  },
  // counts <counts.json> <report.json> <準備情報.json>: checkCounts の確かめ(件数が前とあとで同じで、表の一覧が DB のカタログから取ったもので、
  // 消した行が準備情報の データ.cleanupRows の表の行)。counts.json がないときも不合格にする。
  async counts() {
    const [file, report, infoFile] = args;
    if (!file || !report || !infoFile) usage('counts <counts.json> <report.json> <準備情報.json>');
    (await checkCounts(file, report, infoFile)).forEach(fail);
  },
  // secrets [<テストケースの JSON>]: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_ID と _PASSWORD の 6 文字以上の値を、
  // info/、lib/、cases/、reports/、e2e.config.ts、work/.e2e/try-files/ から探し、ファイルと種類の数だけを出す。テストケースの JSON を渡したときは、そのファイルだけを探す先から外す。
  // 同じ <名前> が 2 つのファイルの両方にあるときと、git のリポジトリの中で secrets/ が git の除外にないときも違反にする。
  secrets() {
    const [casesFile] = args;
    const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
    const skip = casesFile ? real(casesFile) : null;
    const users = secretUsers();
    const inUsers = new Set(users.filter((u) => u.file === 'users.env').map((u) => u.key));
    for (const u of users) if (u.file === 'generated.env' && inUsers.has(u.key)) fail(`${u.key}: secrets/users.env と secrets/generated.env の両方にある(1 か所だけに置く)`);
    const inRepo = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status === 0;
    // secrets/ のフォルダが除外に当たるかを聞くのは、*.env のような行だけがあるときに、secrets/ のほかのファイルが git に載るのを見つけるため。users.env も聞くのは、git に載せたあとのファイルを見つけるため
    if (inRepo && (spawnSync('git', ['check-ignore', '-q', '--no-index', 'secrets/']).status !== 0 || spawnSync('git', ['check-ignore', '-q', 'secrets/users.env']).status !== 0)) fail('secrets/ が git の除外にない(git の除外に、git のルートからのパスで e2e/secrets/ を追加する)');
    // 追加した利用者の ID は、利用者の名前と同じ字になる(E2E_ADMIN の ID と名前は e2e-admin)。名前は出してよい字なので、名前と同じ ID は探さない。
    const vals = users.flatMap((u) => [u.id === u.name ? '' : u.id, u.password].filter((v) => typeof v === 'string' && v.length >= 6).map((v) => [v, ownOf(u)]));
    for (const f of walk(['info', 'lib', 'cases', 'reports', 'e2e.config.ts', path.join('work', '.e2e', 'try-files')])) {
      if (skip && real(f) === skip) continue;
      let s;
      try { s = fs.readFileSync(f, 'utf8'); } catch { continue; }
      const n = new Set(vals.filter(([v, own]) => hasSecret(s, v, own)).map(([v]) => v)).size;
      if (n > 0) fail(`${f}: 秘密の値が ${n} 種類ある`);
    }
  },
  // passwords <準備情報.json>: secrets/users.env と secrets/generated.env の E2E_USER_<名前>_PASSWORD の値(空でないもの)が、
  // 利用者の名前と _ROLE の値、lib/ と cases/ の下の *.e2e.ts のテストの題名(test(、test.setup(、describe( の最初の文字列)、準備情報のすべての文字の値のどれかに、
  // 部分の字として含まれるときに(テストの題名のほかの場所では、同じ利用者の ID と _ROLE の字の中の一致を、hasSecret で数えない)、<名前> と、当たった場所(利用者の名前か役割か、準備情報の欄の道筋か、ファイルと行)だけを出して不合格にする。当たった字は、パスワードを含むので出さない。
  passwords() {
    const [infoFile] = args;
    if (!infoFile) usage('passwords <準備情報.json>');
    const info = infoOf(infoFile);
    const users = secretUsers();
    const pws = users.filter((u) => typeof u.password === 'string' && u.password !== '').map((u) => [`E2E_USER_${u.key}_PASSWORD`, u.password, ownOf(u)]);
    const places = [];
    for (const u of users) {
      places.push([`${u.file} の ${u.key} の利用者の名前`, u.name]);
      if (u.role) places.push([`${u.file} の ${u.key} の _ROLE`, u.role]);
    }
    for (const f of walk(['lib', 'cases']).filter((x) => x.endsWith('.e2e.ts'))) {
      const text = fs.readFileSync(f, 'utf8');
      // テストの題名にパスワードの値が含まれていないかを見て、当たった字でなくファイルと行を出すため
      // e2e は、題名の中のパスワードと同じ字を伏せ字にして題名が合わなくなるので、題名は同じ利用者の字を除かずに見る(3 つ目の値 true)
      for (const m of text.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) places.push([`${f}:${text.slice(0, m.index).split('\n').length} のテストの題名`, m[2], true]);
    }
    (function strings(v, p) {
      if (typeof v === 'string') { if (v) places.push([`準備情報の文字 ${p}`, v]); }
      else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${p}.${k}`);
    })(info, '$');
    const seen = new Set();
    for (const [name, val, own] of pws) {
      for (const [where, text, title] of places) {
        if (!(title ? text.includes(val) : hasSecret(text, val, own))) continue;
        const msg = `パスワードの変数 ${name} の値が、${where} に含まれる(当たった字は出さない。そのパスワードか、名前か役割か題名を変える)`;
        if (!seen.has(msg)) { seen.add(msg); fail(msg); }
      }
    }
  },
  // pins: 版が固定の形で、lockfile と同じで、.npmrc が 2 つの設定を持つ。
  // node_modules が、環境に既に入っている e2e の node_modules へのリンクのとき(e2e を入れる step の、既に入っている e2e を使う形)は、package-lock.json を求めず、
  // リンク先の node_modules/<名前>/package.json の版が、package.json の版と同じかを見る(package-lock.json があるときは、それとも比べる)。
  pins() {
    const p = JSON.parse(read('package.json'));
    const deps = { ...p.dependencies, ...p.devDependencies };
    let linked = false;
    try { linked = fs.lstatSync('node_modules').isSymbolicLink(); } catch { linked = false; }
    const lock = linked && !fs.existsSync('package-lock.json') ? null : JSON.parse(read('package-lock.json'));
    if (!deps.e2e) fail('package.json に e2e がない');
    for (const [n, v] of Object.entries(deps)) {
      // ^ や ~ のない版で、入る部品の版を 1 つに決めるため
      if (!/^\d+\.\d+\.\d+$/.test(v)) fail(`package.json: ${n} の版「${v}」が、^ や ~ のない版の形でない`);
      if (lock) {
        const got = lock.packages?.[`node_modules/${n}`]?.version;
        if (got !== v) fail(`package-lock.json: ${n} の版が ${got}`);
      }
      if (linked) {
        let got;
        try { got = JSON.parse(fs.readFileSync(path.join('node_modules', n, 'package.json'), 'utf8')).version; } catch { got = undefined; }
        if (got !== v) fail(`node_modules(環境の node_modules へのリンク): ${n} の版が ${got}`);
      }
    }
    const rc = read('.npmrc').split('\n').map((s) => s.trim());
    for (const k of ['save-exact=true', 'engine-strict=true']) if (!rc.includes(k)) fail(`.npmrc に ${k} がない`);
  },
  // telemetry: 保存した利用データの送信の設定が止めた状態で、e2e の telemetry の出力が Status: disabled を持つ。
  telemetry() {
    const j = JSON.parse(read('.config/e2e/telemetry.json'));
    if (j.enabled !== false) fail('.config/e2e/telemetry.json の enabled が false でない');
    const r = spawnSync(process.execPath, ['lib/run-e2e.mjs', 'telemetry'], { encoding: 'utf8' });
    // 送信が止まっていることを確かめるため
    if (r.status !== 0 || !/Status: disabled/.test(r.stdout ?? '')) fail('e2e の telemetry の出力が「Status: disabled」を持たない');
  },
  // tryfiles [<工程>]: cases/<工程>/ に、名前が「試し-」で始まるファイルがない。<工程> を渡すと、ほかの工程の残りにそう書く。
  tryfiles() {
    const [stage] = args;
    const dirs = fs.existsSync('cases') ? fs.readdirSync('cases').map((d) => `cases/${d}`).filter((d) => fs.statSync(d).isDirectory()) : [];
    for (const d of dirs) for (const f of fs.readdirSync(d).filter((n) => n.startsWith('試し-'))) fail(`${d}/${f}: 試しのファイルが残っている${stage && d !== `cases/${stage}` ? '(ほかの工程の残り。その工程の準備で移すか、e2e のフォルダの外に移す)' : ''}`);
  },
  // crud <report.json>: 群「[準備] テスト用の DB の操作」が、題名の決まった 5 つのテストを持ち、群のテストがすべて合格している。
  crud() {
    const [report] = args;
    if (!report) usage('crud <report.json>');
    const mine = results([report]).filter((x) => x.kind === 'test' && x.titlePath[0] === CRUD_GROUP);
    // 前の版が書いた題名(「足して読める」)も受け付ける。
    for (const t of CRUD_TESTS) if (!mine.some((x) => x.titlePath[x.titlePath.length - 1].replace('行を足して読める', '行を追加して読める') === t)) fail(`群「${CRUD_GROUP}」に、テスト「${t}」がない`);
    for (const x of mine) if (x.status !== 'passed') fail(`${x.titlePath.join(' > ')}: ${x.status}`);
  },
  // paths <report.json> <準備情報.json>: 準備情報の 画面.screens の url と、「なし」でない ログイン.urls の 2 つの URL(どれも値の入る区切り :名前 を持たないもの)の 1 つずつに、
  // 群「[準備] 画面のパス」の合格したテスト「<パス> を開ける」がある(テストは、起動したアプリにそのパスをログインしないで HTTP で取りにいき、応答が 404 のときだけ落ちる)。
  paths() {
    const [report, infoFile] = args;
    if (!report || !infoFile) usage('paths <report.json> <準備情報.json>');
    const c = infoOf(infoFile)?.categories ?? {};
    const urls = c.ログイン?.urls ?? {};
    // 雛形 lib/準備の確かめ.e2e.ts の群と同じ選び方で、確かめるパスを決めるため
    const want = [...new Set([...(c.画面?.screens ?? []).map((s) => s.url), urls.loginUrl?.value, urls.homeUrl?.value])]
      // 「なし」の url と、「/:名前」の形の可変の部分を持つ url を、確かめるパスから外すため
      .filter((u) => typeof u === 'string' && u !== 'なし' && !/\/:[^/]/u.test(u));
    const mine = results([report]).filter((x) => x.kind === 'test' && x.titlePath[0] === PATHS_GROUP);
    for (const p of want) {
      const t = mine.find((x) => x.titlePath[x.titlePath.length - 1] === `${p} を開ける`);
      if (!t) fail(`${p}: 群「${PATHS_GROUP}」に、テスト「${p} を開ける」がない`);
      else if (t.status !== 'passed') fail(`${p}: テスト「${p} を開ける」が ${t.status}(アプリがこのパスで開けない)`);
    }
  },
  // teardown <準備情報.json>: lib/users.mjs が addUser と removeUsers を書き出し、lib/services/ のコードが、終わりの件数(after)を書いたあとで removeUsers を呼ぶ。
  // removeUsers は、secrets/generated.env の利用者(追加した利用者)だけを消す(lib/users.mjs の雛形のとおり)。
  // 2 つの関数は、lib/data.ts の DB の操作と同じ接続を引数で受け、サービスは、その接続を渡して呼ぶ(addUser(<役割>, db)、removeUsers(db))。
  // 環境.shape.shape が「実行のたびに立てて止める」のときは、テスト用の DB を消す。sqlite は、試しを実行したあとに DB のファイル(データ.db.command)が残っていず、
  // 表の写し(データ.counting.dbFile)を持つ。ほかの DB は、lib/services/ のコードが、ボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)を持つ。
  teardown() {
    const [file] = args;
    if (!file) usage('teardown <準備情報.json>');
    const c = infoOf(file).categories ?? {};
    const users = fs.existsSync('lib/users.mjs') ? blankCode(read('lib/users.mjs')) : '';
    for (const n of ['addUser', 'removeUsers']) {
      if (!exports(users, n)) fail(`lib/users.mjs: 追加した利用者を${n === 'addUser' ? '追加する' : '消す'}関数 ${n} を export しない`);
      // 利用者を、lib/data.ts の DB の操作と同じ接続で追加して消すため
      else if (!new RegExp(`\\bfunction\\s+${n}\\s*\\(\\s*[A-Za-z_$]|\\b${n}\\s*=\\s*(?:async\\s*)?\\(\\s*[A-Za-z_$]`).test(users)) fail(`lib/users.mjs: ${n} が、DB の接続を受ける引数を持たない(lib/data.ts の DB の操作と同じ接続を受ける)`);
    }
    const svc = walk([path.join('lib', 'services')]).filter((f) => CODE_EXT.test(f)).map((f) => [f.split(path.sep).join('/'), blankCode(read(f))]);
    // 止まるときに追加した利用者を消すサービスがあるかを見るため
    const calls = svc.filter(([, s]) => /removeUsers\s*\(/.test(s));
    if (calls.length === 0) fail('lib/services/: removeUsers を呼ぶサービスがない(止まるときに、追加した利用者を消す)');
    // 接続を受ける関数を、接続なしで呼ぶサービスを見つけるため
    for (const [f, s] of svc) for (const m of s.matchAll(/\b(addUser|removeUsers)\s*\(\s*\)/g)) fail(`${f}: ${m[1]} を、DB の接続を渡さずに呼んでいる(${m[1] === 'addUser' ? 'addUser(<役割>, db)' : 'removeUsers(db)'} の形で呼ぶ)`);
    for (const [f, s] of calls) if (s.lastIndexOf('removeUsers(') < s.lastIndexOf('after')) fail(`${f}: removeUsers を、終わりの件数(after)を書く前に呼んでいる(件数の確かめの前と後がずれる)`);
    if (c.環境?.shape?.shape?.value !== '実行のたびに立てて止める') return;
    const kind = c.データ?.db?.kind?.value;
    if (kind === 'sqlite') {
      const live = String(c.データ?.db?.command?.value ?? '').trim();
      const copy = String(c.データ?.counting?.dbFile?.value ?? '').trim();
      if (live && fs.existsSync(live)) fail(`${live}: テスト用の DB のファイルが、止めたあとに残っている(サービスは、表の写しを作ってから消す)`);
      if (!copy || copy === 'なし' || copy === live) fail(`${file}: データ.counting.dbFile が、表の写し(例: work/logs/counts-db.sqlite)を指していない`);
      return;
    }
    const all = svc.map(([, s]) => s).join('\n');
    // 止めるときにテスト用の DB をボリュームごと消すかを見るため
    if (!/\bdown\b[\s\S]{0,80}?(['"\s]-v\b|--volumes)|volume['"]?\s*,\s*['"]rm\b|volume rm\b|\bsupabase\b[\s\S]{0,40}?\bstop\b[\s\S]{0,80}?--no-backup\b/.test(all)) fail('lib/services/: 止めるときに、テスト用の DB をボリュームごと消すコマンド(down -v か --volumes か volume rm か supabase stop … --no-backup)がない');
  },
  // info <準備情報.json>: 準備情報が references/準備情報.schema.json の形(16 のカテゴリー、欄、状態の 3 つの値、根拠、題名)に合い、
  // 画面の部品.components の name が PART_KINDS の 5 つを持ち、画面の言語が BCP 47 の語で、configSpec がその locale を持ち、
  // データ.db の checkColumn が「<表>: <文字の列>」の形で、marker が E2E- で始まり、どの文字列の値も「<…>」の雛形の字のままでない。
  async info() {
    const [file] = args;
    if (!file) usage('info <準備情報.json>');
    const data = infoOf(file);
    const { validate } = await import(new URL('./build-preparation-info.mjs', import.meta.url).href);
    const { fillEmpty } = await import(new URL('./read-preparation-info.mjs', import.meta.url).href);
    // 前の版が空の字で書いた値では止まらないように、埋めてから確かめる
    const errs = validate(fillEmpty(data).data);
    errs.forEach((e) => fail(`${file}: ${e}`));
    if (errs.length > 0) return;
    const c = data.categories;
    for (const k of PART_KINDS) if (!c.画面の部品.components.some((r) => r.name.includes(k))) fail(`画面の部品.components に、name が「${k}」を持つ行がない`);
    const lang = c.画面.language.locale.value;
    // e2e.config.ts の locale に渡せる BCP 47 の語にするため
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang)) fail(`画面.language.locale が「${lang}」で、ja-JP のような BCP 47 の語でない`);
    else if (!c.画面.language.configSpec.value.includes(`locale: '${lang}'`)) fail(`画面.language.configSpec が、locale: '${lang}' を持たない`);
    const use = c.データ.db.checkColumn.value;
    // lib/準備の確かめ.e2e.ts が使う表と列を、欄から 1 つに決めるため
    if (!/^[^:\s][^:]*:\s*\S/u.test(use)) fail(`データ.db.checkColumn が「${use}」で、「<表>: <文字の列>」の形でない`);
    const mark = c.データ.db.marker.value;
    if (!mark.startsWith('E2E-')) fail(`データ.db.marker が「${mark}」で、E2E- で始まらない`);
    (function walkValue(v, p) {
      if (typeof v === 'string') { if (placeholder(v)) fail(`${p}: 中身が「<…>」のまま`); }
      else if (Array.isArray(v)) v.forEach((x, i) => walkValue(x, `${p}[${i}]`));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkValue(x, `${p}.${k}`);
    })(data, '$');
  },
  // parts <準備情報.json>: 欄「プロジェクトが持つ部品」の 1 件ごとに、ファイルがあり、頭に雛形の名前と版の行とプロジェクトの行を持ち、版が欄 version と同じで、
  // lastCheck が決まった形であることと、lib/ と screens/ の下の、頭にプロジェクトの行を持つファイルが、すべて一覧にあることを確かめる。
  parts() {
    const [file] = args;
    if (!file) usage('parts <準備情報.json>');
    const list = infoOf(file)['プロジェクトが持つ部品'];
    if (!Array.isArray(list)) { fail(`${file}: 欄「プロジェクトが持つ部品」がない`); return; }
    const PROJECT = '// プロジェクトが持つ。スキルは上書きしない';
    // 頭の行を、プロジェクトの行と雛形の行を置く頭の 5 行の中だけで探すため
    const head = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').slice(0, 5) : null);
    for (const x of list) {
      const h = head(x.file);
      if (!h) { fail(`${x.file}: 一覧にあるのに、ファイルがない`); continue; }
      if (!h.includes(PROJECT)) fail(`${x.file}: 頭に行「${PROJECT}」がない`);
      // 頭の行「// 雛形: <雛形の名前> <版>」から、書いたときの雛形の版を読むため
      const m = h.join('\n').match(/^\/\/ 雛形: (.*) ([0-9]+\.[0-9]+\.[0-9]+)$/m);
      // 雛形から書いていないファイル(automating-e2e-test-execution が追加した部品など)は、一覧の版が「なし」で、頭に雛形の行を持たない
      if (!m && x.version !== 'なし') fail(`${x.file}: 頭に行「// 雛形: <雛形の名前> <版>」がない`);
      else if (!m) { /* 版「なし」は、比べる版がない */ }
      else if (m[2] !== x.version) fail(`${x.file}: 頭の版 ${m[2]} が、一覧の版 ${x.version} と違う`);
      // 最後に確かめた結果を、形のファイル references/準備情報.schema.json の lastCheck と同じ 3 つの形に限るため
      if (!/^(合格|未確認|不合格: .+)$/.test(x.lastCheck ?? '')) fail(`${x.file}: 最後に確かめた結果「${x.lastCheck}」が、合格、未確認、「不合格: <理由>」のどれでもない`);
    }
    const listed = new Set(list.map((x) => x.file));
    for (const root of ['lib', 'screens']) for (const p of walk([root])) if ((head(p) || []).includes(PROJECT) && !listed.has(p.split(path.sep).join('/'))) fail(`${p}: プロジェクトが持つファイルなのに、欄「プロジェクトが持つ部品」にない`);
  },
};

if (!COMMANDS[cmd]) usage(`確かめの名前「${cmd}」がない`, `確かめの名前を ${Object.keys(COMMANDS).join('、')} のどれかにして実行し直す`);
// 確かめの名前ごとの直し方。失敗の最後の行に出し、直す箇所は、その上の行が挙げる
const FIX = {
  schema: '上の行が挙げた JSON の欄を、リファレンス「テストデータの計画と突き合わせの形」の決まった形に合わせて直す',
  table: '上の行が挙げた表のファイルの行と列を、リファレンス「テストデータの計画と突き合わせの形」の雛形に合わせて直す',
  report: 'e2e の実行の結果(report.json)の落ちたテストを、落ちた理由から直し、同じコマンドで実行し直す',
  prep: '上の行が挙げた ID の群を、cases/<工程>/準備の確かめ.e2e.ts に追加するか直し、npm run prep:check -- lib/ cases/<工程>/ を実行し直す',
  link: '上の行が挙げた ID の行の列「つながり」と、表「テストケースの修正の提案」の行を、リファレンス「テストデータの計画と突き合わせの形」に合わせて直す',
  undecided: '上の行が挙げた ID の種類と提案の行を直し、試しのファイルがあれば消す',
  accounts: '上の行が挙げた e2e.config.ts、lib/users.mjs、secrets/ のファイルを、リファレンス「準備のファイルの書き方」の章「lib/users.mjs の雛形」に合わせて直す',
  needs: '上の行が挙げた info/準備情報.json の データ.requiredData の行を、元の JSON の前提条件に合わせて直す',
  verified: '上の行が挙げた利用者かデータの確かめのテストを直して合格させ、info/準備情報.json の状態を直す',
  proposals: '上の行が挙げた ID の行の承認、元の文、直す案を、前の写しの同じ行に合わせて戻す',
  urls: '上の行が挙げたファイルの URL を開く呼び出しを、前提条件の「画面:」の URL 1 つだけの形に直す',
  counts: '上の行が挙げた件数か info/準備情報.json の データ.counting と データ.cleanupRows を、work/logs/counts.json に合わせて直し、サービスを直して実行し直す',
  secrets: '上の行が挙げたファイルから秘密の値を消し、git の除外に、git のルートからのパスで e2e/secrets/ を追加する',
  passwords: '上の行が挙げた場所の題名か準備情報の値を変えるか、使う人にパスワードを変えてもらう',
  pins: 'package.json と package-lock.json と .npmrc の版を、^ と ~ のない同じ版にそろえて入れ直す',
  telemetry: 'lib/run-e2e.mjs と .config/e2e/telemetry.json を、利用データの送信を止める形に直す',
  tryfiles: 'cases/<工程>/ の「試し-」で始まるファイルを work/.e2e/try-files/ に 試し-<工程>-<ID>.e2e.ts の名前で移し、import のパスの頭を ../../../lib/ にする',
  crud: '群「[準備] テスト用の DB の操作」の落ちたテストを、lib/data.ts とサービスから直して実行し直す',
  paths: '上の行が挙げたパスを、アプリの設定で公開パスの頭を確かめて、info/準備情報.json の 画面.facts の行「公開パスの頭」と、画面.screens の url か ログイン.urls の 2 つの URL を、頭を含めた実際に開ける形に直し、npm run prep:check -- lib/ cases/<工程>/ を実行し直す',
  teardown: 'lib/users.mjs の addUser と removeUsers の引数と、lib/services/ の呼び出しの順を、リファレンス「準備のファイルの書き方」に合わせて直す',
  info: '上の行が挙げた info/準備情報.json の欄を、リファレンス「準備情報の雛形」の形に合わせて直す',
  parts: '上の行が挙げたファイルの頭の行と、info/準備情報.json の欄「プロジェクトが持つ部品」を合わせて直す',
};
await COMMANDS[cmd]();
// 失敗の文は標準エラーに、注記と合格の行は標準出力に出すため
for (const e of errors) console.error(e);
for (const n of notes) console.log(n);
if (errors.length > 0) console.error(`問題あり: ${cmd} ${errors.length} 件。直し方: ${FIX[cmd] ?? '上の行が挙げた箇所を直す'}`);
else console.log(`問題なし: ${cmd}`);
process.exit(errors.length > 0 ? 1 : 0);
