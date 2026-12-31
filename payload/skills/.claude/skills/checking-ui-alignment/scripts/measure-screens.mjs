#!/usr/bin/env node
// 目的: 調べる画面を 1 つずつ、利用者の順に開いて測り、最初に開けた利用者の計測の結果をまとめて書く。e2e/ の一時のテストを書いて流し、画面の中で項目の位置を集め、基準の線とずれの候補を決める関数も持つ
// 引数: (e2e の中の部品の関数も持つ。import して使う)または --tmp "<一時フォルダ>" [--bare する|しない](開閉の属性がない部品を操作してよいか。既定は「しない」) [--outside yes](サンドボックスの外で流し直すときに付ける)
// 読むもの: <一時フォルダ>/調べる範囲.json、<一時フォルダ>/画面の部品の記入.json、measure-screens.mjs が読む e2e/ の一式、../references/まとめ.sql/基準の線.sql、../references/まとめ.sql/ずれの分類.sql、../references/まとめ.sql/組の条件.sql、../references/まとめ.sql/頼まれた画面か.sql、../references/まとめ.sql/画面の計測の合否.sql、../references/まとめ.sql/止まる条件.sql、../references/まとめ.sql/起動の拒み.sql、../references/まとめ.sql/画面を開けたか.sql
// 書くもの: <一時フォルダ>/計測の結果.json、<一時フォルダ>/写真/、measure-screens.mjs が書く e2e/ の一時のテスト(終わりに消す)と実行の出力
// 終了コード: 0 はすべての画面を測った。6 は測れなかった画面がある。8 は、測れた画面が 1 つもない。5 は、OS がポートの待ち受けかブラウザの起動を拒んだ。7 は、--outside yes を付けても、OS が拒んだ。2 は呼び出しの誤り(0 と 6 のほかは、標準エラーに「理由: 」と「ユーザーが次にすること: 」)
// 2 つ以上の step が使う理由: 引数の違い
import path from 'node:path';
// このファイルは、e2e の子プロセスの中からも読み込むので、静的に読み込むのは node: の物と、確かめの共有の部品だけにする
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// 1px 以下は合格、2px 以上はずれ、その間は参考(gridlines の値)。4px 以上は「見て分かる」
export const THRESHOLDS = { 合格: 1, ずれ: 2, 見て分かる: 4 };

// 位置は、画面の左上からでなく、容器の四角の端から測る。容器ごと動いたときに、線の値が変わらないようにするため
const KINDS = {
  左端: { of: (b) => b.l, from: (a) => a.l, sign: 1 },
  右端: { of: (b) => b.r, from: (a) => a.r, sign: -1 },
  左右の中心: { of: (b) => (b.l + b.r) / 2, from: (a) => (a.l + a.r) / 2, sign: 1 },
  上端: { of: (b) => b.t, from: (a) => a.t, sign: 1 },
  下端: { of: (b) => b.b, from: (a) => a.b, sign: -1 },
  上下の中心: { of: (b) => (b.t + b.b) / 2, from: (a) => (a.t + a.b) / 2, sign: 1 },
};
const round = (n) => Math.round(n * 100) / 100;

// 容器の端からの距離を、画面の上の位置に戻す(補助線を引くため)
export function positionOf(kind, value, area) {
  return KINDS[kind].from(area) + KINDS[kind].sign * value;
}

// 項目が線に乗れる位置。背景か枠を持つ項目は、中身の端と箱の端のどちらでもよい
function spots(item, kind, area) {
  const k = KINDS[kind];
  return [item.中身, item.箱].filter(Boolean).map((b) => round((k.of(b) - k.from(area)) * k.sign));
}
const nearest = (list, line) => list.reduce((a, b) => (Math.abs(b - line) < Math.abs(a - line) ? b : a));

