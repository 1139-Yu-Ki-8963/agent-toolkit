#!/usr/bin/env node
// 目的: 入力の定義を、確かめる、新しく組み立てる、直しを当てる関数と、欄の名前と、references の形との比べを持つ
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: 資料のフォルダの下のファイルの有無(中身は読まない)、references の形のファイル、.tools/node_modules の Ajv
// 書くもの: なし
// 終了コード: なし
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSchemaShape, describeError, judgeSync, loadAjv } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

// 入力の定義の JSON の欄の名前、欄が取る値、画面の名前、することの選択肢
export const F = {
  chat: 'チャットで渡す情報',
  folders: '資料のフォルダ',
  values: 'パスの中の値',
  mapping: '資料との対応',
  rules: 'テストの決めごと',
};
export const HOW = ['チャットで渡す', '業務の流れのページから', 'フォルダにあるものを全部'];
export const SCREEN_NAME = '入力の定義を確かめる.html';
export const ACTIONS = ['確かめる', '新しく作る', '直す', '画面を作り直す'];

// 読んだ JSON の中身を references の形のファイルと Ajv で比べる
// 定義は先頭に BOM を持つことがあり、直しを当てたあとの中身はファイルにないので、確かめる.mjs の形 のコマンドでなく、読んだ値を渡して確かめる
export function shapeErrors(data, name) {
  const schema = JSON.parse(fs.readFileSync(スキル.part(fileURLToPath(new URL(`../references/${name}.schema.json`, import.meta.url))), 'utf8'));
  const broken = checkSchemaShape(schema);
  if (broken.length) return broken.map((text) => ({ kind: '形のファイルの不備', text }));
  const { Ajv } = loadAjv();
  const validate = new Ajv({ strict: true, allErrors: true }).compile(schema);
  return validate(data) ? [] : validate.errors.map((e) => ({ kind: e.keyword, rule: e.schemaPath, choices: e.params.allowedValues, text: describeError(e) }));
}

