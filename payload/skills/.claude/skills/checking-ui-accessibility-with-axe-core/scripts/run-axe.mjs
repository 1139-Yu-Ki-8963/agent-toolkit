#!/usr/bin/env node
// 目的: inputs.json の画面を、ツールのフォルダの playwright の chromium で 1 つずつ開き、@axe-core/playwright の new AxeBuilder({ page }).withTags(<検査したタグ>).analyze() を日本語の文言で実行して、違反と要確認の生の結果を raw.json に書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<ツールのフォルダ>/node_modules の playwright、@axe-core/playwright、axe-core(locales/ja.json)、ログインの状態のファイル
// 書くもの: <一時フォルダ>/raw.json
// 終了コード: 0 は、すべての画面を開いて検査した。1 は、開けなかった画面がある(raw.json には開けた画面の結果と、開けなかった画面の理由を書いた)。2 は呼び出しの誤りか、ツールかブラウザがない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const fail = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};

// 開いたページに axe を実行し、規則ごとの結果から保存する欄だけを取り出す
function pick(list) {
  return list.map((r) => ({
    id: r.id,
    impact: r.impact ?? null,
    help: r.help,
    description: r.description,
    helpUrl: r.helpUrl,
    tags: r.tags,
    nodes: r.nodes.map((n) => ({
      target: n.target,
      html: n.html,
      impact: n.impact ?? r.impact ?? null,
      failureSummary: n.failureSummary ?? null,
    })),
  }));
}

export async function inspectScreens(inputs) {
  const tools = inputs.ツールのフォルダ;
  const req = createRequire(path.join(tools, 'node_modules', 'x.js'));
  const { chromium } = req('playwright');
  const { AxeBuilder } = req('@axe-core/playwright');
  // 日本語の文言にするため、axe-core の本体の後ろに、ja.json を設定する 1 文をつなげた文字列を、AxeBuilder の axeSource に渡す
  const axeDir = path.join(tools, 'node_modules', 'axe-core');
  const axeSource = fs.readFileSync(path.join(axeDir, 'axe.min.js'), 'utf8') + `\n;axe.configure({ locale: ${fs.readFileSync(path.join(axeDir, 'locales', 'ja.json'), 'utf8')} });`;
  const axeVersion = JSON.parse(fs.readFileSync(path.join(tools, 'node_modules', 'axe-core', 'package.json'), 'utf8')).version;
  const browser = await chromium.launch({ headless: true });
  const screens = [];
  try {
    const ctxOpts = { viewport: { width: inputs.画面の大きさ.幅, height: inputs.画面の大きさ.高さ }, locale: 'ja-JP' };
    if (inputs.ログインの状態) ctxOpts.storageState = inputs.ログインの状態;
    const context = await browser.newContext(ctxOpts);
    for (const s of inputs.画面) {
      const page = await context.newPage();
      const out = { id: s.id, url: s.url, opened: false, reason: null, title: null, finalUrl: null, ranRules: 0, violations: [], incomplete: [] };
      try {
        const res = await page.goto(s.url, { waitUntil: 'load', timeout: 30000 });
        if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        out.title = (await page.title()) || null;
        out.finalUrl = page.url();
        const r = await new AxeBuilder({ page, axeSource }).withTags(inputs.検査したタグ).analyze();
        // 同じ規則が違反と合格の両方に出るので、規則の id の重複を除いて数える
        out.ranRules = new Set([...r.violations, ...r.passes, ...r.incomplete, ...r.inapplicable].map((x) => x.id)).size;
        out.violations = pick(r.violations);
        out.incomplete = pick(r.incomplete);
        out.opened = true;
      } catch (e) {
        // 理由は、結果の表に出す 1 行にするため、最初の行の 300 字までにする
        out.reason = String(e && e.message ? e.message : e).split('\n')[0].slice(0, 300);
      }
      await page.close();
      screens.push(out);
    }
  } finally {
    await browser.close();
  }
  return { axeVersion, screens };
}

async function main() {
  const i = process.argv.indexOf('--tmp');
  if (i < 0 || !process.argv[i + 1]) fail('引数 --tmp がない', 'scripts/decide-inputs.mjs が出した一時フォルダを --tmp に渡してから、もう一度実行する');
  const tmp = path.resolve(process.argv[i + 1]);
  let inputs;
  try { inputs = JSON.parse(fs.readFileSync(path.join(tmp, 'inputs.json'), 'utf8')); } catch (e) {
    fail(`${tmp}/inputs.json を読めない(${e.message})`, 'scripts/decide-inputs.mjs を実行してから、もう一度実行する');
  }
  let raw;
  try {
    raw = await inspectScreens(inputs);
  } catch (e) {
    fail(`ブラウザか axe-core を動かせない(${String(e.message).split('\n')[0]})`, '前提ツールのインストールを実行し、playwright の chromium を入れてから、もう一度実行する');
  }
  fs.writeFileSync(path.join(tmp, 'raw.json'), JSON.stringify(raw, null, 2) + '\n');
  const failed = raw.screens.filter((s) => !s.opened);
  for (const s of failed) console.error(`${s.id} ${s.url}: 開けなかった(${s.reason})`);
  process.exit(failed.length > 0 ? 1 : 0);
}

main();
