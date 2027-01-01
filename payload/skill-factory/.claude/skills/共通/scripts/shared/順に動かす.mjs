#!/usr/bin/env node
// 目的: スキルの scripts/決まり/順に動かす.json の表の 1 行を読み、引数の形を見て、同じスキルの別のスクリプトを順に動かし、終了コードと出力で次の動作を決める(共有の 1 本)
// 引数: [<表(決まり/順に動かす.json)のパス>] <表の行の名前> [その行が決める引数]…
// 読むもの: 1 つ目の引数が .json で終わるときはその表、ないときはこのファイルの 1 つ上のフォルダの 決まり/順に動かす.json。動かすスクリプトは表のフォルダから探す(このファイルを 共通/ に置くときは、表のパスを渡す)。テストのときだけ、環境変数 RUN_STEPS_SCRIPTS_DIR で、動かすスクリプトを探すフォルダを差し替える
// 書くもの: 表の行が決める物(フォルダを作る、動かしたスクリプトが書く物)。標準出力と標準エラーは、表の行が決める
// 終了コード: 表の行が決める。表か行がないときは 2
// 表の形: { "<名前>": { "引数": { "並び": [..], "旗": [..], "値を取る旗": [..], "ちょうど": [..], "形": {名前: 正規表現}, "絶対パス": [..], "誤り": 止め方 }, "手順": [手順…] } }
// 引数の「値を取る旗」: {旗: 値の名前}。これがある行は、旗と値を取る旗だけを受け、ほかは誤り。「重ねない」は同じ旗の 2 回目と値のない旗を誤りにする。「要る」の値は空なら誤り
// 行の「件ごと」: 引数の「残り」に入った件ごとに「動かす」の [スクリプト, 引数, 出力の JSON を持つか] を順に動かし、「飛ばす終了」でその件を終える。ほかの 0 でない終了コードは中止。最後に {欄: [行…]} を出す
// 引数の「末尾の組」: 並びのあとに {旗} {値} の組を 1 つだけ受ける(値の名前は旗から -- を除いた字)
// 手順の {形を確かめて読む: 値の名前, パス, 形, 次}: references/<形>.schema.json を確かめて読む(合否と止まる文は、このファイルと同じフォルダの まとめ.sql/順に動かすの受け渡し.sql)。{もし: {欄が空でない: [値の名前, 欄]}} で配列の欄を見る
// 引数の項の {JSONで: 値の名前, 前}: 値(残りの配列など)を JSON の文にして、前の字を付けて 1 つの引数にする
// 手順の {置く, 絶対: 道} は絶対パスにする。{動かす} の欄「実行するフォルダ」は、子のプロセスのカレントのフォルダ
// 手順: {もし: 条件, する: [手順…]} / {あれば: パス, する} / {止める: 止め方}(止め方の「後の文」は、写した標準エラーのあとに出す) / {JSONを読む, パス, 読めないとき} / {置く, 欄: [JSON の値, 欄], nullなら: 止め方(JSON が null のとき)} / {置く, 結ぶ: [道…]} / {足す, 末尾の改行を除く, から} / {足したものを出す} /
//       条件は {旗} {旗なし} {空: 値の名前} {値, が} {結果, 終了が|終了がほか, 出力に, エラーに, エラーにない}(正規表現)
//       動かす の引数の 1 つは、文のほか {旗, 値: [..]}(旗があるときだけ) と {あるなら: 値の名前, 値: [..]}
// 手順: {置く, 値} / {取る, 元, 名前だけ, 形, ないとき} / {読む, パス, 読めないとき} / {ある|ない|空でない: パス, でないとき} / {フォルダを作る: パス(その親を作る)} /
//       {動かす, 差し替え, 引数, 旗を渡す, 結果} / {結果, 起動できないとき} / {結果, 終了が|終了がほか, なら: 止め方} / {出す} / {終わる}
// 止め方: { 終了: 数か "{{r.終了}}", 理由, 次, 文(そのまま標準エラーへ), 出す(標準出力へ), 標準エラーを写す: 結果の名前, 標準出力を写す: 結果の名前 }
// 文の中の {{名前}} は値に置き換える。{{r.終了}}、{{r.最初の行}}(標準エラーか標準出力の最初の空でない行。なければ「出力なし」)、{{r.標準エラーの 1 行目か終了}}、{{r.誤り}}、{{r.終了=3}}(true か false)
//
// 行が {"流れ": {…}} のとき(手順の進め方): node 順に動かす.mjs <行の名前> "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...
//   表の step を順に動かし、表にない番号(SKILL.md の step)か中止で止まって、標準出力に {"次の step", "値", "実行したコマンド", "表示"} を出す。値は <一時フォルダ>/手順の進め方の値.json に持つ。
//   値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる。終了コードは 0(SKILL.md の step で止まった)、1(中止)、2(呼び出しの誤り、値が足りない)
//   流れの欄: 差し替え(テストで動かすスクリプトのスキルのフォルダを差し替える環境変数) / 上限(step の数) / 一時フォルダの step / JSON(全体 か 最後の行) / 読む物(想定外の誤りの文) /
//     実行するフォルダの値(値の名前。そのフォルダで動かし、出力に「フォルダ」を足す) / 値の形(受け渡し は まとめ.sql/順に動かすの受け渡し.sql、json-files は同じスキルの部品で、値のファイルの形を確かめる) /
//     呼び出しの誤りに 2 行を足す / 問題を読む(標準出力の JSON の「問題」を中止の文にする) / step
//   step の欄: 動かす / 名前(中止の文で出す名前) / 必要(値がないと終了コード 2) / 引数 / 次 / 決める
//   引数の 1 つ: 文({{tmp}} {{t:一時フォルダの下}} {{skill}} {{skill:スキルの下}} {{step}} {{必要:値}} {{入力:値。なければ確定した入力.json}}) / {値, どれか} / {値の配列, 欄} /
//     {組の一覧: [ファイル, 形, 書く step, 欄], 足りない値, 渡し方} / {フォルダのJSON} / {もし: {値, が} か {長さがある, ある}, なら: [..], ほか: [..]} / {パス: [..]}
//   次: {終了コード: 次の step か {元, 表} か {空の配列, 空, ほか} か {回数, 未満, 次}}。どれにも合わないときは中止
//   決める(中止でないときだけ、上から順に): {値, 元, 終了(その終了コードのときだけ), 終了ごと(その終了コードのときに置く値)} / {表示: 元, 終了} / {捨てる: [値の名前], もし: [値の名前, 文], 終了}
//     元: 文か {もし…} / {json: 欄か true, 欠けたら} / {標準出力: "全体"|"末尾の改行を除く"|"最初の行"|"全行"} / {頭: 語, つなぐ, 最後, ないとき} / {行: 正規表現, つなぐ} / {理由か最初の行} /
//       {標準エラーの組: 正規表現, 除く頭, 欄} / {形のファイルの欄: [ファイル, 形, 書く step, 欄], なければ} / {ファイルの欄: [ファイル, 欄], どれか, 違うとき}
import スキル from '../スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 止まる文 } from './止まる文.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 表は、1 つ目の引数(表のパス)。引数がないときは、このファイルの 1 つ上のフォルダ
const ARGS = process.argv.slice(2);
const TABLE = ARGS[0]?.endsWith('.json') ? path.resolve(ARGS.shift()) : path.join(スキル.dir(), 'scripts', '決まり/順に動かす.json');
// 表は scripts/決まり/ に置く。動かすスクリプトは、その 1 つ上の scripts/ から探す
const 表のフォルダ = path.basename(path.dirname(TABLE)) === '決まり' ? path.dirname(path.dirname(TABLE)) : path.dirname(TABLE);
const SCRIPTS = process.env.RUN_STEPS_SCRIPTS_DIR || 表のフォルダ;
// 部品は、表のフォルダ(スキルの scripts/)にあればそれを、なければこのファイルの 1 つ上のフォルダの物を使う
const part = (file) => pathToFileURL([path.join(表のフォルダ, file), path.join(HERE, '..', file)].find((p) => fs.existsSync(p)) ?? path.join(HERE, '..', file)).href;
const fail = (text) => { process.stderr.write(`${止まる文(text, 'scripts/決まり/順に動かす.json と、step のコマンドの形を確かめてから、もう一度実行する。')}\n`); process.exit(2); };

