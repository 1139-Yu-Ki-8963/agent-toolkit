#!/usr/bin/env node
// 目的: 確かめと書き出しの決まり(SQL)が使う事実を出す部品(確かめる.mjs と 書き出す.mjs の --事実)。テストケースの JSON の確かめと、置き場に当たるかは JavaScript の部品が持つので、ここで事実にする。合否は決まりが決める
// 引数: なし(確かめる.mjs が、値の入力、基準のフォルダ、パスの入力を渡して読む)。関数 writable と TRIAGE_COLS は、e2e-write.mjs の cases と e2e-write.mjs の parts も読む
// 読むもの: 入力の JSON、<e2e のフォルダ>/cases/<工程>/ の場所のファイルと突き合わせとテストデータの計画と記録と、場所のファイルが指すテストケースの JSON、info/準備情報.json、節のファイル、テストと試しのファイル、../共通/assets/e2e-layout.json
// 書くもの: なし
// 終了コード: なし
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { INFO, RESULTS, list as dirList, walk, sameFile, CODE_EXT, ADD_METHODS, SECRET_FILES, readSecrets, ROLE_MAP, countFacts } from '../../共通/scripts/e2e-code-scan.mjs';
import { layout, e2ePath, tryFileOwner, tryUnknown } from '../../共通/scripts/e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, placeFile, matchFile, planFile, readJson, SORT_COLS, caseTable, planTable, rowsOf, validate, casesDir as stageDir, sortTable, matchTables, proposalsOf } from '../../共通/scripts/test-cases.mjs';
import { maskText } from '../../共通/scripts/read-masked.mjs';
import { judgeSync, ない字, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';

export const SKILL = 'automating-e2e-test-execution';
export const TRIAGE_COLS = SORT_COLS;

// このスキルが作るか書き換える置き場に当たるかを見る。project が true のときは、持ち主がプロジェクトの置き場だけに限る。values の <名前> は、その値の字に当てる。決まるのは 決まり/まとめ.sql/置き場.sql
export function writable(file, project = false, values = {}) {
  // 道が字でないときは null を渡す(当てないと決めるのは 決まり/まとめ.sql/置き場.sql)
  const path1 = typeof file === 'string' ? file : null;
  // NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字になるので、どの字にもない私用領域の字に替えて渡す。結果は真偽だけなので、戻さない
  const { 替える } = 字を替える([path1, ...Object.values(values).map(String)]);
  const send = (t) => 替える(String(t));
  const sent = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined).map(([k, v]) => [k, send(v)]));
  const [hit] = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/置き場.sql', import.meta.url)), inputs: { 元: { 中身: { 道: [path1 === null ? null : send(path1)],置き場: layout.places, 値: sent } } } }).出す物.当たり;
  return project ? hit.書部 : hit.書;
}

const list = (v) => (Array.isArray(v) ? v : []);

function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  // 取り出すだけ。ログインの URL の読み方は 決まり/まとめ.sql/画面を開く.sql が、テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」)の読み方は 決まり/まとめ.sql/行の材料.sql が決める
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: u.loginUrl?.value, home: u.homeUrl?.value, head };
}

// 消すパスのうち、試しの置き場の下のファイルの本文(step 3-8)。NUL は SQL の字の終わりになるので、本文にもパスにもない私用領域の字に替えて渡す。持ち主と、消すかは 決まり/まとめ.sql/テストのファイルを消す.sql が決める
function tryTexts(values) {
  return Object.fromEntries(Object.values(values).filter((p) => p.startsWith('work/.e2e/try-files/')).map((p) => {
    let text = '';
    try { text = fs.readFileSync(p, 'utf8'); } catch { text = ''; }
    return [p, text.replaceAll('\0', ない字(text + p))];
  }));
}

