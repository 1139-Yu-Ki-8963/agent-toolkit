#!/usr/bin/env node
// 目的: assets/e2e-layout.json(e2e/ の決まりの定義)から、SKILL.md の置き場の表を作り、SKILL.md の置き場の表が定義のこのスキルの行と合うかを確かめる。ほかのスクリプトに、定義の置き場のパスを渡す。
// 引数: table "<スキルの名前>" か、check "<SKILL.md のパス>"。import したときは引数なし
// 読むもの: このスクリプトの 1 つ上のフォルダの assets/e2e-layout.json。check のときは <SKILL.md のパス>
// 書くもの: table のときは標準出力に表。check のときは合わない行を標準エラーに出す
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

// 定義の置き場のパス(e2e/ からの相対)を、山かっこの値で埋めて e2e のフォルダの下のパスにする。定義にないパスは誤りとして投げる。
export function e2ePath(e2eDir, pattern, values = {}) {
  if (!layout.places.some((p) => p.path === pattern)) throw new Error(`置き場 ${pattern} が assets/e2e-layout.json にない。定義の places の path を使ってください。`);
  // 末尾の「/**」は「その下のすべて」の印なので、フォルダのパスにする。
  const rel = pattern.replace(/\/\*\*$/, '/').replace(/<([^<>]+)>/g, (m, name) => {
    if (!(name in values)) throw new Error(`置き場 ${pattern} の <${name}> の値がない。e2ePath の values に ${name} の値を渡してください。`);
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

// 試しのテストのファイルの持ち主の工程と ID を返す。名前が 試し-<工程>-<ID>.e2e.* のファイルは名前から、旧い名前 試し-<ID>.e2e.* のファイルは中のテスト名「試し <工程>-<ID>」から決める。
// どちらでも決まらないとき(テスト名がないか、工程が 2 つ以上あるとき)と、名前が試しのファイルの形でないときは null。
export function tryFileOwner(name, text = '') {
  // 試しのテストのファイルの名前から、「試し-」と拡張子の間の字を取り出すため
  const rest = String(name).match(/^試し-(.+)\.e2e\.[a-z]+$/u)?.[1];
  if (!rest) return null;
  // 間の字が「<工程>-<ID>」の形のときに、工程と ID に分けるため
  const named = rest.match(/^(単体|結合|総合)-(.+)$/u);
  if (named) return { stage: named[1], id: named[2] };
  // 旧い名前のファイルの中のテスト名「試し <工程>-<ID>」から、ID がファイル名と同じ件の工程を集めるため
  const found = new Set([...String(text).matchAll(/['"`]試し (単体|結合|総合)-([^\s'"`()]+)/gu)].filter((m) => m[2] === rest).map((m) => m[1]));
  return found.size === 1 ? { stage: [...found][0], id: rest } : null;
}
// 工程が決まらない試しのファイルの違反と案内の文。スキルは、このファイルを消さない。
export const TRY_UNKNOWN = '試しのファイルの工程が決まらない(名前を 試し-<工程>-<ID>.e2e.ts に変えるか、e2e のフォルダの外に移す。同じ名前のファイルがあるときは、e2e のフォルダの外に移す)';

export function verbsOf(place, skill) {
  return VERBS.filter(([key]) => place[key].includes(skill)).map(([, word]) => word);
}

// SKILL.md の全体像の「e2e フォルダの置き場:」の表を、定義の places の順で作る。スキルが 1 つも扱いを持たない置き場は入れない。
export function placeTable(skill) {
  if (!layout.skills[skill]) throw new Error(`スキル ${skill} が assets/e2e-layout.json の skills にない。skills にあるスキルの名前(${Object.keys(layout.skills).join('、')})を渡してください。`);
  const rows = layout.places.map((p) => [p, verbsOf(p, skill)]).filter(([, v]) => v.length)
    .map(([p, v]) => `| \`e2e/${p.path}\` | ${p.what} | ${p.owner} | ${v.join('、')} |`);
  return [HEAD, '|---|---|---|---|', ...rows].join('\n');
}

function readSection(text) {
  // Windows の改行で書かれた SKILL.md も、同じ行の並びとして読むため
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.trim() === LABEL);
  if (start < 0) return null;
  const out = [];
  // 表は、行の頭の語のあとから、次の見出し(全体像の「### 開始時の入力」)の手前までにある。
  for (let i = start + 1; i < lines.length && !/^#/.test(lines[i]); i++) if (lines[i].startsWith('|')) out.push(lines[i]);
  return out.join('\n');
}

export function main(argv) {
  const [cmd, arg] = argv;
  try {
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
    console.error('引数の数か形が違う。node scripts/e2e-layout.mjs table "<スキルの名前>" か、check "<SKILL.md のパス>" の形で実行し直してください。');
    return 2;
  } catch (e) {
    // ファイルを読めない失敗(e.code を持つ)の文は直し方を持たないので、直し方を追加する
    console.error(e.code ? `${arg} を読めない(${e.message})。${arg} があるか、読めるかを確かめてから、もう一度実行してください。` : e.message);
    return 2;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる。実在しないパスのときは、import されたものとして扱う
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
