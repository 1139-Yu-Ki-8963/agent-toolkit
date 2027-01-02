#!/usr/bin/env node
// 目的: 作業の前と後の画面を撮って比べる手順の動作を、第 1 引数の名前で呼び分ける 1 本
// 引数: <動作の名前> のあとに、動作ごとの引数(各部の「引数」の行)
// 読むもの: 各部の「読むもの」の行
// 書くもの: 各部の「書くもの」の行
// 終了コード: 各部の「終了コード」の行。第 1 引数が動作の名前でないときは 2
import スキル from '../../共通/scripts/スキル.js';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { judgeSync, runShape, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { build } from '../../共通/scripts/shared/HTMLを作る.mjs';
import os from 'node:os';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 動作を選ぶ, 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';
import { 撮る条件 } from '../../共通/scripts/shared/決まった値.mjs';

// ======== screen-lib
// 目的: ほかのスクリプトが import して使う共通の部品。固定の値、中止、JSON の読み書き、設定のファイル、写真の比べを持つ。
// 引数: なし(import して使う)
// 読むもの: <このファイルの親の親>/.tools/node_modules の pixelmatch と pngjs(環境変数 RSC_TOOLS があるときは、そのフォルダの node_modules)、<アプリのリポジトリ>/e2e/info/作業の前後の設定.json、references/ の形のファイル
// 書くもの: <アプリのリポジトリ>/e2e/info/作業の前後の設定.json(ないときだけ)
// 終了コード: なし(import して使うので、単独では実行しない)
const SKILL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXED_TIME = 撮る条件.日時;
const RANDOM_SEED = 撮る条件.乱数の種;
const MAX_HEIGHT = 撮る条件.高さの上限;
const DEFAULT_SETTINGS = { 反映の方法: '未記入', 撮る幅: [1280, 375], 隠す箇所: [] };
const EVIDENCE_DIR = ['e2e', 'reports', '作業の前後'];

// code は終了コード。2 は呼び出しの誤り、5 はそのほかの中止。
class Stop extends Error {
  constructor(reason, next, code = 5) { super(reason); this.next = next; this.code = code; }
}
// JSON のファイルが references/ の形のファイルに合わないときは止まる。
function checkShape(name, file, code = 5) {
  const r = runShape(path.join(SKILL_DIR, 'references', `${name}.schema.json`), file);
  if (r.code !== 0) throw new Stop(`${file} が形に合わない(${r.lines.join('、')})`, `${file} の外れの欄を直してから、もう一度実行する`, code);
}
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const posix = (p) => p.split(path.sep).join('/');
function readJson(file, what) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    judgeScreen('読み', { 呼び名: what, 道: String(file), 読めた: false });
  }
}
// 既にあるファイルは上書きしない(証跡を残すため、書き方を 'wx' にする)。
const writeNewJson = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' });

// SQL の決まりに材料を渡して、答えを返す。決まりの問題は、中止にする。NUL と片方だけのサロゲートは SQL を通すと変わるので、材料にない私用領域の字に替えて渡し、戻す。
function judgeBy(sql, name, facts) {
  const { 替える, 戻す } = 字を替える(facts);
  const sent = 替える(facts);
  const r = judgeSync({ rules: path.join(SKILL_DIR, 'scripts', sql), inputs: { [name]: { 中身: sent } } });
  const got = { 問題: r.問題, 答え: r.出す物?.答え ?? null };
  const { 問題: [p], 答え } = 戻す(got);
  if (p) throw new Stop(p.理由, p.直し方, p.終了);
  return 答え;
}

// 画面の状態、理由の文、中止、結果は 決まり/まとめ.sql/画面の判定.sql が決める。
const judgeScreen = (問, facts) => judgeBy('決まり/まとめ.sql/画面の判定.sql', '画面', { 問, ...facts });
// パスは、型まで同じときに同じとする。
const pathKey = (v) => JSON.stringify(v) ?? 'undefined';
const fixFacts = (fixes) => (fixes ?? []).map((f) => ({ パス: pathKey(f.パス), 件: f.修正.length }));

function loadSettings(repo) {
  const file = path.join(repo, 'e2e', 'info', '作業の前後の設定.json');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeNewJson(file, DEFAULT_SETTINGS);
  }
  const s = readJson(file, '作業の前後の設定');
  checkShape('作業の前後の設定', file);
  return { file, 反映の方法: String(s.反映の方法 ?? '未記入'), 撮る幅: [...new Set(s.撮る幅 ?? DEFAULT_SETTINGS.撮る幅)], 隠す箇所: s.隠す箇所 ?? [] };
}

async function loadTools() {
  const tools = process.env.RSC_TOOLS || path.join(SKILL_DIR, '.tools');
  const nm = path.join(tools, 'node_modules');
  judgeScreen('パッケージ', { 置き場: nm, pixelmatch: fs.existsSync(path.join(nm, 'pixelmatch')), pngjs: fs.existsSync(path.join(nm, 'pngjs')) });
  const req = createRequire(path.join(tools, 'loader.cjs'));
  const { PNG } = req('pngjs');
  const mod = await import(pathToFileURL(req.resolve('pixelmatch')).href);
  return { PNG, pixelmatch: mod.default || mod };
}