// 終わりの条件の材料のうち、静的な確かめと秘密の値(step 7-1)。ほかの材料は 決まり/まとめ.sql/終わりの材料.sql が作る。秘密の値は、ファイルごとの種類の数だけを返す。合否は 決まり/まとめ.sql/終わりの条件.sql が決める
function ending(stage) {
  let md = placeFile('.', stage);
  try { md = caseJsonPath('.', stage); } catch { md = placeFile('.', stage); }
  // 静的な確かめは、同じ決まりをここで流し、終了コードと出力の行を事実にする
  const made = staticFacts(stage);
  const ran = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/静的な確かめ.sql', import.meta.url)), inputs: { 静的: { 値: stage } }, made });
  const out = {};
  out.静的 = { 終了: ran.問題[0]?.終了 ?? ran.出す物.終了, 行: (ran.出す物?.表示 ?? []).map(shownMasked) };
  return out;
}

// ── テストのファイルの字を読む部品(準備の検査と静的な確かめ)。位置と形を返すだけで、合否は 決まり/まとめ.sql/準備の検査.sql と 決まり/まとめ.sql/静的な確かめ.sql と 決まり/まとめ.sql/画面を開く.sql が決める ──
// ── 秘密の値を隠す ──
// 利用者の _ID と _PASSWORD の 4 文字以上の値を、値ごとに違う 1 つの字(U+E000 から)を値と同じ長さだけ並べた字に置き換える。同じ値は同じ字になるので、SQL は値を持たずに、同じかと含むかを比べられる
let secretWords = [];
const useSecrets = (s, names = []) => { secretWords = [...new Set(s.users.flatMap((u) => [names.includes(u.id) ? '' : u.id, u.password]).filter((v) => v.length >= 4))].sort((a, b) => b.length - a.length); };
const hide = (t) => secretWords.reduce((x, v, n) => x.split(v).join(String.fromCharCode(0xE000 + n).repeat([...v].length)), t);
// SQL に渡す前に、値の中のすべての字を隠す
const hidden = (v) => JSON.parse(JSON.stringify(v), (_, x) => (typeof x === 'string' ? hide(x) : x));
export const shown = (t) => t.replace(/([\uE000-\uF000])\1*/g, '<パスワードの字>');
export const shownMasked = (t) => maskText(shown(t));

const slash = (f) => f.split(path.sep).join('/');
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new Error(`読めない: ${p}(${e.code})`); } };
const attempt = (fn) => { try { return { 値: fn() }; } catch (e) { return { 誤り: e.message }; } };
// JSON のファイルを読んで、値か誤りを返す。誤りの文は、決まり 決まり/まとめ.sql/準備の材料.sql が決める
function loadJson(p) {
  let s;
  let 符号 = null;
  try { s = fs.readFileSync(p, 'utf8'); } catch (e) { 符号 = String(e.code); }
  if (符号 === null) try { return { 値: JSON.parse(s) }; } catch { /* 下で、JSON の形でない文にする */ }
  return { 誤り: gateMaterial({ 読み: { 道: p, 符号 } }).読みの誤り };
}
const objects = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, k) => [c, r[k] ?? ''])));
// フォルダの下の、10 MB より小さいファイル。skip が null のときは、どのフォルダも飛ばさない
const codeFiles = (roots, skip) => walk(roots, skip).filter((f) => CODE_EXT.test(f)).map(slash);

// 決まり(SQL)に入力を渡して、出す物を受け取る。NUL と片方だけのサロゲートは SQL を通すと切れるか別の字になるので、渡す字にない私用領域の字に替えて渡し、戻す
function viaSql(file, name, input) {
  const { 替える, 戻す } = 字を替える(input);
  const sent = 替える(input);
  const got = judgeSync({ rules: fileURLToPath(new URL(file, import.meta.url)), inputs: { [name]: { 中身: sent } } }).出す物;
  return 戻す(got);
}

