#!/usr/bin/env node
// 目的: inputs.json の画面を、ツールのフォルダの playwright の chromium で 1 つずつ開き、@axe-core/playwright の new AxeBuilder({ page }).withTags(<検査したタグ>).analyze() を日本語の文言で実行して、違反と要確認の生の結果を raw.json に書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<ツールのフォルダ>/node_modules の playwright、@axe-core/playwright、axe-core(locales/ja.json)、ログインの状態のファイル、e2eのフォルダの e2e.config.ts と lib/(パスの画面をログインして開くとき)
// 書くもの: <一時フォルダ>/raw.json。ログインして開くときは、open-with-login.mjs が一時のテストと一時のファイルを書いて消す
// パスで頼まれた画面は、別の画面に移るか権限の誤りの画面になるときは、開けなかったにする。ログインの状態のファイルがなく e2e/ に仕組みがあるときは、権限のグループごとの利用者を順に試してログインする
// 終了コード: 0 は、すべての画面を開いて検査した。1 は、開けなかった画面がある(raw.json には開けた画面の結果と、開けなかった画面の理由を書いた)。2 は呼び出しの誤りか、ツールかブラウザがない(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canLogin, fingerprint, listUsers, loginState, wrongScreen } from './open-with-login.mjs';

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

// 理由は、結果の表に出す 1 行にするため、最初の行の 300 字までにする
const firstLine = (e) => String(e && e.message ? e.message : e).split('\n')[0].slice(0, 300);

export async function inspectScreens(inputs, deps = { canLogin, listUsers, loginState }) {
  const d = { canLogin, listUsers, loginState, budgetMs: 7 * 60 * 1000, ...deps };
  const started = Date.now();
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
  const contexts = new Map();
  const contextFor = async (key, storageState) => {
    if (!contexts.has(key)) {
      const ctxOpts = { viewport: { width: inputs.画面の大きさ.幅, height: inputs.画面の大きさ.高さ }, locale: 'ja-JP' };
      if (storageState) ctxOpts.storageState = storageState;
      contexts.set(key, await browser.newContext(ctxOpts));
    }
    return contexts.get(key);
  };

  // 1 画面を開いて検査し、raw.json の 1 画面の結果と、ログインの前後を比べる材料を返す
  async function openScreen(context, s) {
    const page = await context.newPage();
    const out = { id: s.id, url: s.url, opened: false, reason: null, title: null, finalUrl: null, ranRules: 0, violations: [], incomplete: [] };
    const seen = { print: null, password: false };
    try {
      let res = await page.goto(s.url, { waitUntil: 'load', timeout: 30000 });
      if (res && res.status() >= 400 && s.別のurl) {
        out.url = s.別のurl;
        res = await page.goto(s.別のurl, { waitUntil: 'load', timeout: 30000 });
      }
      if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      out.title = (await page.title()) || null;
      out.finalUrl = page.url();
      if (/^https?:/.test(out.url)) {
        seen.password = (await page.locator('input[type="password"]').filter({ visible: true }).count()) > 0;
        seen.print = await page.evaluate(fingerprint);
        const text = await page.evaluate(() => ({
          heading: [document.title, ...[...document.querySelectorAll('h1, h2')].map((e) => e.textContent.trim())].join('\n'),
          body: (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim(),
        }));
        const wrong = wrongScreen(s, out.url, { finalUrl: out.finalUrl, password: seen.password, ...text });
        if (wrong) throw new Error(wrong);
      }
      const r = await new AxeBuilder({ page, axeSource }).withTags(inputs.検査したタグ).analyze();
      // 同じ規則が違反と合格の両方に出るので、規則の id の重複を除いて数える
      out.ranRules = new Set([...r.violations, ...r.passes, ...r.incomplete, ...r.inapplicable].map((x) => x.id)).size;
      out.violations = pick(r.violations);
      out.incomplete = pick(r.incomplete);
      out.opened = true;
    } catch (e) {
      out.reason = firstLine(e);
    }
    await page.close();
    return { out, ...seen };
  }

  let users = null;
  let usersError = null;
  const logins = new Map();

  async function openWithUsers(s) {
    const anonymous = await openScreen(await contextFor('anonymous'), s);
    const reasons = [];
    if (users === null) {
      try {
        users = await d.listUsers(inputs.e2eのフォルダ);
      } catch (e) {
        users = [];
        usersError = `利用者の一覧を読めない(${firstLine(e)})`;
      }
    }
    if (usersError) reasons.push(usersError);
    let overBudget = false;
    for (const user of users) {
      if (!logins.has(user)) {
        if (Date.now() - started > d.budgetMs) {
          if (!overBudget) reasons.push('時間の上限を超えたので、残りの利用者を試していない');
          overBudget = true;
          continue;
        }
        try {
          logins.set(user, { state: await d.loginState({ e2eDir: inputs.e2eのフォルダ, user, screen: anonymous.out.url, tmp: inputs.一時フォルダ }) });
        } catch (e) {
          logins.set(user, { error: firstLine(e) });
        }
      }
      const login = logins.get(user);
      if (login.error) { reasons.push(`${user}: ${login.error}`); continue; }
      let opened;
      try {
        opened = await openScreen(await contextFor(`user:${user}`, login.state), s);
      } catch (e) {
        reasons.push(`${user}: ${firstLine(e)}`);
        continue;
      }
      if (!opened.out.opened) { reasons.push(`${user}: ${opened.out.reason}`); continue; }
      if (opened.print !== anonymous.print) {
        const out = { ...opened.out, user };
        if (opened.password && anonymous.print === null) out.password = true;
        return out;
      }
      if (anonymous.password) { reasons.push(`${user}: ログインしても画面が変わらない`); continue; }
      break;
    }
    if (anonymous.out.opened && !anonymous.password) return anonymous.out;
    const reason = `どの利用者でも開けなかった(${reasons.join('。') || '試す利用者がない'})。ログインや登録の画面を検査するときは、URL で頼む`.slice(0, 300);
    return { ...anonymous.out, opened: false, reason, ranRules: 0, violations: [], incomplete: [] };
  }

  try {
    const byUsers = !inputs.ログインの状態 && Boolean(inputs.e2eのフォルダ) && d.canLogin(inputs.e2eのフォルダ);
    for (const s of inputs.画面) {
      if (byUsers && s.パス) {
        screens.push(await openWithUsers(s));
        continue;
      }
      const main = await openScreen(await contextFor('main', inputs.ログインの状態), s);
      if (main.out.opened && main.password) {
        const bare = inputs.ログインの状態 ? await openScreen(await contextFor('anonymous'), s) : null;
        if (!bare || bare.print === main.print) main.out.password = true;
      }
      screens.push(main.out);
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

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
