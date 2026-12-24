#!/usr/bin/env node
// 目的: 一式の設定のファイルの形と値を確かめ、外れを全件出す
// 引数: "<一式の設定のファイルのパス>" "<一式のフォルダのパス>"
// 読むもの: 一式の設定のファイル、references/一式の設定.schema.json、.tools/node_modules の Ajv、一式のフォルダの中のファイルとフォルダの名前(中身は開かない。secrets の中は一覧しない)
// 書くもの: なし
// 終了コード: 0 は外れなし。1 は外れがあるか、読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSchemaShape, describeError } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = path.join(HERE, '..', 'references', '一式の設定.schema.json');
// 説明の HTML の名前。一式のフォルダの直下に置くので、載っていないファイルとして数えない
export const PAGE_NAME = 'これだけお読みください.html';
// パスワードを持つファイルの置き場のフォルダの名前。中を一覧しない
const SECRET_DIR = 'secrets';
// 注意事項の章の中身の種類
export const NOTE_BODIES = ['ツール', '箇条書き', 'お願い'];
// http と https の URL の中の文字は、PC のパスとして判定しないので、先に取り除く
const URL_PART = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g;
// 作った人の PC にしかないパスは、受け取る人が開けず、利用者の名前も含むので、ホーム、一時フォルダ、Windows のドライブ(区切りは \ と / の両方)を見つける
const PC_PATH = /\/Users\/|\/home\/|(?<![A-Za-z])[A-Za-z]:[\\/]|~\\|\/tmp\/|\/private\/var\/|\/var\/folders\//;
// チルダとスラッシュで始まるパスは利用者の名前を含まないので、中の tmp や home を判定する前に取り除く。
// パスに使う文字(ひらがなを除く)だけを取り除き、後ろに続く別のパスは残す
const TILDE_PATH = /~\/(?:(?!\p{Script=Hiragana})[\p{L}\p{M}\p{N}._\-/])*/gu;
// 差し込みの名前を、入力する値の宣言と比べ、画面の入力欄と結び付けるため、{{値の名前}} の中の名前を取り出す
export const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;
// < と > で囲んだ、日本語を含む書き方(受け取る AI に値が伝わらない)
const ANGLE_JA = /<[^<>]*[\u3040-\u30ff\u3400-\u9fff][^<>]*>/g;

export const hasPcPath = (text) => PC_PATH.test(String(text).replace(URL_PART, '').replace(TILDE_PATH, ''));

function* strings(value, ptr = '') {
  if (typeof value === 'string') yield [ptr, value];
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) yield* strings(v, `${ptr}/${k}`);
  }
}

const list = (v) => (Array.isArray(v) ? v : []);
const rec = (v) => (v && typeof v === 'object' ? v : {});

// 設定か一式のフォルダを読めないとき(config が null)は、作り直すのでなく、パスを直してもらう
export const nextAction = (config) => (config === null
  ? '理由の行の「直し方:」のとおりに確かめてから、もう一度頼む。'
  : '外れの欄の正しい値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。');

// 一式のフォルダから見た相対パスが、フォルダの外を指すか。「..」で始まる名前のファイルは中にあるので、区切りまで見る
export const isOutside = (inside) => inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside);

// ファイルがない失敗と、権限などで読めない失敗を見分ける
export const isMissing = (e) => e.code === 'ENOENT' || e.code === 'ENOTDIR';