// 2 枚の PNG を画素で比べる。文字の縁のぼかしの違いは数えない。高さが違うときは、片方にしかない画素を違うところとする。
// overlay は、後の写真と同じ大きさで、違う画素だけに色を持つ透明な PNG。色を付ける画素がなければ null。
async function compareShots(beforeBuf, afterBuf) {
  const { PNG, pixelmatch } = await loadTools();
  const a = PNG.sync.read(beforeBuf);
  const b = PNG.sync.read(afterBuf);
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const crop = (img) => {
    const out = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) img.data.copy(out, y * width * 4, y * img.width * 4, (y * img.width + width) * 4);
    return out;
  };
  const diff = new PNG({ width, height });
  const count = pixelmatch(crop(a), crop(b), diff.data, width, height, { threshold: 0, includeAA: false, diffColor: [255, 0, 0], diffMask: true });
  const overlay = new PNG({ width: b.width, height: b.height });
  let colored = 0;
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      const outside = x >= width || y >= height;
      const d = outside ? 0 : (y * width + x) * 4;
      // diffMask では、違う画素は赤、縁のぼかしは黄、同じ画素は透明になる。赤だけを数える。
      if (outside || (diff.data[d] === 255 && diff.data[d + 1] === 0 && diff.data[d + 3] > 0)) {
        overlay.data.set([230, 0, 120, 150], (y * b.width + x) * 4);
        colored++;
      }
    }
  }
  const changed = judgeScreen('比べ', { 違う画素: count, 前: [a.width, a.height], 後: [b.width, b.height] });
  return { changed, overlay: colored ? PNG.sync.write(overlay) : null, beforeSize: [a.width, a.height], afterSize: [b.width, b.height] };
}

// ======== collect-parts
// 目的: 開いている画面の、見えている部品の名前、位置、大きさ、色、文字の大きさ、オンとオフの状態を集める関数を持つ。画面の中で実行する。
// 引数: なし(capture-screens.mjs が import して、文字列にして画面に渡す)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使うので、単独では実行しない)
// a は { masks: 隠す箇所のセレクタの配列, maxHeight: 写真の高さの上限 }。戻り値は、文書の順の部品の配列。
// 入力欄に入っている値は集めない。隠す箇所と、その中の部品も集めない。
// 文は 1000 字までで返す。呼び出す側が、ID とパスワードを伏せてから短くする。
// 画面に文字列で渡すので、この関数の外の値は使わない。
const collectParts = (a) => {
  const LIMIT = 3000;
  const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colors = new Map();
  // どの書き方の色も、1 つの点に塗って読み、#rrggbb にそろえる。透明は「なし」とする。
  const color = (c) => {
    if (!colors.has(c)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data;
      const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      colors.set(c, alpha === 0 ? 'なし' : alpha === 255 ? hex : `${hex}(不透明度 ${Math.round(alpha / 2.55)}%)`);
    }
    return colors.get(c);
  };
  const num = (v) => Math.round((parseFloat(v) || 0) * 10) / 10;
  const sides = (...v) => { const n = v.map(num); return n.every((x) => x === n[0]) ? String(n[0]) : n.join(' '); };
  // masks は、capture.e2e.ts が SELECTORS の事実から選んだ、正しいセレクタだけを持つ。
  const masked = (e) => a.masks.some((m) => e.matches(m));
  const out = [];
  const kindOf = (e, tag, role, own) => {
    if (/^h[1-6]$/.test(tag) || role === 'heading') return '見出し';
    if (tag === 'button' || role === 'button' || role === 'tab' || (tag === 'input' && ['button', 'submit', 'reset'].includes(e.type))) return 'ボタン';
    if (role === 'switch' || role === 'checkbox' || role === 'radio' || (tag === 'input' && ['checkbox', 'radio'].includes(e.type))) return '切り替え';
    if (['input', 'textarea', 'select'].includes(tag)) return '入力欄';
    if (tag === 'a' && e.hasAttribute('href')) return 'リンク';
    if (['img', 'svg', 'canvas', 'video', 'picture'].includes(tag)) return '画像';
    return own ? '文字' : '囲み';
  };
  const stateOf = (e, kind) => {
    const s = [];
    const checked = e.getAttribute('aria-checked') ?? (e.tagName === 'INPUT' && kind === '切り替え' ? String(e.checked) : null) ?? e.getAttribute('aria-pressed');
    if (checked !== null) s.push(checked === 'true' ? 'オン' : checked === 'mixed' ? '一部オン' : 'オフ');
    if (e.getAttribute('aria-expanded') !== null) s.push(e.getAttribute('aria-expanded') === 'true' ? '開いている' : '閉じている');
    if (e.getAttribute('aria-selected') === 'true' || (e.getAttribute('aria-current') ?? 'false') !== 'false') s.push('選択中');
    if (e.disabled || e.getAttribute('aria-disabled') === 'true') s.push('押せない');
    return s.join('、') || 'なし';
  };
  const walk = (e, path, parent) => {
    if (out.length >= LIMIT || masked(e)) return;
    const tag = e.localName;
    if (['script', 'style', 'noscript', 'template', 'br', 'option'].includes(tag)) return;
    const css = getComputedStyle(e);
    if (css.display === 'none' || Number(css.opacity) === 0) return;
    let here = parent;
    let leaf = tag === 'svg';
    const box = e.getBoundingClientRect();
    if (css.display !== 'contents' && css.visibility === 'visible' && box.width >= 1 && box.height >= 1) {
      const role = e.getAttribute('role');
      const own = cut([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' '), 1000);
      const kind = kindOf(e, tag, role, own !== '');
      const background = color(css.backgroundColor);
      const lined = ['Top', 'Right', 'Bottom', 'Left'].filter((s) => parseFloat(css[`border${s}Width`]) > 0 && css[`border${s}Style`] !== 'none' && color(css[`border${s}Color`]) !== 'なし');
      const boxed = background !== 'なし' || lined.length > 0 || css.boxShadow !== 'none' || css.backgroundImage !== 'none' || ['入力欄', '切り替え', '画像'].includes(kind);
      const whole = cut(e.innerText, 1000);
      // ボタンと、短い文だけのリンクは、中の文字ごと 1 つの部品にする。
      if (kind === 'ボタン' || (kind === 'リンク' && whole.length <= 40 && !e.querySelector('img,svg,picture'))) leaf = true;
      if (kind !== '囲み' || boxed) {
        let r = box;
        if (!boxed && kind !== 'ボタン') {
          // 地の色も枠もない文字は、行の幅いっぱいの箱でなく、文字がある所の大きさを使う。
          const range = document.createRange();
          range.selectNodeContents(e);
          const t = range.getBoundingClientRect();
          if (t.width >= 1 && t.height >= 1) r = t;
        }
        const x = r.left + scrollX;
        const y = r.top + scrollY;
        if (y < a.maxHeight && x < innerWidth && x + r.width > 0 && y + r.height > 0) {
          const label = e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || (tag === 'input' && kind === 'ボタン' ? e.value : '') || e.getAttribute('placeholder') || e.getAttribute('alt') || (kind === '入力欄' ? '' : whole) || e.getAttribute('title');
          const written = kind === 'ボタン' || leaf ? whole : own;
          here = out.length;
          out.push({
            種類: kind, 名前: cut(label, 1000), 道筋: path, 目印: e.id || e.getAttribute('data-testid') || null, 親: parent,
            箱: boxed || kind === 'ボタン', 場所: [r.left + scrollX, y, r.width, r.height].map((v) => Math.round(v * 10) / 10),
            値: {
              文字: tag === 'svg' ? '' : written,
              ...(written || kind === '入力欄' ? { 文字の大きさ: num(css.fontSize), 文字の太さ: css.fontWeight, 書体: cut(css.fontFamily, 80), 文字の色: color(css.color) } : {}),
              背景の色: background,
              角丸: sides(css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius),
              枠の線: lined.length ? `${sides(css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth)} ${color(css[`border${lined[0]}Color`])}` : 'なし',
              影: css.boxShadow === 'none' ? 'なし' : cut(css.boxShadow, 80),
              不透明度: num(css.opacity),
              内側の余白: sides(css.paddingTop, css.paddingRight, css.paddingBottom, css.paddingLeft),
              状態: stateOf(e, kind),
            },
          });
        }
      }
    }
    if (leaf) return;
    const nth = {};
    for (const c of e.children) { nth[c.localName] = (nth[c.localName] ?? 0) + 1; walk(c, `${path}>${c.localName}${nth[c.localName]}`, here); }
  };
  walk(document.body, 'body', null);
  return out;
};

