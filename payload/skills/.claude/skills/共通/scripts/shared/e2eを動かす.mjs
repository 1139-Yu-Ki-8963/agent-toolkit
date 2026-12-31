#!/usr/bin/env node
// 目的: スキルの scripts/決まり/e2eを動かす.json の表の 1 行の手順で、npm や CLI を動かし、秘密の値を伏せて結果を返す(共有の 1 本)
// 引数: <表の行の名前> [その行が決める引数]…
// 読むもの: このファイルの 1 つ上のフォルダの 決まり/e2eを動かす.json と、行が指す .sql と部品。伏せる手順は、1 つ上の read-masked.mjs
// 書くもの: 表の行が決める物。標準出力と標準エラーは、表の行が決める
// 終了コード: 表の行が決める。表か行がないときは 2
// 2 つ以上の step が使う理由: 引数の違い
//
// 秘密の値の扱い: コマンドの出力は結果の値に持つだけで、出すのは行の手順だけ。秘密を持ちうる出力は「伏せる」「伏せた最後の行」(read-masked.mjs を子プロセスで通す)か、
// 「テストを動かす」のログ(秘密の語と鍵の形の行を除く)を通す。伏せる処理が失敗したときに、生の出力へ戻る道はない。
//
// 行の欄「想定外」: <呼び名>。手順が投げたままの誤りを、「誤りの場所: 」の行と、理由と次にすることの 2 行にして、終了コード 2 で止める
// 表の形: { "<名前>": { "想定外": 呼び名, "引数": { "位置": [..], "残り": 名前, "値": {旗: 名前}, "有無": {旗: 名前}, "他は誤り": 止め方 }, "部分": {名前: [手順]}, "手順": [手順] } }
// 文の {{名前.欄}} は値に置き換える。全体が {{…}} だけの文は、値をそのまま(配列や数のまま)返す。{"道": [..]} は path.join、{"最初の0でない": [..]} は先頭の 0 でない値。
// 配列の中の {"展開": "{{x}}"} は、x の要素を並べる。
// 引数の「順」: {"値": {旗: 名前}, "有無": {旗: 名前}}。前から読み、知らない引数は {{知らない}} に置いて読むのをやめる
// 条件: {"空": 値} {"値": 値}(真) {"合う": [値, 正規表現]} {"ある": 道} {"ない": 道} {"等しい": [a, b]} {"でない": 条件} {"全部": [..]} {"どれか": [..]}
// 手順:
//   {置く, 値} {道を置く: 名前, 値: [..]} {もし, なら, ほか} {ごと: 名前, 元, 手順} {使う: 部分の名前}
//   {止める: {終了, 理由, 次, 出す, 文}} {出す: 文} {JSONを出す: 値, 字下げ} {そのまま出す: 文} {誤りに出す: 文} {終わる: 値}
//   {読む: 名前, パス, 形: "json"|"字", ないとき, 読めないとき} {フォルダの一覧: 名前, パス, 頭} {調べる: パス, 結果}
//   {書く: パス, 中身, 親を作る, 失敗} {追記: パス, 中身, 失敗} {フォルダを作る: パス, 失敗} {写す: [元, 先], 失敗}
//   {消す: {下, 先}, 失敗} {リンクを外す: {下, 先}} {リンクを張る: {下, 先, 指す}, 失敗}(先は表に字で書いた相対パスだけ。入力の値を消す先にしない)
//   {コマンド: [..] | npm: [..], 場所, 環境, 差し替え, node, 引き継ぐ, 結果} {伏せる: {secrets, 入力 | ファイル, 場所}, 結果} {伏せた最後の行: {secrets, 元}, 結果}
//   {つなぐ: 名前, 元, 区切り} {語に分ける: 名前, 元} {分割: [前の名前, 後の名前], 元, 数}  {書く} の 失敗を集める: 名前
//   {追加: 名前, 値} {区切る: 名前, 元, 区切り, 末尾を除く} {置き換え: 名前, 元, 形, 先}
//   {テストを動かす: {npm, report, ログ, 場所}, 結果}  {呼ぶ: 部品, 関数, 引数, 結果, 失敗, なかったことにする, 失敗なら: [手順]}  {読む} の 失敗なら: [手順]  {SQL: ファイル, 渡す: {名前: 値}, 失敗}  {PATHから: 実行ファイルの名前, 形, 結果}
import スキル from '../スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeValue, openSqlite, register, 一時の置き場で消す } from './確かめる.mjs';
import { 止まる文 } from './止まる文.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 表と SQL は、呼び出しの 1 つ目の引数(表のパス)のフォルダから読む。引数がないときは、このファイルの 1 つ上のフォルダ(このファイルを 共通/ に置くときは、表のパスを渡す)
const ARGS = process.argv.slice(2);
const TABLE = ARGS[0]?.endsWith('.json') ? path.resolve(ARGS.shift()) : path.resolve(スキル.dir(), 'scripts', '決まり/e2eを動かす.json');
// 表は scripts/決まり/ に置く。動かすスクリプトは、その 1 つ上の scripts/ から探す
const 表のフォルダ = path.basename(path.dirname(TABLE)) === '決まり' ? path.dirname(path.dirname(TABLE)) : path.dirname(TABLE);
const SCRIPTS = 表のフォルダ;
// 共通/ に置いた部品(e2e-layout.mjs など)と子のプログラムが、このスキルの references を引けるように、表のあるスキルのフォルダを環境変数で渡す
if (fs.existsSync(path.join(SCRIPTS, '..', 'SKILL.md'))) process.env.SKILL_DIR = path.resolve(SCRIPTS, '..');
// 部品は、表のフォルダ(スキルの scripts/)にあればそれを、なければこのファイルの 1 つ上のフォルダの物を使う
const part = (file) => (fs.existsSync(path.join(SCRIPTS, file)) ? path.join(SCRIPTS, file) : path.join(HERE, '..', file));
// e2e の実行の出力と伏せた report.json は Node の既定の 1 MB を超えるので、上限を上げる
const MAX = 1024 * 1024 * 1024;
// ログに書かない行: 秘密の語(KEY、SECRET、TOKEN、PASSWORD、JWT)と、鍵の形の字
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|JWT|eyJ[A-Za-z0-9_-]{20,}|sk_(test|live)_/;
const HIDDEN = '(出力を伏せられなかったので、出さない)';
class End { constructor(code) { this.code = code; } }

