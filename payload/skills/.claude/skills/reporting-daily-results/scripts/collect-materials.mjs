#!/usr/bin/env node
// 目的: 当日に更新されたファイルの一覧(ほかの人だけがコミットしたものの一覧を含む)と、同じフォルダで当日に開いたほかのセッションの会話の文を集めて、当日の材料の JSON と、ほかのセッションの発言の JSON に書く
// 引数: "<成果を集めるフォルダのパス>" "<当日の材料の JSON のパス>" "<ほかのセッションの発言の JSON のパス>"
// 読むもの: 成果を集めるフォルダの下の全階層のファイルの更新日(.git、.tools、node_modules のフォルダと、リンクは除く)、git の当日の記録、ホームのフォルダの .claude/projects/ の下の、そのフォルダの会話の記録(記録のフォルダの直下の .jsonl。下のフォルダの記録と、環境変数 CLAUDE_CODE_SESSION_ID が指す実行中のセッションの記録は除く)、references/当日の材料.schema.json、references/ほかのセッションの発言.schema.json
// 書くもの: 引数の 2 つ目と 3 つ目のファイル(読めなかったファイルとフォルダは、標準エラーに 1 件 1 行で出して続ける)
// 終了コード: 0 は書けた(材料が 0 件のときも、空の一覧を書いて 0 で終わる)。1 は書いた JSON が形に合わない。2 は引数の誤りか、フォルダを読めない。5 はファイルを書けない
import スキル from '../../共通/scripts/スキル.js';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
// JSON に書くパスを、どの OS でも同じ文字にするため、区切りを「/」にそろえる
const slash = (p) => p.split(path.sep).join('/');
// 同じ入力から同じ並びの JSON を作るため、文字の番号の順に並べる(PC の言語の設定で変わる比べ方を使わない)
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 手元の時刻での、その日の 0 時
export function startOfDay(now) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// 手元の時刻での日付(年-月-日)
export function localDate(d) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

// git の中身と、入れた道具とパッケージは、調べた成果ではないので集めない
const SKIPPED = new Set(['.git', '.tools', 'node_modules']);

// 更新日が当日のファイル。リンクはたどらない
export function updatedFiles(dir, since, warn) {
  const out = [];
  const walk = (at) => {
    let entries;
    try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch (e) { warn(`${at} を読めない(${e.code})`); return; }
    for (const e of entries) {
      const full = path.join(at, e.name);
      if (e.isDirectory()) {
        if (!SKIPPED.has(e.name)) walk(full);
      } else if (e.isFile()) {
        try { if (fs.statSync(full).mtimeMs > since.getTime()) out.push(full); } catch (err) { warn(`${full} を読めない(${err.code})`); }
      }
    }
  };
  walk(dir);
  return out;
}

// 当日のコミットに入っているファイルのうち、今もあるもの。値は、ユーザーのコミットが 1 件でもあるか。git のリポジトリでないときは 0 件
export function committedFiles(dir) {
  const found = new Map();
  // 日本語のファイル名が \ と数字の形に変わらないように core.quotepath を切る。コミットの多い日の長い出力が途中で切れないように、受け取る上限を広げる
  const git = (...args) => spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 });
  const root = git('rev-parse', '--show-toplevel');
  // 作者の行を、ファイル名の行と見分けるため、ファイル名に使わない文字 \x01 を作者の行の頭に付ける
  const log = git('log', '--since=midnight', '--name-only', '--pretty=format:%x01%ae');
  if (root.status !== 0 || log.status !== 0) return found;
  const me = git('config', 'user.email').stdout.trim();
  let mine = false;
  // 名前は、作業のフォルダでなくリポジトリの根からの相対パスで出る。行の区切りは OS で違う
  for (const line of log.stdout.split(/\r?\n/).filter(Boolean)) {
    if (line.startsWith('\x01')) { mine = me !== '' && line.slice(1) === me; continue; }
    const file = path.join(root.stdout.trim(), line);
    if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) found.set(file, mine || found.get(file) === true);
  }
  return found;
}

// そのフォルダの会話の記録の置き場。フォルダの名前は、パスの / と . などの、英数字でない文字を - に変えたもの
export function recordDirs(paths, home) {
  const names = new Set(paths.flatMap((p) => [
    // Claude Code は、日本語や _ を含むパスでは、英数字でないすべての文字を - に変える
    p.replace(/[^A-Za-z0-9]/g, '-'),
    // 前の版のこのスキルは、/ と . だけを - に変えた名前のフォルダを読んでいた。その名前の記録があるときに取りこぼさないように、この名前も探す
    slash(p).replace(/[/.]/g, '-'),
  ]));
  return [...names].map((n) => path.join(home, '.claude', 'projects', n));
}

// 会話の記録の 1 行から、文だけを取り出す。ツールの呼び出しと、その結果は、文でないので取らない
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((c) => c && c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n');
}

