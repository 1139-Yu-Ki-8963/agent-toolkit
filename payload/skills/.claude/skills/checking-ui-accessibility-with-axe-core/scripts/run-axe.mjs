#!/usr/bin/env node
// 目的: inputs.json の画面を、ツールのフォルダの playwright の chromium で 1 つずつ開き、@axe-core/playwright の AxeBuilder で、検査するタグの axe-core の規則を日本語の文言で実行して、違反と要確認の生の結果を raw.json に書く
// 引数: --tmp "<一時フォルダ>" [--outside yes](承認を受けてサンドボックスの外で実行するときだけ付ける。外でも起動が拒まれたときに、もう一度承認を求めずに 7 で止まる)
// 読むもの: <一時フォルダ>/inputs.json、<ツールのフォルダ>/node_modules の playwright、@axe-core/playwright、axe-core(locales/ja.json)、ログインの状態のファイル、e2eのフォルダの e2e.config.ts と lib/ と、assets/ログインの状態を取り出す.e2e.ts(パスの画面をログインして開くとき)、references/検査の入力.schema.json、references/axe-core の生の結果.schema.json
// 書くもの: <一時フォルダ>/raw.json。ログインして開くときは、open-with-login.mjs が一時のテストと一時のファイルを書いて消し、e2e の実行の出力(ログインの状態と trace)を <e2e/ のフォルダ>/work/.e2e/ に残す。標準出力には、chromium の本体があるフォルダのパスを 1 行で出す
// 終了コード: 0 は、すべての画面を開いて検査した。2 は呼び出しの誤りか、JSON を読めないか、形に合わない。5 は、サンドボックスがブラウザの起動を止めた。6 は、開けなかった画面がある(raw.json には開けた画面の結果と、開けなかった画面の理由を書いた)。7 は、画面の検査を動かせないか、サンドボックスの外でも起動を拒まれたか、画面の検査が時間の上限で終わらない。126 は、ブラウザの本体があるのに起動できない。127 は、step 1-2 が調べるツールを読めない(0 と 6 のほかは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
// パスで頼まれた画面は、別の画面に移るか権限の誤りの画面になるときは、開けなかったにする。ログインの状態のファイルがなく e2e/ に仕組みがあるときは、権限のグループごとの利用者を順に試してログインする
// 2 つ以上の step が使う理由: 引数の違い
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TempError, parseTmpArgs, receive, runMain, send } from './decide-inputs.mjs';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 開く待ち } from '../../共通/scripts/shared/決まった値.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// 画面を開けたかとログインの成否は 決まり/まとめ.sql/開けたかの合否.sql が決める。NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字になるので、どの字にもない私用領域の字に替えて渡し、戻った字で元に戻す
function judgeOpen(material) {
  const { 替える, 戻す } = 字を替える(material);
  const sent = 替える(material);
  const got = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/開けたかの合否.sql', import.meta.url)), inputs: { 件: { 中身: sent } } }).出す物.答え;
  return 戻す(got);
}

export function canLogin(e2e) {
  return ['e2e.config.ts', path.join('lib', 'run-e2e.mjs'), path.join('lib', 'users.mjs')].every((f) => fs.existsSync(path.join(e2e, f)));
}

// 権限のグループ(なければ名前)ごとに、最初の 1 人の名前を返す
export async function listUsers(e2e) {
  const mod = await import(pathToFileURL(path.join(e2e, 'lib', 'users.mjs')).href);
  const groups = new Map();
  for (const u of mod.loginUsers ?? mod.users ?? []) {
    const key = u.role || u.name;
    if (!groups.has(key)) groups.set(key, u.name);
  }
  return [...groups.values()];
}

const TEST_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'ログインの状態を取り出す.e2e.ts');

