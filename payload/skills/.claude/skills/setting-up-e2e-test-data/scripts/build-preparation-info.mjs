#!/usr/bin/env node
// 目的: e2e の準備情報(<e2e のフォルダ>/info/準備情報.json)を形 SCHEMA で確かめ、人が読む HTML の「E2E テスト準備情報」を <e2e のフォルダ>/reports/準備情報.html の 1 ファイルに作る。--compare --from のときは、一時フォルダの準備情報の下書きを形で確かめ、何も書かずに、準備情報.json と準備情報.html を今の中身と比べた結果だけを出す
// 引数: [--compare --from "<準備情報の下書きの JSON>"] "<e2e のフォルダ>"
// 読むもの: このスキルの assets/skill-output.css(共通の見た目)、<e2e のフォルダ>/info/準備情報.json(--compare のときは、下書きの JSON と、今の準備情報.json と準備情報.html)、このスキルのツールのフォルダ .tools/node_modules の eta と minisearch、根拠のファイル(あるかだけ)
// 書くもの: <e2e のフォルダ>/reports/準備情報.html(--compare のときは書かず、「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 2 行を標準出力に出す)
// 終了コード: 0 は HTML を書いたか、比べた。1 は準備情報.json(--compare のときは下書き)が形に合わないか読めない。2 は呼び出しの誤りか、eta か minisearch を読めない
// 1. 準備情報.json を、このスクリプトが持つ JSON Schema(SCHEMA)で確かめる。合わない欄があれば、欄ごとに 1 行を出し、終了コード 1 で止まる。文字の欄に「step <数>-<数>」(手順書の番号)があるときも、形の違反として止まる。形に合ったときは、欄の間の決まり(DB の種類が postgres、mysql、sqlserver のときの データ.db.command が JSON の配列か、画面.facts の行「公開パスの頭」が 1 行あり、画面.screens の url と ログイン.urls がその頭で始まるか、起動済みの環境を使う形のときの 環境.facts の行「起動済みの環境をテストに使う許し」)も確かめ、外れた欄を直し方とともに出す。
// 2. このスキルの .tools/node_modules の eta で 1 枚の HTML を組む(HTML の作り方はスキル本体なので、道具も e2e/ でなくスキルの側に置く)。CSS、minisearch(UMD)、検索の索引、画面を切り替える JS は、すべてその HTML の中に入れ、外のファイルを読まない。
// 3. 左のメニューで選んだカテゴリー(と「はじめに」)だけを出す。切り替えはアンカー(#<カテゴリーの id>)、行のアンカーは <カテゴリーの id>--<節>-<行の id>。
// 根拠の source.file と、行の ref は、リポジトリのいちばん上からの相対パスか絶対パス。絶対パスはそのまま確かめ、HTML にも絶対パスで出す。ref は、HTML を別のフォルダに写してもリンクが切れないように、リンクにせず、パスを文字(code)で出す。ファイルがないときは警告を出す。
// check-e2e-setup.mjs の確かめ info は、このファイルの SCHEMA と validate を import して使う(HTML は作らない)。
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ── 準備情報.json の形 ──
// すべての項目は、根拠(evidence)を 1 つ以上持つ。根拠は、ファイルと行(source)か、実行したコマンドと終了コードと時刻(verified)。
// アプリの標準のファイルは中身を写さず、ref でリポジトリのいちばん上からのパスか絶対パスを指す。決まらない値は「リポジトリに書かれていない」と書く。
const STATUS = ['できている', 'まだ', '確かめていない'];
const id = { $ref: '#/$defs/id' };
const evidence = { $ref: '#/$defs/evidence' };
const ref = { $ref: '#/$defs/ref' };
const str = (title, extra = {}) => ({ type: 'string', title, ...extra });
const code = (title) => str(title, { 'x-code': true });
const status = (title) => ({ $ref: '#/$defs/status', title });
const ids = (title) => ({ type: 'array', title, minItems: 1, items: { type: 'string' } });
const list = (title, def) => ({ type: 'array', title, items: { $ref: `#/$defs/${def}` } });
const item = (title, value) => ({ type: 'object', title, required: ['value', 'evidence'], additionalProperties: false, properties: { value, evidence } });
// 欄の集まりの節(1 つの値ごとに 1 行の表で出す)。
const items = (title, props) => ({ type: 'object', title, 'x-items': true, required: Object.keys(props), additionalProperties: false, properties: props });
const row = (required, properties) => ({ type: 'object', required: ['id', 'name', ...required, 'evidence'], additionalProperties: false, properties: { id, ...properties, evidence } });
const cat = (properties) => ({ type: 'object', required: Object.keys(properties), additionalProperties: false, properties });

// SCHEMA と HTML と check-e2e-setup.mjs が、同じ 16 のカテゴリーを同じ順で使うため
export const CATEGORY_NAMES = ['環境', 'ログイン', 'アカウント', '画面', '画面の部品', 'データ', 'アプリの前提', 'テストの実行', '根拠', '情報の置き場所', '初回の準備', '依存と外部サービス', '既知の初期状態', '確認の方法', 'つまずきやすい点', '用語'];
// 副題を、HTML と SCHEMA の enum で同じ 1 つの字にするため
export const SUBTITLE = 'テスト用の環境、アカウント、画面、データ、実行の方法';
export const NOT_WRITTEN = 'リポジトリに書かれていない';
// アカウント.usersFile の value(利用者の定義のファイルのパス。字のまま)。
export const USERS_FILE = 'e2e/secrets/users.env';
// アカウント.addMethod の value の頭(テスト専用の利用者の追加の仕方)。check-e2e-setup.mjs の accounts も、この 4 つを使う。
export const ADD_METHODS = ['e2e の seed で追加する', 'サービスが起動のときに', 'テストの中で作る', '追加できない: '];
// 最上位の欄「プロジェクトが持つ部品」の名前。準備のスキルが作り、UI を壊すスキルが screens/ の件を追加する(改造の跡)。
export const PARTS_KEY = 'プロジェクトが持つ部品';
// lastCheck の値: 合格、未確認、「不合格: <理由>」のどれか。
export const LAST_CHECK = '^(合格|未確認|不合格: .+)$';

