#!/usr/bin/env node
// 目的: assets/e2e-layout.json(e2e/ の決まりの定義)から、guide.html の章「e2e フォルダ」の断片と、SKILL.md の置き場の表を作り、SKILL.md の置き場の表が定義のこのスキルの行と合うかを確かめる。ほかのスクリプトに、定義の置き場のパスを渡す。
// 引数: guide "<書く HTML のパス>" か、table "<スキルの名前>" か、check "<SKILL.md のパス>"。import したときは引数なし
// 読むもの: このスクリプトの 1 つ上のフォルダの assets/e2e-layout.json。check のときは <SKILL.md のパス>
// 書くもの: guide のときは <書く HTML のパス>。table のときは標準出力に表。check のときは合わない行を標準エラーに出す
// 終了コード: 0 は書けたか、表が定義と合う。1 は表が定義と合わない。2 は引数の誤りか、定義かファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const LAYOUT_PATH = path.join(here, '..', 'assets', 'e2e-layout.json');
export const layout = JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf8'));
const VERBS = [['create', '作る'], ['read', '読む'], ['rewrite', '書き換える'], ['delete', '消す']];
const LABEL = 'e2e フォルダの置き場:';
const HEAD = '| 置き場 | 中身 | 持ち主 | このスキルの扱い |';

// 断片は guide.html の中に字のまま入るので、HTML の記号として読まれる 3 字を置き換える。
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const code = (s) => `<code>${esc(s)}</code>`;

// 定義の置き場のパス(e2e/ からの相対)を、山かっこの値で埋めて e2e のフォルダの下のパスにする。定義にないパスは誤りとして投げる。
export function e2ePath(e2eDir, pattern, values = {}) {
  if (!layout.places.some((p) => p.path === pattern)) throw new Error(`置き場 ${pattern} が assets/e2e-layout.json にない。定義の places の path を使ってください。`);
  // 末尾の「/**」は「その下のすべて」の印なので、フォルダのパスにする。
  const rel = pattern.replace(/\/\*\*$/, '/').replace(/<([^<>]+)>/g, (m, name) => {
    if (!(name in values)) throw new Error(`置き場 ${pattern} の <${name}> の値がない。`);
    return values[name];
  });
  return path.join(e2eDir, rel);
}

