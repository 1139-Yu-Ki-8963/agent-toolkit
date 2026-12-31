#!/usr/bin/env node
// 目的: 画面の写真を基準と比べる手順の動作を、第 1 引数の名前で呼び分ける 1 本。共通の部品(画面の名前、識別、SHA-256、PNG の比べ)も持ち、テストと HTML の定義が読み込む
// 引数: <動作の名前> のあとに、動作ごとの引数(各部の「引数」の行)
// 読むもの: 動作ごと(各部の「読むもの」の行)
// 書くもの: 動作ごと(各部の「書くもの」の行)
// 終了コード: 各部の「終了コード」の行。第 1 引数が動作の名前でないときは 2
import スキル from '../../共通/scripts/スキル.js';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 動作を選ぶ, 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { 撮る条件 } from '../../共通/scripts/shared/決まった値.mjs';

// ======== vrt-lib
// 目的: ほかのスクリプトが import して使う共通の部品。画面の名前、識別、SHA-256、JSON の読み書き、PNG の比べ、中止の表示、受け渡す JSON の読み取りを持つ。
// 引数: なし(import して使う)
// 読むもの: <このファイルの親の親>/.tools/node_modules の pixelmatch と pngjs(環境変数 VRT_TOOLS があるときは、そのフォルダの node_modules)
// 書くもの: なし
// 終了コード: なし(import して使うので、単独では実行しない。直接実行したときは 0 で終わる)
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.join(HERE, '..');

// 比べ方。Playwright の toHaveScreenshot の既定(threshold 0.2、違ってよい画素数 0)に合わせる。
const COMPARE = { threshold: 0.2, maxDiffPixels: 0 };
// 時刻を固定する日時。画面が現在の時刻を描いても、毎回同じ写真になるため。
const FIXED_TIME = 撮る条件.日時;
// 乱数の種。画面が乱数を描いても、毎回同じ写真になるため。
const RANDOM_SEED = 撮る条件.乱数の種;
// ページ全体の写真の高さの上限。これを超えるページは、先頭だけを比べる。
const MAX_HEIGHT = 撮る条件.高さの上限;
const STATUS = { same: '同じ', diff: '差あり', size: '大きさが違う', none: '基準なし', unstable: '安定しない', env: '環境が違う', failed: '撮れない', mismatch: '基準が承認と違う' };

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// 画面の名前。URL の文字を残した短い語に、URL の SHA-256 の先頭 6 字を付ける(別の URL が同じ名前にならないため)。
function screenId(url) {
  const slug = url.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'root';
  return `${slug}-${sha256(url).slice(0, 6)}`;
}
const conditionName = (width, scheme) => `${width}px-${scheme}`;
const captureId = (url, width, scheme) => `${screenId(url)}-${conditionName(width, scheme)}`;
// 識別。URL、幅、配色を決まった形にそろえた文字列の SHA-256。同じ条件なら何度作っても同じになる。
const identityOf = (url, width, scheme) => sha256(`${url}\n${width}\n${scheme}`);
const numberOf = (prefix, n) => `${prefix}${String(n).padStart(3, '0')}`;

function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}

// 中止の表示を標準エラーに出して終わる。終了コードは呼び出し側が決める。
function die(code, reason, next) {
  console.error(止まる文(reason, next));
  process.exit(code);
}

const shapeFile = (schemaName) => path.join(SKILL_DIR, 'references', `${schemaName}.schema.json`);