// 1 つの容器の、そろえる組(行の始まり、列、帯)の候補を作る。どれを作るかは まとめ.sql/組の条件.sql が決める
function groups(box, entry) {
  const same = (list, sel) => (list ?? []).some((x) => x.セレクタ一覧.includes(sel));
  // 帯がそろえてよい位置は、まとめ.sql/組の条件.sql が決める
  if (box.並び === '横') return [{ 種: '帯', 組: '帯', 項目: box.項目, 上部: same(entry.上部の帯, box.セレクタ) }];
  const nested = box.項目.filter((i) => same(entry.入れ子, i.セレクタ));
  const rows = box.項目.filter((i) => !nested.includes(i));
  // 見出しは、線を決める行に数えず、決まった線と比べるだけにする
  const voters = rows.filter((i) => !same(entry.見出し, i.セレクタ));
  const out = [{ 種: '行', 組: '行の始まり', 項目: rows, 見出し以外: voters, 位置: ['左端', '左右の中心'] }];
  // 同じタグで、同じ数の子を持つ行どうしだけが、同じ列を持つ
  const shapes = new Map();
  for (const i of voters) {
    const key = `${i.タグ}/${i.列.length}`;
    shapes.set(key, [...(shapes.get(key) ?? []), i]);
  }
  for (const list of shapes.values()) {
    const n = list[0].列.length;
    for (let c = 1; c < n; c += 1) out.push({ 種: '列', 組: `${c + 1} 列目`, 項目: list.map((r) => r.列[c]), 位置: c === n - 1 ? ['右端', '左端', '左右の中心'] : ['左端', '右端', '左右の中心'] });
  }
  out.push({ 種: '入れ子', 組: '入れ子の行の始まり', 項目: nested, 位置: ['左端'], 親の列: '2 列目' });
  return out;
}