// テストケースの行ごとの事実。項目(期待結果の番号と文)の「形」は、注記に書いてよい字(パスワードの字を伏せた形を含む)、「残る値」は、確かめる文が持つ「」の値
function caseFacts(obj, stage, info, secrets) {
  const { head } = loginUrlsFrom(info);
  const steps = new Map(rowsOf(obj).map((r) => [r.id, r.手順]));
  const passwords = secrets.users.map((u) => u.password).filter(Boolean);
  const plain = (t) => shown(hide(t));
  const table = objects(caseTable(obj));
  // 始まりの種類と URL、途中で開いてよい URL、呼び名、データの文、期待結果の番号と文は 決まり/まとめ.sql/行の材料.sql、項の「形」と「残る値」は 決まり/まとめ.sql/項の形.sql、「役」と「許す呼び名」は 決まり/まとめ.sql/役の引き.sql が決める。決まり/まとめ.sql/役の引き.sql には、利用者の役割の字だけを渡す
  const made = viaSql('./決まり/まとめ.sql/行の材料.sql', '行の元', { 工程: stage, 頭: head, 準備情報: info ?? null, 行: table.map((o) => ({ 前提条件: o.前提条件, 手順: o.手順, 準備: o.準備, 手順ら: steps.get(o.ID) ?? [], 期待結果: o.期待結果 })) }).行;
  const items = made.map((s) => s.項);
  const forms = viaSql('./決まり/まとめ.sql/項の形.sql', '項の元', { 項: items.map((x) => x.map(({ n, 文 }) => ({ n, 文, 伏せた文: plain(文) }))), 合言葉: passwords }).項;
  const who = viaSql('./決まり/まとめ.sql/役の引き.sql', '役の元', { 行: made.map((s) => s.誰), 役: secrets.users.map((u) => u.role), 対応: [...ROLE_MAP.map] }).行;
  return table.map((o, i) => {
    const s = made[i];
    const names = s.誰;
    return { ...o, 種: s.種, 始: s.始, 途: s.途, 誰: names, 役: who[i].役, 許す呼び名: who[i].許す呼び名, 文: s.文, 項: items[i].map(({ n, 文 }, k) => ({ n, 文, 形: forms[i][k].形, 残る値: forms[i][k].残る値 })) };
  });
}

// 開くの事実。本文は呼び出しを読むための伏せていない字(決まりは出さない)で、ほかの字はすべて伏せる。伏せ は、決まりが出す字を取る本文
function openInput(stage, rows, roots, files, info) {
  const raw = { 行: rows.map((r) => ({ ID: r.ID, 始: r.始, 途: r.途 })), 入口: loginUrlsFrom(info), 根: roots, 認証: e2ePath('.', 'lib/auth.setup.e2e.ts'), 決まらない: tryUnknown(),
    工程: stage, 置き場: e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, ''), 試し置き場: e2ePath('.', 'work/.e2e/try-files/**').replace(/\/$/, ''),
    // テストケースの ID は、決まりの 決まり/まとめ.sql/画面を開く.sql が、ファイルの置き場と名前、試しのファイルの持ち主、群の括弧の中かで決める
    ファイル: files.map(([f, text]) => ({ 道: f, 本文: text, 持主: tryFileOwner(path.posix.basename(f), text) })) };
  const out = hidden(raw);
  out.ファイル.forEach((x, i) => { x.伏せ = x.本文; x.本文 = raw.ファイル[i].本文; });
  return out;
}

