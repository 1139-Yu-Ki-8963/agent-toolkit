#!/usr/bin/env node
// 目的: inputs.json の画面を、ツールのフォルダの playwright の chromium で 1 つずつ開き、@axe-core/playwright の AxeBuilder で、検査するタグの axe-core の規則を日本語の文言で実行して、違反と要確認の生の結果を raw.json に書く
// 引数: --tmp "<一時フォルダ>" [--outside yes](サンドボックスの外で実行してよいとユーザーが答えたときだけ付ける。外でも起動が拒まれたときに、同じ質問へ戻らずに 7 で止まる)
// 読むもの: <一時フォルダ>/inputs.json、<ツールのフォルダ>/node_modules の playwright、@axe-core/playwright、axe-core(locales/ja.json)、ログインの状態のファイル、e2eのフォルダの e2e.config.ts と lib/ と、assets/ログインの状態を取り出す.e2e.ts(パスの画面をログインして開くとき)、references/検査の入力.schema.json、references/axe-core の生の結果.schema.json
// 書くもの: <一時フォルダ>/raw.json。ログインして開くときは、open-with-login.mjs が一時のテストと一時のファイルを書いて消し、e2e の実行の出力(ログインの状態と trace)を <e2e/ のフォルダ>/work/.e2e/ に残す。標準出力には、chromium の本体があるフォルダのパスを 1 行で出す
// 終了コード: 0 は、すべての画面を開いて検査した。2 は呼び出しの誤りか、JSON を読めないか、形に合わない。5 は、サンドボックスがブラウザの起動を止めた。6 は、開けなかった画面がある(raw.json には開けた画面の結果と、開けなかった画面の理由を書いた)。7 は、道具かブラウザがないか、動かせないか、画面の検査が時間の上限で終わらない(2、5、7 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
// パスで頼まれた画面は、別の画面に移るか権限の誤りの画面になるときは、開けなかったにする。ログインの状態のファイルがなく e2e/ に仕組みがあるときは、権限のグループごとの利用者を順に試してログインする
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canLogin, fingerprint, listUsers, loginState, wrongScreen } from './open-with-login.mjs';
import { TempError, parseTmpArgs, readChecked, runMain, writeChecked } from './temp-json.mjs';

const INSTALL = 'スキルをもう一度実行し、前提ツールのインストールの質問で「インストールする」を選ぶ';
// chromium の起動の失敗の文のうち、OS が操作を拒んだことを示す語。ブラウザの壊れや足りない部品と分けて、外での実行を聞くかを決めるために使う
const DENIED = /Operation not permitted|Permission denied|\bEPERM\b|\bEACCES\b/;

export function launchError(message, executableExists, browsers) {
  if (!executableExists) return new TempError('playwright の chromium の本体がない', INSTALL, 7);
  const line = message.split('\n').find((l) => DENIED.test(l));
  if (line) return new TempError(`サンドボックスがブラウザの起動を止めた(${line.trim().slice(0, 300)})`, 'サンドボックスの外でブラウザを起動できる環境で、もう一度依頼する', 5);
  // 本体のファイルが残っていると、前提ツールのインストールの質問は出ないので、先に消すフォルダを伝える
  return new TempError(`ブラウザを起動できない(${message.split('\n')[0]})`, `${browsers} の、名前が chromium で始まるフォルダを消してから、もう一度依頼し、前提ツールのインストールの質問で「インストールする」を選ぶ`, 7);
}

