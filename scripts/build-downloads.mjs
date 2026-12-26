#!/usr/bin/env node
// 目的: payload のスキルから、目的ごとのプラグインの zip と、ダウンロードのページを作る。
//   複数のスキルが同じ中身で持つファイルは、zip の中の shared/ に 1 つだけ置き、スキルの側の参照を shared/ に書き換える。
// 使い方: node scripts/build-downloads.mjs [--check] [--out <フォルダ>]
//   --check: 書かずに、今の zip かページが、payload から作ったものと違えば終了コード 1 で終わる
//   --out <フォルダ>: 確かめ用に、zip にする前のフォルダも書き出す
// 読むもの: payload/skills/ のスキルと LICENSE、共通の CSS(payload/skills/.claude/skills/generating-specification-ledger/assets/skill-output.css)
// 書くもの: payload/downloads/<プラグインの名前>.zip、payload/スキルのダウンロード.html
// 終了コード: 0 は成功。1 は、--check で違いがあるか、組み立てたあとに切れた参照がある
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SKILLS = 'payload/skills/.claude/skills';
const PAGE = 'payload/スキルのダウンロード.html';
const HERE_MARK = '<SKILL.md があるフォルダ>';

const PLUGINS = [
  {
    name: 'spec-ledger',
    title: '設計書の仕様の引き継ぎを確かめる',
    description: '要件、設計、コード、テストのつながりを仕様管理票にまとめ、抜けとずれを出す',
    skills: [
      ['generating-specification-ledger', '設計の文書とコードから、仕様管理票を作る'],
      ['reconciling-specification-layers', '仕様管理票をもとに、抜けとずれを出す'],
    ],
    // 共通のスクリプトが読むが、スキルごとに中身が違うファイル。値のスキルのものを shared/ にも置く
    alsoShared: { 'scripts/shape-guard.mjs': 'generating-specification-ledger' },
  },
];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const skillFiles = (skill) => new Map(execFileSync('git', ['ls-files', '-z', `${SKILLS}/${skill}`], { cwd: ROOT, encoding: 'utf8' })
  .split('\0').filter(Boolean).sort().map((f) => [f.slice(`${SKILLS}/${skill}/`.length), read(f)]));

// スクリプトの参照のうち、shared/ に移したファイルを指すものを書き換える
function rewriteScript(text, rel, shared) {
  const dir = path.posix.dirname(rel);
  const depth = dir.split('/').length;
  const toShared = `${'../'.repeat(depth + 2)}shared/`;
  const fallback = (found, sub, name) => `[${found}, path.join(import.meta.dirname, '${toShared}${sub}', ${name})].find((p) => fs.existsSync(p))`;
  return text
    .replace(/(['"])(\.\.?\/[^'"\n]+)\1/g, (m, q, p) => {
      const target = path.posix.normalize(`${dir}/${p}`);
      return shared.has(target) ? `${q}${toShared}${target}${q}` : m;
    })
    .replace(/path\.join\((HERE|here), *((?:'\.\.', *)*)'(assets|references|scripts)', *'([^']+)'/g, (m, base, up, sub, file) =>
      (shared.has(`${sub}/${file}`) ? `path.join(${base}, ${up}'..', '..', 'shared', '${sub}', '${file}'` : m))
    .replace(/path\.join\((path\.dirname\(fileURLToPath\(import\.meta\.url\)\)), '\.\.', '([^']+\.mjs)'\)/g, (m, base, file) =>
      (shared.has(`scripts/${file}`) ? `path.join(${base}, '${toShared}scripts', '${file}')` : m))
    // 名前を変数で受ける所は、スキルの中になければ shared/ を見る
    .replace(/path\.join\((?:SCRIPTS|here), name\)|path\.join\(here, '\.\.', name\)|path\.join\(SKILL, 'scripts', name\)/g, (m) => fallback(m, 'scripts', 'name'))
    .replace("path.join(HERE, '..', 'references', `${name}.schema.json`)", (m) => `${fallback(m, 'references', '`${name}.schema.json`')} ?? ${m}`)
    // スキルを写して流すテストは、shared/ も同じ並びで写す
    .replace("const copy = path.join(tmp, 'スキルの写し');", "const copy = path.join(tmp, 'skills', 'スキルの写し');\n  fs.cpSync(path.join(SCRIPTS, '../../../shared'), path.join(tmp, 'shared'), { recursive: true });")
    .replace("path.join(SCRIPTS, '..', '.tools')", "path.join(SCRIPTS, '../../../shared/.tools')");
}

