#!/usr/bin/env node
// 目的: e2e/cases/ の下に一時のテストを置き、e2e/ の lib/run-e2e.mjs で流して画面の写真を撮り、一時のテストを消す。
// 引数: なし(record-screens.mjs が import して使う)
// 読むもの: assets/capture.e2e.ts、<アプリのリポジトリ>/e2e/ の準備
// 書くもの: <一時フォルダ>/job-<番号>.json と shots-<番号>/、<アプリのリポジトリ>/e2e/cases/rsc-<乱数>/(流したあとに消す)
// 終了コード: なし(import して使うので、単独では実行しない)
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { collectParts } from './collect-parts.mjs';
import { FIXED_TIME, MAX_HEIGHT, RANDOM_SEED, SKILL_DIR, sha256 } from './screen-lib.mjs';

// 乱数は、決まった種から作る関数(mulberry32)に置き換えて、開くたびに同じ並びにする。
const INIT = `(() => { let s = ${RANDOM_SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
const ANIMATION = `() => { for (const an of document.getAnimations()) { try { const t = an.effect && an.effect.getComputedTiming(); if (t && t.iterations === Infinity) an.cancel(); else an.finish(); } catch (e) {} } }`;
// 開けたかを確かめる。開けないときは理由を返す。
// 正規表現は、末尾の / の除去、ログインの画面のパスの除外、権限がない旨の見出しの文の検出に使う。
const OPEN = `async (a) => {
  await new Promise((r) => setTimeout(r, 300));
  const trim = (p) => decodeURI(p).replace(/\\/+$/, '') || '/';
  const want = new URL(a.url, location.origin);
  const w = trim(want.pathname), got = trim(location.pathname);
  if (got !== w && !(w !== '/' && got.endsWith(w))) return { reason: '別の画面(' + got + ')へ移った' };
  const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const login = [...document.querySelectorAll('input[type=password]')].some((p) => seen(p) && p.autocomplete !== 'new-password' && p.form && p.form.querySelector('input[type=text],input[type=email],input:not([type])'));
  if (login && !/login|signin|sign-in|password|auth/i.test(w)) return { reason: 'ログインの画面が出た' };
  const heads = [document.title, ...[...document.querySelectorAll('h1,h2,[role=alert]')].filter(seen).map((e) => e.textContent)].join(' / ');
  if (/権限がありません|権限がない|アクセス権がありません|アクセスできません|アクセスが拒否|403 Forbidden|Access Denied|Permission Denied|not authorized/i.test(heads)) return { reason: '権限がない旨の画面が出た' };
  return { reason: null };
}`;
// カーソルとスクロールバーを隠し、隠す箇所を塗り、書体と画像の読み込みを待ち、アニメーションを終える。
const SETTLE = `async (a) => {
  const mask = (s) => s + '{background:#ff00ff!important;color:transparent!important;-webkit-text-fill-color:transparent!important;border-color:transparent!important;outline:0!important;box-shadow:none!important;text-shadow:none!important;filter:none!important}' + s + ' *{visibility:hidden!important}' + s + ':is(img,video,canvas,iframe,svg){visibility:hidden!important}';
  const st = document.createElement('style');
  st.textContent = '*,*::before,*::after{caret-color:transparent!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none!important}html{scrollbar-width:none!important}' + a.masks.map(mask).join('');
  document.head.appendChild(st);
  for (const i of document.images) i.loading = 'eager';
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((i) => i.decode().catch(() => {})));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  (${ANIMATION})();
}`;
// ブラウザの版は、userAgent の Chrome/ の後ろの数字(主な版)だけを比べる。
const ENVIRONMENT = `() => ({ browserVersion: (navigator.userAgent.match(/Chrome\\/([0-9]+)/) || [])[1] || navigator.userAgent, devicePixelRatio: window.devicePixelRatio, locale: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })`;

let round = 0;
// captures は { id, url, width, user, masks } の配列。戻り値は id ごとの { ok, closed, error, stable, file, sha256, environment, parts }。
// 利用者のログインに失敗しても、ほかの利用者の撮影を続けられるように、呼び出し側は利用者ごとに 1 回ずつ呼ぶ。
export async function capture(e2e, tmp, captures) {
  round++;
  const outDir = path.resolve(tmp, `shots-${round}`);
  fs.mkdirSync(outDir, { recursive: true });
  const jobFile = path.resolve(tmp, `job-${round}.json`);
  fs.writeFileSync(jobFile, JSON.stringify({ captures, outDir, fixedTime: FIXED_TIME, startHeight: 800, maxHeight: MAX_HEIGHT, maxShots: 5, initScript: INIT, openScript: OPEN, settleScript: SETTLE, animationScript: ANIMATION, environmentScript: ENVIRONMENT, partsScript: String(collectParts) }));
  const casesExisted = fs.existsSync(path.join(e2e, 'cases'));
  const testDir = path.join(e2e, 'cases', `rsc-${randomBytes(5).toString('hex')}`);
  const clean = () => {
    fs.rmSync(testDir, { recursive: true, force: true });
    if (!casesExisted) { try { fs.rmdirSync(path.join(e2e, 'cases')); } catch (e) { /* ほかのテストがあるときは残す */ } }
  };
  const onSignal = () => { clean(); process.exit(130); };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  let status;
  try {
    fs.mkdirSync(testDir, { recursive: true });
    fs.copyFileSync(path.join(SKILL_DIR, 'assets', 'capture.e2e.ts'), path.join(testDir, 'capture.e2e.ts'));
    // e2e の出力は、ID とパスワードを含み得るので、読まずに捨てる。
    status = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(e2e, 'lib', 'run-e2e.mjs'), 'run', path.join('cases', path.basename(testDir), 'capture.e2e.ts')], { cwd: e2e, stdio: 'ignore', env: { ...process.env, RSC_JOB: jobFile }, timeout: 900000 });
      child.on('error', () => resolve(-1));
      child.on('close', (code) => resolve(code ?? -1));
    });
  } finally {
    clean();
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  }
  const out = new Map();
  for (const c of captures) {
    const base = path.join(outDir, c.id);
    if (!fs.existsSync(`${base}.json`)) { out.set(c.id, { ok: false, missing: true, status }); continue; }
    const rec = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8'));
    if (rec.ok && !rec.closed) {
      rec.file = `${base}.png`;
      rec.sha256 = sha256(fs.readFileSync(rec.file));
      rec.environment.platform = process.platform;
    }
    out.set(c.id, rec);
  }
  return out;
}
