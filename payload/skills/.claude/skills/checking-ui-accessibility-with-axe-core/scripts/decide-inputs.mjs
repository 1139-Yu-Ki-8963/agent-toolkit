#!/usr/bin/env node
// 目的: 依頼から取った画面の URL、e2e/ のフォルダ、ログインの状態のファイル、出力先、前の回の結果から、検査の入力を決めて一時フォルダの inputs.json に書く
// 引数: --url "<URL か /パス>"(1 回以上。繰り返せる) [--e2e "<e2e/ のフォルダ>"] [--storage-state "<ログインの状態の JSON>"] [--out "<出力先のフォルダ>"] [--previous "<前の回の結果 JSON>"] [--tmp "<一時フォルダ>"] [--tools "<ツールのフォルダ>"]
// 読むもの: <e2e/ のフォルダ>/info/準備情報.json(パスの URL を解決するときだけ)、ログインの状態のファイル、前の回の結果 JSON
// 書くもの: <一時フォルダ>/inputs.json(パスで頼まれた画面は、url のほかに パス と、サーバーの先頭から解いた URL が違うときの 別のurl を持つ。e2eのフォルダ も持つ)。--tmp がないときは、環境変数 TMPDIR の下に一時フォルダを作る。標準出力に 1 行の JSON({ "tmp": "<一時フォルダ>", "画面の数": <数>, "既存の結果": <true か false> })
// 終了コード: 0 は inputs.json を書いた。2 は呼び出しの誤りか、入力が足りない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
export const RESULT_JSON = 'アクセシビリティの検査結果.json';
export const RESULT_HTML = 'アクセシビリティの検査結果.html';

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}

// 引数を { url: [...], 他は最後の 1 つ } に読む。--url だけ繰り返せる
export function parseArgs(argv) {
  const out = { url: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Stop(`引数 ${a} が「--名前 値」の形でない`, '引数の形を直して、もう一度実行する');
    const key = a.slice(2);
    const val = argv[++i];
    if (val === undefined) throw new Stop(`引数 ${a} に値がない`, '値を付けて、もう一度実行する');
    if (key === 'url') out.url.push(val);
    else out[key] = val;
  }
  return out;
}

// e2e/ の準備情報の「環境」の稼働中の URL を読む。ないときと「なし」のときは null
export function readRunningUrl(e2eDir) {
  const file = path.join(e2eDir, 'info', '準備情報.json');
  let info;
  try { info = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    throw new Stop(`${file} を読めない(${e.message})`, 'setting-up-e2e-test-harness で e2e/ の準備を作るか、画面の URL を http:// か https:// から始めて渡してから、もう一度実行する');
  }
  const v = info?.categories?.環境?.shape?.runningUrl?.value;
  if (v === undefined) throw new Stop(`${file} に欄 categories.環境.shape.runningUrl.value がない`, 'setting-up-e2e-test-harness で準備情報を作り直すか、画面の URL を http:// か https:// から始めて渡してから、もう一度実行する');
  // 末尾の / は、サーバーの先頭から解く URL(別のurl)の起点になるので、ここでは除かない
  return typeof v === 'string' && /^https?:\/\//.test(v) ? v : null;
}

export function decide(args, cwd = process.cwd()) {
  if (args.url.length === 0) throw new Stop('検査する画面の URL がない', '画面の URL(http://、https://、file://、または /パス)を 1 つ以上渡して、もう一度実行する');
  const e2e = args.e2e ? path.resolve(cwd, args.e2e) : null;
  let base = null;
  const screens = [];
  const seen = new Set();
  for (const raw of args.url) {
    let url = raw;
    let extra = {};
    if (raw.startsWith('/')) {
      if (!e2e) throw new Stop(`パス ${raw} を URL にする e2e/ のフォルダがない`, 'e2e/ のフォルダを渡すか、http:// から始まる URL を渡してから、もう一度実行する');
      base = base ?? readRunningUrl(e2e);
      if (!base) throw new Stop(`${e2e}/info/準備情報.json の稼働中の URL が「なし」か、URL の形でない(アプリが検査のたびに起動する形)`, 'アプリを起動して、http:// から始まる URL を渡してから、もう一度実行する');
      url = base.replace(/\/+$/, '') + raw;
      const other = new URL(raw, base).href;
      extra = { パス: raw, ...(other !== url ? { 別のurl: other } : {}) };
    // 検査できるのは、ブラウザが開ける 3 つの URL の形だけなので、ほかの形は先頭の文字で止める
    } else if (!/^(https?|file):\/\//.test(raw)) {
      throw new Stop(`画面 ${raw} が URL の形でない`, 'http://、https://、file:// のどれかで始まる URL か、/ から始まるパスで渡してから、もう一度実行する');
    }
    if (!seen.has(url)) { seen.add(url); screens.push({ id: `S${screens.length + 1}`, url, ...extra }); }
  }
  let storageState = null;
  if (args['storage-state']) {
    storageState = path.resolve(cwd, args['storage-state']);
    try { JSON.parse(fs.readFileSync(storageState, 'utf8')); } catch (e) {
      throw new Stop(`ログインの状態のファイル ${storageState} を JSON として読めない(${e.message})`, 'e2e/ の準備のログインの setup を実行して、ログインの状態のファイルを作り直してから、もう一度実行する');
    }
  }
  let previous = null;
  if (args.previous) {
    previous = path.resolve(cwd, args.previous);
    if (!fs.existsSync(previous)) throw new Stop(`前の回の結果 ${previous} がない`, '前の回の結果のパスを確かめてから、もう一度実行する');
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
  try {
    const args = parseArgs(process.argv.slice(2));
    const inputs = decide(args);
    const tmp = args.tmp ? path.resolve(args.tmp) : fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'axe-core-'));
    fs.mkdirSync(tmp, { recursive: true });
    inputs.一時フォルダ = tmp;
    fs.writeFileSync(path.join(tmp, 'inputs.json'), JSON.stringify(inputs, null, 2) + '\n');
    console.log(JSON.stringify({ tmp, 画面の数: inputs.画面.length, 既存の結果: fs.existsSync(inputs.結果のJSON) }));
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(`理由: ${e.message}`);
    console.error(`ユーザーが次にすること: ${e.next}`);
    process.exit(2);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
