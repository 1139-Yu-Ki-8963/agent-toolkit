#!/usr/bin/env node
// 目的: ほかのスクリプトが import して使う共通の部品。画面の名前、識別、SHA-256、JSON の読み書き、PNG の比べ、中止の表示、形の確かめを持つ。
// 引数: なし(import して使う)
// 読むもの: <このファイルの親の親>/.tools/node_modules の pixelmatch と pngjs(環境変数 VRT_TOOLS があるときは、そのフォルダの node_modules)
// 書くもの: なし
// 終了コード: なし(import して使うので、単独では実行しない。直接実行したときは 0 で終わる)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run as runShape } from './check-shape.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SKILL_DIR = path.join(HERE, '..');

// 比べ方。Playwright の toHaveScreenshot の既定(threshold 0.2、違ってよい画素数 0)に合わせる。
export const COMPARE = { threshold: 0.2, maxDiffPixels: 0 };
// 時刻を固定する日時。画面が現在の時刻を描いても、毎回同じ写真になるため。
export const FIXED_TIME = '2026-01-15T00:00:00Z';
// 乱数の種。画面が乱数を描いても、毎回同じ写真になるため。
export const RANDOM_SEED = 20260115;
// ページ全体の写真の高さの上限。これを超えるページは、先頭だけを比べる。
export const MAX_HEIGHT = 4000;
export const DEFAULT_WIDTHS = [1280, 375];
export const DEFAULT_SCHEMES = ['light'];
export const SCHEMES = ['light', 'dark'];
export const MODES = ['比べる', '基準を作る', '基準を作り直す'];
export const STATUS = { same: '同じ', diff: '差あり', size: '大きさが違う', none: '基準なし', unstable: '安定しない', env: '環境が違う', failed: '撮れない', mismatch: '基準が承認と違う' };

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// 画面の名前。URL の文字を残した短い語に、URL の SHA-256 の先頭 6 字を付ける(別の URL が同じ名前にならないため)。
export function screenId(url) {
  const slug = url.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'root';
  return `${slug}-${sha256(url).slice(0, 6)}`;
}
export const conditionName = (width, scheme) => `${width}px-${scheme}`;
export const captureId = (url, width, scheme) => `${screenId(url)}-${conditionName(width, scheme)}`;
// 識別。URL、幅、配色を決まった形にそろえた文字列の SHA-256。同じ条件なら何度作っても同じになる。
export const identityOf = (url, width, scheme) => sha256(`${url}\n${width}\n${scheme}`);
export const numberOf = (prefix, n) => `${prefix}${String(n).padStart(3, '0')}`;

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
export function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}
export const posix = (p) => p.split(path.sep).join('/');

// 中止の表示を標準エラーに出して終わる。終了コードは呼び出し側が決める。
export function die(code, reason, next) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
}

// 形のファイル(references/ の <形の名前>.schema.json)で JSON を確かめる。外れの行の配列を返す。0 件なら合う。
export function shapeLines(schemaName, jsonFile) {
  const r = runShape(path.join(SKILL_DIR, 'references', `${schemaName}.schema.json`), jsonFile);
  return r.code === 0 ? [] : r.lines;
}

// JSON を、形のファイルで確かめてから読む。外れたときは、理由とユーザーが次にすることを標準エラーに出して、終了コード 2 で終わる(読む直前の確かめ)。
export function readChecked(schemaName, file) {
  const bad = shapeLines(schemaName, file);
  if (bad.length) die(2, `${path.basename(file)} が形(${schemaName})に合わない(${bad[0]})`, `${path.basename(file)} を書いた手順をやり直す`);
  return readJson(file);
}

// pixelmatch と pngjs を .tools から読む。ないときは、理由とユーザーが次にすることを持つ Error を投げる。
export async function loadTools() {
  const tools = process.env.VRT_TOOLS || path.join(SKILL_DIR, '.tools');
  const nm = path.join(tools, 'node_modules');
  if (!fs.existsSync(nm)) throw new Error(`理由: ${nm} がない(pixelmatch と pngjs を入れていない)。ユーザーが次にすること: スキルの前提ツールのインストールを行う`);
  const req = createRequire(path.join(tools, 'loader.cjs'));
  const pick = (m) => (m && m.default) || m;
  const { PNG } = req('pngjs');
  const pixelmatch = pick(await import(pathToFileURL(req.resolve('pixelmatch')).href));
  return { PNG, pixelmatch };
}

// 2 枚の PNG(Buffer)を比べる。戻り値: status(同じ、差あり、大きさが違う)、diffPixels、diffRatio、基準と今の大きさ、差の画像(差のあるときだけ)、差のある画素を囲む箱。
export async function comparePng(baseBuf, curBuf) {
  const { PNG, pixelmatch } = await loadTools();
  const a = PNG.sync.read(baseBuf);
  const b = PNG.sync.read(curBuf);
  const sizes = { baseWidth: a.width, baseHeight: a.height, curWidth: b.width, curHeight: b.height };
  if (a.width !== b.width || a.height !== b.height) return { status: STATUS.size, diffPixels: 0, diffRatio: 0, ...sizes, diffPng: null, box: null };
  const out = new PNG({ width: a.width, height: a.height });
  // includeAA を false にして、文字の縁のぼかしの違いを数えない(Playwright と同じ)。
  const diffPixels = pixelmatch(a.data, b.data, out.data, a.width, a.height, { threshold: COMPARE.threshold, includeAA: false });
  const diffRatio = diffPixels / (a.width * a.height);
  if (diffPixels <= COMPARE.maxDiffPixels) return { status: STATUS.same, diffPixels, diffRatio, ...sizes, diffPng: null, box: null };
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
export async function makePng(width, height, background, cells = []) {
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
