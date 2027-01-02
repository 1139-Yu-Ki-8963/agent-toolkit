#!/usr/bin/env node
// 目的: 実行のフォルダ(このスクリプトを実行した今のフォルダ)を求め、規約の一式のフォルダの下の全階層から規約の一式の 4 ファイルを名前で探し、実行のフォルダの rules/rule-writing/rule-writing-rule.md か .claude/rules/rule-writing/rule-writing-rule.md があるかを確かめ、スキルのフォルダの直下のスキルごとに SKILL.md と references/ の下のファイルの一覧を作って、入力の一覧に書く
// 引数: "<一時フォルダのパス>" "<規約の一式のフォルダ>" "<スキルのフォルダ>"(相対パスは、実行のフォルダから始める)
// 読むもの: <規約の一式のフォルダ> の下の全階層のファイルの名前、<実行のフォルダ>/rules/rule-writing/rule-writing-rule.md か .claude/rules/rule-writing/rule-writing-rule.md の有無、<スキルのフォルダ> の直下のフォルダの SKILL.md と references/ の下のファイルの名前
// 書くもの: <一時フォルダのパス>/入力の一覧.json({"実行のフォルダ", "規約の一式のパス": {"規約集", "雛形の規約集", "雛形", "完成例"}, "規約集 rule-writing-rule のパス", "スキルの一式のファイルの一覧": [{"スキルのフォルダ", "ファイル": [パス]}]})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。1 は中止(4 ファイルのどれかがないか 2 件以上ある、rule-writing-rule.md がない、スキルが 0 件)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const NAMES = {
  規約集: 'skill-writing-rule.md',
  雛形の規約集: 'skill-template-rule.md',
  雛形: 'skill-template.md',
  完成例: 'skill-completed-example.md',
};

const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(1);
};

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

// 規約の一式のフォルダの下の全階層のファイルを、パスの一覧にする(シンボリックリンクの先のフォルダもたどる)
function walk(dir, seen = new Set()) {
  let real;
  try { real = fs.realpathSync(dir); } catch { return []; }
  if (seen.has(real)) return [];
  seen.add(real);
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (isDir(p)) out.push(...walk(p, seen));
    else if (isFile(p)) out.push(p);
  }
  return out;
}

// references/ の下の全階層のファイルを、名前が . で始まるファイルとフォルダを除いて集める
function walkRefs(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const p = path.join(dir, name);
    if (isDir(p)) out.push(...walkRefs(p));
    else if (isFile(p)) out.push(p);
  }
  return out;
}

const [tmp, ruleDir, skillDir] = process.argv.slice(2);
if (!tmp || !ruleDir || !skillDir) {
  console.error('引数の数が違う。node scripts/find-rule-set.mjs "<一時フォルダのパス>" "<規約の一式のフォルダ>" "<スキルのフォルダ>" の形で実行してください。');
  process.exit(2);
}

const cwd = process.cwd().split(path.sep).join('/');
const files = isDir(ruleDir) ? walk(ruleDir) : [];
const found = {};
const missing = [];
const dup = [];
for (const [key, name] of Object.entries(NAMES)) {
  const hits = files.filter((f) => path.basename(f) === name);
  if (hits.length === 0) missing.push(name);
  else if (hits.length > 1) dup.push(name);
  else found[key] = hits[0].split(path.sep).join('/');
}
if (missing.length > 0 || dup.length > 0) {
  const parts = [];
  if (missing.length > 0) parts.push(`${missing.join('、')} が見つからない。`);
  if (dup.length > 0) parts.push(`${dup.join('、')} が 2 件以上ある。`);
  stop(parts.join(''), '規約の一式のフォルダの下を名前ごとに 1 件にしてから、もう一度実行する。');
}

// rules/ の直下に置くフォルダと、.claude/rules/ の下に置くプロジェクトの、両方の置き方で探す
const RULE = 'rules/rule-writing/rule-writing-rule.md';
const writingRule = [`${cwd}/${RULE}`, `${cwd}/.claude/${RULE}`].find(isFile);
if (!writingRule) stop(`${cwd} に、.claude/${RULE} か ${RULE} が見つからない。`, `\`${RULE}\` か \`.claude/${RULE}\` を持つフォルダに移動してから、もう一度実行する。`);

const skills = [];
if (isDir(skillDir)) {
  for (const name of fs.readdirSync(skillDir).sort()) {
    if (name.startsWith('.')) continue;
    const dir = path.join(skillDir, name);
    if (!isDir(dir) || !isFile(path.join(dir, 'SKILL.md'))) continue;
    const list = [path.join(dir, 'SKILL.md')];
    if (isDir(path.join(dir, 'references'))) list.push(...walkRefs(path.join(dir, 'references')));
    skills.push({ スキルのフォルダ: dir.split(path.sep).join('/'), ファイル: list.map((f) => f.split(path.sep).join('/')) });
  }
}
if (skills.length === 0) stop(`${skillDir} にスキルがない。`, 'スキルの置き場を確かめてから、もう一度実行する。');

const result = {
  実行のフォルダ: cwd,
  規約の一式のパス: found,
  '規約集 rule-writing-rule のパス': writingRule,
  スキルの一式のファイルの一覧: skills,
};
fs.writeFileSync(path.join(tmp, '入力の一覧.json'), JSON.stringify(result, null, 2) + '\n');
console.log(`入力の一覧を書いた: 規約の一式 4 ファイル、スキル ${skills.length} 本、ファイル ${skills.reduce((n, s) => n + s.ファイル.length, 0)} 本`);