const v = { env: process.env, scripts: SCRIPTS, node: process.execPath, 区切り: path.delimiter, cwd: process.cwd() };
const get = (expr) => expr.trim().split('.').reduce((o, k) => (o === null || o === undefined ? o : o[k]), v);
function val(x) {
  if (typeof x === 'string') {
    const whole = x.match(/^\{\{([^{}]+)\}\}$/);
    if (whole) return get(whole[1]);
    return x.replace(/\{\{([^{}]+)\}\}/g, (m, k) => { const r = get(k); return r !== null && typeof r === 'object' ? JSON.stringify(r) : String(r); });
  }
  if (Array.isArray(x)) return x.flatMap((e) => (e && typeof e === 'object' && '展開' in e ? val(e.展開) ?? [] : [val(e)]));
  if (x && typeof x === 'object') {
    if ('道' in x) return path.join(...val(x.道).map(String));
    if ('最初の0でない' in x) return val(x['最初の0でない']).find((n) => n) || 0;
    return Object.fromEntries(Object.entries(x).map(([k, e]) => [k, val(e)]));
  }
  return x;
}
const empty = (x) => x === undefined || x === null || x === '';
// 条件の葉が成り立つかと、知らない条件の文は、まとめ.sql/表の消す先.sql が決める。組み合わせ(でない、全部、どれか)は、要らない葉を調べないように、ここで進める
function judged(材料) {
  const { 条件の文, 成り立つ } = judgeValue('まとめ.sql/表の消す先.sql', 材料);
  if (条件の文 !== null) throw new Error(条件の文);
  return 成り立つ;
}
// 値は生のまま渡さず、型と、合否に要る字(空の字かどうか、数と真偽の字)だけを渡す
const kind = (x) => ({ 値の型: x === null ? 'null' : typeof x, 値の字: typeof x === 'string' ? (x === '' ? '' : 'あり') : ['number', 'boolean', 'bigint'].includes(typeof x) ? String(x) : null });
function cond(c) {
  if ('字' in c) return judged({ 条件: '字', ...kind(val(c.字)) });
  if ('空' in c) return judged({ 条件: '空', ...kind(val(c.空)) });
  if ('値' in c) return judged({ 条件: '値', ...kind(val(c.値)) });
  // 値が空のときは、正規表現を作らない
  if ('合う' in c) { const s = val(c.合う[0]); return judged({ 条件: '合う', ...kind(s), 当たり: !empty(s) && new RegExp(c.合う[1], 'u').test(String(s)) }); }
  if ('ある' in c) return judged({ 条件: 'ある', 在: スキル.exists(String(val(c.ある))) });
  if ('ない' in c) return judged({ 条件: 'ない', 在: スキル.exists(String(val(c.ない))) });
  if ('等しい' in c) { const [a, b] = c.等しい.map(val); return judged({ 条件: '等しい', 同じ: a === b }); }
  if ('でない' in c) return !cond(c.でない);
  if ('全部' in c) return c.全部.every(cond);
  if ('どれか' in c) return c.どれか.some(cond);
  return judged({ 条件: '知らない', 条件の字: JSON.stringify(c) });
}
function stop(how) {
  if (how.出す !== undefined) process.stdout.write(`${val(how.出す)}\n`);
  if (how.文 !== undefined) process.stderr.write(`${val(how.文)}\n`);
  if (how.理由 !== undefined) process.stderr.write(`${止まる文(val(how.理由), val(how.次))}\n`);
  throw new End(Number(val(how.終了)));
}
// 失敗したら {{誤り.code}}、{{誤り.message}}、{{誤り.1行目}} を置いて、手順の「失敗」で止める
function attempt(fn, how) {
  try { return fn(); } catch (e) {
    if (e instanceof End || how === undefined) throw e;
    v.誤り = { code: e.code, message: e.message, '1行目': String(e.message).split(/\r?\n/)[0] };
    return stop(how);
  }
}
// 消す先と張る先は、表に字で書いた相対パスに限る
function under({ 下, 先 }) {
  const base = val(下);
  const { 文 } = judgeValue('まとめ.sql/表の消す先.sql', { 型: typeof 先, 先: `${先}`, 絶対: typeof 先 === 'string' && path.isAbsolute(先), 親が空: empty(base) });
  if (文 !== null) throw new Error(文);
  return path.join(String(base), 先);
}
function result(r) {
  const out = { 終了: r.status, 終了1: r.status ?? 1, 起動できない: r.error ? r.error.code || r.error.message : null, 起動できない文: r.error ? r.error.message : '', 出力: r.stdout ?? '', 誤り出力: r.stderr ?? '' };
  out.最後の行 = `${out.出力}${out.誤り出力}${out.起動できない文}`.trim().split(/\r?\n/).pop() || '出力なし';
  out.最初の行 = `${out.誤り出力}${out.出力}`.split('\n').find((l) => l.trim()) ?? '';
  out['誤り出力の1行目'] = out.誤り出力.trim().split(/\r?\n/)[0];
  out.失敗の1行目 = (out.誤り出力 || out.出力).trim().split(/\r?\n/)[0];
  out.終了127 = r.status ?? (r.error ? 127 : 1);
  return out;
}
function spawnCommand(s) {
  let argv = s.npm ? ['npm', ...val(s.npm)] : val(s.コマンド);
  if (s.npm || (s.npm置換 && argv[0] === 'npm')) {
    // テストは、手順の「差し替え」の環境変数で偽の npm にする。Windows の npm は .cmd なので、node で npm の本体を動かす
    const fake = s.差し替え && process.env[s.差し替え];
    const nodeDir = s.node ? val(s.node) : path.dirname(process.execPath);
    if (fake) argv = [process.execPath, fake, ...argv.slice(1)];
    else if (process.platform === 'win32') argv = [process.execPath, path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...argv.slice(1)];
  }
  // 表が指す scripts/ の下のプログラムが 共通/ に移っているときは、このファイルの 1 つ上のフォルダの物を動かす
  if (!s.npm && argv[1] && String(argv[1]).startsWith(SCRIPTS + path.sep)) argv[1] = スキル.part(String(argv[1]));
  const env = { ...process.env };
  for (const [k, e] of Object.entries(s.環境 ?? {})) { const x = val(e); if (!empty(x)) env[k] = String(x); }
  const opts = { encoding: 'utf8', env, maxBuffer: MAX, stdio: s.引き継ぐ ? 'inherit' : ['ignore', 'pipe', 'pipe'] };
  if (s.場所 !== undefined) opts.cwd = val(s.場所);
  return spawnSync(argv[0], argv.slice(1), opts);
}
function mask({ secrets, 入力, ファイル, 場所 }, raw) {
  const piped = 入力 !== undefined || raw !== undefined;
  const args = [part('read-masked.mjs'), ...(piped ? ['--stdin'] : []), '--secrets', String(val(secrets)), ...(ファイル === undefined ? [] : val(ファイル))];
  const r = result(spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: MAX, ...(場所 === undefined ? {} : { cwd: val(場所) }), ...(piped ? { input: raw ?? String(val(入力)) } : {}) }));
  // 行の頭の行番号とタブを外した中身。見出しと「伏せた行」の行は持たない
  r.行 = r.出力.split(/\r?\n/).map((l) => /^\s*\d+\t(.*)$/.exec(l)).filter(Boolean).map((m) => m[1]);
  return r;
}
const mtime = (p) => { try { return fs.statSync(p, { bigint: true }).mtimeNs; } catch { return null; } };
function runSql(file, pass) {
  const db = openSqlite(':memory:');
  register(db, process.cwd());
  try {
    db.function('regexp', { deterministic: true }, (re, s) => (s === null ? 0 : new RegExp(re, 'u').test(String(s)) ? 1 : 0));
    db.function('取り出し', { deterministic: true }, (s, re) => { const m = s === null ? null : new RegExp(re, 'u').exec(String(s)); return m ? m[1] ?? m[0] : null; });
    db.function('行末を刈る', { deterministic: true }, (s) => (s === null ? null : String(s).trimEnd()));
    db.exec('CREATE TABLE 値(名前 TEXT PRIMARY KEY, 中身 TEXT)');
    const put = db.prepare('INSERT INTO 値 VALUES(?, ?)');
    for (const [k, x] of Object.entries(val(pass ?? {}))) put.run(k, x === undefined ? null : JSON.stringify(x));
    try { db.exec(スキル.readSql(path.join(SCRIPTS, file))); } catch (e) { e.message = `${file}: ${e.message}`; throw e; }
    for (const r of db.prepare('SELECT 名前, 値 FROM 出力').all()) v[r.名前] = r.値 === null ? null : JSON.parse(r.値);
  } finally { db.close(); }
}