// ======== capture-screens
// 目的: e2e/cases/ の下に一時のテストを置き、e2e/ の lib/run-e2e.mjs で流して画面の写真を撮り、一時のテストを消す。
// 引数: なし(record-screens.mjs が import して使う)
// 読むもの: assets/capture.e2e.ts、<アプリのリポジトリ>/e2e/ の準備
// 書くもの: <一時フォルダ>/job-<番号>.json と shots-<番号>/、<アプリのリポジトリ>/e2e/cases/rsc-<乱数>/(流したあとに消す)
// 終了コード: なし(import して使うので、単独では実行しない)
// 乱数は、決まった種から作る関数(mulberry32)に置き換えて、開くたびに同じ並びにする。
const INIT = `(() => { let s = ${RANDOM_SEED}; Math.random = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
const ANIMATION = `() => { for (const an of document.getAnimations()) { try { const t = an.effect && an.effect.getComputedTiming(); if (t && t.iterations === Infinity) an.cancel(); else an.finish(); } catch (e) {} } }`;
// 隠す箇所のセレクタごとに、ブラウザが正しいと読むかを返す。
const SELECTORS = `(a) => a.masks.map((m) => { try { document.documentElement.matches(m); return { セレクタ: m, 正: true }; } catch (e) { return { セレクタ: m, 正: false }; } })`;
// 開けたかを決める事実を返す。開けたかは 決まり/まとめ.sql/画面の判定.sql の「開けた」が決める。
// 正規表現は、末尾の / の除去に使う。
const OPEN = `async (a) => {
  await new Promise((r) => setTimeout(r, 300));
  const trim = (p) => decodeURI(p).replace(/\\/+$/, '') || '/';
  const want = new URL(a.url, location.origin);
  const w = trim(want.pathname), got = trim(location.pathname);
  const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const login = [...document.querySelectorAll('input[type=password]')].some((p) => seen(p) && p.autocomplete !== 'new-password' && p.form && p.form.querySelector('input[type=text],input[type=email],input:not([type])'));
  const heads = [document.title, ...[...document.querySelectorAll('h1,h2,[role=alert]')].filter(seen).map((e) => e.textContent)].join(' / ');
  return { 望み: w, 今: got, 欄: login, 字: heads };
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
async function capture(e2e, tmp, captures) {
  round++;
  const outDir = path.resolve(tmp, `shots-${round}`);
  fs.mkdirSync(outDir, { recursive: true });
  const jobFile = path.resolve(tmp, `job-${round}.json`);
  fs.writeFileSync(jobFile, JSON.stringify({ captures, outDir, fixedTime: FIXED_TIME, startHeight: 撮る条件.始めの高さ, maxHeight: MAX_HEIGHT, maxShots: 撮る条件.撮る回数, initScript: INIT, openScript: OPEN, selectorScript: SELECTORS, judgeModule: import.meta.url, settleScript: SETTLE, animationScript: ANIMATION, environmentScript: ENVIRONMENT, partsScript: String(collectParts) }));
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

// ======== compare-parts
// 目的: 作業の前と後の部品の一覧を比べて、変わった部品(その部品だけが動いた位置の変更を含む)、消えた部品、増えた部品の一覧と、位置か大きさだけがつられて変わった部品の一覧を作る。
// 引数: なし(record-screens.mjs が import して使う)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし(import して使うので、単独では実行しない)
const label = (p) => (p.名前 ? `${p.種類}「${p.名前}」` : p.種類);

// 組の作り方と、部品の分け方と、まとめ方は 決まり/まとめ.sql/部品の比べ.sql が決める。
function judgeParts(before, after) {
  const material = (p) => ({
    種類: String(p.種類), 名前あり: Boolean(p.名前), 名前: String(p.名前), 道筋: String(p.道筋), 目印: p.目印 ? String(p.目印) : null, 親: p.親, 箱: Boolean(p.箱),
    場所: p.場所, 丸め: [2, 3].map((n) => String(Math.round(p.場所[n]))), 丸位置: [0, 1].map((n) => String(Math.round(p.場所[n]))), 値: Object.entries(p.値).map(([k, v]) => [k, typeof v, String(v)]),
  });
  return judgeBy('決まり/まとめ.sql/部品の比べ.sql', '部品', { 前: before.map(material), 後: after.map(material) });
}

// 前の部品の番号から、後の部品の番号を引く表を作る。
const pairParts = (before, after) => new Map(judgeParts(before, after).組);

function compareParts(before, after) {
  const r = judgeParts(before, after);
  const 一覧 = r.一覧.map((g, n) => {
    const [i, j] = g.場所[0];
    return {
      番号: n + 1, 種類: g.種類, 部品: label(j === null ? before[i] : after[j]), 変更: g.変更.map(([項目, 前, 後]) => ({ 項目, 前, 後 })),
      場所: g.場所.map(([i, j]) => ({ 前: i === null ? null : before[i].場所, 後: j === null ? null : after[j].場所 })),
    };
  });
  return { 一覧, つられて変わった部品: r.つられ.map((j) => label(after[j])) };
}

// ======== record-screens
// 目的: 依頼の JSON に従って、作業の前の写真と記録を残すか、作業の後の写真を撮って前と比べ、結果.json とレポートを書き、呼び出す側が読む行を出す。
// 引数: --request "<依頼の JSON のパス>" --tmp "<一時フォルダ>" [--repo "<依頼にアプリのリポジトリも証跡のフォルダもないときに使うリポジトリ>"]
// 読むもの: 依頼の JSON、<アプリのリポジトリ>/e2e/ の準備、証跡のフォルダの前の記録.json と前の写真/ と前の部品/、references/ の形のファイル
// 書くもの: <アプリのリポジトリ>/e2e/reports/作業の前後/<日時>/、同じ 作業の前後/.gitignore(フォルダを初めて作るときだけ)、<一時フォルダ>/出力.json、e2e/info/作業の前後の設定.json(ないときだけ)
// 終了コード: 0 は書いた。2 は呼び出しの誤り(引数か依頼の JSON の形)。127 は前提ツール(pixelmatch と pngjs)がない(本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く)。5 はそのほかの中止。0 のほかは、理由とユーザーが次にすることを標準エラーに出す
const isText = (v) => typeof v === 'string' && v.trim() !== '';
// 依頼の値の合否は 決まり/まとめ.sql/依頼の確かめ.sql が決める。
function checkRequest(r) {
  const [p] = judgeSync({ rules: path.join(SKILL_DIR, 'scripts', '決まり/まとめ.sql/依頼の確かめ.sql'), inputs: { 依頼: { 中身: r }, 区切り: { 値: path.sep } } }).問題;
  if (p) throw new Stop(p.理由, p.直し方, p.終了);
  return r;
}

// e2e/ の仕組みがあるかは 決まり/まとめ.sql/仕組みの確かめ.sql が決める。
function needKit(repo) {
  const [p] = judgeSync({ rules: path.join(SKILL_DIR, 'scripts', '決まり/まとめ.sql/仕組みの確かめ.sql'), inputs: { e2e: { 値: path.join(repo, 'e2e') } } }).問題;
  if (p) throw new Stop(p.理由, p.直し方, p.終了);
  return path.join(repo, 'e2e');
}

// e2e/lib/users.mjs の利用者の名前と役割だけを読む。ID とパスワードは読み出さない。
async function loadUsers(e2e) {
  const file = path.join(e2e, 'lib', 'users.mjs');
  if (!fs.existsSync(file)) return [];
  try {
    const m = await import(pathToFileURL(file).href);
    return (m.loginUsers ?? m.users ?? []).map((u) => ({ name: u.name, role: u.role }));
  } catch (e) {
    judgeScreen('利用者の部品', { 道: file, 読み込めた: false });
  }
}

function candidatesFor(screen, users) {
  if (screen.利用者の候補?.length) {
    const names = screen.利用者の候補.flatMap((c) => {
      const hit = users.filter((u) => u.name === c || u.role === c);
      return hit.length ? hit.map((u) => u.name) : [];
    });
    return [...new Set(names)];
  }
  return users.length ? users.map((u) => u.name) : ['なし'];
}

// 画面の識別は、パスから作る。番号は、前の記録の並びの通し番号。
const screenId = (p) => `screen-${sha256(p).slice(0, 12)}`;
const screenNo = (i) => `画面${String(i + 1).padStart(2, '0')}`;
const REPEATS = [1, 2];
// 画面ごとの利用者の候補を順に試し、開けた利用者の写真を返す。各幅を 2 回開いて撮り、2 枚が違う幅は「安定しない」にする。
async function shoot(e2e, tmp, screens, widths, masks, seen) {
  const reasons = judgeScreen('初めの理由', { 候補の数: screens.map((s) => s.candidates.length) });
  const results = reasons.map((reason) => ({ user: null, reason, widths: null }));
  for (let k = 0; screens.some((s, i) => !results[i].widths && s.candidates[k] !== undefined); k++) {
    const byUser = new Map();
    screens.forEach((s, i) => {
      if (results[i].widths || s.candidates[k] === undefined) return;
      const user = s.candidates[k];
      if (!byUser.has(user)) byUser.set(user, []);
      byUser.get(user).push(i);
    });
    for (const [user, indexes] of byUser) {
      const captures = indexes.flatMap((i) => widths.flatMap((width) => REPEATS.map((n) => ({
        id: `s${i}-w${width}-${n}`, url: screens[i].パス, width, user, masks: masks.filter((m) => m.パス === screens[i].パス).map((m) => m.セレクタ),
      }))));
      const got = await capture(e2e, tmp, captures);
      for (const i of indexes) {
        const perWidth = [];
        let closed = null;
        for (const width of widths) {
          const [a, b] = REPEATS.map((n) => got.get(`s${i}-w${width}-${n}`));
          const opened = judgeScreen('開き', {
            利用者: String(user),
            回: [a, b].map((r) => ({ 結果なし: Boolean(r.missing), 開けた: Boolean(r.ok), 閉じた理由: r.closed || null, 誤り: String(r.error), 安定: Boolean(r.stable), ハッシュ: r.sha256 ?? null })),
          });
          if (opened.動いた) seen.ran = true;
          if (opened.理由 !== null) {
            closed = opened.理由;
            break;
          }
          let stable = [a, b][opened.安定の回].stable;
          if (opened.比べる) stable = judgeScreen('幅の安定', { 変わった: (await compareShots(fs.readFileSync(a.file), fs.readFileSync(b.file))).changed });
          perWidth.push({ width, stable, file: a.file, sha256: a.sha256, environment: a.environment, parts: a.parts ?? null });
        }
        if (closed) results[i].reason = closed;
        else results[i] = { user, reason: null, widths: perWidth };
      }
    }
  }
  return results;
}

// 画面の { 状態, 理由 }。
const judgeShot = (r) => judgeScreen('状態', { 幅ごと: r.widths?.map((w) => ({ 幅: String(w.width), 安定: Boolean(w.stable) })) ?? null, 理由: r.reason });
const pad = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
// 中止にするかを 決まり/まとめ.sql/画面の判定.sql が決める。画面 を渡すと、1 つも開けないときも中止にする。
const launched = (seen, screens) => judgeScreen('起動', { 動いた: Boolean(seen.ran), ...(screens && { 画面: screens }) });

async function before(req, tmp) {
  const repo = path.resolve(req.アプリのリポジトリ);
  const e2e = needKit(repo);
  const settings = loadSettings(repo);
  const users = await loadUsers(e2e);
  const screens = req.画面.map((s) => ({ ...s, 名前: isText(s.名前) ? s.名前 : s.パス, candidates: candidatesFor(s, users) }));
  const seen = { ran: false };
  const shots = await shoot(e2e, tmp, screens, settings.撮る幅, settings.隠す箇所, seen);
  launched(seen, screens.map((s, i) => ({ パス: String(s.パス), 理由: String(shots[i].reason), 開けた: Boolean(shots[i].widths) })));
  const base = path.join(repo, ...EVIDENCE_DIR);
  if (!fs.existsSync(base)) {
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, '.gitignore'), '*\n', { flag: 'wx' });
  }
  const now = new Date();
  let dir = path.join(base, stamp(now));
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(base, `${stamp(now)}-${n}`);
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(dir, '前の写真'));
  fs.mkdirSync(path.join(dir, '前の部品'));
  const environment = shots.find((r) => r.widths).widths[0].environment;
  const record = {
    撮った日時: local(now),
    画面: screens.map((s, i) => ({
      識別: screenId(s.パス), 番号: screenNo(i), パス: s.パス, 名前: s.名前, 利用者: shots[i].user, ...judgeShot(shots[i]),
      写真: settings.撮る幅.map((width) => {
        const w = shots[i].widths?.find((x) => x.width === width);
        if (!w) return { 幅: width, ファイル: null, sha256: null, 安定: false };
        const file = `前の写真/画面${pad(i + 1)}-${width}.png`;
        fs.copyFileSync(w.file, path.join(dir, file), fs.constants.COPYFILE_EXCL);
        const parts = `前の部品/画面${pad(i + 1)}-${width}.json`;
        writeNewJson(path.join(dir, parts), w.parts ?? []);
        return { 幅: width, ファイル: file, sha256: w.sha256, 安定: w.stable, 部品: parts };
      }),
      利用者の候補: s.利用者の候補 ?? null,
    })),
    幅: settings.撮る幅,
    隠す箇所: settings.隠す箇所,
    環境: environment,
  };
  writeNewJson(path.join(dir, '前の記録.json'), record);
  checkShape('前の記録', path.join(dir, '前の記録.json'));
  const lines = [`証跡のフォルダ: ${dir}`,
    ...record.画面.map((s) => `画面: ${s.名前}(${s.パス}) ${s.状態}、利用者 ${s.利用者 ?? '決まらない'}${s.理由 ? `、理由: ${s.理由}` : ''}`),
    `反映の方法: ${settings.反映の方法}`];
  return { lines, out: { アプリのリポジトリ: posix(repo), 証跡のフォルダ: posix(dir), 後のフォルダ: null } };
}

