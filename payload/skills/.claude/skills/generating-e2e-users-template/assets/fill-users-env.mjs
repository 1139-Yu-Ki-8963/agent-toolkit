#!/usr/bin/env node
// 目的: E2E 用の利用者のファイルの雛形(users.env.template)の PASSWORD を、使う人が入れたパスワードで埋めて、secrets/users.env に書く。パスワードを画面とログに出さない。
// 引数: --same(画面に出さずに 1 回聞いて全員に入れる)、--from-file "<パスワードのファイル>"(E2E_USER_<名前>_ID と _PASSWORD を持つ .env の形のファイルから、ID で突き合わせて写す)、--each(利用者ごとに画面に出さずに順に聞く)の 3 つのどれか 1 つ
// 読むもの: このスクリプトと同じフォルダの users.env.template、--from-file のときは <パスワードのファイル>、画面からの入力(画面でないときは標準入力の行)
// 書くもの: このスクリプトと同じフォルダの secrets/users.env、secrets/.gitignore(ないときだけ。中身は * の 1 行)
// 終了コード: 0 は書いた。1 は上書きをやめたか、パスワードが空か、入力が足りないか、埋まらない利用者が残った(埋まらない利用者が残ったときは、埋まった分を書いた)。2 は呼び出しの誤りか、雛形かパスワードのファイルを読めないか、パスワードのファイルが、引用符で囲まない値で # を持つ行を持つ(.env の読み方では、# から後ろが捨てられるので、何も書かずに止まる)
//   画面(TTY)のときは、字を表示しない形(raw mode)で読む。画面でないとき(パイプとテスト)は、標準入力の行を順に読む。
//   画面の入力の、ESC で始まる制御の並び(矢印キーの CSI と SS3、括弧付き貼り付けの記号 ESC [200~ と ESC [201~)は、並び全体を値に入れずに読み飛ばし、括弧付き貼り付けの中身は値に入れる。矢印キーを受けたときは「矢印キーは使えない。Backspace で直す。」と知らせ、ほかの編集のキー(Delete、Home、End など)を受けたときは、使えないキーと知らせる。ESC のあとが [ か O でないときは、ESC だけを捨てて、あとの字を値に入れる。
//   .env の形のファイル(雛形とパスワードのファイル)は、node:util の parseEnv を使わずに、このスクリプトの parseEnvText で読む(使う人の Node.js の版によらずに動かすため)。
//   画面に 2 人分以上を一度に貼り付けたときは、改行より後ろの字を次の質問の入力として取っておき、取っておいた字も表示しない。\r\n は 1 つの行の終わりとして読む。
//   secrets/users.env が既にあるときは、パスワードより先に、上書きするかを聞く(y で上書きする)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// .env の形の文を、変数の名前と値の組にする(node:util の parseEnv は Node.js 20.12.0 より前の版にないので、使う人の Node.js の版によらずに読むため)
// 読み方: 行ごとに「<名前>=<値>」(頭の export は読み飛ばす)。値が ' か " か ` で始まり、同じ字で閉じるときは、その間の字を値とし、" のときは \n を改行にする。ほかは、# から後ろを捨てて前後の空白を除く。# で始まる行と空の行は読み飛ばす
export function parseEnvText(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    // 行の頭の変数の名前と = のあとの値を取るため
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const raw = m[2];
    const q = raw[0];
    const end = q === "'" || q === '"' || q === '`' ? raw.indexOf(q, 1) : -1;
    if (end > 0) {
      const inner = raw.slice(1, end);
      out[m[1]] = q === '"' ? inner.replace(/\\n/g, '\n') : inner;
    } else {
      const hash = raw.indexOf('#');
      out[m[1]] = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    }
  }
  return out;
}

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const templatePath = path.join(here, 'users.env.template');
const secretsDir = path.join(here, 'secrets');
const outPath = path.join(secretsDir, 'users.env');

const stop = (code, message) => { process.stderr.write(`${message}\n`); process.exit(code); };
const usage = '使い方: node fill-users-env.mjs --same か、node fill-users-env.mjs --from-file "<パスワードのファイル>" か、node fill-users-env.mjs --each。受け取り方を 1 つ選んで実行してください。';

