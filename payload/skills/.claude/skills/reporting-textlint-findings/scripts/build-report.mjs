#!/usr/bin/env node
// 目的: AI が決めた報告の中身の JSON を、assets/report-template.html の差し込み位置に埋めて、textlint の指摘レポートの HTML を書く。
// 引数: "<報告の中身の JSON のパス>" "<レポートの HTML の出力のパス>"
// 読むもの: <報告の中身の JSON のパス>、assets/report-template.html
// 書くもの: <レポートの HTML の出力のパス>(親のフォルダがなければ作る)
// 終了コード: 0 は書いた。1 は JSON の中身が足りないか形が違う。2 は引数の誤りか、JSON を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [jsonPath, outPath] = process.argv.slice(2);
if (!jsonPath || !outPath) {
  console.error('引数が足りない。node scripts/build-report.mjs "<報告の中身の JSON のパス>" "<レポートの HTML の出力のパス>" の形で実行してください。');
  process.exit(2);
}
let data;
try {
  data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
} catch (e) {
  console.error(`${jsonPath} を JSON として読めない(${e.message})。JSON の形を直して実行してください。`);
  process.exit(2);
}

const problems = [];
const need = (cond, msg) => { if (!cond) problems.push(msg); };
const isStr = (v) => typeof v === 'string' && v !== '';
need(isStr(data.title), 'title(文字列)がない');
need(isStr(data.meta), 'meta(文字列)がない');
need(Array.isArray(data.counts), 'counts(配列)がない');
need(Array.isArray(data.files), 'files(配列)がない');
need(Array.isArray(data.groups), 'groups(配列)がない');
if (problems.length === 0) {
  data.counts.forEach((c, i) => need(isStr(c.label) && Number.isInteger(c.count), `counts[${i}] は label(文字列)と count(整数)を持つ`));
  data.files.forEach((f, i) => {
    need(isStr(f.name) && Array.isArray(f.findings), `files[${i}] は name(文字列)と findings(配列)を持つ`);
    (f.findings || []).forEach((s, j) => {
      const at = `files[${i}].findings[${j}]`;
      need(Number.isInteger(s.line) && typeof s.before === 'string' && isStr(s.mark) && typeof s.after === 'string', `${at} は line(整数)、before(文字列)、mark(文字列)、after(文字列)を持つ`);
      need(Array.isArray(s.reasons) && s.reasons.length > 0, `${at} は reasons(1 件以上の配列)を持つ`);
      (s.reasons || []).forEach((r, k) => need(isStr(r.label) && isStr(r.text), `${at}.reasons[${k}] は label と text(文字列)を持つ`));
    });
  });
  data.groups.forEach((g, i) => {
    need(isStr(g.title) && Array.isArray(g.rules), `groups[${i}] は title(文字列)と rules(配列)を持つ`);
    (g.rules || []).forEach((r, k) => {
      need(isStr(r.no) && isStr(r.id) && isStr(r.what) && isStr(r.cfg) && ['hit', 'ok', 'off'].includes(r.state) && Number.isInteger(r.count),
        `groups[${i}].rules[${k}] は no、id、what、cfg(文字列)、state(hit か ok か off)、count(整数)を持つ`);
    });
  });
}
if (problems.length > 0) {
  console.error(`${jsonPath} の中身が足りないか形が違う。次を直して実行してください。\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

// 差し込む値の中の `<` `>` `&` が、HTML の要素や実体参照として読まれないように、文字の代わりの表記へ置き換える。
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const spot = (s) => `<div class="spot"><div class="loc">${s.line} 行</div><div>
<div class="text">${esc(s.before)}<mark>${esc(s.mark)}</mark>${esc(s.after)}</div>
<div class="why">${s.reasons.map((r) => `<div><span class="tag">指摘</span><b>${esc(r.label)}</b><br>${esc(r.text)}</div>`).join('')}</div>
</div></div>`;
const ruleRow = (r) => {
  const n = r.state === 'hit' ? `<div class="n hit">${r.count}</div>` : r.state === 'ok' ? '<div class="n">なし</div>' : '<div class="n">—</div>';
  return `<div class="rules row${r.state === 'off' ? ' off' : ''}"><div class="dot ${r.state}"></div><div class="no">${esc(r.no)}</div><div class="id">${esc(r.id)}</div><div class="what">${esc(r.what)}</div><div class="cfg">${esc(r.cfg)}</div>${n}</div>`;
};

const allRules = data.groups.flatMap((g) => g.rules);
const countOf = (state) => allRules.filter((r) => r.state === state).length;
const findingsCount = data.files.reduce((sum, f) => sum + f.findings.length, 0);
const values = {
  TITLE: esc(data.title),
  META: esc(data.meta),
  FINDINGS_COUNT: String(findingsCount),
  RULES_SUMMARY: `${allRules.length} のうち ${countOf('hit')} に指摘`,
  FINDINGS_COUNTS: data.counts.map((c) => `<span>${esc(c.label)} <b>${c.count}</b></span>`).join(''),
  FINDINGS: data.files.map((f) => `<h2>${esc(f.name)}</h2>\n${f.findings.map(spot).join('\n')}`).join('\n'),
  RULES_HIT: String(countOf('hit')),
  RULES_OK: String(countOf('ok')),
  RULES_OFF: String(countOf('off')),
  RULES: data.groups.map((g) => `<h2>${esc(g.title)}　${g.rules.length}</h2>\n${g.rules.map(ruleRow).join('\n')}`).join('\n'),
};

const templatePath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'report-template.html');
// 差し込む値の中の `{{` を、あとから置き換えないように、1 回の置き換えで全部の位置を埋める。
const html = fs.readFileSync(templatePath, 'utf8').replace(/\{\{([A-Z_]+)\}\}/g, (all, key) => (key in values ? values[key] : all));
const left = html.match(/\{\{[A-Z_]+\}\}/g);
if (left) {
  console.error(`雛形の差し込み位置 ${[...new Set(left)].join('、')} に値がない。scripts/build-report.mjs の values に追加してください。`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, html);
console.log(`${outPath} を書いた(指摘 ${findingsCount} か所、規則 ${allRules.length} 件)`);
