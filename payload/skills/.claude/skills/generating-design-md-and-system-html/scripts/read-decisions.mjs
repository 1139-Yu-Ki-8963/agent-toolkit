#!/usr/bin/env node
// 目的: step 6-2 と step 6-3 が使う部品として、DESIGN.mdの決定の記録.md の章「値」と章「部品」の行を読み、値の行(役割、トークンの名前、値、根拠、使われた回数)と、部品の行(タグ、まとまりの id、基本と変種と画面専用と使わないの作り、根拠)にする
// 引数: "<決定の記録.md のパス>"(標準出力に JSON)
// 読むもの: <決定の記録.md のパス>
// 書くもの: なし(標準出力だけ)。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は出した。2 は呼び出しの誤りか、読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// 逆引用符で囲んだ文字列(コードの塊)の書き方。作りの文字が逆引用符を持つときは、持つ並びより 1 つ長い逆引用符で囲み、前後が逆引用符のときは空白を 1 つ追加する。
export function codeSpan(s) {
  const runs = String(s).match(/`+/g) ?? [];
  const fence = '`'.repeat(runs.length ? Math.max(...runs.map((r) => r.length)) + 1 : 1);
  const pad = /^`|`$/.test(s) ? ' ' : '';
  return `${fence}${pad}${s}${pad}${fence}`;
}

// 文字列の中のコードの塊を、前から順に読む。塊の中身と、塊の後ろの文字列を返す。
export function readSpans(str) {
  const out = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] !== '`') { i++; continue; }
    let j = i;
    while (str[j] === '`') j++;
    const size = j - i;
    const close = [...str.slice(j).matchAll(/`+/g)].find((r) => r[0].length === size);
    if (!close) { i = j; continue; }
    let text = str.slice(j, j + close.index);
    if (/^ .* $/s.test(text) && /^ `|` $/.test(text)) text = text.slice(1, -1);
    const end = j + close.index + size;
    out.push({ text, after: str.slice(end) });
    i = end;
  }
  return out;
}

// 決定の記録の本文から、値の行と部品の行を読む。形に合わない行は読み飛ばす。
export function parseDecisions(text) {
  const values = [];
  const parts = [];
  let section = '';
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { section = h[1]; continue; }
    if (section === '値') {
      const m = line.match(/^- (D\d+): (.+?)\(([^()]+)\)は `([^`]*)` とする。/);
      if (!m) continue;
      const ev = line.match(/根拠: (.*?)(?:\(使われた回数 (\d+)\))?。決めた日/);
      values.push({ id: m[1], role: m[2], token: m[3], value: m[4], evidence: ev ? ev[1].trim() : 'なし', count: ev && ev[2] ? Number(ev[2]) : null });
    } else if (section === '部品') {
      const m = line.match(/^- (D\d+): (\S+) の部品 (G\d+)は、(.*)$/);
      if (!m) continue;
      const rest = m[4];
      // 作りの文字が閉じ括弧や逆引用符を持っても読めるように、括弧の位置ではなく、コードの塊を前から順に読む。
      const cut = rest.search(/のどれかの作りにしなければならない|のどれかの作りにする|使う作りがない/);
      const builds = readSpans(cut < 0 ? rest : rest.slice(0, cut)).flatMap((b) => { const k = b.after.match(/^\((基本|変種)\)/); return k ? [{ build: b.text, kind: k[1] }] : []; });
      const screen = (cut < 0 ? '' : rest.slice(cut)).match(/\(画面専用: (.*?)(?:、使わない: (.*?))?\)。根拠: /s);
      if (screen) {
        for (const b of readSpans(screen[1])) builds.push({ build: b.text, kind: '画面専用' });
        for (const b of readSpans(screen[2] ?? '')) builds.push({ build: b.text, kind: '使わない' });
      }
      const ev = rest.match(/根拠: (.*?)。決めた日/);
      parts.push({ id: m[1], tag: m[2], group: m[3], builds, evidence: ev ? ev[1].trim() : 'なし' });
    }
  }
  return { values, parts };
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 1) return stop('read-decisions.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-decisions.mjs" "<決定の記録.md のパス>" の形で、もう一度実行する。');
  let text;
  try { text = fs.readFileSync(argv[0], 'utf8'); } catch (e) { return stop(`決定の記録 ${argv[0]} を読めない(${e.code ?? e.message})`, 'ファイルのパスと権限を確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify(parseDecisions(text), null, 2) + '\n');
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