// 作る組を返す。行の組は、線を決める行を 数える に持つ
function chooseGroups(boxes, entry) {
  const list = boxes.flatMap((box, b) => groups(box, entry).map((g) => ({ box, b, g })));
  const { 組: chosen, 帯の位置 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/組の条件.sql'), inputs: { 組: { 中身: { 一覧: list.map(({ g }) => ({ 種: g.種, 上部: g.上部, 項目の数: g.項目.length, 数える数: g.見出し以外?.length ?? 0 })) } } } }).出す物;
  return list.flatMap(({ box, b, g }, n) => (chosen[n] === null ? [] : [{ box, b, g: { ...g, 位置: 帯の位置[n] ?? g.位置, 数える: g.見出し以外 && chosen[n] ? g.見出し以外 : g.項目 } }]));
}

// 組ごとの基準の線を返す。線を並べて選ぶ決まりは まとめ.sql/基準の線.sql が持ち、ここでは位置と離れを計算して渡し、返った番号から線を組み立てる
function decideLines(list, entry, saved) {
  const ids = new Map();
  const id = (k) => ids.get(k) ?? ids.set(k, ids.size).size - 1;
  const made = list.map(({ box, b, g }) => {
    const key = (p) => `${box.セレクタ}|${g.組}|${p}`;
    const near = (p) => id(`${box.親}|${g.組}|${p}`);
    const at = (p, value) => ({ 有: value !== null, 左: p === '左端', 画面: positionOf(p, value, box.四角) });
    const voters = g.数える;
    const kept = g.位置.map((p) => (saved?.has(key(p)) ? saved.get(key(p)) : undefined));
    const design = kept.some((k) => k !== undefined) ? undefined : (entry.DESIGNの線 ?? []).find((d) => d.容器の一覧.includes(box.セレクタ) && d.組 === g.組);
    const values = [];
    const positions = g.位置.map((p) => {
      const rows = voters.map((i) => spots(i, p, box.四角));
      values.push([...new Set(rows.flat())]);
      return { 鍵: near(p), 左: p === '左端', 行: rows, 値: values.at(-1).map((v) => ({ 値: v, 画面: positionOf(p, v, box.四角) })) };
    });
    return {
      key, kept, design, values,
      渡す: {
        箱: b, 容器: id(box.セレクタ), 名: id(g.組), 親の列: g.親の列 ? id(g.親の列) : null, 行の数: voters.length, 位: positions,
        前: kept.map((k, n) => (k === undefined ? null : at(g.位置[n], k.値))),
        設: design ? { ...at(design.位置, design.px), 鍵: near(design.位置) } : null,
      },
    };
  });
  const got = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/基準の線.sql'), inputs: { 組: { 中身: { 合格: THRESHOLDS.合格, 一覧: made.map((m) => m.渡す) } } } }).出す物.線;
  const out = [];
  for (const [n, o] of got.entries()) {
    const { g } = list[n];
    const { key, kept, design, values } = made[n];
    if ('親' in o) out.push({ 位置: '左端', 値: out[o.親].値, 根拠: '親の行の 2 列目の線(1 列分の字下げ)', 合う数: null });
    else if ('前' in o) out.push({ ...kept[o.前], 位置: g.位置[o.前] });
    else if ('設' in o) out.push({ 位置: design.位置, 値: design.px, 根拠: 'DESIGN.md が決めた線', 合う数: null });
    else if ('v' in o) out.push({ 位置: g.位置[o.p], 値: values[o.p][o.v], 根拠: o.隣 ? '隣の容器と共有する線' : '半分を超える項目が乗る線', 合う数: o.数 });
    else out.push({ 位置: g.位置[o.p], 値: null, 候補の線: o.候.map(([v, count]) => ({ px: values[o.p][v], 項目の数: count })) });
  }
  return out;
}

// boxes は collect の結果、entry はその画面の画面の部品の記入(セレクタを、画面の要素の一覧に直したもの)、saved は前の一覧の線(調べ直しのときだけ)
export function findCandidates(boxes, entry = {}, saved = null) {
  const lines = [];
  const found = [];
  const undecided = [];
  const list = chooseGroups(boxes, entry);
  const decided = decideLines(list, entry, saved);
  // 線が決まった組は、項目ごとの今の位置と線からの px を計算し、分け方は まとめ.sql/ずれの分類.sql が決める
  const measured = list.map(({ box, g }, n) => {
    const line = decided[n];
    if (line.値 === null) return { 有: false, 候補の線の数: line.候補の線.length };
    const at = g.項目.map((i) => nearest(spots(i, line.位置, box.四角), line.値));
    return { 有: true, at, 差: at.map((now) => round(now - line.値)) };
  });
  const kinds = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/ずれの分類.sql'), inputs: { 差: { 中身: { 合格: THRESHOLDS.合格, ずれ: THRESHOLDS.ずれ, 一覧: measured.map(({ at, ...rest }) => rest) } } } }).出す物.分類;
  for (const [n, { box, g }] of list.entries()) {
    const line = decided[n];
    const where = { 容器: box, 組: g.組, 位置: line.位置, 項目の数: g.項目.length };
    if (line.値 === null) {
      if (kinds[n] === '決めてほしい線') found.push({ ...where, 種類: kinds[n], 候補の線: line.候補の線, 項目の一覧: g.項目.map((i) => ({ 項目: i, 今の位置: spots(i, line.位置, box.四角)[0] })) });
      else undecided.push({ 容器: box.セレクタ, 組: g.組 });
      continue;
    }
    lines.push({ 容器: box.セレクタ, 組: g.組, 位置: line.位置, 値: line.値, 根拠: line.根拠, 合う数: line.合う数, 項目の数: g.項目.length });
    for (const [k, i] of g.項目.entries()) {
      if (kinds[n][k] === null) continue;
      found.push({ ...where, 種類: kinds[n][k], 線: line.値, 線の根拠: line.根拠, 合う数: line.合う数, 項目: i, 今の位置: measured[n].at[k], px: measured[n].差[k] });
    }
  }
  return { 線: lines, 候補: found, 線が決まらない組: undecided };
}

// ページの中で実行するので、外の変数を使わない
export function collect(asked) {
  const SKIP = ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'CANVAS', 'HEAD', 'OPTION'];
  const visible = (e) => {
    const s = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return !SKIP.includes(e.tagName) && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1;
  };
  // 中の文字の位置でなく、見える四角の端でそろえる要素
  const solid = (e) => ['svg', 'IMG', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'VIDEO'].includes(e.tagName);
  // 背景か枠を持つ要素は、四角の端も人の目に見える
  const paints = (e) => {
    const s = getComputedStyle(e);
    return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || ['Left', 'Right', 'Top', 'Bottom'].some((d) => parseFloat(s[`border${d}Width`]) > 0 && s[`border${d}Style`] !== 'none');
  };
  const box = (r) => ({ l: r.left + scrollX, r: r.right + scrollX, t: r.top + scrollY, b: r.bottom + scrollY });
  const join = (a, b) => (a ? { l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) } : b);
  const content = (e) => {
    if (solid(e)) return box(e.getBoundingClientRect());
    let out = null;
    for (const n of e.childNodes) {
      if (n.nodeType === 3 && n.data.trim()) {
        const g = document.createRange();
        g.selectNodeContents(n);
        for (const r of g.getClientRects()) if (r.width >= 0.5 && r.height >= 0.5) out = join(out, box(r));
      } else if (n.nodeType === 1 && visible(n)) {
        const c = content(n);
        if (c) out = join(out, c);
      }
    }
    return out;
  };
  // 背景か枠を持つ、いちばん外側の四角。自分が持たないときは、最初の子をたどる
  const painted = (e) => {
    for (let n = e, i = 0; n && i < 4; n = [...n.children].find(visible), i += 1) if (paints(n) || solid(n)) return box(n.getBoundingClientRect());
    return null;
  };
  const selector = (e) => {
    const parts = [];
    for (let n = e; n && n !== document.documentElement; n = n.parentElement) {
      if (n.id && document.querySelectorAll(`#${CSS.escape(n.id)}`).length === 1) { parts.unshift(`#${CSS.escape(n.id)}`); break; }
      const same = [...n.parentElement.children].filter((c) => c.tagName === n.tagName);
      parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
    }
    return parts.join(' > ');
  };
  // 字下げと改行の違いで呼び名が変わらないように、文字の中の空白の連続を 1 つにする。文字のない要素は null にする
  const about = (e) => ({ セレクタ: selector(e), タグ: e.tagName.toLowerCase(), クラス: [...e.classList].slice(0, 6), 文字: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) || null });
  const item = (e) => {
    const c = content(e);
    return c && { ...about(e), 中身: c, 箱: painted(e), 四角: box(e.getBoundingClientRect()) };
  };
  const out = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (e.closest('svg') || !visible(e)) continue;
    // absolute と fixed の子は、並びの外に置かれるので、並びに数えない
    const kids = [...e.children].filter((k) => visible(k) && !['absolute', 'fixed'].includes(getComputedStyle(k).position));
    const items = kids.map((k) => ({ k, i: item(k) })).filter((x) => x.i);
    if (items.length < 3) continue;
    const pairs = items.slice(1).map((x, n) => [items[n].i.四角, x.i.四角]);
    const tall = pairs.every(([a, b]) => b.t >= a.b - 1);
    const wide = pairs.every(([a, b]) => b.l >= a.r - 1 && Math.min(a.b, b.b) > Math.max(a.t, b.t));
    if (!tall && !wide) continue;
    out.push({
      ...about(e),
      並び: tall ? '縦' : '横',
      四角: box(e.getBoundingClientRect()),
      親: e.parentElement ? selector(e.parentElement) : '',
      項目: items.map(({ k, i }) => ({ ...i, 列: tall ? [...k.children].filter(visible).map(item).filter(Boolean) : [] })),
    });
  }
  // 記入のセレクタを、この集まりのセレクタの書き方に直す。書き方の誤りは、0 件として返す
  const found = {};
  for (const s of asked) { try { found[s] = [...document.querySelectorAll(s)].filter(visible).map(selector); } catch { found[s] = []; } }
  return { 容器: out, 解いたセレクタ: found };
}

