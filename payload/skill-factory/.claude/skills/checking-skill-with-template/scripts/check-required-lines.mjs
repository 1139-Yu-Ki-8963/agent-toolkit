#!/usr/bin/env node
// 目的: SKILL.md が、目的の行、章「## できないこと」の 2 行、章「## 使い方の例」の依頼の文の例と最終出力(ユーザーへの完了の報告とツールのフォルダを除く)の名前ごとの例の行、開始時の入力と最終出力の表か「なし」、ユーザーからの質問に回答する文、中止の段落の 3 行と中止の語、前提ツールの表か「なし」と、その表の列と値とインストールの方法の 3 つの行を持つかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>、使用するリファレンスの表で章が「なし(ファイル全体)」のリファレンス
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

const ex = section('## 使い方の例');
const exAt = ex ? lines.findIndex((l) => l.s === '## 使い方の例') + 1 : 1;
if (!ex || !ex.some((l) => l.s.startsWith('依頼の文の例:'))) row(exAt, '章「## 使い方の例」に「依頼の文の例:」で始まる行がない');
const fo = section('### 最終出力') || [];
for (const l of fo) {
  const c = l.s.split('|').slice(1, -1).map((x) => x.trim());
  if (c.length < 2 || c[0] === '名前' || /^-+$/.test(c[0])) continue;
  if (c[1].includes('ユーザーへの完了の報告') || c[0] === 'ツールのフォルダ') continue;
  if (!ex || !ex.some((x) => x.s.startsWith(`${c[0]}の例:`))) row(exAt, `章「## 使い方の例」に、最終出力「${c[0]}」の「${c[0]}の例:」で始まる行がない`);
}

// 見出し「開始時の入力」「最終出力」の下は、表か「なし」の 1 行とする(規約集 skill-writing-rule の規則「スキルが受け取るものと出すものの書き方」)。
const other = (rule, line, what) => { console.log(`| SKILL.md の決まった行 | 規約集 ${rule} | ${F}:${line} | ${what} |`); n++; };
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
const ASK = '実行の途中のどの時点でも、ユーザーからの質問に回答する。';
const dir = F.replace(/[^/\\]+$/, '');
const whole = all.filter((l) => /^\|.*\|\s*なし\(ファイル全体\)\s*\|/.test(l)).map((l) => (l.match(/`(references\/[^`]+)`/) || [])[1]).filter(Boolean);
const hasAsk = text.includes(ASK) || whole.some((rel) => { try { return fs.readFileSync(dir + rel, 'utf8').includes(ASK); } catch { return false; } });
if (!hasAsk) other('skill-writing-rule の規則「ユーザーからの質問に回答する文」', 1, `SKILL.md とファイル全体を読むリファレンスが、文「${ASK}」を持たない`);

// 「〜中止する。」で終わる手順の行の次の 3 行は、「理由:」「ユーザーが次にすること:」「中止までの成果物:」(頭に「- 」があってもよい)で始まる。
const HEADS = ['理由:', 'ユーザーが次にすること:', '中止までの成果物:'];
lines.forEach((l, k) => {
  if (l.s.startsWith('|') || !/中止する。$/.test(l.s.trim())) return;
  const next = lines.slice(k + 1, k + 4).map((x) => x.s.replace(/^- /, ''));
  if (!HEADS.every((h, j) => (next[j] || '').startsWith(h))) other('skill-template-rule の規則「中止の段落の形」', l.i + 1, '「中止する。」の行の次の 3 行が、「理由:」「ユーザーが次にすること:」「中止までの成果物:」で始まらない');
});
if (!/中止|失敗|エラー/.test(text)) other('skill-writing-rule の規則「中止の表示が持つ行と中止の語」', 1, 'SKILL.md が、語「中止」「失敗」「エラー」のどれも持たない');

// 章「## 前提ツール」は、表か「なし」の 1 行を持ち、表は列「区分」「版」「有無を見るファイル」と、インストールの方法の 3 つの行を持つ。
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
    const miss = ['区分', '版', '有無を見るファイル'].filter((h) => !head.includes(h));
    if (miss.length) other('skill-template-rule の規則「前提ツールの表とインストールの方法の表」', f.i + 1, `前提ツールの表が列「${miss.join('」「')}」を持たない`);
    else {
      const body = tbl.slice(2);
      for (const r of body) {
        const kind = col(r, '区分');
        if (kind === '前提') { if (col(r, '版') !== 'なし' || col(r, '有無を見るファイル') !== 'なし') other('skill-template-rule の規則「前提ツールの表とインストールの方法の表」', r.i + 1, '区分が「前提」の行の版か有無を見るファイルが「なし」でない'); }
        else if (kind === 'スキルごとのツール') { if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(col(r, '版')) || ['', 'なし'].includes(col(r, '有無を見るファイル'))) other(PRE, r.i + 1, '区分が「スキルごとのツール」の行が、「<整数>.<整数>.<整数>」の版と有無を見るファイルを持たない'); }
        else other(PRE, r.i + 1, `区分「${kind}」が、「前提」か「スキルごとのツール」でない`);
      }
      const prereq = body.filter((r) => col(r, '区分') === '前提').map((r) => col(r, head[0]).replace(/`/g, ''));
      if (body.some((r) => col(r, '区分') === 'スキルごとのツール') && !(prereq.includes('node') && prereq.includes('npm'))) other(PRE, f.i + 1, 'スキルごとのツールがあるのに、区分が「前提」の node と npm の行がない');
    }
    for (const label of ['インストールの方法:', 'OS の見分け方:', 'OS ごとのインストールのコマンド:']) {
      if (!pre.some((l) => l.s.trim() === label)) other('skill-template-rule の規則「前提ツールの表とインストールの方法の表」', at, `章「## 前提ツール」に「${label}」の行がない`);
    }
  }
}
process.exit(n ? 1 : 0);
