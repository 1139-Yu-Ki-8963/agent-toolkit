#!/usr/bin/env node
// 目的: SKILL.md の先頭の phase 1 と最後の phase「最終出力の確認とユーザーへの完了の報告」の名前と step の見出しと、【】の行を持たない固定の step の本文の文が雛形の本文と一致するかと、phase の見出しの直後の「合格の条件:」の 1 行と、assets/合格の条件.md の phase ごとの章と行の形と固定の phase の文と、step 2-1「依頼を読み取る」([固定] のときは、依頼の文面を渡すスクリプトの行と「終了コード 0 →」の行)と聞き取りの step 2-2 の見出しと、作業の開始の宣言を出す step を確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、同じフォルダの assets/合格の条件.md、雛形(このスクリプトのフォルダの 3 つ上の rules/skill-writing/skill-template/skill-template.md)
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
// 雛形の章「<name>」の、4 つの逆引用符のコードブロックの中の行を返す。
const tplBlock = (name) => {
  const a = tl.indexOf(`## ${name}`);
  const b = tl.indexOf('````markdown', a);
  const c = tl.indexOf('````', b + 1);
  return a === -1 || b === -1 || c === -1 ? null : tl.slice(b + 1, c);
};
const T = tplBlock('雛形の本文');
if (!T) {
  console.error(`雛形 ${tplPath} に「## 雛形の本文」の章のコードブロックがない。雛形を確かめてから実行してください。`);
  process.exit(2);
}
const TC = tplBlock('合格の条件の雛形') || [];
// 対象の行から、コードブロックの中の行を空にした写しを作り、見出しを見分ける。
const fenceOut = (lines) => { let fe = ''; return lines.map((s) => { if (!fe && /^`{3,}/.test(s)) { fe = s.match(/^`+/)[0]; return ''; } if (fe) { if (s === fe) fe = ''; return ''; } return s; }); };
const S = split(text);
const H = fenceOut(S);
let n = 0;
const row = (line, want, what, file = F) => { console.log(`| 雛形の本文 | ${want} | ${file}:${line} | ${what} |`); n++; };