// 公開パスの頭の形(/ で始まり、/ で終わらず、空白と ? と # を持たない)。build-preparation-info.mjs の確かめと同じ正規表現で、形が崩れた値(/shop/、shop、空白を持つ値、/)を見分ける。
export const PUBLIC_PREFIX_SHAPE = /^\/[^\s?#]*[^/\s?#]$/u;

// テストケースの「画面:」の URL に、準備情報の 画面.facts の行「公開パスの頭」を付ける。頭が空か「なし」のとき、頭の形が崩れているとき、origin 付きの URL、/ で始まらない URL、// で始まる URL、頭で始まる URL(頭のあとが /、?、# か終わり)は、そのまま返す。
// 例: 頭が /shop で URL が /orders?page=2 なら /shop/orders?page=2、/shopping なら /shop/shopping。URL が https://app.example.com/shop/orders のように origin を持つときは、そのまま返す。
// 頭の形が崩れているとき(/shop/ は /shop//x を、shop は shop/x を作る)は、直さずに頭なしとして扱う。形の誤りは、準備情報の確かめが別に直し方を出す。
// app.open('/x') は、アプリの URL のパスを捨ててサーバーの頭から開くので、頭を付けた URL を開く。
export function withPublicPrefix(url, prefix) {
  if (typeof url !== 'string' || typeof prefix !== 'string') return url;
  if (!PUBLIC_PREFIX_SHAPE.test(prefix)) return url;
  if (!url.startsWith('/') || url.startsWith('//')) return url;
  if (url === prefix || ['/', '?', '#'].some((c) => url.startsWith(prefix + c))) return url;
  return prefix + url;
}

export function verbsOf(place, skill) {
  return VERBS.filter(([key]) => place[key].includes(skill)).map(([, word]) => word);
}

// SKILL.md の全体像の「e2e フォルダの置き場:」の表を、定義の places の順で作る。スキルが 1 つも扱いを持たない置き場は入れない。
export function placeTable(skill) {
  if (!layout.skills[skill]) throw new Error(`スキル ${skill} が assets/e2e-layout.json の skills にない。`);
  const rows = layout.places.map((p) => [p, verbsOf(p, skill)]).filter(([, v]) => v.length)
    .map(([p, v]) => `| \`e2e/${p.path}\` | ${p.what} | ${p.owner} | ${v.join('、')} |`);
  return [HEAD, '|---|---|---|---|', ...rows].join('\n');
}

function readSection(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.trim() === LABEL);
  if (start < 0) return null;
  const out = [];
  // 表は、行の頭の語のあとから、次の見出し(全体像の「### 開始時の入力」)の手前までにある。
  for (let i = start + 1; i < lines.length && !/^#/.test(lines[i]); i++) if (lines[i].startsWith('|')) out.push(lines[i]);
  return out.join('\n');
}

// 置き場を最初の段のフォルダで束ね、木の図の行にする。束の最初の行がフォルダ自身なら、その行の中身を束の見出しにする。
function treeLines() {
  const groups = [];
  for (const p of layout.places) {
    const top = p.path.includes('/') ? p.path.slice(0, p.path.indexOf('/') + 1) : p.path;
    let g = groups.find((x) => x.top === top);
    if (!g) groups.push((g = { top, self: null, kids: [] }));
    if (p.path === top) g.self = p; else g.kids.push(p);
  }
  const out = ['e2e/'];
  groups.forEach((g, i) => {
    const last = i === groups.length - 1;
    const head = g.self || (g.kids.length === 1 ? g.kids[0] : null);
    const name = head && !g.self ? head.path : g.top;
    out.push(`${last ? '└── ' : '├── '}${name}  ${head ? `${head.what}【${head.owner}】` : ''}`.trimEnd());
    const kids = g.self || g.kids.length > 1 ? g.kids : [];
    kids.forEach((k, j) => out.push(`${last ? '    ' : '│   '}${j === kids.length - 1 ? '└── ' : '├── '}${k.path.slice(g.top.length)}  ${k.what}【${k.owner}】`));
  });
  return out;
}

// guide.html に追加する章「e2e フォルダ」の断片。定義だけから作るので、定義の skills のすべてのスキルで同じ中身になる。
export function guideFragment() {
  const names = (list) => list.map((s) => esc(layout.skills[s] || s)).join('、') || 'なし';
  const count = Object.keys(layout.skills).length;
  const parts = [];
  parts.push(`<p>${code('e2e/')} は、アプリのリポジトリに 1 つ置く E2E の準備のフォルダで、${names(Object.keys(layout.skills))}の ${count} つが使う。中身の決まりは、${count} つのスキルが同じ中身で持つ ${code('assets/e2e-layout.json')}(版 ${esc(layout.version)})が決め、この章はそこから作る。</p>`);
  parts.push('<h3>フォルダの図</h3>', `<pre>${esc(treeLines().join('\n'))}</pre>`);
  parts.push(`<p>直下に置いてよいファイルは ${layout.rootFiles.map(code).join('、')} の 4 つだけとする。${names([layout.projectParts[0].firstSkill])}が git の除外に追加する行は、次のとおり。</p>`, `<pre>${esc(layout.gitExclude.join('\n'))}</pre>`);
  parts.push('<h3>増え方</h3>', `<ul>${layout.growth.map((g) => `<li>${esc(g.when)}: ${g.adds.length ? g.adds.map(code).join('、') + ' が増える' : esc(g.note || '')}</li>`).join('')}</ul>`);
  parts.push('<h3>持ち主</h3>', `<ul>${layout.owners.map((o) => `<li>${esc(o.name)}: ${esc(o.meaning)}</li>`).join('')}</ul>`);
  parts.push(`<p>スキル本体にあり、${code('e2e/')} に写さないもの: ${layout.skillBody.map(esc).join('、')}。</p>`);
  parts.push(`<p>プロジェクトが持つファイルは、頭に次の 2 行を持つ。スキルは、この行を持つファイルを上書きしない。雛形が新しくなったときは、差分と直す提案を出す。</p>`, `<pre>${esc(layout.projectHeader.join('\n'))}</pre>`);
  parts.push('<h3>置き場ごとの持ち主と扱い</h3>', `<ul>${layout.places.map((p) => `<li>${code('e2e/' + p.path)}: ${esc(p.what)}。持ち主は${esc(p.owner)}。${VERBS.map(([k, w]) => (p[k].length ? `${w}: ${names(p[k])}` : '')).filter(Boolean).join('。')}</li>`).join('')}</ul>`);
  parts.push('<h3>プロジェクトごとに書く所</h3>');
  for (const l of layout.layers) {
    parts.push(`<p>${esc(l.name)}(${esc(l.decidedBy)})</p>`, `<ul>${l.items.map((x) => `<li>${esc(x.what)}${x.where ? ` → ${code(x.where)}` : ''}</li>`).join('')}</ul>`);
  }
  parts.push('<p>プロジェクトが持つ部品と、その合否の確かめは、次のとおり。中身を誰がどう改造しても、合否はスキルの確かめのスクリプトが決める。</p>');
  parts.push(layout.projectParts.map((x) => `<div class="card"><h3>${code(x.path)}</h3><dl><dt>形</dt><dd>${esc(x.form)}</dd>${x.functions.length ? `<dt>関数</dt><dd>${x.functions.map((f) => `${code(f.name)}(${esc(f.args)}) → ${esc(f.returns)}`).join('<br>')}</dd>` : ''}<dt>合否の確かめ</dt><dd>${esc(x.check)}</dd><dt>最初に作る</dt><dd>${esc(layout.skills[x.firstSkill] || x.firstSkill)}</dd></dl></div>`).join('\n'));
  parts.push('<h3>パスワードの扱い</h3>', `<ul>${layout.passwords.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`);
  return parts.join('\n') + '\n';
}

export function main(argv) {
  const [cmd, arg] = argv;
  try {
    if (cmd === 'guide' && arg && argv.length === 2) {
      fs.mkdirSync(path.dirname(path.resolve(arg)), { recursive: true });
      fs.writeFileSync(arg, guideFragment());
      return 0;
    }
    if (cmd === 'table' && arg && argv.length === 2) { console.log(placeTable(arg)); return 0; }
    if (cmd === 'check' && arg && argv.length === 2) {
      const skill = path.basename(path.dirname(path.resolve(arg)));
      const got = readSection(fs.readFileSync(arg, 'utf8'));
      const want = placeTable(skill);
      if (got === want) return 0;
      if (got === null) { console.error(`${arg} が「e2e フォルダの置き場:」の行を持たない。全体像の「### 開始時の入力」の前に、その行と、node scripts/e2e-layout.mjs table ${skill} の出力を置いてください。`); return 1; }
      const g = got.split('\n'), w = want.split('\n');
      for (let i = 0; i < Math.max(g.length, w.length); i++) if (g[i] !== w[i]) console.error(`${arg} の置き場の表の ${i + 1} 行目が定義と違う(今: ${g[i] ?? 'なし'} / 定義: ${w[i] ?? 'なし'})。node scripts/e2e-layout.mjs table ${skill} の出力に置き換えてください。`);
      return 1;
    }
    console.error('使い方: node scripts/e2e-layout.mjs guide "<書く HTML のパス>" か、table "<スキルの名前>" か、check "<SKILL.md のパス>"');
    return 2;
  } catch (e) {
    console.error(`${e.message}`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