// JSON を、形のファイル(references/ の <形の名前>.schema.json)で確かめてから読む。形に合うかと、止まるときの理由と終了コード(2)は、決まり 決まり/まとめ.sql/形の確かめ.sql が決める(書いた直後と読む直前の確かめ)。
function readChecked(schemaName, file, reason = `${path.basename(file)} が形(${schemaName})に合わない`, next = `${path.basename(file)} を書いた手順をやり直す`) {
  const { 問題: [p] } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/形の確かめ.sql'), inputs: { 形: { 値: shapeFile(schemaName) }, 道: { 値: file }, 理由: { 値: reason }, 次: { 値: next } } });
  if (p) die(p.終了, p.理由, p.直し方);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// pixelmatch と pngjs を .tools から読む。ないときは、「ない物: 」の行を出して 127 で終わる(入れてよいかは、SKILL.md の step 1-3 が聞く)。
async function loadTools() {
  const tools = process.env.VRT_TOOLS || path.join(SKILL_DIR, '.tools');
  const nm = path.join(tools, 'node_modules');
  if (!fs.existsSync(nm)) die(127, `ない物: pixelmatch と pngjs(${nm} がない)`, 'AI が、step 1-3 で入れてよいかを 1 回だけ聞き、step 1-4 で入れてから、この step を続ける');
  const req = createRequire(path.join(tools, 'loader.cjs'));
  const pick = (m) => (m && m.default) || m;
  const { PNG } = req('pngjs');
  const pixelmatch = pick(await import(pathToFileURL(req.resolve('pixelmatch')).href));
  return { PNG, pixelmatch };
}

// 2 枚の PNG の状態(大きさが違う、同じ、差あり)は、決まり 決まり/まとめ.sql/写真の状態.sql が画素の事実から決める。画素の数が要るときは、状態がない。
const pixelStatus = (画素) => judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/写真の状態.sql'), inputs: { 事実: { 中身: { 画素 } } } }).出す物.決定.状態;

// 2 枚の PNG(Buffer)を比べる。戻り値: status(同じ、差あり、大きさが違う)、diffPixels、diffRatio、基準と今の大きさ、差の画像(差のあるときだけ)、差のある画素を囲む箱。
async function comparePng(baseBuf, curBuf) {
  const { PNG, pixelmatch } = await loadTools();
  const a = PNG.sync.read(baseBuf);
  const b = PNG.sync.read(curBuf);
  const sizes = { baseWidth: a.width, baseHeight: a.height, curWidth: b.width, curHeight: b.height };
  if (pixelStatus(sizes) === STATUS.size) return { status: STATUS.size, diffPixels: 0, diffRatio: 0, ...sizes, diffPng: null, box: null };
  const out = new PNG({ width: a.width, height: a.height });
  // includeAA を false にして、文字の縁のぼかしの違いを数えない(Playwright と同じ)。
  const diffPixels = pixelmatch(a.data, b.data, out.data, a.width, a.height, { threshold: COMPARE.threshold, includeAA: false });
  const diffRatio = diffPixels / (a.width * a.height);
  if (pixelStatus({ ...sizes, diffPixels, maxDiffPixels: COMPARE.maxDiffPixels }) === STATUS.same) return { status: STATUS.same, diffPixels, diffRatio, ...sizes, diffPng: null, box: null };
  // pixelmatch は、違う画素を赤(255,0,0)で描く。その赤を囲む箱を数える。
  let x0 = a.width, y0 = a.height, x1 = -1, y1 = -1;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      if (out.data[i] === 255 && out.data[i + 1] === 0 && out.data[i + 2] === 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const box = x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  return { status: STATUS.diff, diffPixels, diffRatio, ...sizes, diffPng: PNG.sync.write(out), box };
}

// 単色の PNG(Buffer)を作る。テストと見本が使う。cells は { x, y, width, height, color:[r,g,b] } の配列で、単色の上に重ねる。
async function makePng(width, height, background, cells = []) {
  const { PNG } = await loadTools();
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) png.data.set([...background, 255], i * 4);
  for (const c of cells) {
    for (let y = c.y; y < Math.min(height, c.y + c.height); y++) {
      for (let x = c.x; x < Math.min(width, c.x + c.width); x++) png.data.set([...c.color, 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(png);
}

// ======== run-capture
// 目的: 撮影の計画の写真を、e2e/ の lib/run-e2e.mjs で一時のテストを流して撮り、写真と撮った写真の一覧 shots.json を一時フォルダに書き、一時のテストを消す
// 引数: --tmp "<一時フォルダ>" [--timeout <ミリ秒。既定は 900000>]
// 読むもの: <一時フォルダ>/plan.json、assets/capture.e2e.ts、<アプリのリポジトリ>/e2e/ の準備
// 書くもの: <一時フォルダ>/job.json、<一時フォルダ>/shots/<写真の名前>.<回>.png と .json、<一時フォルダ>/shots.json、e2e/cases/vrt-<乱数>/capture.e2e.ts(流したあとに消す)
// 終了コード: 0 は shots.json を書いた(撮れなかった写真は failures に持つ)。2 は引数の誤りか、計画を読めないか、e2e の実行が 1 枚も写真を書かずに終わった
// 乱数を、種を固定した生成器(mulberry32)に替える。画面が乱数を描いても、毎回同じ写真になるため。
const INIT_SCRIPT = `(() => { let s = ${RANDOM_SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;

// 有限のアニメーションを最後まで進め、無限のアニメーションを初期状態に戻す(Playwright の animations: "disabled" と同じ動き)。
const ANIMATION_SCRIPT = `() => { for (const an of document.getAnimations()) { try { const t = an.effect && an.effect.getComputedTiming(); if (t && t.iterations === Infinity) an.cancel(); else an.finish(); } catch (e) {} } }`;

// ページを開いたあとに、文字のカーソルとスクロールバーを隠し、隠す箇所を塗り、書体と画像の読み込みを待ち、アニメーションを終える。当たる要素がない隠す箇所のセレクタを返す。
const SETTLE_SCRIPT = `async (a) => {
  const mask = (s) => s + '{background:#ff00ff!important;color:transparent!important;-webkit-text-fill-color:transparent!important;border-color:transparent!important;outline:0!important;box-shadow:none!important;text-shadow:none!important;filter:none!important}' + s + ' *{visibility:hidden!important}' + s + ':is(img,video,canvas,iframe,svg){visibility:hidden!important}';
  const st = document.createElement('style');
  st.textContent = '*,*::before,*::after{caret-color:transparent!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none!important}html{scrollbar-width:none!important}' + a.masks.map(mask).join('');
  document.head.appendChild(st);
  const missing = [];
  for (const s of a.masks) { let n = 0; try { n = document.querySelectorAll(s).length; } catch (e) { n = 0; } if (!n) missing.push(s); }
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((i) => i.decode().catch(() => {})));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  (${ANIMATION_SCRIPT})();
  return { masksMissing: missing };
}`;

const ENVIRONMENT_SCRIPT = `() => ({ browserVersion: (navigator.userAgent.match(/Chrome\\/([0-9.]+)/) || [])[1] || navigator.userAgent, devicePixelRatio: window.devicePixelRatio, locale: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })`;

// 一時のテストが読む job.json の中身を作る。計画の写真ごとに、回の数だけ撮る写真を並べる。
function buildJob(plan, outDir) {
  const captures = [];
  for (let repeat = 1; repeat <= plan.repeats; repeat++) {
    for (const c of plan.captures) captures.push({ id: c.id, repeat, url: c.url, width: c.width, scheme: c.scheme, user: c.user, masks: c.masks });
  }
  return { captures, outDir, fixedTime: FIXED_TIME, startHeight: 撮る条件.始めの高さ, maxHeight: MAX_HEIGHT, maxShots: 撮る条件.撮る回数, initScript: INIT_SCRIPT, settleScript: SETTLE_SCRIPT, animationScript: ANIMATION_SCRIPT, environmentScript: ENVIRONMENT_SCRIPT };
}

// PNG の先頭の 24 バイトから、幅と高さを読む。
function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// 一時のテストが書いた写真と記録を集め、撮った写真の一覧を作る。撮れた写真と撮れなかった写真の分けは、決まり 決まり/まとめ.sql/撮った写真.sql が決める。ここは、撮れた写真の大きさと SHA-256 を読む。
function collect(job, outDir) {
  const { 写真, 失敗, 環境 } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/撮った写真.sql'), inputs: { 指示: { 中身: { captures: job.captures, outDir } }, 形: { 値: shapeFile('撮影の記録') } } }).出す物;
  const shots = 写真.map(({ stable, truncated, ...s }) => { const png = fs.readFileSync(path.join(outDir, s.file)); return { ...s, ...pngSize(png), sha256: sha256(png), stable, truncated }; });
  return { environment: 環境 ?? { platform: process.platform, browserVersion: '不明', devicePixelRatio: 1, locale: '不明', timezone: '不明' }, shots, failures: 失敗 };
}

function runCaptureMain(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  if (!tmp) die(2, '引数 --tmp がない', 'node 見た目の差.mjs run-capture --tmp "<一時フォルダ>" の形で実行する');
  const planFile = path.join(tmp, 'plan.json');
  if (!fs.existsSync(planFile)) die(2, `${planFile} がない`, '撮影の計画を作る手順を先に行ってから、もう一度実行する');
  const plan = readChecked('撮影の計画', planFile, 'plan.json が形に合わない', '撮影の計画を作る手順をやり直す');
  const e2e = plan.e2eDir;
  const runScript = path.join(e2e, 'lib', 'run-e2e.mjs');
  if (!fs.existsSync(runScript)) die(2, `${runScript} がない`, 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作ってから、もう一度実行する');
  const outDir = path.resolve(tmp, 'shots');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const job = buildJob(plan, outDir);
  const jobFile = path.resolve(tmp, 'job.json');
  writeJson(jobFile, job);
  readChecked('撮影の指示', jobFile, 'job.json が形に合わない', 'スクリプトの不具合なので、作者に伝える');
  const casesExisted = fs.existsSync(path.join(e2e, 'cases'));
  const testDir = path.join(e2e, 'cases', `vrt-${randomBytes(5).toString('hex')}`);
  const testFile = path.join(testDir, 'capture.e2e.ts');
  let spawned;
  try {
    fs.mkdirSync(testDir, { recursive: true });
    fs.copyFileSync(path.join(SKILL_DIR, 'assets', 'capture.e2e.ts'), testFile);
    spawned = spawnSync(process.execPath, [runScript, 'run', path.relative(e2e, testFile)], {
      cwd: e2e, encoding: 'utf8', timeout: Number(get('--timeout') || 900000), maxBuffer: 50 * 1024 * 1024, env: { ...process.env, VRT_JOB: jobFile },
    });
  } finally {
    fs.rmSync(testDir, { recursive: true, force: true });
    if (!casesExisted) fs.rmSync(path.join(e2e, 'cases'), { recursive: true, force: true });
  }
  const result = collect(job, outDir);
  // 出力の末尾から、パスワードに触れる行を除いて理由に持つ。
  const tail = `${spawned.stdout || ''}\n${spawned.stderr || ''}`.split('\n').map((l) => l.trim()).filter((l) => l && !/password|パスワード|secret/i.test(l)).slice(-3).join(' / ').slice(0, 300);
  // 1 枚もないときに止めるかと、止まる文は 決まり/まとめ.sql/撮影の枚数.sql が決める。
  const esc = (v) => JSON.stringify(String(v)).slice(1, -1);
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/撮影の枚数.sql'), inputs: { 撮影: { 中身: { 枚数: result.shots.length, 起動の誤り: spawned.error ? esc(spawned.error.message) : null, 終了コード: esc(spawned.status), 末尾: esc(tail) } } } }).問題;
  if (p) die(p.終了, JSON.parse(`"${p.理由}"`), p.直し方);
  const out = path.join(tmp, 'shots.json');
  writeJson(out, result);
  readChecked('撮った写真の一覧', out, '撮った写真の一覧が形に合わない', 'スクリプトの不具合なので、作者に伝える');
  console.log(`撮った: ${result.shots.length} 枚、撮れなかった: ${result.failures.length} 枚`);
}

// ======== compare-shots
// 目的: 撮った写真を、基準の画像と pixelmatch で比べ(基準を作るときは、2 回開いて撮った写真が同じかを比べ)、撮影の計画の写真ごとの状態、差の画像、今の写真を、比べた結果 結果.json に書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/plan.json、<一時フォルダ>/shots.json、<一時フォルダ>/shots/ の写真、<アプリのリポジトリ>/e2e/screens/<画面>/vrt/ の基準の記録と基準の画像
// 書くもの: <一時フォルダ>/result/結果.json、<一時フォルダ>/result/今の写真/<写真の名前>.png、<一時フォルダ>/result/差の画像/<写真の名前>.png(差のある写真だけ)
// 終了コード: 0 は、すべての写真が「同じ」。1 は、「同じ」でない写真がある(結果は書いた)。2 は引数の誤りか、計画か写真の一覧を読めない。127 は、pixelmatch と pngjs がない
// 比べたあとに進む手順の名前は、決まり 決まり/まとめ.sql/比べの件数.sql が決める。動作は JSON の字の書き方で渡す(NUL の後ろを落とさないため)。
function nextStep(mode, result) {
  return judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/比べの件数.sql'), inputs: { 状態: { 中身: result.items.map((i) => i.status) }, 動作: { 中身: { 字: JSON.stringify(mode) } } } }).出す物.次の手順;
}

const pad = (n) => `R${String(n).padStart(3, '0')}`;
const sizeOf = (w, h) => (w ? { width: w, height: h } : null);

// 計画の写真 1 件の事実を、決まり 決まり/まとめ.sql/写真の状態.sql が次に要ると言う順に集める(状態と説明は決まりが決める)。戻り値は、比べた結果の項目と、書く差の画像(Buffer か null)と、今の写真のパス(または null)。
async function judge(c, ctx) {
  const { plan, shots, tmp } = ctx;
  const fail = shots.failures.filter((f) => f.id === c.id);
  const mine = shots.shots.filter((s) => s.id === c.id).sort((a, b) => a.repeat - b.repeat);
  const item = { baselineIdentity: c.identity, id: c.id, screen: c.screen, url: c.url, width: c.width, scheme: c.scheme, diffPixels: 0, diffRatio: 0, baselineSize: null, currentSize: null, box: null, baselineFile: null, currentFile: null, diffFile: null, baselineSha256: null, currentSha256: null };
  const taken = fail.length === 0 && mine.length > 0;
  const facts = { 失敗: fail.map((f) => f.message), 枚数: mine.length, 安定: mine.every((s) => s.stable), 切れた: mine.some((s) => s.truncated) };
  const currentPath = taken ? path.join(tmp, 'shots', mine[0].file) : null;
  if (taken) Object.assign(item, { currentSize: sizeOf(mine[0].width, mine[0].height), currentSha256: mine[0].sha256 });
  // 差の画像は大きいので決まりに渡さず、ここに持つ
  const png = {};
  const compare = async (name, from, to) => { const { diffPng, ...r } = await comparePng(from, to); png[name] = diffPng; return { ...r, 百分: (r.diffRatio * 100).toFixed(2) }; };
  const found = {};
  let baseBuf;
  const look = {
    二枚目: () => compare('二枚目', fs.readFileSync(currentPath), fs.readFileSync(path.join(tmp, 'shots', mine[1].file))),
    基準: () => {
      const baseFile = path.join(plan.e2eDir, c.baselineFile);
      if (!c.hasBaseline || !fs.existsSync(baseFile)) return { ある: false };
      baseBuf = fs.readFileSync(baseFile);
      Object.assign(item, { baselineFile: c.baselineFile, baselineSha256: sha256(baseBuf) });
      return { ある: true, 比べる動作: plan.mode === '比べる', sha256: item.baselineSha256 };
    },
    記録: () => {
      const manifest = readChecked('基準の記録', path.join(plan.e2eDir, 'screens', c.screen, 'vrt', '基準.json'));
      return { 環境: manifest.environment, 今の環境: shots.environment, 承認: manifest.items.find((i) => i.identity === c.identity) ?? null };
    },
    比べ: () => compare('比べ', baseBuf, fs.readFileSync(currentPath)),
  };
  const rules = path.join(HERE, '決まり/まとめ.sql/写真の状態.sql');
  let decided;
  for (;;) {
    decided = judgeSync({ rules, inputs: { 事実: { 中身: { ...facts, ...found } } } }).出す物.決定;
    if (!decided.要る) break;
    found[decided.要る] = await look[decided.要る]();
  }
  const r = found[decided.違い];
  if (r) Object.assign(item, { diffPixels: r.diffPixels, diffRatio: r.diffRatio, box: r.box });
  if (decided.違い === '比べ') Object.assign(item, { baselineSize: sizeOf(r.baseWidth, r.baseHeight), currentSize: sizeOf(r.curWidth, r.curHeight) });
  return { item: { ...item, status: decided.状態, note: decided.説明 }, diff: decided.違い === '比べ' ? png.比べ : null, current: currentPath };
}

// 計画のすべての写真を比べ、比べた結果の JSON と、書く画像を返す。
async function compareAll(plan, shots, tmp) {
  const items = [];
  const images = [];
  for (const [n, c] of plan.captures.entries()) {
    const { item, diff, current } = await judge(c, { plan, shots, tmp });
    const out = { identity: sha256(`${c.identity}\n${item.currentSha256 || 'なし'}`), number: pad(n + 1), ...item };
    if (current) { out.currentFile = `今の写真/${c.id}.png`; images.push({ file: out.currentFile, from: current }); }
    if (diff) { out.diffFile = `差の画像/${c.id}.png`; images.push({ file: out.diffFile, data: diff }); }
    items.push(out);
  }
  // 同じ、差あり、そのほかの件数と、compare-shots の終了コードは、決まり 決まり/まとめ.sql/比べの件数.sql が決める
  const { 件数, 終了 } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/比べの件数.sql'), inputs: { 状態: { 中身: items.map((i) => i.status) } } }).出す物;
  return { result: { version: 1, mode: plan.mode, environment: shots.environment, summary: 件数, items }, images, 終了 };
}

async function compareShotsMain(argv) {
  const i = argv.indexOf('--tmp');
  const tmp = i >= 0 ? argv[i + 1] : undefined;
  if (!tmp) die(2, '引数 --tmp がない', 'node 見た目の差.mjs compare-shots --tmp "<一時フォルダ>" の形で実行する');
  const [plan, shots] = [['plan.json', '撮影の計画'], ['shots.json', '撮った写真の一覧']].map(([f, n]) => {
    const file = path.join(tmp, f);
    if (!fs.existsSync(file)) die(2, `${file} がない`, '写真を撮る手順を先に行ってから、もう一度実行する');
    return readChecked(n, file, `${f} が形に合わない`, '写真を撮る手順をやり直す');
  });
  const { result, images, 終了 } = await compareAll(plan, shots, tmp);
  const outDir = path.join(tmp, 'result');
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const img of images) {
    const dest = path.join(outDir, img.file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (img.data) fs.writeFileSync(dest, img.data); else fs.copyFileSync(img.from, dest);
  }
  writeJson(path.join(outDir, '結果.json'), result);
  readChecked('比べた結果', path.join(outDir, '結果.json'), '結果.json が形に合わない', 'スクリプトの不具合なので、作者に伝える');
  console.log(`同じ: ${result.summary.same} 件、差あり: ${result.summary.diff} 件、そのほか: ${result.summary.other} 件`);
  console.log(`次の手順: ${nextStep(result.mode, result)}`);
  process.exit(終了);
}

// ======== make-sample
// 目的: 見本を作るコマンド。架空の画面 4 つ(同じ、差あり、大きさが違う、基準なし)の写真を作り、このスキルのスクリプト(compare-shots、HTMLを作る、決まり/まとめ.sql/show-results.sql)を流して、報告の HTML とチャットの表示の見本を書く
// 引数: "<見本を書くフォルダ>"
// 読むもの: このスキルのスクリプト
// 書くもの: <見本のフォルダ>/見た目の差のレポート.html、<見本のフォルダ>/差のある画面と差の画像の一覧.txt。作業用の一時フォルダ(環境変数 TMPDIR の下。終わる前に消す)
// 終了コード: 0 は書いた。2 は引数の誤りか、スクリプトの実行が失敗した
const ENV = { platform: 'darwin', browserVersion: '150.0.1', devicePixelRatio: 1, locale: 'ja-JP', timezone: 'Asia/Tokyo' };

const run = (script, args) => {
  const r = spawnSync(process.execPath, [...(script.includes('shared/') ? [path.join(HERE, script)] : [path.join(HERE, '見た目の差.mjs'), script.replace(/\.mjs$/, '')]), ...args], { encoding: 'utf8' });
  // 止めるかと、止まる文は 決まり/まとめ.sql/撮影の枚数.sql が決める。
  const esc = (v) => JSON.stringify(String(v)).slice(1, -1);
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/撮影の枚数.sql'), inputs: { 撮影: { 中身: { スクリプト: esc(script), 終了コード: esc(r.status), 標準エラー: esc((r.stderr || '').trim()) } } } }).問題;
  if (p) die(p.終了, JSON.parse(`"${p.理由}"`), p.直し方);
  return r.stdout;
};

async function makeSampleMain(argv) {
  if (argv.length !== 1) die(2, '引数が 1 つでない', 'node 見た目の差.mjs make-sample "<見本を書くフォルダ>" の形で実行する');
  const out = path.resolve(argv[0]);
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const e2e = path.join(tmp, 'app', 'e2e');
    const work = path.join(tmp, 'work');
    fs.mkdirSync(path.join(work, 'shots'), { recursive: true });
    const base = await makePng(320, 200, [238, 240, 243], [{ x: 20, y: 20, width: 140, height: 24, color: [31, 78, 140] }]);
    const changed = await makePng(320, 200, [238, 240, 243], [{ x: 20, y: 20, width: 140, height: 24, color: [180, 35, 24] }, { x: 20, y: 70, width: 200, height: 60, color: [230, 244, 234] }]);
    const taller = await makePng(320, 260, [238, 240, 243], [{ x: 20, y: 20, width: 140, height: 24, color: [31, 78, 140] }]);
    const cases = [['/orders', base, base], ['/orders/1', base, changed], ['/orders/2', base, taller], ['/members', null, base]];
    const captures = [];
    const shots = [];
    for (const [url, before, now] of cases) {
      const screen = screenId(url);
      const id = captureId(url, 320, 'light');
      const baselineFile = `screens/${screen}/vrt/320px-light.png`;
      const identity = identityOf(url, 320, 'light');
      if (before) {
        fs.mkdirSync(path.join(e2e, 'screens', screen, 'vrt'), { recursive: true });
        fs.writeFileSync(path.join(e2e, baselineFile), before);
        const item = { identity, number: 'V001', width: 320, scheme: 'light', file: baselineFile, sha256: sha256(before), imageWidth: before.readUInt32BE(16), imageHeight: before.readUInt32BE(20), truncated: false };
        writeJson(path.join(e2e, 'screens', screen, 'vrt', '基準.json'), { version: 1, url, screen, environment: ENV, items: [item], masks: [], approvals: [] });
      }
      fs.writeFileSync(path.join(work, 'shots', `${id}.1.png`), now);
      captures.push({ id, identity, screen, url, width: 320, scheme: 'light', user: '店員', baselineFile, hasBaseline: before !== null, masks: [] });
      shots.push({ id, repeat: 1, file: `${id}.1.png`, width: 320, height: now.readUInt32BE(20), sha256: sha256(now), stable: true, truncated: false });
    }
    writeJson(path.join(work, 'plan.json'), { mode: '比べる', e2eDir: e2e, repeats: 1, captures });
    writeJson(path.join(work, 'shots.json'), { environment: ENV, shots, failures: [] });
    run('compare-shots.mjs', ['--tmp', work]);
    run('../../共通/scripts/shared/HTMLを作る.mjs', [path.join(HERE, '..', 'assets', '見た目の差のレポート.json'), path.join(work, 'result', '結果.json'), path.join(work, 'result', '見た目の差のレポート.html'), '--yes']);
    const text = run('../../共通/scripts/shared/書き出す.mjs', ['決まり/まとめ.sql/show-results.sql', '--形', '結果=../references/比べた結果.schema.json:2', `結果=${path.join(work, 'result', '結果.json')}`]);
    fs.mkdirSync(out, { recursive: true });
    fs.copyFileSync(path.join(work, 'result', '見た目の差のレポート.html'), path.join(out, '見た目の差のレポート.html'));
    fs.writeFileSync(path.join(out, '差のある画面と差の画像の一覧.txt'), text);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export { SKILL_DIR, COMPARE, FIXED_TIME, RANDOM_SEED, MAX_HEIGHT, STATUS, sha256, screenId, conditionName, captureId, identityOf, numberOf, writeJson, die, readChecked, loadTools, comparePng, makePng, INIT_SCRIPT, ANIMATION_SCRIPT, SETTLE_SCRIPT, ENVIRONMENT_SCRIPT, buildJob, pngSize, collect, nextStep, compareAll };

// ======== 動作の名前(第 1 引数)ごとに、もとの 1 本の働きを呼ぶ。動作の名前を除いた引数を、各部が process.argv から読む
const 動作 = {
  'run-capture': () => runCaptureMain(process.argv.slice(2)),
  'compare-shots': () => compareShotsMain(process.argv.slice(2)),
  'make-sample': () => makeSampleMain(process.argv.slice(2)),
};
if (直接か(import.meta.url)) {
  動作を選ぶ(動作);
}
