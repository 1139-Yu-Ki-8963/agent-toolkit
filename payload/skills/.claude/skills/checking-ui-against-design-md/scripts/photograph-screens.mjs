#!/usr/bin/env node
// 目的: アプリのリポジトリの e2e/ のログインの状態で画面のパスを開き、画面の写真を撮って、一時フォルダの 写真の一覧.json と 写真/ に書く。5 つの動作を持つ。prepare は、写真を撮れる前提(画面のパス、e2e/ の仕組み)を確かめ、前提がそろえば権限の材料を集めて、写真の一覧.json を書く。権限の材料 は、権限の材料だけを集める(e2e/info/準備情報.json のアカウントの権限のグループとその出典の行、利用者の名前と権限のグループ、アプリのリポジトリの文書(.md、.mdx、.txt、.adoc、.rst)の中で画面のパスを持つ行。行は前後 2 行つきで、1 画面で 20 行まで。node_modules、vendor、.git、design-inventory-results などのフォルダの下は除く)。前と後は、画面ごとに、画面の権限.json の権限のグループの利用者を順に試して開き、直す前と直したあとの写真を 1 枚ずつ撮る(後は、前に開けた利用者で開く)。画面の写真を撮って測る動作(引数 `照合`)は、画面ごとに、画面の権限.json の権限のグループの利用者(決まらない画面は、ログインできるすべての利用者)を順に試し、開けた利用者で、幅 1440、768、375 で写真を撮り、要素ごとの計算された見た目を測って、一時フォルダの 測った値.json に書く
// 引数: prepare か 権限の材料 のあとに "<プロジェクトのフォルダ>" "<一時フォルダのパス>" "<画面のパス>"... か、前 か 後 か 照合 のあとに "<プロジェクトのフォルダ>" "<一時フォルダのパス>"
// 読むもの: <プロジェクトのフォルダ>/e2e/(lib/run-e2e.mjs と e2e.config.ts と lib/users.mjs の利用者の名前と権限のグループだけ。ID とパスワードは読み出さない。prepare と 権限の材料 は info/準備情報.json も)、アプリのリポジトリの文書(prepare と 権限の材料)、<一時フォルダのパス>/画面の権限.json と 写真の一覧.json(前と後と照合)、<一時フォルダのパス>/直しの案.json(後だけ。書き換えたファイルがあるか)、references/ の 権限の材料.schema.json と 写真の一覧.schema.json と 画面の権限.schema.json と 測定の生の結果.schema.json(open-screen.mjs の一時のテストが書いた JSON を、読む直前に確かめる)と、あるときだけ 直しの案.schema.json(後)と 測った値.schema.json(照合)
// 書くもの: <一時フォルダのパス>/写真の一覧.json、<一時フォルダのパス>/写真/(前-<番号>.png、後-<番号>.png、照合のときは <画面の番号>-<幅>.png)、照合のときは <一時フォルダのパス>/測った値.json。prepare と 権限の材料 は、<一時フォルダのパス>/権限の材料.json も書く。権限の材料 は、標準出力に {"権限のグループの数", "利用者の数", "候補の行の数"} を出す。標準出力に 1 行の JSON。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は写真を撮れる状態か、撮った。1 は照合で画面を開けない。2 は呼び出しの誤りか、読めない。5 は写真の確かめをしない(画面のパスがない、画面のパスが / で始まらない、e2e/ がない、どの利用者でも開けない、書き換えたファイルがない。理由は 写真の一覧.json の欄「理由」と標準エラー)。6 は後で、直したあとに開けなくなった画面がある(開けなかった画面に理由を書いた)
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync, runShape as checkShape, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { listLoginUsers, openScreen } from '../../共通/scripts/open-screen.mjs';
import { normalizeColor } from '../../共通/scripts/screen-collect.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 直す前と直したあとを比べる写真の大きさ。1 つの大きさで撮る
const PHOTO_SIZE = { width: 1280, height: 800 };
// 照合で撮る、パソコン、タブレット、スマホの代表の幅。高さは、幅によらず 900 とする
export const WIDTHS = [1440, 768, 375];
// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => p.split(path.sep).join('/');
const num = (n) => String(n).padStart(3, '0');