// 文書の参照を書き換える。AI がファイルを読むツールで読む文書でも通じるように、SKILL.md があるフォルダからの場所で書く
function rewriteDoc(text, rel, shared) {
  const base = `${HERE_MARK}/../../shared`;
  for (const file of shared) {
    text = text.split(`${HERE_MARK}/${file}`).join(`${base}/${file}`);
    text = text.split(`\`${file}\``).join(`\`${base}/${file}\``);
  }
  // 前提ツールは、プラグインで 1 回だけ入れる
  return rel === 'SKILL.md' ? text.replace(`+'/.tools'" "${HERE_MARK}"`, `+'/.tools'" "${base}"`) : text;
}

function buildPlugin(plugin) {
  const names = plugin.skills.map(([n]) => n);
  const files = new Map(names.map((n) => [n, skillFiles(n)]));
  const [first, ...rest] = names;
  const shared = new Set([...files.get(first)]
    .filter(([rel, body]) => !rel.startsWith('assets/guide/') && rest.every((n) => files.get(n).get(rel)?.equals(body)))
    .map(([rel]) => rel));
  const out = new Map();
  const put = (rel, body) => out.set(`${plugin.name}/${rel}`, Buffer.from(body));
  put('.claude-plugin/plugin.json', `${JSON.stringify({ name: plugin.name, description: plugin.description, license: 'MIT' }, null, 2)}\n`);
  put('LICENSE', read('payload/skills/LICENSE'));
  for (const rel of shared) put(`shared/${rel}`, rel.endsWith('.md') ? rewriteDoc(files.get(first).get(rel).toString(), rel, shared) : files.get(first).get(rel));
  for (const [rel, from] of Object.entries(plugin.alsoShared)) put(`shared/${rel}`, files.get(from).get(rel));
  for (const name of names) {
    for (const [rel, body] of files.get(name)) {
      if (shared.has(rel)) continue;
      const text = /\.(mjs|js)$/.test(rel) ? rewriteScript(body.toString(), rel, shared) : rel.endsWith('.md') ? rewriteDoc(body.toString(), rel, shared) : body;
      put(`skills/${name}/${rel}`, text);
    }
  }
  checkRefs(plugin, out);
  return { files: out, sharedCount: shared.size, before: names.reduce((n, s) => n + files.get(s).size, 0) };
}