// 戻り値: { config, problems }。config は、読めないときに null。problems は「<欄の場所>: <起きたこと>。直し方: <直し方>」の行の一覧
export function validate(configPath, kitDir) {
  const problems = [];
  let kitReal;
  try {
    kitReal = fs.realpathSync(kitDir);
    if (!fs.statSync(kitReal).isDirectory()) return { config: null, problems: [`一式のフォルダ ${kitDir} がフォルダでない。直し方: 一式のフォルダのパスを確かめる`] };
  } catch (e) {
    return { config: null, problems: [isMissing(e)
      ? `一式のフォルダ ${kitDir} がない。直し方: 一式のフォルダのパスを確かめる`
      : `一式のフォルダ ${kitDir} を読めない(${e.code || e.message})。直し方: 一式のフォルダを読めるようにする`] };
  }
  let config;
  try {
    // 先頭に BOM を持つファイルも JSON として読めるように、BOM を取り除く
    config = JSON.parse(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    return { config: null, problems: [`一式の設定のファイル ${configPath} を JSON として読めない(${e.code || e.name})。直し方: パスと JSON の書き方を確かめる`] };
  }

  const schema = JSON.parse(fs.readFileSync(SCHEMA, 'utf8'));
  problems.push(...checkSchemaShape(schema));
  const { Ajv, addFormats, ajvKeywords } = loadAjv();
  const ajv = new Ajv({ strict: true, allErrors: true });
  addFormats(ajv);
  ajvKeywords(ajv);
  const check = ajv.compile(schema);
  if (!check(config)) {
    for (const e of check.errors) {
      const value = e.keyword === 'enum' ? `(いまの値: ${JSON.stringify(e.data ?? at(config, e.instancePath))})` : '';
      problems.push(describeError(e) + value);
    }
  }

  const c = rec(config);
  const add = (ptr, what, fix) => problems.push(`${ptr}: ${what}。直し方: ${fix}`);

  for (const [ptr, text] of strings(c)) {
    if (hasPcPath(text)) add(ptr, 'PC のパスがある', 'パスを、一式の中の相対パスか、受け取る側の場所を言う言葉にする');
  }

  const unique = (names, ptr) => names.forEach((name, i) => {
    if (typeof name === 'string' && names.indexOf(name) !== i) add(ptr(i), `名前「${name}」が重なる`, '名前を 1 つにする');
  });

  const samples = rec(c.見本);
  const columns = list(samples.列);
  const kinds = list(samples.種類).map((x) => rec(x).名前);
  unique(kinds, (i) => `/見本/種類/${i}/名前`);
  unique(columns, (i) => `/見本/列/${i}`);
  list(samples.項目).forEach((sample, i) => {
    const s = rec(sample);
    if (s.種類 !== undefined && !kinds.includes(s.種類)) add(`/見本/項目/${i}/種類`, `見本の種類にない種類「${s.種類}」`, '見本の種類に同じ名前を足すか、種類を直す');
    if (columns.length && s.列 === undefined) add(`/見本/項目/${i}/列`, '見本に列があるのに欄がない', '列の並びにある列を書く');
    else if (s.列 !== undefined && !columns.includes(s.列)) add(`/見本/項目/${i}/列`, `列の並びにない列「${s.列}」`, '列の並びに同じ名前を足すか、列を直す');
  });

  const notes = list(c.注意事項).map(rec);
  notes.forEach((chapter, i) => {
    const found = NOTE_BODIES.filter((key) => chapter[key] !== undefined);
    if (found.length !== 1) add(`/注意事項/${i}`, `章の中身が ${found.length} つある`, `${NOTE_BODIES.join('、')} のうち、ちょうど 1 つを書く`);
  });

  const paths = [
    ...list(rec(c.渡すもの).項目).flatMap((x, i) => list(rec(x).パス).map((p, j) => [`/渡すもの/項目/${i}/パス/${j}`, p])),
    ...list(samples.項目).map((x, i) => [`/見本/項目/${i}/パス`, rec(x).パス]),
    ...list(rec(c.補足資料).項目).flatMap((x, i) => list(rec(x).パス).map((p, j) => [`/補足資料/項目/${i}/パス/${j}`, p])),
    ...notes.flatMap((n, i) => list(n.お願い).flatMap((x, k) => list(rec(x).見本のパス).map((p, j) => [`/注意事項/${i}/お願い/${k}/見本のパス/${j}`, p]))),
  ];
  // 載せないものは、一式の中になくてもよいので、書き方だけを確かめる
  const omitted = list(c.載せないもの).map((p, i) => [`/載せないもの/${i}`, p]);
  const wellFormed = (ptr, rel) => {
    if (typeof rel !== 'string' || rel === '') return false;
    if (path.posix.isAbsolute(rel) || path.win32.isAbsolute(rel)) {
      add(ptr, `絶対パス(${hasPcPath(rel) ? '値は出さない' : rel})`, '一式のフォルダからの相対パスにする');
      return false;
    }
    // Windows の区切りは、リンクの先がずれるので受け付けない
    if (rel.includes('\\')) { add(ptr, `区切りに \\ がある(${rel})`, '区切りを / にする'); return false; }
    return true;
  };
  for (const [ptr, rel] of omitted) wellFormed(ptr, rel);
  for (const [ptr, rel] of paths) {
    if (!wellFormed(ptr, rel)) continue;
    let real;
    try { real = fs.realpathSync(path.resolve(kitReal, rel)); } catch (e) {
      if (isMissing(e)) add(ptr, `指すファイルかフォルダがない(${rel})`, '一式の中にあるパスにする');
      else add(ptr, `指すファイルかフォルダを読めない(${rel}、${e.code || e.message})`, 'そのパスを読めるようにする');
      continue;
    }
    const inside = path.relative(kitReal, real);
    if (inside === '' || isOutside(inside)) {
      add(ptr, `一式のフォルダ${inside === '' ? 'そのもの' : 'の外'}を指す(${rel})`, '一式の中に置いたものを指す');
    }
  }

  // 一式の中の名前と設定のパスを、同じ形にそろえて比べる(先頭の ./ と末尾の / を除き、濁点の表し方をそろえる)
  const key = (rel) => path.posix.normalize(rel).replace(/\/+$/, '').normalize('NFC');
  const listed = new Set([...paths, ...omitted].map(([, rel]) => rel).filter((rel) => typeof rel === 'string' && rel !== '').map(key));
  for (const [ptr, what, fix] of unlisted(kitReal, listed, configPath)) add(ptr, what, fix);

  const steps = list(rec(c.使い始め方).手順).map(rec);
  const declared = list(c.入力する値).map((x) => rec(x).名前);
  unique(declared, (i) => `/入力する値/${i}/名前`);
  const valueSteps = steps.filter((s) => s.値を入れる === true).length;
  if (valueSteps !== (declared.length ? 1 : 0)) {
    add('/使い始め方/手順', `値を入れる手順が ${valueSteps} つある`, declared.length ? '値を入れる手順を、ちょうど 1 つにする' : '入力する値がないので、値を入れる手順をなくす');
  }
  const used = new Set();
  steps.forEach((step, i) => {
    const text = step.プロンプト;
    if (typeof text !== 'string') return;
    const ptr = `/使い始め方/手順/${i}/プロンプト`;
    for (const [, name] of text.matchAll(PLACEHOLDER)) {
      used.add(name);
      if (!declared.includes(name)) add(ptr, `宣言のない差し込み {{${name}}}`, '入力する値に同じ名前を足すか、差し込みを直す');
    }
    // 対になった差し込みを除いても {{ か }} が残れば、閉じていない差し込みがある
    if (/\{\{|\}\}/.test(text.replace(PLACEHOLDER, ''))) add(ptr, '閉じていない差し込みがある', '{{値の名前}} の形にする');
    for (const [found] of text.matchAll(ANGLE_JA)) add(ptr, `値が伝わらない書き方 ${found}`, '{{値の名前}} の差し込みにする');
  });
  declared.forEach((name, i) => {
    if (typeof name === 'string' && !used.has(name)) add(`/入力する値/${i}`, `どのプロンプトも使わない値「${name}」`, '宣言を消すか、プロンプトに差し込む');
  });

  return { config, problems };
}

// 一式のフォルダにあるのに、設定のどこにも載っていないファイルとフォルダを集める。戻り値は [欄の場所, 起きたこと, 直し方] の並び
function unlisted(kitReal, listed, configPath) {
  const found = [];
  const names = [...listed];
  let configReal = null;
  try { configReal = fs.realpathSync(configPath); } catch {}
  // 一式の中に置いた設定は、載っているとする。下のフォルダに置いても、そのフォルダの中を 1 つずつ見る
  const inKit = configReal === null ? '' : path.relative(kitReal, configReal);
  if (inKit && !inKit.startsWith(`..${path.sep}`) && !path.isAbsolute(inKit)) names.push(inKit.split(path.sep).join('/').normalize('NFC'));
  const known = new Set(names);
  // リンクを通るパスを載せたときは、リンクの先の実体も載っているとする
  for (const name of listed) {
    try { known.add(path.relative(kitReal, fs.realpathSync(path.join(kitReal, name))).split(path.sep).join('/').normalize('NFC')); } catch {}
  }
  const above = [...known];
  const walk = (dir, prefix) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
      found.push([`/${prefix}`, `フォルダを読めない(${e.code || e.message})`, 'そのフォルダを読めるようにする']);
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefix + entry.name;
      const full = path.join(dir, entry.name);
      if (rel.normalize('NFC') === PAGE_NAME.normalize('NFC') || known.has(rel.normalize('NFC'))) continue;
      // シンボリックリンクのフォルダは、たどらない。載っているパスが通るリンクは、載っているとする
      const isDir = entry.isDirectory();
      const passed = above.some((n) => n.startsWith(`${rel.normalize('NFC')}/`));
      if (passed && entry.isSymbolicLink()) continue;
      if (passed && isDir) {
        if (entry.name === SECRET_DIR) found.push([`/${rel}/`, 'パスワードを持つファイルの置き場の、中のファイルだけが載っている', `フォルダ ${rel}/ ごと載せる`]);
        else walk(full, `${rel}/`);
        continue;
      }
      found.push([`/${rel}${isDir ? '/' : ''}`, '一式のフォルダにあるのに、設定のどこにも載っていない', '渡すもの、見本、補足資料のパスに足すか、載せないものに書く']);
    }
  };
  walk(kitReal, '');
  return found;
}

