#!/usr/bin/env node
// 目的: state.json の雛形(assets/state.json の雛形.json)から、キーの並びと、1 件 1 行にする配列のキーと、欄の並びの形を読み取り、state.json のキーの値を、雛形の並びと書き方の state.json の中身の文字列にする部品を、ほかのスクリプトに渡す
// 引数: なし(ほかのスクリプトが import して使う)
// 読むもの: なし(雛形の文字列は、使うスクリプトが読んで渡す)
// 書くもの: なし
// 終了コード: なし(import して使う部品で、単独では実行しない)
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// スキルのフォルダの中の雛形とリファレンスのパス。使うスクリプトは、このパスを読む
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TEMPLATE_PATH = path.join(root, 'assets', 'state.json の雛形.json');
export const SHAPE_REF_PATH = path.join(root, 'references', '画面の状態のファイルの形.md');

// 雛形の、字下げが空白 2 つの行(「  "<キー>": 」で始まる行)を、キーの並びとして取る。
// 値が「[」だけで終わる行のキーは、要素を 1 件 1 行にする配列のキーとする(雛形の artifacts)
export const templateLayout = (text) => {
  const keys = [];
  const multiline = new Set();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^ {2}"(\w+)": (.*)$/);
    if (!m) continue;
    keys.push(m[1]);
    if (m[2] === '[') multiline.add(m[1]);
  }
  return { keys, multiline };
};

// 雛形を、欄の並びだけを持つ値にする。山かっこだけの値は null にし、
// rounds の items の「questions.items の要素と同じ欄に … を追加した要素」は、questions.items の要素の欄に replaced を追加した要素にする
export const templateShape = (text) => {
  const marker = '{"sameAsQuestionItems": null}';
  const json = text
    .replace(/\[<questions\.items の要素と同じ欄に[^\]]*>\]/g, `[${marker}]`)
    .replace(/("[^"]+":\s*)<[^>]*>/g, (_, key) => `${key}null`);
  const shape = JSON.parse(json);
  for (const r of Array.isArray(shape.rounds) ? shape.rounds : []) {
    if (Array.isArray(r.items) && r.items[0] && 'sameAsQuestionItems' in r.items[0]) {
      r.items = [{ ...shape.questions.items[0], replaced: null }];
    }
  }
  return shape;
};

// 値のオブジェクトの欄を、雛形の欄の並びに並べ替える。雛形にない欄(askBack、notice、recordNumber など)は、雛形の欄の後ろに、値の並びのまま置く
const order = (value, shape) => {
  if (Array.isArray(value)) return value.map((x) => order(x, Array.isArray(shape) ? shape[0] : undefined));
  if (value && typeof value === 'object') {
    const known = shape && typeof shape === 'object' && !Array.isArray(shape) ? Object.keys(shape) : [];
    const keys = [...known.filter((k) => k in value), ...Object.keys(value).filter((k) => !known.includes(k))];
    return Object.fromEntries(keys.map((k) => [k, order(value[k], shape ? shape[k] : undefined)]));
  }
  return value;
};

// 雛形の書き方に合わせ、配列とオブジェクトの要素を「, 」で、キーと値を「: 」で区切った 1 行の JSON にする
const inline = (v) => {
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')}}`;
  return JSON.stringify(v);
};

// state.json のキーの値を、雛形のキーの並びと書き方の state.json の中身にする。雛形にないキーか、値にないキーがあるときは、例外を投げる
export const buildStateText = (values, templateText) => {
  const { keys, multiline } = templateLayout(templateText);
  const shape = templateShape(templateText);
  const missing = keys.filter((k) => !(k in values));
  const extra = Object.keys(values).filter((k) => !keys.includes(k));
  if (missing.length > 0 || extra.length > 0) {
    const parts = [];
    if (missing.length > 0) parts.push(`値にないキー: ${missing.join('、')}`);
    if (extra.length > 0) parts.push(`雛形にないキー: ${extra.join('、')}`);
    throw new Error(parts.join('。'));
  }
  const body = keys.map((k) => {
    const v = order(values[k], shape[k]);
    if (multiline.has(k) && Array.isArray(v)) return `  ${JSON.stringify(k)}: [\n${v.map((x) => `    ${inline(x)}`).join(',\n')}\n  ]`;
    return `  ${JSON.stringify(k)}: ${inline(v)}`;
  });
  return `{\n${body.join(',\n')}\n}\n`;
};
