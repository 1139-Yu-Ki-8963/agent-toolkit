// shared/ の正本を、使う物.json のとおりに各スキルの scripts/shared/ へ書き出す。引数: <skills のフォルダ> [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [skills, mode] = process.argv.slice(2);
// 引数の順の誤りで、--check という名前のフォルダへ書き出して「違い 0」と出さないように、読めない引数は止める
const stop = (why) => { console.error(`理由: ${why}。使い方: node write-shared.mjs <skills のフォルダ> [--check]`); process.exit(2); };
if (!skills) stop('skills のフォルダの引数がない');
if (skills.startsWith('-')) stop(`1 つ目の引数「${skills}」が、フォルダでなくオプションの形`);
if (!fs.existsSync(skills) || !fs.statSync(skills).isDirectory()) stop(`フォルダ「${skills}」がない`);
if (mode !== undefined && mode !== '--check') stop(`2 つ目の引数「${mode}」を知らない`);
if (process.argv.length > 4) stop('引数が多い');
const { 組, スキル, 部品 = {} } = JSON.parse(fs.readFileSync(path.join(here, '使う物.json'), 'utf8'));
let n = 0, bad = 0;
for (const [skill, kinds] of Object.entries(スキル)) {
  const dir = path.join(skills, skill, 'scripts', 'shared');
  for (const f of new Set(kinds.flatMap((k) => 組[k]))) {
    const from = fs.readFileSync(path.join(here, f)); const to = path.join(dir, f); n++;
    if (mode === '--check') { if (!fs.existsSync(to) || !fs.readFileSync(to).equals(from)) { console.error(`違う: ${skill}/scripts/shared/${f}`); bad++; } continue; }
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, from);
  }
}
// 部品: shared/部品/ の正本を、使うスキルの scripts/ の同じ場所に書き出す(読む側のパスを変えないため)
for (const [f, list] of Object.entries(部品)) {
  const from = fs.readFileSync(path.join(here, '部品', f));
  for (const skill of list) {
    const to = path.join(skills, skill, 'scripts', f); n++;
    if (mode === '--check') { if (!fs.existsSync(to) || !fs.readFileSync(to).equals(from)) { console.error(`違う: ${skill}/scripts/${f}`); bad++; } continue; }
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, from);
  }
}
console.log(`${n} ファイル、違い ${bad}`);
process.exit(bad ? 1 : 0);
