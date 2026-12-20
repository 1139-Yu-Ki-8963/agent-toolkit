#!/usr/bin/env node
// 目的: 確定した依頼と、アプリのリポジトリの e2e/ の準備と、既にある基準の記録から、撮る写真の一覧(撮影の計画)と、e2e/ の準備の情報を決める
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/confirmed-request.json、<一時フォルダ>/masks.json(あるとき)、<アプリのリポジトリ>/e2e/ の e2e.config.ts、lib/run-e2e.mjs、info/準備情報.json、lib/users.mjs(あるとき)、node_modules の e2e と @e2e-dev/web の package.json、screens/<画面>/vrt/基準.json(あるとき)
// 書くもの: <一時フォルダ>/kit.json(準備の情報)、<一時フォルダ>/plan.json(撮影の計画)。標準出力に plan.json の中身
// 終了コード: 0 は計画を書いた。1 は利用者の名前が準備の利用者の一覧にない(外れの行を標準エラーに出す)。2 は引数の誤りか、e2e/ の準備がない、画面の一覧が決まらない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { captureId, conditionName, die, identityOf, posix, readChecked, readJson, screenId, shapeLines, writeJson } from './vrt-lib.mjs';

const NEXT_E2E = 'setting-up-e2e-test-harness で、アプリのリポジトリの e2e/ に E2E テストを実行する仕組みを作ってから、もう一度実行する';

// e2e/ の準備が、この計画に要るファイルを持つかを確かめる。足りないファイルの一覧を返す。
export function missingKitFiles(e2eDir) {
  const need = ['e2e.config.ts', 'lib/run-e2e.mjs', 'info/準備情報.json', 'node_modules/e2e/package.json', 'node_modules/@e2e-dev/web/package.json'];
  return need.filter((f) => !fs.existsSync(path.join(e2eDir, f)));
}

// lib/users.mjs の loginUsers か users から利用者の名前の一覧を取る。ファイルがないときと、読めないときは、空の一覧にする。
export async function listUsers(e2eDir) {
  const file = path.join(e2eDir, 'lib', 'users.mjs');
  if (!fs.existsSync(file)) return [];
  try {
    const mod = await import(pathToFileURL(file).href);
    const list = mod.loginUsers ?? mod.users ?? [];
    return [...new Set(list.map((u) => u.name).filter((n) => typeof n === 'string' && n))];
  } catch {
    return [];
  }
}

// 準備情報.json の画面の一覧から、値の入る区切り(:名前)を持たない url を取る。
export function kitScreens(info) {
  const rows = (((info || {}).categories || {})['画面'] || {}).screens || [];
  return [...new Set(rows.map((r) => r.url).filter((u) => typeof u === 'string' && u.startsWith('/') && !/:[A-Za-z_]/.test(u)))];
}

// 撮影の計画を作る。manifests は、画面の名前から既にある基準の記録への対応。
export function buildPlan({ confirmed, e2eDir, screens, user, manifests, extraMasks }) {
  const repeats = confirmed.mode === '比べる' ? 1 : 2;
  const captures = [];
  for (const url of screens) {
    const screen = screenId(url);
    const manifest = manifests[screen];
    const masks = [...new Set([...(manifest ? manifest.masks.map((m) => m.selector) : []), ...(extraMasks[url] || [])])];
    for (const width of confirmed.widths) {
      for (const scheme of confirmed.schemes) {
        const identity = identityOf(url, width, scheme);
        const hasBaseline = !!(manifest && manifest.items.some((i) => i.identity === identity));
        captures.push({ id: captureId(url, width, scheme), identity, screen, url, width, scheme, user, baselineFile: posix(path.join('screens', screen, 'vrt', `${conditionName(width, scheme)}.png`)), hasBaseline, masks });
      }
    }
  }
  return { mode: confirmed.mode, e2eDir, repeats, captures };
}

async function main(argv) {
  const i = argv.indexOf('--tmp');
  const tmp = i >= 0 ? argv[i + 1] : undefined;
  if (!tmp) die(2, '引数 --tmp がない', 'node plan-captures.mjs --tmp "<一時フォルダ>" の形で実行する');
  const confirmedFile = path.join(tmp, 'confirmed-request.json');
  if (!fs.existsSync(confirmedFile)) die(2, `${confirmedFile} がない`, '依頼を読み取る手順を先に行ってから、もう一度実行する');
  const confirmed = readChecked('確定した依頼', confirmedFile);
  const e2eDir = path.join(confirmed.repo, 'e2e');
  if (!fs.existsSync(e2eDir)) die(2, `${e2eDir} がない(E2E テストの準備がない)`, NEXT_E2E);
  const missing = missingKitFiles(e2eDir);
  if (missing.length) die(2, `${e2eDir} に ${missing.join('、')} がない`, NEXT_E2E);
  const users = await listUsers(e2eDir);
  const screens = confirmed.screens.length ? confirmed.screens : kitScreens(readJson(path.join(e2eDir, 'info', '準備情報.json')));
  if (!screens.length) die(2, '撮る画面が決まらない(依頼に画面のパスがなく、e2e/info/準備情報.json の画面の一覧も空)', '依頼に、撮りたい画面のパス(例: /orders)を書いてから、もう一度実行する');
  let user = confirmed.user;
  if (user === '既定') user = users[0] || 'なし';
  if (user !== 'なし' && !users.includes(user)) {
    console.error(`外れ: user: 「${user}」が e2e/lib/users.mjs の利用者の一覧にない。直し方: ${['なし', ...users].join('、')} のどれかにする`);
    process.exit(1);
  }
  const manifests = {};
  for (const url of screens) {
    const f = path.join(e2eDir, 'screens', screenId(url), 'vrt', '基準.json');
    if (fs.existsSync(f)) {
      const bad = shapeLines('基準の記録', f);
      if (bad.length) die(2, `${f} が基準の記録の形に合わない(${bad[0]})`, '基準の記録を直すか、消してから、もう一度実行する');
      manifests[screenId(url)] = readJson(f);
    }
  }
  const masksFile = path.join(tmp, 'masks.json');
  const extraMasks = {};
  if (fs.existsSync(masksFile)) for (const m of readChecked('隠す箇所の記入', masksFile).masks) (extraMasks[m.url] ||= []).push(m.selector);
  const kit = { e2eDir, runScript: 'lib/run-e2e.mjs', users, screens };
  writeJson(path.join(tmp, 'kit.json'), kit);
  const plan = buildPlan({ confirmed, e2eDir, screens, user, manifests, extraMasks });
  writeJson(path.join(tmp, 'plan.json'), plan);
  for (const n of ['準備の情報', '撮影の計画']) {
    const bad = shapeLines(n, path.join(tmp, n === '準備の情報' ? 'kit.json' : 'plan.json'));
    if (bad.length) die(2, `${n}が形に合わない(${bad[0]})`, 'スクリプトの不具合なので、作者に伝える');
  }
  console.log(JSON.stringify(plan, null, 2));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) await main(process.argv.slice(2));