// ページの中で実行するので、外の変数を使わない
export function readState() {
  return {
    パス: location.pathname,
    見出し: [document.title, ...[...document.querySelectorAll('h1, h2')].map((e) => e.textContent.trim())].join('\n').slice(0, 500),
    // 本文の長さを、改行や字下げの違いによらず数えられるように、空白の連続を 1 つにする
    本文: (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
    パスワード欄: [...document.querySelectorAll('input[type="password"]')].some((e) => e.getBoundingClientRect().width > 0),
  };
}

// ページの中で実行するので、外の変数を使わない。lines は { 向き: '縦' か '横', 位置: px, 色 }、marks は { 四角, 番号 }
export function drawLines({ area, lines, marks }) {
  document.getElementById('ui-alignment-overlay')?.remove();
  const root = document.createElement('div');
  root.id = 'ui-alignment-overlay';
  root.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
  const add = (css, text = '') => { const d = document.createElement('div'); d.style.cssText = `position:absolute;box-sizing:border-box;${css}`; d.textContent = text; root.append(d); };
  for (const x of lines) add(x.向き === '縦' ? `left:${x.位置 - 0.5}px;top:${area.t}px;width:1px;height:${area.b - area.t}px;background:${x.色}` : `top:${x.位置 - 0.5}px;left:${area.l}px;height:1px;width:${area.r - area.l}px;background:${x.色}`);
  for (const m of marks) {
    add(`left:${m.四角.l - 1}px;top:${m.四角.t - 1}px;width:${m.四角.r - m.四角.l + 2}px;height:${m.四角.b - m.四角.t + 2}px;outline:1px dashed #d00000`);
    // 札が容器の右にはみ出すときは、隣の文字を隠さないように、項目の左に置く
    const at = m.四角.r + 40 > area.r ? Math.max(area.l, m.四角.l - 38) : m.四角.r + 3;
    add(`left:${at}px;top:${m.四角.t - 2}px;font:bold 11px/14px sans-serif;color:#fff;background:#d00000;padding:0 3px;white-space:nowrap`, m.番号);
  }
  document.body.append(root);
  return true;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEST_FILE = path.join(HERE, '..', 'assets', '画面を測る.e2e.ts');
export const NEEDED = ['e2e.config.ts', 'lib/run-e2e.mjs', 'lib/users.mjs'];
export const missingFiles = (e2e) => NEEDED.filter((f) => !fs.existsSync(path.join(e2e, f)));

// 権限のグループ(なければ名前)ごとに、最初の 1 人の名前を返す。all のときは、全員の名前を返す
export async function listUsers(e2e, { all = false } = {}) {
  const mod = await import(pathToFileURL(path.join(e2e, 'lib', 'users.mjs')).href);
  if (all) return (mod.loginUsers ?? mod.users ?? []).map((u) => u.name);
  const groups = new Map();
  for (const u of mod.loginUsers ?? mod.users ?? []) if (!groups.has(u.role || u.name)) groups.set(u.role || u.name, u.name);
  return [...groups.values()];
}

// SQL の字は NUL で切れ、片方だけのサロゲートは別の字になるので、all にない私用領域の字に替えて渡し(send)、戻った字を元に戻す(restore)
function swapper(all) {
  const { 替える: send, 戻す: restore } = 字を替える(all);
  return { send, restore };
}

// 頼まれた画面でないときは理由を返し、頼まれた画面のときは null を返す。合否と理由の文は、決まり まとめ.sql/頼まれた画面か.sql が決める。
export function wrongScreen(screen, state) {
  const given = { 依頼: screen, パス: state.パス, 見出し: String(state.見出し), 本文: typeof state.本文 === 'string' ? state.本文 : '' };
  const { send, restore } = swapper(Object.values(given).join(''));
  // 本文の長さは、絵文字の数え方が SQL と違うので、ここで数える
  const 中身 = { ...Object.fromEntries(Object.entries(given).map(([k, v]) => [k, send(v)])), パスワード欄: Boolean(state.パスワード欄), 本文の長さ: state.本文?.length ?? null };
  中身.本文の欠け = state.本文 === null || state.本文 === undefined ? String(state.本文) : null;
  const { 問題: [p], 出す物: { 理由 } } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/頼まれた画面か.sql'), inputs: { 画面: { 中身 } } });
  if (p) throw new TypeError(p.理由);
  return 理由 && restore(理由);
}

// 計測のあとの合否を返す。合否と文は、決まり まとめ.sql/画面の計測の合否.sql が決める。止まる は { 理由, 次, 終了 } か null、行 は開けない画面を知らせる行
export function judgeMeasured(screens) {
  const { send, restore } = swapper(screens.map((s) => `${s.パス}${s.理由}`).join(''));
  const 中身 = screens.map((s) => ({ パス: send(`${s.パス}`), 開けた: Boolean(s.開けた), 理由: send(`${s.理由}`) }));
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/画面の計測の合否.sql'), inputs: { 画面: { 中身 } } });
  return { 止まる: p ? { 理由: restore(p.理由), 次: p.直し方, 終了: p.終了 } : null, 行: 出す物.行.map(restore), 終了: 出す物.終了 };
}

// 止まるかと終了コードを返す。合否と文は、決まり まとめ.sql/止まる条件.sql が決める。止まる は { 理由, 次, 終了 } か null
export function stopOf(事実) {
  const { send, restore } = swapper(Object.values(事実).filter((x) => typeof x === 'string').join(''));
  const 中身 = Object.fromEntries(Object.entries(事実).map(([k, x]) => [k, typeof x === 'string' ? send(x) : x]));
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/止まる条件.sql'), inputs: { 条件: { 中身 } } });
  return { 止まる: p ? { 理由: restore(p.理由), 次: p.直し方, 終了: p.終了 } : null, 終了: 出す物.終了 };
}

// 時間の上限では、e2e とアプリとブラウザの、子のプロセスもまとめて止める
function runTest(e2e, testPath, jobPath, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(e2e, 'lib', 'run-e2e.mjs'), 'run', testPath], { cwd: e2e, env: { ...process.env, UI_ALIGNMENT_JOB: jobPath }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let text = '';
    const keep = (d) => { text = (text + d).slice(-200000); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { if (process.platform === 'win32') child.kill('SIGKILL'); else process.kill(-child.pid, 'SIGKILL'); } catch { /* すでに終わっている */ }
    }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); resolve({ end: `起動できない(${e.message})`, text }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ end: timedOut ? '時間の上限を超えた' : `終了コード ${code}`, text }); });
  });
}