const [name, ...argv] = ARGS;
let table;
try { table = JSON.parse(fs.readFileSync(TABLE, 'utf8')); } catch (e) { fail(`決まり/順に動かす.json を読めない(${e.message})`); }
const row = table[name];
if (!row) fail(`決まり/順に動かす.json に、行「${name ?? ''}」がない`);

const v = {};      // 値
const res = {};    // 動かした結果
const flags = new Set();
const nonBlank = (t) => String(t ?? '').split('\n').find((l) => l.trim());
const readFailed = (e) => { v.誤り = e.message; v.誤りの1行目 = nonBlank(e.message) ?? '標準エラーなし'; };
const fill = (s) => String(s).replace(/\{\{([^{}]+)\}\}/g, (m, k) => {
  if (k in v) return v[k];
  const d = k.match(/^([^.=]+)\.(.+)$/);
  if (!d || !(d[1] in res)) return m;
  const r = res[d[1]];
  if (d[2] === '終了') return String(r.status);
  if (d[2] === '最初の行') return (r.stderr || r.stdout || '').split('\n').find(Boolean) ?? '出力なし';
  if (d[2] === '標準エラーの 1 行目か終了') return (r.stderr || '').split('\n')[0] || `終了コード ${r.status}`;
  if (d[2] === '誤り') return r.error ? (r.error.code ?? r.error.message) : '';
  if (d[2] === '標準出力') return r.stdout ?? '';
  if (d[2] === '標準エラー') return r.stderr ?? '';
  if (d[2] === '最初の段落') return (r.stdout ?? '').split('\n\n')[0];
  if (d[2] === '末尾の改行を除く出力') return (r.stdout ?? '').replace(/\n+$/, '');
  if (d[2] === 'エラーの最初の行') return nonBlank(r.stderr) ?? '標準エラーなし';
  if (d[2] === '誤りか終了') return r.error?.message ?? `終了コード ${r.status}`;
  const eq = d[2].match(/^終了=(\d+)$/);
  if (eq) return String(r.status === Number(eq[1]));
  return m;
});
function stop(how) {
  if (how.文 !== undefined) process.stderr.write(fill(how.文));
  if (how.理由 !== undefined) process.stderr.write(`${止まる文(fill(how.理由), fill(how.次))}\n`);
  if (how.標準エラーを写す) process.stderr.write(res[how.標準エラーを写す].stderr ?? '');
  if (how.後の文 !== undefined) process.stderr.write(fill(how.後の文));
  if (how.標準出力を写す) process.stdout.write(res[how.標準出力を写す].stdout ?? '');
  if (how.出す !== undefined) process.stdout.write(`${fill(how.出す)}\n`);
  const code = typeof how.終了 === 'number' ? how.終了 : Number(fill(how.終了));
  process.exit(Number.isInteger(code) ? code : 1);
}

