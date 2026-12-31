#!/usr/bin/env node
// 目的: スキルの書き出し(JSON、md、テキスト)の、ただ 1 本のプログラム。引数を表にして、決まりの SQL が出した「書く先、表示、終了コード、中止の 2 行」のとおりに動く
// 引数: <決まり.sql(scripts/ からの道)> <名前>:=<値>… <名前>=<JSON のパス>…。JSON は、表「ファイル」に中身を入れ、表「値」に <名前>のパス を入れる。読めないときは <名前>の誤り を入れる。この形でない引数は、値「余り」に入れる。値「スキルのフォルダ」に、scripts/ の 1 つ上の道を入れる。「--形 <名前>=<JSON Schema(scripts/ からの道)>」は、その JSON の形を確かめ、外れの全件を理由に出して 1 で終わる。「<道>:<終了>」と書くと、その終了コードで終わる。「<道>:<形の終了>:<読めない終了>」で、読めないときの終了コードを分ける。「--確かめ <名前>=<JSON Schema>:<決まり.sql>」は、その JSON を確かめ、外れの行の配列を表「ファイル」の <名前>の外れ に入れる(中止は決まりの「問題」で出す)。「--確かめの失敗 <終了>」(--確かめ の直後に置く)は、確かめが実行できないとき(前提ツールの Ajv がないなど)の理由と次にすることを出して、この終了コードで終わる。「--事実 <事実のプログラム(scripts/ からの道)>」は、確かめる.mjs の --事実 と同じ形で、default の関数 (値の入力, 実行した場所, パスの入力) が返す {名前: 事実} を、字は表「値」に、ほかは表「ファイル」に入れる。JSON として読めた入力は、値 <名前>の整形(字下げ 2 と末尾の改行)も持つ
// 決まりの .sql: 表「要る入力」と、ビュー「問題」(場所, 理由, 直し方, 終了)のほかに、ビュー「出す物」の「書く」([{先, 中身 か json か 元, 控え, 形}]。中身は字、json は字下げ 2 で書く値、元は写す元のファイル。形は、書く中身を確かめる JSON Schema(scripts/ からの道)で、外れがあれば何も書かない)、「形の外れ」({理由, 次, 終了}。{先}{形}{件数}{最初} を置き換える。終了がないときは 2)、「控え」(一覧の JSON のパス)、「書けない」({理由, 次, 終了, 止める}。{先} は書けなかった先に置き換える。理由と次の {済} は、この回に書けた行の控え(ないときは先)を「、」でつないだ字(0 件は「なし」)に置き換える。行の "済に出さない": true は、{済} の並びに入れない。止める が true のときは、最初に書けなかった行で、後の行を書かない。終了がないときは 2)、「後で中止」({理由, 次, 終了}。書いて表示したあとに、理由の 2 行を標準エラーに出して、この終了コードで終わる)、「表示」(行か値の配列)、「終了」、「フォルダ」(作る空のフォルダの道の配列)、「道具を消す」(消すフォルダの道の配列)を持つ
// 受け渡し: 決まりの行「-- 受け渡し: {名前, フォルダ, ファイル, 形, 次}」(何行でもよい)は、引数「フォルダ」の下の JSON「ファイル」を、読めるか、JSON か、references/ の「形」に合うかで確かめ、表「ファイル」の「名前」に中身を入れる。読む前に決まりを 1 回動かし、問題があれば(引数の誤りなど)読まない。合否と止まる文は 受け渡しの止め.sql が決め、「次」は、そのときの、ユーザーが次にすること
// 伏せる: 「--伏せる <モジュール(scripts/ からの道)>[:<関数の名前>]」(決まりの直後に置く。名前がないときは default)。表示、中止の 2 行、形の外れの行を、出す直前に、その関数で行の全体ごと伏せる(理由と次にすることの 2 行は、つないだ 1 つの字で渡す)。読み込めないか、関数が字を返さないときは、何も出さず、何も書かずに 2 で終わる。書くファイルの中身は伏せない
// 2 つ以上の step が使う理由: 引数の違い
// 読み直し: 「書く」の行の "読み直す": true は、書いたあとに読み直し、中身が違えば書けないとする。「問題」の直し方が NULL の行は、理由の字をそのまま標準エラーに出して、その終了コードで終わる
// 権限: 「書く」の行の "権限": "600" は、書くファイルの権限をその値にする(中身を書く前にする)。"フォルダの権限": "700" は、この行で新しく作るフォルダの権限にする
// ないときだけ書く: 「書く」の行の "ないときだけ": true。先があれば書けないとする。書いたあとに読み直して、同じ中身かを確かめる。書くことと消すことのどれかが失敗したら、この回に「ないときだけ」で作ったファイルを消す。書くのに失敗したときは、「消す」を行わない
// 決まりの行「-- 字を守る」は、SQL の関数が読んだ字(欄の名前を含む)の NUL と片方だけのサロゲートを、出す文で元の字のままにする
// ファイルを消す: 「出す物」の「消す」([道])。消せるのは、決まりの .sql の行「-- 消してよい: {"フォルダ": 道, "名前": 字}」(何行でもよい)が宣言したフォルダの直下の、名前が合う普通のファイルだけ。{引数の名前} は、引数の値に置き換える(フォルダが {名前} か {名前}/決まった道 のときは、先頭の道をそのまま使い、決まった道の所にリンクがあれば断る。ほかは区切りの字を持たない 1 つの名前だけ)。名前の * は任意の字。.. を持つ道、リンク、フォルダ、宣言の外は、1 つでもあれば、何も書かず、何も消さずに 2 で終わる。相対のフォルダは、途中にリンクがあれば断る。ないファイルは消したとする。宣言の "空なら消す": true は、消したあとにそのフォルダが空ならフォルダも消す。「消した表示」(字。{先} を置き換える)は、消した道ごとに「表示」のあとに出す。「消せない」({理由, 次, 終了}。{先}{コード} を置き換える。終了がないときは 2)は、消せなかったときの文
// 決まりの行「-- 読めないフォルダ: {終了, 理由, 次}」は、一覧 が読めないフォルダで止まったときの文と終了コードを決める({道}{コード} を置き換える)
// 消せる物: このスキルのフォルダの中にある、名前が .tools か .npm-cache の物だけ。ほかの道が 1 つでもあれば、何も消さず、何も書かずに 2 で終わる
// 書くもの: 決まりの「書く」が挙げたファイルと、「控え」の一覧(書けた物を足す)。問題の行が 1 つでもあれば、何も書かない
// 終了コード: 「出す物」の「終了」(ないときは 0)。中止は問題の行の「終了」
import スキル from '../スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkSchemaShape, describeErrors, judgeSync, judgeValue, loadAjv, runShape, 一時の置き場で消す, 字を替える } from './確かめる.mjs';
import { 止まる文 } from './止まる文.mjs';
import { 正規表現に逃がす } from './決まった値.mjs';

