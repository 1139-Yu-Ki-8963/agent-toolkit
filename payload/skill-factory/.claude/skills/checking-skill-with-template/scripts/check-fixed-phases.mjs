#!/usr/bin/env node
// 目的: SKILL.md の先頭の phase 1 と最後の phase「最終出力の確認とユーザーへの完了の報告」の名前と step の見出しと、【】の行を持たない固定の step の手順の文が雛形の本文と一致するかと、phase の見出しの直後の 3 つの欄と、step 2-1「依頼を読み取る」と聞き取りの step 2-2 の名前と、作業の開始の宣言を出す step を確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、雛形(このスクリプトのフォルダの 3 つ上の rules/skill-writing/skill-template/skill-template.md)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、SKILL.md か雛形を読めないか、雛形に雛形の本文がない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const F = process.argv[2];
let text;
try {
  if (process.argv.length !== 3) throw new Error();
  text = fs.readFileSync(F, 'utf8');
} catch {
  console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-fixed-phases.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
  process.exit(2);
}
// 雛形は、このスキルのフォルダの 2 つ上(スキルを並べて置くフォルダの親)の rules/ の下にある。
// スキルのフォルダがシンボリックリンクのときに備え、リンクのままのパスと実体のパスの両方で探す。
const self = fileURLToPath(import.meta.url);
const TPL = path.join('rules', 'skill-writing', 'skill-template', 'skill-template.md');
const tplPath = [path.dirname(self), path.dirname(fs.realpathSync(self))].map((d) => path.join(d, '..', '..', '..', TPL)).find((p) => fs.existsSync(p));
if (!tplPath) {
  console.error('雛形 rules/skill-writing/skill-template/skill-template.md が、このスキルのフォルダの 2 つ上にない。このスキルを規約の一式と同じ .claude/ の下の skills/ に置いてから実行してください。');
  process.exit(2);
}
const split = (x) => x.replace(/\r\n/g, '\n').split('\n');
const tl = split(fs.readFileSync(tplPath, 'utf8'));
const a = tl.indexOf('## 雛形の本文');
const b = tl.indexOf('````markdown', a);
const c = tl.indexOf('````', b + 1);
if (a === -1 || b === -1 || c === -1) {
  console.error(`雛形 ${tplPath} に「## 雛形の本文」の章のコードブロックがない。雛形を確かめてから実行してください。`);
  process.exit(2);
}
const T = tl.slice(b + 1, c);
// 対象の行から、コードブロックの中の行を空にした写しを作り、見出しを見分ける。
const S = split(text);
let fe = '';
const H = S.map((s) => {
  if (!fe && /^`{3,}/.test(s)) { fe = s.match(/^`+/)[0]; return ''; }
  if (fe) { if (s === fe) fe = ''; return ''; }
  return s;
});
let n = 0;
const row = (line, want, what) => { console.log(`| 雛形の本文 | ${want} | ${F}:${line} | ${what} |`); n++; };

