#!/usr/bin/env node
// 目的: 撮った写真を、基準の画像と pixelmatch で比べ(基準を作るときは、2 回開いて撮った写真が同じかを比べ)、撮影の計画の写真ごとの状態、差の画像、今の写真を、比べた結果 結果.json に書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/plan.json、<一時フォルダ>/shots.json、<一時フォルダ>/shots/ の写真、<アプリのリポジトリ>/e2e/screens/<画面>/vrt/ の基準の記録と基準の画像
// 書くもの: <一時フォルダ>/result/結果.json、<一時フォルダ>/result/今の写真/<写真の名前>.png、<一時フォルダ>/result/差の画像/<写真の名前>.png(差のある写真だけ)
// 終了コード: 0 は、すべての写真が「同じ」。1 は、「同じ」でない写真がある(結果は書いた)。2 は引数の誤りか、計画か写真の一覧を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUS, comparePng, die, readChecked, readJson, sha256, shapeLines, writeJson } from './vrt-lib.mjs';

// 基準を作った環境と今の環境で、描画が変わる値を比べ、違う値の名前の一覧を返す。ブラウザの版は、主版だけを比べる。
export function envDiff(a, b) {
  const major = (v) => String(v).split('.')[0];
  const out = [];
  if (a.platform !== b.platform) out.push('platform');
  if (major(a.browserVersion) !== major(b.browserVersion)) out.push('browserVersion');
  for (const k of ['devicePixelRatio', 'locale', 'timezone']) if (a[k] !== b[k]) out.push(k);
  return out;
}

// 比べたあとに進む手順の名前を決める。動作が「比べる」なら報告、基準を書く動作で安定しない写真があれば隠す箇所の決め、ないなら書く一覧の決め。
export function nextStep(mode, result) {
  if (mode === '比べる') return '報告を書く';
  return result.items.some((i) => i.status === STATUS.unstable) ? '隠す箇所を決める' : '書く一覧を決める';
}

const pad = (n) => `R${String(n).padStart(3, '0')}`;
const sizeOf = (w, h) => (w ? { width: w, height: h } : null);

// 計画の写真 1 件の状態を決める。戻り値は、比べた結果の項目と、書く差の画像(Buffer か null)と、今の写真のパス(または null)。
async function judge(c, ctx) {
  const { plan, shots, tmp } = ctx;
  const fail = shots.failures.filter((f) => f.id === c.id);
  const mine = shots.shots.filter((s) => s.id === c.id).sort((a, b) => a.repeat - b.repeat);
  const item = { baselineIdentity: c.identity, id: c.id, screen: c.screen, url: c.url, width: c.width, scheme: c.scheme, diffPixels: 0, diffRatio: 0, baselineSize: null, currentSize: null, box: null, baselineFile: null, currentFile: null, diffFile: null, baselineSha256: null, currentSha256: null };
  if (fail.length || mine.length === 0) return { item: { ...item, status: STATUS.failed, note: fail.length ? fail.map((f) => f.message).join(' / ') : '写真がない' }, diff: null, current: null };
  const first = mine[0];
  const currentPath = path.join(tmp, 'shots', first.file);
  item.currentSize = sizeOf(first.width, first.height);
  item.currentSha256 = first.sha256;
  const truncated = mine.some((s) => s.truncated) ? '。ページが上限の高さを超えるので、先頭だけを撮った' : '';
  if (mine.some((s) => !s.stable)) return { item: { ...item, status: STATUS.unstable, note: `連続して撮った 2 枚が同じにならなかった${truncated}` }, diff: null, current: currentPath };
  if (mine.length > 1) {
    const r = await comparePng(fs.readFileSync(currentPath), fs.readFileSync(path.join(tmp, 'shots', mine[1].file)));
    if (r.status !== STATUS.same) return { item: { ...item, status: STATUS.unstable, diffPixels: r.diffPixels, diffRatio: r.diffRatio, box: r.box, note: `2 回開いて撮った写真が違う(違う画素 ${r.diffPixels})${truncated}` }, diff: null, current: currentPath };
  }
  const baseFile = path.join(plan.e2eDir, c.baselineFile);
  if (!c.hasBaseline || !fs.existsSync(baseFile)) return { item: { ...item, status: STATUS.none, note: `基準の画像がない${truncated}` }, diff: null, current: currentPath };
  const baseBuf = fs.readFileSync(baseFile);
  item.baselineFile = c.baselineFile;
  item.baselineSha256 = sha256(baseBuf);
  if (plan.mode === '比べる') {
    const manifestFile = path.join(plan.e2eDir, 'screens', c.screen, 'vrt', '基準.json');
    const manifest = readChecked('基準の記録', manifestFile);
    const names = envDiff(manifest.environment, shots.environment);
    if (names.length) return { item: { ...item, status: STATUS.env, note: `基準を作った環境と、${names.join('、')} が違う${truncated}` }, diff: null, current: currentPath };
    // 承認のときに基準の記録へ残した SHA-256 と、今の基準の画像の SHA-256 が違うときは、承認していない画像なので比べに使わない。
    const approved = manifest.items.find((i) => i.identity === c.identity);
    if (approved && approved.sha256 !== item.baselineSha256) return { item: { ...item, status: STATUS.mismatch, note: `基準の画像の SHA-256 が、承認のときに基準の記録へ残した値と違う${truncated}` }, diff: null, current: currentPath };
  }
  const r = await comparePng(baseBuf, fs.readFileSync(currentPath));
  const sizes = { baselineSize: sizeOf(r.baseWidth, r.baseHeight), currentSize: sizeOf(r.curWidth, r.curHeight) };
  const note = r.status === STATUS.same ? `差なし${truncated}` : r.status === STATUS.size ? `基準は ${r.baseWidth}x${r.baseHeight}、今は ${r.curWidth}x${r.curHeight}${truncated}` : `違う画素 ${r.diffPixels}(${(r.diffRatio * 100).toFixed(2)}%)${truncated}`;
  return { item: { ...item, ...sizes, status: r.status, diffPixels: r.diffPixels, diffRatio: r.diffRatio, box: r.box, note }, diff: r.diffPng, current: currentPath };
}