function newestEvidence(repo) {
  const base = path.join(repo, ...EVIDENCE_DIR);
  const found = fs.existsSync(base) ? fs.readdirSync(base).map((n) => path.join(base, n))
    .filter((d) => fs.existsSync(path.join(d, '前の記録.json'))) : [];
  judgeScreen('前の証跡', { 置き場: base, 件: found.length });
  // 記録を書いた時刻の新しい順で、いちばん新しい証跡を選ぶ。
  return found.sort((a, b) => fs.statSync(path.join(a, '前の記録.json')).mtimeMs - fs.statSync(path.join(b, '前の記録.json')).mtimeMs).at(-1);
}

// 幅 1 つ分の理由と結果は 決まり/まとめ.sql/幅の比べ.sql が決める。字は JSON の字の中身の書き方で渡し、戻った理由を同じ書き方から読む(NUL と片方だけのサロゲートを変えないため)。
const esc = (v) => JSON.stringify(String(v)).slice(1, -1);
const envText = (env) => Object.fromEntries(['platform', 'browserVersion', 'devicePixelRatio', 'locale', 'timezone'].map((k) => [k, JSON.stringify(env[k])]));
function judgeWidth(facts) {
  const { 答え } = judgeSync({ rules: path.join(SKILL_DIR, 'scripts', '決まり/まとめ.sql/幅の比べ.sql'), inputs: { 幅: { 中身: facts } } }).出す物;
  return { 結果: 答え.結果, 理由: 答え.理由 === null ? null : JSON.parse(`"${答え.理由}"`) };
}

