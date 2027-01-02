#!/usr/bin/env node
// 目的: 規約集があるかを確かめ、対象のパスから直せるファイルの一覧を作り、受け取った指摘を、判定に渡す指摘と対象の外の指摘に分け、判定者への指示文を作る
// 引数: "<一時フォルダのパス>" "<対象のパス>" "<規約集のパスの一覧>" "<直さないと決めた箇所の一覧>"。2 つ目と 3 つ目は 1 行に 1 つのパス(指摘が 0 件で規約集がないときは「なし」)、4 つ目は表の行を 1 行に 1 件(ないときは「なし」)
// 読むもの: <一時フォルダのパス>/受け取った指摘の一覧.md、対象のパスの下のファイル、規約集のファイル、references/委任の指示文.md
// 書くもの: <一時フォルダのパス> の 確かめた依頼.json、判定に渡す指摘の一覧.json、判定の指示文.md(判定に渡す指摘が 1 件以上のとき)
// 終了コード: 0 は書いた。3 は判定に渡す指摘が 0 件。1 は中止。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { argsOf, stop, real, shown, linesOf, readText, writeJson, cellsOf, rowOf, findingsOf, keyOf, placeOf, promptOf } from './common.mjs';

const [tmp, targetText, ruleText, skipText] = argsOf(['一時フォルダのパス', '対象のパス', '規約集のパスの一覧', '直さないと決めた箇所の一覧']);

const received = findingsOf(readText(path.join(tmp, '受け取った指摘の一覧.md')));
if (!received) stop(1, '突き合わせの指摘の一覧が、「指摘なし」か、ファイル:行、根拠、引用、違反の内容、直し方の案の 5 列の表でない。', 'checking-text-with-rules が出した指摘の一覧を、表のまま依頼の文面に貼ってから、もう一度実行する。');
// 同じ鍵の指摘は 1 件に数える
const findings = [...new Map(received.map((f) => [keyOf(f), f])).values()].map((f, i) => ({ 番号: String(i + 1), ...f }));

const rules = [...new Set(linesOf(ruleText).filter((l) => l !== 'なし').map(real))];
const noRules = rules.filter((f) => !fs.existsSync(f) || !fs.statSync(f).isFile());
if (noRules.length > 0) stop(1, `規約集 ${noRules.map(shown).join('、')} がない。`, '規約集のパスを確かめ、依頼の文面に規約集のパスの一覧を添えてから、もう一度実行する。');
if (findings.length > 0 && rules.length === 0) stop(1, '突き合わせの指摘の一覧の根拠の列に、規約集のファイル名がない。', '規約集のパスの一覧を依頼の文面に添えてから、もう一度実行する。');

// 表の見出しの行と区切りの行は除く
const skip = linesOf(skipText).filter((l) => l !== 'なし' && !/^\|\s*:?-+/.test(l) && cellsOf(l)[0] !== '引用');
const badSkip = skip.find((l) => cellsOf(l).length !== 3 || cellsOf(l).includes(''));
if (badSkip) stop(1, `直さないと決めた箇所の一覧の行「${badSkip}」が、引用、根拠、理由の 3 つの列を持つ表の行でない。`, 'その行を 3 つの列の表の行に直してから、もう一度実行する。');

// 上のフォルダのどれかに SKILL.md があるファイルは、スキルのフォルダのファイル
const inSkill = (file) => {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'SKILL.md'))) return true;
    if (dir === path.dirname(dir)) return false;
  }
};
const fixable = (f) => /\.(md|html|htm)$/i.test(f) && path.basename(f) !== 'テスト計画書.md' && !path.dirname(f).split(path.sep).includes('rules') && !inSkill(f);
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const files = new Set();
for (const target of linesOf(targetText).map(real)) {
  if (!fs.existsSync(target)) stop(1, `${shown(target)} がない。`, '対象のパスを確かめてから、もう一度実行する。');
  for (const f of (fs.statSync(target).isDirectory() ? walk(target).sort() : [target]).filter(fixable)) files.add(f);
}
if (files.size === 0) stop(1, `${linesOf(targetText).join('、')} に、直せる .md、.html、.htm のファイルがない(スキルのフォルダのファイル、テスト計画書.md、rules のフォルダの下の規約集は対象の外)。`, '対象のパスを確かめてから、もう一度実行する。スキルのファイルは fixing-skill で、テスト計画書は fixing-test-plan で直す。');

const give = [];
const outside = [];
for (const f of findings) {
  const { file } = placeOf(f['ファイル:行']);
  if (!files.has(file)) outside.push({ ...f, 理由: '指摘のファイルが、対象のファイルの一覧にない' });
  else if (!readText(file, 'ファイルの権限を確かめてから、もう一度実行する。').includes(f.引用)) outside.push({ ...f, 理由: '引用が、指摘のファイルにない' });
  else give.push(f);
}
const list = [...files].map(shown);
writeJson(tmp, '確かめた依頼.json', { 対象のファイルの一覧: list, 規約集のパスの一覧: rules.map(shown), 直さないと決めた箇所の一覧: skip.map((l) => rowOf(cellsOf(l))) });
writeJson(tmp, '判定に渡す指摘の一覧.json', { 判定に渡す指摘の一覧: give, 対象の外の指摘の一覧: outside });
// 判定する指摘がないときは、指示文を作らない
if (give.length === 0) process.exitCode = 3;
else {
  const COLUMNS = ['番号', 'ファイル:行', '根拠', '引用', '違反の内容'];
  fs.writeFileSync(path.join(tmp, '判定の指示文.md'), promptOf('判定の指示文', [
    ['<規約集のパスの一覧>', rules.map(shown)],
    ['<対象のファイルのパスの一覧>', [...new Set(give.map((f) => shown(placeOf(f['ファイル:行']).file)))]],
    ['<判定に渡す指摘の一覧>', [rowOf(COLUMNS), '|---|---|---|---|---|', ...give.map((f) => rowOf(COLUMNS.map((c) => f[c])))]],
    ['<直さないと決めた箇所の一覧>', skip.length === 0 ? ['なし'] : skip],
  ]));
}
