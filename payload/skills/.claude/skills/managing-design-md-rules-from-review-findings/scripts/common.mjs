#!/usr/bin/env node
// 目的: このスキルのスクリプトが import して使う部品。JSON の読み書き、形の確かめ、DESIGN.md の読み取り、ハッシュ、失敗の表示をまとめる
// 引数: なし(import して使う)
// 読むもの: 引数で渡されたファイル。形の確かめは、同じフォルダの check-shape.mjs を呼ぶ
// 書くもの: writeJson に渡されたファイルだけ
// 終了コード: 該当なし(import して使う部品。失敗の表示と終了は fail が行う)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SKILL_DIR = path.dirname(HERE);
export const REFS = path.join(SKILL_DIR, 'references');
export const PREFIXES = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];

// 失敗の表示。標準エラーに「理由」と「直し方」を出し、終了コードで終わる
export function fail(code, reason, fix) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${fix}`);
  process.exit(code);
}

export class StopError extends Error {
  constructor(code, reason, fix) { super(reason); this.code = code; this.fix = fix; }
}

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function readJson(p, what = 'ファイル') {
  let text;
  try { text = fs.readFileSync(p, 'utf8'); } catch (e) { throw new StopError(2, `${what} ${p} を読めない(${e.code ?? e.message})`, 'パスを確かめる'); }
  try { return JSON.parse(text); } catch (e) { throw new StopError(1, `${what} ${p} が JSON として読めない(${e.message})`, 'JSON の書き方を直す'); }
}

// 字下げは空白 2 つ、末尾は改行 1 つ。中身が同じときは書かず、false を返す
export function writeJson(p, data) {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === text) return false;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return true;
}

// 形のファイル(references/<形の名前>.schema.json)で JSON のファイルを確かめる。外れたときは StopError を投げる
export function guardShape(shapeName, jsonPath) {
  const schema = path.join(REFS, `${shapeName}.schema.json`);
  const r = spawnSync(process.execPath, [path.join(HERE, 'check-shape.mjs'), schema, jsonPath], { encoding: 'utf8' });
  if (r.status === 2) throw new StopError(2, `${path.basename(jsonPath)} を確かめられない:\n${r.stderr.trim()}`, 'パスと JSON の書き方を確かめる');
  if (r.status !== 0) throw new StopError(1, `${path.basename(jsonPath)} が形「${shapeName}」に合わない:\n${r.stderr.trim()}`, '外れた欄の値を、形のファイルが決める値に直す');
}

// つながりの一覧(references/<形の名前>.つながり.json)で、JSON の番号の欄が指す先にあるかを確かめる
export function guardLinks(shapeName, jsonPath, baseDir) {
  const list = path.join(REFS, `${shapeName}.つながり.json`);
  const r = spawnSync(process.execPath, [path.join(HERE, 'check-links.mjs'), list, jsonPath, baseDir], { encoding: 'utf8' });
  if (r.status === 2) throw new StopError(2, `${path.basename(jsonPath)} のつながりを確かめられない:\n${r.stderr.trim()}`, 'パスとつながりの一覧を確かめる');
  if (r.status !== 0) throw new StopError(1, `${path.basename(jsonPath)} のつながりが外れている:\n${r.stderr.trim()}`, '番号の欄を、指す先にある番号に直す');
}

// 形を確かめてから、JSON を読む(読む直前に、同じ形のファイルで確かめるため)
export function readShaped(shapeName, p, what) {
  guardShape(shapeName, p);
  return readJson(p, what);
}

// テキストのファイルを読む。読めないときは、終了コード 2 の止まり方にする
export function readText(p, what) {
  try { return fs.readFileSync(p, 'utf8'); } catch (e) { throw new StopError(2, `${what} ${p} を読めない(${e.code ?? e.message})`, 'パスを確かめる'); }
}

// テキストのファイルを書く。中身が同じときは書かず、false を返す
export function writeText(p, text) {
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === text) return false;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return true;
}

// スクリプトの本体を包み、StopError を失敗の表示と終了コードに変える
export function main(body) {
  try { body(); } catch (e) {
    if (e instanceof StopError) fail(e.code, e.message, e.fix);
    throw e;
  }
}

// 引数を、位置の引数と、`--名前 値` の組と、値のない `--名前` に分ける。同じ名前は配列に集める
export function parseArgs(argv, flags = []) {
  const positional = [];
  const named = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const name = a.slice(2);
      if (flags.includes(name)) named[name] = true;
      else { (named[name] ??= []).push(argv[i + 1]); i += 1; }
    } else positional.push(a);
  }
  return { positional, named };
}

// 空白の連続を 1 つにして前後を除く(引用を突き合わせるとき、字下げの違いを無視するため)
export const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

export const pad2 = (n) => String(n).padStart(2, '0');

// 日時の文字列(YYYY-MM-DDTHH:MM)を、ローカル時刻の今から作る
export function nowStamp(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// DESIGN.md を読み、front matter のトークンの名前と、規則の塊と、節ごとの最大の番号を決める
export function parseDesignMd(text) {
  const lines = text.split('\n');
  const tokens = [];
  if (lines[0].trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    let group = null;
    let name = null;
    for (const l of lines.slice(1, end < 0 ? lines.length : end)) {
      let m;
      // 字下げのない「colors:」の行は、トークンの組の始まり(組の名前を覚える)
      if ((m = l.match(/^([A-Za-z]+):\s*$/))) { group = m[1]; name = null; continue; }
      if (!group || !['colors', 'rounded', 'spacing', 'typography', 'components'].includes(group)) continue;
      // 字下げ 2 つの行は、トークンの名前。colors、rounded、spacing は、値が同じ行にあるものだけを名前に数える
      if ((m = l.match(/^ {2}([A-Za-z0-9_-]+):\s*(.*)$/))) {
        name = m[1];
        if (m[2] !== '' && ['colors', 'rounded', 'spacing'].includes(group)) tokens.push(`${group}.${name}`);
      } else if ((m = l.match(/^ {4}([A-Za-z0-9_-]+):\s*(.*)$/)) && name && ['typography', 'components'].includes(group)) {
        tokens.push(`${group}.${name}.${m[1]}`);
      }
    }
  }
  const rules = [];
  const max = Object.fromEntries(PREFIXES.map((p) => [p, 0]));
  lines.forEach((l, i) => {
    // 規則の見出し「### Colors-01: 規則の文」を、頭の語と番号と文に分ける
    const m = l.match(new RegExp(`^### (${PREFIXES.join('|')})-([0-9]{2,}): (.*)$`));
    if (!m) return;
    const rule = { 見出し: `${m[1]}-${m[2]}`, 頭の語: m[1], 番号: Number(m[2]), 規則の文: m[3].trim(), 行: i + 1, 消した: m[3].trim() === '(消した規則)', 項目: {} };
    for (let j = i + 1; j < lines.length && !/^#{1,3} /.test(lines[j]); j += 1) {
      // 規則の塊の「- 重さ: 直す」のような行を、項目の名前と値に分ける
      const f = lines[j].match(/^- (出典|決まりの対象|重さ|確かめる場所|合格の例|違反の例|トークン|番号の由来): (.*)$/);
      if (f) rule.項目[f[1]] = f[2].trim();
    }
    // 「S1 foundations/a.md 「引用」」の形の出典を、文書の id とファイルと引用に分ける
    const s = (rule.項目.出典 ?? '').match(/^(S[0-9]+)(?: (\S+))? 「(.*)」$/);
    rule.出典 = s ? { '文書の id': s[1], ファイル: s[2] ?? null, 文: s[3] } : null;
    rules.push(rule);
    max[m[1]] = Math.max(max[m[1]], rule.番号);
  });
  return { tokens, rules, max };
}

export const ruleHeading = (prefix, number) => `${prefix}-${String(number).padStart(2, '0')}`;
