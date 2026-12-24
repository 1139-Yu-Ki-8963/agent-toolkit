#!/usr/bin/env node
// 目的: テストのファイルと、テストが呼ぶ準備の部品を静的に確かめる(行ごとの始まりの画面だけを開くこと、確かめる文が期待結果のままであること、パスワードを字のまま持たないこと、session と credentials.user( の引数を userFor(<呼び名>) で書くこと、screen.locator( を呼ばないことを含む)(step 3-14)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/ と lib/ のコードのファイル、e2e.config.ts、info/準備情報.json、テストケースの場所.json が指す元のテストケースの JSON、突き合わせ.json、secrets/users.env と secrets/generated.env(値は出さない)
// 書くもの: なし(違反を 1 行 1 件で標準出力に、呼び出しの誤りを標準エラーに出す。秘密の値は伏せる。終了コード 2 のときは、呼び出しの誤りの行のあとに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を標準エラーに出す。違反の 1 は中止でないので 2 行を出さない)
// 終了コード: 0 は合格、1 は違反あり、2 は呼び出しの誤りか、読むファイルがない
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// スクリプトは、`cases/<工程>/<工程>-*.e2e.ts` のすべてが `expect(` を持ち、`cases/<工程>/`、`lib/`、`e2e.config.ts` のコードのファイル(`.ts`、`.mts`、`.cts`、`.tsx`、`.js`、`.mjs`、`.cjs`、`.jsx`)が AI の手順(`agent`)を使わず、パスワードを文字列で書かず(`password: '…'` の形と、`secrets/` の 2 つのファイルの利用者のパスワードを、注記を含めて字のまま持つ形。6 文字より短い値は、元のテストケースの JSON にあり、引用符か鉤括弧で囲んだ字のときだけ)、e2e の screen が持たない `screen.locator(` を呼ばず、`e2e.config.ts` が `agents` を持たないかを確かめる。
// スクリプトは、`secrets/users.env` と `secrets/generated.env` を node:util の parseEnv で読み(ないファイルは利用者のいないファイルとし、読めないときは終了コード 2)、違反の行に変数の名前だけを出し、出力のすべての行の、利用者の `_ID` と `_PASSWORD` の 4 文字以上の値と、read-masked.mjs の決まり(関数 maskText)で伏せる字を「<パスワードの字>」に伏せる。
// スクリプトは、`cases/<工程>/` と `lib/` の中の、node_modules と sessions も含めたコードの拡張子のすべてのファイル(`lib/auth.setup.e2e.ts` を含む)の画面を開く呼び出しと読む部品のパスを、準備情報.json の `ログイン.urls.loginUrl`(ログインの画面の URL)と `ログイン.urls.homeUrl`(ログインのあとの最初の画面の URL)とともに、準備の検査 11 と同じ処理(setting-up-e2e-test-data の `check-e2e-setup.mjs`(setting-up-e2e-test-harness と同じ中身)の関数の写し)で確かめる。
// 画面を開く呼び出しは、受け手が画面の操作の受け手(`app`、`page`、`window`、`location` と、それを分割代入か代入で受けた名前)の `.open(`、`.goto(`、`.navigate(`、`.visit(` と、画面の受け手から受けた名前の `open(` と `goto(` と、`location.assign(`、`location.replace(` とし、画面の受け手でないものの項目と呼び出し(`order.open`、`services.account.open(x)`、`fs.open(...)`)と、部品から読んだ関数の `open({...})` は拾わない。
// URL の頭の `process.env.<名前> +` と `${process.env.<名前>}` は外して照らす。
// テストのファイルには、その行の始まりの URL(関数 startOf の区分。前提条件の「画面:」の括弧の頭が / か origin 付きの URL の行は、その URL 1 つ。「画面:」が「なし(…)」で「外部:」でない行と、「画面:」のない行は、API だけの行で、どの URL も許さない。「なし(外部: …)」の行は、手順の「」の中か準備の「<名前>URL: <URL>。」の、/ か origin 付きの URL。URL を持たない「なし(外部: …)」の行と、括弧の中が仮-番号の行と、括弧のない画面の行は、どの URL も許さない)だけを許し(準備の確かめのファイルは、`describe('[準備] <工程>-<ID>'` の呼び出しの括弧の中だけをその ID のものとし、群の外の最上段の呼び出しは、どの ID のものでもない)、`lib/auth.setup.e2e.ts` には `ログイン.urls.loginUrl` と `ログイン.urls.homeUrl` の 2 つの URL だけを許し、ほかの部品には URL を開く呼び出しを許さない。
// 準備情報.json が loginUrl と homeUrl の 2 つを持たないときは、その抜けを違反にする。
// ログインの画面の URL は、同じファイルの、注記と文字列を除いた呼び出しより前に `clearState(` か `credentials.user(` があるときだけ許す。
// クエリと origin も比べ、第 2 引数を持つ呼び出しと、`${…}` の中に引用符か ? か # か & を持つ URL は違反にする(複数行の呼び出しの末尾のカンマは許す)。
// 画面の `location` への代入、`history.pushState(`、`.setContent(`、`.route(`、画面の受け手の文字列でない添字の呼び出し、`evaluate(` で画面を動かす字、画面の受け手から `open`、`goto`、`location` を受ける分割代入は、いつも違反にする。
// 相対の import の先が `cases/<工程>/` と `lib/` の外か、テストのファイルなら違反にし、e2e のフォルダの直下は `e2e.config.ts` の型の `import type` だけを許し、パッケージは node: の組み込みと `e2e` と `@e2e-dev/web` だけを許す。
// 違反は `<ファイル>:<行>: <URL>(<開いてよい URL>)` の行で、ファイルの 1 行に 1 つだけ出す。
// 画面の受け手(`app`、`page` と、それを受けた名前)を、関数の呼び出しの引数、オブジェクトや配列の要素、代入の右辺に置く形(`f(app)`、`{ s: app }`、`[app][0]`、`const ui = page`)も、渡した先で開く URL を名前で追えないので、違反にする(`expect(page)` と、fixture の引数の分割 `({ app, page })` は違反にしない)。
// スクリプトは、テストのファイルの確かめる文が期待結果のままかも確かめる。
// 違反にするのは、次の形である。
// - 確かめる文を実行しないか、失敗を捨てる形(`test.fixme`、`test.skip`、`test.only`、`expect` の別名と `expect.configure(`、角括弧のマッチャー、確かめる文より前の `return`、`await` のない `expect`、`try`、`catch`、`if`、`&&`、縦棒 2 つ、`?` の中の `expect`、`.catch(` を続けた `expect`、最初の引数がリテラルだけの `expect`)
// - テストのファイルでない部品の中の `expect`
// - 突き合わせる値(マッチャーの引数、`getByText`、`getByLabel`、`getByPlaceholder`、`getByTestId` の引数、`getByRole` の名前、`locator` の `text=` と `:has-text()` の字、`filter` の `hasText`、`toEqual` と `toMatchObject` の値、`expect` に渡した変数を作った文のこれらの値)が、変数か式か、錨のない正規表現か、`exact: false` を持つ形と、突き合わせの値が文字列(文字列の配列を含む)の `toContainText`
// - 突き合わせる値が、その番号の期待結果の「」の値と文、その行の準備と前提条件の「」の値と欄の全体、準備の「<名前>: <値>」の値のどれとも一字一句同じでない形(「」の値を持たない番号の期待結果では、マッチャーでない部品の取り方の突き合わせる値に、その番号の期待結果の文の中の 2 文字以上の字も許す。準備情報.json の `データ.kinds` の欄 asyncWork の「終わったことが分かる値」は、突き合わせる値に許さず、その値のときは、待つ処理にだけ使うことを違反の行に添える)(`toHaveURL` は、その行の始まりの画面の URL と、その番号の期待結果の文の中の URL だけを許す。`toHaveCount` の数は、その番号の期待結果の文にある数だけを許す)
// - 期待結果が「出ない」「表示されない」「ない」「消える」で終わるか「が出ない」を持つ番号のほかで、打ち消す形(`.not.`、`toBeHidden`、`toHaveCount(0)`、`toBe(false)`、`visible: false`)が期待結果の値を打ち消す形
// - 期待結果の番号ごとの注記 `// 期待結果 <番号>. <期待結果の文>`(元のテストケースの JSON が字のまま書いたパスワードの字を、`secrets/` の値か read-masked.mjs の決まりで「<パスワードの字>」に伏せた形も許す。AI が read-masked.mjs の出力から写した注記は、この形になる)がないか、次の注記までに `expect` の文がないか、その番号の「」の値(`secrets/` の利用者のパスワードと、read-masked.mjs の決まりで伏せる値を除く)のどれかを、その範囲の `expect` の文の突き合わせる値に持たない形(「A か B」の行は、役割ごとのテストの注記のそれぞれを範囲にする。期待結果の欄の外した項目の文は、行の頭か、空白か「。」のすぐあとの「外した項目: 」から後ろとし、期待結果に数えない)
// - 期待結果の文を「」の外の読点で区切った 1 つの節の「」の値(ラベルと値)を、範囲の 1 つの `expect` の文(`expect` に渡した変数を作った文を含む)の突き合わせる値に揃えて持たず、別々の `expect` の文に分けた形
// - `session` が `userFor('<呼び名>')` の形でないか、その呼び名が、その行の前提条件の「だれ:」の呼び名か、それを括弧と鉤括弧の外の「か」で分けた役割でない形と、`credentials.user(` の引数が `userFor('<呼び名>')` の形でない形
// - 「A か B」の呼び名の行(`secrets/` の 2 つのファイルに、呼び名と `_ROLE` が同じ利用者がなく、括弧と鉤括弧の外の「か」で分けた役割の利用者がいる行)で、役割ごとに、題名の末尾が「(<役割>)」で `session` が `userFor('<役割>')` のテストを持たない形
// - 突き合わせる値の一致を弱める形(期待結果の確かめる文の、マッチャーと部品の取り方の引数の `ignoreCase` と `useInnerText`、フラグ `i` の正規表現のリテラル(例: `toHaveText(/^受付$/i)`))
// - 期待結果の注記の範囲の `expect` の文が、テストの本体(`test(` に渡した関数)の最上段にない形(呼ばない関数、`setTimeout(` の関数、アロー関数の本体の式、ブロックの中)
// ── 確かめる中身の終わり ──
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { maskText } from './read-masked.mjs';
import { e2ePath, withPublicPrefix, tryFileOwner, TRY_UNKNOWN } from './e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, caseTable, startOf as startOfRow, placeFile, rowsOf, screenUrlMap, middleUrlsOf, rolesForName, loadRoleMap } from './test-cases.mjs';

