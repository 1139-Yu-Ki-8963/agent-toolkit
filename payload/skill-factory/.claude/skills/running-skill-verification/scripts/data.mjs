#!/usr/bin/env node
// 目的: スキルの JSON を、同じ名前の形のファイルとつながりの一覧で確かめながら読み書きする部品と、項目の識別を作る部品を持つ
// 引数: なし
// 読むもの: 呼んだスクリプトが渡すパスの JSON、references/<形の名前>.schema.json と <形の名前>.つながり.json
// 書くもの: 呼んだスクリプトが渡すパスの JSON
// 終了コード: なし
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLinks } from './check-links.mjs';
import { run as checkShape } from './check-shape.mjs';

const references = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
const text = (value) => `${JSON.stringify(value, null, 2)}\n`;

// ファイルの名前から形の名前を決める。番号か「前」「後」が付くファイルは、付かない 1 つの形を使う
export function formName(file) {
  const base = path.basename(file, '.json');
  // 番号と「前」「後」だけが違う名前を、ファイルの名前の全体で見分ける
  if (/^判定-\d+$/.test(base)) return '判定者の返り値';
  if (/^直しの判定-\d+$/.test(base)) return '直しの判定者の返り値';
  if (/^外の状態-(前|後)$/.test(base)) return '外の状態';
  return base;
}

// 形の外れを 1 件 1 行で返す。JSON として読めないファイルも外れとし、形のファイルと Ajv を読めないときは例外にする
export function shapeProblems(file) {
  const r = checkShape(path.join(references, `${formName(file)}.schema.json`), file);
  if (r.code !== 2) return r.lines;
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return r.lines;
  }
  throw new Error(r.lines.join(' '));
}

// つながりの一覧の 1 行を、check-links.mjs が読める行に開く。配列の「/*/」は、親の項目ごとに 1 行にし、先のファイルの「<欄>」は、親の項目の欄の値に置き換える。項目のない配列と、値が null の欄の下の配列は、確かめる番号がないので除く
export function expandLinks(list, data) {
  return list.flatMap((link) => {
    const [parent, child] = link.配列.split('/*/');
    if (child === undefined) return [link];
    return data[parent.slice(1)].flatMap((item, i) => ((child.split('/').reduce((v, key) => v?.[key], item) ?? []).length === 0 ? [] : [{ ...link, 配列: `${parent}/${i}/${child}`, 先のファイル: fillPath(link.先のファイル, item) }]));
  });
}
// 先のファイルは回ごとに違うので、「<欄>」の形の空欄を、その項目の同じ名前の値に置き換える
const fillPath = (file, values) => file.replace(/<([^>]+)>/g, (all, key) => String(values[key] ?? all));

// つながりの外れを 1 件 1 行で返す。bases は、つながりの種類(番号、引用)ごとの基準フォルダ。folders は、先のファイルの空欄に入れるフォルダ
export function linkProblems(file, bases, folders = {}) {
  const list = JSON.parse(fs.readFileSync(path.join(references, `${formName(file)}.つながり.json`), 'utf8')).つながり;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  // 配列「/」は、JSON の全体を 1 件の項目として読む
  const whole = list.filter((l) => l.配列 === '/');
  const rows = expandLinks(list.filter((l) => l.配列 !== '/'), data);
  const check = (links, target, base) => checkLinks({ つながり: links.map((l) => (l.先のファイル ? { ...l, 先のファイル: fillPath(l.先のファイル, folders) } : l)) }, target, base);
  return Object.entries(bases).flatMap(([kind, base]) => [...check(rows.filter((l) => l.種類 === kind), data, base), ...check(whole.filter((l) => l.種類 === kind).map((l) => ({ ...l, 配列: '/全体' })), { 全体: [data] }, base)]);
}

const must = (file, problems) => {
  if (problems.length > 0) throw new Error(`${file} が決めた形かつながりに合わない(${problems.join(' ')})。`);
};

export function readJson(file) {
  must(file, shapeProblems(file));
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeJson(file, value, bases, folders) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text(value));
  must(file, shapeProblems(file));
  if (bases) must(file, linkProblems(file, bases, folders));
}

// 今の中身と違うときだけ書く。書いたときは true を返す
export function writeJsonIfChanged(file, value, bases, folders) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text(value)) return false;
  writeJson(file, value, bases, folders);
  return true;
}

// 項目の識別。同じ中身なら、何度作っても同じ値になる
export const identity = (...parts) => crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
