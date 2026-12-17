#!/usr/bin/env node
// 目的: step 3-1、step 3-2、step 3-4 が使う部品として、部品の一覧から、クラスが重なる部品の組、同じ部品かが決まらない組の保留、部品のまとまりを決める。部品の作りの名前(タグ[type=値].クラス.クラス)を、タグ、種類の属性、クラスに分ける
// 引数: "<画面の見た目の現状調査結果.json のパス>"
// 読むもの: <画面の見た目の現状調査結果.json のパス>
// 書くもの: なし(標準出力に {"組", "保留", "部品のまとまり"} の 1 行の JSON)
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const UNDECIDED_KIND = '同じ部品かが決まらない組';

// 部品の作りの名前「タグ[type=値].クラス.クラス」を、{ タグ, 種類の属性(ないときは null), クラス }に分ける。形が違うときは null。
export function parsePartName(name) {
  const m = /^([A-Za-z][\w:-]*)(?:\[type=([^\]\s]+)\])?((?:\.[^.\s[\]]+)*)$/.exec(String(name));
  if (!m) return null;
  return { タグ: m[1], 種類の属性: m[2] ?? null, クラス: m[3] ? m[3].slice(1).split('.').sort() : [] };
}

// 組は、同じタグで、クラスの半分以上が重なる部品の 2 つと、部品の仕組みのタグが同じ部品の 2 つ。
// まとまりは、答えが「はい」の組でつながる部品の集まり。id は回数の多い順に振る。
export function groupParts(partList) {
  const groups = new Map();
  for (const p of partList) {
    if (!groups.has(p.タグ)) groups.set(p.タグ, []);
    groups.get(p.タグ).push(p);
  }
  const pairs = [];
  const holds = [];
  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        const shared = a.クラス.filter((c) => b.クラス.includes(c));
        const id = `P${String(pairs.length + 1).padStart(3, '0')}`;
        // 部品の仕組みのタグは、種類の属性かクラスが違っても、同じタグなら同じ部品の変種とする。
        if (a.仕組みのタグ && b.仕組みのタグ) {
          pairs.push({ id, 部品: [a.id, b.id], 重なり: shared, 答え: 'はい', 理由: '部品の仕組みのタグが同じで、種類の属性かクラスだけが違う' });
          continue;
        }
        if (shared.length === 0 || shared.length * 2 < new Set([...a.クラス, ...b.クラス]).size) continue;
        const subset = shared.length === Math.min(a.クラス.length, b.クラス.length);
        pairs.push({ id, 部品: [a.id, b.id], 重なり: shared, 答え: subset ? 'はい' : '決まらない', 理由: subset ? '一方のクラスを、もう一方がすべて持つ' : '一部のクラスだけが同じ' });
        if (!subset) {
          const first = a.出現[0];
          holds.push({ 種類: UNDECIDED_KIND, 何が: `${[a.タグ, ...a.クラス].join('.')} と ${[b.タグ, ...b.クラス].join('.')}`, ファイル: first.ファイル, 行: first.行, 引用: first.引用, なぜ: '一部のクラスだけが同じで、同じ部品の変種かが決まらない', 人が渡すもの: '同じ部品としてまとめるか、別の部品とするかの決定', 回数: 1 });
        }
      }
    }
  }
  const root = new Map(partList.map((p) => [p.id, p.id]));
  const find = (id) => (root.get(id) === id ? id : find(root.get(id)));
  for (const p of pairs) if (p.答え === 'はい') root.set(find(p.部品[1]), find(p.部品[0]));
  const connected = new Map();
  for (const p of partList) {
    const key = find(p.id);
    if (!connected.has(key)) connected.set(key, []);
    connected.get(key).push(p);
  }
  const groupList = [...connected.values()].map((list) => ({ タグ: list[0].タグ, 回数: list.reduce((n, p) => n + p.回数, 0), 変種: list.map((p) => p.id) }))
    .sort((a, b) => b.回数 - a.回数)
    .map((g, i) => ({ id: `G${String(i + 1).padStart(3, '0')}`, ...g }));
  return { 組: pairs, 保留: holds, 部品のまとまり: groupList };
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) { process.stderr.write('理由: group-parts.mjs の引数が 1 つでない。\nユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/group-parts.mjs" "<画面の見た目の現状調査結果.json のパス>" の形で、もう一度実行する。\n'); return 2; }
  try {
    process.stdout.write(JSON.stringify(groupParts(JSON.parse(fs.readFileSync(argv[0], 'utf8')).部品)) + '\n');
    return 0;
  } catch (e) {
    process.stderr.write(`理由: ${argv[0]} を読めない(${String(e.message).split('\n')[0]})。\nユーザーが次にすること: パスと中身を確かめてから、もう一度実行する。\n`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