// 合否と止まる文は まとめ.sql/順に動かすの受け渡し.sql が決め、ここは事実を渡す。止めるときは {理由, 直し方, 終了, 行}、通すときは null
// NUL と片方だけのサロゲートは、SQL を通すと変わるので、材料にない私用領域の字に替えて渡し、戻った字で元に戻す
async function loadJudge() {
  const { judgeSync, 字を替える } = await import('./確かめる.mjs');
  return (material) => {
    const { 替える, 戻す } = 字を替える(material);
    const sent = 替える(material);
    const { 問題: found, 出す物 } = judgeSync({ rules: path.join(HERE, 'まとめ.sql/順に動かすの受け渡し.sql'), inputs: { 材料: { 中身: sent } } });
    // ビュー「問題」は、形の確かめの行と、手順と流れの行(ビュー「手順の問題」)の両方を持つ
    const p = found[0];
    if (!p) return null;
    const restore = (t) => 戻す(String(t));
    return { 理由: restore(p.理由), 直し方: restore(p.直し方), 終了: p.終了, 行: 出す物.行.map(restore) };
  };
}

// 形を確かめて読み書きする
async function checkedFiles(self) {
  const { writeChanged, runShape } = await import('./確かめる.mjs');
  const ask = await loadJudge();
  const halted = (reason, next, code, lines) => Object.assign(new Error(reason), { code, reason, next, lines });
  // 止まる理由を持たない誤りは、想定していない誤りとして、誤りの 1 行目と、起きた場所を出す
  const failure = (e) => {
    if (e?.reason !== undefined && Array.isArray(e.lines)) return e;
    const at = String(e && e.stack).split('\n').find((l) => /^\s+at /.test(l));
    return halted(`${self} が、想定していない誤りで止まった(${String((e && e.message) || e).split('\n')[0]})。`, '理由の行の誤りが指すファイルを読み書きできるかを確かめてから、もう一度返事をする。', 2, at ? [`誤りの場所: ${at.trim()}`] : []);
  };
  const judge = (material) => {
    const p = ask(material);
    if (p) throw halted(p.理由, p.直し方, p.終了, p.行);
  };
  const shapeOf = (file, schema) => {
    const { code, lines } = runShape(path.join(スキル.dir(), 'references', `${schema}.schema.json`), file);
    return { code, lines };
  };
  return {
    failure,
    // 投げられたままの誤りも、2 行の表示で止める
    onUnexpected: () => process.on('uncaughtException', (e) => {
      const t = failure(e);
      for (const l of t.lines) console.error(l);
      console.error(止まる文(t.reason, t.next));
      process.exit(t.code);
    }),
    read(file, schema, next) {
      const material = { 道: file, 形: schema, 次: next };
      let text;
      let value;
      try { text = fs.readFileSync(file, 'utf8'); } catch (e) { judge({ ...material, 符号: String(e.code) }); }
      try { value = JSON.parse(text); } catch (e) { judge({ ...material, 誤り: e.message }); }
      judge({ ...material, 外れ: shapeOf(file, schema) });
      return value;
    },
    // JSON を書き、書いた直後に形を確かめる
    write(file, value, schema) {
      writeChanged(file, `${JSON.stringify(value, null, 2)}\n`);
      judge({ 道: file, 形: schema, 外れ: shapeOf(file, schema) });
    },
  };
}

if (row.流れ) process.exitCode = await runFlow(row.流れ, argv);
else await runSteps();