// 出す字は、すべてここを通す。「--伏せる」がないときは、字をそのまま返す
let mask = (s) => s;
const stop = (理由, 次, code = 2) => { console.error(mask(止まる文(理由, 次))); process.exit(code); };
const [rules, ...args] = process.argv.slice(2);
// 決まりの 1 行「-- 読めないフォルダ: {"終了":…,"理由":"…{道}…{コード}…","次":"…"}」があるときは、SQL の 一覧 が読めないフォルダで止まったときの文と終了コードを、その行で決める
function unreadableFolder(e) {
  const m = String(e.message).split('\n')[0].match(/フォルダを読めない: (.*)\(([^()]*)\)$/);
  const own = m && fs.readFileSync(スキル.part(path.resolve(scripts, rules)), 'utf8').match(/^-- 読めないフォルダ: (.+)$/m);
  if (!own) return;
  const d = JSON.parse(own[1]);
  const fill = (s) => s.replaceAll('{道}', () => m[1]).replaceAll('{コード}', () => m[2]);
  stop(fill(d.理由), fill(d.次), d.終了 ?? 2);
}
if (!rules) stop('決まりの .sql の引数がない', 'node 書き出す.mjs <決まり.sql> <名前>:=<値> の形で実行し直す。');
const inputs = {};
const schemas = {};
const codes = {};
// このファイルを 共通/ に 1 つだけ置いたときは、決まりの道(全体の道)から上へたどり、SKILL.md があるフォルダの scripts/ を使う。見つからないときは、このファイルの 1 つ上
const skillOf = (d) => (fs.existsSync(path.join(d, 'SKILL.md')) ? d : path.dirname(d) === d ? null : skillOf(path.dirname(d)));
const own = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const found = path.isAbsolute(rules) ? skillOf(path.dirname(rules)) : null;
const scripts = found ? path.join(found, 'scripts') : path.join(スキル.dir(), 'scripts');
if (args[0] === '--伏せる') {
  const [file, name = 'default'] = args.splice(0, 2)[1].split(':');
  // 伏せられないまま字を出さないように、失敗の文は、決まった字だけにする
  const refuse = () => { process.stderr.write(`${止まる文('出力を伏せる部品を使えないので、何も出さず、何も書かない。', 'スキルを入れ直してから、もう一度実行する。')}\n`); process.exit(2); };
  let fn;
  try { fn = (await import(pathToFileURL(スキル.part(path.resolve(scripts, file))).href))[name]; } catch { refuse(); }
  if (typeof fn !== 'function') refuse();
  mask = (s) => { try { const out = fn(s); if (typeof out === 'string') return out; } catch { /* 下で断る */ } refuse(); };
  // 捕まえていない誤りの文にも、入力の字が入ることがある
  process.on('uncaughtException', (e) => stop(`書き出しを続けられない(${String(e.message).split('\n')[0]})`, 'スキルを入れ直してから、もう一度実行する。'));
}
while (args[0] === '--形') { const [name, spec] = args.splice(0, 2)[1].split('='); const [file, code, unread = code] = spec.split(':'); schemas[name] = path.resolve(scripts, file); if (code) codes[name] = { 形: Number(code), 読めない: Number(unread) }; }
const checks = {};
// 決まりが、このスキルの assets/ を読めるようにするため
inputs.スキルのフォルダ = { 値: path.dirname(scripts) };
while (args[0] === '--確かめ') { const [name, spec] = args.splice(0, 2)[1].split('='); const [schema, sql] = spec.split(':'); checks[name] = { schema: path.resolve(scripts, schema), rules: path.resolve(scripts, sql) }; }
let checkExit;
if (args[0] === '--確かめの失敗') checkExit = Number(args.splice(0, 2)[1]);
let facts;
if (args[0] === '--事実') facts = スキル.part(path.resolve(scripts, args.splice(0, 2)[1]));
const paths = {};
for (const a of args) {
  const m = a.match(/^([^=]+?)(:?=)([\s\S]*)$/);
  if (!m) { inputs.余り = { 値: a }; continue; }
  const [, name, op, value] = m;
  // 「名前=-」は、その入力がないことを表す
  if (op === '=' && value === '-') continue;
  if (op === ':=') { inputs[name] = { 値: value }; continue; }
  inputs[`${name}のパス`] = { 値: value };
  paths[name] = value;
  if (schemas[name]) { inputs[name] = { パス: value }; continue; }
  try { inputs[name] = { 中身: JSON.parse(fs.readFileSync(スキル.part(value), 'utf8')) }; inputs[`${name}の整形`] = { 値: `${JSON.stringify(inputs[name].中身, null, 2)}\n` }; } catch (e) { inputs[`${name}の誤り`] = { 値: e.message }; }
}
// NUL と片方だけのサロゲートは SQL を通すと別の字になるので、材料にない私用領域の字に替えて渡し、戻す
function judgeHandOver(material) {
  const { 替える, 戻す } = 字を替える(material);
  const sent = 替える(material);
  const h = judgeSync({ rules: fileURLToPath(new URL('../決まり/受け渡しの止め.sql', import.meta.url)), inputs: { 材料: { 中身: sent } } });
  const restore = (t) => 戻す(String(t));
  const [p] = h.問題;
  if (!p) return;
  for (const l of h.出す物.行) console.error(mask(restore(l)));
  stop(restore(p.理由), restore(p.直し方), p.終了);
}
function handOver({ フォルダ, ファイル, 形, 次 }) {
  const 道 = path.join(inputs[フォルダ].値, ファイル);
  const material = { 道, 形, 終了: 2, 次, 行: [] };
  let text, value;
  try { text = fs.readFileSync(道, 'utf8'); } catch (e) { judgeHandOver({ ...material, 読めない: String(e.code) }); }
  try { value = JSON.parse(text); } catch (e) { judgeHandOver({ ...material, JSONの誤り: e.message.split('\n')[0] }); }
  const shape = runShape(path.join(スキル.dir(), 'references', `${形}.schema.json`), 道);
  judgeHandOver({ ...material, 形の終了: shape.code, 行: shape.lines });
  return value;
}
let r;
try { try { for (const [name, c] of Object.entries(checks)) if (inputs[name]) inputs[`${name}の外れ`] = { 中身: judgeSync({ rules: c.rules, schemas: { 中身: c.schema }, inputs: { 中身: { パス: inputs[`${name}のパス`].値 } } }).問題.map((p) => `${p.場所}: ${p.理由}`) };
} catch (e) {
  if (checkExit === undefined) throw e;
  // 前提ツールがないときの文は「理由: …。ユーザーが次にすること: …」の形で投げられるので、2 行に分けて出す
  const said = String(e.message).match(/^理由: ([\s\S]*?)。?ユーザーが次にすること: ([\s\S]*)$/);
  stop(said?.[1] ?? `確かめを実行できない(${e.message.split('\n')[0]})`, said?.[2] ?? 'スキルを入れ直してから、もう一度実行する。', checkExit);
}
  // 事実のプログラムは、値と、「名前=<道>」の道を受け取り、事実だけを返す。合否は決まりが決める
  const mod = facts && (await import(pathToFileURL(facts).href)).default;
  // CommonJS の部品は、module.exports.事実 に関数を置く
  const made = facts ? await (typeof mod === 'function' ? mod : mod.事実)(Object.fromEntries(Object.entries(inputs).filter(([, v]) => '値' in v).map(([k, v]) => [k, v.値])), process.cwd(), paths) : undefined;
  // 決まりの行「-- 字を守る」があるときは、SQL の関数が返す NUL と片方だけのサロゲートを、元の字のまま出す
  const 守る = /^-- 字を守る$/m.test(fs.readFileSync(スキル.part(path.resolve(scripts, rules)), 'utf8')) ? [] : undefined;
  const run = () => judgeSync({ rules: path.resolve(scripts, rules), schemas, codes, inputs, made, 守る });
  r = run();
  const wanted = [...fs.readFileSync(スキル.part(path.resolve(scripts, rules)), 'utf8').matchAll(/^-- 受け渡し: (.+)$/gm)].map((m) => JSON.parse(m[1]));
  if (wanted.length && !r.問題.length) {
    for (const w of wanted) inputs[w.名前] = { 中身: handOver(w) };
    r = run();
  } }