// e2e の出力は利用者の ID を含むことがあるので、受け取らずに捨てる。時間の上限では、子のプロセスもまとめて止める
function runTest(e2eDir, testPath, { user, screen, out }, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(e2eDir, 'lib', 'run-e2e.mjs'), 'run', testPath], {
      cwd: e2eDir,
      env: { ...process.env, AXE_LOGIN_USER: user, AXE_LOGIN_SCREEN: screen, AXE_LOGIN_OUT: out },
      stdio: 'ignore',
      detached: process.platform !== 'win32',
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32') child.kill('SIGKILL');
        else process.kill(-child.pid, 'SIGKILL');
      } catch { /* すでに終わっている */ }
    }, timeoutMs);
    child.on('error', () => { clearTimeout(timer); resolve('起動できない'); });
    child.on('close', (code) => { clearTimeout(timer); resolve(timedOut ? '時間の上限を超えた' : `終了コード ${code}`); });
  });
}

export async function loginState({ e2eDir, user, screen, tmp, timeoutMs = 120000 }) {
  const id = randomBytes(6).toString('hex');
  const cases = path.join(e2eDir, 'cases');
  const dir = path.join(cases, `axe-login-${id}`);
  const out = path.join(tmp, `.axe-login-${id}.state`);
  const madeCases = !fs.existsSync(cases);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(TEST_FILE, path.join(dir, 'state.e2e.ts'));
    const end = await runTest(e2eDir, `cases/axe-login-${id}/state.e2e.ts`, { user, screen, out }, timeoutMs);
    const { 理由 } = judgeOpen({ 種: '取り出し', ある: fs.existsSync(out), 終わり: end });
    if (理由) throw new Error(理由);
    return JSON.parse(fs.readFileSync(out, 'utf8'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(out, { force: true });
    if (madeCases && fs.existsSync(cases) && fs.readdirSync(cases).length === 0) fs.rmdirSync(cases);
  }
}

// 頼まれた画面でないときは理由を返し、頼まれた画面のときは null を返す。合否と理由の文は、決まり 決まり/まとめ.sql/頼まれた画面か.sql が決める。ここは、アドレスのパスと本文の長さを渡す
export function wrongScreen(screen, url, { finalUrl, password, heading, body }) {
  const 中身 = screen.パス ? { 頼んだ道: new URL(url).pathname, 着いた道: new URL(finalUrl).pathname, パスワード欄: Boolean(password), 見出し: heading, 本文: body, 本文の長さ: body.length } : {};
  return judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/頼まれた画面か.sql', import.meta.url)), inputs: { 画面: { 中身 } } }).出す物.理由;
}

// ページの中で実行するので、外の変数を使わない
export function fingerprint() {
  return JSON.stringify([
    location.pathname,
    document.title,
    [...document.querySelectorAll('h1, h2')].map((e) => e.textContent.trim()),
    [...document.querySelectorAll('input:not([type="hidden" i]), select, textarea')]
      .map((e) => `${e.tagName.toLowerCase()}:${e.getAttribute('type') ?? ''}:${e.getAttribute('name') ?? ''}`),
  ]);
}

// 126 は、本体があるのに起動できない。127 は、step 1-2 が調べるツールを読めない。どちらも、SKILL.md の行のとおりに聞いてから、同じコマンドを実行し直す
const NEXT = '理由の行が示す原因を除いてから、もう一度依頼する';
const LOST = 127;

export function launchError(message, executableExists, browsers) {
  if (!executableExists) return new TempError('ない物: playwright の chromium', NEXT, LOST);
  const lines = message.split('\n');
  const got = judgeOpen({ 種: '起動', 行: lines.map((l) => [l, l.trim().slice(0, 300)]), 一行目: lines[0], 置き場: String(browsers) });
  return new TempError(got.理由, got.次, got.終了);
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
      let res = await page.goto(s.url, { waitUntil: 'load', timeout: 開く待ち.読み込み });
      if (res && res.status() >= 400 && s.別のurl) {
        out.url = s.別のurl;
        res = await page.goto(s.別のurl, { waitUntil: 'load', timeout: 開く待ち.読み込み });
      }
      const { 理由: refused } = judgeOpen({ 種: '応答', 状態: res ? res.status() : null });
      if (refused) throw new Error(refused);
      await page.waitForLoadState('networkidle', { timeout: 開く待ち.通信 }).catch(() => {});
      out.title = (await page.title()) || null;
      out.finalUrl = page.url();
      // file:// の画面は、ログインと画面の移りがないので、頼まれた画面かの確かめは、サーバーが返す画面だけに当てる
      if (judgeOpen({ 種: '画面の形', url: out.url }).確かめる) {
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
        const budget = judgeOpen({ 種: '打ち切り', 経過: Date.now() - started, 上限: d.budgetMs, 出した: overBudget });
        if (budget.打ち切る) {
          if (budget.理由) reasons.push(budget.理由);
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
      const verdict = judgeOpen({ 種: '利用者', 前の指紋: anonymous.print, 後の指紋: opened.print, 後のパスワード欄: opened.password, 前のパスワード欄: anonymous.password });
      if (verdict.扱い === '採る') {
        const out = { ...opened.out, user };
        if (verdict.印) out.password = true;
        return out;
      }
      if (verdict.扱い === '次') { reasons.push(`${user}: ログインしても画面が変わらない`); continue; }
      break;
    }
    const { 理由: failed } = judgeOpen({ 種: 'どれも開けない', 前が開けた: anonymous.out.opened, 前のパスワード欄: anonymous.password, 理由の並び: reasons });
    if (failed === null) return anonymous.out;
    const reason = failed.slice(0, 300);
    return { ...anonymous.out, opened: false, reason, ranRules: 0, violations: [], incomplete: [] };
  }

  try {
    const byUsers = !inputs.ログインの状態 && Boolean(inputs.e2eのフォルダ) && d.canLogin(inputs.e2eのフォルダ);
    for (const s of inputs.画面) {
      const limit = judgeOpen({ 種: '全体の時間', 経過: Date.now() - started, 上限: d.limitMs, 全件: inputs.画面.length, 済み: screens.length });
      if (limit.理由) throw new TempError(limit.理由, limit.次, limit.終了);
      if (byUsers && s.パス) {
        screens.push(await openWithUsers(s));
        continue;
      }
      const main = await openScreen(await contextFor('main', inputs.ログインの状態), s);
      if (main.out.opened && main.password) {
        const bare = inputs.ログインの状態 ? await openScreen(await contextFor('anonymous'), s) : null;
        if (judgeOpen({ 種: '印', 比べる: Boolean(bare), 同じ: Boolean(bare) && bare.print === main.print }).印) main.out.password = true;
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
  const { inputs } = receive([{ 名: 'inputs', 形: '検査の入力', 道: path.join(tmp, 'inputs.json') }]);
  let raw;
  try {
    // この起動の前に出すのは、ブラウザの起動に失敗したときも、ブラウザの置き場が分かるようにするため
    const { chromium } = createRequire(path.join(inputs.ツールのフォルダ, 'node_modules', 'x.js'))('playwright');
    // Windows の \ は、次のコマンドの引数で、続く文字を打ち消す記号と読まれるので、/ にそろえる
    console.log(browsersFolder(chromium.executablePath()).split(path.sep).join('/'));
    raw = await inspectScreens(inputs);
  } catch (e) {
    if (e instanceof TempError) {
      const again = judgeOpen({ 種: '外でも拒み', 終了: e.code, 外: outside ?? null, 文: e.message });
      if (again.理由) throw new TempError(again.理由, again.次, again.終了);
      throw e;
    }
    // ENOENT は、ツールのフォルダの中のファイルがないときだけ、前提ツールがないとする
    const lost = e?.code === 'MODULE_NOT_FOUND' || (e?.code === 'ENOENT' && String(e.path ?? '').startsWith(path.join(inputs.ツールのフォルダ, 'node_modules')));
    throw new TempError(`画面の検査を動かせない(${firstLine(e)})`, NEXT, lost ? LOST : 7);
  }
  send('axe-core の生の結果', path.join(tmp, 'raw.json'), raw);
  const result = judgeOpen({ 種: '結果', 画面: raw.screens.map((s) => ({ id: s.id, url: s.url, 開けた: Boolean(s.opened), 理由: s.reason })) });
  for (const line of result.行) console.error(line);
  if (result.行.length > 0) console.error('直し方: 画面の URL と、アプリが動いているかと、ログインの状態を確かめてから、開けなかった画面をもう一度依頼する');
  process.exit(result.終了);
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) runMain(main);