// 読めない会話の行を飛ばすかと、警告の文は、決まり/まとめ.sql/集めた材料の形.sql が決める
function skipRow(fact, warn) {
  const { 飛ばす, 警告 } = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/集めた材料の形.sql', import.meta.url)), inputs: { 会話の行: { 中身: fact } } }).出す物.行;
  if (警告) warn(警告);
  return 飛ばす;
}

export function otherSessionTexts(dirs, since, currentId, warn) {
  const day = localDate(since);
  const out = [];
  let session = 0;
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let names;
    // セッションの番号を、どの OS で流しても同じ記録に付けるため、名前の文字の番号の順に並べる
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort(byText); } catch (e) { warn(`${dir} を読めない(${e.code})`); continue; }
    for (const name of names) {
      const file = path.join(dir, name);
      if (currentId && name === `${currentId}.jsonl`) continue;
      let body;
      try {
        if (fs.statSync(file).mtimeMs < since.getTime()) continue;
        body = fs.readFileSync(file, 'utf8');
      } catch (e) { warn(`${file} を読めない(${e.code})`); continue; }
      session += 1;
      // 1 行が 1 つの JSON で、行の区切りは OS で違うので、2 つの改行の形で分ける。書きかけの行は JSON として読めないので飛ばす
      for (const line of body.split(/\r?\n/)) {
        if (!line.trim()) continue;
        let row;
        try { row = JSON.parse(line); } catch (e) { if (skipRow({ 道: file, 誤り: e.message }, warn)) continue; }
        if (!row || (row.type !== 'user' && row.type !== 'assistant')) continue;
        const at = new Date(row.timestamp);
        if (Number.isNaN(at.getTime()) && skipRow({ 道: file, 日時が読めた: false }, warn)) continue;
        if (localDate(at) !== day) continue;
        const text = textOf(row.message?.content).trim();
        if (!text) continue;
        // 根拠を 1 行ずつ引用で指せるように、文を行で分け、空の行を除く
        out.push({ セッション: session, 話した人: row.type === 'user' ? 'ユーザー' : 'AI', 文: text.split(/\r?\n/).filter((l) => l.trim()) });
      }
    }
  }
  return out;
}

export function collect(folder, { now = new Date(), home = os.homedir(), currentId = process.env.CLAUDE_CODE_SESSION_ID, warn = () => {} } = {}) {
  const dir = fs.realpathSync(folder);
  if (!fs.statSync(dir).isDirectory()) throw new Error('フォルダでない');
  const since = startOfDay(now);
  const committed = committedFiles(dir);
  const files = new Set([...committed.keys(), ...updatedFiles(dir, since, warn)]);
  const show = (f) => (f.startsWith(dir + path.sep) ? slash(path.relative(dir, f)) : slash(f));
  return {
    材料: {
      対象の日: localDate(since),
      // 根拠の確かめが同じ材料から同じ結果を出せるように、2 つの一覧を文字の番号の順に並べる
      更新されたファイル: [...files].map(show).sort(byText),
      ほかの人だけがコミットしたファイル: [...committed].filter(([, mine]) => !mine).map(([f]) => show(f)).sort(byText),
    },
    発言: { 発言: otherSessionTexts(recordDirs([dir, path.resolve(folder)], home), since, currentId, warn) },
  };
}

function fail(reason, next, code) {
  console.error(止まる文(reason, next));
  return code;
}

function main(args) {
  if (args.length !== 3 || args.some((a) => !a)) return fail('引数が 3 つでない。', 'node collect-materials.mjs "<成果を集めるフォルダのパス>" "<当日の材料の JSON のパス>" "<ほかのセッションの発言の JSON のパス>" の形で実行する。', 2);
  const [folder, out, textsFile] = args;
  let data;
  try { data = collect(folder, { warn: (m) => console.error(`読み飛ばした: ${m}`) }); } catch (e) {
    return fail(`成果を集めるフォルダ ${folder} を読めない(${e.code ?? e.message})。`, 'フォルダのパスと、読む権限があるかを確かめてから、もう一度実行する。', 2);
  }
  try {
    // 成果の根拠を、行の番号と引用で指せるように、文の 1 行を JSON の 1 行に書く
    fs.writeFileSync(out, `${JSON.stringify(data.材料, null, 1)}\n`);
    fs.writeFileSync(textsFile, `${JSON.stringify(data.発言, null, 1)}\n`);
  } catch (e) {
    return fail(`集めた材料を ${e.path} に書けない(${e.code})。`, '一時ファイルを置くフォルダに書けるかを確かめてから、もう一度実行する。', 5);
  }
  // 書いた 2 つの JSON の形の合否、止まる文、終了コードは、決まり/まとめ.sql/集めた材料の形.sql が決める
  const { 問題: [bad] } = judgeSync({ rules: fileURLToPath(new URL('決まり/まとめ.sql/集めた材料の形.sql', import.meta.url)), inputs: { 当日の材料: { 値: out }, ほかのセッションの発言: { 値: textsFile }, スキル: { 値: path.join(REFERENCES, '..') } } });
  if (bad) return fail(bad.理由, bad.直し方, bad.終了);
  return 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
