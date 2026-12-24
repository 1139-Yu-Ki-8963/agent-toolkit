#!/usr/bin/env node
// 目的: 一式の設定のファイルの形と値を確かめ、外れを全件出す
// 引数: "<一式の設定のファイルのパス>" "<一式のフォルダのパス>"
// 読むもの: 一式の設定のファイル、references/一式の設定.schema.json、.tools/node_modules の Ajv、設定が指すファイルとフォルダの有無(中身は開かない)
// 書くもの: なし
// 終了コード: 0 は外れなし。1 は外れがあるか、読めない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSchemaShape, describeError } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = path.join(HERE, '..', 'references', '一式の設定.schema.json');
export const BANNED_WORDS = ['まだ', '残って', '確かめていない', '作成中'];
export const REQUIRED_ITEMS = ['git', 'アプリ', 'テスト用の DB'];
// http と https の URL の中の文字は、PC のパスとして判定しないので、先に取り除く
const URL_PART = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g;
// ホーム、一時フォルダ、Windows のドライブ(区切りは \ と / の両方)
const PC_PATH = /\/Users\/|\/home\/|(?<![A-Za-z])[A-Za-z]:[\\/]|~\\|\/tmp\/|\/private\/var\/|\/var\/folders\//;
// チルダとスラッシュで始まるパスは利用者の名前を含まないので、中の tmp や home を判定する前に取り除く。
// パスに使う文字(ひらがなを除く)だけを取り除き、後ろに続く別のパスは残す
const TILDE_PATH = /~\/(?:(?!\p{Script=Hiragana})[\p{L}\p{M}\p{N}._\-/])*/gu;
// {{値の名前}} の形の差し込みを拾い、中の名前を取り出す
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