// 見出しの行の範囲(見出しから、同じか上の段の次の見出しの手前まで)を返す。
const block = (lines, i) => {
  const lv = lines[i].match(/^#+/)[0].length;
  let j = i + 1;
  while (j < lines.length && !(new RegExp(`^#{1,${lv}} `).test(lines[j]))) j++;
  return lines.slice(i + 1, j);
};
// 雛形の「#### 手順」の下の空でない行。【】の行を持つ手順は、スキルごとに行が変わるので null を返す。
const tplSteps = (lines, i) => {
  const body = block(lines, i);
  const k = body.indexOf('#### 手順');
  if (k === -1) return null;
  const sub = block(body, k).filter((l) => l.trim() !== '');
  return sub.some((l) => l.startsWith('【')) ? null : sub;
};
// 雛形の行の山かっこを任意の文字列とみなして、一字一句で比べる。
const same = (want, got) => new RegExp('^' + want.split(/<[^<>]+>/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+') + '$').test(got);

const phases = H.map((s, i) => [s, i]).filter(([s]) => /^## phase [0-9]+ /.test(s));
if (!phases.length) { row(1, '## phase 1 <名前>', 'phase の見出しがない'); process.exit(1); }
const last = phases.at(-1);
const N = last[0].split(' ')[2];

// 前提ツールの章が「なし」なら、phase 1 は「全スキル共通の決まりの読み込み」で、step 1-1 だけを持つ。
const pre = H.findIndex((s) => s === '## 前提ツール');
const noTools = pre !== -1 && (block(H, pre).find((l) => l.trim() !== '') || '').trim() === 'なし';
const P1 = noTools ? '## phase 1 全スキル共通の決まりの読み込み' : '## phase 1 全スキル共通の決まりの読み込みと前提ツールの準備';
if (phases[0][0] !== P1) row(phases[0][1] + 1, P1, `「${phases[0][0]}」がある`);
const LASTP = `## phase ${N} 最終出力の確認とユーザーへの完了の報告`;
if (last[0] !== LASTP) row(last[1] + 1, LASTP, `「${last[0]}」がある`);

// 雛形の固定の step(phase 1 の step と、最後の phase の step)を、見出しの文と手順の行で比べる。
const tplHeads = T.map((s, i) => [s, i]).filter(([s]) => /^### step (1-[0-9]+|<最後の phase の番号>-[0-9]+) /.test(s));
for (const [th, ti] of tplHeads) {
  const want = th.replace(/<最後の phase の番号>/g, N);
  const num = want.split(' ')[2];
  if (noTools && /^1-[2-9]/.test(num)) {
    const extra = H.findIndex((s) => s.startsWith(`### step ${num} `));
    if (extra !== -1) row(extra + 1, '前提ツールがないスキルの phase 1 は step 1-1 だけ', `「${H[extra]}」がある`);
    continue;
  }
  const at = H.findIndex((s) => s.startsWith(`### step ${num} `));
  if (at === -1) { row(phases[0][1] + 1, want, '見出しがない'); continue; }
  if (H[at] !== want) row(at + 1, want, `「${H[at]}」がある`);
  const wantLines = tplSteps(T, ti);
  if (!wantLines) continue;
  const body = block(H, at);
  const k = body.indexOf('#### 手順');
  const got = k === -1 ? [] : block(body, k).filter((l) => l.trim() !== '');
  const offset = at + 1 + k + 1;
  for (let x = 0; x < Math.max(wantLines.length, got.length); x++) {
    const w = (wantLines[x] || '').replace(/<最後の phase の番号>/g, N);
    if (x < got.length && x < wantLines.length && same(w, got[x])) continue;
    const line = x < got.length ? H.indexOf(got[x], offset) + 1 : at + 1;
    row(line, w || '(行なし)', x < got.length ? `step ${num} の手順の「${got[x]}」が雛形の行と違う` : `step ${num} の手順に雛形の行がない`);
    break;
  }
}

// phase は、見出しの直後に「- phase の入力:」「- phase の出力:」「- 合格の条件:」の 3 つの欄をこの順に持ち、合格の条件の下に入れ子の行を 1 つ以上持つ。
const FIELD = '規約集 skill-template-rule の規則「phase が見出しの下に持つ欄と step の数」';
for (const [s, i] of phases) {
  const body = block(H, i).filter((l) => l.trim() !== '' && !l.startsWith('【'));
  const ok = body[0]?.startsWith('- phase の入力: ') && body[1]?.startsWith('- phase の出力: ') && body[2] === '- 合格の条件:' && /^ {2}- \S/.test(body[3] || '');
  if (!ok) row(i + 1, FIELD, `「${s}」の直後に、「- phase の入力:」「- phase の出力:」「- 合格の条件:」と、入れ子の合格の条件の行がない`);
}
// phase 2 の step 2-1 は「依頼を読み取る」とし、聞き取りの step は step 2-2 とする。作業の開始の宣言は、聞き取りの step があればその step で、なければ step「依頼を読み取る」で出す。
const P2 = '規約集 skill-template-rule の規則「先頭と最後に置く固定の phase」';
const READ = '依頼を読み取る';
const ASK = '依頼から読み取れなかった開始時の入力をユーザーに聞く';
if (phases.length > 2) {
  const s21 = H.findIndex((s) => s.startsWith('### step 2-1 '));
  if (s21 === -1 || H[s21] !== `### step 2-1 ${READ}`) row((s21 === -1 ? phases[1][1] : s21) + 1, `### step 2-1 ${READ}`, s21 === -1 ? 'step 2-1 がない' : `「${H[s21]}」がある`);
  const ask = H.findIndex((s) => /^### step [0-9]+-[0-9]+ /.test(s) && s.endsWith(` ${ASK}`));
  if (ask !== -1 && !H[ask].startsWith('### step 2-2 ')) row(ask + 1, `### step 2-2 ${ASK}`, `「${H[ask]}」がある`);
  const DECL = '作業の開始をユーザーに伝える宣言を出したら終わる。';
  const want = ask !== -1 ? ask : s21;
  const declAt = H.findIndex((s) => s.includes(DECL));
  if (declAt === -1) row(phases[1][1] + 1, '規約集 skill-template-rule の規則「チャットへの表示の書式に値を入れる表示」', '作業の開始をユーザーに伝える宣言を出す段落がない');
  else if (want !== -1) {
    let st = declAt;
    while (st >= 0 && !/^### step /.test(H[st])) st--;
    if (st !== want) row(declAt + 1, '規約集 skill-template-rule の規則「チャットへの表示の書式に値を入れる表示」', `作業の開始の宣言が、step「${ask !== -1 ? ASK : READ}」でない step にある`);
  }
}
process.exit(n ? 1 : 0);
