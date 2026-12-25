#!/usr/bin/env node
// 目的: ほかのスクリプトが import して使う共通の部品。固定の値、中止、JSON の読み書き、設定のファイル、写真の比べを持つ。
// 引数: なし(import して使う)
// 読むもの: <このファイルの親の親>/.tools/node_modules の pixelmatch と pngjs(環境変数 RSC_TOOLS があるときは、そのフォルダの node_modules)、<アプリのリポジトリ>/e2e/info/作業の前後の設定.json、references/ の形のファイル
// 書くもの: <アプリのリポジトリ>/e2e/info/作業の前後の設定.json(ないときだけ)
// 終了コード: なし(import して使うので、単独では実行しない)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { run as runShape } from './check-shape.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SKILL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIXED_TIME = '2026-01-15T00:00:00Z';
export const RANDOM_SEED = 20260115;
export const MAX_HEIGHT = 4000;
export const DEFAULT_SETTINGS = { 反映の方法: '未記入', 撮る幅: [1280, 375], 隠す箇所: [] };
export const EVIDENCE_DIR = ['e2e', 'reports', '作業の前後'];

// code は終了コード。2 は呼び出しの誤り、5 はそのほかの中止。
export class Stop extends Error {
  constructor(reason, next, code = 5) { super(reason); this.next = next; this.code = code; }
}
// JSON のファイルが references/ の形のファイルに合わないときは止まる。
export function checkShape(name, file, code = 5) {
  const r = runShape(path.join(SKILL_DIR, 'references', `${name}.schema.json`), file);
  if (r.code !== 0) throw new Stop(`${file} が形に合わない(${r.lines.join('、')})`, `${file} の外れの欄を直してから、もう一度実行する`, code);
}
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const posix = (p) => p.split(path.sep).join('/');
export function readJson(file, what) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    throw new Stop(`${what}(${file})を読めない`, `${file} があり、JSON として正しいかを確かめてから、もう一度実行する`);
  }
}
// 既にあるファイルは上書きしない(証跡を残すため、書き方を 'wx' にする)。
export const writeNewJson = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' });

export function loadSettings(repo) {
  const file = path.join(repo, 'e2e', 'info', '作業の前後の設定.json');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeNewJson(file, DEFAULT_SETTINGS);
  }
  const s = readJson(file, '作業の前後の設定');
  checkShape('作業の前後の設定', file);
  const widths = s.撮る幅 ?? DEFAULT_SETTINGS.撮る幅;
  const masks = s.隠す箇所 ?? [];
  const ok = Array.isArray(widths) && widths.length > 0 && widths.every((w) => Number.isInteger(w) && w >= 200 && w <= 4000)
    && Array.isArray(masks) && masks.every((m) => m && typeof m.パス === 'string' && typeof m.セレクタ === 'string');
  if (!ok) throw new Stop(`${file} の形が違う(撮る幅は 200 から 4000 の整数の配列、隠す箇所は {"パス","セレクタ"} の配列)`, `${file} を直してから、もう一度実行する`);
  return { file, 反映の方法: String(s.反映の方法 ?? '未記入'), 撮る幅: [...new Set(widths)], 隠す箇所: masks };
}

export async function loadTools() {
  const tools = process.env.RSC_TOOLS || path.join(SKILL_DIR, '.tools');
  const nm = path.join(tools, 'node_modules');
  if (!fs.existsSync(path.join(nm, 'pixelmatch')) || !fs.existsSync(path.join(nm, 'pngjs'))) {
    throw new Stop(`${nm} に pixelmatch と pngjs がない`, 'スキルの前提ツールのインストールを行ってから、もう一度実行する');
  }
  const req = createRequire(path.join(tools, 'loader.cjs'));
  const { PNG } = req('pngjs');
  const mod = await import(pathToFileURL(req.resolve('pixelmatch')).href);
  return { PNG, pixelmatch: mod.default || mod };
}

// 2 枚の PNG を画素で比べる。文字の縁のぼかしの違いは数えない。高さが違うときは、片方にしかない画素を違う所とする。
// overlay は、後の写真と同じ大きさで、違う画素だけに色を持つ透明な PNG。色を付ける画素がなければ null。
export async function compareShots(beforeBuf, afterBuf) {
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
  const sizeChanged = a.width !== b.width || a.height !== b.height;
  return { changed: count > 0 || sizeChanged, overlay: colored ? PNG.sync.write(overlay) : null, beforeSize: [a.width, a.height], afterSize: [b.width, b.height] };
}