// 本体のパスは <ブラウザの置き場>/chromium-<番号>/<OS ごとの深さ> なので、番号のフォルダの 1 つ上を取る
export const browsersFolder = (executable) => executable.replace(/[\\/]chromium-\d+[\\/].*$/, '');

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
  // コマンドを実行するツールの上限の 10 分で外から止められると、理由を出せず、一時のテストも残るので、最後に始めた 1 件が終わる余りを残して、先に自分で止まる
  const d = { canLogin, listUsers, loginState, budgetMs: 6 * 60 * 1000, limitMs: 8 * 60 * 1000, ...deps };
  const started = Date.now();
  const tools = inputs.ツールのフォルダ;
  // node_modules は、このスクリプトの場所からたどれないので、ツールのフォルダの中の仮のファイル名を起点にして読む
  const req = createRequire(path.join(tools, 'node_modules', 'x.js'));
  const { chromium } = req('playwright');
  const { AxeBuilder } = req('@axe-core/playwright');
  // 日本語の文言にするため、axe-core の本体の後ろに、ja.json を設定する 1 文をつなげた文字列を、AxeBuilder の axeSource に渡す
  const axeDir = path.join(tools, 'node_modules', 'axe-core');
  const axeSource = fs.readFileSync(path.join(axeDir, 'axe.min.js'), 'utf8') + `\n;axe.configure({ locale: ${fs.readFileSync(path.join(axeDir, 'locales', 'ja.json'), 'utf8')} });`;
  const axeVersion = JSON.parse(fs.readFileSync(path.join(tools, 'node_modules', 'axe-core', 'package.json'), 'utf8')).version;
  const browser = await chromium.launch({ headless: true }).catch((e) => { throw launchError(e.message, fs.existsSync(chromium.executablePath()), browsersFolder(chromium.executablePath())); });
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
      // file:// の画面は、ログインと画面の移りがないので、頼まれた画面かの確かめは、サーバーが返す画面だけに当てる
      if (/^https?:/.test(out.url)) {
        seen.password = (await page.locator('input[type="password"]').filter({ visible: true }).count()) > 0;
        seen.print = await page.evaluate(fingerprint);
        const text = await page.evaluate(() => ({
          heading: [document.title, ...[...document.querySelectorAll('h1, h2')].map((e) => e.textContent.trim())].join('\n'),
          // 本文の長さを、改行や字下げの違いによらず数えられるように、空白の連続を 1 つにする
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
      // 指紋が違えば、ログインで頼まれた画面が開いたとみなして採る。同じでログインの画面のままなら、次の利用者を試す。どちらでもなければ、ログインの要らない画面なので、試すのをやめる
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
      if (Date.now() - started > d.limitMs) throw new TempError(`画面の検査が時間の上限で終わらない(${inputs.画面.length} 件のうち ${screens.length} 件まで検査した)`, '検査する画面を減らしてから、もう一度依頼する', 7);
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
  const { tmp, outside } = parseTmpArgs(process.argv.slice(2), 'node scripts/run-axe.mjs --tmp "<一時フォルダ>" [--outside yes]', ['--outside']);
  const inputs = readChecked('検査の入力', path.join(tmp, 'inputs.json'));
  let raw;
  try {
    // この起動の前に出すのは、ブラウザの起動に失敗したときも、ブラウザの置き場が分かるようにするため
    const { chromium } = createRequire(path.join(inputs.ツールのフォルダ, 'node_modules', 'x.js'))('playwright');
    // Windows の \ は、次のコマンドの引数で、続く文字を打ち消す記号と読まれるので、/ にそろえる
    console.log(browsersFolder(chromium.executablePath()).split(path.sep).join('/'));
    raw = await inspectScreens(inputs);
  } catch (e) {
    if (e instanceof TempError && e.code === 5 && outside === 'yes') throw new TempError(`サンドボックスの外でも、ブラウザを起動できない(${e.message})`, 'ターミナルで直接、ブラウザを起動できるかを確かめてから、もう一度依頼する', 7);
    if (e instanceof TempError) throw e;
    throw new TempError(`ブラウザか axe-core を動かせない(${firstLine(e)})`, INSTALL, 7);
  }
  writeChecked('axe-core の生の結果', path.join(tmp, 'raw.json'), raw);
  const failed = raw.screens.filter((s) => !s.opened);
  for (const s of failed) console.error(`${s.id} ${s.url}: 開けなかった(${s.reason})`);
  if (failed.length > 0) console.error('直し方: 画面の URL と、アプリが動いているかと、ログインの状態を確かめてから、開けなかった画面をもう一度依頼する');
  process.exit(failed.length > 0 ? 6 : 0);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runMain(main);