function parseArgs(args) {
  if (args.length === 1 && (args[0] === '--same' || args[0] === '--each')) return { mode: args[0].slice(2) };
  if (args.length === 2 && args[0] === '--from-file' && args[1]) return { mode: 'from-file', file: args[1] };
  return stop(2, usage);
}

// E2E_USER_<名前>_ID、_ROLE、_PASSWORD の行を、<名前> ごとにまとめる(並びは雛形の順)
function usersOf(env) {
  const users = new Map();
  for (const [key, value] of Object.entries(env)) {
    // キーの末尾の _ID、_ROLE、_PASSWORD の前を <名前> とするため
    const m = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/.exec(key);
    if (!m) continue;
    const u = users.get(m[1]) || { name: m[1], id: '', role: '', password: '' };
    u[m[2].toLowerCase()] = value;
    users.set(m[1], u);
  }
  return [...users.values()];
}

// parseEnvText で同じ値に読み戻せる形で値を書く(引用符の要らない値は引用符なし、ほかは ' か " か ` で囲む)
function envValue(v) {
  // 空白、#、引用符、\、$ を持たない値は、引用符なしで書いても parseEnvText が同じ値に読み戻す
  if (/^[^\s#'"`\\$]*$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"') && !v.includes('\\')) return `"${v}"`;
  if (!v.includes('`')) return `\`${v}\``;
  return stop(1, "パスワードが ' と \" と ` の 3 つを同時に持つので、users.env に書けない。別のパスワードにしてから、もう一度実行してください。");
}

// パスワードのファイルの、引用符で囲まない値で # を持つ行を、行の番号と変数の名前と利用者の ID の組の一覧にする(値は返さない)
// .env の読み方(parseEnvText)は、引用符で囲まない値の # から後ろを捨てるので、# を持つパスワードが欠けたまま写るのを防ぐため
export function hashLines(text, env) {
  const out = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    // 行の頭の変数の名前と = のあとの値を取るため
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m || /^["'`]/.test(m[2]) || !m[2].includes('#')) return;
    // E2E_USER_<名前>_<欄> の <名前> の ID の行から ID を引くため
    const u = /^E2E_USER_([A-Z0-9_]+)_(ID|ROLE|PASSWORD)$/.exec(m[1]);
    const id = u && u[2] !== 'ID' ? env[`E2E_USER_${u[1]}_ID`] : '';
    out.push({ line: i + 1, key: m[1], id: id || '' });
  });
  return out;
}

// 画面でないときの入力。標準入力を最後まで読み、1 行ずつ渡す
let pipedLines = null;
async function nextPipedLine() {
  if (pipedLines === null) {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    pipedLines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/);
    if (pipedLines.length > 0 && pipedLines[pipedLines.length - 1] === '') pipedLines.pop();
  }
  return pipedLines.length > 0 ? pipedLines.shift() : null;
}

// 画面の入力で、改行より後ろに届いていた字。次の質問の入力として取っておく(2 人分以上を一度に貼り付けた入力を捨てないため)
let pending = '';
// 前の質問の入力が \r で終わったか。続く \n を、同じ行の終わりとして読み飛ばすため(\r\n を 1 つの行の終わりとして読む)
let skipLf = false;
// ESC で始まる制御の並びの、読み途中の状態(届いた字の塊の境目で並びが切れても、並び全体を読み飛ばすため)
// '' は並びの外、'esc' は ESC の次の字を待つ、'csi' は ESC [ の終わりの字を待つ、'ss3' は ESC O の次の 1 字を待つ
let escState = '';
// CSI の並びの、終わりの字の前の字(括弧付き貼り付けの記号 200 と 201 を見分けるため)
let csiBody = '';
// 並びを読み飛ばしたときの知らせ。Esc キーを押した直後に [ か O を打つと、その字と次の 1 字も並びとして読み飛ばすので、直前の字が入っていない可能性も知らせる
// (届いた字の塊の境目で切れた矢印キーの並びを、値に入れずに読み飛ばす作りを保つため)
const RETYPE = '直前の字が入っていない可能性がある。Backspace で消してから打ち直す。';
export const ARROW_NOTICE = `矢印キーは使えない。Backspace で直す。${RETYPE}`;
export const KEY_NOTICE = `このキー(Delete、Home、End など)は使えない。Backspace で直す。${RETYPE}`;