const screenResult = (widths) => judgeScreen('結果', { 幅ごと: widths.map((w) => w.結果) });
// 撮った画面のどれにも当たらない修正を、画面のパスごとにまとめる。パスの決まらない修正は、パスを null にする。
function unplaced(screens, fixes, loose) {
  const r = judgeScreen('当たらない', { 画面: screens.map((s) => ({ パス: pathKey(s.パス) })), 修正: fixFacts(fixes), 決まらない: Boolean(loose?.length) });
  const out = r.残す.map((n) => ({ パス: fixes[n].パス, 修正: fixes[n].修正 }));
  return r.決まらない ? [...out, { パス: null, 修正: loose }] : out;
}
const suspicion = (screens, fixes, loose) => judgeScreen('疑い', {
  画面: screens.map((s) => ({ パス: pathKey(s.パス), 結果: s.結果 })), 修正: fixFacts(fixes), 指定あり: Boolean(fixes || loose), 決まらない: Boolean(loose?.length),
});

async function after(req, tmp, repoHint) {
  const given = req.証跡のフォルダ ? path.resolve(req.証跡のフォルダ) : newestEvidence(path.resolve(req.アプリのリポジトリ ?? repoHint ?? process.cwd()));
  const record = readJson(path.join(given, '前の記録.json'), '前の記録');
  checkShape('前の記録', path.join(given, '前の記録.json'));
  // 証跡のフォルダは <リポジトリ>/e2e/reports/作業の前後/<日時> なので、4 つ上がアプリのリポジトリ。
  const repo = path.resolve(given, '..', '..', '..', '..');
  const e2e = needKit(repo);
  const settings = loadSettings(repo);
  const users = await loadUsers(e2e);
  const screens = record.画面.map((s) => ({
    ...s,
    candidates: s.利用者 ? [s.利用者] : candidatesFor({ 利用者の候補: s.利用者の候補 ?? undefined }, users),
  }));
  const seen = { ran: false };
  const shots = await shoot(e2e, tmp, screens, record.幅, record.隠す箇所, seen);
  launched(seen);
  // 前からある「後-<番号>」の次の番号を使う。
  const numbers = fs.readdirSync(given).map((n) => Number(/^後-(\d+)$/.exec(n)?.[1] ?? 0));
  const name = `後-${Math.max(0, ...numbers) + 1}`;
  const dir = path.join(given, name);
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(dir, '後の写真'));
  fs.mkdirSync(path.join(dir, '違う所'));
  fs.mkdirSync(path.join(dir, '後の部品'));
  const out = [];
  for (const [i, s] of screens.entries()) {
    const widths = [];
    for (const [j, width] of record.幅.entries()) {
      const prev = s.写真[j];
      const now = shots[i].widths?.find((x) => x.width === width);
      const item = { 幅: width, 結果: '比べられない', 理由: null, 前の写真: null, 後の写真: null, 違う所: null, 変更点: null };
      const prevFile = prev.ファイル ? path.join(given, prev.ファイル) : null;
      // 前の写真は、作業の前に開けた画面で、ファイルがあるときだけ読む。
      const found = s.状態 !== '開けない' && prevFile !== null && fs.existsSync(prevFile);
      const front = { 状態: s.状態, 理由: esc(s.理由), 写真がある: found, 今のハッシュ: null, 記録のハッシュ: esc(prev.sha256), 安定: Boolean(prev.安定) };
      if (found) {
        item.前の写真 = prev.ファイル;
        front.今のハッシュ = sha256(fs.readFileSync(prevFile));
      }
      let back = null;
      if (now) {
        const file = `${name}/後の写真/画面${pad(i + 1)}-${width}.png`;
        fs.copyFileSync(now.file, path.join(given, file), fs.constants.COPYFILE_EXCL);
        item.後の写真 = file;
        writeNewJson(path.join(dir, '後の部品', `画面${pad(i + 1)}-${width}.json`), now.parts ?? []);
        back = { 安定: Boolean(now.stable), 前の環境: envText(record.環境), 後の環境: envText(now.environment) };
      }
      item.理由 = judgeWidth({ 前: front, 後: back, 開けない理由: esc(shots[i].reason) }).理由;
      if (item.理由 === null) {
        const r = await compareShots(fs.readFileSync(prevFile), fs.readFileSync(now.file));
        Object.assign(item, judgeWidth({ 比べ: { 変わった: r.changed, 前の高さ: r.beforeSize[1], 後の高さ: r.afterSize[1] } }));
        if (r.changed && r.overlay) {
          item.違う所 = `${name}/違う所/画面${pad(i + 1)}-${width}.png`;
          fs.writeFileSync(path.join(given, item.違う所), r.overlay, { flag: 'wx' });
        }
        // 部品の記録がない古い証跡では、変更点を出さない。
        const parts = prev.部品 ? path.join(given, prev.部品) : null;
        if (r.changed && parts && fs.existsSync(parts)) item.変更点 = compareParts(readJson(parts, '前の部品'), now.parts ?? []);
      }
      widths.push(item);
    }
    const fixes = req.修正の一覧 || req.画面が決まらない修正 ? (req.修正の一覧 ?? []).filter((m) => m.パス === s.パス).flatMap((m) => m.修正) : null;
    out.push({ 識別: s.識別, 番号: s.番号, パス: s.パス, 名前: s.名前, 利用者: s.利用者 ?? shots[i].user, 結果: screenResult(widths), 後の状態: judgeShot(shots[i]).状態, 修正: fixes, 幅ごと: widths });
  }
  const result = { 前の日時: record.撮った日時, 後の日時: local(new Date()), 反映されていない疑い: suspicion(out, req.修正の一覧, req.画面が決まらない修正), 画面: out };
  const rest = unplaced(out, req.修正の一覧, req.画面が決まらない修正);
  if (rest.length) result.撮った画面にない修正 = rest;
  writeNewJson(path.join(dir, '結果.json'), result);
  checkShape('結果', path.join(dir, '結果.json'));
  const report = path.join(dir, '作業の前後のレポート.html');
  fs.writeFileSync(report, build(fileURLToPath(new URL('../assets/レポート.json', import.meta.url)), result, { base: given }), { flag: 'wx' });
  const lines = [`レポート: ${report}`, `結果: ${path.join(dir, '結果.json')}`,
    ...out.map((s) => {
      const why = [...new Set(s.幅ごと.filter((w) => w.理由).map((w) => `幅 ${w.幅}: ${w.理由}`))];
      return `画面: ${s.名前}(${s.パス}) ${s.結果}${why.length ? `、理由: ${why.join(' / ')}` : ''}`;
    })];
  if (result.反映されていない疑い) lines.push('反映されていない疑い: 直しが画面に反映されていない疑いがある(変わった画面が 1 つもない)');
  return { lines, out: { アプリのリポジトリ: posix(repo), 証跡のフォルダ: posix(given), 後のフォルダ: posix(dir) } };
}