const [stage] = process.argv.slice(2);
const errors = [];
const fail = (m) => errors.push(m);
// 出力の行のパスワードの字を、read-masked.mjs と同じ決まりで伏せる関数。secrets/ の 2 つのファイルを読んだあとに、その値も伏せる形に置き換える。
let mask = (m) => maskText(m);
// 呼び出しの誤りの行のあとに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を出して終える。<e2e のフォルダ> はカレントのフォルダ、<工程> は引数で埋める。
const usage = (m) => {
  const s = stage || '<工程>';
  console.error(`呼び出しの誤り: ${mask(m)}`);
  console.error(mask(`理由: 静的な確かめのスクリプトの呼び出しが誤っているか、読むファイルがない(呼び出しの誤り: ${m})。`));
  console.error(mask(`ユーザーが次にすること: \`${process.cwd()}/cases/${s}/\` と \`e2e.config.ts\` と \`info/準備情報.json\` と、場所のファイル \`cases/${s}/テストケースの場所.json\` と、その欄が指す元のテストケースの JSON があるかと、\`secrets/\` のファイルを読めるかを確かめてから、もう一度実行する。`));
  process.exit(2);
};
if (!stage) usage('check-test-files.mjs <工程>');
// 工程ごとのファイル(テストのファイル、場所のファイル)は cases/<工程>/ に、準備情報は info/ に置く。
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 末尾の / を外すのは、あとで `${CASES}/<名前>` の形でパスをつなぐため。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const INFO = e2ePath('.', 'info/準備情報.json');
if (!fs.existsSync(CASES)) usage(`フォルダがない: ${CASES}`);
if (!fs.existsSync('e2e.config.ts')) usage('ファイルがない: e2e.config.ts');
if (!fs.existsSync(INFO)) usage(`ファイルがない: ${INFO}`);
// 元のテストケースの JSON のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.json の欄「テストケースの JSON」)とする。元の JSON は読むだけで、書き換えない。
let MD = placeFile('.', stage);
try { MD = caseJsonPath('.', stage); } catch { MD = placeFile('.', stage); }
if (!fs.existsSync(MD)) usage(`ファイルがない: ${MD}`);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return usage(`読めない: ${p}(${e.code})`); } };
// 依存のパッケージ、npm の写し、git の記録、ログインの状態のフォルダを読まないため。
const SKIP = /(^|[\\/])(node_modules|\.npm-cache|\.git|sessions)$/;

// フォルダの下のファイルを集める。skip が null のときは、どのフォルダも飛ばさない。
function walk(roots, skip = SKIP) {
  const out = [];
  const go = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) { if (!skip || !skip.test(p)) for (const n of fs.readdirSync(p)) go(path.join(p, n)); }
    // 10 MB より小さいファイルだけを集めるのは、大きなファイルを読んで遅くならないため。
    else if (st.size < 10_000_000) out.push(p);
  };
  roots.forEach(go);
  return out;
}

// 表の行を、列の名前を鍵にした組にする。
const objs = (t) => (t ? t.rows.map((r) => Object.fromEntries(t.cols.map((c, k) => [c, r[k] ?? '']))) : []);

// ── URL を開く呼び出しの確かめ。setting-up-e2e-test-data の check-e2e-setup.mjs の CODE_EXT から checkOpenUrls までの写し。──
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
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head : 'なし' };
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

// 行の始まりを、前提条件の「画面:」と、列「手順」と「準備」の字から決める。括弧の中の読点のあとの語は読まない。戻り値: { kind, urls }。
// url: 括弧の頭が / か origin 付きの URL の画面。urls はその URL。api: 「外部:」でない「なし(…)」(API だけの行)と、「画面:」のない行。urls は空。
// external: 「なし(外部: …)」で、手順の「」の中か、準備の「<名前>URL: <URL>。」に、/ か origin 付きの URL を持つ行。urls はその URL(テストケースが決めた URL)。
// undecided: 括弧の中が仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」。テストケースが始まりの URL を決めていないので、urls は空。
function startOf(pre, steps = '', prep = '') {
  return startOfRow(pre, steps, prep);
}

