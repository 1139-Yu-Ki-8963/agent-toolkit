#!/usr/bin/env node
// 目的: assets/ の雛形から、e2e のフォルダの準備のファイルを書く。前からあり中身が違うスキルが作り直すファイルがあるときは、--yes がなければ書かずに上書きするパスを出し、ほかのときは、中身が同じスキルが作り直すファイルを除くファイルを 1 本ずつ雛形から書き、比べた結果、書いたパス、プロジェクトが持つ部品、雛形が新しいファイルの差分を JSON で出す。この実行で書いたファイルの一覧を控える部品(readWritten、addWritten)も持つ
// 引数: "<e2e のフォルダ>" <実行のたびに立てて止める か 起動済みのテスト専用の環境を使う> ["<工程>"] "<この実行で書いたファイルの一覧の JSON>" [--yes](--yes を除いた引数が 4 つのときだけ工程を持つ形とする。工程を渡したときは、テスト用の環境の形を渡さずに --case <工程> を渡す)
//       雛形からの書き込みだけ: --files [--compare] "<e2e のフォルダ>" <assets/準備のファイルの雛形.json の「引数の形」> [--only <e2e のフォルダからのパス>]。スキルが作り直してよいファイルは毎回書き直し、プロジェクトが持つファイルは、ないときだけ頭の 2 行(雛形の名前と版、持ち主)を付けて書き、あるときは上書きせずに、雛形の版が新しければ差分と直す提案を出す。--only は書くファイルを 1 本に絞る。--compare は何も書かずに、ファイルごとに「同じ: <パス>」「違う: <パス>」「ない: <パス>」の 1 行を出す
// 読むもの: 決まり/まとめ.sql/上書きの止まり.sql、このスクリプトの 1 つ上の assets/ の雛形と準備のファイルの雛形.json、assets/e2e-layout.json、<e2e のフォルダ> の書く先の今の中身、この実行で書いたファイルの一覧の JSON
// 書くもの: <e2e のフォルダ> の準備のファイル、この実行で書いたファイルの一覧の JSON。標準出力に、上書きするときは「上書き: <パス>」の行、ほかのときは JSON(compared、written、parts、templateNewer)
// 終了コード: 0 は書き終えた。2 は呼び出しの誤りか、比べられないか書けないか、一覧の JSON が形に合わない。4 はこの実行の前からあり中身が違うファイルがあるので、--yes がなく書かなかった
// 2 つ以上の step が使う理由: 引数の違い
import スキル from './スキル.js';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath } from './e2e-layout.mjs';
import { judgeSync } from './shared/確かめる.mjs';
import { 止まる文 } from './shared/止まる文.mjs';
import { 直接か } from './shared/動作を選ぶ.mjs';

const self = fileURLToPath(import.meta.url);
const here = path.dirname(self);

// ── この実行で書いたファイルの一覧 ──
// 一覧の JSON がまだないときは、この実行でまだ何も書いていないので、空とする。
export function readWritten(listFile) {
  if (!listFile || !fs.existsSync(listFile)) return [];
  // 読めないときと JSON でないときは null を渡し、止めるかは SQL が形で決める。BOM は除かないので、BOM を持つ一覧も null になる
  let v = null;
  let text = 'null';
  try { const read = fs.readFileSync(listFile, 'utf8'); v = JSON.parse(read); text = read; } catch { v = null; }
  const schema = fileURLToPath(new URL(`../references/${encodeURIComponent('この実行で書いたファイル')}.schema.json`, スキル.anchor()));
  const { 問題, 出す物 } = judgeSync({ rules: path.join(here, '決まり/まとめ.sql/この実行で書いたファイルを読む.sql'), base: here, inputs: { 形: { 値: schema }, 中身: { 値: text } } });
  if (出す物.確かめられない !== null) throw new Error(出す物.確かめられない);
  if (問題.length > 0) {
    // 道は SQL を通すと字が変わることがあるので、ここで入れる
    console.error(止まる文(問題[0].理由.replace('{一覧}', () => listFile), 問題[0].直し方.replace('{一覧}', () => listFile)));
    process.exit(問題[0].終了);
  }
  return v;
}

// 同じパスを 2 回書いたときも、一覧には 1 回だけ置く。
export function addWritten(listFile, rels) {
  const now = readWritten(listFile);
  for (const r of rels) if (!now.includes(r)) now.push(r);
  fs.writeFileSync(listFile, JSON.stringify(now, null, 2) + '\n');
}

// ── 雛形からの書き込み(--files) ──
let CONFIG;
let TEMPLATES;
let PROJECT_LINE;
const PREP = path.join(スキル.dir(), 'assets');
// 雛形の名前と版を頭の 1 行目に入れ、2 行目に持ち主の行を置くため
const headOf = (name, version) => [layout.projectHeader[0].replace('<雛形の名前> <版>', `${name} ${version}`), PROJECT_LINE];
const ownerOf = (t) => layout.places.find((p) => p.path === (t.place ?? t.to)).owner;
// 比べた行の状態、雛形の版が新しいか、上書きの止まり、子の終了コードの止まりは、決まり/まとめ.sql/上書きの止まり.sql が決める
const decide = (facts) => judgeSync({ rules: path.join(here, '決まり/まとめ.sql/上書きの止まり.sql'), inputs: { 比べ: { 中身: facts } } });