// 決まりが返した止める理由の文があれば、そこで止める
const stopWith = (文) => { if (文 !== null) throw new Error(文); };
// 静的な確かめの材料(step 3-14)。読めない物は「誤り」に、工程、フォルダ、ファイルがないことは「ない」にして止める。「ない」の文は 決まり/まとめ.sql/静的な確かめ.sql が作る
function staticFacts(stage) {
  if (!stage) return { 静: { 今: process.cwd(), ない: { 種: '工程' } }, 開く: { ファイル: [] } };
  const missing = (種, 道) => Object.assign(new Error(), { ない: { 種, 道 } });
  const dir = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
  const out = { 工程: stage, 場: dir, 今: process.cwd() };
  try {
    if (!fs.existsSync(dir)) throw missing('フォルダ', dir);
    for (const f of ['e2e.config.ts', INFO]) if (!fs.existsSync(f)) throw missing('ファイル', f);
    let md = placeFile('.', stage);
    try { md = caseJsonPath('.', stage); } catch { /* 場所のファイルのパスのままにする */ }
    if (!fs.existsSync(md)) throw missing('ファイル', md);
    const secrets = readSecrets();
    useSecrets(secrets);
    const texts = new Map();
    const text = (f) => { if (!texts.has(f)) texts.set(f, readText(f)); return texts.get(f); };
    const code = codeFiles([dir, 'lib', 'e2e.config.ts']);
    const opens = codeFiles([dir, 'lib'], null);
    [...code, ...opens].forEach(text);
    const loaded = loadCaseFile(md);
    stopWith(gateMaterial({ 形: { 道: md, 外れ: loaded.errors } }).形の誤り);
    let info;
    let 読めた = true;
    try { info = JSON.parse(readText(INFO)); } catch { 読めた = false; }
    stopWith(gateMaterial({ 準備情報の読み: { 道: INFO, 読めた } }).準備情報の誤り);
    const rows = caseFacts(loaded.obj, stage, info, secrets);
    const source = readText(md);
    const files = [...new Set([...code, ...opens])].map((f) => ({ 道: f, コード: code.includes(f), 部品: opens.includes(f), 素: text(f) }));
    return { 静: hidden({ ...out, 行: rows, 利用者: secrets.users.map((u) => ({ key: u.key, password: u.password })), 元: source, 呼び名の誤り: ROLE_MAP.errors, 種類: info?.categories?.データ?.kinds ?? [], ファイル: files }), 開く: openInput(stage, rows, [dir, 'lib'], opens.map((f) => [f, text(f)]), info) };
  } catch (e) { return { 静: hidden({ ...out, ...(e.ない ? { ない: e.ない } : { 誤り: e.message }) }), 開く: { ファイル: [] } }; }
}
// ── 準備の検査の材料(step 2-10) ──
// 保留にした行の ID、試しのテストのファイルとその ID、注記を空白にしたコード、prep:check を流すか、実行の結果のファイルがないか、ほかの工程の要るデータは、決まり 決まり/まとめ.sql/準備の材料.sql が決める
const gateMaterial = (材料) => viaSql('./決まり/まとめ.sql/準備の材料.sql', '材料', 材料);
// npm を、シェルを通さずに起動する。出力は返さず、telemetry が止まっているかと、サンドボックスが止めたことを示す文字だけを返す。2 つの値は 決まり/まとめ.sql/準備の材料.sql が出力から決める
function npm(args) {
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const r = process.platform === 'win32' ? spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' }) : spawnSync('npm', args, { encoding: 'utf8' });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}\n${r.error?.code ?? ''}`;
  return { 命令: args.join(' '), 終了: r.status, ...gateMaterial({ npm: { 出力: out, 終了: r.status } }).npm };
}
async function gateFacts(stage) {
  if (!stage) return { 準: {}, 開く: { ファイル: [] } };
  const dir = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
  let md = placeFile('.', stage);
  try { md = caseJsonPath('.', stage); } catch { /* 読めない誤りに、場所のファイルのパスを出す */ }
  const auth = e2ePath('.', 'lib/auth.setup.e2e.ts');
  const secrets = attempt(readSecrets);
  const users = secrets.値 ?? { users: [], files: [] };
  useSecrets(users, users.users.map((u) => u.name));
  // 決まり 準備の検査/<名前>.sql(setting-up-e2e-test-data と同じ中身)を流し、終了コードと違反の行を返す
  const judge = (name, ...a) => { const [p] = judgeSync({ rules: fileURLToPath(new URL(`./準備の検査/まとめ.sql/${name}.sql`, import.meta.url)), inputs: { 引数: { 値: JSON.stringify(a) } } }).問題; return p ? { 終了: p.終了, 文: p.理由 } : {}; };
  const report = (name) => { const file = path.join(RESULTS, name, 'report.json'); return { 道: file, ...(gateMaterial({ 結果の道: file }).結果がない ? { ない: true } : judge('report', file)) }; };
  const out = {
    工程: stage, 場: dir, 元の道: md, 計画の道: planFile('.', stage), 突き合わせの道: matchFile('.', stage), 準備情報の道: INFO, 利用者のファイル: e2ePath('e2e', 'secrets/users.env'), 追加の仕方: ADD_METHODS, 結果の場: RESULTS.replace(/\/$/, ""),
    秘密の誤り: secrets.誤り, 利用者: users.users.map((u) => ({ 名: u.name, 役: u.role, 追加: u.file === SECRET_FILES[1] })), 呼び名の誤り: ROLE_MAP.errors,
    pins: judge('pins'), telemetry: npm(['run', 'e2e', '--', 'telemetry']), doctor: npm(['run', 'e2e', '--', 'doctor', '--json']), setup: npm(['run', 'e2e', '--', 'run', auth, '--output', path.join(RESULTS, 'setup')]),
  };
  out.setupの結果 = report('setup');
  const source = attempt(() => { const { obj, errors } = loadCaseFile(md); stopWith(gateMaterial({ 形: { 道: md, 外れ: errors } }).形の誤り); return obj; });
  const info = loadJson(INFO);
  const rows = source.値 ? caseFacts(source.値, stage, info.値, users) : [];
  const plan = attempt(() => objects(planTable('.', stage)));
  const match = attempt(() => matchTables('.', stage).map(objects));
  let held = [];
  try { const rows = readJson(planFile('.', stage))?.保留にした行; held = { 配列: Array.isArray(rows), 行: [].concat(rows ?? []).map((r) => ({ ID: r?.ID, 理由: r?.理由 })) }; } catch { /* 計画がないときは、保留にした行もない */ }
  // 計画と元の JSON を読めたときだけ、準備の実行をする
  if (gateMaterial({ 読めた: { 計画の誤り: plan.誤り ?? null, 元の誤り: source.誤り ?? null } }).prepを流す) out.prep = npm(['run', 'prep:check', '--', 'lib/', `cases/${stage}/`]);
  const notes = [];
  Object.assign(out, { prepの結果: report('prep'), 元の誤り: source.誤り, 行: rows, 計画: plan, 突き合わせ: match, 準備情報: info });
  const tried = path.join(RESULTS, 'try', 'report.json');
  out.件数 = [];
  // DB の件数の合否は、決まり 準備の検査/まとめ.sql/counts.sql(2 つの準備のスキルと同じ中身)が決める
  if (out.prep && fs.existsSync(tried)) {
    const a = [path.join(RESULTS, 'try', 'counts.json'), tried, INFO];
    const got = judgeSync({ rules: fileURLToPath(new URL('./準備の検査/まとめ.sql/counts.sql', import.meta.url)), inputs: { 引数: { 値: JSON.stringify(a) } }, made: { 件数の事実: await countFacts(...a) } });
    const [stop] = got.問題;
    // 件数の違反がないときに止まりの理由を誤りにするかは、決まり/まとめ.sql/準備の検査.sql が決める
    out.件数の誤り = stop?.理由;
    out.件数 = got.出す物.外れ;
    notes.push(...got.出す物.注記);
  }
  out.知らせ = notes;
  // ほかの工程の場所のファイルが指すテストケースの、ID と前提条件を読む。読めない工程は誤りの文を渡し、飛ばすかは 決まり/まとめ.sql/準備の材料.sql が決める。ID は SQL を通すと形が変わるので、決まりには行の番号だけを渡す
  const otherIds = [];
  const others = (fs.existsSync('cases') ? fs.readdirSync('cases') : []).flatMap((d) => {
    try {
      const file = readJson(path.join('cases', d, 'テストケースの場所.json'))['テストケースの JSON'].trim();
      const 同じ = sameFile(file, md);
      const t = caseTable(readJson(file));
      return [{ 同じ, 行: t.rows.map((r) => ({ 番: otherIds.push(r[t.cols.indexOf('ID')]) - 1, 前提条件: r[t.cols.indexOf('前提条件')] })) }];
    } catch (e) { return [{ 誤り: String(e.message) }]; }
  });
  const code = (f) => (fs.existsSync(f) ? readText(f) : null);
  const codes = { 設定: code('e2e.config.ts'), 利用者: code(e2ePath('.', 'lib/users.mjs')), 認証: code(auth) };
  // 試しのテストのファイル
  const names = (d) => {
    const hit = gateMaterial({ 名一覧: fs.existsSync(d) ? fs.readdirSync(d) : [] }).試しの名;
    return gateMaterial({ 調べ: hit.map((n) => ({ 名: n, ファイル: fs.statSync(`${d}/${n}`).isFile() })) }).試しのファイル;
  };
  const tryDir = 'work/.e2e/try-files';
  const tries = [...names(`cases/${stage}`).map((n) => ({ 場: `cases/${stage}`, 名: n })), ...names(tryDir).map((n) => ({ 場: tryDir, 名: n, 文: readText(`${tryDir}/${n}`) }))];
  const made = gateMaterial({ 工程: stage, 保留: held, 試し: tries, コード: codes, 他: others });
  Object.assign(out, made, { ほかの工程: made.ほかの工程.map(({ 名, 番 }) => ({ 名, ID: [...new Set(番.map((n) => otherIds[n]))] })) });
  if (secrets.値) out.秘密 = attempt(() => gateSecrets(md, users, info.値 ?? null));
  // 画面を開く呼び出し。この工程の試しのファイルだけを読む
  const roots = [dir, 'lib', tryDir];
  const texts = attempt(() => (info.値 ? codeFiles(roots, null) : []).map((f) => [f, readText(f)]).filter(([f, t]) => path.posix.dirname(f) !== tryDir || (tryFileOwner(path.posix.basename(f), t)?.stage ?? stage) === stage));
  out.コードの誤り = texts.誤り;
  return { 準: hidden(out), 開く: openInput(stage, rows, roots, texts.値 ?? [], info.値) };
}
// 秘密の値の材料。値も当たった字も返さず、ファイルの名前と種類の数と、利用者の <名前> と、当たった場所だけを返す。形の外れと値の当たりは 決まり/まとめ.sql/準備の秘密.sql が決める
function gateSecrets(md, s, info) {
  const git = (...a) => spawnSync('git', a, { encoding: 'utf8' }).status === 0;
  const repo = git('rev-parse', '--show-toplevel');
  const here = s.files.filter((x) => x.exists).map((x) => x.file);
  const places = s.users.flatMap((u) => [[`利用者の名前 ${u.name}`, u.name], ...(u.role ? [[`利用者 ${u.key} の呼び名`, u.role]] : [])]);
  for (const f of walk(['cases', 'lib']).filter((x) => x.endsWith('.e2e.ts'))) {
    const text = readText(f);
    // test、test.setup、test.describe、describe の第 1 引数の文字列のリテラルを、題名として取る
    for (const m of text.matchAll(/\b(?:test(?:\.setup|\.describe)?|describe)\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) places.push([`${slash(f)}:${text.slice(0, m.index).split('\n').length} のテストの題名`, m[2], true]);
  }
  (function strings(v, p) {
    if (typeof v === 'string') { if (v) places.push([`準備情報の文字 ${p}`, v]); }
    else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${p}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${p}.${k}`);
  })(info, '$');
  // 探すフォルダに読めない所があるときは、walk がここで止まる
  const 探す先 = walk(['info', 'lib', 'cases', 'reports', 'e2e.config.ts', 'work/.e2e/try-files']);
  const got = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/準備の秘密.sql', import.meta.url)), made: { 秘の材料: { 元の道: md, 探す先, 場所: places.map(([, t, title]) => [t, title ? 1 : 0]) } } }).出す物;
  return {
    形の外れ: got.形の外れ, 当たり: got.当たり.map((x) => ({ ...x, ファイル: slash(x.ファイル) })),
    // git の除外にあるかの事実。除外にない外れにするかは 決まり/まとめ.sql/準備の検査.sql が決める
    リポジトリ: repo, フォルダの除外: git('check-ignore', '-q', '--no-index', 'secrets/'), ここ: here.map((f) => ({ 道: f, 除外: git('check-ignore', '-q', f) })),
    含む: s.users.flatMap((u, i) => [...new Set(got.含む.filter(([n]) => n === i).map(([, k]) => places[k][0]))].map((場所) => ({ 利用者: u.key, 場所 }))),
  };
}

export default function facts(values, base, paths) {
  if (values.終わり !== undefined) return { 終: values.終わり ? ending(values.終わり) : {} };
  if (values.静的 !== undefined) return staticFacts(values.静的);
  if (values.準備の工程 !== undefined) return gateFacts(values.準備の工程);
  if (values.消す工程 !== undefined) return { 試しの本文: tryTexts(values) };
  return {};
}