// 組み立てたあとの import と、文書の中のパスが、zip の中のファイルを指すかを確かめる
function checkRefs(plugin, out) {
  const broken = [];
  for (const [rel, body] of out) {
    if (rel.endsWith('.mjs')) {
      for (const [, p] of body.toString().matchAll(/^import .*from '(\.[^']+)'/gm)) if (!out.has(path.posix.join(path.posix.dirname(rel), p))) broken.push(`${rel}: ${p}`);
    }
    if (rel.endsWith('.md')) {
      const skills = rel.includes('/shared/') ? plugin.skills.map(([n]) => n) : [rel.split('/')[2]];
      for (const [, p] of body.toString().matchAll(/<SKILL\.md があるフォルダ>\/([^\s`"<>。、)]+\.[a-z]+)/g)) {
        for (const s of skills) if (!out.has(path.posix.join(plugin.name, 'skills', s, p))) broken.push(`${rel}: ${p}`);
      }
    }
  }
  if (broken.length) { console.error(`切れた参照がある:\n${broken.join('\n')}`); process.exit(1); }
}

// 同じ中身から同じ zip を作るため、日付を固定する。名前は UTF-8 の印を付け、作った OS を Unix として、Mac の unzip でも Windows でも日本語の名前で展開されるようにする
function zip(files) {
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const locals = []; const centrals = []; let offset = 0;
  for (const [rel, body] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const name = Buffer.from(rel.normalize('NFC')); const data = zlib.deflateRawSync(body, { level: 9 });
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0, 6); head.writeUInt16LE(DATE, 8);
    head.writeUInt32LE(zlib.crc32(body), 10); head.writeUInt32LE(data.length, 14); head.writeUInt32LE(body.length, 18); head.writeUInt16LE(name.length, 22);
    const central = Buffer.alloc(14); central.writeUInt32LE(0o100644 * 0x10000, 6); central.writeUInt32LE(offset, 10);
    locals.push(Buffer.from('PK\x03\x04'), head, name, data);
    centrals.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 3]), head, central, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(centrals); const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.size, 8); end.writeUInt16LE(files.size, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const card = ({ plugin, bytes }) => `<section class="so-card item">
<h2>${plugin.title}</h2>
<p>${plugin.description}。</p>
<ul>
${plugin.skills.map(([n, d]) => `<li><b>${d}</b><br><span class="so-sub">/${plugin.name}:${n}</span></li>`).join('\n')}
</ul>
<a class="so-btn-primary dl" href="downloads/${plugin.name}.zip" download>ダウンロード</a>
<p class="so-sub">${plugin.name}.zip(${(bytes.length / 1e6).toFixed(1)} MB)</p>
<h3>入れ方</h3>
<ol>
<li>上のボタンで zip を保存します。</li>
<li>保存した zip を、スキルのフォルダに展開します。
<p class="so-sub">Mac(ターミナル)</p>
<pre>mkdir -p ~/.claude/skills &amp;&amp; unzip -o ~/Downloads/${plugin.name}.zip -d ~/.claude/skills</pre>
<p class="so-sub">Windows(PowerShell)</p>
<pre>Expand-Archive -Force "$HOME\\Downloads\\${plugin.name}.zip" "$HOME\\.claude\\skills"</pre></li>
<li>Claude Code を開き直します。<code>/${plugin.name}:</code> と入力すると、${plugin.skills.length} つのスキルが出ます。</li>
</ol>
<p class="so-sub">スキルは共通のファイルを一緒に使います。<code>${plugin.name}</code> のフォルダは、分けずにそのまま置いてください。</p>
</section>`;

const page = (built) => `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スキルのダウンロード</title>
<style>
${read('payload/skills/.claude/skills/generating-specification-ledger/assets/skill-output.css')}
main { max-width: 720px; margin: 0 auto; padding: var(--so-space-3xl) var(--so-space-lg); }
.item { margin-top: var(--so-space-2xl); }
.item h2 { margin: 0; }
.item h3 { margin: var(--so-space-2xl) 0 var(--so-space-sm); }
.item ul, .item ol { padding-left: 1.5em; }
.item li { margin-bottom: var(--so-space-sm); overflow-wrap: anywhere; }
.item li p { margin: var(--so-space-sm) 0 var(--so-space-xs); }
.dl { display: inline-flex; align-items: center; text-decoration: none; }
pre { margin: 0; padding: var(--so-space-md); overflow-x: auto; font: var(--so-text-code)/var(--so-leading-code) var(--so-mono); background: var(--so-code); border-radius: var(--so-radius-sm); }
code { font-family: var(--so-mono); font-size: var(--so-text-code); }
</style>
</head>
<body>
<main>
<h1>スキルのダウンロード</h1>
<p>Claude Code のスキルを、目的ごとにまとめて入れられます。</p>
${built.map(card).join('\n')}
<p class="so-sub"><a href="スキルと規約の一覧.html">スキルと規約の一覧を見る</a></p>
</main>
</body>
</html>
`;

const args = process.argv.slice(2);
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const built = PLUGINS.map((plugin) => { const b = buildPlugin(plugin); return { plugin, ...b, bytes: zip(b.files) }; });
const results = new Map([...built.map((b) => [`payload/downloads/${b.plugin.name}.zip`, b.bytes]), [PAGE, Buffer.from(page(built))]]);
if (outDir) for (const b of built) for (const [rel, body] of b.files) { const f = path.join(outDir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }
if (args.includes('--check')) {
  const stale = [...results].filter(([rel, body]) => !fs.existsSync(path.join(ROOT, rel)) || !read(rel).equals(body)).map(([rel]) => rel);
  if (stale.length) { console.error(`payload と合わない。node scripts/build-downloads.mjs で作り直してください:\n${stale.join('\n')}`); process.exit(1); }
} else for (const [rel, body] of results) { fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true }); fs.writeFileSync(path.join(ROOT, rel), body); }
for (const b of built) console.log(`${b.plugin.name}: スキル ${b.plugin.skills.length} 本、ファイル ${b.before} → ${b.files.size}、共通 ${b.sharedCount}、zip ${b.bytes.length} バイト`);
