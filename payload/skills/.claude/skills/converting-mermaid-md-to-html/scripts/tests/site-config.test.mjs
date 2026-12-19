#!/usr/bin/env node
// 目的: references/サイトの変換.md の「サイトの設定一式」の章が、Relearn が <head> の中に入れる部品 layouts/partials/custom-header.html に、明るい表示と暗い表示の切り替えの JS の写しを、印の間に持つかを確かめる
// 引数: なし
// 読むもの: references/サイトの変換.md
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'references', 'サイトの変換.md');
const md = fs.readFileSync(ref, 'utf8');
const sec = md.slice(md.indexOf('### layouts/partials/custom-header.html\n'));
const block = sec.match(/```html\n([\s\S]*?)\n```/);
assert.ok(block, 'custom-header.html の見出しの下に、html のコードブロックがある');
assert.match(block[1], /^<script>\/\* skill-output-theme\.js ここから \*\/\n[\s\S]*localStorage\.getItem\('so-theme'\)[\s\S]*\n\/\* skill-output-theme\.js ここまで \*\/<\/script>$/, '切り替えの JS を、印の間に、<script> で囲んで持つ');
console.log('site-config.test.mjs: すべて合格');
