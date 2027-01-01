#!/usr/bin/env node
// 目的: 直した対、戻した対、保留、規約集が決めた語、突き合わせ直しで新しく出た違反、直さないと決めた箇所を並べた修正の結果を出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の 確かめた依頼.json、多数の判定.json、仕分けの結果.json。直す指摘があるときは 直しの記録.json、直しの対があるときは 戻した結果.json
// 書くもの: なし(標準出力に修正の結果を出す)
// 終了コード: 0 は出せた。1 はファイルを読めない。2 は引数の誤り
import { argsOf, readJson, skipRowsOf } from './common.mjs';

const [tmp] = argsOf(['一時フォルダのパス']);
const request = readJson(tmp, '確かめた依頼.json');
const majority = readJson(tmp, '多数の判定.json').多数の判定;
const sorted = readJson(tmp, '仕分けの結果.json').仕分けの結果;
const hasFix = sorted.some((s) => s.種類 === '直す指摘');
const { 直し: pairs, 保留に移した対: moved } = hasFix ? readJson(tmp, '直しの記録.json') : { 直し: [], 保留に移した対: [] };
const { 戻す直しの一覧: reverts, 新しく出た違反の一覧: added, 突き合わせ直し: reviewed } = pairs.length > 0 ? readJson(tmp, '戻した結果.json') : { 戻す直しの一覧: [], 新しく出た違反の一覧: [], 突き合わせ直し: true };

const item = (name, rows) => (rows.length === 0 ? [`- ${name}: なし`] : [`- ${name}:`, ...rows.map((r) => `  - ${r}`)]);
const words = (kind) => sorted.filter((s) => s.種類 === kind).map((s) => `${majority.find((m) => m.番号 === s.番号).引用}(${s.理由})`);
const back = new Set(reverts.map((r) => r.番号));
const skip = skipRowsOf(request, sorted, majority, moved);
console.log([
  '**修正の結果**',
  '',
  ...item('直した対', pairs.filter((_, i) => !back.has(String(i + 1))).map((p) => `${p.ファイル}(前の文「${p.前の文}」、後の文「${p.後の文}」)`)),
  ...item('戻した対', reverts.map((r) => `${r.ファイル}(前の文「${r.前の文}」、理由: ${r.理由})`)),
  ...item('保留', [...words('保留'), ...moved.map((m) => `${m.前の文}(${m.理由})`)]),
  ...item('規約集が決めた語', words('規約集が決めた語')),
  ...(!reviewed ? ['- 突き合わせ直しで新しく出た違反: 突き合わせ直しをしていない'] : item('突き合わせ直しで新しく出た違反', added.map((f) => `${f['ファイル:行']}「${f.引用}」(${f.根拠}、${f.違反の内容})`))),
  ...(skip.length === 0 ? ['- 直さないと決めた箇所: なし'] : ['- 直さないと決めた箇所:', '', '| 引用 | 根拠 | 理由 |', '|---|---|---|', ...skip]),
  '',
  '次に checking-text-with-rules を、同じ対象のパスと規約集のパスの一覧でもう一度実行してください。指摘が 0 件なら、修正は終わりです。直さないと決めた箇所は、次に同じ対象を直すときに、依頼の文面に添えてください。',
].join('\n'));