function at(value, ptr) {
  // JSON ポインタは名前の中の / と ~ を ~1 と ~0 で書くので、設定の欄の名前で値を引けるように、元の字に戻す
  return ptr.split('/').slice(1).reduce((v, k) => v?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], value);
}

// スキルのフォルダがリンクで置かれていても、直接の実行と見分けるために、リンクを解いたパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    console.error('理由: 引数が 2 つでない。');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/validate-config.mjs" "<一式の設定のファイルのパス>" "<一式のフォルダのパス>" の形で実行する。');
    process.exit(2);
  }
  let config;
  let problems;
  try {
    ({ config, problems } = validate(args[0], args[1]));
  } catch (e) {
    // Ajv を読めないときの文は「理由:」と「ユーザーが次にすること:」を持つので、2 行に分けてそのまま出す
    console.error(e.message.startsWith('理由: ')
      ? e.message.replace('。ユーザーが次にすること: ', '。\nユーザーが次にすること: ')
      : `理由: 一式の設定を確かめられない(${e.message})。\nユーザーが次にすること: 一式の設定のファイルとスキルのフォルダを読めるかを確かめてから、もう一度頼む。`);
    process.exit(1);
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`理由: 一式の設定に外れが ${problems.length} 件ある(${problems.join(' / ')})`);
    console.error(`ユーザーが次にすること: ${nextAction(config)}`);
    process.exit(1);
  }
  console.log('一式の設定の形と値: 合格');
}
