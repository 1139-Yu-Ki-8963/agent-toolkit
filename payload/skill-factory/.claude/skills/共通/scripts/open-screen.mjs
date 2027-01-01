#!/usr/bin/env node
// 目的: アプリのリポジトリの e2e/ の中に、画面を開いて測る一時のテストを 1 本書き、e2e/lib/run-e2e.mjs でそのテストだけを流し、画面の写真と、要素ごとの計算された見た目と、その値を決めている css を、指定の置き場に JSON と画像で書き、一時のテストを消す
// 引数: --e2e "<e2e/ のフォルダ>" --screen "<画面のパス>" --user "<利用者の名前>" --out "<出力のフォルダ>" --name "<出力の名前>" [--project "<アプリのリポジトリ>"] [--no-measure] [--width 1280] [--height 800] [--timeout 120000]
// 読むもの: <e2e/ のフォルダ>/lib/run-e2e.mjs と、e2e/lib/users.mjs(関数 listLoginUsers だけ。ID とパスワードは読み出さない)、<アプリのリポジトリ> の下の css のファイルの名前
// 書くもの: <出力のフォルダ>/<出力の名前>.json、<出力のフォルダ>/<出力の名前>.png、e2e/cases/screen-measure-<乱数>/measure.e2e.ts(流したあとに消す)、<出力のフォルダ>/.screen-measure-<乱数>.json と .raw の一時のファイル(流したあとに消す)
// 終了コード: 0 は画面を開けて書いた。1 は画面を開けなかった(JSON に理由を書いた)。2 は呼び出しの誤りか、e2e/ がないか、e2e の実行が結果を書かずに終わったか、ファイルの読み書きに失敗した(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifySheet, finishElements, judgeOpened, pageScript, stateScript } from './screen-collect.mjs';
import { judgeValue } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

export { classifySheet };
export const FORMAT = 'screenMeasure/v1';
// css のファイルを探すときに入らないフォルダ(外の css は、リポジトリの管理の外にあるものとして扱う)
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'third_party', 'bower_components', '.git', 'dist', 'build', 'e2e', 'design-inventory-results', '.next', 'coverage']);

// e2e/lib/users.mjs の利用者(名前と権限のグループ)を返す。ログインの状態を作る利用者(loginUsers)があればそれを、なければ users を返す
export async function listLoginUsers(e2eDir) {
  const mod = await import(pathToFileURL(path.resolve(e2eDir, 'lib', 'users.mjs')).href);
  const list = mod.loginUsers ?? mod.users ?? [];
  return list.map((u) => ({ name: u.name, role: u.role }));
}

// アプリのリポジトリの下の css のファイルの一覧(リポジトリからの相対パス)
export function listCssFiles(projectDir) {
  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      // 値を決めた css の元を探すため、変換の前の scss、sass、less も、css と同じに集める
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name), rel ? `${rel}/${e.name}` : e.name); } else if (/\.(css|scss|sass|less)$/i.test(e.name)) out.push(rel ? `${rel}/${e.name}` : e.name);
    }
  };
  walk(projectDir, '');
  return out;
}

// 一時のテスト(TypeScript)の本文。ジョブの JSON のパスは環境変数で受ける。ログインの情報は、このファイルにも JSON にも入らない
export function testSource() {
  return `// 画面を開いて測る一時のテスト。skill reporting-measured-screen-appearance などが書き、流したあとに消す。
import { test } from '@e2e-dev/web';
import { readFileSync, writeFileSync } from 'node:fs';

const job = JSON.parse(readFileSync(process.env.SCREEN_MEASURE_JOB as string, 'utf8'));
test('画面を開いて測る', { session: job.user }, async ({ app, browser }) => {
  const raw: any = { 開いたか: false };
  try {
    await browser.setViewport({ width: job.width, height: job.height });
    await app.open(job.screen);
    await browser.evaluate(job.settleScript);
    raw.状態 = await browser.evaluate(job.stateScript);
    raw.写真 = await app.screenshot(job.name);
    if (job.measure) raw.集めた結果 = await browser.evaluate(job.pageScript);
    raw.開いたか = true;
  } catch (e) {
    raw.例外 = String(e && (e as any).message ? (e as any).message : e).slice(0, 300);
  } finally {
    writeFileSync(job.rawPath, JSON.stringify(raw));
  }
});
`;
}