let parts = {};
async function steps(list) { for (const s of list) await step(s); }
async function step(s) {
  if ('置く' in s) { v[s.置く] = val(s.値); return; }
  if ('道を置く' in s) { v[s.道を置く] = スキル.part(path.join(...val(s.値).map(String))); return; }
  if ('もし' in s) return steps((cond(s.もし) ? s.なら : s.ほか) ?? []);
  if ('ごと' in s) {
    const source = val(s.元) ?? [];
    const items = Array.isArray(source) ? source : Object.entries(source).map(([鍵, 値]) => ({ 鍵, 値 }));
    for (const item of items) { v[s.ごと] = item; await steps(s.手順); }
    return;
  }
  if ('使う' in s) return steps(parts[s.使う]);
  if ('止める' in s) return void stop(s.止める);
  if ('出す' in s) return void process.stdout.write(`${val(s.出す)}\n`);
  if ('JSONを出す' in s) return void process.stdout.write(`${JSON.stringify(val(s.JSONを出す), null, s.字下げ)}\n`);
  if ('そのまま出す' in s) return void process.stdout.write(String(val(s.そのまま出す)));
  if ('誤りに出す' in s) return void process.stderr.write(String(val(s.誤りに出す)));
  if ('終わる' in s) throw new End(Number(val(s.終わる)));
  if ('読む' in s) {
    const p = String(val(s.パス));
    if ('ないとき' in s && !スキル.exists(p)) { v[s.読む] = val(s.ないとき); return; }
    if (s.失敗なら) { try { v[s.読む] = スキル.read(p, 'utf8'); } catch (e) { v.誤り = { code: e.code, message: e.message }; return steps(s.失敗なら); } return; }
    const t = attempt(() => スキル.read(p, 'utf8'), s.読めないとき);
    if (s.形 !== 'json') { v[s.読む] = t; return; }
    try { v[s.読む] = JSON.parse(t); } catch (e) {
      if (s.読めないとき === undefined) throw e;
      v.誤り = { code: e.code, message: e.message, '1行目': String(e.message).split(/\r?\n/)[0] };
      // JSON として読めないときに止めるかと、止め方(終了コードと文)は まとめ.sql/表の消す先.sql が決める
      const { 止め } = judgeValue('まとめ.sql/表の消す先.sql', { 解析に失敗: true, 止め方: s.読めないとき });
      if (止め !== null) return void stop(止め);
    }
    return;
  }
  if ('フォルダの一覧' in s) {
    const p = String(val(s.パス));
    const head = s.頭 === undefined ? '' : String(val(s.頭));
    v[s.フォルダの一覧] = fs.existsSync(p) ? fs.readdirSync(p).filter((n) => n.startsWith(head)).sort() : [];
    return;
  }
  if ('調べる' in s) {
    let st = null;
    try { st = fs.lstatSync(String(val(s.調べる))); } catch { st = null; }
    v[s.結果] = { ある: st !== null, リンク: st?.isSymbolicLink() ?? false };
    return;
  }
  if ('書く' in s) {
    const write = () => { const p = String(val(s.書く)); if (s.親を作る) fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, String(val(s.中身))); };
    // 「失敗を集める」は、書けなかったパスを並びに追加して、次へ進む
    if (s.失敗を集める) { try { write(); } catch { v[s.失敗を集める].push(String(val(s.書く))); } return; }
    return void attempt(write, s.失敗);
  }
  if ('つなぐ' in s) { v[s.つなぐ] = val(s.元).map(String).join(s.区切り); return; }
  // 引用符で囲んだ語は 1 つの引数にする(シェルを通さずに実行するため)
  if ('語に分ける' in s) { v[s.語に分ける] = [...String(val(s.元)).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]); return; }
  if ('追加' in s) { v[s.追加].push(val(s.値)); return; }
  // 区切りで分けて、前後の空白と末尾の形を除き、空の値を除く
  if ('区切る' in s) { const tail = s.末尾を除く === undefined ? null : new RegExp(s.末尾を除く); v[s.区切る] = String(val(s.元) ?? '').split(s.区切り).map((x) => x.trim()).map((x) => (tail ? x.replace(tail, '') : x)).filter((x) => x !== ''); return; }
  if ('置き換え' in s) { v[s.置き換え] = String(val(s.元)).replace(new RegExp(s.形, 'u'), s.先); return; }
  if ('分割' in s) { const all = val(s.元); const n = Number(val(s.数)); v[s.分割[0]] = all.slice(0, n); v[s.分割[1]] = all.slice(n); return; }
  if ('追記' in s) return void attempt(() => fs.appendFileSync(String(val(s.追記)), String(val(s.中身))), s.失敗);
  if ('フォルダを作る' in s) return void attempt(() => fs.mkdirSync(String(val(s.フォルダを作る)), { recursive: true }), s.失敗);
  if ('写す' in s) return void attempt(() => fs.copyFileSync(...val(s.写す)), s.失敗);
  if ('消す' in s) return void attempt(() => 一時の置き場で消す(under(s.消す), { フォルダごと: true }), s.失敗);
  if ('リンクを外す' in s) { const p = under(s.リンクを外す); if (fs.lstatSync(p).isSymbolicLink()) 一時の置き場で消す(p); return; }
  if ('リンクを張る' in s) return void attempt(() => fs.symlinkSync(String(val(s.リンクを張る.指す)), under(s.リンクを張る), 'junction'), s.失敗);
  if ('コマンド' in s || 'npm' in s) { v[s.結果 ?? 'r'] = result(spawnCommand(s)); return; }
  if ('伏せる' in s) { v[s.結果 ?? 'm'] = mask(s.伏せる); return; }
  if ('伏せた最後の行' in s) {
    const line = val(s.伏せた最後の行.元).最後の行;
    if (line === '出力なし') { v[s.結果] = line; return; }
    const m = mask({ secrets: s.伏せた最後の行.secrets }, `${line}\n`);
    v[s.結果] = m.終了 === 0 && m.行.length > 0 ? m.行[0] : HIDDEN;
    return;
  }
  if ('テストを動かす' in s) {
    // 1 回実行し、秘密の行を除いた出力をログに書き、この実行で新しく書かれた report.json の run を返す
    const t = s.テストを動かす;
    const at = (p) => (t.場所 === undefined ? p : path.resolve(String(val(t.場所)), p));
    const report = at(String(val(t.report)));
    const before = mtime(report);
    const r = spawnCommand({ npm: t.npm, 場所: t.場所 });
    if (r.error) { v[s.結果] = { 起動できない文: r.error.message, 新しい: false, run: null, 読めた: false }; return; }
    const log = at(String(val(t.ログ)));
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.writeFileSync(log, [r.stdout ?? '', r.stderr ?? ''].join(r.stdout?.endsWith('\n') === false ? '\n' : '').split(/\r?\n/).filter((l) => !SECRET.test(l)).join('\n'));
    const after = mtime(report);
    // この実行で report.json が新しく書かれたかは まとめ.sql/表の消す先.sql が決める。時刻はナノ秒の整数なので、字で渡す
    const { 新しい } = judgeValue('まとめ.sql/表の消す先.sql', { 新しさ: true, 前: before === null ? null : String(before), 後: after === null ? null : String(after) });
    const out = { 起動できない文: null, 新しい, run: null, 読めた: false };
    if (out.新しい) { try { out.run = JSON.parse(fs.readFileSync(report, 'utf8')).run ?? {}; out.読めた = true; } catch { out.読めた = false; } }
    v[s.結果] = out;
    return;
  }
  if ('呼ぶ' in s) {
    const mod = await import(pathToFileURL(part(s.呼ぶ)).href);
    let r;
    // 「なかったことにする」は、失敗したら結果を置き換えずに次へ進む
    // 「失敗なら」は、失敗の字を {{誤り.message}} に置いて、並べた手順へ進む
    if (s.失敗なら) { try { r = mod[s.関数](...val(s.引数 ?? [])); } catch (e) { v.誤り = { code: e.code, message: e.message }; return steps(s.失敗なら); } }
    else if (s.なかったことにする) { try { r = mod[s.関数](...val(s.引数 ?? [])); } catch { return; } }
    else attempt(() => { r = mod[s.関数](...val(s.引数 ?? [])); }, s.失敗);
    if (s.結果) v[s.結果] = r;
    return;
  }
  if ('SQL' in s) return void attempt(() => runSql(s.SQL, s.渡す), s.失敗);
  if ('PATHから' in s) {
    let found = null;
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      const f = path.join(dir, s.PATHから);
      if (!dir || !fs.existsSync(f)) continue;
      let text = '';
      try { text = fs.readFileSync(fs.realpathSync(f), 'utf8'); } catch { continue; }
      const m = new RegExp(s.形).exec(text);
      if (m) { found = m[1]; break; }
    }
    v[s.結果] = found;
    return;
  }
  throw new Error(`知らない手順 ${JSON.stringify(s).slice(0, 80)}`);
}