// 画面のときの入力。raw mode で 1 字ずつ読み、hidden のときは字を表示しない。取っておいた字は、hidden によらず表示しない
export function readTty(hidden, input = process.stdin, out = process.stderr) {
  return new Promise((resolve) => {
    let buf = [];
    let done = false;
    // 矢印キーの並びを受けたときに、値に入れずに知らせる(入力は表示しないので、知らせの行のあとに入力を続ける)
    const arrow = () => out.write(`\n${ARROW_NOTICE}\n`);
    const other = () => out.write(`\n${KEY_NOTICE}\n`);
    const feed = (text, live) => {
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        // ESC で始まる制御の並び(CSI の ESC [ … 終わりの字、SS3 の ESC O と 1 字)は、並び全体を読み飛ばす。ESC のあとが [ か O でないときは、ESC だけを捨てる
        // 括弧付き貼り付けの記号(ESC [200~ と ESC [201~)も CSI の並びなので、記号だけを読み飛ばし、間の中身は値に入れる
        if (escState === 'esc') {
          // ESC のあとが [ か O のときだけ並びとして読み、ほかの字のときは ESC だけを捨てて、その字をふだんの字として読む(単独で押した Esc キーのあとの字を捨てないため)
          if (ch === '[' || ch === 'O') { escState = ch === '[' ? 'csi' : 'ss3'; csiBody = ''; continue; }
          escState = '';
        } else if ((escState === 'csi' || escState === 'ss3') && ch < ' ') {
          // 並びの途中で改行などの制御の字が来たときは、並びをそこで終えて知らせ、その字はふだんの扱いにする(Esc キーの直後に [ と数字を打って Enter を押した入力で、Enter まで飲まれて入力が終わらないのを防ぐため)
          escState = '';
          other();
        } else if (escState === 'csi') {
          // CSI の終わりの字は @ から ~ のどれか。それまでの字(並びの中の数と区切りの字)は読み飛ばす
          if (ch >= '@' && ch <= '~') {
            escState = '';
            // 括弧付き貼り付けの記号(200~ と 201~)は黙って除く。矢印キーとほかの編集のキー(Delete、Home、End など)は、値に入れずに知らせる
            if ('ABCD'.includes(ch)) arrow();
            else if (!(ch === '~' && (csiBody === '200' || csiBody === '201'))) other();
          } else csiBody += ch;
          continue;
        } else if (escState === 'ss3') {
          escState = '';
          if ('ABCD'.includes(ch)) arrow();
          else other();
          continue;
        }
        if (ch === '\u001b') { escState = 'esc'; continue; }
        if (skipLf) { skipLf = false; if (ch === '\n') continue; }
        if (ch === '\r' || ch === '\n') {
          let rest = text.slice(i + 1);
          if (ch === '\r') {
            if (rest[0] === '\n') rest = rest.slice(1);
            else if (rest === '') skipLf = true;
          }
          pending = rest;
          done = true;
          out.write('\n');
          resolve(buf.join(''));
          return;
        }
        // Ctrl-C で、何も書かずに終わる
        if (ch === '\u0003') { if (live) input.setRawMode(false); out.write('\n'); process.exit(130); }
        // Backspace と Delete で、最後の 1 字を消す
        if (ch === '\u007f' || ch === '\b') {
          if (buf.length > 0) { buf = buf.slice(0, -1); if (!hidden && live) out.write('\b \b'); }
          continue;
        }
        if (ch < ' ') continue;
        buf.push(ch);
        if (!hidden && live) out.write(ch);
      }
    };
    const held = pending;
    pending = '';
    feed(held, false);
    if (done) return;
    const onData = (s) => {
      feed(String(s), true);
      if (done) { input.off('data', onData); input.setRawMode(false); input.pause(); }
    };
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.resume();
    input.on('data', onData);
  });
}

async function ask(prompt, hidden, io) {
  io.stderr.write(prompt);
  if (io.stdin.isTTY) return readTty(hidden, io.stdin, io.stderr);
  const line = await nextPipedLine();
  io.stderr.write('\n');
  if (line === null) stop(1, '入力が足りない。標準入力に、聞かれた順に 1 行ずつ渡すか、画面から実行してください。');
  return line;
}