// 戻り値: { config, problems }。problems は「<欄の場所>: <起きたこと>。直し方: <直し方>」の行の一覧
export function validate(configPath, kitDir) {
  const problems = [];
  let kitReal;
  try {
    kitReal = fs.realpathSync(kitDir);
    if (!fs.statSync(kitReal).isDirectory()) throw new Error('フォルダでない');
  } catch {
    return { config: null, problems: [`一式のフォルダ ${kitDir} がない。直し方: 一式のフォルダのパスを確かめる`] };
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
    for (const word of BANNED_WORDS) {
      if (text.includes(word)) add(ptr, `書かない語「${word}」がある`, '事実を言う文にする');
    }
  }

  list(c.渡すスキル).forEach((skill, i) => {
    const s = rec(skill);
    const later = s.扱い === '実行のあとに使う';
    if (later && s.頼み方 === undefined) add(`/渡すスキル/${i}/頼み方`, '扱いが「実行のあとに使う」なのに欄がない', '頼み方を書く');
    if (!later && s.頼み方 !== undefined) add(`/渡すスキル/${i}/頼み方`, '扱いが「実行のあとに使う」でないのに欄がある', '欄を消すか、扱いを直す');
  });

  const scope = rec(c.確かめた範囲);
  const kinds = list(c.見本の種類).map((x) => rec(x).名前);
  kinds.forEach((name, i) => {
    if (kinds.indexOf(name) !== i) add(`/見本の種類/${i}/名前`, `名前「${name}」が重なる`, '名前を 1 つにする');
  });
  list(c.見本).forEach((sample, i) => {
    const s = rec(sample);
    if (s.種類 !== undefined && !kinds.includes(s.種類)) add(`/見本/${i}/種類`, `見本の種類にない種類「${s.種類}」`, '見本の種類に同じ名前を足すか、種類を直す');
    if (s.工程 !== undefined && !list(scope.工程).includes(s.工程)) add(`/見本/${i}/工程`, `確かめた範囲にない工程「${s.工程}」`, '確かめた範囲の工程のどれかにする');
    if (s.業務の名前 !== undefined && !list(scope.業務).includes(s.業務の名前)) add(`/見本/${i}/業務の名前`, `確かめた範囲にない業務「${s.業務の名前}」`, '確かめた範囲の業務のどれかにする');
  });

  const paths = [
    ...list(c.見本).map((x, i) => [`/見本/${i}/パス`, rec(x).パス]),
    ...list(c.補足資料).flatMap((x, i) => list(rec(x).パス).map((p, j) => [`/補足資料/${i}/パス/${j}`, p])),
    ...list(c.資料へのお願い).flatMap((x, i) => list(rec(x).見本のパス).map((p, j) => [`/資料へのお願い/${i}/見本のパス/${j}`, p])),
  ];
  // 説明のページは「置く場所へは、設置のプロンプトが写します」と書くので、補足資料のパスか、その上のフォルダが設置のプロンプトにあることを確かめる
  const setup = rec(c.プロンプト).設置;
  if (typeof setup === 'string') {
    for (const [i, x] of list(c.補足資料).entries()) {
      for (const [j, rel] of list(rec(x).パス).entries()) {
        if (typeof rel !== 'string' || rel === '') continue;
        // フォルダのパスの末尾の / を除き、空の名前の部分を作らない
        const parts = rel.replace(/\/$/, '').split('/');
        const names = parts.map((_, n) => parts.slice(0, n + 1).join('/') + (n + 1 < parts.length || rel.endsWith('/') ? '/' : ''));
        if (!names.some((name) => setup.includes(name))) add(`/補足資料/${i}/パス/${j}`, `設置のプロンプトが写さない(${rel})`, '設置のプロンプトに、このパスか、その上のフォルダを書く');
      }
    }
  }
  for (const [ptr, rel] of paths) {
    if (typeof rel !== 'string' || rel === '') continue;
    if (path.posix.isAbsolute(rel) || path.win32.isAbsolute(rel)) {
      add(ptr, `絶対パス(${hasPcPath(rel) ? '値は出さない' : rel})`, '一式のフォルダからの相対パスにする');
      continue;
    }
    // Windows の区切りは、リンクの先がずれるので受け付けない
    if (rel.includes('\\')) { add(ptr, `区切りに \\ がある(${rel})`, '区切りを / にする'); continue; }
    let real;
    try { real = fs.realpathSync(path.resolve(kitReal, rel)); } catch { add(ptr, `指すファイルかフォルダがない(${rel})`, '一式の中にあるパスにする'); continue; }
    const inside = path.relative(kitReal, real);
    if (inside === '' || inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
      add(ptr, `一式のフォルダの外を指す(${rel})`, '一式の中に置いたものを指す');
    }
  }

  const names = list(c.用意するもの).map((x) => rec(x).名前);
  for (const need of REQUIRED_ITEMS) {
    if (!names.includes(need)) add('/用意するもの', `「${need}」の行がない`, `名前が「${need}」の行を足す`);
  }

  const declared = list(c.入力する値).map((x) => rec(x).名前);
  declared.forEach((name, i) => {
    if (declared.indexOf(name) !== i) add(`/入力する値/${i}/名前`, `名前「${name}」が重なる`, '名前を 1 つにする');
  });
  const used = new Set();
  for (const [key, text] of Object.entries(rec(c.プロンプト))) {
    if (typeof text !== 'string') continue;
    const ptr = `/プロンプト/${key}`;
    for (const [, name] of text.matchAll(PLACEHOLDER)) {
      used.add(name);
      if (!declared.includes(name)) add(ptr, `宣言のない差し込み {{${name}}}`, '入力する値に同じ名前を足すか、差し込みを直す');
    }
    // 対になった差し込みを除いても {{ か }} が残れば、閉じていない差し込みがある
    if (/\{\{|\}\}/.test(text.replace(PLACEHOLDER, ''))) add(ptr, '閉じていない差し込みがある', '{{値の名前}} の形にする');
    for (const [found] of text.matchAll(ANGLE_JA)) add(ptr, `値が伝わらない書き方 ${found}`, '{{値の名前}} の差し込みにする');
  }
  declared.forEach((name, i) => {
    if (typeof name === 'string' && !used.has(name)) add(`/入力する値/${i}`, `どのプロンプトも使わない値「${name}」`, '宣言を消すか、プロンプトに差し込む');
  });

  return { config, problems };
}

function at(value, ptr) {
  // JSON ポインタの ~1 と ~0 を、元の / と ~ に戻す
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
  let problems;
  try {
    ({ problems } = validate(args[0], args[1]));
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
    console.error('ユーザーが次にすること: 外れの欄の正しい値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。');
    process.exit(1);
  }
  console.log('一式の設定の形と値: 合格');
}
