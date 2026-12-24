#!/usr/bin/env node
// 目的: DESIGN.md の下書きが、決定の記録のすべての決定を持つかを確かめる。値の決定が front matter の同じ名前のトークンの値であること、ルールの文書のトークンが同じ名前と値か、組み立ての記録の「同じ値で名前が違う」「食い違った」に残ること、規則の塊(見出しと出典と重さと確かめる場所と合格の例と違反の例と採らなかった決まり)がそのまま下書きにあること、消す規則が見出しだけになること、出典の行と name と description があること。run-checks.mjs が読み込んで使う
// 引数: "<DESIGN.md の下書きのパス>" "<決定の記録のパス>" "<組み立ての記録.json のパス>"
// 読むもの: 引数の 3 つのファイル
// 書くもの: 標準出力に JSON の 1 行({"unreflected": [足りない点の 1 文]})。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて持つ。1 は足りない点がある。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { frontTokensOf, parseRecord, renderRule } from './decision-record.mjs';
import { getLeaf, splitBlocks, splitDocument, splitSections } from './front-matter.mjs';

// 色の大文字と小文字、書体の並びの空白が違うだけの値を、同じ値として比べる。
const norm = (v) => String(v).toLowerCase().replace(/\s+/g, '');
const pad2 = (n) => String(n).padStart(2, '0');

export function unreflected(draft, recordText, report, recordSha) {
  const rec = parseRecord(recordText);
  const out = [];
  const { front, body } = splitDocument(draft);
  const tokens = new Map(frontTokensOf(draft).map((t) => [t.name, t.value]));
  const sections = splitSections(body).sections;
  const said = [...(report.同じ値で名前が違うトークン ?? []), ...(report.食い違ったトークン ?? []), ...(report.仮の値 ?? [])].join('\n');
  const decided = new Set();
  for (const d of rec.values) {
    // 影の値は、front matter に書かず、規則の文にだけ残すので、トークンとして探さない。
    if (/^elevation\./.test(d.token)) continue;
    decided.add(d.token);
    if (norm(tokens.get(d.token) ?? '') !== norm(d.value)) out.push(`${d.id}: front matter の ${d.token} が ${d.value} でない(今の値: ${tokens.get(d.token) ?? 'なし'})`);
  }
  for (const t of rec.tokens) {
    if (decided.has(t.name)) continue;
    if (tokens.has(t.name) && norm(tokens.get(t.name)) === norm(t.value)) continue;
    // 部品のトークンは、部品の名前ごとに 1 回だけ確かめる。
    const comp = t.name.match(/^components\.([^.]+)\./);
    if (said.includes(`${t.name} `) || said.includes(`${t.name}(`) || said.includes(t.name) || (comp && said.includes(`components.${comp[1]}`))) continue;
    if (comp && tokens.has(t.name)) continue;
    out.push(`ルールの文書のトークン ${t.name}(${t.value})が、下書きの front matter にも、組み立ての記録の名前の違いにも、ない`);
  }
  const blocks = new Map();
  // 規則の見出し「### Colors-01: 」の番号だけを取る。
  for (const s of sections) for (const b of splitBlocks(s.lines).blocks) { const m = b.heading.match(/^###\s+(\S+?-\d{2,}): /); if (m) blocks.set(m[1], { heading: b.heading, lines: b.lines.map((l) => l.trimEnd()) }); }
  for (const r of rec.rules) {
    const id = `${r.prefix}-${pad2(r.number)}`;
    const b = blocks.get(id);
    const want = renderRule(r).split('\n');
    if (!b) { out.push(`規則 ${id} の塊が下書きにない`); continue; }
    if (b.heading !== want[0]) out.push(`規則 ${id} の見出しが決定の記録と違う`);
    // 決まりの対象が空の規則は、行を持たない。
    if (String(r.scope ?? '').trim() === '' && b.lines.some((l) => /^- 決まりの対象:/.test(l))) out.push(`規則 ${id} の決まりの対象が空なのに、下書きが「- 決まりの対象:」の行を持つ`);
    // トークンと番号の由来の行は、組み立てが DESIGN.md に書かない行なので、比べない。
    for (const l of want.slice(1).filter((x) => !/^- (トークン|番号の由来): /.test(x))) if (!b.lines.includes(l)) out.push(`規則 ${id} の行「${l.slice(0, 40)}」が下書きにない`);
  }
  for (const id of rec.removed) {
    const b = blocks.get(id);
    // 消す規則は、番号を使い回さないように、見出しだけを「(消した規則)」で残す。
    if (b && !/\(消した規則\)\s*$/.test(b.heading)) out.push(`消す規則 ${id} の見出しが「(消した規則)」でない`);
  }
  const rows = [];
  for (const s of sections.filter((x) => x.title === 'Sources')) rows.push(...s.lines.filter((l) => /^- S\d+: /.test(l)));
  for (const s of rec.sources) {
    const row = rows.find((l) => l.startsWith(`- ${s.id}: `));
    if (s.state === '作り直さない') continue;
    if (!row) { out.push(`出典 ${s.id} の行が ## Sources にない`); continue; }
    const v = s.state === '決定の記録' ? recordSha : s.version;
    if (!row.includes(`version: ${v})`)) out.push(`出典 ${s.id} の version が ${v} でない`);
  }
  if (!front || getLeaf(front, ['name']) === undefined) out.push('front matter に name がない');
  if (!front || getLeaf(front, ['description']) === undefined) out.push('front matter に description がない');
  return out;
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 3) return stop('check-record-reflected.mjs の引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-record-reflected.mjs" "<下書きのパス>" "<決定の記録のパス>" "<組み立ての記録.json のパス>" の形で、もう一度実行する。');
  let list;
  try {
    const recordText = fs.readFileSync(argv[1], 'utf8');
    const report = JSON.parse(fs.readFileSync(argv[2], 'utf8'));
    list = unreflected(fs.readFileSync(argv[0], 'utf8'), recordText, report, report['決定の記録のsha256']);
  } catch (e) { return stop(`ファイルを読めない(${e.code ?? e.message})。`, 'ファイルのパスを確かめてから、もう一度実行する。'); }
  process.stdout.write(JSON.stringify({ unreflected: list }) + '\n');
  return list.length === 0 ? 0 : 1;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
