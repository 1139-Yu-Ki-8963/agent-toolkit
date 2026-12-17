#!/usr/bin/env node
// 目的: コピーしたskillと元のskillの差分と、直しのプロンプトの確かめと表示を持つ部品
// 引数: なし
// 読むもの: 呼んだスクリプトが渡すパスのファイル
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copiedDir, latestStatus, listFiles } from './plan.mjs';

const skipped = (rel) => rel === 'tests' || rel === '.tools' || rel.endsWith('.DS_Store');

// 行の共通の並びを使って、違う行のまとまりを前の文と後の文の組にする
export function hunks(before, after) {
  const a = before.split('\n');
  const b = after.split('\n');
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const result = [];
  let current = null;
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      current = null;
      i++;
      j++;
      continue;
    }
    if (!current) result.push((current = { 行: i, 前: [], 後: [] }));
    if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) current.前.push(a[i++]);
    else current.後.push(b[j++]);
  }
  return result.map((h) => ({ 行: h.行, 前: h.前.join('\n'), 後: h.後.join('\n') }));
}

// 違う行の前にある、最も近い見出し
function position(lines, at) {
  // 「#」で始まる見出しの行を、下から上へ探す
  for (let i = Math.min(at, lines.length) - 1; i >= 0; i--) if (/^#{1,6} /.test(lines[i])) return '見出し「' + lines[i].replace(/^#+ /, '') + '」の下';
  return 'ファイルの先頭';
}

// そのskillを持つすべての段階が合格し、差分があるskillの直しを、番号を付けて返す
export function diffSkills(plan, state) {
  const status = latestStatus(plan, state);
  const result = [];
  for (const skill of plan.skills) {
    const stages = status.filter((s) => s.skill.includes(skill.名前));
    if (stages.length === 0 || stages.some((s) => s.合否 !== '合格')) continue;
    const copy = copiedDir(plan, skill.名前);
    // 差分の番号が実行ごとに変わらないように、ファイルを並べる
    const names = [...new Set([...listFiles(skill.元の置き場, skipped), ...listFiles(copy, skipped)])].sort();
    const read = (dir, rel) => (fs.existsSync(path.join(dir, rel)) ? fs.readFileSync(path.join(dir, rel), 'utf8') : '');
    for (const rel of names) {
      const before = read(skill.元の置き場, rel);
      for (const h of hunks(before, read(copy, rel))) result.push({ 番号: result.length + 1, skill: skill.名前, ファイル: rel, 位置: position(before.split('\n'), h.行), 前の文: h.前, 後の文: h.後 });
    }
  }
  return result;
}

const projectWords = (plan) => [plan.題材, plan.検証用のフォルダ, plan.検証計画書のパス, os.homedir(), ...plan.skills.map((s) => s.元の置き場)];

// プロンプトに案件の情報とパスがないことを確かめる
export function forbidden(plan, text) {
  const names = [path.basename(plan.題材), path.basename(plan.検証用のフォルダ)].filter((n) => n.length >= 4);
  const found = [...projectWords(plan), ...plan.写さないパス, ...names].filter((w) => w && text.includes(w));
  // ホームのフォルダの記号から始まるパスと、2 段以上の絶対パス
  const absolute = text.match(/~\x2f[^\s]*|(?<![\w.\x3c>-])\x2f(?:[^\s\x2f「」()]+\x2f)+[^\s\x2f「」()]*/g) ?? [];
  return [...new Set([...found, ...absolute])];
}

export function checkPrompt(plan, diff, data) {
  if (!Array.isArray(data?.理由) || !Array.isArray(data?.決まりの直しの案)) return ['欄「理由」と「決まりの直しの案」は配列にする。直しがないときは {"理由": [], "決まりの直しの案": []} と書く。'];
  const problems = [];
  for (const h of diff) if (!data.理由.some((r) => r.番号 === h.番号 && String(r.理由 ?? '').trim())) problems.push('直し ' + h.番号 + ' の理由がない。');
  if (data.理由.some((r) => !diff.some((h) => h.番号 === r.番号))) problems.push('差分にない番号の理由がある。');
  const bad = forbidden(plan, [...data.理由.map((r) => r.理由), ...data.決まりの直しの案].map(String).join('\n'));
  if (bad.length > 0) problems.push('案件の情報かパスを含む語がある: ' + bad.join('、'));
  return problems;
}

export function promptText(plan, diff, data) {
  if (diff.length === 0 && data.決まりの直しの案.length === 0) return '';
  // 差分の文に残る案件のパスは、記号の値に置き換える
  const mask = (text) => projectWords(plan).filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, w) => t.split(w).join('<パス>'), String(text));
  const block = (text) => (String(text) === '' ? '(なし)' : '\x60\x60\x60\x60text\n' + mask(text) + '\n\x60\x60\x60\x60');
  const skills = [...new Set(diff.map((h) => h.skill))];
  return ['元のスキルを直すプロンプト', ...skills.flatMap((skill) => [
    '',
    'スキル ' + skill + ' を、次のとおりに直してください。ファイルのパスは、スキルのフォルダからの相対パスです。',
    ...diff.filter((h) => h.skill === skill).flatMap((h) => ['', '直し ' + h.番号 + ': ' + h.ファイル + '(' + h.位置 + ')', '理由: ' + data.理由.find((r) => r.番号 === h.番号).理由, '前の文:', block(h.前の文), '後の文:', block(h.後の文)]),
  ]), ...(data.決まりの直しの案.length ? ['', 'スキルを作る場所の決まりの直しの案:', ...data.決まりの直しの案.map((t) => '- ' + t)] : []), ''].join('\n');
}
