#!/usr/bin/env node
// 目的: 渡された機能の設計書のうち、読むファイルを決める。フォルダの中は、シナリオが根拠(シナリオの欄「出典」と、流れの段の欄「出典」のファイル)にしたファイルだけを選び、1 件も無いときだけ、業務か段の名前をパスに持つファイルを選ぶ
// 引数: <シナリオの JSON のパス> <機能の設計書のパス>...(ファイルかフォルダ)
// 読むもの: 引数のシナリオの JSON と、引数のフォルダの中のファイルの名前(中身は読まない)
// 書くもの: なし(標準出力に JSON を出す。欄「選び方」は「根拠」「名前」「なし」のどれか、欄「読むファイル」と「読まないファイル」はパスの配列)
// 終了コード: 0 は出した。1 はシナリオの JSON か設計書のパスを読めない。2 は引数の誤り
// ファイルとして渡したパスは、使う人が名前を挙げたファイルなので、選ばずに読むファイルに入れる
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const [src, ...paths] = process.argv.slice(2);
if (!src || paths.length === 0) die(2, '引数が、node pick-design-files.mjs <シナリオの JSON のパス> <機能の設計書のパス>... の形でない', '引数をこの形にそろえて、もう一度実行する');
let scenarios;
try { scenarios = JSON.parse(fs.readFileSync(src, 'utf8'))['シナリオ']; } catch (e) { die(1, `${src} を JSON として読めない(${e.code || e.message})`, 'シナリオの JSON のパスを確かめてから、もう一度実行する'); }
if (!Array.isArray(scenarios)) die(1, `${src} に、シナリオの配列がない`, 'シナリオの JSON のパスを確かめてから、もう一度実行する');

const given = [];
const found = [];
const walk = (p, base) => {
  if (fs.statSync(p).isDirectory()) {
    for (const name of fs.readdirSync(p).sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      walk(path.join(p, name), base);
    }
  } else found.push({ file: p, label: path.relative(base, p) });
};
try {
  for (const p of paths) {
    if (fs.statSync(p).isDirectory()) walk(p, path.dirname(path.resolve(p)));
    else given.push(p);
  }
} catch (e) { die(1, `${e.path || ''} を読めない(${e.code || e.message})`, '機能の設計書のパスを確かめてから、もう一度実行する'); }

// 根拠のパスは、今のフォルダか、シナリオの JSON の上のフォルダからの相対で書かれている
const dirs = [process.cwd()];
for (let d = path.dirname(path.resolve(src)); ; d = path.dirname(d)) { dirs.push(d); if (path.dirname(d) === d) break; }
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
const resolve = (p) => (path.isAbsolute(p) ? real(p) : dirs.map((d) => real(path.join(d, p))).find(Boolean) || null);
const sources = scenarios.flatMap((s) => [...(s['出典'] || []), ...(s['流れ'] || []).map((n) => n['出典']).filter(Boolean)]);
const cited = new Set(sources.map((s) => resolve(s['ファイル'])).filter(Boolean));

let chosen = found.filter((f) => cited.has(real(f.file)));
let how = '根拠';
if (chosen.length === 0 && !given.some((p) => cited.has(real(p)))) {
  const names = scenarios.flatMap((s) => [s['業務'], ...(s['流れ'] || []).map((n) => n['名前'])]).filter(Boolean).map((n) => n.normalize('NFC'));
  chosen = found.filter((f) => names.some((n) => f.label.normalize('NFC').includes(n)));
  how = chosen.length > 0 ? '名前' : 'なし';
}
const files = [...new Set([...given, ...chosen.map((f) => f.file)])];
process.stdout.write(JSON.stringify({ 選び方: how, 読むファイル: files, 読まないファイル: found.map((f) => f.file).filter((f) => !files.includes(f)) }, null, 2) + '\n');
