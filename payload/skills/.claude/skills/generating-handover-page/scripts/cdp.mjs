#!/usr/bin/env node
// 目的: Chromium 系のブラウザを探して起動し、npm のパッケージを使わずに CDP で操作する部品
// 引数: なし(import して findBrowser() と openBrowser() を呼ぶ)。環境変数 HANDOVER_BROWSER_PATH でブラウザの実行ファイルを指定できる
// 読むもの: 環境変数、Playwright のブラウザの置き場、OS の標準の Chrome の置き場
// 書くもの: 環境変数 TMPDIR の下の、ブラウザの一時のプロファイルのフォルダ(閉じるときに消す)
// 終了コード: 0(直接実行したときは、見つけたブラウザのパスを出す)。1 は見つからない
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const entries = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

function playwrightRoots() {
  const home = os.homedir();
  const standard = process.platform === 'darwin' ? path.join(home, 'Library', 'Caches', 'ms-playwright')
    : process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'ms-playwright')
      : path.join(home, '.cache', 'ms-playwright');
  return [process.env.PLAYWRIGHT_BROWSERS_PATH, standard].filter(Boolean);
}

const BINARIES = [
  'chrome-headless-shell', 'chrome-headless-shell.exe', 'headless_shell', 'chrome', 'chrome.exe',
  path.join('Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
  path.join('Chromium.app', 'Contents', 'MacOS', 'Chromium'),
];

function inPlaywright(root) {
  // フォルダの名前の末尾の版の番号を取り出す。番号の大きい版を先に使う
  const revision = (name) => Number(name.split('-').pop()) || 0;
  for (const prefix of ['chromium_headless_shell-', 'chromium-']) {
    for (const dir of entries(root).filter((n) => n.startsWith(prefix)).sort((a, b) => revision(b) - revision(a))) {
      for (const sub of entries(path.join(root, dir))) {
        for (const binary of BINARIES) {
          const candidate = path.join(root, dir, sub, binary);
          if (isFile(candidate)) return candidate;
        }
      }
    }
  }
  return null;
}

function systemChrome() {
  if (process.platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  if (process.platform === 'win32') {
    return [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  }
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
}

// 環境変数で指定されたときは、そのパスだけを使う(ないときは null)
export function findBrowser() {
  const given = process.env.HANDOVER_BROWSER_PATH;
  if (given) return isFile(given) ? given : null;
  for (const root of playwrightRoots()) {
    const found = inPlaywright(root);
    if (found) return found;
  }
  return systemChrome().find(isFile) || null;
}

// 戻り値: { send(method, params), evaluate(式), waitFor(イベント名), close() }。起動できないときは Error を投げる
export async function openBrowser(executable) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'handover-browser-'));
  const child = spawn(executable, ['--headless', '--remote-debugging-pipe', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const pending = new Map();
  const waiters = [];
  let buffer = '';
  let nextId = 0;
  let dead = null;
  const fail = (reason) => {
    dead = new Error(reason);
    for (const { reject } of [...pending.values(), ...waiters]) reject(dead);
    pending.clear();
    waiters.length = 0;
  };
  child.on('error', (e) => fail(`ブラウザを起動できない(${e.code})`));
  child.on('exit', (code, signal) => fail(`ブラウザが終わった(${signal || code})`));
  child.stdio[3].on('error', () => {});
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data', (chunk) => {
    buffer += chunk;
    // CDP のパイプは、1 件ごとに \0 で区切る
    const parts = buffer.split('\0');
    buffer = parts.pop();
    for (const part of parts) {
      const message = JSON.parse(part);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
      } else if (message.method) {
        const i = waiters.findIndex((w) => w.method === message.method);
        if (i >= 0) waiters.splice(i, 1)[0].resolve(message.params);
      }
    }
  });
  const limit = (promise, what) => {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`ブラウザが応えない(${what})`)), 20000); })]).finally(() => clearTimeout(timer));
  };
  let sessionId;
  const raw = (method, params = {}, session = sessionId) => {
    if (dead) return Promise.reject(dead);
    const id = ++nextId;
    const answer = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    child.stdio[3].write(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }) + '\0');
    return limit(answer, method);
  };
  const close = () => new Promise((resolve) => {
    const done = () => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} resolve(); };
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return done();
    child.once('exit', done);
    child.kill('SIGKILL');
  });
  try {
    const { targetId } = await raw('Target.createTarget', { url: 'about:blank' }, null);
    ({ sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true }, null));
    await raw('Page.enable');
  } catch (e) {
    await close();
    throw e;
  }
  return {
    send: (method, params) => raw(method, params),
    browserSend: (method, params) => raw(method, params, null),
    waitFor: (method) => limit(new Promise((resolve, reject) => waiters.push({ method, resolve, reject })), method),
    evaluate: async (expression) => {
      const { result, exceptionDetails } = await raw('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    },
    close,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = findBrowser();
  if (!found) { console.error('理由: Chromium 系のブラウザがない。'); console.error('ユーザーが次にすること: Chromium 系のブラウザを入れるか、環境変数 HANDOVER_BROWSER_PATH に実行ファイルのパスを入れてから、もう一度実行する。'); process.exit(1); }
  console.log(found);
}