function parseArgs(spec, argv) {
  const pos = spec.位置 ?? [];
  pos.forEach((n, i) => { v[n] = argv[i]; });
  if (spec.残り) v[spec.残り] = argv.slice(pos.length);
  const used = new Set(pos.map((n, i) => i));
  for (const [flag, name] of Object.entries(spec.値 ?? {})) {
    const at = argv.indexOf(flag);
    v[`${name}あり`] = at >= 0;
    v[name] = at >= 0 ? argv[at + 1] ?? null : null;
    if (at >= 0) { used.add(at); used.add(at + 1); }
  }
  for (const [flag, name] of Object.entries(spec.有無 ?? {})) { v[name] = argv.includes(flag); argv.forEach((a, i) => { if (a === flag) used.add(i); }); }
  // 「順」は、位置のあとの引数を前から読み、知らない引数の所で読むのをやめる(その引数を {{知らない}} に置く)
  if (spec.順) {
    for (const name of Object.values(spec.順.値 ?? {})) v[name] = '';
    for (const name of Object.values(spec.順.有無 ?? {})) v[name] = false;
    v.知らない = null;
    for (let k = pos.length; k < argv.length; k++) {
      if (Object.hasOwn(spec.順.値 ?? {}, argv[k]) && argv[k + 1] !== undefined) v[spec.順.値[argv[k]]] = argv[++k];
      else if (Object.hasOwn(spec.順.有無 ?? {}, argv[k])) v[spec.順.有無[argv[k]]] = true;
      else { v.知らない = argv[k]; break; }
    }
  }
  // 決まった位置と旗と旗の値のほかの引数があるか
  if (spec.他は誤り && argv.some((a, i) => !used.has(i))) stop(spec.他は誤り);
}