catch (e) { if (e.案内) stop(...e.案内); unreadableFolder(e); stop(`書き出しの決まりを実行できない(${e.message.split('\n')[0]})`, 'スキルを入れ直してから、もう一度実行する。'); }
// 形の外れと読めない入力は全件を出し、決まりの問題は先頭の 1 件だけを出す
const bad = r.問題.filter((p) => Object.keys(schemas).some((n) => p.場所.startsWith(`${n} の `) || p.場所 === inputs[n]?.パス));
if (bad.length) stop(bad.map((p) => `${p.場所}: ${p.理由}`).join('、'), bad[0].直し方, bad[0].終了);
// 直し方が NULL の行は、理由の字(何行でもよい)をそのまま標準エラーに出す
// 「出す物」の「注記」は、違反でない知らせなので、標準出力に出す
if (r.問題.length && r.問題[0].直し方 === null) { for (const l of r.出す物?.注記 ?? []) console.log(mask(l)); console.error(mask(r.問題[0].理由)); process.exit(r.問題[0].終了); }
if (r.問題.length) stop(r.問題[0].理由, r.問題[0].直し方, r.問題[0].終了);
const { 書く, 控え, 書けない, 形の外れ, 後で中止, 表示 = [], 終了 = 0, フォルダ = [], 道具を消す = [], 消す = [], 消した表示, 消せない } = r.出す物 ?? {};
// 親のフォルダは実体の道で比べる(リンクをたどって外に出る道を断るため)。消す物そのものがリンクのときは、リンクだけが消える
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
const skill = real(path.dirname(scripts));
// 合否と文は、書き出しの道具の消す物.sql が決める。ここは実体の道などの事実を集める
const 道具 = [];
道具を消す.filter((p) => { const parent = real(path.dirname(path.resolve(p))); 道具.push({ 道: p, 名: path.basename(path.resolve(p)), 親: parent }); return false; });
if (道具.length) {
  const { 理由 } = judgeValue('書き出しの道具の消す物.sql', { 道具, スキル: skill, 区切り: path.sep });
  if (理由 !== null) stop(理由, 'スキルを入れ直してから、もう一度実行する。');
}
// 宣言は決まりの .sql の行だけから読む(入力の中身が、消してよい場所を広げられないようにする)
const allowed = [];
// 合否と文は、書き出しの消すファイル.sql が決める。ここは宣言の置き換えと、道とファイルの事実を集める
if (消す.length) {
  const stat = (p) => { try { return { info: fs.lstatSync(p), 誤り: null }; } catch (e) { return { info: null, 誤り: e.code === 'ENOENT' ? null : e.code }; } };
  const value = (name) => inputs[name]?.値;
  const 宣言 = [];
  for (const [, line] of fs.readFileSync(スキル.part(path.resolve(scripts, rules)), 'utf8').matchAll(/^-- 消してよい: (.+)$/gm)) {
    const d = JSON.parse(line);
    // 先頭の {名前} は、引数の道。そのあとに続くのは、置き換えのない、.. を持たない道だけ
    const whole = d.フォルダ.match(/^\{([^{}]+)\}((?:\/(?!\.\.(?:\/|$))[^{}/]+)*)$/);
    const 値 = [];
    const take = (n) => { const v = value(n); 値.push({ 型: typeof v, 字: typeof v === 'string' ? v : '', NUL: String(v).includes('\0') }); return v; };
    const head = whole && value(whole[1]);
    const folder = whole ? head && path.join(head, whole[2]) : d.フォルダ.replace(/\{([^{}]+)\}/g, (_, n) => take(n));
    let fixed = '';
    const pattern = d.名前.split(/(\{[^{}]+\}|\*)/).map((part) => {
      if (part === '*') return '[^/\\\\]*';
      const m = part.match(/^\{([^{}]+)\}$/);
      const v = m ? take(m[1]) : part;
      fixed += v ?? '';
      return 正規表現に逃がす(String(v));
    }).join('');
    宣言.push({ 値, 固定: fixed !== '', フォルダ: Boolean(folder), folder, empty: d.空なら消す === true, head: whole && whole[2] ? { dir: head, rest: whole[2] } : null, name: new RegExp(`^${pattern}$`, 'u') });
  }
  // 宣言のフォルダの、実体で期待する道
  const expected = (a) => (a.head ? path.join(real(a.head.dir) ?? '', a.head.rest) : path.isAbsolute(a.folder) ? real(a.folder) : path.join(real(process.cwd()), path.relative(process.cwd(), path.resolve(a.folder))));
  const 物 = [];
  for (const p of 消す) {
    const 事実 = { 道: `${p}`, 型: typeof p };
    物.push(事実);
    if (typeof p !== 'string') continue;
    const abs = path.resolve(p);
    const own = 宣言.flatMap((a, i) => (a.フォルダ && a.固定 && a.name.test(path.basename(abs)) && path.dirname(abs) === path.resolve(a.folder) ? [[a, i]] : []));
    const { info, 誤り } = own.length ? stat(abs) : { info: null, 誤り: null };
    const file = info !== null && info.isFile();
    Object.assign(事実, { 実の道: abs, 末尾が区切り: /[/\\]$/.test(p), 誤り, 有る: info !== null, ファイル: file, リンク: info !== null && info.isSymbolicLink(), 親: file ? real(path.dirname(abs)) : null, 合う: own.map(([a, i]) => ({ 宣言: i, 親: file ? expected(a) : null })) });
  }
  const r = judgeValue('書き出しの消すファイル.sql', { 宣言, 消す: 物 });
  if (r.理由 !== null) stop(r.理由, 'スキルを入れ直してから、もう一度実行する。');
  for (const i of r.使う宣言) allowed.push(宣言[i]);
}
for (const p of 道具を消す) {
  try { 一時の置き場で消す(p, { フォルダごと: true }); }
  catch (e) { stop(`${p} を消せない(${e.code})`, `${path.dirname(p)} に書けるかを確かめてから、もう一度実行する。`); }
}
// 「形」を持つ書く物は、どれかを書く前に、全部の中身の形を確かめる(外れがあれば何も書かない)
for (const w of 書く ?? []) {
  if (w.形 === undefined) continue;
  const lines = [];
  let unread;
  try {
    const schema = JSON.parse(fs.readFileSync(スキル.part(path.resolve(scripts, w.形)), 'utf8'));
    const own = checkSchemaShape(schema);
    if (own.length) lines.push(...own);
    else {
      const { Ajv, addFormats, ajvKeywords } = loadAjv();
      const ajv = new Ajv({ strict: true, allErrors: true });
      addFormats(ajv);
      ajvKeywords(ajv);
      const validate = ajv.compile(schema);
      let data = w.json;
      if (data === undefined) {
        const text = w.中身 ?? fs.readFileSync(w.元, 'utf8');
        try { data = JSON.parse(text); } catch (e) { unread = e.message.split('\n')[0]; }
      }
      if (unread === undefined && !validate(data)) lines.push(...describeErrors(validate.errors));
    }
  } catch (e) { stop(`${w.先} の形の確かめを実行できない(${e.message.split('\n')[0]})`, '中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。足りないツールがないときは、理由の行が指すファイルを直してから、もう一度実行する。'); }
  // 書く中身を JSON として読めないときの文と終了コードも、書く中身の形の外れ.sql が決める
  if (unread !== undefined) { const r = judgeValue('書く中身の形の外れ.sql', { 誤り: unread, 先: String(w.先) }); stop(r.理由, r.次, r.終了); }
  if (!lines.length) continue;
  // 出す行、中止の理由と次にすること、終了コードは 書く中身の形の外れ.sql が決める
  const r = judgeValue('書く中身の形の外れ.sql', { 外れ: lines, 先: String(w.先), 形: path.basename(w.形), 指定: 形の外れ ?? null });
  for (const l of r.行) console.error(mask(l));
  stop(r.理由, r.次, r.終了);
}
// 書いたあとに読み直した中身が違うかと、{コード} に出す字は、書いた中身.sql が決める
const readBack = (w, text) => {
  const same = fs.readFileSync(w.先).equals(Buffer.from(text ?? fs.readFileSync(w.元)));
  const { 符号 } = judgeSync({ rules: fileURLToPath(new URL('./書いた中身.sql', import.meta.url)), inputs: { 道: { 値: String(w.先) }, 親: { 値: path.dirname(w.先) }, 誤り: { 値: '' }, 同じ: { 値: same ? '1' : '0' } } }).出す物;
  if (符号 !== null) throw new Error(符号);
};
const done = [];
const wrote = []; // この回に書けた「書く」の行の控え(ないときは先)。「書けない」の {済} に使う
const failed = [];
for (const d of フォルダ) {
  try { fs.mkdirSync(d, { recursive: true }); } catch { failed.push(d); }
}
// この回に「ないときだけ」で作ったファイル。失敗したら、これだけを消す
const created = [];
let exclusive = false;
let code;
for (const w of 書く ?? []) {
  try {
    fs.mkdirSync(path.dirname(w.先), { recursive: true, ...(w.フォルダの権限 && { mode: parseInt(w.フォルダの権限, 8) }) });
    const mode = w.権限 ? parseInt(w.権限, 8) : undefined;
    const text = w.元 !== undefined ? null : w.json === undefined ? w.中身 : `${JSON.stringify(w.json, null, 2)}\n`;
    if (w.ないときだけ) {
      exclusive = true;
      const fd = fs.openSync(w.先, 'wx', mode);
      created.push({ path: w.先, key: w.控え });
      try { if (mode !== undefined) fs.fchmodSync(fd, mode); fs.writeFileSync(fd, text ?? fs.readFileSync(w.元)); } finally { fs.closeSync(fd); }
      readBack(w, text);
    } else if (mode !== undefined) {
      // 秘密の値を持つファイルが、広い権限で読める間を作らないように、権限を変えてから中身を書く
      const fd = fs.openSync(w.先, 'a', mode);
      try { fs.fchmodSync(fd, mode); fs.ftruncateSync(fd); fs.writeFileSync(fd, text ?? fs.readFileSync(w.元)); } finally { fs.closeSync(fd); }
    } else if (text === null) fs.copyFileSync(w.元, w.先);
    else fs.writeFileSync(w.先, text);
    if (w.読み直す && !w.ないときだけ) readBack(w, text);
    done.push(w.控え);
    if (!w.済に出さない) wrote.push(w.控え ?? w.先);
  } catch (e) { code ??= e.code ?? e.message; failed.push(w.先); if (exclusive || 書けない?.止める) break; }
}
// 消すのは、書くことが全部できたあとだけ
const removed = [];
const kept = [];
if (!failed.length) for (const p of 消す) {
  try { 一時の置き場で消す(p); removed.push(p); }
  catch (e) { code ??= e.code; kept.push(p); }
}
// 「空なら消す」のフォルダは、中が空のときだけ消える(空でないフォルダは消さない)
if (!failed.length && !kept.length) for (const a of allowed) if (a.empty) try { 一時の置き場で消す(a.folder, { 空だけ: true }); } catch { /* 空でないか、ない */ }
if (failed.length || kept.length) for (const c of created) {
  try { 一時の置き場で消す(c.path); const at = done.indexOf(c.key); if (at >= 0) done.splice(at, 1); const w = wrote.indexOf(c.key ?? c.path); if (w >= 0) wrote.splice(w, 1); } catch { /* 消せなくても、失敗の理由を出して終わる */ }
}
if (書く && 控え) {
  const now = fs.existsSync(控え) ? JSON.parse(fs.readFileSync(控え, 'utf8')) : [];
  fs.writeFileSync(控え, `${JSON.stringify([...new Set([...now, ...done.filter(Boolean)])], null, 2)}\n`);
}
// 表示が多いときに途中で切れないように、最後は process.exit を使わずに終わる
const show = () => {
  for (const line of 表示) console.log(mask(typeof line === 'string' ? line : JSON.stringify(line, null, 2)));
  if (消した表示) for (const p of removed) console.log(mask(消した表示.replaceAll('{先}', () => p)));
};
const fill = (s, list) => s.replaceAll('{先}', () => list.join('、')).replaceAll('{コード}', () => code);
const written = (s) => s.replaceAll('{済}', () => wrote.join('、') || 'なし');
if (failed.length) stop(written(fill(書けない?.理由 ?? '{先} を書けない。', failed)), written(書けない?.次 ?? 'フォルダの権限を確かめてから、もう一度実行する。'), 書けない?.終了 ?? 2);
// 消せなかったときも、消せた物は伝える
if (kept.length) { show(); process.exitCode = 消せない?.終了 ?? 2; console.error(mask(止まる文(fill(消せない?.理由 ?? '{先} を消せない。', kept), 消せない?.次 ?? 'フォルダの権限を確かめてから、もう一度実行する。'))); }
else {
  show();
  // 後で中止の 2 行
  if (後で中止) console.error(mask(止まる文(後で中止.理由, 後で中止.次)));
  process.exitCode = 後で中止?.終了 ?? 終了;
}