// 事実を まとめ.sql/写真の合否.sql に渡して、合否か理由の文を得る。NUL と片方だけのサロゲートは SQL を通すと変わるので、事実にない私用領域の字に替えて渡し、戻った字で元に戻す
function decide(facts) {
  const { 替える, 戻す } = 字を替える(facts);
  const sent = 替える(facts);
  const { 値 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/写真の合否.sql'), inputs: { 事: { 中身: sent } } }).出す物;
  return 戻す(値);
}

// 形のファイル(references/)で確かめる。合否と文は まとめ.sql/写真の合否.sql が決め、止めるときはその文の Error を投げる。任意 は、形のファイルがないときに確かめないこと
function mustFit(schemaName, file, 任意 = false) {
  const schema = path.join(HERE, '..', 'references', `${schemaName}.schema.json`);
  const r = checkShape(schema, file);
  const reason = decide({ 問い: '形', 名: path.basename(file), 形の名: schemaName, 任意, 形がある: fs.existsSync(schema), code: r.code, lines: r.lines });
  if (reason !== null) throw new Error(reason);
}

// open-screen.mjs の一時のテストは別のプロセスが書くので、壊れた結果を写真や測った値に使わないように、読む直前に形を確かめる
const checkRaw = (file) => mustFit('測定の生の結果', file);

export function writeList(tmp, list) {
  const file = path.join(tmp, '写真の一覧.json');
  fs.writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`);
  mustFit('写真の一覧', file);
}

// 2 本のスキル(checking-ui-against-design-md と fixing-ui-against-design-md)が同じ中身で使うので、そのスキルが使わない動作の形のファイル(照合の 測った値、後の 直しの案)は、スキルのフォルダにないことがある。あるときだけ確かめる
const mustFitIfHere = (schemaName, file) => mustFit(schemaName, file, true);

export function readList(tmp) {
  mustFit('写真の一覧', path.join(tmp, '写真の一覧.json'));
  return JSON.parse(fs.readFileSync(path.join(tmp, '写真の一覧.json'), 'utf8'));
}

// 画面ごとに試す利用者の順を決める。権限のグループがあるときは、そのグループの利用者だけ。決まらないときは、すべての利用者
export function candidates(users, group) {
  return group === null ? users : users.filter((u) => u.role === group);
}

function screensOf(tmp) {
  mustFit('画面の権限', path.join(tmp, '画面の権限.json'));
  const access = JSON.parse(fs.readFileSync(path.join(tmp, '画面の権限.json'), 'utf8'));
  return [...access.判定した画面.map((s) => ({ 画面のパス: s.画面のパス, group: s.権限のグループ })), ...access.決まらない画面.map((s) => ({ 画面のパス: s.画面のパス, group: null }))];
}

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'design-inventory-results', 'vendor', '.next', 'work']);
export const MAX_LINES_PER_SCREEN = 20;
function docFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      // 人が書く文書だけを読むため、文書の拡張子で見分ける。
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name)); } else if (/\.(md|mdx|txt|adoc|rst)$/i.test(e.name)) out.push(path.join(dir, e.name));
    }
  };
  walk(root);
  // 実行する PC によらず、20 行の上限で残る行を同じにするため、パスの名前の順に並べる。
  return out.sort();
}

// 文書の行のうち、画面のパスを持つ行を、画面ごとに集める。引用は 1 行の文字列
export function findLines(project, screens) {
  // 改行の種類によらず同じ行の番号になるように、CRLF と LF の両方で分ける。
  const files = docFiles(project).map((f) => ({ rel: slash(path.relative(project, f)), lines: fs.readFileSync(f, 'utf8').split(/\r?\n/) }));
  return screens.map((screen) => {
    const 候補 = [];
    for (const f of files) {
      f.lines.forEach((line, i) => {
        if (line.trim() !== '' && line.includes(screen) && 候補.length < MAX_LINES_PER_SCREEN) {
          候補.push({ ファイル: f.rel, 行: i + 1, 引用: line, 前後の行: f.lines.slice(Math.max(0, i - 2), i + 3) });
        }
      });
    }
    return { 画面のパス: screen, 候補 };
  });
}

// 画面ごとに開ける権限のグループを決める材料を、一時フォルダの 権限の材料.json に書く。戻りは { status, summary, stderr }
export async function collectSources({ e2e, project, tmp, screens }) {
  try {
    const text = fs.readFileSync(path.join(e2e, 'info', '準備情報.json'), 'utf8');
    let info;
    // JSON として読めないときの文と終了コードは まとめ.sql/写真の合否.sql が決める
    try { info = JSON.parse(text); } catch (e) { return decide({ 問い: '準備情報の読み', 誤り: e.message }); }
    const roles = (info.categories?.アカウント?.roles ?? []).map((r) => ({ 名前: r.name, 説明: r.description ?? '', 出典: (r.evidence ?? []).map((x) => ({ ファイル: x.source?.file, 行: x.source?.line })).filter((x) => x.ファイル) }));
    const users = await listLoginUsers(e2e);
    const lines = findLines(project, screens);
    const file = path.join(tmp, '権限の材料.json');
    fs.writeFileSync(file, `${JSON.stringify({ 権限のグループ: roles, 利用者: users.map((u) => ({ 名前: u.name, 権限のグループ: u.role })), 画面ごとの候補の行: lines }, null, 2)}\n`);
    mustFit('権限の材料', file);
    return { status: 0, summary: { 権限のグループの数: roles.length, 利用者の数: users.length, 候補の行の数: lines.reduce((n, s) => n + s.候補.length, 0) } };
  } catch (e) {
    return { status: 2, stderr: `${止まる文(`権限の材料の集めが止まった(${String(e?.message ?? e).split('\n')[0]})。`, 'e2e/info/準備情報.json と e2e/lib/users.mjs を確かめてから、もう一度依頼する。')}\n` };
  }
}

// 前提を確かめて 写真の一覧.json を書く。戻りは { code, list, reason }
export async function prepare({ project, tmp, screens, collect }) {
  const e2e = path.join(project, 'e2e');
  const base = { 確かめる: false, 理由: null, e2e: slash(e2e), 画面のパス: screens.filter((x) => x.startsWith('/')), 画面: [], 開けなかった画面: [], 元に戻した番号: [], 元に戻したファイル: [], 写真の保存先: null };
  const facts = { 問い: '前提', 画面: screens, e2e: slash(e2e), 流す: fs.existsSync(path.join(e2e, 'lib', 'run-e2e.mjs')), 設定: fs.existsSync(path.join(e2e, 'e2e.config.ts')) };
  // 権限の材料は、ほかの前提がそろうときだけ集める
  let reason = decide(facts);
  if (reason === null) {
    const r = await (collect ?? collectSources)({ project, e2e, tmp, screens });
    reason = decide({ ...facts, 集め: { status: r.status, stderr: String(r.stderr ?? '') } });
  }
  const list = { ...base, 確かめる: reason === null, 理由: reason };
  writeList(tmp, list);
  return { code: reason === null ? 0 : 5, list, reason };
}

// 直す前の写真(前)か直したあとの写真(後)を撮る。open は、画面を開く関数(テストで差し替える)
export async function photographBeforeAfter({ mode, project, tmp, open = openScreen, users }) {
  const list = readList(tmp);
  if (!list.確かめる) return { code: 5, list, reason: list.理由 };
  const e2e = list.e2e;
  const outDir = path.join(tmp, '写真');
  fs.mkdirSync(outDir, { recursive: true });
  if (mode === '前') {
    const all = users ?? await listLoginUsers(e2e);
    list.画面 = [];
    list.開けなかった画面 = [];
    let n = 0;
    for (const s of screensOf(tmp)) {
      n += 1;
      const reasons = [];
      let done = null;
      const tried = candidates(all, s.group);
      for (const u of tried) {
        const name = `前-${num(n)}`;
        const r = await open({ e2eDir: e2e, screen: s.画面のパス, user: u.name, outDir, name, projectDir: project, measure: false, checkRaw, ...PHOTO_SIZE });
        fs.rmSync(path.join(outDir, `${name}.json`), { force: true });
        if (r.code === 0) { done = { u, name }; break; }
        reasons.push(`${u.name}: ${r.reason}`);
        fs.rmSync(path.join(outDir, `${name}.png`), { force: true });
      }
      if (done) list.画面.push({ 画面のパス: s.画面のパス, 利用者: done.u.name, 権限のグループ: s.group ?? (done.u.role || null), 前の写真: `写真/${done.name}.png`, 後の写真: null });
      else list.開けなかった画面.push({ 画面のパス: s.画面のパス, 理由: decide({ 問い: '前で開けない', 試した数: tried.length, group: s.group === null ? null : `${s.group}`, 理由の並び: reasons }) });
    }
    const closed = decide({ 問い: '前の写真', 開けなかった: list.開けなかった画面 });
    if (closed !== null) {
      list.確かめる = false;
      list.理由 = closed;
    }
    writeList(tmp, list);
    return { code: list.確かめる ? 0 : 5, list, reason: list.理由 };
  }
  // 書き換えたファイルがないときは、写真を撮らない
  mustFitIfHere('直しの案', path.join(tmp, '直しの案.json'));
  const plan = JSON.parse(fs.readFileSync(path.join(tmp, '直しの案.json'), 'utf8'));
  const unwritten = decide({ 問い: '書き換え', ある: (plan.files ?? []).some((f) => decide({ 問い: '書くか', 状態: f.status })) });
  if (unwritten !== null) return { code: 5, list, reason: unwritten };
  for (const s of list.画面) s.後の写真 = null;
  let n = 0;
  for (const s of list.画面) {
    n += 1;
    const name = `後-${num(n)}`;
    const r = await open({ e2eDir: e2e, screen: s.画面のパス, user: s.利用者, outDir, name, projectDir: project, measure: false, checkRaw, ...PHOTO_SIZE });
    fs.rmSync(path.join(outDir, `${name}.json`), { force: true });
    if (r.code === 0) s.後の写真 = `写真/${name}.png`;
    else {
      fs.rmSync(path.join(outDir, `${name}.png`), { force: true });
      list.開けなかった画面.push({ 画面のパス: s.画面のパス, 理由: decide({ 問い: '直したあとで開けない', 理由: `${r.reason}` }) });
    }
  }
  writeList(tmp, list);
  // 前の写真で開けなかった画面を除き、直したあとに開けなくなった画面だけを数えるため、理由の頭の語で見分ける。
  const broken = decide({ 問い: '直したあと', 開けなかった: list.開けなかった画面 });
  if (broken !== null) return { code: 6, list, reason: broken };
  return { code: 0, list, reason: null };
}

// 色の文字列(#rrggbb か rgb か rgba。open-screen.mjs の測った値は、不透明な色を #rrggbb で持つ)を { r, g, b, a } にする。読めないときは null
function rgba(text) {
  // open-screen.mjs は、同じ色を同じ文字列で比べられるように、不透明な色だけを #rrggbb で書くため、rgb の形と分けて読む
  const h = String(text).trim().match(/^#([0-9a-f]{6})$/i);
  if (h) return { r: parseInt(h[1].slice(0, 2), 16), g: parseInt(h[1].slice(2, 4), 16), b: parseInt(h[1].slice(4, 6), 16), a: 1 };
  // #rrggbb では透明度を表せず、open-screen.mjs が半透明の色を rgba で残すため、数値の並びと、あるときだけの透明度を読む(区切りは、ブラウザの版で、読点か空白か / に分かれる)
  const m = String(text).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/);
  return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
}

// WCAG 2.2 の relative luminance と contrast ratio の式
function ratioOf(fg, bg) {
  const ch = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  const a = lum(fg);
  const b = lum(bg);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}

const selectorOf = (e) => e.タグ + e.クラス.map((c) => `.${c}`).join('');

// open-screen.mjs の測った結果から、文字を持つ要素の文字の色と背景の色の比(contrast)と、ページの背景(page_background)を作る。背景が透明か半透明の要素は、上の要素の背景を測っていないので、比を null にする
export function toContrast(result) {
  const contrast = [];
  for (const e of result.要素) {
    if (!e.文字 || !e.見た目?.文字の色?.値) continue;
    const fg = rgba(e.見た目.文字の色.値);
    const bg = rgba(e.見た目.背景の色?.値 ?? '');
    const base = { selector: selectorOf(e), text: e.文字.slice(0, 40), kind: '文字', color: normalizeColor(e.見た目.文字の色.値) };
    if (!fg || fg.a < 1) contrast.push({ ...base, ratio: null, reason: '半透明の文字の色' });
    else if (!bg || bg.a < 1) contrast.push({ ...base, ratio: null, reason: '背景の色が透明か半透明で、上の要素の背景を測っていない' });
    else contrast.push({ ...base, background: normalizeColor(e.見た目.背景の色.値), ratio: ratioOf(fg, bg) });
  }
  const body = result.要素.find((e) => e.タグ === 'body') ?? result.要素.find((e) => e.タグ === 'html');
  const page = body ? rgba(body.見た目?.背景の色?.値 ?? '') : null;
  return { contrast, page_background: page && page.a === 1 ? normalizeColor(body.見た目.背景の色.値) : null };
}

// 同じタグ、クラス、種別の属性、見た目の要素を 1 件にまとめ、数を持たせる(レビュアーが全文読める大きさにするため)。文字と祖先のタグは、最初の 1 件のものを持つ
export function groupElements(elements) {
  const groups = new Map();
  for (const e of elements) {
    const key = JSON.stringify([e.タグ, e.クラス, e.種類の属性, e.独自のタグ, e.見た目]);
    if (groups.has(key)) groups.get(key).数 += 1;
    else groups.set(key, { ...e, 数: 1 });
  }
  return [...groups.values()];
}

// 照合で、画面ごとに 3 つの幅で写真を撮り、測る。要素は、最初の幅(1440)の行だけが、まとめた形で持つ。戻りは { code, measured, reason }
export async function photographForCheck({ project, tmp, open = openScreen, users }) {
  const list = readList(tmp);
  if (!list.確かめる) return { code: 5, list, reason: list.理由 };
  const e2e = list.e2e;
  const outDir = path.join(tmp, '写真');
  fs.mkdirSync(outDir, { recursive: true });
  const all = users ?? await listLoginUsers(e2e);
  const measured = [];
  const missed = [];
  let n = 0;
  for (const s of screensOf(tmp)) {
    n += 1;
    const reasons = [];
    let user = null;
    let rows = null;
    for (const u of candidates(all, s.group)) {
      const got = [];
      let ok = true;
      for (const width of WIDTHS) {
        const name = `${n}-${width}`;
        const r = await open({ e2eDir: e2e, screen: s.画面のパス, user: u.name, outDir, name, projectDir: project, measure: true, checkRaw, width, height: 900 });
        fs.rmSync(path.join(outDir, `${name}.json`), { force: true });
        if (r.code !== 0) { ok = false; reasons.push(`${u.name}(幅 ${width}): ${r.reason}`); break; }
        got.push({ url: s.画面のパス, number: n, width, photo: slash(path.join(outDir, `${name}.png`)), 利用者: u.name, 権限のグループ: s.group ?? (u.role || null), ...toContrast(r.result), 要素の数: r.result.要素.length, 要素: width === WIDTHS[0] ? groupElements(r.result.要素) : [] });
      }
      if (ok) { user = u; rows = got; break; }
    }
    if (rows) measured.push(...rows);
    else missed.push(decide({ 問い: '照合で開けない', パス: `${s.画面のパス}`, 理由の並び: reasons }));
  }
  const closed = decide({ 問い: '照合', 開けなかった: missed });
  if (closed !== null) return { code: 1, measured, reason: closed };
  fs.writeFileSync(path.join(tmp, '測った値.json'), `${JSON.stringify(measured, null, 2)}\n`);
  mustFitIfHere('測った値', path.join(tmp, '測った値.json'));
  return { code: 0, measured, reason: null };
}

async function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`${止まる文(reason, next)}\n`); return code; };
  const [mode, project, tmp, ...rest] = argv;
  const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/photograph-screens.mjs" prepare|権限の材料|前|後|照合 "<プロジェクトのフォルダ>" "<一時フォルダのパス>" [<画面のパス>...(prepare と 権限の材料 だけ)] の形で、もう一度実行する。';
  if (!['prepare', '権限の材料', '前', '後', '照合'].includes(mode) || !project || !tmp) return stop(2, 'photograph-screens.mjs の引数が、動作と 2 つのフォルダのパスの形でない。', USAGE);
  if (mode === '権限の材料' && rest.length === 0) return stop(2, '権限の材料 は、画面のパスを 1 つ以上受け取る。', USAGE);
  if (!['prepare', '権限の材料'].includes(mode) && rest.length > 0) return stop(2, `${mode} は、画面のパスを受け取らない。`, USAGE);
  try {
    if (mode === '権限の材料') {
      const root = path.resolve(project);
      const r = await collectSources({ project: root, e2e: path.join(root, 'e2e'), tmp, screens: rest });
      if (r.status === 0) process.stdout.write(`${JSON.stringify(r.summary)}\n`);
      else process.stderr.write(r.stderr);
      return r.status;
    }
    if (mode === 'prepare') {
      const r = await prepare({ project: path.resolve(project), tmp, screens: rest });
      process.stdout.write(`${JSON.stringify({ 確かめる: r.list.確かめる, 理由: r.reason })}\n`);
      return r.code === 0 ? 0 : stop(5, `写真の確かめをしない(${r.reason})`, decide({ 問い: '前提の次', 数: r.list.画面のパス.length }));
    }
    if (mode === '照合') {
      const r = await photographForCheck({ project: path.resolve(project), tmp });
      process.stdout.write(`${JSON.stringify({ 測った画面と幅の数: r.measured.length })}\n`);
      return r.code === 0 ? 0 : stop(r.code, r.reason, 'e2e/ の利用者と画面のパスを確かめ(sandbox がポートを開けないときは、sandbox の外で実行する)、もう一度依頼する');
    }
    const r = await photographBeforeAfter({ mode, project: path.resolve(project), tmp });
    process.stdout.write(`${JSON.stringify({ 確かめる: r.list.確かめる, 写真の数: r.list.画面.length })}\n`);
    if (r.code === 6) return stop(6, r.reason, '直したあとに開けなくなった画面は、崩れている扱いで、書いたすべてのファイルを元に戻す。画面を開ける直しにしてから、もう一度依頼する');
    return r.code === 0 ? 0 : stop(5, `写真の確かめをしない(${r.reason})`, '画面を開けるようにしてから、もう一度依頼する');
  } catch (e) {
    return stop(2, `photograph-screens.mjs が止まった(${String(e?.message ?? e).split('\n')[0]})`, '一時フォルダの 画面の権限.json と 写真の一覧.json、e2e/ の仕組みを確かめてから、もう一度実行する');
  }
}

if (直接か(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
