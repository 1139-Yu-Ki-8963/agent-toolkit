#!/usr/bin/env node
// 目的: SKILL.md が、目的の行、章「## できないこと」の 2 行、章「## 使い方の例」の依頼の文の例の行、開始時の入力と最終出力の表か「なし」、ユーザーからの質問に回答する文、中止の語と、phase の章と assets/手順の進め方/流れ.md の中止の文と行き先の形、前提ツールの表か「なし」と、その表の列と値と、スキルごとのツールがあるときの scripts/check-tools.mjs の呼び出しを持つかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、同じフォルダの assets/guide/構成.md と assets/手順の進め方/流れ.md(あるときだけ)、使用するリファレンスの表で章が「なし(ファイル全体)」のリファレンス
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import fs from 'node:fs';

const F = process.argv[2];
let text;
try {
  if (process.argv.length !== 3) throw new Error();
  text = fs.readFileSync(F, 'utf8');
} catch {
  console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-required-lines.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
  process.exit(2);
}
let n = 0;
const RULE = '規約集 skill-writing-rule の規則「SKILL.md が持つ目的の行、できないことの章、使い方の例の章」';
const row = (line, what) => { console.log(`| SKILL.md の決まった行 | ${RULE} | ${F}:${line} | ${what} |`); n++; };