function writeFiles(args) {
  // --compare は、書く前に比べる step が、書かずに比べた結果だけを得るため
  const compare = args[0] === '--compare';
  const argv = compare ? args.slice(1) : args;
  const usage = (m) => { console.error(`呼び出しの誤り: ${m}。node write-prep-templates.mjs --files [--compare] "<e2e のフォルダ>" ${CONFIG.引数の形} [--only <e2e のフォルダからのパス>] の形で実行する`); return 2; };
  const [dir, ...opts] = argv;
  // 値の前に語を付けるスキルでは、その語を外して読む
  if (CONFIG.値の前の語 && opts.shift() !== CONFIG.値の前の語) return usage('引数の形が違う');
  const value = opts.shift();
  // --only は、書く step が、書くファイルごとに 1 件ずつ回して、中身が同じファイルを飛ばすため
  let only = null;
  for (let i = 0; i < opts.length; i += 2) {
    if (opts[i] === '--only' && opts[i + 1] && only === null && !compare) only = opts[i + 1];
    else return usage('引数の形が違う');
  }
  if (!dir || !value || (CONFIG.値ごとの雛形 && !CONFIG.値ごとの雛形[value])) return usage('引数の形が違う');
  if (!fs.existsSync(dir)) return usage(`e2e のフォルダがない: ${dir}`);
  const app = path.basename(path.resolve(dir, '..'));
  let matched = false;
  for (const t of TEMPLATES) {
    const src = path.join(PREP, t.src === 'shape' ? CONFIG.値ごとの雛形[value] : t.src);
    let body;
    try { body = fs.readFileSync(src, 'utf8'); } catch { return usage(`雛形を読めない: ${src}(スキルを入れ直す)`); }
    // 置き場が「lib/services/**」のファイルは、置き場を定義で確かめてから、その下のファイルの名前を追加する。
    const target = t.place ? path.join(e2ePath(dir, t.place), path.basename(t.to)) : e2ePath(dir, t.to, { 工程: value });
    const rel = path.relative(dir, target).split(path.sep).join('/');
    if (only !== null && rel !== only) continue;
    matched = true;
    const name = `${t.to} の雛形`;
    const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    // package.json の <アプリの名前> だけを、アプリのリポジトリのフォルダの名前で埋めるため
    const after = t.src === 'package.json' ? body.replace('<アプリの名前>', app) : body;
    if (compare) {
      const { 状態, 添え } = decide({ 状態の事実: { 前: before !== null, 持つ: ownerOf(t) === 'プロジェクト', 同じ: before === after } }).出す物.状態;
      console.log(`${状態}: ${rel}${添え}`);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (ownerOf(t) === 'プロジェクト') {
        console.log(`部品: ${JSON.stringify({ file: rel, template: name, version: t.version })}`);
        if (before === null) { fs.writeFileSync(target, [...headOf(name, t.version), body].join('\n')); console.log(`書いた: ${rel}(プロジェクトが持つ。初回だけ雛形から書いた。<…> を、調べた中身で埋める)`); continue; }
        // 頭の行から、書いたときの雛形の版を読む。頭の行がないファイルは、雛形より前に書かれたものとして版 0.0.0 とする。
        const m = before.match(/^\/\/ 雛形: .* ([0-9]+\.[0-9]+\.[0-9]+)$/m);
        const had = m ? m[1] : '0.0.0';
        if (!decide({ 版の事実: { 今: t.version.split('.'), 書いた: had.split('.') } }).出す物.新しい) { console.log(`そのまま: ${rel}(プロジェクトが持つ。上書きしない)`); continue; }
        // 差分は、雛形にあってファイルにない行(+)と、ファイルにあって雛形にない行(-)の一覧で出す。中身は改造されているので、行の対応は取らない。
        const now = new Set(before.split('\n'));
        const tpl = new Set(body.split('\n'));
        console.log(`雛形が新しい: ${rel}(書いたときの版 ${had}、今の雛形の版 ${t.version})。上書きしない。直す提案は、次の + の行を、このファイルの改造を残して入れること`);
        for (const l of body.split('\n')) if (l.trim() && !now.has(l)) console.log(`+ ${l}`);
        for (const l of before.split('\n')) if (l.trim() && !tpl.has(l) && !l.startsWith('// 雛形: ') && l !== PROJECT_LINE) console.log(`- ${l}`);
        continue;
      }
      if (before === after) { console.log(`変更なし: ${rel}`); continue; }
      fs.writeFileSync(target, after);
      // 改行を含まない山かっこがあるかで、埋める所が残るかを知らせるため
      console.log(`書いた: ${rel}(スキルが作り直してよい。${/<[^<>\n]+>/.test(after) ? '<…> を、準備情報の値で埋める' : '埋める所はない'})`);
    } catch (e) {
      return usage(`${rel} を書けない(${e.message})`);
    }
  }
  if (only !== null && !matched) return usage(`--only のパス「${only}」が、書くファイルのどれでもない(--compare の出力の行のパスを渡す)`);
  return 0;
}