// 見出しの行の範囲(見出しから、同じか上の段の次の見出しの手前まで)を返す。
const block = (lines, i) => {
  const lv = lines[i].match(/^#+/)[0].length;
  let j = i + 1;
  while (j < lines.length && !(new RegExp(`^#{1,${lv}} `).test(lines[j]))) j++;
  return lines.slice(i + 1, j);
};
// 雛形の step の本文の空でない行。次の見出しの条件を示す末尾の【】の行は、その step の本文でないので外す。
// 本文の中に【】の行を持つ step は、スキルごとに行が変わるので null を返す。
const tplSteps = (lines, i) => {
  const sub = block(lines, i).filter((l) => l.trim() !== '');
  while (sub.length && sub.at(-1).startsWith('【')) sub.pop();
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

// 雛形の固定の step(phase 1 の step と、最後の phase の step)を、見出しの文と本文の行で比べる。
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
  const got = block(H, at).filter((l) => l.trim() !== '');
  for (let x = 0; x < Math.max(wantLines.length, got.length); x++) {
    const w = (wantLines[x] || '').replace(/<最後の phase の番号>/g, N);
    if (x < got.length && x < wantLines.length && same(w, got[x])) continue;
    const line = x < got.length ? H.indexOf(got[x], at + 1) + 1 : at + 1;
    row(line, w || '(行なし)', x < got.length ? `step ${num} の本文の「${got[x]}」が雛形の行と違う` : `step ${num} の本文に雛形の行がない`);
    break;
  }
}

// phase は、見出しの直後に「合格の条件: `assets/合格の条件.md` の章「phase <番号>」」の 1 行だけを持つ(規約集 skill-template-rule の規則「phase が見出しの下に持つ行と、合格の条件の置き場」)。
const FIELD = '規約集 skill-template-rule の規則「phase が見出しの下に持つ行と、合格の条件の置き場」';
for (const [s, i] of phases) {
  const p = s.split(' ')[2];
  const body = [];
  for (let j = i + 1; j < H.length && !/^#{1,3} /.test(H[j]); j++) if (S[j].trim() !== '') body.push(S[j]);
  const want = `合格の条件: \`assets/合格の条件.md\` の章「phase ${p}」`;
  if (body.length !== 1 || body[0] !== want) row(i + 1, FIELD, `「${s}」の直後の行が、「${want}」の 1 行だけでない`);
}
// assets/合格の条件.md は、phase ごとに「## phase <番号>」の章を持ち、章の行は「- <見るもの>が、<状態>。」の形とする。固定の phase の章は、雛形の「合格の条件の雛形」の文を持つ。
const COND = path.join(path.dirname(F), 'assets', '合格の条件.md');
if (!fs.existsSync(COND)) row(1, FIELD, 'assets/合格の条件.md がない', COND);
else {
  const C = fenceOut(split(fs.readFileSync(COND, 'utf8')));
  const chapters = {};
  C.forEach((s, i) => { const m = s.match(/^## phase ([0-9]+)$/); if (m) chapters[m[1]] = i; });
  for (const [s, i] of phases) { const p = s.split(' ')[2]; if (!(p in chapters)) row(1, FIELD, `「## phase ${p}」の章がない(SKILL.md:${i + 1} の phase)`, COND); }
  for (const [p, i] of Object.entries(chapters)) {
    const lines = block(C, i).map((s, k) => ({ s, l: i + 2 + k })).filter((x) => x.s.trim() !== '');
    for (const x of lines) if (!/^- .+が、.+。$/.test(x.s)) row(x.l, FIELD, `合格の条件の行「${x.s}」が、「- <見るもの>が、<数か有無か一致の状態>。」の形でない`, COND);
    // 固定の phase(phase 1 と最後の phase)の章は、雛形の【】の行を持たない文を持つ。中止の step の番号の並びは、省ける部分によって変わるので、文の形だけを比べる。
    const key = p === '1' ? '1' : p === N ? '<最後の phase の番号>' : null;
    if (!key) continue;
    const ti = TC.indexOf(`## phase ${key}`);
    if (ti === -1) continue;
    const tb = block(TC, ti);
    tb.forEach((w, k) => {
      if (!w.startsWith('- ') || (k > 0 && tb[k - 1].startsWith('【'))) return;
      const want = w.replace(/<最後の phase の番号>/g, N);
      const ok = want.startsWith('- 中止で終わるときは、') ? lines.some((x) => /^- 中止で終わるときは、中止の表示の step の番号が、.+である。$/.test(x.s)) : lines.some((x) => x.s === want);
      if (!ok) row(i + 1, `雛形 skill-template の章「合格の条件の雛形」の「${want}」`, `「## phase ${p}」の章に、雛形の行がない`, COND);
    });
  }
}

// phase 2 の step 2-1 は「依頼を読み取る [AI]」か「依頼を読み取る [固定]」とし、聞き取りの step は step 2-2 とする。[固定] の step は、依頼の文面を渡してスクリプトを実行する行と、「終了コード 0 →」で始まる行を持つ。作業の開始の宣言は、聞き取りの step があればその step で出す。なければ、phase 2 に step「入力を確定する」があればその step で、どちらもなければ step「依頼を読み取る」で出す。
const READ = '### step 2-1 依頼を読み取る [AI] か [固定]';
const ASK = '依頼から読み取れなかった開始時の入力をユーザーに聞く';
if (phases.length > 2) {
  const s21 = H.findIndex((s) => s.startsWith('### step 2-1 '));
  const read = s21 === -1 ? null : H[s21].match(/^### step 2-1 依頼を読み取る \[(AI|固定)\]$/);
  if (!read) row((s21 === -1 ? phases[1][1] : s21) + 1, READ, s21 === -1 ? 'step 2-1 がない' : `「${H[s21]}」がある`);
  // 本文は、コードブロックの中の行も見るので、空にしていない行 S から取る。
  else if (read[1] === '固定') {
    const body21 = block(H, s21).map((_, k) => S[s21 + 1 + k]);
    if (!body21.some((l) => /\bnode .*"<依頼の文面>"/.test(l))) row(s21 + 1, 'node でスクリプトを実行し、引数に「"<依頼の文面>"」を持つ行', '[固定] の step 2-1 の本文に、依頼の文面を渡してスクリプトを実行する行がない');
    if (!body21.some((l) => l.startsWith('終了コード 0 →'))) row(s21 + 1, '「終了コード 0 →」で始まる行', '[固定] の step 2-1 の本文に、「終了コード 0 →」で始まる行がない');
  }
  const ask = H.findIndex((s) => /^### step [0-9]+-[0-9]+ /.test(s) && s.includes(` ${ASK}`));
  if (ask !== -1 && !new RegExp(`^### step 2-2 ${ASK} \\[(AI|固定)\\]$`).test(H[ask])) row(ask + 1, `### step 2-2 ${ASK} [AI] か [固定]`, `「${H[ask]}」がある`);
  const DECL = '作業の開始をユーザーに伝える宣言を出す → step';
  // 開始時の入力を後の step で確定するスキルは、step「依頼を読み取る」では宣言に書く値がないため
  const fix = H.findIndex((s) => /^### step 2-[0-9]+ 入力を確定する \[(AI|固定)\]$/.test(s));
  const want = ask !== -1 ? ask : fix !== -1 ? fix : s21;
  const declAt = H.findIndex((s) => s.includes(DECL));
  if (declAt === -1) row(phases[1][1] + 1, '規約集 skill-template-rule の規則「チャットへの表示の書式に値を入れる表示」', `作業の開始をユーザーに伝える宣言を出す行(「${DECL} <番号>。」)がない`);
  else if (want !== -1) {
    let st = declAt;
    while (st >= 0 && !/^### step /.test(H[st])) st--;
    if (st !== want) row(declAt + 1, '規約集 skill-template-rule の規則「チャットへの表示の書式に値を入れる表示」', `作業の開始の宣言が、step「${ask !== -1 ? ASK : fix !== -1 ? '入力を確定する' : '依頼を読み取る'}」でない step にある`);
  }
}
process.exit(n ? 1 : 0);