export const SCHEMA = {
  title: 'E2E テスト準備情報',
  description: 'AI が読む E2E テストの準備情報。16 のカテゴリーを持ち、すべての項目は根拠(source か verified)を 1 つ以上持つ。アプリの標準のファイルは中身を写さず ref で指す。',
  type: 'object',
  required: ['meta', PARTS_KEY, 'categories'],
  additionalProperties: false,
  properties: {
    [PARTS_KEY]: {
      type: 'array', title: 'プロジェクトが持つ部品',
      items: {
        type: 'object', required: ['file', 'template', 'version', 'wrote', 'lastCheck'], additionalProperties: false,
        properties: {
          // 雛形の版を、write-prep-files.mjs が数の組で比べる <数>.<数>.<数> の形に限るため
          file: str('ファイル(e2e/ からの相対パス)'), template: str('雛形の名前'), version: str('雛形の版', { pattern: '^[0-9]+\\.[0-9]+\\.[0-9]+$' }),
          wrote: str('何を調べて書いたか'), lastCheck: str('最後に確かめた結果', { pattern: LAST_CHECK }),
        },
      },
    },
    meta: {
      type: 'object', required: ['title', 'subtitle', 'app', 'sources'], additionalProperties: false,
      properties: {
        title: str('題名(<アプリの名前> E2E テスト準備情報)'),
        subtitle: str('副題', { enum: [SUBTITLE] }),
        app: str('アプリの名前'),
        sources: { type: 'array', title: '元の文書', minItems: 1, items: { type: 'string' } },
        resultsAt: str('最後の結果の時刻'),
      },
    },
    categories: {
      type: 'object', required: CATEGORY_NAMES, additionalProperties: false,
      properties: {
        環境: cat({
          shape: items('テスト用の環境の形', {
            shape: item('形', { type: 'string', enum: ['実行のたびに立てて止める', '起動済みのテスト専用の環境を使う'] }),
            runningUrl: item('起動済みのときの応答を確かめる URL', { type: 'string', 'x-code': true }),
          }),
          facts: list('テスト用の環境の分け方', 'fact'),
          processes: list('起動と停止', 'process'),
        }),
        ログイン: cat({
          urls: items('ログインの URL', {
            loginUrl: item('ログインの画面の URL', { type: 'string', 'x-code': true }),
            homeUrl: item('ログインのあとの最初の画面の URL', { type: 'string', 'x-code': true }),
          }),
          facts: list('ログインの仕方', 'fact'),
          elements: list('ログインで使う部品', 'element'),
        }),
        アカウント: cat({
          // 利用者の ID、役割、変数の名前、パスワードは持たない。利用者は、secrets/ の 2 つのファイルだけが持つ。
          usersFile: item('利用者の定義のファイル', { type: 'string', 'x-code': true, enum: [USERS_FILE] }),
          // 追加の仕方を ADD_METHODS の初めの 3 つか、空白でない理由を持つ「追加できない: 」の 4 つの形に限るため
          addMethod: item('テスト専用の利用者の追加の仕方', { type: 'string', pattern: `^(${ADD_METHODS.slice(0, 3).join('|')}|追加できない: \\S)` }),
          // 役割の使い道(できる仕事と根拠)。users.env は秘密のファイルなので、画面を受け取るスキルが画面を開く役割を選ぶ手がかりを、ここに持たせる。1 行は users.env の ROLE の値 1 つ。
          roles: list('役割の一覧', 'role'),
        }),
        画面: cat({
          language: items('画面の言語', {
            locale: item('画面の言語', { type: 'string', 'x-code': true }),
            configSpec: item('e2e.config.ts での指定', { type: 'string', 'x-code': true }),
          }),
          facts: list('画面の道筋', 'fact'),
          // 画面の一覧。どのスキルも行を書かず、初めは空の配列にする。前の準備情報に行があるときは、値を変えずに残す。
          screens: list('画面の一覧', 'screen'),
          caseScreens: list('テストケースに出る画面', 'caseScreen'),
        }),
        画面の部品: cat({ components: list('画面の標準の部品の作りと待ち方と注意すべき動き', 'component') }),
        データ: cat({
          kinds: list('データの作り方', 'dataKind'),
          db: items('テスト用の DB の操作', {
            // 4 つ以外の DB は、スキルが lib/data.ts を書かず、プロジェクトが書くので、値を project にする
            kind: item('DB の種類', { type: 'string', enum: ['sqlite', 'postgres', 'mysql', 'sqlserver', 'project'] }),
            command: item('DB に入るコマンド', { type: 'string', 'x-code': true }),
            checkColumn: item('確かめに使う表と列', { type: 'string', 'x-code': true }),
            marker: item('目印', { type: 'string', 'x-code': true }),
          }),
          counting: items('件数の数え方', {
            listQuery: item('表の一覧を取る問い合わせ', { type: 'string', 'x-code': true }),
            dbFile: item('DB のファイル', { type: 'string', 'x-code': true }),
          }),
          cleanupRows: list('数える前に消す行', 'cleanupRow'),
          dbAccess: list('DB の操作の決まり', 'fact'),
          states: list('データの状態の作り方', 'fact'),
          requiredData: list('要るデータ', 'requiredDatum'),
        }),
        アプリの前提: cat({ premises: list('製品の前提', 'fact') }),
        テストの実行: cat({
          commands: list('テストを実行するコマンド', 'command'),
          rules: list('実行するときの決まり', 'fact'),
          outsideSandbox: list('サンドボックスの外で実行する操作', 'fact'),
        }),
        根拠: cat({ files: list('読んだファイルの一覧', 'readFile') }),
        情報の置き場所: cat({ locations: list('結果と設定のファイル', 'location') }),
        初回の準備: cat({ prerequisites: list('前提', 'fact'), steps: list('初めて実行する前に実行するコマンド', 'command') }),
        依存と外部サービス: cat({ deps: list('依存と外部サービス', 'dependency') }),
        既知の初期状態: cat({ facts: list('実行を始めたときの DB とアカウント', 'fact') }),
        確認の方法: cat({ checks: list('準備の状況', 'check'), next: list('このあとにすること', 'fact') }),
        つまずきやすい点: cat({ pitfalls: list('気を付けること', 'fact') }),
        用語: cat({ terms: list('この準備情報で使う言葉', 'fact') }),
      },
    },
  },
  $defs: {
    // id を、HTML の行のアンカーと検索の id に使える英小文字と数字と - の字に限るため
    id: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' },
    status: { type: 'string', enum: STATUS },
    ref: { type: 'string', title: 'ファイル', description: 'リポジトリのいちばん上からの相対パスか、絶対パス。中身は写さない。' },
    source: { type: 'object', required: ['file', 'line'], additionalProperties: false, properties: { file: { type: 'string' }, line: { type: 'integer', minimum: 1 } } },
    verified: { type: 'object', required: ['command', 'exitCode', 'at'], additionalProperties: false, properties: { command: { type: 'string' }, exitCode: { type: 'integer' }, at: { type: 'string' } } },
    evidenceItem: {
      oneOf: [
        { type: 'object', required: ['source'], additionalProperties: false, properties: { source: { $ref: '#/$defs/source' } } },
        { type: 'object', required: ['verified'], additionalProperties: false, properties: { verified: { $ref: '#/$defs/verified' } } },
      ],
    },
    evidence: { type: 'array', title: '根拠', minItems: 1, items: { $ref: '#/$defs/evidenceItem' } },
    fact: row(['value'], { name: str('項目'), value: str('中身'), ref }),
    process: row(['start', 'cwd', 'stop', 'ports', 'envVars', 'healthUrl'], {
      name: str('プロセス'), start: code('起動のコマンド'), cwd: str('実行するフォルダ'), stop: str('停止のコマンド'),
      ports: str('使うポート'), envVars: str('要る環境変数'), healthUrl: code('応答を確かめる URL'), ref,
    }),
    element: row(['locator', 'how'], { name: str('部品'), locator: code('ロケーター'), how: str('作りと探し方') }),
    screen: row(['url', 'howToReach', 'paramSource', 'opened'], {
      name: str('画面'), url: code('URL'), howToReach: str('ログインのあとの最初の画面からのたどり方'),
      paramSource: str('開くのに要る値の作り方'), opened: status('テストで開いたか'),
    }),
    role: row(['description'], { name: str('役割'), description: str('できる仕事'), ref }),
    caseScreen: row(['url', 'howToReach'], { name: str('画面'), url: code('URL'), howToReach: str('ログインのあとの最初の画面からのたどり方') }),
    component: row(['structure', 'locator', 'wait', 'quirk'], {
      name: str('部品'), structure: str('作り'), locator: code('ロケーター'), wait: str('待ち方'), quirk: str('注意すべき動き'), ref,
    }),
    dataKind: row(['create', 'read', 'remove', 'count', 'needForScreen', 'appAdds', 'safeValue', 'asyncWork'], {
      name: str('データの種類'), create: str('作る手段'), read: str('読む手段'), remove: str('消す手段'), count: str('数える手段'),
      needForScreen: str('画面が出すのに要るもの'), appAdds: str('アプリが裏で追加するもの'), safeValue: str('既定を動かさない値'), asyncWork: str('遅れて終わる処理'),
    }),
    cleanupRow: row(['value'], { name: str('表'), value: str('消す行の条件') }),
    requiredDatum: row(['caseIds', 'status'], {
      name: str('条件'), caseIds: ids('使う ID'), status: status('確かめ'), notCreated: str('作らない理由(テストケースが決めていない仮-番号)'),
    }),
    command: row(['command', 'cwd', 'status'], {
      name: str('すること'), command: code('コマンド'), cwd: str('実行するフォルダ'), result: code('結果のファイル'), status: status('実行したか'),
    }),
    readFile: row(['what', 'ref'], { name: str('パス'), what: str('書いてあること'), ref }),
    location: row(['ref', 'what'], { name: str('情報'), ref, what: str('書いてあること') }),
    dependency: row(['version', 'use'], { name: str('名前'), version: str('版'), use: str('使い道'), ref }),
    check: row(['status', 'result'], { name: str('確かめること'), status: status('状態'), result: str('確かめた結果') }),
  },
};