// 計画のすべての写真を比べ、比べた結果の JSON と、書く画像を返す。
export async function compareAll(plan, shots, tmp) {
  const items = [];
  const images = [];
  for (const [n, c] of plan.captures.entries()) {
    const { item, diff, current } = await judge(c, { plan, shots, tmp });
    const out = { identity: sha256(`${c.identity}\n${item.currentSha256 || 'なし'}`), number: pad(n + 1), ...item };
    if (current) { out.currentFile = `今の写真/${c.id}.png`; images.push({ file: out.currentFile, from: current }); }
    if (diff) { out.diffFile = `差の画像/${c.id}.png`; images.push({ file: out.diffFile, data: diff }); }
    items.push(out);
  }
  const same = items.filter((i) => i.status === STATUS.same).length;
  const diff = items.filter((i) => i.status === STATUS.diff || i.status === STATUS.size).length;
  const result = { version: 1, mode: plan.mode, environment: shots.environment, summary: { total: items.length, same, diff, other: items.length - same - diff }, items };
  return { result, images };
}

async function main(argv) {
  const i = argv.indexOf('--tmp');
  const tmp = i >= 0 ? argv[i + 1] : undefined;
  if (!tmp) die(2, '引数 --tmp がない', 'node compare-shots.mjs --tmp "<一時フォルダ>" の形で実行する');
  for (const [f, n] of [['plan.json', '撮影の計画'], ['shots.json', '撮った写真の一覧']]) {
    const file = path.join(tmp, f);
    if (!fs.existsSync(file)) die(2, `${file} がない`, '写真を撮る手順を先に行ってから、もう一度実行する');
    const bad = shapeLines(n, file);
    if (bad.length) die(2, `${f} が形に合わない(${bad[0]})`, '写真を撮る手順をやり直す');
  }
  const { result, images } = await compareAll(readJson(path.join(tmp, 'plan.json')), readJson(path.join(tmp, 'shots.json')), tmp);
  const outDir = path.join(tmp, 'result');
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const img of images) {
    const dest = path.join(outDir, img.file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (img.data) fs.writeFileSync(dest, img.data); else fs.copyFileSync(img.from, dest);
  }
  writeJson(path.join(outDir, '結果.json'), result);
  const bad = shapeLines('比べた結果', path.join(outDir, '結果.json'));
  if (bad.length) die(2, `結果.json が形に合わない(${bad[0]})`, 'スクリプトの不具合なので、作者に伝える');
  console.log(`同じ: ${result.summary.same} 件、差あり: ${result.summary.diff} 件、そのほか: ${result.summary.other} 件`);
  console.log(`次の手順: ${nextStep(result.mode, result)}`);
  process.exit(result.summary.same === result.summary.total ? 0 : 1);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) await main(process.argv.slice(2));