// テストケースの JSON の行から、ID ごとの開いてよい URL(startOf の urls)を作る。テストケースが始まりの URL を決めていない行は、
// どの URL も開かせない(その行は、表「テストケースの修正の提案」に回し、準備の検査 6 の undecided が確かめる)。戻り値: ID から URL の配列への Map。
function startUrls(cases, head = 'なし') {
  const urls = new Map();
  // テストのファイルは app.open に頭を付けた URL を渡すので、開いてよい URL も頭を付けた形にするため
  for (const { id, pre, steps, prep } of cases) urls.set(id, startOf(pre, steps, prep).urls.map((u) => withPublicPrefix(u, head)));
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
function checkOpenUrls({ stage, cases, files, login, roots = URL_ROOTS, screens = new Map() }) {
  const urls = startUrls(cases, login.head);
  // 総合の手順の途中で開いてよい URL。ID ごとに、手順の番号つきの URL の配列(middleUrlsOf が、工程と、手順の「」の画面の名前と、準備情報の画面ごとの URL の 3 つがそろうときだけ返す)
  const middle = new Map(cases.map((c) => [c.id, middleUrlsOf(stage, c.stepList ?? [], screens, login.head)]));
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
      // 手順の注記(// <番号>. )のうち、呼び出しの行より上で一番近い注記の番号。その手順の中でだけ、途中の画面の URL を許す。
      const stepNo = (() => { const ls = f.text.split('\n'); for (let k = c.line - 1; k >= 0; k--) { const m = ls[k].match(/^\s*\/\/\s*(\d+)\.\s/); if (m) return Number(m[1]); } return null; })();
      const mid = id && stepNo !== null ? (middle.get(id) ?? []).filter((m) => m.no === stepNo).map((m) => m.url) : [];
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

// 開き括弧の位置 open に対応する閉じ括弧の位置を返す。bare は文字列の中身を空白にした字。対応がないときは -1。
function closeOf(bare, open) {
  const pair = { '(': ')', '[': ']', '{': '}' };
  let d = 0;
  for (let k = open; k < bare.length; k++) {
    if (bare[k] === bare[open]) d++;
    else if (bare[k] === pair[bare[open]] && --d === 0) return k;
  }
  return -1;
}
// 位置 at を囲む、閉じていない括弧((、[、{)の位置を、外から順に返す。
function openersAt(bare, at) {
  const stack = [];
  for (let i = 0; i < at; i++) {
    if ('([{'.includes(bare[i])) stack.push(i);
    else if (')]}'.includes(bare[i])) stack.pop();
  }
  return stack;
}
// 位置 i の後ろの、空白でない最初の字の位置を返す。
const nextAt = (bare, i) => { let k = i; while (k < bare.length && /\s/.test(bare[k])) k++; return k; };
// 位置 i より前の、空白でない最後の字の位置を返す。
const prevAt = (bare, i) => { let k = i - 1; while (k >= 0 && /\s/.test(bare[k])) k--; return k; };
// 位置 k から始まる字が、== でも => でもない代入の = かを見る。
const isAssign = (bare, k) => bare[k] === '=' && bare[k + 1] !== '=' && bare[k + 1] !== '>';
// ( の位置が、関数の引数の並び(アロー関数か、function か、メソッドの定義の引数)の始まりかを見る。対応する ) のあとが、戻り値の型(: Promise<void>)を挟んで => か { のときを引数の並びとする。
const isParams = (bare, open) => { const c = closeOf(bare, open); return c >= 0 && /^\s*(?::[^;{}()=]*)?(=>|\{)/.test(bare.slice(c + 1)); };
// { か [ の位置が、分割代入か引数の分割の形(値でなく、受ける名前の並び)かを見る。
function isPattern(bare, open) {
  const c = closeOf(bare, open);
  if (c < 0) return false;
  // 閉じたあとが代入の = なら、左辺の分割代入とする。
  if (isAssign(bare, nextAt(bare, c + 1))) return true;
  // 引数の並びの中の { } と [ ] なら、引数の分割とする。
  const outer = openersAt(bare, open).pop();
  return outer !== undefined && bare[outer] === '(' && isParams(bare, outer);
}

// 画面の受け手(app、page と、それを受けた名前)を、値として置く形(関数の呼び出しの引数、オブジェクトや配列の要素、代入の右辺と、それを括弧、条件の演算子、論理の演算子で包んだ形)を集める。
// 受け手を別の名前で関数やオブジェクトに渡すと、その先の open( の受け手を名前で追えないので、渡す形をすべて違反にする。
// 違反にしない形: 受け手の呼び出しと添字(app.open、page.getByRole)、expect(<受け手>)、オブジェクトのキー、fixture の引数と分割代入の左辺の受ける名前、宣言と代入の左辺。
// window と location は、データの値の名前にも使うので、この確かめでは受け手にしない(画面を移す使い方は、URL を開く呼び出しの確かめが見る)。
// 戻り値: { line, name, kind } の配列。
function receiverValues(text) {
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const names = screenNames(s);
  names.delete('window');
  names.delete('location');
  const out = [];
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  // ほかの字の続きやメンバー(. の後ろ)でない名前を 1 つずつ取り出し、使い方を調べるため
  for (const m of bare.matchAll(/(?<![.\w$])[A-Za-z_$][\w$]*(?![\w$])/g)) {
    const name = m[0];
    if (!names.has(name) || bare[m.index] !== s[m.index]) continue;
    const after = nextAt(bare, m.index + name.length);
    // 受け手の呼び出しと添字(app.open、app[…]、app(…)、app?.…、app!.…)は、値として置く形でないので飛ばす。
    if (/[.[(]/.test(bare[after] ?? '') || (bare[after] === '!' && bare[nextAt(bare, after + 1)] === '.')) continue;
    // 宣言の名前と、代入の左辺は飛ばす。
    if (/\b(const|let|var|function|class)\s+$/.test(bare.slice(0, m.index)) || isAssign(bare, after)) continue;
    const p = prevAt(bare, m.index);
    const pc = bare[p] ?? '';
    const open = openersAt(bare, m.index).pop();
    const o = open === undefined ? '' : bare[open];
    // オブジェクトのキー({ app: … } の app)は飛ばす。
    if (o === '{' && (pc === '{' || pc === ',') && bare[after] === ':' && bare[after + 1] !== ':') continue;
    // 引数の並び(アロー関数、function、メソッドの定義)と、分割代入や引数の分割の受ける名前は飛ばす。
    if ((o === '(' && isParams(bare, open)) || ((o === '{' || o === '[') && isPattern(bare, open))) continue;
    let kind = '式の値';
    if (o === '(') {
      // ( の直前が名前か閉じ括弧なら呼び出しとみなし、呼んでいる名前の並びを取るため
      const callee = /[\w$)\]]/.test(bare[prevAt(bare, open)] ?? '') ? chainBefore(s, open) : [];
      // 確かめの相手として受け手を渡す expect(page) は許す。
      if (callee !== null && callee[0] === 'expect' && (pc === '(' || pc === ',')) continue;
      // ( の前が if や for のような語でなければ、関数に値を渡していると見分けるため
      if (callee === null || (callee.length > 0 && !/^(if|for|while|switch|catch|return|typeof|await|new|in|of)$/.test(callee[callee.length - 1]))) kind = '関数の呼び出しの引数';
    } else if (o === '[') kind = '配列の要素';
    else if (o === '{' && (pc === ':' || pc === '{' || pc === ',')) kind = 'オブジェクトの要素';
    // = の直前が比較や演算の記号でないときだけを、代入として扱うため
    if (isAssign(bare, p) && !/[=!<>+\-*/%&|^]/.test(bare[p - 1] ?? '')) kind = '代入の右辺';
    // 文の頭に受け手だけを置いた形(page; のような式の文)と、if (page) のような条件は、値を渡さないので飛ばす。
    if (kind === '式の値' && (pc === ';' || pc === '{' || pc === '}' || p < 0 || (o === '(' && pc === '(' && /^(if|while|switch)$/.test((chainBefore(s, open) ?? [])[0] ?? '')))) continue;
    out.push({ line: lineOf(m.index), name, kind });
  }
  return out;
}

// 位置 at の文が、テストの本体(test( に渡した関数)の最上段にあるかを見る。test.describe( と describe( の関数の中の test( は許す。
// 入れ子の関数、ブロック(if、for、try ほか)、呼び出しの引数や配列の中、アロー関数の本体の式にある文は、最上段でない。
// 戻り値: 最上段のときは空の字、ないときは理由の字。
function topLevelProblem(s, bare, at) {
  const opens = openersAt(bare, at);
  // ファイルの最上段の文は、ファイルを読み込むときに実行されるので、実行されない形に当たらない。
  if (opens.length === 0) return '';
  const inner = opens[opens.length - 1];
  // test( と、その印(only、skip、fixme、slow)を付けた呼び出しを、テストを作る呼び出しとする(only、skip、fixme の違反は、ほかの確かめが出す)。
  // test.fail( は、確かめが外れても合格にするので、テストを作る呼び出しにしない。
  const TEST = /^test(\.(only|skip|fixme|slow))?$/;
  // test.step( は、渡した関数をその場で実行して待つので、テストの本体の中の test.step( の関数の最上段も許す。
  const STEP = 'test.step';
  // describe と、その only や serial を付けた呼び出しを見分けるため
  const DESCRIBE = /^(test\.)?describe(\.(only|skip|fixme|serial|parallel))*$/;
  if (bare[inner] !== '{') return '呼び出しの引数か配列の中にある';
  // { がどの呼び出しに渡した関数の本体かを返す。関数の本体でないときは null。
  const ownerOf = (brace) => {
    const b = prevAt(bare, brace);
    let start;
    if (bare.startsWith('=>', b - 1)) {
      const q = prevAt(bare, b - 1);
      // 戻り値の型(): Promise<void> =>)を挟む形は、型の前の ) から引数の並びを探す。
      const typed = bare.slice(0, q + 1).match(/\)\s*:[^;{}()=]*$/);
      if (typed) start = openersAt(bare, q + 1 - typed[0].length).pop();
      else if (bare[q] === ')') start = openersAt(bare, q).pop();
      // q の位置で終わる名前の長さを引き、名前の始まりの位置を求めるため
      else start = q - (bare.slice(0, q + 1).match(/[\w$]+$/)?.[0].length ?? 1) + 1;
    } else if (bare[b] === ')') {
      const open = openersAt(bare, b).pop();
      // ) の前の ( が function の引数でなければ、関数の本体でないと見分けるため
      if (open === undefined || !/\bfunction\s*\*?\s*[\w$]*\s*$/.test(bare.slice(0, open))) return null;
      // 関数の始まりを、function の語の位置にするため
      start = bare.slice(0, open).search(/\bfunction\s*\*?\s*[\w$]*\s*$/);
    } else return null;
    if (start === undefined || start < 0) return null;
    // async を飛ばして、関数を渡した呼び出しの ( を探す。
    let k = prevAt(bare, start);
    if (bare.slice(0, k + 1).endsWith('async')) k = prevAt(bare, k - 4);
    if (bare[k] !== '(' && bare[k] !== ',') return null;
    const call = openersAt(bare, start).pop();
    if (call === undefined || bare[call] !== '(') return null;
    return (chainBefore(s, call) ?? []).join('.');
  };
  const innerOwner = ownerOf(inner) ?? '';
  if (!TEST.test(innerOwner) && innerOwner !== STEP) return '入れ子の関数かブロックの中にある';
  // 外側の括弧は、test( と describe( と test.step( の呼び出しの ( と、describe( に渡した関数の本体の { だけを許す。
  // test.step( の中の文は、test.step( を呼ぶテストの本体の { も許す。
  const outers = opens.slice(0, -1);
  for (const o of outers) {
    const call = (chainBefore(s, o) ?? []).join('.');
    const owner = bare[o] === '{' ? ownerOf(o) ?? '' : '';
    const ok = bare[o] === '(' ? TEST.test(call) || DESCRIBE.test(call) || (innerOwner === STEP && call === STEP) : bare[o] === '{' && (DESCRIBE.test(owner) || (innerOwner === STEP && TEST.test(owner)));
    if (!ok) return '入れ子の関数かブロックの中にある';
  }
  // test.step( の関数は、テストの本体の中で呼んだときだけ許す。
  if (innerOwner === STEP && !outers.some((o) => bare[o] === '{' && TEST.test(ownerOf(o) ?? ''))) return '入れ子の関数かブロックの中にある';
  // 文の前の語が、アロー関数の => か、else か do か、for、while、if の ( ) なら、最上段の文でない。
  // 名前の一部(Symbol.for、arr.with、obj.do)と、do { } while ( ) の終わりの while は、文の頭の語に数えない。
  let k = prevAt(bare, at);
  if (bare.slice(0, k + 1).endsWith('await')) k = prevAt(bare, k - 4);
  if (bare.startsWith('=>', k - 1)) return 'アロー関数の本体の式にある';
  // 直前が else か do の語なら、実行しないことがある位置と見分けるため
  if (/(?<![.\w$])(else|do)$/.test(bare.slice(0, k + 1))) return '条件か繰り返しの中にある';
  if (bare[k] === ')') {
    const open = openersAt(bare, k).pop();
    // ( の直前が for、while、if、with の語かを調べ、条件や繰り返しの文を見分けるため
    const head = open === undefined ? null : bare.slice(0, open).match(/(?<![.\w$])(for|while|if|with)\s*$/);
    if (head) {
      const w = open - head[0].length;
      const end = prevAt(bare, w);
      // while の前が }で、その { の前が do なら、do { } while ( ) の終わりなので、繰り返しの頭に数えない。
      const doWhile = head[1] === 'while' && bare[end] === '}' && /(?<![.\w$])do\s*$/.test(bare.slice(0, openersAt(bare, end).pop() ?? 0));
      if (!doWhile) return '条件か繰り返しの中にある';
    }
  }
  return '';
}

// 期待結果の欄を、番号の付いた期待結果の { n, text } の配列にする。外した項目の文(行の頭か、空白か「。」のすぐあとの「外した項目: 」)から後ろは読まない。
function expectedItems(cell) {
  // 「。」のすぐあとの「外した項目: 」でも切るのは、句点に続けて書いた外した項目の文も、期待結果に数えないため。
  const body = cell.replace(/<br>/g, ' ').split(/(?:^|\s|(?<=。))外した項目: /)[0];
  // 「<番号>. 」から次の「<番号>. 」の前までを組にするのは、注記と同じ形の文を作るため。
  return [...body.matchAll(/(?:^|\s)(\d+)\. ([\s\S]*?)(?=\s\d+\. |$)/g)].map((m) => ({ n: m[1], text: m[2].trim() }));
}
// 字の中の「」で囲んだ値を集める。
const quotedOf = (t) => [...t.matchAll(/「([^「」]+)」/g)].map((x) => x[1]);
// 期待結果の文を、「」の外の読点で節に分ける。
// 「」の中の読点を \u0000 に置き換えてから分けるのは、「」の中の読点で節を切らないため。
const clausesOf = (t) => t.replace(/「[^「」]*」/g, (q) => q.replace(/、/g, '\u0000')).split('、').map((x) => x.replace(/\u0000/g, '、'));
// 期待結果の文が、ないことを確かめる文(「出ない」「表示されない」「ない。」「消える」で終わるか、「が出ない」を持つ)かを見る。
// ないことを確かめる文を見分けるのは、その文のときだけ、打ち消す形と toHaveCount(0) を許すため。
const negativeText = (t) => /(出ない|表示されない|ない|消える)。?$/.test(t.trim()) || t.includes('が出ない');
// expect(、expect.soft(、expect.poll( を同じ正規表現で探すのは、3 つの書き方の確かめる文を、同じ確かめにかけるため。
const EXPECT = /\bexpect\s*(?:\.\s*(?:soft|poll)\s*)?\(/g;
// expect の文(expect(、expect.soft(、expect.poll( から、括弧の外の ; か、括弧の外で . で続かない改行まで)を、{ at, line, text } の配列で返す。
function expectStatements(code) {
  const s = blankCode(code);
  const out = [];
  // 正規表現をこの関数の中で作り直すのは、g の探す位置を、ほかの呼び出しと分けるため。
  const re = new RegExp(EXPECT.source, 'g');
  let m;
  while ((m = re.exec(s))) {
    let depth = 0;
    let q = '';
    let k = m.index;
    for (; k < s.length; k++) {
      const c = s[k];
      if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue; }
      if (c === "'" || c === '"' || c === '`') { q = c; continue; }
      if ('([{'.includes(c)) depth++;
      // 閉じる括弧で文の外へ出たら終えるのは、expect を含む式の外まで読まないため。
      else if (')]}'.includes(c)) { depth--; if (depth < 0) break; }
      else if (depth === 0 && c === ';') break;
      // 次の行が . で始まる改行で終えないのは、; のない文と、複数行に分けたマッチャーの呼び出しを見分けるため。
      else if (depth === 0 && c === '\n' && !/^\s*\./.test(s.slice(k + 1))) break;
    }
    out.push({ at: m.index, line: s.slice(0, m.index).split('\n').length, text: s.slice(m.index, k) });
    // 次の当たりを文の終わりから探すのは、同じ文を 2 回数えないため。
    re.lastIndex = k;
  }
  return out;
}
// 引数の字を、括弧と文字列と正規表現のリテラルの外の , で分ける。
function splitArgs(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const prev = cur.trimEnd().slice(-1);
    // 直前の字が式の始まりを表すときの / を正規表現の始まりと見るのは、割り算の / で引数を読み誤らないため。
    if (c === "'" || c === '"' || c === '`' || (c === '/' && (prev === '' || '(,=:[!&|?{}'.includes(prev)))) {
      let k = i + 1;
      let cls = false;
      // 逃がしの字を飛ばし、[ ] の中を見分けて終わりを探すのは、リテラルの中の , と括弧で引数を切らないため。
      for (; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (c === '/' && s[k] === '[') cls = true; else if (c === '/' && s[k] === ']') cls = false; else if (s[k] === c && !cls) break; }
      // 正規表現のあとの印の字(g、i など)を含めるのは、印を次の引数の字にしないため。
      while (c === '/' && /[a-z]/.test(s[k + 1] ?? '')) k++;
      cur += s.slice(i, k + 1);
      i = k;
      continue;
    }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// 1 つの引数から突き合わせる値を集める。文字列、テンプレート(${…} なし)、正規表現のリテラルの中の字、オブジェクトの name と hasText の値(all のときはすべての値)、
// 配列の要素を vals に、変数、式、${…} を持つテンプレートを vars に、錨(^ と $)のない正規表現を partial に入れる。数を nums に入れる。真偽と null と undefined は読まない。
function valuesOf(arg, out, all = false) {
  const a = arg.trim();
  let m;
  if (a === '') return;
  // 引数が 1 つの文字列リテラルなら、引用符の中の字を、エスケープを戻して控えるため
  if ((m = a.match(/^(['"])((?:\\.|(?!\1)[^\\])*)\1$/su))) { out.vals.push(m[2].replace(/\\(.)/g, '$1')); return; }
  // ${…} を持つテンプレートを変数に入れるのは、式を埋めた突き合わせる値を、照らせない値として出すため。
  if ((m = a.match(/^`((?:\\.|[^`\\])*)`$/su))) { if (m[1].includes('${')) out.vars.push(a); else out.vals.push(m[1].replace(/\\(.)/g, '$1')); return; }
  // 引数が正規表現のリテラルなら、区切りの / の間の中身を取り出すため
  if ((m = a.match(/^\/((?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\])+)\/[a-z]*$/su))) {
    // 錨の ^ と $ の両方を持たない正規表現を控えるのは、期待結果の一部だけに当たる正規表現を違反にするため。
    if (!/^\^/.test(m[1]) || !/(?<!\\)\$$/.test(m[1])) out.partial.push(a);
    // フラグ i を持つ正規表現を控えるのは、大文字と小文字を区別しない一致で期待結果を弱める形を違反にするため。
    if (out.icase && /i/.test(a.slice(a.lastIndexOf('/') + 1))) out.icase.push(a);
    // 錨と逃がしの字を外すのは、期待結果の値と一字一句で比べるため。
    out.vals.push(m[1].replace(/^\^/, '').replace(/\$$/, '').replace(/\\(.)/g, '$1'));
    return;
  }
  // 数を控えるのは、toHaveCount の数を期待結果の文と比べるため。
  if (/^-?\d[\d_.]*$/.test(a)) { out.nums.push(Number(a.replace(/_/g, ''))); return; }
  // 真偽と null と undefined を読まないのは、突き合わせる値でない値を違反にしないため。
  if (/^(true|false|null|undefined)$/.test(a)) return;
  if (a.startsWith('{') && a.endsWith('}')) {
    for (const p of splitArgs(a.slice(1, -1))) {
      // 「キー: 値」の形を読むのは、キーで読む値を選ぶため。
      const k = p.match(/^(['"]?)([^\s:'"{}[\](),.]+)\1\s*:\s*([\s\S]+)$/u);
      // name と hasText だけを読むのは、ロケーターの名前を突き合わせる値にするため。all のとき(toEqual ほか)は、すべての値を読む。
      if (k && (all || /^(name|hasText)$/.test(k[2]))) valuesOf(k[3], out, all);
      // all のときの「キー: 値」でない要素(... の展開ほか)は、照らせない値として違反にする。
      else if (!k && all) out.vars.push(p);
    }
    return;
  }
  if (a.startsWith('[') && a.endsWith(']')) { for (const p of splitArgs(a.slice(1, -1))) valuesOf(p, out, all); return; }
  out.vars.push(a);
}
// 文の突き合わせる値を、呼び出しごとに集める。マッチャー(.to<名前>()はすべての引数(toEqual と toMatchObject はオブジェクトのすべての値)、
// getByText、getByLabel、getByPlaceholder、getByTestId は第 1 引数、getByRole は第 2 引数、locator は 'text=…' と ':has-text("…")' の字、filter は hasText の値を読む。
// 戻り値: { kind, vals, vars, partial, nums } の配列。
function checkedValues(stmt) {
  const out = [];
  // マッチャーと、突き合わせる値を持つ部品の取り方の呼び出しをすべて読む。
  const re = /\.\s*(to[A-Z]\w*)\s*\(|\b(getByText|getByLabel|getByRole|getByPlaceholder|getByTestId|locator|filter)\s*\(/g;
  let m;
  while ((m = re.exec(stmt))) {
    // 深さを 1 で始めるのは、当たりの字が開き括弧を含み、引数の中の括弧で止まらないため。
    let depth = 1;
    let k = m.index + m[0].length;
    for (; k < stmt.length && depth > 0; k++) { if (stmt[k] === '(') depth++; else if (stmt[k] === ')') depth--; }
    const args = splitArgs(stmt.slice(m.index + m[0].length, k - 1));
    const kind = m[1] ?? m[2];
    const r = { kind, vals: [], vars: [], partial: [], nums: [], icase: [] };
    if (kind === 'locator') {
      const lit = { vals: [], vars: [], partial: [], nums: [], icase: r.icase };
      valuesOf(args[0] ?? '', lit);
      // 'text=…' と ':has-text("…")' の字を突き合わせる値にするのは、ロケーターの字で期待結果の値を変える形を見つけるため。
      for (const v of lit.vals) { const t = v.match(/^text=(.*)$/s)?.[1] ?? v.match(/:has-text\((['"])(.*?)\1\)/)?.[2]; if (t !== undefined) r.vals.push(t.replace(/^(['"])(.*)\1$/, '$2')); }
      r.vars.push(...lit.vars);
    } else if (kind === 'filter') valuesOf(args[0] ?? '', r);
    else {
      // getByRole の第 1 引数を読まないのは、役割や部品の種類の語を突き合わせる値にしないため。
      const use = kind.startsWith('to') ? args : kind === 'getByRole' ? args.slice(1, 2) : args.slice(0, 1);
      // toEqual と toMatchObject では、オブジェクトのすべての値を突き合わせる値にする。
      for (const a of use) valuesOf(a, r, /^(toEqual|toMatchObject)$/.test(kind));
    }
    out.push(r);
  }
  return out;
}
// 文が期待結果を打ち消す形(.not.、['not']、toBeHidden、toHaveCount(0)、toBe(false)、{ visible: false })を持つかを見る。
// 期待結果の値を打ち消す確かめを見つけるため。
const negates = (t) => /\.\s*not\s*\.|\[\s*(['"`])not\1\s*\]|\.\s*toBeHidden\s*\(|\.\s*toHaveCount\s*\(\s*0\s*\)|\.\s*toBe\s*\(\s*false\s*\)|\bvisible\s*:\s*false\b/.test(t);
// 字の位置を囲む { } の種類(try、catch、if、その他)を、外から順に返す。bare は文字列の中身を空白にした字。
function blocksAt(bare, at) {
  const stack = [];
  for (let i = 0; i < at; i++) {
    if (bare[i] === '}') { stack.pop(); continue; }
    if (bare[i] !== '{') continue;
    const before = bare.slice(0, i).trimEnd();
    // 前が try なら try、else なら if とするのは、try の中と、else の中の expect を見つけるため。
    let kind = /\btry$/.test(before) ? 'try' : /\belse$/.test(before) ? 'if' : 'other';
    // 前が ) のときは対応する ( まで戻り、括弧の前の語が if か catch かを見るのは、条件と catch の中の expect を見つけるため。
    if (before.endsWith(')')) {
      let d = 0;
      let k = before.length - 1;
      for (; k >= 0; k--) { if (before[k] === ')') d++; else if (before[k] === '(' && --d === 0) break; }
      // 括弧の直前の語が if か catch かを取り、波括弧の種類を決めるため
      kind = before.slice(0, k).match(/\b(if|catch)\s*$/)?.[1] ?? 'other';
    }
    stack.push(kind);
  }
  return stack;
}

// cases/<工程>/<工程>-*.e2e.ts が 1 つ以上あり、すべてが expect( を持つ。
const files = fs.readdirSync(CASES).filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
if (files.length === 0) fail(`${CASES}/${stage}-*.e2e.ts がない`);
// g を付けない正規表現で見るのは、探す位置をファイルごとに持ち越さないため。
for (const f of files) if (!new RegExp(EXPECT.source).test(read(path.join(CASES, f)))) fail(`${CASES}/${f}: expect がない`);
// コードのファイルが、AI の手順(agent)を使わず、パスワードを文字列で書かない。
const code = walk([CASES, 'lib', 'e2e.config.ts']).filter((f) => CODE_EXT.test(f));
for (const f of code) {
  const s = read(f);
  const shown = f.split(path.sep).join('/');
  // agent. と分割代入の agent を違反にするのは、AI の手順を使わず、決まった手順だけで書くため。
  if (/\bagent\s*\.|[{,]\s*agent\s*[,}]/.test(s)) fail(`${shown}: AI の手順(agent)を使っている`);
  // password: '<文字列>' の形を違反にするのは、パスワードを credentials だけで渡すため。
  if (/password\s*:\s*['"`][^'"`]+['"`]/.test(s)) fail(`${shown}: パスワードを文字列で書いている`);
}
// e2e.config.ts の agents: を違反にするのは、AI の手順の設定を持たないため。
if (/\bagents\s*:/.test(read('e2e.config.ts'))) fail('e2e.config.ts: agents を持つ');
// e2e の画面の受け手 screen は locator を持たない(実行すると screen.locator is not a function で落ちる)。部品はロケーター(getByRole、getByLabel、getByText)で取る。
for (const f of code) {
  const t = read(f);
  const b = blankCode(t, true);
  // screen.locator( の呼び出しを、空白や改行が挟まる書き方も含めて見つけるため
  for (const x of blankCode(t).matchAll(/\bscreen\s*\.\s*locator\s*\(/g)) if (b[x.index] !== ' ') fail(`${f.split(path.sep).join('/')}:${t.slice(0, x.index).split('\n').length}: screen.locator( を呼んでいる(e2e の screen は locator を持たない。getByRole、getByLabel、getByText で取る)`);
}

// テストケースの JSON の表と、準備情報.json(形は setting-up-e2e-test-harness の build-preparation-info.mjs の SCHEMA)を読む。
const loadedCases = loadCaseFile(MD);
if (loadedCases.errors.length > 0) usage(`${MD} がスキーマの形を満たさない(${loadedCases.errors[0]})`);
const mdT = caseTable(loadedCases.obj);
// 表か列がないときは 2 で終えるのは、読む列がないことを、違反と分けて返すため。
let info;
try { info = JSON.parse(read(INFO)); } catch { usage(`${INFO} が JSON でない`); }

// ── secrets の利用者の読み取り。check-preparation-gates.mjs、check-test-files.mjs、check-end-conditions.mjs に、ここから readSecrets までを同じ形で写す。──
// 秘密は secrets/ の 2 つのファイル(users.env は使う人が置く既にある利用者、generated.env はスクリプトが書く追加した利用者)だけに置き、スクリプトだけが読む。
// どちらも、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行を持つ。<名前> は英大文字と数字と _、_ROLE はテストケースの「だれ:」の呼び名。
const SECRET_FILES = [e2ePath('.', 'secrets/users.env'), e2ePath('.', 'secrets/generated.env')];
// 変数の名前から利用者の <名前> と欄を取り出し、形の違う変数を見つけるため
const USER_VAR = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/;
// 2 つのファイルを node:util の parseEnv で読む。ないファイルは、利用者のいないファイルとする。読めないとき(EPERM ほか)は、ファイルと理由の符号を持つ誤りを投げる
// (呼ぶ側が終了コード 2 にし、ユーザーに実行を頼むため)。値は返すだけで、出さない。
// 戻り値: { files: [{ file, exists, pairs }](pairs は [変数の名前, 値] の配列)、users: [{ key, name, role, id, password, file }] }。
// users は users.env が先、ファイルの中は <名前> の順。name は <名前> を英小文字にし、_ を - にした利用者の名前(ログインの状態の名前)。
function readSecrets() {
  const files = [];
  const users = [];
  for (const file of SECRET_FILES) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { files.push({ file, exists: false, pairs: [] }); continue; }
      throw new Error(`${file} を読めない(${e.code})`);
    }
    const pairs = Object.entries(parseEnv(text));
    files.push({ file, exists: true, pairs });
    const get = (key, k) => pairs.find(([n]) => n === `E2E_USER_${key}_${k}`)?.[1] ?? '';
    // 利用者を、ファイルの中の <名前> の順に 1 人ずつ数えるため
    const keys = [...new Set(pairs.map(([n]) => n.match(USER_VAR)?.[1]).filter(Boolean))].sort();
    // ログインの状態の名前と、呼び名で利用者を引く lib/users.mjs と同じ名前にするため
    for (const key of keys) users.push({ key, name: key.toLowerCase().replaceAll('_', '-'), role: get(key, 'ROLE'), id: get(key, 'ID'), password: get(key, 'PASSWORD'), file });
  }
  return { files, users };
}
// 利用者の _ID と _PASSWORD の、min 文字以上の値を、長い順に返す(伏せる値は 4 文字以上、探す値は 6 文字以上)。
// 伏せる値(4 字以上)と探す値(6 字以上)を同じ関数で作り、長い値から先に伏せるため
const secretValues = (s, min) => [...new Set(s.users.flatMap((u) => [u.id, u.password]).filter((v) => v.length >= min))].sort((a, b) => b.length - a.length);
// 2 つのファイルの形の違反を、ファイルと <名前> と変数の名前だけで返す(値は出さない)。
// 変数は E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれかの形で、利用者ごとに 3 行が空でない値を持ち、同じ <名前> は 1 つのファイルだけにあり、パスワードは 6 字以上。
// generated.env の利用者は、<名前> が E2E_ で始まり、ID が e2e- で始まる。
function secretProblems(s) {
  const out = [];
  // secrets/ のファイルが、利用者ごとの 3 行の形だけを持つようにするため
  for (const { file, pairs } of s.files) for (const [n] of pairs) if (!USER_VAR.test(n)) out.push(`${file}: 変数 ${n} が、E2E_USER_<名前>_ID、_ROLE、_PASSWORD のどれの形でもない`);
  const where = new Map();
  for (const u of s.users) {
    if (where.has(u.key) && where.get(u.key) !== u.file) out.push(`利用者 ${u.key}: ${where.get(u.key)} と ${u.file} の両方にある(1 つのファイルだけに置く)`);
    where.set(u.key, u.file);
    for (const k of ['ID', 'ROLE', 'PASSWORD']) if (!u[k.toLowerCase()]) out.push(`${u.file}: 利用者 ${u.key} の E2E_USER_${u.key}_${k} がないか、値が空(利用者ごとに _ID、_ROLE、_PASSWORD の 3 行を置く)`);
    if (u.password && u.password.length < 6) out.push(`${u.file}: 利用者 ${u.key} のパスワードが 6 字より短い(e2e は 6 字より短いパスワードを止める)`);
    if (u.file === SECRET_FILES[1] && (!u.key.startsWith('E2E_') || (u.id && !u.id.startsWith('e2e-')))) out.push(`${u.file}: 追加した利用者 ${u.key} の <名前> が E2E_ で始まらないか、ID が e2e- で始まらない`);
  }
  return out;
}
// 呼び名ごとに、当たる利用者を引く役割の一覧を、test-cases.mjs の rolesForName で返す。引く順は、(1) 役割の名前が呼び名と一字も違わない利用者、
// (2) 利用者の呼び名.json(info/)の対応で引いた役割の利用者、(3)「A か B」の呼び名を分けた役割(分けた役割も (1)(2) の順)。
// 戻り値: [{ role, users }] の配列(users は _ROLE が role と同じ利用者。いないときは空)。
const ROLE_MAP = loadRoleMap('.');
function rolesOf(name, users) { return rolesForName(name, users, ROLE_MAP.map).roles; }
// ── secrets の利用者の読み取り、ここまで ──

// secrets/ の 2 つのファイルを読む。読めないとき(EPERM ほか)は、理由を出して 2 で終える。値は出さない。
let secrets;
try { secrets = readSecrets(); } catch (e) { usage(e.message); }
// 利用者のパスワードの変数の名前と値の組(テストケースの JSON が字のまま書いたパスワードは、users.env の既にある利用者のパスワード)。
const pwPairs = secrets.users.filter((u) => u.password !== '').map((u) => [`E2E_USER_${u.key}_PASSWORD`, u.password]);
// 出力の行の、利用者の _ID と _PASSWORD の 4 文字以上の値を「<パスワードの字>」に伏せる(元のテストケースの JSON の期待結果の文を出す違反の行も、パスワードの字を出さない)。
const hidden = secretValues(secrets, 4);
// secrets/ の値を伏せるのは、secrets/ の値で伏せた期待結果の注記を受け、違反の行でその値を出さないため。
const fileMask = (m) => hidden.reduce((x, v) => x.split(v).join('<パスワードの字>'), String(m));
mask = (m) => maskText(fileMask(m));
// テストのファイルと部品(注記を含む)が、利用者のパスワードの値を字のまま持てば違反にする。元のテストケースの JSON が字のまま書いたパスワードを、手順の注記や fill( に写した形を見つけるため。
// 6 文字以上の値は、どこにあっても違反にし、6 文字より短い値は、元のテストケースの JSON にあり、引用符か鉤括弧で囲んだ字(fill('<値>') や注記の「<値>」)のときだけ違反にする。
// 利用者の呼び名.json の形の外れは、違反にする。
for (const m of ROLE_MAP.errors) fail(m);
const mdText = read(MD);
for (const f of code) {
  const lines = read(f).split('\n');
  const shown = f.split(path.sep).join('/');
  for (const [name, v] of pwPairs) {
    // 値の中の正規表現の特別な字を逃がすのは、値をそのままの字として探すため。
    const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 6 文字より短い値だけを引用符か鉤括弧で囲んだ形で探すのは、短い値で、関係のない字に当たらないようにするため。
    const re = v.length >= 6 ? null : new RegExp(`(['"\`「])${esc}(['"\`」])`, 'u');
    // 6 文字より短い値が元のテストケースの JSON にないときを飛ばすのは、元のテストケースの JSON が字のまま書いた短いパスワードだけを探すため。
    if (re && !mdText.includes(v)) continue;
    lines.forEach((l, k) => { if (re ? re.test(l) : l.includes(v)) fail(`${shown}:${k + 1}: secrets/ の変数 ${name} の値を字のまま書いている(パスワードは credentials.user(userFor('<呼び名>')).password で入れ、元のテストケースの JSON から写す注記では「<パスワードの字>」に置き換える)`); });
  }
}
const listOf = (cat, key) => { const v = info?.categories?.[cat]?.[key]; return Array.isArray(v) ? v : []; };
const rows = objs(mdT);
const stepLists = new Map(rowsOf(loadedCases.obj).map((r) => [r.id, r.手順]));
const cases = rows.map((r) => ({ id: r.ID, pre: r['前提条件'], steps: r['手順'] ?? '', prep: r['準備'] ?? '', stepList: stepLists.get(r.ID) ?? [] }));

// cases/<工程>/ と lib/ の中の、コードの拡張子のすべてのファイル(lib/auth.setup.e2e.ts を含む。node_modules と sessions も読む)を、
// 準備情報の ログイン.urls の 2 つの URL とともに、checkOpenUrls で確かめる。work/.e2e/try-files/ は読まず、読む部品の先が cases/<工程>/ と lib/ の外なら違反にする。
const ROOTS = [CASES, 'lib'];
const opens = walk(ROOTS, null)
  .filter((f) => CODE_EXT.test(f))
  .map((f) => ({ path: f.split(path.sep).join('/'), text: read(f) }));
checkOpenUrls({ stage, cases, files: opens, login: loginUrlsFrom(info), roots: ROOTS, screens: screenUrlMap(info) }).forEach(fail);
// 画面の受け手を、呼び出しの引数、オブジェクトや配列の要素、代入の右辺に置く形を違反にする。渡した先で、始まりの画面のほかの URL を開く形を、名前で追えないため。
for (const f of opens) for (const x of receiverValues(f.text)) fail(`${f.path}:${x.line}: 画面の受け手 ${x.name} を${x.kind}に置いている(画面の受け手は、fixture の名前のまま、その受け手の呼び出しと expect( の引数だけに使う)`);
// 確かめはテストのファイルの中に書く。テストのファイル(名前が .e2e.* のファイル)でない部品が expect を持てば違反にする。
for (const f of opens) if (!/\.e2e\.[a-z]+$/.test(f.path) && new RegExp(EXPECT.source).test(blankCode(f.text, true))) fail(`${f.path}: テストのファイルでない部品が expect を持つ(確かめはテストのファイルの中に書く)`);

// テストのファイルの確かめる文が、テストケースの期待結果のままかを確かめる。
// 許す値は、その行の準備と前提条件の「」の値と欄の全体と、準備の「<名前>: <値>」の値とし、
// 期待結果の注記 N から次の注記までの文には、期待結果 N の「」の値と文を追加する。テストケースが決めていない値は許さない。値は一字一句同じでなければ違反にする。
// 準備情報の データ.kinds の欄 asyncWork(遅れて終わる処理)の「終わったことが分かる値: 」の文の「」の値(欄 name がその行の字にある行)は、
// アプリのコードから探した値なので、許す値に入れず、違反の行で、待つ処理にだけ使うことを示す。
// 欄 name と値を持つ行だけを集めるのは、行ごとに当たる待つ値を選ぶため。
const waitRows = listOf('データ', 'kinds').map((r) => ({ name: String(r?.name ?? ''), values: quotedOf(String(r?.asyncWork ?? '').match(/終わったことが分かる値: ([^。]*)/)?.[1] ?? '') })).filter((r) => r.name && r.values.length > 0);
const starts = startUrls(cases, loginUrlsFrom(info).head);
// 期待結果の注記と、手順の番号の注記と、外した項目の注記を範囲の終わりにするのは、期待結果の番号ごとの範囲を決めるため。
const STOP = /^\s*\/\/\s*(?:期待結果 \d+\.|\d+\.|外した項目)/;
for (const f of files) {
  // ファイルの名前の「<工程>-」と「.e2e.ts」の間を ID とするのは、テストケースの JSON の行を引くため。
  const id = f.slice(stage.length + 1, -'.e2e.ts'.length);
  const row = rows.find((r) => r.ID === id);
  if (!row) continue;
  const text = read(path.join(CASES, f));
  const s = blankCode(text);
  const bare = blankCode(text, true);
  const lines = text.split('\n');
  // 注記と文字列の中の字を違反にしないため、コードの位置の当たりだけを違反にする。
  const at = (re, msg, src = bare) => { for (const x of src.matchAll(re)) if (bare[x.index] === s[x.index]) fail(`${CASES}/${f}:${bare.slice(0, x.index).split('\n').length}: ${msg}`); };
  // 確かめる文を無効にする形と、別の名前の expect と、角括弧のマッチャーを違反にする。
  // test と describe の fixme、skip、only を違反にするのは、確かめる文を実行しない形を見つけるため。
  at(/\btest\s*(?:\.\s*[\w$]+\s*)*\.\s*(?:fixme|skip|only|fail)\s*\(|\bdescribe\s*\.\s*(?:fixme|skip|only|fail)\s*\(/g, 'test.fixme、test.skip、test.only、test.fail で確かめる文を実行しない形か、確かめが外れても合格にする形にしている');
  // expect as、expect.configure、expect を別の変数に入れる形、expect[ を違反にするのは、別の名前の expect で確かめを逃れる形を見つけるため。
  at(/\bexpect\s+as\b|\bexpect\s*\.\s*configure\s*\(|=\s*expect\s*[;,\n)]|\bexpect\s*\[/g, 'expect を別の名前か角括弧で呼んでいる');
  // マッチャーと not を角括弧で呼ぶ形を違反にするのは、名前で読めないマッチャーを見つけるため。
  at(/\[\s*(['"`])(?:to[A-Z]\w*|not)\1\s*\]/g, 'マッチャーを角括弧で呼んでいる', s);
  const items = expectedItems(row['期待結果']);
  const base = [row['準備'] ?? '', row['前提条件']];
  const all = Object.values(row).join('\n');
  // 準備の「<名前>: <値>」の値を集めるのは、準備の値の全体を突き合わせる値に許すため。
  const prepVals = (row['準備'] ?? '').split('。').map((x) => x.split(': ').slice(1).join(': ').trim()).filter(Boolean);
  // 欄 name がその行の字にある行の待つ値を集めるのは、その値を突き合わせる値に書いた違反の行に、待つ処理にだけ使うことを添えるため。
  const waits = waitRows.filter((r) => all.includes(r.name)).flatMap((r) => r.values);
  // 待つ値を許す値に入れないのは、テストケースが決めていない値(突き合わせの埋めた値と、アプリのコードから探した終わったことが分かる値を含む)を許さないため。
  const baseAllowed = [...base.flatMap(quotedOf), ...base.filter(Boolean), ...prepVals];
  // 期待結果の番号ごとの、注記の行から次の注記の前までの範囲。
  // 「A か B」の行は、役割ごとのテストが同じ注記を持つので、注記のすべての出現を範囲にする。
  const regions = items.flatMap((it) => {
    // 注記は期待結果の文のままとし、元のテストケースの JSON が字のまま書いたパスワードの字だけは「<パスワードの字>」に置き換えた形(secrets/ の値か、read-masked.mjs の決まりで伏せた形)も許す。
    const froms = lines.map((l, k) => ([it.text, fileMask(it.text), maskText(it.text), mask(it.text)].some((t) => `// 期待結果 ${it.n}. ${t}` === l.trim()) ? k : -1)).filter((k) => k >= 0);
    // 注記がないときに -1 の範囲を 1 つ作るのは、注記の抜けを、あとで出すため。
    return (froms.length > 0 ? froms : [-1]).map((from) => {
      let to = from + 1;
      // 次の注記の行までを範囲にするのは、確かめる文を期待結果の番号に結び付けるため。
      while (from >= 0 && to < lines.length && !STOP.test(lines[to])) to++;
      return { ...it, from, to, got: [], sets: [] };
    });
  });
  // テストの本体の中で、expect より前の return を違反にする。
  const stmts = expectStatements(text);
  const lastExpect = stmts.length > 0 ? stmts[stmts.length - 1].at : -1;
  // 囲むブロックが 1 段までの return だけを見るのは、テストの本体の return だけを数え、入れ子の関数の中の return を数えないため。
  for (const x of s.matchAll(/\breturn\b/g)) if (bare[x.index] === s[x.index] && x.index < lastExpect && blocksAt(bare, x.index).length <= 1) fail(`${CASES}/${f}:${s.slice(0, x.index).split('\n').length}: テストの本体で、expect の文より前に return している`);
  for (const st of stmts) {
    const where = `${CASES}/${f}:${st.line}:`;
    const before = s.slice(0, st.at);
    // 文の前が await でない expect を違反にするのは、待たずに終わる確かめを見つけるため。
    if (!/\bawait\s*$/.test(before)) fail(`${where} await のない expect の文`);
    const kinds = blocksAt(bare, st.at);
    // 文の前の、; か { か } のあとの字を見るのは、同じ文の中の条件を見るため。
    const seg = bare.slice(Math.max(before.lastIndexOf(';'), before.lastIndexOf('{'), before.lastIndexOf('}')) + 1, st.at);
    // try、catch、if の中か、else、if (、&&、縦棒 2 つ、? のあとの文を違反にするのは、失敗を受け止めるか、実行しないことがある確かめを見つけるため。
    if (kinds.some((k) => k !== 'other') || /^\s*(?:else\b|if\s*\()|&&|\|\||\?/.test(seg)) fail(`${where} try か catch か条件の中の expect の文`);
    // expect の後ろに .catch、.then、.finally を続けて、失敗を捨てる形を見つけるため
    if (/\.\s*(?:catch|then|finally)\s*\(/.test(st.text)) fail(`${where} .catch( などを続けて、expect の失敗を捨てている`);
    // exact: false の指定で、部分の一致にする形を見つけるため
    if (/\bexact\s*:\s*false\b/.test(st.text)) fail(`${where} exact: false で部分の一致にしている`);
    // 引数の ignoreCase と useInnerText(キーの書き方によらず、文の中の語)を違反にするのは、大文字と小文字の違いや、見えない字の違いを無視する一致で、期待結果を弱める形を見つけるため。
    for (const x of st.text.matchAll(/\b(ignoreCase|useInnerText)\b/g)) fail(`${where} ${x[1]} で一致を弱めている(突き合わせる値は、期待結果の値と一字一句同じ字で確かめる)`);
    // 文字列か配列の文字列を渡す toContainText を見つけ、部分の一致を違反にするため
    if (/\.\s*toContainText\s*\(\s*\[?\s*['"`]/.test(st.text)) fail(`${where} 突き合わせの値が文字列の toContainText で、部分の一致にしている(文字列の値は toHaveText で全体を確かめる)`);
    // expect の最初の引数を取り出すのは、確かめる相手を見るため。
    const first = splitArgs(st.text.slice(st.text.indexOf('(') + 1, argsSpan(blankCode(st.text, true), st.text.indexOf('('))[1] - 1))[0] ?? '';
    // 最初の引数がリテラルだけの文を違反にするのは、画面を確かめずに必ず通る文を見つけるため。
    if (/^(?:true|false|null|undefined|-?\d[\d_.]*|(['"`])[^'"`]*\1)$/.test(first.trim())) fail(`${where} expect の最初の引数がリテラルだけで、画面を確かめていない`);
    const calls = checkedValues(st.text);
    // ロケーターを変数に入れて expect に渡すときは、変数を作った文の突き合わせる値も読む。
    const ref = st.text.match(/^expect\s*(?:\.\s*\w+\s*)?\(\s*([A-Za-z_$][\w$]*)\s*[,)]/)?.[1];
    // 受け手の変数を const、let、var で作った文の右辺を取り出し、突き合わせる値を読むため
    const decl = ref ? s.match(new RegExp(`\\b(?:const|let|var)\\s+${ref}\\s*=\\s*([^;]*)`))?.[1] : undefined;
    if (decl) calls.push(...checkedValues(decl).filter((c) => !c.kind.startsWith('to')));
    // 文が入る期待結果の番号の範囲を探すのは、文を番号に結び付けるため。
    const region = regions.find((r) => r.from >= 0 && st.line - 1 > r.from && st.line - 1 < r.to);
    // 期待結果の注記の範囲の expect の文は、テストの本体の最上段に置く。呼ばない関数や setTimeout( の中の expect は、実行されないまま、テストが合格になるため。
    const top = region ? topLevelProblem(s, bare, st.at) : '';
    if (top) fail(`${where} 期待結果 ${region.n} の expect の文が、テストの本体の最上段(入れ子の関数とブロックの外)にない(${top})`);
    // その番号の「」の値と文だけを追加するのは、ほかの番号の値で確かめる形を見つけるため。
    const allowed = new Set([...baseAllowed, ...(region ? [...quotedOf(region.text), region.text] : [])]);
    // 「」の値を持たない番号の期待結果(「注文の詳細の画面が出る。」)は、部品の取り方(getByRole の名前、getByText、getByLabel ほか。マッチャーでない呼び出し)の突き合わせる値に、
    // その番号の期待結果の文の中の 2 文字以上の字を、文の字のまま使ってよい(マッチャーは toBeVisible のような値のない形か、許す値で確かめる)。
    const plain = region && quotedOf(region.text).length === 0 ? region.text : '';
    // 始まりの画面の URL と、その番号の期待結果の文の中の URL だけを許すのは、準備情報のほかの画面の URL を toHaveURL に通さないため。
    const urlsOk = [...(starts.get(id) ?? []), ...(region ? [...region.text.matchAll(/(?:https?:\/\/[^\s「」、。()()]+|\/[\w\-./?=&%:#]+)/g)].map((x) => x[0]) : [])];
    const neg = negates(st.text);
    for (const c of calls) {
      for (const v of c.vars) fail(`${where} 確かめる文の ${c.kind} の突き合わせる値「${v}」が変数か式で、${id} の期待結果と照らせない`);
      for (const v of c.partial) fail(`${where} 確かめる文の ${c.kind} の正規表現「${v}」が錨(^ と $)を持たず、部分の一致にしている`);
      for (const v of c.icase ?? []) fail(`${where} 確かめる文の ${c.kind} の正規表現「${v}」がフラグ i を持ち、大文字と小文字を区別しない一致で弱めている`);
      for (const v of c.vals) {
        // toHaveURL は許す URL の型に、ほかは許す値に一字一句で当てるのは、期待結果のままかを確かめるため。
        const ok = c.kind === 'toHaveURL' ? urlsOk.some((u) => urlMatches(u, v)) : allowed.has(v) || (Boolean(plain) && !c.kind.startsWith('to') && v.length >= 2 && plain.includes(v));
        if (!ok) fail(`${where} 確かめる文の ${c.kind} の値「${v}」が、${id} の${c.kind === 'toHaveURL' ? '始まりの画面とその番号の期待結果の文の URL' : 'その番号の期待結果、準備、前提条件の「」の値か欄の値'}と一字一句同じでない${waits.includes(v) ? '(準備情報の データ.kinds の asyncWork の終わったことが分かる値は、期待結果を確かめる前の待つ処理(ロケーターの waitFor か、待つための部品の関数)にだけ使い、expect の突き合わせる値にしない)' : ''}`);
        if (region) region.got.push(v);
      }
      // 0 はないことを確かめる文のときだけ許すのは、期待結果にない数で確かめる形を見つけるため。
      if (c.kind === 'toHaveCount') for (const n of c.nums) if (!(region && (new RegExp(`(?<!\\d)${n}(?!\\d)`).test(region.text) || (n === 0 && negativeText(region.text))))) fail(`${where} toHaveCount(${n}) の数が、${id} のその番号の期待結果の文にない`);
    }
    // 文ごとの突き合わせる値の組を範囲に控えるのは、期待結果の 1 つの節の値が、1 つの文に揃うかを見るため。
    if (region) region.sets.push(calls.flatMap((c) => c.vals));
    // 打ち消す形の文の値が期待結果の値なら、その番号の期待結果が「ない」を確かめる文のときのほかは違反にする。
    // その番号の範囲がないときは、すべての番号の「」の値と文を、打ち消してはいけない値にする。
    const exp = region ? [...quotedOf(region.text), region.text] : items.flatMap((it) => [...quotedOf(it.text), it.text]);
    if (neg && !(region && negativeText(region.text)) && calls.some((c) => c.vals.some((v) => exp.includes(v)))) fail(`${where} 打ち消す形(.not.、toBeHidden、toHaveCount(0) など)で、${id} の期待結果の値を打ち消している`);
  }
  // 期待結果の番号ごとに、注記「// 期待結果 <番号>. <期待結果の文>」があり、次の注記までに expect の文があり、その突き合わせる値に期待結果の「」の値がすべてある。
  for (const r of regions) {
    if (r.from < 0) { fail(`${CASES}/${f}: 注記「// 期待結果 ${r.n}. ${r.text}」がない`); continue; }
    if (!stmts.some((st) => st.line - 1 > r.from && st.line - 1 < r.to)) { fail(`${CASES}/${f}:${r.from + 1}: 期待結果 ${r.n} の注記のあとに、expect の文がない`); continue; }
    // 利用者のパスワードの「」の値と、read-masked.mjs の決まりで伏せる「」の値は、突き合わせる値に書かない(credentials.user(...).password で入れる値で、AI は伏せた字を読まない)。
    for (const q of quotedOf(r.text).filter((x) => !pwPairs.some(([, v]) => v === x) && quotedOf(maskText(r.text)).includes(x))) if (!r.got.includes(q)) fail(`${CASES}/${f}:${r.from + 1}: 期待結果 ${r.n} の「${q}」を、注記のあとの expect の文の突き合わせる値に持たない`);
    // 期待結果の文を「」の外の読点で節に分け、「」の値を 2 つ以上持つ節(「状態」に「受付」と出る)は、その値のすべてを 1 つの expect の文(ロケーターを入れた変数を作った文を含む)の突き合わせる値に持つ。
    for (const part of clausesOf(r.text)) {
      const qs = quotedOf(part);
      if (qs.length >= 2 && qs.every((q) => r.got.includes(q)) && !r.sets.some((set) => qs.every((q) => set.includes(q)))) fail(`${CASES}/${f}:${r.from + 1}: 期待結果 ${r.n} の「${qs.join('」「')}」を、1 つの expect の文で確かめていない(ラベルと値を別々の確かめに分けず、その項目の部品への 1 つの確かめで見る)`);
    }
  }
}

// 呼び名を、括弧(半角と全角)と鉤括弧の外の「か」で分けた語の配列を返す(「A か B」の呼び名の役割。分かれないときは、呼び名だけ)。
function splitOr(name) {
  const out = [''];
  let depth = 0;
  for (const c of name) {
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === 'か' && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter(Boolean);
}
// テストの session は userFor('<呼び名>') とし、呼び名は、その行の前提条件の「だれ:」の呼び名か、それを「か」で分けた役割か、利用者の呼び名.json で引いた役割とする(lib/users.mjs が secrets/ から利用者を引く)。
// credentials.user( の引数は userFor('<呼び名>') とする。
// 「A か B」の呼び名の行(rolesOf が、secrets/ の利用者から役割を 2 つ以上返す行)は、役割ごとに、題名の末尾が「(<役割>)」で、session が userFor('<役割>') のテストを持つ。
for (const f of files) {
  // ファイルの名前の「<工程>-」と「.e2e.ts」の間を ID とするのは、テストケースの JSON の行を引くため。
  const id = f.slice(stage.length + 1, -'.e2e.ts'.length);
  const row = rows.find((r) => r.ID === id);
  if (!row) continue;
  const text = blankCode(read(path.join(CASES, f)));
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  const names = whoNames(row['前提条件'] ?? '');
  // 前提条件の呼び名と、それを「か」で分けた役割を許すのは、userFor に渡す呼び名を、その行の前提条件に限るため。
  const allowedNames = new Set(names.flatMap((n) => [n, ...splitOr(n), ...rolesOf(n, secrets.users).map((x) => x.role)]));
  // userFor('<呼び名>') の形を決めるのは、session と credentials.user の引数の形を確かめるため。
  const USER_FOR = /^userFor\s*\(\s*(['"`])([^'"`]+)\1\s*\)$/;
  // test( の題名と、オプションの { } の中を取り出すのは、テストごとの session を見るため。
  const tests = [...text.matchAll(/\btest\s*\(\s*(['"`])((?:(?!\1).)*)\1\s*,\s*\{([^}]*)\}/g)].map((m) => {
    // session の値の字を取るのは、userFor の形かを見るため。
    const raw = m[3].match(/\bsession\s*:\s*([^,}]+)/)?.[1]?.trim();
    return { at: m.index, title: m[2], raw, session: raw === undefined ? undefined : raw.match(USER_FOR)?.[2] ?? null };
  });
  for (const t of tests) {
    // session を持たないテストを飛ばすのは、ログインしていない行と、ログインの手順の行は session を書かないため。
    if (t.raw === undefined) continue;
    if (t.session === null) fail(`${CASES}/${f}:${lineOf(t.at)}: テスト「${t.title}」の session が「${t.raw}」で、userFor('<呼び名>') の形でない(利用者は lib/users.mjs の userFor で呼び名から引く)`);
    else if (!allowedNames.has(t.session)) fail(`${CASES}/${f}:${lineOf(t.at)}: テスト「${t.title}」の session の呼び名「${t.session}」が、${id} の前提条件の「だれ:」の呼び名(${[...allowedNames].join('、') || 'なし'})にない`);
  }
  // credentials.user( の呼び出しを、空白が挟まる書き方も含めて見つけるため
  for (const m of text.matchAll(/\bcredentials\s*\.\s*user\s*\(/g)) {
    const [a, b] = argsSpan(text, m.index + m[0].length - 1);
    const arg = text.slice(a + 1, b - 1).trim();
    if (!USER_FOR.test(arg)) fail(`${CASES}/${f}:${lineOf(m.index)}: credentials.user( の引数が「${arg}」で、userFor('<呼び名>') の形でない`);
  }
  for (const name of names) {
    const roles = rolesOf(name, secrets.users);
    // 役割が 1 つで、呼び名と違う役割(利用者の呼び名.json の対応で引いた役割)のときは、session を呼び名のままにした形を違反にする(呼び名で利用者を引けないため)。
    if (roles.length === 1 && roles[0].role !== name && tests.some((t) => t.session === name)) fail(`${CASES}/${f}: 呼び名「${name}」は、利用者の呼び名.json で役割「${roles[0].role}」に引くので、session を userFor('${roles[0].role}') にする`);
    // 役割が 2 つより少ない呼び名を飛ばすのは、「A か B」の呼び名だけを確かめるため。
    if (roles.length < 2) continue;
    for (const r of roles) if (!tests.some((t) => t.session === r.role && t.title.endsWith(`(${r.role})`))) fail(`${CASES}/${f}: 呼び名「${name}」の役割「${r.role}」のテストがない(「A か B」の行は、役割を 1 つに選ばず、役割ごとに、題名の末尾が「(<役割>)」で session が userFor('${r.role}') のテストを書く)`);
  }
}

for (const e of errors) console.log(mask(e));
console.log(errors.length > 0 ? `問題あり: 静的な確かめ ${errors.length} 件` : '問題なし: 静的な確かめ');
process.exit(errors.length > 0 ? 1 : 0);