// 書くファイルの一覧、値の前に付ける語、値ごとに変わる雛形は、スキルごとに違うので、assets/ のデータに持つ。雛形の中身を変えたときは、その雛形の版を上げる
function loadConfig() {
  CONFIG = JSON.parse(fs.readFileSync(path.join(PREP, '準備のファイルの雛形.json'), 'utf8'));
  TEMPLATES = CONFIG.雛形;
  PROJECT_LINE = layout.projectHeader[1];
}

// ── 比べてから書く ──
function writeAll(args) {
  const stop = (reason, next, code = 2) => { console.error(止まる文(reason, next)); process.exit(code); };
  const yes = args.includes('--yes');
  const plain = args.filter((a) => a !== '--yes');
  const [dir] = plain;
  // 値の前に付ける語は、このスキルの雛形の一覧が持つ。語があるスキルは、一覧の JSON の前に工程の引数を持つ
  const lead = CONFIG.値の前の語;
  const value = lead ? plain[2] : plain[1];
  const listFile = lead ? plain[3] : plain[2];
  if (plain.length !== (lead ? 4 : 3) || plain.some((a) => !a)) stop('write-prep-templates.mjs の引数の形が違う', `node write-prep-templates.mjs "<e2e のフォルダ>" <テスト用の環境の形> ${lead ? '"<工程>" ' : ''}"<この実行で書いたファイルの一覧の JSON>" [--yes] の形で実行し直す。`);
  const valueArgs = lead ? [lead, value] : [value];
  const run = (extraArgs) => spawnSync(process.execPath, [self, '--files', ...extraArgs], { encoding: 'utf8' });
  const first = (r) => `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
  // 道と子の出力の行は SQL を通すと字が変わることがあるので、ここで入れる
  const stopChild = (step, r, rel) => {
    const [p] = decide({ 子: { 段: step, 終了コード: r.status } }).問題;
    if (!p) return;
    const values = { 一行: first(r), パス: rel, 先: dir };
    const fill = (s) => s.replace(/\{(一行|パス|先)\}/g, (_, k) => values[k]);
    stop(fill(p.理由), fill(p.直し方), p.終了);
  };
  const cmp = run(['--compare', dir, ...valueArgs]);
  stopChild('比べる', cmp);
  // 比べた行は「<状態>: <パス>」か、プロジェクトが持つファイルで「(プロジェクトが持つ。書かない)」を添えた行
  const rows = cmp.stdout.split('\n').map((l) => l.match(/^(同じ|違う|ない): (.+?)(\(プロジェクトが持つ。書かない\))?$/)).filter(Boolean).map((m) => ({ state: m[1], rel: m[2], project: Boolean(m[3]) }));
  const written = readWritten(listFile);
  // 上書きを止めるかは、決まり/まとめ.sql/上書きの止まり.sql が決める。パスは SQL を通すと字が変わることがあるので、ここで入れる
  const held = decide({ 上書き可: yes, 行: rows.map((r) => ({ 状態: r.state, 書いた: written.includes(r.rel) })) }).問題;
  if (held.length > 0) { for (const p of held) console.log(p.理由.replace('{パス}', () => rows[Number(p.場所)].rel)); process.exit(held[0].終了); }
  const result = { compared: Object.fromEntries(rows.map((r) => [r.rel, r.project ? `${r.state}(プロジェクトが持つ。書かない)` : r.state])), written: [], parts: [], templateNewer: [] };
  for (const r of rows) {
    // 中身が同じスキルが作り直すファイルは書かない。プロジェクトが持つファイルは、部品の行と差分を得るため、同じでも流す
    if (r.state === '同じ' && !r.project) continue;
    const w = run([dir, ...valueArgs, '--only', r.rel]);
    stopChild('書く', w, r.rel);
    let newer = null;
    for (const line of w.stdout.split('\n')) {
      if (line.startsWith('部品: ')) result.parts.push(JSON.parse(line.slice(4)));
      else if (line.startsWith('書いた: ')) { result.written.push(r.rel); addWritten(listFile, [r.rel]); }
      else if (line.startsWith('雛形が新しい: ')) { newer = { file: r.rel, lines: [line] }; result.templateNewer.push(newer); }
      // 「雛形が新しい」の行に続く、+ か - で始まる差分の行だけを集めるため
      else if (newer && /^[+-] /.test(line)) newer.lines.push(line);
    }
  }
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

if (直接か(import.meta.url)) {
  loadConfig();
  const argv = process.argv.slice(2);
  if (argv[0] === '--files') process.exit(writeFiles(argv.slice(1)));
  writeAll(argv);
}