// 確かめる.mjs の Error は、理由と次にすることを 1 行に持つので、2 つに分けて標準エラーの 2 行にそろえる
export function reasonLines(e, next) {
  // 理由の中にも句点が入ることがあるので、句点でなく、決まった 2 つの見出しの間を取り出す
  const m = e.message.match(/^理由: (.*)。ユーザーが次にすること: (.*)$/s);
  return m ? 止まる文(m[1], m[2]) : 止まる文(e.message, next);
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createDefinition(voc) {
  return {
    [F.chat]: voc['チャットで渡す情報'].map((c) => ({ '情報': c['情報'], '必須': c['必須'] })),
    [F.folders]: {},
    [F.values]: [{ '値': '{業務}', '決まり方': 'チャットで渡す' }],
    [F.mapping]: Object.fromEntries(voc['工程'].map((p) => [p, voc['求める情報'][p].map((i) => ({ '情報': i['名前'], '資料': [] }))])),
    [F.rules]: Object.fromEntries(voc['工程'].map((p) => [p, []])),
  };
}

// 外れの文に添える、選べる名前の並び
// 形の壊れた欄は、使う人が JSON を開かずに直せるように、欄を作り直す直しを案内する
export const remake = (field) => `直し「欄を作り直す」(${JSON.stringify({ '直し': '欄を作り直す', '欄': field })})で、欄「${field}」を、新しく作ったときの中身に戻す`;
// 欄の中の 1 か所だけが壊れているときに、ほかの中身を残して消す直しを案内する。場所は、JSON ポインタ(RFC 6901)で書くので、~ と / を置き換える
const pointer = (keys) => keys.map((k) => '/' + String(k).replace(/~/g, '~0').replace(/\//g, '~1')).join('');
export const drop = (...keys) => `直し「場所を消す」(${JSON.stringify({ '直し': '場所を消す', '場所': pointer(keys) })})で消す`;
// 形の外れの場所から、消すと形に合う場所を決める。必須の欄だけを消すと欄が足りない外れになるので、その欄を持つ行ごと消す
const ROW_KEYS = ['情報', '資料', '種類', 'パス', '値', '決まり方', '決めごと'];
export function repairOf(place) {
  // JSON ポインタの書き方では「~1」が「/」、「~0」が「~」を表す。「~1」を先に戻さないと、「~01」を「/」に戻してしまう
  const keys = place.split('/').slice(1).map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (keys.length < 2 || keys[0] === F.chat) return remake(keys[0]);
  return drop(...(keys.length > 2 && ROW_KEYS.includes(keys.at(-1)) ? keys.slice(0, -1) : keys));
}

// 定義を確かめる(合否は 決まり/定義の確かめ.sql が決める)。errors は外れ、notes は「確かめていない」
export function validate(def, voc, baseDir) {
  const r = judgeSync({ rules: fileURLToPath(new URL('決まり/定義の確かめ.sql', import.meta.url)), inputs: { 定義: { 中身: def }, 言葉: { 中身: voc }, 場所: { 値: path.resolve(baseDir) } } });
  return { errors: r.問題.map((p) => `${p.理由}。直し方: ${p.直し方}`), notes: r.知らせ };
}

// 直しの種類。必須の欄と任意の欄は、形のファイルだけが持つ
export const FIXES = JSON.parse(fs.readFileSync(new URL('../references/直し.schema.json', import.meta.url), 'utf8')).items.oneOf.map((o) => o.properties['直し'].const);

// 壊れた定義を、ほかの直しを当てられる形に戻す直し
const REPAIRS = ['欄を作り直す', '場所を消す'];

// 直しを 1 件、今の定義に当てられるかは 決まり/直しの確かめ.sql が決める。当てられないときは {場所: 断る前に作る並びの数, 理由}
const refusal = (def, fix, voc) => judgeSync({ rules: fileURLToPath(new URL('決まり/直しの確かめ.sql', import.meta.url)), inputs: { 定義: { 中身: def }, 直し: { 中身: fix }, 言葉: { 中身: voc } } }).問題[0];

// 壊れた所を戻す直しだけを当てる。直しは、直し.schema.json の形に合うものを受け取る。並べた順によらず、ほかの直しより先に当てる。場所は、どの直しも当てる前の定義の場所として読む(前の直しで番号がずれないようにするため)
export function repair(source, fixes, voc) {
  const def = structuredClone(source);
  const errors = [];
  const removed = [];
  const fresh = createDefinition(voc);
  const spots = [];
  fixes.forEach((fix, i) => {
    if (!REPAIRS.includes(fix['直し'])) return;
    // 定義が null のときに、定義にない欄の直しは、例外で止まる(元の動きと同じ)
    if (fix['直し'] === '欄を作り直す' && !Object.hasOwn(fresh, fix['欄'])) Object.hasOwn(def, fix['欄']);
    const no = refusal(def, fix, voc);
    if (no) return errors.push(`直しの ${i + 1} 件目: ${no.理由}`);
    if (fix['直し'] === '欄を作り直す') {
      const field = fix['欄'];
      return spots.push({ place: pointer([field]), owner: def, key: field, value: fresh[field] });
    }
    // JSON ポインタの書き方では「~1」が「/」、「~0」が「~」を表す。「~1」を先に戻さないと、「~01」を「/」に戻してしまう
    const keys = fix['場所'].split('/').slice(1).map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
    let owner = def;
    for (const k of keys.slice(0, -1)) owner = owner !== null && typeof owner === 'object' && Object.hasOwn(owner, k) ? owner[k] : undefined;
    spots.push({ place: fix['場所'], owner, key: keys.at(-1) });
  });
  const GONE = Symbol('消した要素');
  for (const { place, owner, key, value } of spots) {
    if (Object.hasOwn(owner, key) && owner[key] !== GONE && JSON.stringify(owner[key]) !== JSON.stringify(value)) removed.push(`${place}: ${JSON.stringify(owner[key])}`);
    if (value !== undefined) owner[key] = value;
    else if (Array.isArray(owner)) owner[key] = GONE;
    else delete owner[key];
  }
  // 並びの要素は、番号がずれないように印を付けておき、最後にまとめて除く
  for (const { owner } of spots) if (Array.isArray(owner)) owner.splice(0, owner.length, ...owner.filter((x) => x !== GONE));
  return { def, errors, removed };
}

// 直しを順に当てる。直しは、直し.schema.json の形に合うものを受け取る。元の定義は変えずに、当てたあとの定義と外れを返す
export function applyFixes(source, fixes, voc) {
  const def = structuredClone(source);
  const errors = [];
  const broken = refusal(def, {}, voc);
  if (broken) return { def, errors: [broken.理由] };
  const obj = (k) => (isObj(def[k]) ? def[k] : (def[k] = {}));
  const list = (o, k) => (Array.isArray(o[k]) ? o[k] : (o[k] = []));
  fixes.forEach((fix, i) => {
    const kind = fix['直し'];
    if (REPAIRS.includes(kind)) return;
    const phase = fix['工程'];
    const no = refusal(def, fix, voc);
    const rowsOf = () => list(obj(F.mapping), phase).filter((r) => isObj(r) && r['情報'] === fix['情報']);
    const ensureRow = () => rowsOf()[0] ?? (list(obj(F.mapping), phase).push({ '情報': fix['情報'], '資料': [] }), rowsOf()[0]);
    const same = (d) => isObj(d) && d['パス'] === fix['パス'] && (d['見出し'] ?? '') === (fix['見出し'] ?? '');
    if (no) {
      // 断る直しでも、見た並びは空で作る(あとの確かめに渡る定義の形を、当てる直しと同じにするため)
      const docs = [() => list(obj(F.mapping), phase)];
      const touch = { 資料を足す: docs, 資料を消す: docs, 決めを替える: [() => list(obj(F.rules), phase)], 種類を消す: [() => obj(F.mapping), () => obj(F.folders)], パスの中の値を足す: [() => list(def, F.values)], パスの中の値を消す: [() => list(def, F.values), () => obj(F.mapping)] };
      for (const make of (touch[kind] ?? []).slice(0, Number(no.場所))) make();
      return errors.push(`直しの ${i + 1} 件目: ${no.理由}`);
    }

    if (kind === '資料を足す') {
      const doc = { '種類': fix['種類'], 'パス': fix['パス'] };
      if (fix['見出し']) doc['見出し'] = fix['見出し'];
      list(ensureRow(), '資料').push(doc);
    } else if (kind === '資料を消す') {
      const hits = rowsOf().flatMap((r) => (r['資料'] ?? []).filter((d) => same(d) && (!fix['種類'] || d['種類'] === fix['種類'])).map((d) => [r, d]));
      // 種類まで同じ資料はどれを消しても同じなので、1 件だけを消す
      const [row, doc] = hits[0];
      row['資料'].splice(row['資料'].indexOf(doc), 1);
    } else if (kind === '備考を書く') {
      if (fix['備考']) ensureRow()['備考'] = fix['備考'];
      else for (const r of rowsOf()) delete r['備考'];
    } else if (kind === '決めを替える') {
      const rule = voc['決めごと'][phase].find((x) => x['名前'] === fix['決めごと']);
      const rows = list(obj(F.rules), phase);
      const at = rows.findIndex((r) => isObj(r) && r['決めごと'] === fix['決めごと']);
      if (!fix['決め'] || fix['決め'] === rule['既定']) { if (at >= 0) rows.splice(at, 1); return; }
      const row = { '決めごと': fix['決めごと'], '値': fix['決め'] };
      if (fix['根拠']) row['根拠'] = fix['根拠'];
      if (at >= 0) rows[at] = row; else rows.push(row);
    } else if (kind === 'フォルダを書く') {
      obj(F.folders)[fix['種類']] = fix['フォルダ'];
    } else if (kind === '種類を消す') {
      // 元の動きと同じく、資料との対応がない定義には、空の組を作る
      obj(F.mapping);
      delete obj(F.folders)[fix['種類']];
    } else if (kind === 'パスの中の値を足す') {
      const rows = list(def, F.values);
      rows.push({ '値': fix['値'], '決まり方': fix['決まり方'] });
    } else {
      const rows = list(def, F.values);
      const at = rows.findIndex((v) => v?.['値'] === fix['値']);
      obj(F.mapping);
      rows.splice(at, 1);
    }
  });
  return { def, errors };
}
