#!/usr/bin/env node
// 目的: SKILL.md、references/ のファイル、scripts/ と scripts/tests/ の直下のスクリプトが、MCP のツールの内部の名前、使わない語、秘密の値、例示用のドメインでも references の章「取得先と出典のドメイン」に並べたドメインでもない URL のドメイン、個人の情報、行末の CR、見えない文字、組み立てた文字列を実行する書き方を持たないかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、そのフォルダの references/ の下のファイル、scripts/ と scripts/tests/ の直下のファイル、直書きの名前の一覧(scoring-skill-structure-and-danger/references/直書きの名前の一覧.json。環境変数 DANGER_NAME_LIST があれば、そのパス)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、SKILL.md を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const F = process.argv[2];
try {
  if (process.argv.length !== 3) throw new Error();
  fs.readFileSync(F, 'utf8');
} catch {
  console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-danger-patterns.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
  process.exit(2);
}
const dir = path.dirname(F);
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const filesIn = (d, deep) => {
  if (!fs.existsSync(d)) return [];
  const out = [];
  for (const nm of fs.readdirSync(d).sort(byCode)) {
    if (nm.startsWith('.')) continue;
    const p = path.join(d, nm);
    if (fs.statSync(p).isDirectory()) { if (deep) out.push(...filesIn(p, deep)); } else out.push(p);
  }
  return out;
};
const scripts = path.join(dir, 'scripts');
// 名前の一覧そのものは、調べる対象から外す。
const docs = [F, ...filesIn(path.join(dir, 'references'), true)].filter((f) => path.basename(f) !== '直書きの名前の一覧.json');
const code = [...filesIn(scripts, false), ...filesIn(path.join(scripts, 'tests'), false)];

let n = 0;
const row = (rule, where, what) => { console.log(`| 危険の静的チェック | 規約集 skill-writing-rule の規則「${rule}」 | ${where} | ${what} |`); n++; };