async function record(requestFile, tmp, repoHint) {
  const given = readJson(requestFile, '依頼の JSON');
  await loadTools();
  checkShape('依頼', requestFile, 2);
  // 作業の前の依頼がアプリのリポジトリを持たないときは、--repo のフォルダを使う。
  if (given.動作 === '前' && !given.アプリのリポジトリ && repoHint) given.アプリのリポジトリ = path.resolve(repoHint);
  const req = checkRequest(given);
  return req.動作 === '前' ? before(req, tmp) : after(req, tmp, repoHint);
}

// ======== make-sample
// 目的: 架空の結果と写真から、レポートの見本を書く。
// 引数: "<見本のフォルダ>"
// 読むもの: ../共通/assets/skill-output.css、../共通/assets/skill-output-theme.js、assets/report.css、assets/report.js、.tools の pngjs
// 書くもの: <見本のフォルダ>/作業の前後のレポート.html、環境変数 TMPDIR の下の一時フォルダ rsc-sample-(終わる前に消す)
// 終了コード: 0 は書いた。2 は引数の誤り。127 はパッケージがない(step 1-2 で、入れてよいかを聞いて入れ、同じコマンドを実行し直す)
async function makeSample() {

const out = process.argv[2];
if (!out) { console.error(止まる文('引数の見本のフォルダがない', 'node 画面の記録.mjs make-sample "<見本のフォルダ>" の形で実行する')); process.exit(2); }
const { PNG } = await loadTools().catch((e) => { console.error(止まる文(e.message, e.next)); process.exit(e.code === 127 ? 127 : 2); });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-sample-'));
const draw = (name, width, bar, long) => {
  const png = new PNG({ width, height: 420 });
  for (let y = 0; y < 420; y++) for (let x = 0; x < width; x++) {
    const head = y < 48;
    const button = y >= 80 && y < 120 && x >= width - 24 - long && x < width - 24;
    const row = y > 150 && y % 40 < 2;
    png.data.set([...(head ? [31, 35, 40] : button ? bar : row ? [227, 230, 234] : [255, 255, 255]), 255], (y * width + x) * 4);
  }
  fs.writeFileSync(path.join(tmp, name), PNG.sync.write(png));
  return name;
};
const widths = [1280, 375].map((width) => ({ 幅: width, 結果: '変わった', 理由: null, 前の写真: draw(`a${width}.png`, width, [91, 100, 112], 96), 後の写真: draw(`b${width}.png`, width, [31, 78, 140], 160), 違う所: null,
  変更点: { 一覧: [{ 番号: 1, 種類: '変わった', 部品: 'ボタン「検索」', 変更: [{ 項目: '幅', 前: '96', 後: '160' }, { 項目: '背景の色', 前: '#5b6470', 後: '#1f4e8c' }], 場所: [{ 前: [width - 120, 80, 96, 40], 後: [width - 184, 80, 160, 40] }] }], つられて変わった部品: [] } }));
// 変わった画面のほかに、変わらない画面と比べられない画面を持たせ、レポートの 3 つの区分を見本だけで見分けられるようにする
const same = [1280, 375].map((width) => ({ 幅: width, 結果: '変わらない', 理由: null, 前の写真: draw(`c${width}.png`, width, [31, 78, 140], 160), 後の写真: draw(`d${width}.png`, width, [31, 78, 140], 160), 違う所: null, 変更点: null }));
const failed = [1280, 375].map((width) => ({ 幅: width, 結果: '比べられない', 理由: '作業の前は開けなかった(HTTP 403)', 前の写真: null, 後の写真: draw(`e${width}.png`, width, [31, 78, 140], 160), 違う所: null, 変更点: null }));
const result = {
  前の日時: '2026/01/15 10:01', 後の日時: '2026/01/15 11:20', 反映されていない疑い: false,
  画面: [{ 識別: 'screen-000000000001', 番号: '画面01', パス: '/orders', 名前: '注文の一覧', 利用者: 'staff', 結果: '変わった', 後の状態: '撮れた', 修正: [{ 番号: 1, 文: '検索ボタンを、決まりの青と幅にそろえた', ファイル: ['src/orders/search.css'] }], 幅ごと: widths },
    { 識別: 'screen-000000000002', 番号: '画面02', パス: '/sales', 名前: '売上の集計', 利用者: 'staff', 結果: '比べられない', 後の状態: '撮れた', 修正: [], 幅ごと: failed },
    { 識別: 'screen-000000000003', 番号: '画面03', パス: '/members', 名前: '会員の一覧', 利用者: 'staff', 結果: '変わらない', 後の状態: '撮れた', 修正: [], 幅ごと: same }],
  撮った画面にない修正: [{ パス: null, 修正: [{ 番号: 2, 文: '共通の見出しの色を直した', ファイル: ['src/components/heading.css'] }] }],
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '作業の前後のレポート.html'), build(fileURLToPath(new URL('../assets/レポート.json', import.meta.url)), result, { base: tmp }));
fs.rmSync(tmp, { recursive: true, force: true });
}