// ── 形の確かめ(内部の $ref、type、enum、pattern、minimum、required、additionalProperties、items、minItems、oneOf を読む) ──
export function resolveRef(node) {
  while (node && node.$ref) {
    // $ref の #/ のあとを / で分けて SCHEMA の中をたどり、内部の $ref だけを読むため
    const target = node.$ref.slice(2).split('/').reduce((o, k) => o[k], SCHEMA);
    const { $ref, ...rest } = node;
    node = { ...target, ...rest };
  }
  return node;
}
const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v);
function check(value, node, path, errors) {
  node = resolveRef(node);
  if (node.oneOf) {
    const ok = node.oneOf.filter((alt) => { const e = []; check(value, alt, path, e); return e.length === 0; });
    if (ok.length !== 1) errors.push(`${path}: source か verified のどちらか 1 つだけを持つ形に合わない`);
    return;
  }
  const t = typeOf(value);
  if (node.type && !(t === node.type || (node.type === 'number' && t === 'integer'))) { errors.push(`${path}: 型が ${node.type} でない(${t})`); return; }
  if (node.enum && !node.enum.includes(value)) errors.push(`${path}: ${JSON.stringify(value)} は ${node.enum.join('、')} のどれでもない`);
  // pattern を持つ欄の字の形を、日本語の字も 1 字として読む u の指定で確かめるため
  if (node.pattern && t === 'string' && !new RegExp(node.pattern, 'u').test(value)) errors.push(`${path}: 形 ${node.pattern} に合わない`);
  if (node.minimum !== undefined && typeof value === 'number' && value < node.minimum) errors.push(`${path}: ${node.minimum} より小さい`);
  if (t === 'object') {
    for (const k of node.required ?? []) if (!(k in value)) errors.push(`${path}: 欄 ${k} がない`);
    for (const [k, sub] of Object.entries(node.properties ?? {})) if (k in value) check(value[k], sub, `${path}.${k}`, errors);
    if (node.additionalProperties === false) for (const k of Object.keys(value)) if (!(k in (node.properties ?? {}))) errors.push(`${path}: 決まっていない欄 ${k}`);
  }
  if (t === 'array') {
    if (node.minItems !== undefined && value.length < node.minItems) errors.push(`${path}: 要素が ${node.minItems} 個より少ない`);
    if (node.items) value.forEach((v, i) => check(v, node.items, `${path}[${i}]`, errors));
  }
}
// 準備情報の値を SCHEMA で確かめ、合わない欄の行の配列を返す(合うときは空の配列)。題名が「<meta.app> E2E テスト準備情報」かも見る。
export function validate(data) {
  const errors = [];
  check(data, SCHEMA, '$', errors);
  // 人が読む欄に、手順書の step の番号を書かない。
  (function walk(v, path) {
    // 手順書の番号「step <数>-<数>」を人が読む欄に残さず、何で確かめるかを書かせるため
    if (typeof v === 'string') { const m = v.match(/step \d+-\d+/); if (m) errors.push(`${path}: 人が読む欄に手順書の番号「${m[0]}」がある(番号を消し、何で確かめるかを書く)`); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, `${path}.${k}`));
  })(data, '$');
  if (errors.length === 0 && data.meta.title !== `${data.meta.app} E2E テスト準備情報`) errors.push(`$.meta.title: 「${data.meta.title}」が「${data.meta.app} E2E テスト準備情報」でない`);
  // 欄の間の決まりは、欄がそろった形のときだけ確かめる(欠けた欄の行と重ねて出さないため)
  if (errors.length === 0) errors.push(...crossCheck(data.categories));
  return errors;
}