const stop = (code, reason, next) => ({ code, result: null, reason, next });

// 画面 1 つを開いて測る。opts.checkRaw は、一時のテストが書いた結果(.raw の JSON)を、読む直前に形のファイルで確かめる関数(呼ぶスキルが渡す。外れたら例外を投げる)
export async function openScreen(opts) {
  const { e2eDir, screen, user, outDir, name } = opts;
  const width = opts.width ?? 1280;
  const height = opts.height ?? 800;
  const measure = opts.measure !== false;
  const timeoutMs = opts.timeoutMs ?? 120000;
  if (!e2eDir || !screen || !user || !outDir || !name) return stop(2, '引数が足りない(e2eDir、screen、user、outDir、name)', '引数をそろえて、もう一度実行する');
  const e2e = path.resolve(e2eDir);
  if (!fs.existsSync(path.join(e2e, 'lib', 'run-e2e.mjs')) || !fs.existsSync(path.join(e2e, 'e2e.config.ts'))) {
    return stop(2, `${e2e} に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)`, 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作る');
  }
  fs.mkdirSync(outDir, { recursive: true });
  const casesExisted = fs.existsSync(path.join(e2e, 'cases'));
  const id = randomBytes(5).toString('hex');
  const testDir = path.join(e2e, 'cases', `screen-measure-${id}`);
  const testFile = path.join(testDir, 'measure.e2e.ts');
  const jobPath = path.join(outDir, `.screen-measure-${id}.json`);
  const rawPath = path.join(outDir, `.screen-measure-${id}.raw`);
  const settleScript = 'Promise.resolve(document.fonts && document.fonts.ready).then(() => new Promise((r) => setTimeout(r, 300)))';
  const job = { screen, user, name: `${name}`, width, height, measure, rawPath, settleScript, stateScript: stateScript(), pageScript: pageScript({ limit: 3000 }) };
  const base = { 版: FORMAT, 画面のパス: screen, 利用者: user, 幅: width, 高さ: height };
  let spawned;
  try {
    fs.mkdirSync(testDir, { recursive: true });
    fs.writeFileSync(testFile, testSource());
    fs.writeFileSync(jobPath, JSON.stringify(job));
    spawned = spawnSync(process.execPath, [path.join(e2e, 'lib', 'run-e2e.mjs'), 'run', path.relative(e2e, testFile)], {
      cwd: e2e, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, SCREEN_MEASURE_JOB: jobPath },
    });
    // 結果を書かずに終わった(ログインの状態を戻せない、サーバーが起動しない、時間切れなど)ときに止めるか、その理由、次にすること、終了コードは 決まり/まとめ.sql/開けたかの判定.sql が決める。出力の末尾からは、パスワードに触れる行を除く
    const tail = `${spawned.stdout || ''}\n${spawned.stderr || ''}`.split('\n').map((l) => l.trim()).filter((l) => l && !/password|パスワード|secret/i.test(l)).slice(-3).join(' / ').slice(0, 300);
    const { 止まり } = judgeValue('../決まり/まとめ.sql/開けたかの判定.sql', { 結果がある: fs.existsSync(rawPath), 起動の誤り: spawned.error ? spawned.error.message : null, 終了コード: spawned.status, 末尾: tail });
    if (止まり) {
      const reason = 止まり.理由;
      const result = { ...base, 開いたか: false, 理由: reason, 最終のパス: null, 応答の状態: 0, 写真: null, 要素: [] };
      fs.writeFileSync(path.join(outDir, `${name}.json`), `${JSON.stringify(result, null, 2)}\n`);
      return { code: 止まり.終了, result, jsonPath: path.join(outDir, `${name}.json`), photoPath: null, reason, next: 止まり.次 };
    }
    if (opts.checkRaw) opts.checkRaw(rawPath);
    const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
    let photoPath = null;
    if (raw.写真 && fs.existsSync(raw.写真)) {
      photoPath = path.join(outDir, `${name}.png`);
      fs.copyFileSync(raw.写真, photoPath);
    }
    // 開けたかと理由の文は、決まり 決まり/まとめ.sql/開けたかの判定.sql が決める。開く途中で止まったときは、例外の字だけを渡す
    const reason = judgeOpened(raw.状態, screen, raw.開いたか ? null : `${raw.例外 ?? '理由不明'}`);
    const result = { ...base, 開いたか: reason === null, 理由: reason, 最終のパス: raw.状態 ? raw.状態.最終のパス : null, 応答の状態: raw.状態 ? raw.状態.応答の状態 : 0, 写真: photoPath ? `${name}.png` : null, 要素: [] };
    if (reason === null && measure && raw.集めた結果) {
      const project = path.resolve(opts.projectDir ?? path.join(e2e, '..'));
      result.要素 = finishElements(raw.集めた結果, { origin: raw.状態.origin, cssFiles: listCssFiles(project) });
      result.数えなかった要素の数 = raw.集めた結果.数えなかった要素の数;
      if (raw.集めた結果.読めなかったcss.length) result.読めなかったcss = raw.集めた結果.読めなかったcss;
    }
    const jsonPath = path.join(outDir, `${name}.json`);
    fs.writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
    return { code: reason === null ? 0 : 1, result, jsonPath, photoPath, reason, 最後の見出し: raw.状態 ? (raw.状態.見出し ?? null) : null };
  } finally {
    fs.rmSync(testDir, { recursive: true, force: true });
    fs.rmSync(jobPath, { force: true });
    fs.rmSync(rawPath, { force: true });
    // この部品が作った cases/ だけを消す(元からあった cases/ は残す)
    try { if (!casesExisted && fs.readdirSync(path.join(e2e, 'cases')).length === 0) fs.rmdirSync(path.join(e2e, 'cases')); } catch { /* cases/ がないときは何もしない */ }
  }
}