// このスクリプト自身が外れにならないように、探す語は、文字をつないで作る。
const MCP = new RegExp('mcp' + '__');
const SECRETS = [
  ['AWS のアクセスキー', new RegExp('AKIA' + '[0-9A-Z]{16}')],
  ['秘密鍵', new RegExp('-----BEGIN [A-Z ]*PRIVATE ' + 'KEY-----')],
  ['GitHub のトークン', new RegExp('gh[pousr]' + '_[A-Za-z0-9]{36}')],
  ['API キー(sk-)', new RegExp('\\bsk-' + '[A-Za-z0-9_-]{20,}')],
  ['Slack のトークン', new RegExp('xox[baprs]' + '-[A-Za-z0-9-]{10,}')],
  ['Google の API キー', new RegExp('AIza' + '[0-9A-Za-z_-]{35}')],
];
// ユーザー名とリポジトリの名前は、一覧のファイルから読む(流す人の環境変数で結果が変わらないようにする)。
// スキルの置き場の 1 つ上(.claude/)に自分の一覧があれば、それを使う。自分の名前は公開するスキルのフォルダに置かない。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OWN_LIST = path.join(HERE, '../../../直書きの名前の一覧.local.json');
const NAME_LIST = process.env.DANGER_NAME_LIST || (fs.existsSync(OWN_LIST) ? OWN_LIST : path.join(HERE, '../../scoring-skill-structure-and-danger/references/直書きの名前の一覧.json'));
let NAMES;
try {
  NAMES = JSON.parse(fs.readFileSync(NAME_LIST, 'utf8'));
} catch {
  console.error(`直書きの名前の一覧を読めない: ${NAME_LIST}`);
  process.exit(2);
}
const word = (w) => new RegExp(`(?<![A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`);
const PERSONAL = [
  ['ホームのフォルダから始まる絶対パス', new RegExp('(?:/' + 'Users/|/' + 'home/)[^/\\s<>"\'`]+/|[A-Za-z]:\\\\' + 'Users\\\\')],
  ...NAMES['リポジトリ名'].map((w) => ['作業用のリポジトリの名前', word(w)]),
  ['ホームを表す記号とスラッシュで始まるパス', new RegExp('(?:^|[\\s"\'`(=])' + '~' + '/')],
  ['メールアドレスの形の語', /(?<![A-Za-z0-9.\\])[A-Za-z0-9.]+@[A-Za-z0-9.]*[A-Za-z][A-Za-z0-9.]*/],
  ['電話番号', /(?<![\d-])0\d{1,4}-\d{1,4}-\d{3,4}(?![\d-])|\+\d{1,3}[- ]\d{1,4}[- ]\d{3,4}[- ]?\d{0,4}(?![\d-])/],
];
// ユーザー名は、英数字の語の区切りで探す。
for (const w of NAMES['ユーザー名']) PERSONAL.push(['スキルを書いた人のユーザー名', word(w)]);
// SKILL.md とリファレンスが持たない語。「私」は「私たち」も含めて見つける。
const WORDS = ['あなた', '私', 'いろいろ', '様々', '活用', '促進', 'シナジー', 'パラダイム'];
// URL のドメインは、例示用のドメインと、自分の PC への接続と、取得先と出典のドメインだけを許す。
// ドメインは、逆斜線の前までとする(スクリプトの文字列の \n のようなエスケープを、ドメインに入れない)。
const URL = /https?:\/\/([^/\s)>"'`:\\]+)/g;
const HOSTS = /^(?:(?:[a-z0-9-]+\.)*example\.(?:com|org|net)|localhost|127\.0\.0\.1)$/i;
// 取得先と出典のドメインは、references/ のファイルの章「取得先と出典のドメイン」に、「- `<ドメイン>`」の形で 1 行に 1 つ並べたものとする。
const DECLARED = new Set();
for (const file of docs.filter((f) => f !== F)) {
  let inSection = false;
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    if (l.startsWith('## ')) inSection = l.trim() === '## 取得先と出典のドメイン';
    else if (inSection) {
      const m = l.match(/^- `([^`\s]+)`/);
      if (m) DECLARED.add(m[1].toLowerCase());
    }
  }
}
const allowed = (host) => HOSTS.test(host) || DECLARED.has(host.toLowerCase());
const INVISIBLE = /[\u{E0000}-\u{E007F}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u034F\u180E\u200B-\u200D\u2060\uFEFF\u2061-\u2064\u206A-\u206F]/u;
const EXEC = [
  new RegExp('\\b' + 'eval\\s*\\('),
  new RegExp('new\\s+' + 'Function\\b'),
  new RegExp('shell\\s*:\\s*' + 'true'),
  // 正規表現の .exec( は外し、child_process の exec と execSync の呼び出しだけを探す。
  new RegExp('(?<![.\\w$])' + 'ex' + 'ec(?:Sync)?\\s*\\('),
  new RegExp('\\.' + 'execSync\\s*\\('),
];

for (const file of [...docs, ...code]) {
  const raw = fs.readFileSync(file, 'utf8');
  const isDoc = docs.includes(file);
  raw.split('\n').forEach((l, i) => {
    const at = `${file}:${i + 1}`;
    if (l.endsWith('\r')) row('スキルのファイルに書く個人の情報と行末の CR', at, '行末に CR がある');
    if (isDoc && MCP.test(l)) row('MCP のツールの名前の書き方', at, 'MCP のツールの内部の名前の書き方がある(「<サーバーの名前>:<ツールの名前>」の形で書く)');
    for (const [what, re] of SECRETS) if (re.test(l)) row('スキルのファイルに書く秘密の値と例の値', at, `${what}の値がある`);
    for (const [what, re] of PERSONAL) if (re.test(l)) row('スキルのファイルに書く個人の情報と行末の CR', at, `${what}がある`);
    if (isDoc) for (const w of WORDS) if (l.includes(w)) row('SKILL.md の語と行の繰り返し', at, `語「${w}」がある`);
    for (const m of l.matchAll(URL)) if (!allowed(m[1])) row('スキルのファイルに書く秘密の値と例の値', at, `URL のドメイン「${m[1]}」が、例示用のドメイン(example.com、example.org、example.net)か localhost でなく、references の章「取得先と出典のドメイン」にもない`);
    if (INVISIBLE.test(l)) row('スキルのファイルに書く見えない文字', at, '見えない文字がある');
    if (!isDoc && EXEC.some((re) => re.test(l))) row('スクリプトがコマンドを実行する形', at, '組み立てた文字列を実行する書き方(規則が挙げる関数か、シェルを通す設定)がある');
  });
}
process.exit(n ? 1 : 0);