const [name, ...argv] = ARGS;
try {
  let table;
  try { table = JSON.parse(fs.readFileSync(TABLE, 'utf8')); } catch (e) { stop({ 終了: 2, 理由: `決まり/e2eを動かす.json を読めない(${e.message})`, 次: 'スキルを入れ直してから、もう一度実行する。' }); }
  const row = table[name];
  if (!row) stop({ 終了: 2, 理由: `決まり/e2eを動かす.json に、行「${name ?? ''}」がない`, 次: 'step のコマンドの形を確かめてから、もう一度実行する。' });
  parts = row.部分 ?? {};
  parseArgs(row.引数 ?? {}, argv);
  if (row.想定外) process.on('uncaughtException', (e) => {
    // 理由の行を 1 行に収めるため、誤りの文は 1 行目だけを使い、誤りが起きた場所は、誤りの記録(stack)の「at 」で始まる 1 つ目の行を出す
    if (/\n\s+at /.test(String(e && e.stack))) console.error(`誤りの場所: ${e.stack.split('\n').find((l) => /^\s+at /.test(l)).trim()}`);
    console.error(止まる文(`${row.想定外} が、想定していない誤りで止まった(${String((e && e.message) || e).split('\n')[0]})。`, '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。'));
    // 出力を途中で切らないように、標準出力と標準エラーを書き終えてから、終了コード 2 で終わる
    process.exitCode = 2;
    process.stdout.write('', () => process.stderr.write('', () => process.exit()));
  });
  await steps(row.手順);
} catch (e) {
  if (!(e instanceof End)) throw e;
  // 大きい出力がパイプで切れないように、process.exit を使わず、終了コードだけを決める
  process.exitCode = e.code;
}