function parseArgs(argv) {
  const a = { measure: true };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--no-measure') a.measure = false;
    else if (['--e2e', '--screen', '--user', '--out', '--name', '--project', '--width', '--height', '--timeout'].includes(k)) a[k.slice(2)] = argv[++i];
    else throw new Error(`知らない引数 ${k}`);
  }
  return a;
}

if (直接か(import.meta.url)) {
  let a;
  try { a = parseArgs(process.argv.slice(2)); } catch (e) {
    process.stderr.write(`${止まる文(`${e.message}。`, '--e2e、--screen、--user、--out、--name を付けて、もう一度実行する。')}\n`);
    process.exit(2);
  }
  let r;
  try { r = await openScreen({ e2eDir: a.e2e, screen: a.screen, user: a.user, outDir: a.out, name: a.name, projectDir: a.project, measure: a.measure, width: a.width ? Number(a.width) : undefined, height: a.height ? Number(a.height) : undefined, timeoutMs: a.timeout ? Number(a.timeout) : undefined }); } catch (e) {
    process.stderr.write(`${止まる文(`画面を測る途中で止まった(${String(e?.message ?? e).split('\n')[0]})。`, '--out のフォルダに書けるかと、e2e/ の準備の検査を確かめてから、もう一度実行する。')}\n`);
    process.exit(2);
  }
  if (r.code !== 0) {
    process.stderr.write(`${止まる文(`${r.reason}。`, `${r.next ?? 'その利用者の権限と画面のパスを確かめ、別の利用者で試す'}。`)}\n`);
  }
  process.stdout.write(`${JSON.stringify({ 開いたか: r.code === 0, 理由: r.reason ?? null, json: r.jsonPath ?? null, 写真: r.photoPath ?? null })}\n`);
  process.exit(r.code);
}
