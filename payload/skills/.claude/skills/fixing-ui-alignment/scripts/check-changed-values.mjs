#!/usr/bin/env node
// 目的: 直す前の文と直したあとの文を比べ、整列の直しで変えてはいけない指定(行の高さ、押せる範囲、色、文字の大きさ、角の丸み)と、値を変えた共有の変数と、その変数を使うほかのファイルを見つける部品
// 引数: なし(import して forbiddenIn、variablesIn、usersOf を使う)
// 読むもの: usersOf に渡したプロジェクトのフォルダの下の、画面のファイル
// 書くもの: なし
// 終了コード: なし(import して使う部品)
import fs from 'node:fs';
import path from 'node:path';

// CSS の指定と、JSX の style の書き方(fontSize)の両方を、同じ名前で比べる
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
// 行の高さ、押せる範囲、文字の大きさ、色、角の丸みを変える CSS の指定の名前
const FORBIDDEN = /^(?:height|min-height|max-height|block-size|min-block-size|line-height|font|font-size|color|background|background-color|border-color|fill|stroke|border-radius|border-(?:top|bottom)-(?:left|right)-radius)$/;
// Tailwind の class のうち、同じ指定を変えるもの。文字の寄せ(text-left など)は位置の指定なので除く
const FORBIDDEN_CLASS = /^(?:[\w-]+:)*(?:(?:h|min-h|max-h|size|leading|bg|rounded|fill|stroke)-|text-(?!left$|right$|center$|start$|end$|justify$))/;

// 「名前: 値」の組を、同じ名前の指定が 2 つあっても比べられるように、文字の並びで集める
const declarations = (text) => [...text.matchAll(/(?<![\w-])(--[\w-]+|\$[\w-]+|@[\w-]+|[a-zA-Z][\w-]*)\s*:\s*([^;{}\n]+)/g)].map((m) => [m[1].startsWith('--') || /^[$@]/.test(m[1]) ? m[1] : kebab(m[1]), m[2].trim().replace(/,$/, '')]);
// class と className の値の中の語を、引用符の種類によらず集める
const words = (text) => new Set([...text.matchAll(/class(?:Name)?\s*=\s*\{?["'`]([^"'`]*)["'`]/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));
const changedNames = (before, after) => {
  const a = declarations(before).map((x) => x.join(': ')), b = declarations(after).map((x) => x.join(': '));
  return new Set([...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))].map((x) => x.slice(0, x.indexOf(': '))));
};

export function forbiddenIn(before, after) {
  const a = words(before), b = words(after);
  return [...[...changedNames(before, after)].filter((n) => FORBIDDEN.test(n)), ...[...a, ...b].filter((w) => a.has(w) !== b.has(w) && FORBIDDEN_CLASS.test(w))];
}

// 名前の頭で、CSS の変数(--)、Sass の変数($)、Less の変数(@)を見分ける
export const variablesIn = (before, after) => [...changedNames(before, after)].filter((n) => /^(?:--|\$|@)/.test(n));

// 変数を使う所を探すファイルを、拡張子で画面のファイルだけに絞る
const SCREEN_FILE = /\.(?:html?|css|scss|sass|less|m?jsx?|tsx?|vue|svelte|astro)$/;
const OUTSIDE = new Set(['node_modules', 'e2e', 'dist', 'build', 'coverage']);
export function usersOf(project, name, self) {
  const found = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || OUTSIDE.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      // 名前の後ろに語が続く別の変数(--gap と --gap-lg)を、同じ変数としないため、後ろの文字を見る
      else if (SCREEN_FILE.test(e.name) && full !== self && fs.readFileSync(full, 'utf8').split(name).slice(1).some((rest) => !/^[\w-]/.test(rest))) found.push(path.relative(project, full).split(path.sep).join('/'));
    }
  };
  walk(project);
  // ファイルの並びが OS で変わっても、同じ結果を返す
  return found.sort();
}
