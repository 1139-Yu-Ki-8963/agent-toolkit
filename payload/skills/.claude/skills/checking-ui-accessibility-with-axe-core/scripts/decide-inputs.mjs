#!/usr/bin/env node
// 目的: 依頼から取った画面の URL、e2e/ のフォルダ、ログインの状態のファイル、出力先、前の回の結果から、検査の入力を決めて一時フォルダの inputs.json に書き、前の回の結果を一時フォルダに写し、決めた出力先の絶対パスを標準出力に出す
// 引数: --tmp "<一時フォルダ>" --url "<URL か /パス>"(1 回以上。繰り返せる) [--e2e "<e2e/ のフォルダ>"] [--storage-state "<ログインの状態の JSON>"] [--out "<出力先のフォルダ>"] [--previous "<前の回の結果 JSON>"] [--tools "<ツールのフォルダ>"]
// 読むもの: <e2e/ のフォルダ>/info/準備情報.json(パスの URL を解決するときだけ)、ログインの状態のファイル、前の回の結果 JSON、../共通/references/準備情報.schema.json(パスの URL を解決するときだけ)、references/検査の入力.schema.json、references/アクセシビリティの検査結果.schema.json
// 書くもの: <一時フォルダ>/inputs.json(パスで頼まれた画面は、url のほかに パス と、サーバーの先頭から解いた URL が違うときの 別のurl を持つ。e2eのフォルダ も持つ)、<一時フォルダ>/previous.json(前の回の結果があるときだけ)
// 終了コード: 0 は inputs.json を書いた。2 は呼び出しの誤りか、入力が足りないか、読めないか、形に合わない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import スキル from '../../共通/scripts/スキル.js';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RETRY = 'もう一度依頼する。一時フォルダのファイルは、スキルが作り直す';

// message は止まった理由、next はユーザーが次にすること、code はスクリプトの終了コード
export class TempError extends Error {
  constructor(reason, next, code = 2) { super(reason); this.next = next; this.code = code; }
}

// 決まりの .sql に値を渡し、問題があれば止まり、なければ「出す物」を返す
function judged(rules, values) {
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, rules), inputs: Object.fromEntries(Object.entries({ スキルのフォルダ: path.join(HERE, '..'), ...values }).map(([k, 値]) => [k, { 値 }])) });
  if (p) throw new TempError(p.理由, p.直し方, p.終了);
  return 出す物;
}

// JSON を受け取る。読めるか、形に合うか、書いた中身と同じかと、止まるときの文は、決まり/まとめ.sql/検査の受け渡し.sql が決める
export const receive = (読む, 比べる = []) => judged('決まり/まとめ.sql/検査の受け渡し.sql', { 読む: JSON.stringify(読む), 比べる: JSON.stringify(比べる) });

export function send(形, 道, data) {
  fs.writeFileSync(道, `${JSON.stringify(data, null, 2)}\n`);
  receive([{ 名: 形, 形, 道 }]);
}

// どのスクリプトも、一時フォルダを --tmp で受け取る。形の違う引数は、黙って読み飛ばさずに止める
export function parseTmpArgs(argv, usage, extra = []) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--tmp', ...extra].includes(argv[i]) || argv[i + 1] === undefined) throw new TempError(`引数「${argv[i]}」が、使い方(${usage})に合わない`, RETRY);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  if (!out.tmp) throw new TempError(`引数 --tmp がない(使い方: ${usage})`, RETRY);
  return { ...out, tmp: path.resolve(out.tmp) };
}

// 書く先に書けないときのような想定していない失敗でも、中止の表示に写す 2 行を、1 行ずつで必ず出す
export async function runMain(main) {
  try { await main(); } catch (e) {
    const [reason, next, code] = e instanceof TempError ? [e.message, e.next, e.code] : [`想定していない失敗が起きた(${e.message})`, '理由の行が指すファイルかフォルダを読み書きできるかを確かめてから、もう一度依頼する', 2];
    for (const [head, s] of [['理由', reason], ['ユーザーが次にすること', next]]) console.error(`${head}: ${String(s).replace(/\s*\r?\n\s*/g, ' ')}`);
    process.exit(code);
  }
}