// io は、画面の入力と出力(テストでは、isTTY と setRawMode を持つ流れの物を差し込む)
export async function main(args = process.argv.slice(2), io = { stdin: process.stdin, stderr: process.stderr, stdout: process.stdout }) {
  const opt = parseArgs(args);
  let template;
  try { template = parseEnvText(fs.readFileSync(templatePath, 'utf8')); } catch (e) {
    stop(2, `${templatePath} を読めない(${e.code || e.name})。このスクリプトと同じフォルダに users.env.template があるかを確かめてください。`);
  }
  const users = usersOf(template).filter((u) => u.id !== '');
  if (users.length === 0) stop(2, `${templatePath} に E2E_USER_<名前>_ID の行がない。スキル generating-e2e-users-template で雛形を作り直してください。`);

  if (fs.existsSync(outPath)) {
    const answer = (await ask('secrets/users.env が既にあります。上書きしますか(y/n): ', false, io)).trim().toLowerCase();
    if (!['y', 'yes', 'はい'].includes(answer)) stop(1, '上書きをやめました。secrets/users.env は今のまま残しています。');
  }

  if (opt.mode === 'same') {
    const pw = await ask(`${users.length} 人の全員に入れるパスワード(画面に出ません): `, true, io);
    if (pw === '') stop(1, 'パスワードが空です。何も書かずに終わります。もう一度実行してください。');
    for (const u of users) u.password = pw;
  } else if (opt.mode === 'each') {
    for (const u of users) {
      const pw = await ask(`${u.id}(${u.role})のパスワード(画面に出ません): `, true, io);
      if (pw === '') stop(1, `${u.id} のパスワードが空です。何も書かずに終わります。もう一度実行してください。`);
      u.password = pw;
    }
  } else {
    let text;
    let env;
    try { text = fs.readFileSync(opt.file, 'utf8'); env = parseEnvText(text); } catch (e) {
      stop(2, `${opt.file} を読めない(${e.code || e.name})。パスワードのファイルのパスを確かめてください。`);
    }
    const hashed = hashLines(text, env);
    if (hashed.length > 0) {
      const where = hashed.map((h) => `${h.line} 行目の ${h.key}${h.id ? `(ID ${h.id})` : ''}`).join('、');
      stop(2, `${opt.file} の次の行は、引用符で囲まない値に # を持つ: ${where}。.env の読み方では # から後ろが捨てられるので、何も書かずに終わります。値を引用符で囲んで(' か ")から、もう一度実行してください。`);
    }
    const given = usersOf(env);
    const byId = new Map(given.filter((g) => g.id !== '' && g.password !== '').map((g) => [g.id, g.password]));
    for (const u of users) u.password = byId.get(u.id) || '';
  }

  const lines = ['# スキル generating-e2e-users-template の fill-users-env.mjs が書いた。このファイルをコミットしない。', ''];
  for (const u of users) {
    lines.push(`E2E_USER_${u.name}_ID=${envValue(u.id)}`, `E2E_USER_${u.name}_ROLE=${envValue(u.role)}`, `E2E_USER_${u.name}_PASSWORD=${envValue(u.password)}`, '');
  }
  fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
  const ignore = path.join(secretsDir, '.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '*\n');
  // 書き途中のファイルを残さないため、一時のファイルに書いてから名前を変える
  const tmp = `${outPath}.writing`;
  fs.writeFileSync(tmp, lines.join('\n'), { mode: 0o600 });
  fs.renameSync(tmp, outPath);

  const missing = users.filter((u) => u.password === '').map((u) => u.id);
  io.stdout.write(`secrets/users.env に ${users.length - missing.length} 人のパスワードを書きました。\n`);
  if (missing.length > 0) stop(1, `パスワードのファイルに ID がないので、次の利用者の PASSWORD は空のままです: ${missing.join('、')}。パスワードのファイルに足してから、もう一度実行してください。`);
}

// コマンドとして実行したときだけ main を動かす(テストが読み込んで、画面の入力の流れの物を差し込むため)
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main();