async function runSteps() {
// 引数
{
  const a = row.引数 ?? {};
  let rest = argv;
  if (a.ちょうど) { // 例: ["--tmp", "{{tmp}}"]。数と、決まった語が合うときだけ通す
    if (argv.length !== a.ちょうど.length) stop(a.誤り);
    a.ちょうど.forEach((w, i) => { const m = w.match(/^\{\{(.+)\}\}$/); if (m) v[m[1]] = argv[i]; else if (argv[i] !== w) stop(a.誤り); });
    rest = null;
  }
  if (rest && a.末尾の組) {
    const n = a.並び.length;
    if (rest.length === n + 2 && rest[n] === a.末尾の組 && rest[n + 1]) { v[a.末尾の組.slice(2)] = rest[n + 1]; rest = rest.slice(0, n); }
  }
  if (rest && a.値を取る旗) {
    for (let i = 0; i < rest.length; i++) {
      const x = rest[i];
      if ((a.旗 ?? []).includes(x)) { flags.add(x); continue; }
      const n = a.値を取る旗[x];
      if (!n || (a.重ねない && (n in v || rest[i + 1] === undefined))) stop(a.誤り);
      v[n] = rest[++i] ?? '';
    }
    for (const n of Object.values(a.値を取る旗)) v[n] ??= '';
    for (const n of a.要る ?? []) if (!v[n]) stop(a.誤り);
  } else if (rest) {
    for (const f of a.旗 ?? []) if (rest.includes(f)) { flags.add(f); rest = rest.filter((x) => x !== f); }
    const names = a.並び ?? [];
    if (a.残りは0件も ? rest.length < names.length || rest.slice(0, names.length).some((x) => !x) : (a.残り ? rest.length <= names.length : rest.length !== names.length) || rest.some((x) => !x)) stop(a.誤り);
    names.forEach((n, i) => { v[n] = rest[i]; });
    if (a.残り) v[a.残り] = rest.slice(names.length);
  }
  for (const [n, re] of Object.entries(a.形 ?? {})) if (!new RegExp(re, 'u').test(v[n] ?? '')) stop(a.誤り);
  for (const n of a.絶対パス ?? []) v[n] = path.resolve(v[n]);
}

const parts = [];
const spawnScript = (name, args, env, cwd) => spawnSync(process.execPath, [(env && process.env[env]) || path.join(SCRIPTS, name), ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const argsOf = (list) => list.flatMap((x) => {
  if (typeof x === 'string') return [fill(x)];
  if (x.JSONで) return [`${x.前 ?? ''}${JSON.stringify(v[x.JSONで])}`];
  return (x.旗 ? flags.has(x.旗) : v[x.あるなら]) ? x.値.map(fill) : [];
});
const re = (p) => new RegExp(p, 'mu');
const ask = await loadJudge();
const checkedJson = (row.手順 ?? []).some((x) => x.形を確かめて読む) ? await checkedFiles(`順に動かす.mjs ${name}`) : null;
checkedJson?.onUnexpected();
const holds = (c) => {
  if (c.欄が空でない) return v[c.欄が空でない[0]][c.欄が空でない[1]].length > 0;
  if (c.旗) return flags.has(c.旗);
  if (c.旗なし) return !flags.has(c.旗なし);
  if (c.空) return !v[c.空];
  if (c.値 !== undefined) return fill(c.値) === c.が;
  const r = res[c.結果];
  if (c.終了が && !c.終了が.includes(r.status)) return false;
  if (c.終了がほか && c.終了がほか.includes(r.status)) return false;
  if (c.出力に && !re(c.出力に).test(r.stdout ?? '')) return false;
  if (c.エラーに && !re(c.エラーに).test(r.stderr ?? '')) return false;
  if (c.エラーにない && re(c.エラーにない).test(r.stderr ?? '')) return false;
  return true;
};
if (row.件ごと) eachItem(row.件ごと);
run(row.手順 ?? []);

// 件ごとに同じスクリプトを順に動かし、出力の JSON の欄から行を作る
function eachItem(E) {
  const rows = [];
  for (const [i, item] of v[E.残り].entries()) {
    v.番号 = String(i + 1);
    v.項 = item;
    let last = {};
    for (const [script, args, keep] of E.動かす) {
      v.スクリプト = script.replace(/^\.\.\/\.\.\/共通\/scripts\//, "");
      const r = (res.r = spawnScript(script, args.map(fill)));
      if (r.status !== 0 && r.status !== E.飛ばす終了) {
        const line = (head) => String(r.stderr ?? '').split('\n').find((l) => l.startsWith(head))?.slice(head.length);
        stop({ 終了: r.status === 1 ? 1 : 2, 理由: `${fill(E.理由の頭)}${line('理由: ') ?? fill(E.理由がないとき)}`, 次: line('ユーザーが次にすること: ') ?? E.次 });
      }
      if (keep) last = JSON.parse(r.stdout);
      if (r.status === E.飛ばす終了) break;
    }
    rows.push(Object.fromEntries(Object.entries(E.行).map(([k, x]) => [k, x === '番号' ? i + 1 : x === '項' ? item : x.が === undefined ? last[x.欄] : last[x.欄] === x.が ? x.が : x.ほか])));
  }
  process.stdout.write(`${JSON.stringify({ [E.欄]: rows })}\n`);
}

function run(list) {
for (const s of list) {
  if (s.もし) { if (holds(s.もし)) run(s.する); continue; }
  if (s.止める) stop(s.止める);
  if (s.形を確かめて読む) { v[s.形を確かめて読む] = checkedJson.read(fill(s.パス), s.形, s.次); continue; }
  if (s.あれば !== undefined) { if (スキル.exists(fill(s.あれば))) run(s.する); continue; }
  if (s.JSONを読む) { let ok = 1; try { v[s.JSONを読む] = JSON.parse(fs.readFileSync(fill(s.パス), 'utf8')); } catch (e) { readFailed(e); ok = 0; } if (ask({ 種: 'JSONを読む', 読めた: ok })) stop(s.読めないとき); continue; }
  if (s.置く && s.欄) { if (s.nullなら && ask({ 種: 'nullなら', 型: v[s.欄[0]] === null ? 'null' : typeof v[s.欄[0]] })) stop(s.nullなら); const x = v[s.欄[0]]?.[s.欄[1]]; v[s.置く] = typeof x === 'string' ? x : ''; continue; }
  if (s.置く && s.結ぶ) { v[s.置く] = path.join(...s.結ぶ.map(fill)); continue; }
  if (s.置く && s.絶対) { v[s.置く] = path.resolve(fill(s.絶対)); continue; }
  if (s.置く && s.削る) { v[s.置く] = fill(s.値).trim(); continue; }
  if (s.足す !== undefined) {
    let t = fill(s.足す);
    if (s.から !== undefined) { const at = t.indexOf(s.から); if (at < 0) continue; t = t.slice(at); }
    parts.push(s.末尾の改行を除く ? t.replace(/\n+$/, '') : t);
    continue;
  }
  if (s.足したものを出す) { process.stdout.write(parts.length ? `${parts.join('\n\n')}\n` : ''); continue; }
  if (s.置く) { v[s.置く] = fill(s.値); continue; }
  if (s.取る) {
    const from = s.名前だけ ? path.basename(fill(s.元)) : fill(s.元);
    const m = from.match(new RegExp(s.形, s.行ごと ? 'mu' : 'u'));
    if (ask({ 種: '取る', 当たった: m ? 1 : 0, 既定: s.既定 === undefined ? 0 : 1 })) stop(s.ないとき);
    const got = m ? (m[1] ?? m[0]) : fill(s.既定);
    v[s.取る] = s.削る ? got.trim() : got;
    continue;
  }
  if (s.読む) { try { v[s.読む] = スキル.read(fill(s.パス), 'utf8'); } catch (e) { readFailed(e); stop(s.読めないとき); } continue; }
  if (s.ある !== undefined) { if (!スキル.exists(fill(s.ある))) stop(s.でないとき); continue; }
  if (s.ない !== undefined) { if (ask({ 種: 'ない', ある: スキル.exists(fill(s.ない)) ? 1 : 0 })) stop(s.でないとき); continue; }
  if (s.空でない !== undefined) { const p = fill(s.空でない); const has = fs.existsSync(p); if (ask({ 種: '空でない', ある: has ? 1 : 0, 大きさ: has ? fs.statSync(p).size : null })) stop(s.でないとき); continue; }
  if (s.フォルダを作る !== undefined) { fs.mkdirSync(path.dirname(fill(s.フォルダを作る)), { recursive: true }); continue; }
  if (s.動かす) {
    const args = [...argsOf(s.引数 ?? []), ...(s.旗を渡す ?? []).filter((f) => flags.has(f))];
    res[s.結果 ?? 'r'] = spawnScript(s.動かす, args, s.差し替え, s.実行するフォルダ && fill(s.実行するフォルダ));
    continue;
  }
  if (s.結果 && s.起動できないとき) { if (res[s.結果].error) stop(s.起動できないとき); continue; }
  if (s.結果 && s.なら) {
    const st = res[s.結果].status;
    if (s.終了が ? s.終了が.includes(st) : !s.終了がほか.includes(st)) stop(s.なら);
    continue;
  }
  if (s.出す !== undefined) { const t = fill(s.出す); process.stdout.write(s.改行を足す === false ? t : (t.endsWith('\n') && s.そのまま ? t : `${t}\n`)); continue; }
  if (s.終わる !== undefined) process.exit(typeof s.終わる === 'number' ? s.終わる : Number(fill(s.終わる)));
  fail(`決まり/順に動かす.json の行「${name}」に、知らない手順がある(${JSON.stringify(s).slice(0, 80)})`);
}
}
}

// ---- 流れ(手順の進め方) ----
async function runFlow(F, args0) {
  const self = `順に動かす.mjs ${name}`;
  const skillDir = (F.差し替え && process.env[F.差し替え]) || path.resolve(表のフォルダ, '..');
  const VALUES = '手順の進め方の値';
  const INPUT = '確定した入力';
  // 値の形を確かめる部品は、このスキルのもの(差し替えたフォルダではない)
  const kit = F.値の形 && F.値の形 !== '受け渡し' ? await import(part('json-files.mjs')) : null;
  const checked = F.値の形 === '受け渡し' ? await checkedFiles(self) : null;
  const shaped = F.値の形 === 'json-files' ? kit : null;
  const ask = await loadJudge();
  class Missing extends Error {
    constructor(lines, code = 2) { super(lines.join('\n')); this.lines = lines; this.code = code; }
  }
  const needValue = (n, how = `--set ${n}=<値> を付けて、もう一度実行する。`) => new Missing([`足りない値: ${n}。渡し方: ${how}`]);
  const tryJson = (text) => { const t = String(text ?? '').trim(); if (!t) return null; try { return JSON.parse(t); } catch { return null; } };
  const lines = (x) => String(x ?? '').split('\n').filter((l) => l !== '');
  const firstLine = (x) => lines(x)[0] ?? '出力なし';
  const valuesOf = (stdout, head) => lines(stdout).filter((l) => l.startsWith(`${head}: `)).map((l) => l.slice(head.length + 2));
  const quote = (a) => (/^[\w./=-]+$/u.test(a) ? a : `"${a}"`);
  const trace = (e) => String(e?.message ?? e).split('\n')[0];

  const main = () => {
    const out = { '次の step': null, 値: {}, 実行したコマンド: [], 表示: [] };
    const usage = `node "<SKILL.md があるフォルダ>/../共通/scripts/shared/順に動かす.mjs" "<SKILL.md があるフォルダ>/scripts/決まり/順に動かす.json" ${name} "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]... の形で実行し直す。`;
    const twoLines = (msgs) => (F['呼び出しの誤りに 2 行を足す']
      ? [...msgs, `理由: ${msgs[0]}`, `ユーザーが次にすること: ${(msgs.find((m) => m.includes('渡し方: ')) ?? `渡し方: ${usage}`).replace(/^.*渡し方: /, '')}`]
      : msgs);
    const fail2 = (msgs) => { process.stderr.write(twoLines(msgs).join('\n') + '\n'); return 2; };
    const pos = [];
    const sets = [];
    for (let i = 0; i < args0.length; i++) {
      if (args0[i] === '--set') {
        const kv = args0[++i];
        const at = kv === undefined ? -1 : kv.indexOf('=');
        if (at <= 0) return fail2([`呼び出しの誤り: --set のあとが「<値の名前>=<値>」の形でない(${kv ?? 'なし'})。`, `渡し方: ${usage}`]);
        const n = kv.slice(0, at);
        let x = kv.slice(at + 1);
        if (/^[[{]/.test(x)) {
          try { x = JSON.parse(x); } catch { return fail2([`呼び出しの誤り: --set ${n} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${n}=<JSON> の形で渡す。`]); }
        }
        sets.push([n, x]);
      } else pos.push(args0[i]);
    }
    const [tmp, start] = pos;
    if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
    if (!F.step[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
    if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, `渡し方: step ${F['一時フォルダの step']} で作った一時フォルダのパスを渡す。`]);

    const valuesFile = path.join(tmp, `${VALUES}.json`);
    let values = {};
    if (fs.existsSync(valuesFile)) {
      if (checked) {
        try { values = checked.read(valuesFile, VALUES); } catch (e) { const t = checked.failure(e); return fail2([`読めないファイル: ${valuesFile}(${t.reason})。`, ...t.lines, `渡し方: ${valuesFile} を形のファイル ${VALUES}.schema.json に合う JSON に直すか消してから、--set で値を渡し直す。`]); }
      } else if (shaped) {
        try { values = shaped.readShaped(valuesFile, VALUES, `1 つ前の step から始める ${self}`); } catch (e) { return fail2([`読めないファイル: ${valuesFile}(${e.reason ?? e.message})。`, `渡し方: ${valuesFile} を決めた形に直すか消してから、--set で値を渡し直す。`]); }
      } else {
        let ok = 1;
        try { values = JSON.parse(fs.readFileSync(valuesFile, 'utf8')); } catch { ok = 0; }
        const p = ask({ 種: '値のファイル', 道: valuesFile, 読めた: ok });
        if (p) { fail2([p.理由, p.直し方]); return p.終了; }
      }
    }

    const changed = {};
    const display = [];
    const set = (n, x) => {
      if (x === null || x === '') delete values[n]; else values[n] = x;
      changed[n] = x === '' ? null : x;
    };
    const has = (n) => values[n] !== undefined && values[n] !== null && values[n] !== '';
    const need = (n) => { if (!has(n)) throw needValue(n); return values[n]; };
    const tmpFile = (n) => path.join(tmp, n);
    let inputs = null;
    // 確定した入力の値。--set で渡した同じ名前の値があるときは、その値を使う
    const input = (n) => {
      if (has(n)) return values[n];
      const file = tmpFile(`${INPUT}.json`);
      if (!fs.existsSync(file)) throw needValue(n, `step 2-4 で ${file} を書くか、--set ${n}=<値> を付けて、もう一度実行する。`);
      inputs ??= shaped.readShaped(file, INPUT, 'step 2-4 の resolve-inputs.mjs');
      if (inputs[n] === undefined) throw needValue(n, `${file} に「${n}」を書くか、--set ${n}=<値> を付けて、もう一度実行する。`);
      return inputs[n];
    };
    let step = start;
    const text = (t) => String(t).replace(/\{\{([^{}]+)\}\}/g, (m, k) => {
      if (k === 'tmp') return tmp;
      if (k === 'skill') return skillDir;
      if (k === 'step') return step;
      const at = k.indexOf(':');
      const [kind, key] = [k.slice(0, at), k.slice(at + 1)];
      if (kind === 't') return tmpFile(key);
      if (kind === 'skill') return path.join(skillDir, key);
      if (kind === '必要') return String(need(key));
      if (kind === '入力') return String(input(key));
      return m;
    });
    const holds = (c) => {
      if (c.長さがある !== undefined) return input(c.長さがある).length > 0 && fs.existsSync(text(c.ある));
      return text(c.値) === c.が;
    };
    const word = (w) => {
      if (typeof w === 'string') return text(w);
      if (w.もし) return word(holds(w.もし) ? w.なら : w.ほか);
      if (w.パス) return path.join(...w.パス.map(word));
      return fail(`行「${name}」に、知らない引数がある(${JSON.stringify(w).slice(0, 80)})`);
    };
    const argsOf = (list) => {
      // 条件は、ほかの引数より先に確かめる(足りない値を知らせる順を決めるため)
      const picked = list.map((a) => (a?.もし ? (holds(a.もし) ? a.なら : a.ほか) : null));
      return list.flatMap((a, i) => {
        if (picked[i]) return picked[i].map(word);
        if (typeof a === 'string') return [text(a)];
        if (a.どれか) {
          const x = need(a.値);
          const p = ask({ 種: 'どれか', 名: a.値, 値: typeof x === 'string' ? x : null, 表示: `${x}`, 一覧: a.どれか });
          if (p) throw new Missing([p.理由], p.終了);
          return [x];
        }
        if (a.値の配列) return need(a.値の配列).map((x) => x[a.欄]);
        if (a.組の一覧) {
          const [f, form, from, col] = a.組の一覧;
          if (!fs.existsSync(tmpFile(f))) throw needValue(a.足りない値, text(a.渡し方));
          return shaped.readShaped(tmpFile(f), form, from).map((p) => p[col]);
        }
        if (a.フォルダのJSON) {
          const dir = text(a.フォルダのJSON);
          return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => path.join(dir, n)) : [];
        }
        return [word(a)];
      });
    };
    const from = (src, r, json) => {
      if (typeof src === 'string' || src.もし || src.パス) return word(src);
      if (src.json !== undefined) {
        if (src.json === true) return json ?? null;
        if (src.欠けたら === '誤り') return json[src.json];
        return json[src.json] ?? null;
      }
      if (src.json全体か標準出力) return json ?? r.stdout;
      if (src.標準出力 === '末尾の改行を除く') return r.stdout.replace(/\n+$/, '');
      if (src.標準出力 === '最初の行') return firstLine(r.stdout);
      if (src.標準出力 === '全行') return lines(r.stdout);
      if (src.標準出力 === '全体') return r.stdout;
      if (src.頭) {
        const list = valuesOf(r.stdout, src.頭);
        if (src.最後) {
          const found = list.filter((x) => x !== '');
          const p = ask({ 種: '頭', 件数: found.length, 文: src.ないとき });
          if (p) throw new Error(p.理由);
          return found.at(-1);
        }
        return src.つなぐ ? (list.join(src.つなぐ) || null) : list;
      }
      if (src.行) {
        const list = lines(r.stdout).filter((l) => new RegExp(src.行, 'u').test(l));
        return src.つなぐ !== undefined ? list.join(src.つなぐ) : list;
      }
      if (src.理由か最初の行) return valuesOf(r.stdout, '理由')[0] ?? firstLine(r.stdout);
      if (src.標準エラーの組) {
        return lines(r.stderr).filter((l) => !src.除く頭.some((h) => l.startsWith(h))).map((l) => l.match(new RegExp(src.標準エラーの組))).filter(Boolean)
          .map((m) => Object.fromEntries(src.欄.map((k, i) => [k, m[i + 1]])));
      }
      if (src.形のファイルの欄) {
        const [f, form, by, col] = src.形のファイルの欄;
        return shaped.readShaped(tmpFile(f), form, by)[col] || src.なければ;
      }
      if (src.ファイルの欄) {
        const [f, col] = src.ファイルの欄;
        const x = JSON.parse(fs.readFileSync(tmpFile(f), 'utf8'))[col];
        const p = ask({ 種: 'ファイルの欄', 値: typeof x === 'string' ? x : null, 表示: String(x), 一覧: src.どれか, 文: src.違うとき });
        if (p) throw new Error(p.理由);
        return x;
      }
      return fail(`行「${name}」に、知らない元がある(${JSON.stringify(src).slice(0, 80)})`);
    };
    const nextOf = (def, r, json) => {
      const to = def.次[r.status];
      if (to === undefined || typeof to === 'string') return to;
      if (to.表) {
        if (to.元.json !== undefined && !json) return undefined;
        const key = from(to.元.標準出力 === '前後の空白を除く' ? { 標準出力: '全体' } : to.元, r, json);
        return to.表[to.元.標準出力 === '前後の空白を除く' ? key.trim() : key];
      }
      if (to.空の配列) {
        if (!json || !Array.isArray(json[to.空の配列])) return undefined;
        return json[to.空の配列].length > 0 ? to.ほか : to.空;
      }
      if (to.回数) {
        const n = (Number(values[to.回数]) || 0) + 1;
        set(to.回数, n);
        // -Infinity は JSON にすると null になるので、いちばん小さい数で渡す
        return ask({ 種: '回数', 回数: Math.max(n, -Number.MAX_VALUE), 上限: to.未満 }) ? undefined : to.次;
      }
      return fail(`行「${name}」に、知らない次がある(${JSON.stringify(to).slice(0, 80)})`);
    };
    const decide = (list, r, json) => {
      for (const d of list ?? []) {
        if (d.終了 !== undefined && r.status !== d.終了) continue;
        if (d.捨てる) { if (values[d.もし[0]] === text(d.もし[1])) for (const n of d.捨てる) set(n, null); continue; }
        if (d.表示 !== undefined) { display.push(...lines(from(d.表示, r, json))); continue; }
        set(d.値, d.終了ごと && r.status in d.終了ごと ? d.終了ごと[r.status] : from(d.元, r, json));
      }
    };

    for (const [k, x] of sets) set(k, x);
    let save = () => fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n');
    if (checked) save = () => checked.write(valuesFile, values, VALUES);
    // 形に合わない値を渡されたときは、step を動かす前に止め、渡される前の値のファイルに戻す
    if (checked && sets.length) {
      const old = fs.existsSync(valuesFile) ? fs.readFileSync(valuesFile) : null;
      try { save(); } catch (e) {
        const t = checked.failure(e);
        if (old === null) fs.rmSync(valuesFile, { force: true }); else fs.writeFileSync(valuesFile, old);
        return fail2([`呼び出しの誤り: --set で渡した値が、形に合わない(${t.reason})。`, ...t.lines, `渡し方: 値の名前と値を、形のファイル ${VALUES}.schema.json に合わせて、${usage}`]);
      }
    }
    if (shaped) {
      let bad;
      try { bad = shaped.shapeProblems(VALUES, values); } catch (e) { return fail2([`理由: ${e.reason ?? e.message}。`, `ユーザーが次にすること: ${e.next ?? usage}`]); }
      const p = ask({ 種: '渡した値の形', 件数: bad.length, 文: bad.length ? `${shaped.joinProblems(bad)}` : '', 使い方: usage });
      if (p) { fail2([p.理由, p.直し方]); return p.終了; }
    }
    const finish = (code, err) => {
      if (shaped) {
        try { shaped.writeShaped(valuesFile, VALUES, values, self); } catch (e) {
          out['次の step'] = '中止';
          code = e.code ?? 2;
          err = [`理由: ${e.reason ?? e.message}。`, `ユーザーが次にすること: ${e.next ?? `${valuesFile} に書けるかを確かめてから、もう一度実行する。`}`];
        }
      } else save();
      out.値 = changed;
      out.表示 = display;
      process.stdout.write(JSON.stringify(out, null, 2) + '\n');
      if (err) process.stderr.write(err.join('\n') + '\n');
      return code;
    };
    // 決めていない誤り(スクリプトの出力の形が違うときなど)も、中止の 2 行で止める
    const unexpected = (e) => {
      out['次の step'] = '中止';
      return finish(1, [`理由: step ${step} の値かファイルを読めない(${trace(e)})。`, `ユーザーが次にすること: ${shaped && e instanceof shaped.StopError ? e.next : `${tmp} の、step ${step} が読む${F.読む物 ?? '値'}を確かめてから、もう一度実行する。`}`]);
    };
    const stopText = (r, shown) => {
      const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
      const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
      if (reason && todo) return [reason, todo];
      const found = F.問題を読む ? tryJson(r.stdout)?.問題 : null;
      if (found?.length) return [`理由: ${found.map((p) => `${p.場所} の${p.理由}`).join('。')}。`, `ユーザーが次にすること: ${[...new Set(found.map((p) => p.直し方))].join('、')}`];
      return [
        `理由: step ${step} の ${shown} が終了コード ${r.status} で終わった(${firstLine(r.stderr === '' ? r.stdout : r.stderr)})。`,
        `ユーザーが次にすること: ${shown} の標準エラーを確かめてから、もう一度実行する。`,
      ];
    };

    const max = F.上限;
    for (let n = 0; n < max; n++) {
      const def = F.step[step];
      let args;
      let cwd;
      try {
        for (const k of def.必要 ?? []) need(k);
        args = [path.join(skillDir, 'scripts', def.動かす), ...argsOf(def.引数 ?? [])];
        if (F.実行するフォルダの値) cwd = path.resolve(need(F.実行するフォルダの値));
      } catch (e) {
        if (!(e instanceof Missing)) return unexpected(e);
        out['次の step'] = step;
        return finish(e.code, twoLines(e.lines));
      }
      const got = spawnSync(process.execPath, args, { encoding: 'utf8', cwd, maxBuffer: 256 * 1024 * 1024 });
      const r = { status: got.status ?? (got.error ? -1 : 1), stdout: got.stdout ?? '', stderr: got.stderr ?? (got.error ? String(got.error.message) : '') };
      out.実行したコマンド.push({ step, ...(cwd ? { フォルダ: cwd } : {}), コマンド: ['node', ...args].map(quote).join(' '), 終了コード: r.status });
      const json = F.JSON === '最後の行' ? tryJson(lines(r.stdout).at(-1)) : tryJson(r.stdout);
      let next;
      try { next = nextOf(def, r, json); } catch (e) { return unexpected(e); }
      if (!next) {
        out['次の step'] = '中止';
        let t;
        try { t = stopText(r, def.名前 ?? def.動かす.replace(/^\.\.\/\.\.\/共通\/scripts\//, "")); } catch (e) { return unexpected(e); }
        return finish(1, t);
      }
      // 値は、行き先が決まったときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
      try {
        decide(def.決める, r, json);
        if (shaped) {
          const bad = shaped.shapeProblems(VALUES, values);
          const p = ask({ 種: '決めた値の形', 件数: bad.length, 文: bad.length ? `${shaped.joinProblems(bad)}` : '', 名: def.名前 ?? def.動かす.replace(/^\.\.\/\.\.\/共通\/scripts\//, "") });
          if (p) throw new shaped.StopError(p.終了, p.理由, p.直し方);
        }
      } catch (e) {
        return unexpected(e);
      }
      if (!F.step[next]) {
        out['次の step'] = next;
        return finish(0);
      }
      step = next;
    }
    out['次の step'] = step;
    return finish(1, [`理由: 手順の進め方のスクリプトが 1 回の呼び出しで ${max} 個の step を実行しても、SKILL.md の step に止まらなかった(最後の step ${step})。`, 'ユーザーが次にすること: 標準出力の「実行したコマンド」の繰り返しを確かめてから、もう一度実行する。']);
  };

  if (checked) checked.onUnexpected();
  try { return main(); } catch (e) {
    if (shaped) return shaped.reportStop(e, self);
    throw e;
  }
}
