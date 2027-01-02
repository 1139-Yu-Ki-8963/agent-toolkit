#!/usr/bin/env node
// 目的: テスト仕様書の HTML をブラウザで開き、幅 375px と 1280px で、はみ出し、高さ、絞り込み、モーダル、折り返しを測り、外れの行を返す。件数と並びの比べは 決まり/まとめ.sql/仕様書の確かめ.sql が持つ
// 引数: 書き出す.mjs の --事実 で呼ぶ。値「画面」(HTML のパス)、「画像」(画面の画像を書くフォルダ。任意)、パス「元」(テストケースの JSON)
// 読むもの: テストケースの JSON と HTML
// 書くもの: 画像 を渡したときの画面の画像
// 終了コード: 呼ぶ書き出す.mjs が、投げた案内のとおりに終わる(2 は呼び出しの誤り、5 はブラウザを起動できない、6 は時間切れかブラウザの停止、7 は Playwright がない、8 は JSON か HTML を読めないか形が違う)
'use strict';
const スキル = require('./スキル.js');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
require('./スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync, 字を替える } = require('./shared/確かめる.mjs');

const WIDTHS = [375, 1280];
const MAX_HEIGHT = 20000; // 開いたときのままの画面の高さの上限
const STEP_MS = +process.env.CHECK_HTML_STEP_MS || 60000; // 開く、切り替える、測る、撮るの 1 回ごとの時間の上限(テストでは環境変数で小さくする)
const PW_MS = STEP_MS + 5000; // Playwright の上限は、within より後に切れるようにする(止まった画面を、within の文で返すため)
const RESULTS = ['合格', '不合格', '保留', '実行前'];
function fail(msg, next, code) { throw Object.assign(new Error(msg), { 案内: [msg, next, code || 8] }); }
// 読み取りの止まる文と終了コードは 決まり/まとめ.sql/仕様書の読み取りの停止.sql が決め、空欄の所に道と誤りの字を入れる
const stopRead = (種, 材料) => {
  const [文, 次, 終了] = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/仕様書の読み取りの停止.sql'), inputs: { 種: { 値: 種 } } }).出す物.停止;
  const fill = (t) => t.replace(/\{(道|HTML|誤り|欄)\}/g, (_, k) => String(材料[k]));
  fail(fill(文), fill(次), 終了);
};
class Timeout extends Error {}
// 1 回の処理に上限を付ける(page.evaluate には Playwright の時間の上限がかからないため)
const within = (what, pr) => { let t; return Promise.race([pr, new Promise((_, rej) => { t = setTimeout(() => rej(new Timeout(what)), STEP_MS); })]).finally(() => clearTimeout(t)); };

// SQL に渡す字。NUL と片方だけのサロゲートは SQL を通すと変わるので置き換える(探す語に含まれないので、結果は変わらない)
const safe = (t) => String(t).toWellFormed().replace(/\0/g, 'x');
// ブラウザで得た事実の並びを、外れかどうかを 決まり/まとめ.sql/仕様書の画面の指摘.sql に聞いて、決まり/まとめ.sql/仕様書の確かめ.sql に渡す行の並びにする
function judgeScreen(found) {
  const { 判定 } = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/仕様書の画面の指摘.sql'), inputs: { 事実: { 中身: { 行: found.map((f) => f.事実 ?? {}) } } } }).出す物;
  return found.flatMap((f, i) => (f.事実 ? f.組む(判定[i]) : [f.行]));
}

// 絞り込みで残るはずの件数と行は 決まり/まとめ.sql/仕様書の期待値.sql が決める。字は一致だけを比べるので、JSON の字にして渡す
const enc = (v) => (v ? JSON.stringify(v) : '');
function expected(doc, scnIds, bizList) {
  const 材料 = { 結果の種類: RESULTS.map(enc), 行: doc.テストケース.map((c) => ({ 結果: enc(c.結果.結果), シナリオ: enc(c.シナリオ), 業務: enc(c.業務) })), シナリオのファイル: typeof doc.シナリオのファイル === 'string', シナリオ: scnIds.map(enc).concat(['']), 業務: bizList.map(enc).concat(['']) };
  const { 結果 } = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/仕様書の期待値.sql'), inputs: { 材料: { 中身: 材料 } } }).出す物;
  const byName = (列) => Object.fromEntries(RESULTS.map((r, i) => [r, 列[i]]));
  return { total: 結果.total, counts: byName(結果.counts), hasScn: !!結果.hasScn, hasBiz: !!結果.hasBiz, シナリオ: 結果.シナリオ, 業務: 結果.業務.map((b) => ({ 行: b.行, 結果: byName(b.結果) })) };
}
// モーダルに出るはずの題と環境。環境は「/ e2e」から後ろを出さないので、同じ字にそろえて比べる
function expectedHead(c) {
  const raw = c.結果.実施した環境 || '';
  const title = JSON.stringify(c.確かめること);
  // NUL と片方だけのサロゲートは SQL を通すと変わるので、文にない私用領域の字に替えて渡し、戻す
  const { 替える, 戻す } = 字を替える(raw);
  const sent = 替える(raw);
  const { 結果 } = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/仕様書の期待の頭.sql'), inputs: { 材料: { 中身: { 題: title, 環境: sent, 結果: c.結果.結果 } } } }).出す物;
  return { 題: JSON.parse(結果.題), env: 戻す(結果.env) };
}

// 戻り値: { 画面の中身, 測り: 外れの行の配列 }
module.exports = async (values, cwd, paths) => {
const jsonPath = paths.元, htmlPath = values.画面, shots = values.画像 || null;
if (!jsonPath || !htmlPath || values.余り) fail('引数が、node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/まとめ.sql/仕様書の確かめ.sql" --事実 仕様書をブラウザで測る.js 元=<テストケースの JSON のパス> 画面:=<HTML のパス> [画像:=<画像を書くフォルダ>] の形でない', '引数をこの形にそろえて、もう一度実行する', 2);
let doc, html;
try { doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { stopRead('JSON', { 道: jsonPath, 誤り: e.code || e.message }); }
try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { stopRead('HTML', { HTML: htmlPath, 誤り: e.code }); }
const bad = judgeSync({ rules: path.join(スキル.dir(), 'scripts', 'shared', 'まとめ.sql/テストケース.sql'), inputs: { 元: { パス: jsonPath }, 元のパス: { 値: path.resolve(jsonPath) }, スキルのフォルダ: { 値: スキル.dir() } } }).出す物.行;
if (bad.length) fail(jsonPath + ' が、テストケースの JSON の形から外れている(' + bad[0] + ')', 'node "<SKILL.md があるフォルダ>/../共通/scripts/shared/書き出す.mjs" "<SKILL.md があるフォルダ>/scripts/shared/まとめ.sql/テストケース.sql" で外れた箇所を確かめて直してから、もう一度実行する');
const found = [];
// 事実を積む。組む は SQL の答えから、外れの行の配列を作る
const fact = (事実, 組む) => found.push({ 事実, 組む });
const pass = (行) => found.push({ 行 });
const cases = doc.テストケース, stage = doc.工程;
// 埋めた JSON の欄だけを、id で見分けて取り出すため
const pick = (id) => { const m = html.match(new RegExp('<script[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</script>')); if (!m) stopRead('欄なし', { HTML: htmlPath, 欄: id }); try { return JSON.parse(m[1]); } catch (e) { return stopRead('欄の字', { HTML: htmlPath, 欄: id }); } };
pick('summary');
pick('data');
const listPart = (html.match(/<table[^>]*data-sec="一覧"[\s\S]*?<\/table>/) || [''])[0];
const groupBizList = [...listPart.matchAll(/<tbody class="biz-group" data-biz="([^"]*)">/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const scnIds = [...new Set(cases.map((c) => c.シナリオ).filter(Boolean))];
const want = expected(doc, scnIds, groupBizList);
const { total, counts, hasScn, hasBiz } = want;

// ---------- 4〜6. ブラウザで測る ----------
function loadPlaywright() {
  try { return require(path.join(スキル.dir(), '.tools', 'node_modules', 'playwright')); } catch (e) { try { return require('playwright'); } catch (e2) { /* 次を試す */ } }
  try { return require('playwright-core'); } catch (e) { /* 次を試す */ }
  try { return require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } catch (e) { try { return require(path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'playwright')); } catch (e2) { return null; } }
}
const pw = loadPlaywright();
if (!pw) {
  fail('Playwright がない', '中止せずに、AI が、step 1-2 の前提ツールの確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する', 7);
}
try {
  let browser;
  try { browser = await within('ブラウザの起動', pw.chromium.launch({ timeout: PW_MS })); } catch (e) {
    if (e instanceof Timeout || e.name === 'TimeoutError') fail('ブラウザの起動が時間切れ(1 回の上限は ' + STEP_MS / 1000 + ' 秒)', 'ほかの重い処理を止めてから、もう一度実行する', 6);
    fail('ブラウザを起動できない(' + String(e.message).split('\n')[0] + ')', 'サンドボックスがブラウザの起動を止めたときは、同じコマンドを、コマンドを実行するツールの許可の確認でユーザーの承認を受けてから、サンドボックスの外で 1 回だけ実行する', 5);
  }
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const url = require('url').pathToFileURL(path.resolve(htmlPath)).href;
  // 中の字の幅が違う要素と、外れに数えるかを決めるための事実を測る
  const measure = () => {
    const out = [];
    // 親をたどる数を抑えるため、枠の中かはここで見る
    const scrollable = (e) => { const o = getComputedStyle(e).overflowX; return o === 'auto' || o === 'scroll'; };
    document.querySelectorAll('.page *, dialog[open] *').forEach((e) => {
      // 幅が同じ要素は外れにならないので、渡さない
      if (e.scrollWidth === e.clientWidth) return;
      let inScroll = false;
      for (let p = e.parentElement; p && p.tagName !== 'DIALOG' && !inScroll; p = p.parentElement) inScroll = scrollable(p);
      const s = getComputedStyle(e);
      out.push([e.scrollWidth, e.clientWidth, (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '')) + ' ' + e.scrollWidth + 'px>' + e.clientWidth + 'px', e.getClientRects().length > 0, inScroll, s.overflowX, s.textOverflow]);
    });
    const d = document.querySelector('dialog[open]');
    return { page: document.documentElement.scrollWidth, view: innerWidth, height: document.documentElement.scrollHeight, els: out, dialogOpen: !!d, dialogOver: d ? d.scrollWidth - d.clientWidth : 0 };
  };
  // モーダルの頭の並びと、見える文のバッククォートを調べる
  const headCheck = () => {
    const q = (s) => document.querySelector('#mbody ' + s);
    const order = ['.m-id', '.m-title', '.m-target', '.m-result', '.m-date', '.m-who', '.m-env'].map(q);
    if (order.some((e) => !e)) return { missing: true };
    const all = [...document.querySelectorAll('#mbody *')];
    const tools = q('.mtools');
    const row = q('.mobj').getBoundingClientRect(), body = document.getElementById('mbody'), bs = getComputedStyle(body), inner = body.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
    const heights = ['.m-result', '.m-date', '.m-who', '.m-env'].map((k) => { const e = q(k); const lh = parseFloat(getComputedStyle(e).lineHeight) || 24; return [e.getBoundingClientRect().height, lh]; });
    // 結果の札は、まだ実行していない件だけ説明の文が続くので、その文を除いて JSON の結果と比べるため
    return { rowWidth: row.width, inner, heights, 順: order.map((e) => all.indexOf(e)), id: q('.m-id').textContent, title: q('.m-title').textContent, resultText: q('.m-result').textContent.trim().replace(/実行していない$/, ''), date: q('.m-date').textContent.trim(), who: q('.m-who').textContent.trim(), env: q('.m-env').textContent.trim(), titleTag: q('.m-title').tagName, buttons: tools ? tools.querySelectorAll('button').length : -1, text: document.getElementById('tcdlg').innerText };
  };
  // 見えている表の見出しのセルと、一覧の種類の記号の、字の箱の位置と大きさを読む
  const wrapped = () => {
    const boxes = (e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return [...range.getClientRects()].map((r) => [r.top, r.bottom, r.width, r.height]);
    };
    const out = [];
    document.querySelectorAll('.page thead th').forEach((th) => { if (th.getClientRects().length) out.push(['表の見出し「' + th.textContent.trim() + '」', boxes(th)]); });
    document.querySelectorAll('.page .tcl .tpill').forEach((p) => { if (p.getClientRects().length) out.push(['種類の記号「' + p.textContent.trim() + '」', boxes(p)]); });
    return out;
  };
  const bannedIn = (text, label, w) => fact({ 種: '語', w, 文: safe(text) }, (got) => got.map((t) => t.replace('{名}', () => label)));
  // サイドバーの項目が指す画面を、並びのとおりに全部開いて確かめるため
  const views = [...html.matchAll(/<a class="item[^"]*" href="#([^"]+)"/g)].map((m) => m[1]);
  for (const w of WIDTHS) {
    const page = await within(w + 'px の画面を作る', browser.newPage({ viewport: { width: w, height: 900 } }));
    page.setDefaultTimeout(PW_MS);
    await within(w + 'px で開く', page.goto(url));
    // 測った事実を渡し、外れかどうかと外れの文は 決まり/まとめ.sql/仕様書の確かめ.sql が決める
    const report = (label, { els, dialogOpen, dialogOver, ...r }) => fact({ 種: 'はみ出し', w, 要素: els.map(([sw, cw, , ...rest]) => [sw, cw, ...rest]) }, ({ bad, more }) => [{ 種: '画面', w, 名: label, 上限: MAX_HEIGHT, ...r, bad: bad.map((k) => els[k][2]), more, dialogOpen, dialogOver }]);
    const narrowed = (操作, n, want, 前 = '') => pass({ 種: '絞り込み', w, 操作, n, want, 前 });
    // サイドバーの項目ごとの画面を開いて測る
    for (const v of views) {
      await within(w + 'px で #' + v + ' を開く', page.evaluate((v) => { location.hash = v; }, v));
      await page.waitForTimeout(30);
      const r = await within(w + 'px の #' + v + ' を測る', page.evaluate(measure));
      report('画面「' + v + '」', r);
      const txt = await within(w + 'px の #' + v + ' の文を読む', page.evaluate(() => document.body.innerText));
      fact({ 種: '引用符', w, 文: safe(txt) }, (got) => got.map((t) => t.replace('{名}', () => v)));
      // 流す人向けの語は、描くスクリプトが決まった文を書く所だけで探す(資料と JSON から来る文を出す所は探さない)
      const fixed = await within(w + 'px の #' + v + ' の決まった文を読む', page.evaluate(() => [...document.querySelectorAll('.side:not([hidden]) .stitle, .side:not([hidden]) .sname, .side:not([hidden]) .ssub, .view:not([hidden]) .scopebar, .view:not([hidden]) .scope, .view:not([hidden])[id^="state-"], .view:not([hidden])[id^="record-"], #guide:not([hidden])')].map((e) => e.innerText).join('\n')));
      bannedIn(fixed, '画面「' + v + '」', w);
      if (w === 1280) {
        const items = await within(w + 'px の #' + v + ' の行の数を数える', page.evaluate(wrapped));
        fact({ 種: '折り返し', w, 項目: items.map((x) => x[1]) }, ({ 項目, 文 }) => [...new Set(項目.map((k) => items[k][0]))].map((x) => 文.replace(/\{(名|字)\}/g, (_, k) => (k === '名' ? v : x))));
      }
    }
    await page.evaluate((v) => { location.hash = v; }, 'cases-' + stage);
    await page.waitForTimeout(30);
    const rPage = await within(w + 'px のページを測る', page.evaluate(measure));
    if (shots) await within(w + 'px のページを撮る', page.screenshot({ path: path.join(shots, 'ページ-' + w + '.png'), fullPage: rPage.height <= MAX_HEIGHT, timeout: PW_MS }));
    // 絞り込みのボタンが、行を件数どおりに絞るか
    for (const f of ['すべて'].concat(RESULTS)) {
      const n = await within(w + 'px で「' + f + '」に絞る', page.evaluate((f) => { document.querySelector('.filters .fbtn[data-f="' + f + '"]').click(); return [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length; }, f));
      narrowed('「' + f + '」を押すと', n, f === 'すべて' ? total : counts[f], '件数の ');
    }
    await page.evaluate(() => document.querySelector('.filters .fbtn[data-f="すべて"]').click());
    if (hasScn) {
      for (const [k, id] of scnIds.concat(['']).entries()) {
        const n = await within(w + 'px でシナリオ「' + (id || 'すべて') + '」に絞る', page.evaluate((id) => { const s = document.querySelector('.sc-select'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); return [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length; }, id));
        narrowed('シナリオ「' + (id || 'すべて') + '」を選ぶと', n, want.シナリオ[k]);
      }
    }
    if (hasBiz) {
      const bizs = groupBizList.slice();
      for (const [k, b] of bizs.concat(['']).entries()) {
        const r = await within(w + 'px で業務「' + (b || 'すべて') + '」に絞る', page.evaluate((b) => { const s = document.querySelector('.biz-select'); s.value = b; s.dispatchEvent(new Event('change', { bubbles: true })); return { rows: [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length, opts: [...document.querySelector('.sc-select').options].map((o) => o.value) }; }, b));
        const inBiz = want.業務[k].行.map((i) => cases[i]);
        narrowed('業務「' + (b || 'すべて') + '」を選ぶと', r.rows, inBiz.length);
        // 選択の項目の並びによらず、選んだ業務のシナリオだけが残るかを比べるため
        const wantOpts = [''].concat([...new Set(inBiz.map((c) => c.シナリオ))].sort());
        pass({ 種: '選択', w, 業務: b || 'すべて', opts: r.opts, want: wantOpts });
        // 業務を選んだまま、結果のボタンと組み合わせる
        for (const f of RESULTS) {
          const n = await within(w + 'px で業務「' + (b || 'すべて') + '」と「' + f + '」に絞る', page.evaluate((f) => { document.querySelector('.filters .fbtn[data-f="' + f + '"]').click(); return [...document.querySelectorAll('.tc-row')].filter((r) => !r.hidden).length; }, f));
          narrowed('業務「' + (b || 'すべて') + '」と「' + f + '」を重ねると', n, want.業務[k].結果[f]);
        }
        await page.evaluate(() => document.querySelector('.filters .fbtn[data-f="すべて"]').click());
      }
    }
    // テストケースを 1 件ずつ、# の URL から直に開く
    for (const c of cases) {
      await within(w + 'px で ' + c.ID + ' を開く', page.evaluate((id) => { location.hash = id; }, c.ID));
      await page.waitForTimeout(30);
      const h = await within(w + 'px の ' + c.ID + ' の頭を測る', page.evaluate(headCheck));
      if (h.missing) { pass({ 種: 'モーダル', w, ID: c.ID, h }); continue; }
      const holdBox = await page.evaluate(() => !!document.querySelector('#mbody [data-box="hold"]'));
      const stepRows = await page.evaluate(() => document.querySelectorAll('#mbody table.steps tbody tr').length);
      const { 題, env } = expectedHead(c);
      const { rowWidth, inner, heights, buttons, text, 順, ...head } = h;
      const row = { 種: 'モーダル', w, ID: c.ID, holdBox, stepRows, 題, 結果: c.結果.結果, 実施日: c.結果.実施日 || '', 実施者: c.結果.実施者 || '', env, 手順数: c.手順.length };
      fact({ 種: '頭', w, 行の幅: rowWidth, 内の幅: inner, 高さ: heights, ボタン: buttons, 順, 文: safe(text) }, (got) => [{ ...row, h: { ...head, ...got } }]);
      report(c.ID + ' のモーダル', await within(w + 'px の ' + c.ID + ' を測る', page.evaluate(measure)));
      if (shots && c === cases[0]) await within(w + 'px のモーダルを撮る', page.screenshot({ path: path.join(shots, 'モーダル-' + w + '.png'), timeout: PW_MS }));
    }
    // Esc で閉じるか
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    const closed = await page.evaluate(() => !!document.querySelector('dialog[open]'));
    fact({ 種: '閉じる', w, 開: closed }, (got) => got);
    await page.close();
  }
  await browser.close();
  return { 画面の中身: html, 測り: judgeScreen(found) };
} catch (e) {
  if (e.案内) throw e;
  const msg = String(e.message).split('\n')[0];
  if (e instanceof Timeout || e.name === 'TimeoutError') fail('時間切れ(' + msg + '。1 回の上限は ' + STEP_MS / 1000 + ' 秒)', 'ほかの重い処理を止めてから、もう一度実行する', 6);
  // ブラウザが落ちたときの文は版で違うので、知られた 3 つの文のどれでも見分けるため
  if (/Target (crashed|closed)|Page crashed/.test(msg)) fail('ブラウザが途中で落ちた(' + msg + '。画面が重すぎるときに起こる)', 'テストケースの件数か 1 件の文の長さを減らしてから、もう一度実行する', 6);
  if (e.code) fail('画像のフォルダか画像のファイルを書けない(' + e.code + ')', '--screens に指すフォルダに書けるかを確かめてから、もう一度実行する', 8);
  fail('ブラウザで開けない(' + msg + ')', 'HTML をブラウザで開いて、読み込みの誤りを確かめてから、もう一度実行する', 8);
}
};
module.exports.expected = expected;
module.exports.expectedHead = expectedHead;