// 1 人の利用者で、画面 1 つを測る。job は { 画面, 利用者, 幅の一覧, 記入, 前の線, 写真の頭 }
export async function measureScreen({ e2e, tmp, job, timeoutMs = 150000 }) {
  const id = randomBytes(6).toString('hex');
  const cases = path.join(e2e, 'cases');
  const madeCases = !fs.existsSync(cases);
  const dir = path.join(cases, `ui-alignment-${id}`);
  const jobPath = path.join(tmp, `.job-${id}.json`);
  const rawPath = path.join(tmp, `.raw-${id}.json`);
  const photos = path.join(tmp, '写真');
  try {
    fs.mkdirSync(photos, { recursive: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(TEST_FILE, path.join(dir, 'measure.e2e.ts'));
    fs.writeFileSync(jobPath, JSON.stringify({ ...job, 書く先: rawPath, 写真のフォルダ: photos, 線を決める部品: pathToFileURL(path.join(HERE, 'measure-screens.mjs')).href, 画面を見分ける部品: pathToFileURL(path.join(HERE, 'measure-screens.mjs')).href, 集める関数: collect.toString(), 状態の関数: readState.toString(), 線を引く関数: drawLines.toString() }));
    const run = await runTest(e2e, `cases/ui-alignment-${id}/measure.e2e.ts`, jobPath, timeoutMs);
    if (fs.existsSync(rawPath)) return JSON.parse(fs.readFileSync(rawPath, 'utf8'));
    // OS の拒みかは、決まり まとめ.sql/起動の拒み.sql が決める
    const lines = run.text.split('\n');
    const { 番号 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/起動の拒み.sql'), inputs: { 出力: { 中身: { 行: lines.map((l) => l.replaceAll('\0', ' ')) } } } }).出す物;
    if (番号 !== null) return { 止められた: lines[番号].trim().slice(0, 200) };
    // e2e の出力は利用者の ID を含むことがあるので、終わり方だけを理由にする
    const { send, restore } = swapper(run.end);
    const { 結果なし } = openRule({ 終わり方: send(run.end) });
    return { ...結果なし, 理由: restore(結果なし.理由) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(jobPath, { force: true });
    fs.rmSync(rawPath, { force: true });
    if (madeCases && fs.existsSync(cases) && fs.readdirSync(cases).length === 0) fs.rmdirSync(cases);
  }
}

export const WIDTHS = [1440, 390];
// コマンドを実行するツールの上限の 10 分より先に、測れた分を書いて終わるため
const BUDGET_MS = 540000;

// 画面を開くかと、開けた画面に数えるかは、決まり まとめ.sql/画面を開けたか.sql が決める
const openRule = (中身) => judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/画面を開けたか.sql'), inputs: { 画面: { 中身 } } }).出す物;

export async function measureAll({ scope, form, bare, tmp, lines = null, head = '', open = measureScreen, now = Date.now }) {
  const start = now();
  const screens = [];
  for (const s of scope.画面の一覧) {
    // 「決まらない」は、測る材料でないので渡さない(1 件以上あるときは、references/まとめ.sql/部品の確かめ.sql が先に止める)
    const { id: _, 決まらない: __, ...entry } = form.画面.find((x) => x.id === s.id);
    const base = { id: s.id, パス: s.パス, 名前: s.名前, 記入: entry };
    const reasons = [];
    let done = null;
    for (const [n, user] of scope.利用者の一覧.entries()) {
      const left = BUDGET_MS - (now() - start);
      const { 打ち切り } = openRule({ 残り: left });
      if (打ち切り !== null) { reasons.push(打ち切り); break; }
      const r = await open({ e2e: scope.e2eのフォルダ, tmp, timeoutMs: Math.min(150000, left), job: { 画面: s.パス, 利用者: user, 幅の一覧: WIDTHS, 記入: entry, 前の線: lines, 属性がない操作: bare, 写真の頭: `${head}${s.id}-${n + 1}` } });
      if (r.止められた) return { denied: r.止められた };
      const wrong = r.状態 ? wrongScreen(s.パス, r.状態) : null;
      const { 開けた, 元 } = openRule({ 開けた: Boolean(r.開けた), 理由あり: Boolean(r.理由), 理由がある: r.理由 != null, 照合で外れた: wrong !== null });
      if (開けた) { done = { ...base, 利用者: user, 開けた: true, 理由: null, 測った状態: r.測った状態, 開けなかった部品: r.開けなかった部品 }; break; }
      reasons.push(`${user}: ${元 === '照合' ? wrong : 元 === '計測' ? r.理由 : 元}`);
    }
    screens.push(done ?? { ...base, 利用者: null, 開けた: false, 理由: reasons.join('、'), 測った状態: [], 開けなかった部品: [] });
  }
  return { 属性がない操作: bare, 画面: screens };
}

async function main({ TempError, parseArgs, receive, send }) {
  const a = parseArgs(process.argv.slice(2), 'node scripts/measure-screens.mjs --tmp "<一時フォルダ>" [--bare する|しない] [--outside yes]', ['tmp', 'bare', 'outside']);
  const bare = a.bare[0] ?? 'しない';
  if (!['する', 'しない'].includes(bare)) throw new TempError(`引数 --bare の値「${bare}」が、「する」と「しない」のどちらでもない`);
  const scope = receive('調べる範囲', path.join(a.tmp, '調べる範囲.json'));
  const result = await measureAll({ scope, form: receive('画面の部品の記入', path.join(a.tmp, '画面の部品の記入.json')), bare, tmp: a.tmp });
  const { 止まる: denied } = stopOf({ 場面: '拒み', 拒んだ: result.denied ? `${result.denied}` : null, 外: a.outside[0] === 'yes' });
  if (denied) throw new TempError(denied.理由, denied.次, denied.終了);
  send('計測の結果', path.join(a.tmp, '計測の結果.json'), result);
  const { 止まる, 行, 終了 } = judgeMeasured(result.画面);
  if (止まる) throw new TempError(止まる.理由, 止まる.次, 止まる.終了);
  for (const line of 行) console.log(line);
  return 終了;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) {
  // alignment-list.mjs はこのファイルを読むので、待たずに読み込み、このファイルの読み込みを先に終える
  import('./alignment-list.mjs').then((parts) => parts.runMain(() => main(parts)));
}
