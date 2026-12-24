#!/usr/bin/env node
// 目的: 撮影の計画の写真を、e2e/ の lib/run-e2e.mjs で一時のテストを流して撮り、写真と撮った写真の一覧 shots.json を一時フォルダに書き、一時のテストを消す
// 引数: --tmp "<一時フォルダ>" [--timeout <ミリ秒。既定は 900000>]
// 読むもの: <一時フォルダ>/plan.json、assets/capture.e2e.ts、<アプリのリポジトリ>/e2e/ の準備
// 書くもの: <一時フォルダ>/job.json、<一時フォルダ>/shots/<写真の名前>.<回>.png と .json、<一時フォルダ>/shots.json、e2e/cases/vrt-<乱数>/capture.e2e.ts(流したあとに消す)
// 終了コード: 0 は shots.json を書いた(撮れなかった写真は failures に持つ)。2 は引数の誤りか、計画を読めないか、e2e の実行が 1 枚も写真を書かずに終わった
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIXED_TIME, MAX_HEIGHT, RANDOM_SEED, SKILL_DIR, die, readJson, sha256, shapeLines, writeJson } from './vrt-lib.mjs';

// 乱数を、種を固定した生成器(mulberry32)に替える。画面が乱数を描いても、毎回同じ写真になるため。
export const INIT_SCRIPT = `(() => { let s = ${RANDOM_SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;

// 有限のアニメーションを最後まで進め、無限のアニメーションを初期状態に戻す(Playwright の animations: "disabled" と同じ動き)。
export const ANIMATION_SCRIPT = `() => { for (const an of document.getAnimations()) { try { const t = an.effect && an.effect.getComputedTiming(); if (t && t.iterations === Infinity) an.cancel(); else an.finish(); } catch (e) {} } }`;

// ページを開いたあとに、文字のカーソルとスクロールバーを隠し、隠す箇所を塗り、書体と画像の読み込みを待ち、アニメーションを終える。当たる要素がない隠す箇所のセレクタを返す。
export const SETTLE_SCRIPT = `async (a) => {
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

export const ENVIRONMENT_SCRIPT = `() => ({ browserVersion: (navigator.userAgent.match(/Chrome\\/([0-9.]+)/) || [])[1] || navigator.userAgent, devicePixelRatio: window.devicePixelRatio, locale: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })`;

// 一時のテストが読む job.json の中身を作る。計画の写真ごとに、回の数だけ撮る写真を並べる。
export function buildJob(plan, outDir) {
  const captures = [];
  for (let repeat = 1; repeat <= plan.repeats; repeat++) {
    for (const c of plan.captures) captures.push({ id: c.id, repeat, url: c.url, width: c.width, scheme: c.scheme, user: c.user, masks: c.masks });
  }
  return { captures, outDir, fixedTime: FIXED_TIME, startHeight: 800, maxHeight: MAX_HEIGHT, maxShots: 5, initScript: INIT_SCRIPT, settleScript: SETTLE_SCRIPT, animationScript: ANIMATION_SCRIPT, environmentScript: ENVIRONMENT_SCRIPT };
}

// PNG の先頭の 24 バイトから、幅と高さを読む。
export function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// 一時のテストが書いた写真と記録を集め、撮った写真の一覧を作る。
export function collect(job, outDir) {
  const shots = [];
  const failures = [];
  let environment = null;
  for (const c of job.captures) {
    const base = path.join(outDir, `${c.id}.${c.repeat}`);
    if (!fs.existsSync(`${base}.json`)) { failures.push({ id: c.id, repeat: c.repeat, message: 'テストが結果を書かずに終わった(時間切れか、サーバーが起動しなかった)' }); continue; }
    // 一時のテストが書いた記録を、読む直前に形のファイルで確かめる。
    const shape = shapeLines('撮影の記録', `${base}.json`);
    if (shape.length) { failures.push({ id: c.id, repeat: c.repeat, message: `撮影の記録が形に合わない(${shape[0]})` }); continue; }
    const rec = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8'));
    if (!rec.ok || !fs.existsSync(`${base}.png`)) { failures.push({ id: c.id, repeat: c.repeat, message: rec.error || '写真を書けなかった' }); continue; }
    if (rec.masksMissing && rec.masksMissing.length) failures.push({ id: c.id, repeat: c.repeat, message: `隠す箇所のセレクタ ${rec.masksMissing.join('、')} に当たる要素がない` });
    const png = fs.readFileSync(`${base}.png`);
    const size = pngSize(png);
    environment = environment || rec.environment;
    shots.push({ id: c.id, repeat: c.repeat, file: `${c.id}.${c.repeat}.png`, width: size.width, height: size.height, sha256: sha256(png), stable: !!rec.stable, truncated: !!rec.truncated });
  }
  return { environment: environment || { platform: process.platform, browserVersion: '不明', devicePixelRatio: 1, locale: '不明', timezone: '不明' }, shots, failures };
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  if (!tmp) die(2, '引数 --tmp がない', 'node run-capture.mjs --tmp "<一時フォルダ>" の形で実行する');
  const planFile = path.join(tmp, 'plan.json');
  if (!fs.existsSync(planFile)) die(2, `${planFile} がない`, '撮影の計画を作る手順を先に行ってから、もう一度実行する');
  const bad = shapeLines('撮影の計画', planFile);
  if (bad.length) die(2, `plan.json が形に合わない(${bad[0]})`, '撮影の計画を作る手順をやり直す');
  const plan = readJson(planFile);
  const e2e = plan.e2eDir;
  const runScript = path.join(e2e, 'lib', 'run-e2e.mjs');
  if (!fs.existsSync(runScript)) die(2, `${runScript} がない`, 'setting-up-e2e-test-harness で E2E テストを実行する仕組みを作ってから、もう一度実行する');
  const outDir = path.resolve(tmp, 'shots');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const job = buildJob(plan, outDir);
  const jobFile = path.resolve(tmp, 'job.json');
  writeJson(jobFile, job);
  const jobBad = shapeLines('撮影の指示', jobFile);
  if (jobBad.length) die(2, `job.json が形に合わない(${jobBad[0]})`, 'スクリプトの不具合なので、作者に伝える');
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
  if (result.shots.length === 0) {
    // 出力の末尾から、パスワードに触れる行を除いて理由に持つ。
    const tail = `${spawned.stdout || ''}\n${spawned.stderr || ''}`.split('\n').map((l) => l.trim()).filter((l) => l && !/password|パスワード|secret/i.test(l)).slice(-3).join(' / ').slice(0, 300);
    const reason = spawned.error ? `e2e を実行できなかった(${spawned.error.message})` : `e2e の実行が写真を 1 枚も書かずに終わった(終了コード ${spawned.status}。${tail})`;
    die(2, reason, 'Claude Code のサンドボックスの中で、ブラウザの起動かサーバーの待ち受けが止められたときは、ユーザーが自分のターミナルで同じコマンドを実行する。それ以外は、e2e/ の準備(setting-up-e2e-test-harness の準備の確かめ)が通るかを確かめてから、もう一度実行する');
  }
  const out = path.join(tmp, 'shots.json');
  writeJson(out, result);
  const again = shapeLines('撮った写真の一覧', out);
  if (again.length) die(2, `撮った写真の一覧が形に合わない(${again[0]})`, 'スクリプトの不具合なので、作者に伝える');
  console.log(`撮った: ${result.shots.length} 枚、撮れなかった: ${result.failures.length} 枚`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