export const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
export const RESULT_JSON = 'アクセシビリティの検査結果.json';
export const RESULT_HTML = 'アクセシビリティの検査結果.html';

const KEYS = ['tmp', 'url', 'e2e', 'storage-state', 'out', 'previous', 'tools'];

// 引数を { url: [...], 他は最後の 1 つ } に読む。--url だけ繰り返せる
export function parseArgs(argv) {
  const out = { url: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const key = a.slice(2);
    if (!a.startsWith('--') || !KEYS.includes(key)) throw new TempError(`引数 ${a} が、使い方に合わない(受ける引数: ${KEYS.map((k) => `--${k}`).join('、')})`, RETRY);
    const val = argv[++i];
    if (val === undefined) throw new TempError(`引数 ${a} に値がない`, RETRY);
    if (key === 'url') out.url.push(val);
    else out[key] = val;
  }
  return out;
}

export function decide(args, cwd = process.cwd()) {
  const full = (p) => (p ? path.resolve(cwd, p) : null);
  const [e2e, storageState, previous] = [args.e2e, args['storage-state'], args.previous].map(full);
  const { 稼働中のURL: base } = judged('決まり/まとめ.sql/検査の入力の確かめ.sql', { 画面: JSON.stringify(args.url), e2e, ログイン: storageState, 前: previous });
  const screens = [];
  const seen = new Set();
  for (const raw of args.url) {
    let url = raw;
    let extra = {};
    if (raw.startsWith('/')) {
      // つなぐ所の / が 2 つ並ぶと別の URL になるので、稼働中の URL の末尾の / を除いてからパスをつなぐ。サーバーの先頭から解く URL(別のurl)の起点では、除かない
      url = base.replace(/\/+$/, '') + raw;
      const other = new URL(raw, base).href;
      extra = { パス: raw, ...(other !== url ? { 別のurl: other } : {}) };
    }
    if (!seen.has(url)) { seen.add(url); screens.push({ id: `S${screens.length + 1}`, url, ...extra }); }
  }
  const outDir = path.resolve(cwd, args.out ?? (e2e ? path.join(e2e, 'reports', 'axe-core') : 'axe-core-results'));
  const tools = path.resolve(args.tools ?? path.join(HERE, '..', '.tools'));
  return {
    版: 1,
    検査したタグ: TAGS,
    画面: screens,
    ログインの状態: storageState,
    e2eのフォルダ: e2e,
    出力先: outDir,
    結果のJSON: path.join(outDir, RESULT_JSON),
    結果のHTML: path.join(outDir, RESULT_HTML),
    前の回の結果: previous,
    ツールのフォルダ: tools,
    画面の大きさ: { 幅: 1280, 高さ: 800 },
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.tmp) throw new TempError('引数 --tmp がない(使い方: node scripts/decide-inputs.mjs --tmp "<一時フォルダ>" --url "<画面>")', RETRY);
  const tmp = path.resolve(args.tmp);
  const inputs = decide(args);
  fs.mkdirSync(tmp, { recursive: true });
  inputs.一時フォルダ = tmp;
  // 前の回の結果が、この回の出力先のファイルと同じパスのときも、上書きの前の中身と比べられるように、先に写しを取る
  if (inputs.前の回の結果) {
    const 次 = '前の回の結果に、このスキルが書いた「アクセシビリティの検査結果.json」のパスを渡して、もう一度依頼する';
    send('アクセシビリティの検査結果', path.join(tmp, 'previous.json'), receive([{ 名: '前', 形: 'アクセシビリティの検査結果', 道: inputs.前の回の結果, 次 }]).前);
  }
  send('検査の入力', path.join(tmp, 'inputs.json'), inputs);
  console.log(inputs.出力先);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) runMain(main);
