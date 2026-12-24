#!/usr/bin/env node
// 目的: 依頼から取った画面の URL、e2e/ のフォルダ、ログインの状態のファイル、出力先、前の回の結果から、検査の入力を決めて一時フォルダの inputs.json に書き、前の回の結果を一時フォルダに写し、決めた出力先の絶対パスを標準出力に出す
// 引数: --tmp "<一時フォルダ>" --url "<URL か /パス>"(1 回以上。繰り返せる) [--e2e "<e2e/ のフォルダ>"] [--storage-state "<ログインの状態の JSON>"] [--out "<出力先のフォルダ>"] [--previous "<前の回の結果 JSON>"] [--tools "<ツールのフォルダ>"]
// 読むもの: <e2e/ のフォルダ>/info/準備情報.json(パスの URL を解決するときだけ)、ログインの状態のファイル、前の回の結果 JSON、references/準備情報.schema.json(パスの URL を解決するときだけ)、references/検査の入力.schema.json、references/アクセシビリティの検査結果.schema.json
// 書くもの: <一時フォルダ>/inputs.json(パスで頼まれた画面は、url のほかに パス と、サーバーの先頭から解いた URL が違うときの 別のurl を持つ。e2eのフォルダ も持つ)、<一時フォルダ>/previous.json(前の回の結果があるときだけ)
// 終了コード: 0 は inputs.json を書いた。2 は呼び出しの誤りか、入力が足りないか、読めないか、形に合わない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RETRY, TempError, readChecked, runMain, writeChecked } from './temp-json.mjs';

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

// e2e/ の準備情報の「環境」の稼働中の URL を読む。ないときと「なし」のときは null
export function readRunningUrl(e2eDir) {
  const file = path.join(e2eDir, 'info', '準備情報.json');
  const info = readChecked('準備情報', file, 'setting-up-e2e-test-harness で e2e/ の準備を作り直すか、画面の URL を http:// か https:// から始めて渡してから、もう一度依頼する');
  const v = info.categories.環境.shape.runningUrl.value;
  // 準備情報には「なし」のような文も入るので、ブラウザが開ける形のときだけ使う。末尾の / は、サーバーの先頭から解く URL(別のurl)の起点になるので、ここでは除かない
  return /^https?:\/\//.test(v) ? v : null;
}

export function decide(args, cwd = process.cwd()) {
  if (args.url.length === 0) throw new TempError('検査する画面の URL がない', '検査する画面を、http:// か https:// か file:// で始まる URL か、/ から始まるパスで 1 つ以上書いて、もう一度依頼する');
  const e2e = args.e2e ? path.resolve(cwd, args.e2e) : null;
  let base = null;
  const screens = [];
  const seen = new Set();
  for (const raw of args.url) {
    let url = raw;
    let extra = {};
    if (raw.startsWith('/')) {
      if (!e2e) throw new TempError(`パス ${raw} を URL にする e2e/ のフォルダがない`, 'e2e/ のフォルダを渡すか、http:// から始まる URL を渡してから、もう一度依頼する');
      base = base ?? readRunningUrl(e2e);
      if (!base) throw new TempError(`${e2e}/info/準備情報.json の稼働中の URL が「なし」か、URL の形でない(アプリが検査のたびに起動する形)`, 'アプリを起動して、http:// から始まる URL を渡してから、もう一度依頼する');
      // つなぐ所の / が 2 つ並ぶと別の URL になるので、稼働中の URL の末尾の / を除いてからパスをつなぐ
      url = base.replace(/\/+$/, '') + raw;
      const other = new URL(raw, base).href;
      extra = { パス: raw, ...(other !== url ? { 別のurl: other } : {}) };
    // 検査できるのは、ブラウザが開ける 3 つの URL の形だけなので、ほかの形は先頭の文字で止める
    } else if (!/^(https?|file):\/\//.test(raw)) {
      throw new TempError(`画面 ${raw} が URL の形でない`, 'http:// か https:// か file:// で始まる URL か、/ から始まるパスで書いて、もう一度依頼する');
    }
    if (!seen.has(url)) { seen.add(url); screens.push({ id: `S${screens.length + 1}`, url, ...extra }); }
  }
  let storageState = null;
  if (args['storage-state']) {
    storageState = path.resolve(cwd, args['storage-state']);
    try { JSON.parse(fs.readFileSync(storageState, 'utf8')); } catch (e) {
      throw new TempError(`ログインの状態のファイル ${storageState} を JSON として読めない(${e.message})`, 'e2e/ の準備のログインの setup を実行して、ログインの状態のファイルを作り直してから、もう一度依頼する');
    }
  }
  let previous = null;
  if (args.previous) {
    previous = path.resolve(cwd, args.previous);
    if (!fs.existsSync(previous)) throw new TempError(`前の回の結果 ${previous} がない`, '前の回の結果のパスを確かめてから、もう一度依頼する');
  }
  const outDir = path.resolve(cwd, args.out ?? (e2e ? path.join(e2e, 'reports', 'axe-core') : 'axe-core-results'));
  const tools = path.resolve(args.tools ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.tools'));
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
    const next = '前の回の結果に、このスキルが書いた「アクセシビリティの検査結果.json」のパスを渡して、もう一度依頼する';
    writeChecked('アクセシビリティの検査結果', path.join(tmp, 'previous.json'), readChecked('アクセシビリティの検査結果', inputs.前の回の結果, next));
  }
  writeChecked('検査の入力', path.join(tmp, 'inputs.json'), inputs);
  console.log(inputs.出力先);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main);