export { SKILL_DIR, FIXED_TIME, RANDOM_SEED, MAX_HEIGHT, DEFAULT_SETTINGS, EVIDENCE_DIR, Stop, checkShape, sha256, posix, readJson, writeNewJson, loadSettings, loadTools, compareShots, collectParts, capture, judgeScreen, pairParts,compareParts, checkRequest, candidatesFor, screenResult, unplaced, suspicion, record };

// ======== 動作の名前(第 1 引数)ごとに、もとの 1 本の働きを呼ぶ。動作の名前を除いた引数を、各部が process.argv から読む
const 動作 = {
  'record-screens': async () => {
  const get = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
  try {
    const request = get('--request');
    const tmp = get('--tmp');
    if (!request || !tmp) throw new Stop('引数 --request か --tmp がない', 'node 画面の記録.mjs record-screens --request "<依頼の JSON>" --tmp "<一時フォルダ>" の形で実行する', 2);
    const { lines, out } = await record(path.resolve(request), path.resolve(tmp), get('--repo'));
    const outFile = path.join(path.resolve(tmp), '出力.json');
    fs.writeFileSync(outFile, JSON.stringify({ ...out, 表示の行: lines }));
    checkShape('出力', outFile);
    console.log(lines.join('\n'));
  } catch (e) {
    console.error(止まる文(e instanceof Stop ? e.message : `想定していない失敗(${String(e.message).split('\n')[0]})`, e.next ?? 'e2e/ の準備と、証跡のフォルダに書けるかを確かめてから、もう一度実行する'));
    process.exit(e.code === 2 || e.code === 127 ? e.code : 5);
  }
  },
  'make-sample': () => makeSample(),
};
if (直接か(import.meta.url)) {
  動作を選ぶ(動作);
}