// コードブロックの中の行は、決まった行として数えない。
const all = text.replace(/\r\n/g, '\n').split('\n');
let fence = '';
const lines = all.map((s, i) => {
  if (!fence && /^`{3,}/.test(s)) { fence = s.match(/^`+/)[0]; return { s: '', i }; }
  if (fence) { if (s === fence) fence = ''; return { s: '', i }; }
  return { s, i };
});
const section = (h) => {
  const a = lines.findIndex((l) => l.s === h);
  if (a === -1) return null;
  const b = lines.findIndex((l, k) => k > a && /^#{1,3} /.test(l.s));
  return lines.slice(a + 1, b === -1 ? lines.length : b);
};

if (!lines.some((l) => /^(- )?目的:/.test(l.s))) row(1, '「目的:」か「- 目的:」で始まる行がない');

const cant = section('## できないこと');
const cantAt = cant ? lines.findIndex((l) => l.s === '## できないこと') + 1 : 1;
for (const label of ['- 扱わない依頼:', '- 扱えない入力:']) {
  const hit = cant && cant.find((l) => l.s.startsWith(label));
  if (!hit) { row(cantAt, `章「## できないこと」に「${label}」の行がない`); continue; }
  // かぎ括弧とバッククォートの中は、書き方の形を引いた文なので、山かっこの欄として数えない。
  const v = hit.s.slice(label.length).trim().replace(/「[^」]*」|`[^`]*`/g, "「」");
  if (!v || /<[^<>]+>/.test(v) || /TODO|未定|あとで書く/.test(v)) row(hit.i + 1, `「${label}」の値が、文か「なし」でない(空、山かっこの欄、TODO、未定、あとで書く のどれかを持つ)`);
}

// 章「## 使い方の例」は、「依頼の文の例:」で始まる行を 1 つ以上持つ。最終出力ごとの例の行は求めない(2026-12-11 の決定)。
const ex = section('## 使い方の例');
const exAt = ex ? lines.findIndex((l) => l.s === '## 使い方の例') + 1 : 1;
if (!ex || !ex.some((l) => l.s.startsWith('依頼の文の例:'))) row(exAt, '章「## 使い方の例」に「依頼の文の例:」で始まる行がない');

// 見出し「開始時の入力」「最終出力」の下は、表か「なし」の 1 行とする(規約集 skill-writing-rule の規則「スキルが受け取るものと出すものの書き方」)。
const other = (rule, line, what, file = F) => { console.log(`| SKILL.md の決まった行 | 規約集 ${rule} | ${file}:${line} | ${what} |`); n++; };
const firstLine = (h) => {
  const a = lines.findIndex((l) => l.s === h);
  if (a === -1) return null;
  const k = lines.findIndex((l, x) => x > a && l.s.trim() !== '');
  return k === -1 ? { s: '', i: a } : lines[k];
};
for (const h of ['### 開始時の入力', '### 最終出力']) {
  const f = firstLine(h);
  if (f && !f.s.startsWith('|') && f.s.trim() !== 'なし') other('skill-writing-rule の規則「スキルが受け取るものと出すものの書き方」', f.i + 1, `見出し「${h}」の下に、表か「なし」の 1 行がない`);
}

// 文「実行の途中のどの時点でも、ユーザーからの質問に回答する。」は、SKILL.md か、ファイル全体を読むリファレンスにある。
// 使用するリファレンスの表は、SKILL.md か assets/guide/構成.md の一方にあるので、両方の表の行を読む。
const ASK = '実行の途中のどの時点でも、ユーザーからの質問に回答する。';
const dir = F.replace(/[^/\\]+$/, '');
const readIf = (rel) => { try { return fs.readFileSync(dir + rel, 'utf8').replace(/\r\n/g, '\n'); } catch { return null; } };
const layout = readIf('assets/guide/構成.md');
const flow = readIf('assets/手順の進め方/流れ.md');
const tableLines = [...all, ...(layout ? layout.split('\n') : [])];
const whole = tableLines.filter((l) => /^\|.*\|\s*なし\(ファイル全体\)\s*\|/.test(l)).map((l) => (l.match(/`(references\/[^`]+)`/) || [])[1]).filter(Boolean);
const hasAsk = text.includes(ASK) || whole.some((rel) => (readIf(rel) || '').includes(ASK));
if (!hasAsk) other('skill-writing-rule の規則「ユーザーからの質問に回答する文」', 1, `SKILL.md とファイル全体を読むリファレンスが、文「${ASK}」を持たない`);

// 中止の文と行き先の形(規約集 skill-template-rule の規則「中止の文の形」と規則「step の中に置く中止」)。
// SKILL.md は、phase の章の、表とコードブロックの外の行だけを見る(全体像の決まりの文は、中止の文でない)。
// - 「中止する。」の文は、同じ行の後ろに「理由: 」と「ユーザーが次にすること: 」を持つ。
// - [ユーザー確認] の中止の選択肢(「- 」で始まり「→ 中止」を持つ行)は、同じ行に「理由: 」と「ユーザーが次にすること: 」を持つ。
// - ほかの「→ 中止」は、SKILL.md では「→ 中止(理由と次にすることは、スクリプトが標準エラーに出す)」、流れ.md では括弧を持たない「→ 中止」とする。
const STOP = 'skill-template-rule の規則「中止の文の形」';
const DEST = 'skill-template-rule の規則「step の中に置く中止」';
const SCRIPT_STOP = '→ 中止(理由と次にすることは、スクリプトが標準エラーに出す)';
const hasReason = (s) => s.includes('理由: ') && s.includes('ユーザーが次にすること: ');
let inPhase = false;
lines.forEach((l, k) => {
  if (/^## /.test(l.s)) inPhase = /^## phase /.test(l.s);
  const s = l.s;
  if (!inPhase || s.startsWith('|')) return;
  if (s.includes('中止する。') && !hasReason(s.slice(s.lastIndexOf('中止する。')))) { other(STOP, l.i + 1, '「中止する。」の文が、同じ行に「理由: 」と「ユーザーが次にすること: 」を持たない'); return; }
  if (!s.includes('→ 中止')) return;
  if (/^\s*- /.test(s)) {
    if (!hasReason(s.slice(s.indexOf('→ 中止')))) other(STOP, l.i + 1, '中止の選択肢の行が、「理由: 」と「ユーザーが次にすること: 」を持たない');
    return;
  }
  if ([...s.matchAll(/→ 中止/g)].some((m) => !s.startsWith(SCRIPT_STOP, m.index))) other(DEST, l.i + 1, `行き先「→ 中止」が、「${SCRIPT_STOP}」の形でない`);
});
if (flow !== null) {
  const FLOW = `${dir}assets/手順の進め方/流れ.md`;
  let fe = '';
  flow.split('\n').forEach((s, k) => {
    if (!fe && /^`{3,}/.test(s)) { fe = s.match(/^`+/)[0]; return; }
    if (fe) { if (s === fe) fe = ''; return; }
    if (/→ 中止[(（]/.test(s)) other(DEST, k + 1, '流れ.md の行き先「→ 中止」が括弧を持つ(流れ.md の step の中止は「ほか → 中止」と書く)', FLOW);
  });
}
if (!/中止|失敗|エラー/.test(text)) other('skill-writing-rule の規則「中止の表示が持つ行と中止の語」', 1, 'SKILL.md が、語「中止」「失敗」「エラー」のどれも持たない');

// 章「## 前提ツール」は、表か「なし」の 1 行を持ち、表は列「ツール」「区分」「版」「有無を見るファイル」を持つ。スキルごとのツールがある SKILL.md は、前提ツールの確かめのスクリプトを、引数なし、--prepare、--installed の 3 つの形で呼ぶ。
const PRE = 'skill-writing-rule の規則「前提ツールが持つ区分と版」';
const pre = section('## 前提ツール');
if (pre) {
  const at = lines.findIndex((l) => l.s === '## 前提ツール') + 1;
  const f = pre.find((l) => l.s.trim() !== '');
  if (!f || (!f.s.startsWith('|') && f.s.trim() !== 'なし')) other(PRE, at, '章「## 前提ツール」が、表か「なし」の 1 行を持たない');
  else if (f.s.startsWith('|')) {
    const tbl = [];
    for (let k = pre.indexOf(f); k < pre.length && pre[k].s.startsWith('|'); k++) tbl.push(pre[k]);
    const head = tbl[0].s.split('|').slice(1, -1).map((c) => c.trim());
    const col = (r, h) => (r.s.split('|').slice(1, -1).map((c) => c.trim()))[head.indexOf(h)] ?? '';
    const miss = ['ツール', '区分', '版', '有無を見るファイル'].filter((h) => !head.includes(h));
    if (miss.length) other('skill-template-rule の規則「前提ツールの表と、インストールの方法の置き場」', f.i + 1, `前提ツールの表が列「${miss.join('」「')}」を持たない`);
    else {
      const body = tbl.slice(2);
      for (const r of body) {
        const kind = col(r, '区分');
        if (kind === '前提') { if (col(r, '版') !== 'なし' || col(r, '有無を見るファイル') !== 'なし') other('skill-template-rule の規則「前提ツールの表と、インストールの方法の置き場」', r.i + 1, '区分が「前提」の行の版か有無を見るファイルが「なし」でない'); }
        else if (kind === 'スキルごとのツール') { if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(col(r, '版')) || ['', 'なし'].includes(col(r, '有無を見るファイル'))) other(PRE, r.i + 1, '区分が「スキルごとのツール」の行が、「<整数>.<整数>.<整数>」の版と有無を見るファイルを持たない'); }
        else other(PRE, r.i + 1, `区分「${kind}」が、「前提」か「スキルごとのツール」でない`);
      }
      const prereq = body.filter((r) => col(r, '区分') === '前提').map((r) => col(r, head[0]).replace(/`/g, ''));
      if (body.some((r) => col(r, '区分') === 'スキルごとのツール') && !(prereq.includes('node') && prereq.includes('npm'))) other(PRE, f.i + 1, 'スキルごとのツールがあるのに、区分が「前提」の node と npm の行がない');
      const call = '`node "<SKILL.md があるフォルダ>/scripts/check-tools.mjs" "<SKILL.md があるフォルダ>"';
      if (body.some((r) => col(r, '区分') === 'スキルごとのツール')) for (const mode of ['', ' --prepare', ' --installed']) {
        if (!text.includes(`${call}${mode}\``)) other('skill-template-rule の規則「前提ツールの表と、インストールの方法の置き場」', at, `スキルごとのツールがあるのに、「${call}${mode}\`」の行がない`);
      }
    }
  }
}
process.exit(n ? 1 : 0);