// 欄の間の決まり: DB に入るコマンドの形、画面の公開パスの頭と画面のパス、起動済みの環境をテストに使う許し。
// DB に入るコマンドを、lib/data.ts が引数の配列として受ける DB の種類(sqlite はファイルのパスなので外す)
const ARGV_KINDS = ['postgres', 'mysql', 'sqlserver'];
const PATH_HEAD = '公開パスの頭';
const RUNNING_ALLOWED = '起動済みの環境をテストに使う許し';
// URL の字から、頭を比べるパスを取り出す(http から始まる URL は、パスとクエリだけにする)
const pathOf = (u) => { if (!/^https?:\/\//u.test(u)) return u; try { const x = new URL(u); return `${x.pathname}${x.search}`; } catch { return u; } };
function crossCheck(c) {
  const out = [];
  const db = c.データ.db;
  if (ARGV_KINDS.includes(db.kind.value)) {
    let argv = null;
    try { argv = JSON.parse(db.command.value); } catch { /* 読めないときは、下で直し方を添えて出す */ }
    if (!Array.isArray(argv) || argv.length === 0 || !argv.every((x) => typeof x === 'string' && x !== '')) {
      out.push(`$.categories.データ.db.command.value: DB の種類が ${db.kind.value} なのに、DB に入るコマンドが JSON の配列として読めない。直し方: コマンドと引数を、二重引用符の JSON の配列(例: ["docker", "exec", "-i", "<コンテナの名前>", "psql"])で書き、準備情報.json の中では二重引用符を \\" と書く(単引用符の配列 ['docker', …] は JSON として読めない)`);
    }
  }
  const heads = c.画面.facts.filter((f) => f.name === PATH_HEAD);
  if (heads.length !== 1) {
    out.push(`$.categories.画面.facts: 行「${PATH_HEAD}」が ${heads.length} 行ある(1 行のはず)。直し方: アプリの設定かリポジトリから調べた公開パスの頭(例: /app)か「なし」を、根拠のファイルと行とともに 1 行で書く`);
  } else {
    const head = heads[0].value;
    // 公開パスの頭を、/ で始まり / で終わらない、空白とクエリを持たないパスに限るため
    if (head !== 'なし' && !/^\/[^\s?#]*[^/\s?#]$/u.test(head)) out.push(`$.categories.画面.facts: 行「${PATH_HEAD}」の値「${head}」が、/ で始まり / で終わらないパス(例: /app)か「なし」でない。直し方: 頭の最後の / を外すか、頭がないときは「なし」と書く`);
    else if (head !== 'なし') {
      const starts = (u) => { const p = pathOf(u); return p === head || p.startsWith(`${head}/`) || p.startsWith(`${head}?`) || p.startsWith(`${head}#`); };
      const fix = `直し方: 公開パスの頭 ${head} を道筋の定義の字の前に付けた、ブラウザで実際に開ける形で書く`;
      c.画面.screens.forEach((s, i) => { if (!starts(s.url)) out.push(`$.categories.画面.screens[${i}].url: 「${s.url}」が、公開パスの頭 ${head} で始まらない。${fix}`); });
      for (const k of ['loginUrl', 'homeUrl']) {
        const u = c.ログイン.urls[k].value;
        if (u !== 'なし' && !starts(u)) out.push(`$.categories.ログイン.urls.${k}.value: 「${u}」が、公開パスの頭 ${head} で始まらない。${fix}`);
      }
    }
  }
  if (c.環境.shape.shape.value === '起動済みのテスト専用の環境を使う') {
    const allowed = c.環境.facts.find((f) => f.name === RUNNING_ALLOWED);
    // 許しを、依頼の文の引用、決まりのファイルの行の引用、会話の引用、ユーザーの答えの 4 つの形に限るため
    if (!allowed || !/^(依頼の文: 「.+」|\S+:\d+: 「.+」|会話: 「.+」|ユーザーの答え: 使う)$/u.test(allowed.value)) {
      out.push(`$.categories.環境.facts: 起動済みのテスト専用の環境を使う形なのに、行「${RUNNING_ALLOWED}」が、「依頼の文: 「<引用>」」「<ファイル>:<行>: 「<引用>」」「会話: 「<引用>」」「ユーザーの答え: 使う」のどれも持たない。直し方: 依頼の文か決まりのファイルが起動済みの環境をテストに使うことを許す文を引用して書き、どちらにもないときは「実行のたびに立てて止める」にするか、ユーザーに聞いて決める`);
    }
  }
  return out;
}

// ── 人が読む HTML ──
// ページのアンカーの名前を英字の決まった名前にし、ページを 16 のカテゴリーの順で並べるため
const CATS = [
  ['環境', 'environment'], ['ログイン', 'login'], ['アカウント', 'accounts'], ['画面', 'screens'],
  ['画面の部品', 'components'], ['データ', 'data'], ['アプリの前提', 'app-premises'], ['テストの実行', 'running'],
  ['根拠', 'sources'], ['情報の置き場所', 'locations'], ['初回の準備', 'first-setup'], ['依存と外部サービス', 'dependencies'],
  ['既知の初期状態', 'initial-state'], ['確認の方法', 'checks'], ['つまずきやすい点', 'pitfalls'], ['用語', 'glossary'],
];
// 左の目次を、読む人が探す順の 5 つのまとまりにするため
export const GROUPS = [
  { label: '準備の状態', categories: ['確認の方法', '既知の初期状態'] },
  { label: '実行と環境', categories: ['初回の準備', 'テストの実行', '環境', 'ログイン'] },
  { label: 'テストの対象', categories: ['アカウント', '画面', '画面の部品', 'データ', '依存と外部サービス'] },
  { label: '注意事項', categories: ['アプリの前提', 'つまずきやすい点'] },
  { label: '参考情報', categories: ['根拠', '情報の置き場所', '用語'] },
];

const TEMPLATES = {
  '@doc': `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><%= it.site.title %></title>
<style>
<%~ it.style %>
</style>
<script>
<%~ it.themeJs %>
</script>
</head>
<body>
<header class="top" data-so-chrome>
  <a class="site" href="#intro"><%= it.site.title %><span class="site-sub so-sub"><%= it.site.subtitle %></span></a>
  <div class="search">
    <label class="sr-only" for="q">キーワードで探す</label>
    <input id="q" type="search" placeholder="キーワードで探す" autocomplete="off">
    <div id="results" class="results" hidden></div>
  </div>
</header>
<div class="wrap">
  <details class="toc" id="toc" data-so-chrome open>
    <summary>目次</summary>
    <nav class="so-nav" aria-label="目次">
      <a class="home" href="#intro" data-page="intro">はじめに</a>
      <% it.groups.forEach(function (g) { %>
      <p class="group so-sub"><%= g.label %></p>
      <ul>
        <% g.categories.forEach(function (c) { %>
        <li><a href="#<%= c.slug %>" data-page="<%= c.slug %>"><%= c.name %></a></li>
        <% }) %>
      </ul>
      <% }) %>
    </nav>
  </details>
  <main>
    <div class="page" id="page-intro" data-page="intro">
<%~ include('@index', it) %>
    </div>
    <% it.pages.forEach(function (p) { %>
    <div class="page" id="page-<%= p.slug %>" data-page="<%= p.slug %>" hidden>
<%~ include('@category', { category: p }) %>
    </div>
    <% }) %>
  </main>
</div>
<script>
<%~ it.minisearch %>
</script>
<script>
<%~ it.searchData %>
</script>
<script>
<%~ it.appJs %>
</script>
</body>
</html>
`,
  '@index': `<section class="section so-card">
  <h2>準備の状況</h2>
  <ul class="status-list">
    <% it.checks.forEach(function (c) { %>
    <li>
      <span class="badge so-tag <%= c.cls %>"><%= c.status %></span>
      <div>
        <p class="status-name"><%= c.name %></p>
        <p class="status-result"><%= c.result %></p>
        <%~ include('@evidence', { evidence: c.evidence }) %>
      </div>
    </li>
    <% }) %>
  </ul>
  <p class="more"><a href="<%= it.links.checks %>">確認の方法を見る</a></p>
</section>

<section class="section so-card">
  <h2>テストを実行するコマンド</h2>
  <p>e2e のフォルダで実行します。<%= it.shapeNote %>初めて実行するときは、先に<a href="<%= it.links.first %>">初回の準備</a>をします。</p>
  <% it.commands.forEach(function (c) { %>
  <div class="cmd">
    <div class="cmd-head"><span><%= c.name %></span> <span class="badge so-tag <%= c.cls %>"><%= c.status %></span></div>
    <pre class="cmdbox"><code class="so-code"><%= c.command %></code></pre>
  </div>
  <% }) %>
</section>

<section class="section so-card">
  <h2>プロジェクトが持つ部品</h2>
  <p>スキルが初回だけ雛形から作り、以後は上書きしない部品です。アプリに合わせて改造してよく、合否はスキルの確かめで決めます。</p>
  <% if (it.parts.length === 0) { %><p class="empty">なし</p><% } else { %>
  <ul class="plain">
    <% it.parts.forEach(function (p) { %><li><code class="so-code"><%= p.short %></code>(雛形 <%= p.templateShort %> <%= p.version %>)。<%= p.wrote %>。最後に確かめた結果: <%= p.lastCheck %> <details class="rec"><summary>詳しい記録</summary><code class="so-code"><%= p.file %></code> <span>雛形: <%= p.template %></span></details></li><% }) %>
  </ul>
  <% } %>
</section>

<section class="section so-card">
  <h2>次にすること</h2>
  <% if (it.next.length === 0) { %><p class="empty">なし</p><% } else { %>
  <ul class="plain">
    <% it.next.forEach(function (n) { %><li><%= n.value %> <%~ include('@evidence', { evidence: n.evidence }) %></li><% }) %>
  </ul>
  <% } %>
</section>

<section class="section so-card">
  <h2>状態のバッジ</h2>
  <p class="legend"><span class="badge so-tag ok">できている</span> 実行して確かめた <span class="badge so-tag todo">まだ</span> まだ作っていない <span class="badge so-tag unk">確かめていない</span> ファイルから書いたが、実行していない</p>
</section>
`,
  '@category': `
<section class="section so-card page-head">
<p class="crumb so-sub"><%= it.category.group %></p>
<h1><%= it.category.name %></h1>
<% if (it.category.sections.length > 1) { %>
<ul class="jump">
  <% it.category.sections.forEach(function (s) { %><li><a href="#<%= s.anchor %>"><%= s.title %></a></li><% }) %>
</ul>
<% } %>
</section>
<% it.category.sections.forEach(function (s) { %>
<%~ include('@section', { section: s }) %>
<% }) %>
`,
  '@section': `<% const s = it.section; %>
<section class="section so-card" id="<%= s.anchor %>">
  <h2><%= s.title %> <span class="count so-sub"><%= s.rows.length %> 件</span></h2>
  <% if (s.rows.length === 0) { %>
  <p class="empty">なし</p>
  <% } else if (s.mode === 'table') { %>
  <div class="table-wrap">
  <table class="so-table">
    <thead><tr>
      <% s.columns.forEach(function (c) { %><th scope="col"><%= c.title %></th><% }) %>
    </tr></thead>
    <tbody>
      <% s.rows.forEach(function (r) { %>
      <tr id="<%= r.anchor %>">
        <% r.cells.forEach(function (cell, i) { %>
        <td<%~ i === 0 ? ' class="name"' : '' %>><%~ include('@cell', { cell: cell }) %><% if (i === 0) { %><%~ include('@evidence', { evidence: r.evidence }) %><% } %></td>
        <% }) %>
      </tr>
      <% }) %>
    </tbody>
  </table>
  </div>
  <% } else { %>
  <% s.rows.forEach(function (r) { %>
  <div class="item" id="<%= r.anchor %>">
    <h3><%~ include('@cell', { cell: r.cells[0] }) %></h3>
    <dl>
      <% s.columns.forEach(function (c, i) { if (i === 0) return; %>
      <dt><%= c.title %></dt><dd><%~ include('@cell', { cell: r.cells[i] }) %></dd>
      <% }) %>
    </dl>
    <%~ include('@evidence', { evidence: r.evidence }) %>
  </div>
  <% }) %>
  <% } %>
</section>
`,
  '@cell': `<% const c = it.cell; %><% if (!c || c.text === undefined || c.text === '') { %><span class="none">なし</span><% } else if (c.kind === 'status') { %><span class="badge so-tag <%= c.cls %>"><%= c.text %></span><% } else if (c.kind === 'path') { %><code class="so-code"><%= c.text %></code> <details class="rec"><summary>詳しい記録</summary><code class="so-code"><%= c.full %></code></details><% } else if (c.kind === 'code') { %><code class="so-code"><%= c.text %></code><% } else { %><%= c.text %><% } %>`,
  '@evidence': `<% if (it.evidence && it.evidence.length) { %><details class="rec"><summary>詳しい記録</summary><span class="evidence so-sub">根拠: <% it.evidence.forEach(function (e, i) { %><%= i ? '、' : '' %><% if (e.source) { %><span class="src"><%= e.source.file %>:<%= e.source.line %></span><% } else { %><span class="src">実行した結果: <%= e.verified.command %>(終了コード <%= e.verified.exitCode %>、<%= e.verified.at %>)</span><% } %><% }) %></span></details><% } %>`,
};

// 共通の見た目(skill-output.css の写し)を、外のファイルを読まない 1 ファイルの出力の先頭に入れるため
const SKILL_OUTPUT_CSS = readFileSync(join(dirname(realpathSync(fileURLToPath(import.meta.url))), '..', 'assets', 'skill-output.css'), 'utf8');
// 明るい表示と暗い表示の切り替えのボタン(skill-output-theme.js の写し)を、同じ 1 ファイルの出力の <head> に入れるため
const SKILL_OUTPUT_THEME_JS = readFileSync(join(dirname(realpathSync(fileURLToPath(import.meta.url))), '..', 'assets', 'skill-output-theme.js'), 'utf8');
const STYLE = `* { box-sizing: border-box; }
a { text-decoration: none; }
a:hover { text-decoration: underline; }
code, pre { font-family: var(--so-mono); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.top { display: flex; align-items: center; gap: var(--so-space-2xl); padding: var(--so-space-md) var(--so-space-lg) var(--so-space-md) max(var(--so-space-lg), calc((100vw - 1280px) / 2 + var(--so-space-lg))); border-bottom: 1px solid var(--so-line); position: sticky; top: 0; background: var(--so-surface); z-index: 10; }
.site { font-weight: var(--so-weight-h3); color: var(--so-fg); white-space: nowrap; }
.site-sub { display: block; }
.search { position: relative; flex: 1; max-width: 480px; margin-left: auto; }
.search input { width: 100%; font: inherit; min-height: 44px; padding: var(--so-space-sm) var(--so-space-md); border: 1px solid var(--so-line); border-radius: var(--so-radius-sm); background: var(--so-th); color: var(--so-fg); }
.search input:focus { outline: 2px solid var(--so-accent); outline-offset: -1px; border-color: var(--so-accent); }
.results { position: absolute; left: 0; right: 0; top: calc(100% + var(--so-space-xs)); background: var(--so-th); box-shadow: 0 4px 12px rgba(0,0,0,.12); border: 1px solid var(--so-line); border-radius: var(--so-radius-sm); max-height: 60vh; overflow: auto; }
.results ul { list-style: none; margin: 0; padding: var(--so-space-xs) 0; }
.results a { display: flex; justify-content: space-between; gap: var(--so-space-md); padding: var(--so-space-sm) var(--so-space-md); color: var(--so-fg); }
.results a:hover { background: var(--so-accent-soft); text-decoration: none; }
.hit-cat { color: var(--so-sub); white-space: nowrap; }
.no-hit { margin: 0; padding: var(--so-space-sm) var(--so-space-md); color: var(--so-sub); }
.wrap { display: flex; align-items: stretch; max-width: 1280px; margin: 0 auto; }
.toc { width: 232px; flex: none; background: var(--so-surface); border-right: 1px solid var(--so-line); }
.toc nav { position: sticky; top: 73px; max-height: calc(100vh - 73px); overflow: auto; padding: var(--so-space-lg) var(--so-space-sm) var(--so-space-2xl) var(--so-space-xs); }
.toc summary { display: none; }
.toc .home { display: block; margin-bottom: var(--so-space-sm); color: var(--so-fg); }
.toc .group { margin: var(--so-space-lg) 0 var(--so-space-xs); padding-left: var(--so-space-md); }
.toc ul { list-style: none; margin: 0; padding: 0; }
.toc a:hover { text-decoration: none; }
.toc a.current { color: var(--so-accent); background: var(--so-accent-soft); font-weight: var(--so-weight-h3); }
main { flex: 1; min-width: 0; padding: var(--so-space-2xl) var(--so-space-3xl) var(--so-space-3xl); }
h1 { margin: 0 0 var(--so-space-sm); }
h2 { margin: 0 0 var(--so-space-md); padding-bottom: var(--so-space-sm); border-bottom: 1px solid var(--so-line); }
h3 { margin: 0 0 var(--so-space-sm); }
.subtitle { margin: calc(var(--so-space-sm) * -1) 0 var(--so-space-md); }
.count { font-weight: var(--so-weight-body); margin-left: var(--so-space-sm); }
.crumb { margin: 0; }
.lead { color: var(--so-sub); margin: 0 0 var(--so-space-2xl); }
.page { display: flex; flex-direction: column; gap: var(--so-space-lg); }
.page[hidden] { display: none; }
.section { margin: 0; }
.page-head h1 { margin-bottom: 0; }
.jump { display: flex; flex-wrap: wrap; gap: var(--so-space-xs) var(--so-space-lg); list-style: none; padding: 0; margin: var(--so-space-sm) 0 0; }
.empty, .none { color: var(--so-sub); }
.table-wrap { overflow-x: auto; }
.so-table { width: 100%; }
.so-table th, .so-table td { vertical-align: top; }
.so-table th { white-space: nowrap; }
td.name { min-width: 12em; }
.item { padding: var(--so-space-md) 0 var(--so-space-lg); border-bottom: 1px solid var(--so-line); }
.item:last-child { border-bottom: none; }
dl { display: grid; grid-template-columns: 11em 1fr; gap: var(--so-space-xs) var(--so-space-lg); margin: 0; }
dt { color: var(--so-sub); }
dd { margin: 0; min-width: 0; }
.evidence { display: block; margin-top: var(--so-space-xs); overflow-wrap: anywhere; }
.src { font-family: var(--so-mono); display: inline-block; max-width: 100%; overflow-x: auto; white-space: nowrap; vertical-align: bottom; }
.rec { margin-top: var(--so-space-xs); }
.rec summary { cursor: pointer; color: var(--so-sub); font-size: var(--so-text-caption); }
.badge { white-space: nowrap; }
.badge.ok { background: var(--so-ok-bg); color: var(--so-ok); }
.badge.todo { background: var(--so-fix-bg); color: var(--so-fix); }
.badge.unk { background: var(--so-warn-bg); color: var(--so-warn); }
.status-list { list-style: none; padding: 0; margin: 0; }
.status-list li { display: grid; grid-template-columns: 8.5em 1fr; gap: var(--so-space-md); padding: var(--so-space-md) 0; border-bottom: 1px solid var(--so-line); }
.status-list .badge { justify-self: start; align-self: start; margin-top: var(--so-space-xs); }
.status-name { margin: 0; font-weight: var(--so-weight-h3); }
.status-result { margin: 0; color: var(--so-sub); }
.more { margin: var(--so-space-md) 0 0; }
.legend .badge { margin: 0 var(--so-space-xs) 0 var(--so-space-md); }
.legend .badge:first-child { margin-left: 0; }
.plain { padding-left: var(--so-space-lg); }
.cmd { margin: var(--so-space-md) 0; }
.cmd-head { margin-bottom: var(--so-space-xs); }
pre.cmdbox { margin: 0; overflow-x: auto; background: var(--so-code); border-radius: var(--so-radius-sm); padding: var(--so-space-md) var(--so-space-lg); }
pre code.so-code { display: inline; overflow: visible; background: none; padding: 0; }
@media (max-width: 800px) {
  .top { flex-wrap: wrap; gap: var(--so-space-sm); padding: var(--so-space-md) var(--so-space-lg); position: static; }
  .site { white-space: normal; }
  .search { max-width: none; flex-basis: 100%; }
  .wrap { display: block; }
  .toc { width: auto; border-right: none; border-bottom: 1px solid var(--so-line); padding: var(--so-space-sm) var(--so-space-lg); }
  .toc nav { position: static; max-height: none; padding: 0; }
  .toc summary { display: list-item; cursor: pointer; font-weight: var(--so-weight-h3); }
  main { padding: var(--so-space-lg) var(--so-space-lg) var(--so-space-3xl); }
  dl { grid-template-columns: 1fr; gap: 0; }
  dd { margin-bottom: var(--so-space-sm); }
  .status-list li { grid-template-columns: 1fr; gap: var(--so-space-xs); }
}
`;
const STYLE_EXTRA = `
[id] { scroll-margin-top: 72px; }
`;

// 目次の畳み方、アンカー(#<カテゴリー>、#<カテゴリー>--<行>)による画面の切り替え、検索。外のファイルを読まず、同じファイルの中の値だけを使う。
const APP_JS = `(function () {
  var toc = document.getElementById('toc');
  var narrow = window.matchMedia('(max-width: 800px)');
  function fitToc() { if (toc) toc.open = !narrow.matches; }
  fitToc();
  if (narrow.addEventListener) narrow.addEventListener('change', fitToc);
  var pages = {};
  Array.prototype.forEach.call(document.querySelectorAll('.page'), function (p) { pages[p.getAttribute('data-page')] = p; });
  var links = document.querySelectorAll('.toc a[data-page]');
  function route() {
    var h = location.hash.replace(/^#/, '');
    try { h = decodeURIComponent(h); } catch (e) {}
    var slug = h.split('--')[0];
    if (!pages[slug]) { slug = 'intro'; h = ''; }
    Object.keys(pages).forEach(function (k) { pages[k].hidden = k !== slug; });
    Array.prototype.forEach.call(links, function (a) {
      var on = a.getAttribute('data-page') === slug;
      a.classList.toggle('current', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var el = h.indexOf('--') >= 0 ? document.getElementById(h) : null;
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
  var input = document.getElementById('q');
  var box = document.getElementById('results');
  if (!input || !box || !window.MiniSearch || !window.SEARCH_INDEX) return;
  var ms = window.MiniSearch.loadJS(window.SEARCH_INDEX, { fields: window.SEARCH_FIELDS, storeFields: ['name', 'category', 'url'], tokenize: window.SEARCH_TOKENIZE });
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function show() {
    var q = input.value.trim();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    var hits = ms.search(q, { prefix: true, combineWith: 'AND', boost: { name: 2 } }).slice(0, 20);
    box.innerHTML = hits.length === 0 ? '<p class="no-hit">当たる項目がありません</p>' : '<ul>' + hits.map(function (h) {
      return '<li><a href="' + esc(h.url) + '"><span class="hit-name">' + esc(h.name) + '</span><span class="hit-cat">' + esc(h.category) + '</span></a></li>';
    }).join('') + '</ul>';
    box.hidden = false;
  }
  box.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('a')) { box.hidden = true; setTimeout(route, 0); }
  });
  input.addEventListener('input', show);
  input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; show(); } });
  document.addEventListener('click', function (e) { if (!box.contains(e.target) && e.target !== input) box.hidden = true; });
})();
`;

// 日本語は 2 文字ずつ、英数字は語ごとに区切る。ブラウザの検索も、search-index.js に書いた同じ関数を使う。
const tokenize = function (text) {
  var out = [];
  var parts = String(text).match(/[A-Za-z0-9_]+|[^\sA-Za-z0-9_!-\/:-@\[-\x60{-~、。，．・「」『』（）［］｛｝〈〉《》【】…—―〜]+/g) || [];
  for (var i = 0; i < parts.length; i++) {
    var w = parts[i];
    if (/^[A-Za-z0-9_]/.test(w)) { out.push(w.toLowerCase()); continue; }
    var ch = Array.from(w);
    if (ch.length === 1) { out.push(w); continue; }
    for (var j = 0; j < ch.length - 1; j++) out.push(ch[j] + ch[j + 1]);
  }
  return out;
};
// ブラウザには、この関数の字をそのまま写し、node の検索の索引と同じ区切りにするため
const TOKENIZE_SRC = tokenize.toString();
// 状態ごとに、バッジの色の class を分けるため
const STATUS_CLASS = { できている: 'ok', まだ: 'todo', 確かめていない: 'unk' };
// id と根拠を、表の列に並べないため
const SKIP = new Set(['id', 'evidence']);

// フォルダの区切りと拡張子を持つ 1 語の字は、使う人が開かないファイルの場所なので、本文にはファイルの名前だけを出し、全体を「詳しい記録」の中に出す
const isPath = (v) => typeof v === 'string' && !/\s|:\/\//u.test(v) && /\//u.test(v) && /\.[A-Za-z0-9]+(:\d+)?$/u.test(v);
const baseName = (v) => v.replace(/:\d+$/u, '').split('/').pop();

// 1 つの節の表を作る。配列の節は、要素ごとに 1 行。欄の集まりの節(x-items)は、欄ごとに 1 行の「項目」と「中身」の表。
// アンカーは、カテゴリーの id を頭に付け(<カテゴリーの id>--<節>-<行の id>)、カテゴリーが違っても重ならない。
function buildSection(slug, key, secSchema, value) {
  const sectionAnchor = `${slug}--${key}`;
  const cellOf = (k, prop, v) => {
    if (v === undefined) return { text: '' };
    const p = resolveRef(prop);
    if (Array.isArray(v)) return { text: v.join('、') };
    if (p.enum && STATUS.includes(v)) return { kind: 'status', text: v, cls: STATUS_CLASS[v] };
    if (isPath(v)) return { kind: 'path', text: baseName(v), full: v };
    if (k === 'ref') return v === NOT_WRITTEN ? { text: v } : { kind: 'code', text: v };
    if (p['x-code']) return { kind: 'code', text: v };
    return { text: v };
  };
  // 1 つの値の節(item。例: アカウント.usersFile)は、「項目」と「中身」の 1 行の表。
  if (!secSchema['x-items'] && !secSchema.items && secSchema.properties?.value) {
    const r = { id: key, anchor: `${sectionAnchor}-${key}`, evidence: value.evidence, cells: [{ text: secSchema.title }, cellOf('value', secSchema.properties.value, value.value)] };
    return { key, anchor: sectionAnchor, title: secSchema.title, mode: 'table', columns: [{ title: '項目' }, { title: '中身' }], rows: [r], docs: [{ anchor: r.anchor, name: r.cells[0].text, text: r.cells[1].text }] };
  }
  if (secSchema['x-items']) {
    const rows = Object.entries(secSchema.properties).map(([k, p]) => ({
      id: k, anchor: `${sectionAnchor}-${k}`, evidence: value[k].evidence,
      cells: [{ text: p.title }, cellOf('value', p.properties.value, value[k].value)],
    }));
    return { key, anchor: sectionAnchor, title: secSchema.title, mode: 'table', columns: [{ title: '項目' }, { title: '中身' }], rows, docs: rows.map((r) => ({ anchor: r.anchor, name: r.cells[0].text, text: r.cells[1].text })) };
  }
  const itemSchema = resolveRef(secSchema.items);
  const props = Object.entries(itemSchema.properties).filter(([k]) => !SKIP.has(k)).filter(([k]) => itemSchema.required.includes(k) || value.some((r) => r[k] !== undefined));
  const columns = props.map(([k, p]) => ({ key: k, title: p.title ?? resolveRef(p).title ?? k, prop: p }));
  const rows = value.map((r) => ({ id: r.id, anchor: `${sectionAnchor}-${r.id}`, evidence: r.evidence, cells: columns.map((c) => cellOf(c.key, c.prop, r[c.key])) }));
  const docs = value.map((r) => ({
    anchor: `${sectionAnchor}-${r.id}`, name: r.name,
    // 検索の本文に、id と名前と根拠を重ねて入れないため
    text: Object.entries(r).filter(([k]) => !['id', 'name', 'evidence'].includes(k)).map(([, v]) => (Array.isArray(v) ? v.join(' ') : String(v))).join(' '),
  }));
  // 列が 5 つより多い節を、縦に並べて読めるようにするため
  return { key, anchor: sectionAnchor, title: secSchema.title, mode: columns.length > 5 ? 'list' : 'table', columns: columns.map(({ key: k, title }) => ({ key: k, title })), rows, docs };
}

// <script> の中に置く JS と JSON が、</script や <!-- で閉じないようにする。
const safeScript = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

async function main() {
  const args = process.argv.slice(2);
  // --compare --from は、書く前に比べる step が、一時フォルダの下書きを形で確かめ、書かずに比べた結果だけを得るため
  const compare = args[0] === '--compare';
  if (compare && (args[1] !== '--from' || !args[2])) { console.error('呼び出しの誤り: --compare に --from "<準備情報の下書きの JSON>" がない。直し方: node build-preparation-info.mjs --compare --from "<準備情報の下書きの JSON>" "<e2e のフォルダ>" の形で実行し直す'); process.exit(2); }
  const [dirArg, ...extra] = compare ? args.slice(3) : args;
  if (!dirArg || extra.length > 0) { console.error('呼び出しの誤り: e2e のフォルダが渡されていないか、引数が多い。直し方: node build-preparation-info.mjs [--compare --from "<準備情報の下書きの JSON>"] "<e2e のフォルダ>" の形で、アプリのリポジトリの e2e/ のパスを 1 つ渡して実行し直す'); process.exit(2); }
  const e2e = resolve(dirArg);
  const info = join(e2e, 'info', '準備情報.json');
  const file = compare ? resolve(args[2]) : info;
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error(`${file}: 読めないか、JSON でない(${e.message})。直し方: info/準備情報.json を、準備情報の雛形.md の形の JSON として書き直してから実行し直す`); process.exit(1); }
  const errors = validate(data);
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    console.error(`問題あり: 準備情報.json が形に合わない欄 ${errors.length} 件。直し方: 上の行が挙げた欄を、準備情報の雛形.md の形に合わせて info/準備情報.json で直し、実行し直す`);
    process.exit(1);
  }

  const tools = join(dirname(realpathSync(fileURLToPath(import.meta.url))), '..', '.tools');
  const req = createRequire(join(tools, 'package.json'));
  let Eta;
  let MiniSearch;
  let umdSource;
  try {
    ({ Eta } = await import(pathToFileURL(req.resolve('eta')).href));
    MiniSearch = req('minisearch');
    const umd = join(tools, 'node_modules/minisearch/dist/umd/index.js');
    if (!existsSync(umd)) throw new Error(`${umd} がない`);
    umdSource = readFileSync(umd, 'utf8');
  } catch (e) { console.error(`呼び出しの誤り: ${tools}/node_modules の eta か minisearch を読めない(${e.message})。直し方: SKILL.md の章「前提ツール」のコマンドで、スキルのツールのフォルダに入れてから実行し直す`); process.exit(2); }

  // 根拠の source.file と、行の ref が指す先を確かめる。絶対パスはそのまま、相対パスはリポジトリ(e2e のフォルダの親)の下から探す。ないときは警告だけを出す。
  const repo = join(e2e, '..');
  const placeOf = (p) => (isAbsolute(p) ? p : join(repo, p));
  const lineCounts = new Map();
  const warnings = [];
  (function walk(v) {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') {
      if (v.source && typeof v.source.file === 'string') {
        const p = placeOf(v.source.file);
        if (!lineCounts.has(p)) lineCounts.set(p, existsSync(p) && statSync(p).isFile() ? readFileSync(p, 'utf8').split('\n').length : 0);
        const n = lineCounts.get(p);
        if (n === 0) warnings.push(`根拠のファイルがない: ${v.source.file}`);
        else if (v.source.line > n) warnings.push(`根拠の行がファイルの行の数を超える: ${v.source.file}:${v.source.line}`);
      }
      if (typeof v.ref === 'string' && v.ref !== NOT_WRITTEN && !existsSync(placeOf(v.ref))) warnings.push(`ref の行き先がない: ${v.ref}`);
      Object.values(v).forEach(walk);
    }
  })(data);

  const slugOf = Object.fromEntries(CATS);
  const groupOf = Object.fromEntries(GROUPS.flatMap((g) => g.categories.map((c) => [c, g.label])));
  const groups = GROUPS.map((g) => ({ label: g.label, categories: g.categories.map((name) => ({ name, slug: slugOf[name] })) }));
  const catSchemas = SCHEMA.properties.categories.properties;
  const pages = CATS.map(([name, slug]) => ({
    name, slug, group: groupOf[name],
    sections: Object.entries(catSchemas[name].properties).map(([key, s]) => buildSection(slug, key, s, data.categories[name][key])),
  }));

  // 名前と本文を検索の対象にし、ブラウザの検索も同じ欄を使うため
  const FIELDS = ['name', 'text'];
  const ms = new MiniSearch({ fields: FIELDS, storeFields: ['name', 'category', 'url'], tokenize });
  const docs = pages.flatMap((p) => p.sections.flatMap((s) => s.docs.map((d) => ({ id: d.anchor, name: d.name, text: d.text, category: p.name, url: `#${d.anchor}` }))));
  ms.addAll(docs);
  const searchData = `window.SEARCH_TOKENIZE = ${TOKENIZE_SRC};\nwindow.SEARCH_FIELDS = ${JSON.stringify(FIELDS)};\nwindow.SEARCH_INDEX = ${JSON.stringify(ms.toJSON())};\n`;

  // 準備情報の値の字を、HTML の中でそのままの字で見せるため
  const eta = new Eta({ autoEscape: true, autoTrim: false });
  for (const [k, v] of Object.entries(TEMPLATES)) eta.loadTemplate(k, v);
  const withCls = (xs) => xs.map((c) => ({ ...c, cls: STATUS_CLASS[c.status] }));
  const c = data.categories;
  const html = eta.render('@doc', {
    site: { title: data.meta.title, subtitle: data.meta.subtitle, app: data.meta.app },
    groups, pages,
    style: SKILL_OUTPUT_CSS + STYLE + STYLE_EXTRA,
    themeJs: safeScript(SKILL_OUTPUT_THEME_JS),
    minisearch: safeScript(umdSource),
    searchData: safeScript(searchData),
    appJs: safeScript(APP_JS),
    parts: data[PARTS_KEY].map((p) => ({ ...p, short: baseName(p.file), templateShort: p.template.replace(/(?:[^\s/]+\/)+/gu, '') })),
    checks: withCls(c.確認の方法.checks), commands: withCls(c.テストの実行.commands), next: c.確認の方法.next,
    shapeNote: c.環境.shape.shape.value === '実行のたびに立てて止める' ? 'テスト用の環境は、実行のたびに立てて、終わったら止めます。' : '起動済みのテスト専用の環境を使い、起動も停止もしません。',
    links: { checks: `#${slugOf['確認の方法']}`, first: `#${slugOf['初回の準備']}` },
  });
  const out = join(e2e, 'reports', '準備情報.html');
  if (compare) {
    // 準備情報.json は、読んだ値が同じなら同じとし、HTML は、作る字が同じなら同じとする。
    const now = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
    const sameJson = (t) => { try { return JSON.stringify(JSON.parse(t)) === JSON.stringify(data); } catch { return false; } };
    const j = now(info);
    const h = now(out);
    console.log(`${j === null ? 'ない' : sameJson(j) ? '同じ' : '違う'}: ${info}`);
    console.log(`${h === null ? 'ない' : h === html ? '同じ' : '違う'}: ${out}`);
    for (const w of warnings) console.log(`警告: ${w}`);
    return;
  }
  mkdirSync(join(e2e, 'reports'), { recursive: true });
  writeFileSync(out, html);

  console.log(`${out} を 1 ファイルで書いた(カテゴリー ${pages.length} 件と「はじめに」)。検索の項目は ${docs.length} 件。`);
  for (const w of warnings) console.log(`警告: ${w}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await main();
