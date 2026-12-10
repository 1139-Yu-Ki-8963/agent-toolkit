// e2e フォルダの規約のリファレンスのテスト。3 つのスキル(setting-up-e2e-testing、testing-ui-with-worst-case-data、automating-e2e-test-execution)が同じ確かめを持つ。このスキルは CommonJS で書き写す。
// 確かめること: 3 つのスキルの references/e2eフォルダの規約.html が 1 字も違わない。リファレンスが外のファイルを読まない。SKILL.md が最初の step の前にリファレンスを読む決まりを持つ。このスキルの SKILL.md の節「e2e フォルダの置き場」の表のパスが、リファレンスの置き場の決まりに合う。
// 使い方: node --test scripts/tests/e2e-layout.test.js(終了コード 0 はすべて合格、1 は不合格あり)
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { dirname, join, basename } = require('node:path');

const skillDir = join(__dirname, '..', '..');
const skillName = basename(skillDir);
const skillsDir = dirname(skillDir);
const SKILLS = ['setting-up-e2e-testing', 'testing-ui-with-worst-case-data', 'automating-e2e-test-execution'];
const REF = join('references', 'e2eフォルダの規約.html');

// リファレンスの中のスクリプトが読む塊(置き場の決まり)を取り出す。
function readLayout(html) {
  const m = html.match(/<script type="application\/json" id="e2e-layout">([\s\S]*?)<\/script>/);
  assert.ok(m, 'リファレンスが id="e2e-layout" の JSON の塊を持たない');
  return JSON.parse(m[1]);
}

// 山かっこの置き換えを持つパスの形を、正規表現にする。<工程>、<画面>、<ID>、<番号> は / を含まない 1 つ以上の字、末尾の ** はその下のすべてに当たる。
function patternToRegExp(pattern) {
  let src = '';
  for (const part of pattern.split(/(<[^>]+>|\*\*)/)) {
    if (part === '**') src += '.*';
    else if (/^<[^>]+>$/.test(part)) src += '[^/]+';
    else src += part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${src}$`);
}

// SKILL.md の節「e2e フォルダの置き場」の表を、行ごとの { path, use } にする。
function readPlaceTable(md) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => /^##+ e2e フォルダの置き場\s*$/.test(l));
  assert.ok(start >= 0, `${skillName}/SKILL.md が節「e2e フォルダの置き場」を持たない`);
  const rows = [];
  let header = null;
  for (let i = start + 1; i < lines.length && !/^##+ /.test(lines[i]); i++) {
    const l = lines[i];
    if (!l.startsWith('|')) continue;
    const cells = l.slice(1, -1).split('|').map((c) => c.trim());
    if (!header) { header = cells; continue; }
    if (cells.every((c) => /^-+$/.test(c))) continue;
    const row = Object.fromEntries(header.map((h, k) => [h, cells[k] ?? '']));
    const paths = [...row['置き場'].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
    for (const path of paths) rows.push({ path, use: row['このスキルの扱い'] });
  }
  assert.ok(rows.length > 0, `${skillName}/SKILL.md の節「e2e フォルダの置き場」の表が行を持たない`);
  return rows;
}

test('3 つのスキルの e2eフォルダの規約.html が 1 字も違わない', () => {
  const mine = readFileSync(join(skillDir, REF));
  for (const other of SKILLS) {
    const p = join(skillsDir, other, REF);
    assert.ok(existsSync(p), `${other}/${REF} がない`);
    assert.ok(mine.equals(readFileSync(p)), `${skillName} と ${other} の ${REF} の中身が違う`);
  }
});

test('リファレンスは外のファイルを読まない', () => {
  const html = readFileSync(join(skillDir, REF), 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=/, 'script の src で外のファイルを読む');
  assert.doesNotMatch(html, /<link[^>]+href=/, 'link で外のファイルを読む');
  assert.doesNotMatch(html, /@import|url\(\s*['"]?(https?:|\/\/)/, 'CSS で外のファイルを読む');
});

test('SKILL.md が最初の step の前にリファレンスを読む決まりを持つ', () => {
  const md = readFileSync(join(skillDir, 'SKILL.md'), 'utf8');
  const phase1 = md.search(/^## phase 1 /m);
  const firstStep = md.search(/^### step 1-1 /m);
  assert.ok(phase1 > 0 && firstStep > phase1, 'phase 1 か step 1-1 の見出しがない');
  assert.ok(md.slice(phase1, firstStep).includes('`references/e2eフォルダの規約.html`'), 'phase 1 の見出しと step 1-1 の間に、references/e2eフォルダの規約.html を読む決まりがない');
});

test('置き場の表のパスが、リファレンスの置き場の決まりとこのスキルの責務に合う', () => {
  const layout = readLayout(readFileSync(join(skillDir, REF), 'utf8'));
  const places = layout.places.map((p) => ({ ...p, re: patternToRegExp(p.path) }));
  const rows = readPlaceTable(readFileSync(join(skillDir, 'SKILL.md'), 'utf8'));
  const errors = [];
  for (const { path, use } of rows) {
    const rel = path.replace(/^e2e\//, '');
    if (rel === path) { errors.push(`${path}: e2e/ で始まらない`); continue; }
    if (!rel.includes('/') && !layout.rootFiles.includes(rel)) { errors.push(`${path}: 直下に置けるのは ${layout.rootFiles.join('、')} だけ`); continue; }
    // 置き場の一覧の行のうち、パスに当たる行(** の行より、字が同じ行を先に選ぶ)。
    const hits = places.filter((p) => p.re.test(rel));
    const hit = hits.find((p) => p.path === rel) ?? hits.find((p) => !p.path.endsWith('**')) ?? hits[0];
    if (!hit) { errors.push(`${path}: リファレンスの置き場の一覧にない`); continue; }
    const allowed = (hit[skillName] ?? '').split('、').filter(Boolean);
    const verbs = use.split('、').map((v) => v.trim()).filter(Boolean);
    if (verbs.length === 0) errors.push(`${path}: このスキルの扱いが空`);
    for (const v of verbs) if (!allowed.includes(v)) errors.push(`${path}: 扱い「${v}」は、リファレンスの ${hit.path} の ${skillName} の扱い(${allowed.join('、') || 'なし'})にない`);
  }
  assert.deepEqual(errors, []);
});
