#!/usr/bin/env node
// 目的: JSON の形(JSON Schema)の確かめを、メモリの中だけの DB の表「受け渡し」の CHECK 制約で行う。制約「形に合う」が、形に外れた中身の登録を止め、外れの一覧を返す
// 引数: なし(部品として読み込む。形を組む(形) は、値を受け取り { 合う, 外れ } を返す関数を返す)
// 読むもの: 呼ぶ側が渡した形と値
// 書くもの: なし
// 終了コード: なし。形が、この部品の知らない決まりを持つときは、Error を投げる
// 外れの 1 件は { keyword, instancePath, schemaPath, message, params }。文は、まとめ.sql/形の外れの問題.sql が作る

import { isIPv6 } from 'node:net';

const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
// 形の中の場所に書く欄の名前。「/」と「~」を替え、% の形で書く
const 場所の名 = (s) => encodeURIComponent(esc(s));
// 中に $ref を持つか。持つ形を指す所は、外れの場所を # から書く
const 指すか = (s) => s !== null && typeof s === 'object' && (Object.hasOwn(s, '$ref') || Object.values(s).some(指すか));
const 辞書か = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const 同じ = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((x) => Object.hasOwn(b, x) && 同じ(a[x], b[x]));
};
const 型か = {
  string: (v) => typeof v === 'string', number: (v) => typeof v === 'number' && Number.isFinite(v), integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean', null: (v) => v === null, array: Array.isArray, object: 辞書か,
};
const 日付か = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return false; const [, y, mo, d] = m.map(Number); return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(2000 + (y % 400), mo, 0)).getUTCDate(); };
// URI(RFC 3986): 決まった字だけを持ち、% の後ろが 16 進の 2 桁で、「名前:」で始まる。「//」があるときは、ホストとポートを持てる
const 字 = "(?:[a-zA-Z0-9\\-._~!$&'()*+,;=]|%[0-9a-fA-F]{2})";
const URIの形 = new RegExp(`^[a-zA-Z][a-zA-Z0-9+\\-.]*:(?:/?/(?:(?:${字}|:)*@)?(?:\\[([0-9a-fA-F:.]+)\\]|${字}*)(?::[0-9]*)?(?:/(?:${字}|[:@])*)*|/(?:(?:${字}|[:@])+(?:/(?:${字}|[:@])*)*)?|(?:${字}|[:@])+(?:/(?:${字}|[:@])*)*)(?:\\?(?:${字}|[:@/?])*)?(?:#(?:${字}|[:@/?])*)?$`);
const 書式 = { date: 日付か, uri: (s) => { const m = URIの形.exec(s); return m !== null && (m[1] === undefined || isIPv6(m[1])); } };
// 説明だけの決まり(値を調べない)
const 説明 = new Set(['$schema', '$id', '$comment', '$defs', 'definitions', 'title', 'description', 'default', 'examples', 'then', 'else', 'type']);

// 型ごとの決まり。1 件が [決まりの名前, 調べる関数(決まりの値, 値, 所)]
const 数の決まり = [
  ['maximum', (n, v, c) => v <= n || c.外れ({ comparison: '<=', limit: n }, `must be <= ${n}`)],
  ['minimum', (n, v, c) => v >= n || c.外れ({ comparison: '>=', limit: n }, `must be >= ${n}`)],
  ['exclusiveMaximum', (n, v, c) => v < n || c.外れ({ comparison: '<', limit: n }, `must be < ${n}`)],
  ['exclusiveMinimum', (n, v, c) => v > n || c.外れ({ comparison: '>', limit: n }, `must be > ${n}`)],
];
const 字の決まり = [
  ['maxLength', (n, v, c) => [...v].length <= n || c.外れ({ limit: n }, `must NOT have more than ${n} characters`)],
  ['minLength', (n, v, c) => [...v].length >= n || c.外れ({ limit: n }, `must NOT have fewer than ${n} characters`)],
  ['pattern', (p, v, c) => c.式(p).test(v) || c.外れ({ pattern: p }, `must match pattern "${p}"`)],
  ['format', (f, v, c) => 書式[f](v) || c.外れ({ format: f }, `must match format "${f}"`)],
];
const どの型でも = [
  ['$ref', (r, v, c) => { const s = c.指す(r); c.中(s, v, c.道, 指すか(s) ? '#' : r); }],
  ['const', (x, v, c) => 同じ(x, v) || c.外れ({ allowedValue: x }, 'must be equal to constant')],
  ['enum', (x, v, c) => x.some((y) => 同じ(y, v)) || c.外れ({ allowedValues: x }, 'must be equal to one of the allowed values')],
  ['not', (s, v, c) => !c.試す(s, v, '').合う || c.外れ({}, 'must NOT be valid')],
  ['anyOf', (ss, v, c) => { const r = ss.map((s, i) => c.試す(s, v, `/${i}`)); if (r.some((x) => x.合う)) return; r.forEach((x) => c.足す(x.外れ)); c.外れ({}, 'must match a schema in anyOf'); }],
  ['oneOf', (ss, v, c) => {
    if (c.形.discriminator) return;
    const r = [], 合った = [];
    for (const [i, s] of ss.entries()) { const x = c.試す(s, v, `/${i}`); r.push(x); if (x.合う) 合った.push(i); if (合った.length > 1) break; }
    if (合った.length === 1) return;
    r.forEach((x) => c.足す(x.外れ));
    c.外れ({ passingSchemas: 合った.length ? 合った : null }, 'must match exactly one schema in oneOf');
  }],
  ['allOf', (ss, v, c) => ss.forEach((s, i) => c.中(s, v, c.道, `${c.形道}/${i}`))],
  ['if', (s, v, c) => {
    const 枝 = c.試す(s, v, '').合う ? 'then' : 'else';
    if (c.形[枝] === undefined) return;
    const x = c.試す(c.形[枝], v, '', `${c.親道}/${枝}`);
    if (!x.合う) { c.足す(x.外れ); c.外れ({ failingKeyword: 枝 }, `must match "${枝}" schema`); }
  }],
];
const 並びの決まり = [
  ['maxItems', (n, v, c) => v.length <= n || c.外れ({ limit: n }, `must NOT have more than ${n} items`)],
  ['minItems', (n, v, c) => v.length >= n || c.外れ({ limit: n }, `must NOT have fewer than ${n} items`)],
  ['uniqueItems', (b, v, c) => {
    if (!b) return;
    // 要素が字、数、真偽、空だけの形は、後ろから見て、前に見た同じ値と組にする
    const 型 = [].concat(c.形.items?.type ?? []);
    if (型.length && !型.some((t) => t === 'array' || t === 'object')) {
      const 見た = new Map();
      for (let i = v.length - 1; i >= 0; i--) {
        if (!型.some((t) => 型か[t](v[i]))) continue;
        if (見た.has(v[i])) { const j = 見た.get(v[i]); c.外れ({ i, j }, `must NOT have duplicate items (items ## ${j} and ${i} are identical)`); return; }
        見た.set(v[i], i);
      }
      return;
    }
    for (let i = v.length - 1; i > 0; i--) for (let j = i - 1; j >= 0; j--) if (同じ(v[i], v[j])) { c.外れ({ i, j }, `must NOT have duplicate items (items ## ${j} and ${i} are identical)`); return; }
  }],
  ['items', (s, v, c) => v.forEach((x, i) => c.中(s, x, `${c.道}/${i}`, c.形道))],
];
const 欄の決まり = [
  ['maxProperties', (n, v, c) => Object.keys(v).length <= n || c.外れ({ limit: n }, `must NOT have more than ${n} properties`)],
  ['minProperties', (n, v, c) => Object.keys(v).length >= n || c.外れ({ limit: n }, `must NOT have fewer than ${n} properties`)],
  ['required', (ks, v, c) => { for (const k of ks) if (v[k] === undefined) c.外れ({ missingProperty: k }, `must have required property '${k}'`); }],
  ['propertyNames', (s, v, c) => { for (const k of Object.keys(v)) { const x = c.試す(s, k, ''); if (!x.合う) { x.外れ.forEach((e) => { e.propertyName = k; }); c.足す(x.外れ); c.外れ({ propertyName: k }, 'property name must be valid'); } } }],
  ['additionalProperties', (s, v, c) => {
    if (s === true) return;
    const 式 = Object.keys(c.形.patternProperties ?? {}).map((p) => c.式(p));
    for (const k of Object.keys(v)) {
      if (Object.hasOwn(c.形.properties ?? {}, k) || 式.some((r) => r.test(k))) continue;
      if (s === false) c.外れ({ additionalProperty: k }, 'must NOT have additional properties');
      else c.中(s, v[k], `${c.道}/${esc(k)}`, c.形道);
    }
  }],
  ['properties', (ps, v, c) => { for (const [k, s] of Object.entries(ps)) if (v[k] !== undefined) c.中(s, v[k], `${c.道}/${esc(k)}`, `${c.形道}/${場所の名(k)}`); }],
  ['patternProperties', (ps, v, c) => { for (const [p, s] of Object.entries(ps)) for (const k of Object.keys(v)) if (c.式(p).test(k)) c.中(s, v[k], `${c.道}/${esc(k)}`, `${c.形道}/${場所の名(p)}`); }],
  // 欄の値で枝を 1 つに決める oneOf。決まった枝の外れだけを出す
  ['discriminator', ({ propertyName: 欄 }, v, c) => {
    const 値 = v[欄];
    if (typeof 値 !== 'string') { c.外れ({ error: 'tag', tag: 欄, tagValue: 値 }, `tag "${欄}" must be string`); return; }
    const i = c.形.oneOf.findIndex((s) => { const x = s.properties[欄]; return x.const === 値 || x.enum?.includes(値); });
    if (i < 0) c.外れ({ error: 'mapping', tag: 欄, tagValue: 値 }, `value of tag "${欄}" must be in oneOf`);
    else c.中(c.形.oneOf[i], v, c.道, `${c.親道}/oneOf/${i}`);
  }],
];
const 組 = [['number', 数の決まり], ['string', 字の決まり], [null, どの型でも], ['array', 並びの決まり], ['object', 欄の決まり]];
const 知っている = new Set([...説明, ...組.flatMap(([, 決まり]) => 決まり.map(([名]) => 名))]);
// 組の型に当たるか(integer は number の組で調べる)
const 組の型 = (t) => (t === 'integer' ? 'number' : t);

// 形が、この部品の知る決まりだけでできているかを調べる
function 決まりを調べる(根, 指す, 式) {
  const 見る = (s) => {
    if (typeof s === 'boolean') return;
    if (!辞書か(s)) throw new Error('schema must be object or boolean');
    for (const [k, x] of Object.entries(s)) {
      if (!知っている.has(k)) throw new Error(`strict mode: unknown keyword: "${k}"`);
      if (['items', 'additionalProperties', 'not', 'if', 'then', 'else', 'propertyNames'].includes(k)) 見る(x);
      if (['allOf', 'anyOf', 'oneOf'].includes(k)) x.forEach(見る);
      if (['properties', 'patternProperties', '$defs', 'definitions'].includes(k)) Object.values(x).forEach(見る);
      if (k === 'patternProperties') Object.keys(x).forEach(式);
      if (k === 'pattern') 式(x);
      if (k === '$ref') 指す(x);
      if (k === 'format' && !書式[x]) throw new Error(`unknown format "${x}" ignored in schema at path "#"`);
      if (k === 'type' && ![].concat(x).every((t) => 型か[t])) throw new Error('schema is invalid: type must be a known type');
    }
  };
  見る(根);
}

function 外れを集める(根, 値, 指す, 式) {
  const 中 = (形, v, 道, 形道, 出) => {
    if (形 === true) return;
    if (形 === false) { 出.push({ instancePath: 道, schemaPath: `${形道}/false schema`, keyword: 'false schema', params: {}, message: 'boolean schema is false' }); return; }
    const 型 = 形.type === undefined ? [] : [].concat(形.type);
    const 型の外れ = () => 出.push({ instancePath: 道, schemaPath: `${形道}/type`, keyword: 'type', params: { type: Array.isArray(形.type) ? 形.type : 形.type }, message: `must be ${型.join(',')}` });
    const 合う型 = 型.some((t) => 型か[t](v));
    // 型が 1 つで、その型の決まりがあるときは、その型の決まりの位置で、型の外れを出す
    const 後で = 型.length === 1 && 組.some(([g, 決まり]) => g === 型[0] && 決まり.some(([名]) => 形[名] !== undefined));
    if (型.length && !合う型 && !後で) 型の外れ();
    for (const [g, 決まり] of 組) {
      if (g !== null && !決まり.some(([名]) => 形[名] !== undefined)) continue;
      if (g !== null && !型か[g](v)) { if (後で && g === 型[0]) 型の外れ(); continue; }
      for (const [名, 調べる] of 決まり) {
        if (形[名] === undefined) continue;
        const 所 = {
          形, 道, 形道: `${形道}/${名}`, 親道: 形道, 指す, 式,
          外れ: (params, message) => { 出.push({ instancePath: 道, schemaPath: `${形道}/${名}`, keyword: 名, params, message }); },
          中: (s, x, p, sp) => 中(s, x, p, sp, 出),
          試す: (s, x, 後ろ, sp = `${形道}/${名}${後ろ}`) => { const 外れ = []; 中(s, x, 道, sp, 外れ); return { 合う: 外れ.length === 0, 外れ }; },
          足す: (外れ) => { 出.push(...外れ); },
        };
        調べる(形[名], v, 所);
      }
    }
  };
  const 出 = [];
  中(根, 値, '', '#', 出);
  return 出;
}

// DB を開く関数を受け取り、形を組む関数を返す。DB は、使うときに 1 回だけ開く
export function 形の制約(開く) {
  let 登録;
  const 今 = {};
  const 用意 = () => {
    const db = 開く(':memory:');
    db.function('形の外れの数', (中身) => { 今.外れ = 外れを集める(今.形, JSON.parse(中身), 今.指す, 今.式); return 今.外れ.length; });
    db.exec('CREATE TABLE 受け渡し(中身 TEXT NOT NULL, CONSTRAINT 形に合う CHECK (形の外れの数(中身) = 0)) STRICT');
    const 入れる = db.prepare('INSERT INTO 受け渡し(中身) VALUES(?)'), 空にする = db.prepare('DELETE FROM 受け渡し');
    return (字) => { try { 入れる.run(字); 空にする.run(); return true; } catch (e) { if (!/CHECK constraint failed: 形に合う/.test(e.message)) throw e; return false; } };
  };
  return (形) => {
    const 式の控え = new Map();
    const 式 = (p) => { if (!式の控え.has(p)) 式の控え.set(p, new RegExp(p, 'u')); return 式の控え.get(p); };
    const 指す = (r) => {
      let s = r.startsWith('#') ? 形 : undefined;
      for (const k of r.slice(1).split('/').slice(1)) s = s?.[decodeURIComponent(k).replace(/~1/g, '/').replace(/~0/g, '~')];
      if (s === undefined) throw new Error(`can't resolve reference ${r} from id #`);
      return s;
    };
    決まりを調べる(形, 指す, 式);
    return (値) => {
      登録 ??= 用意();
      Object.assign(今, { 形, 指す, 式, 外れ: [] });
      const 合う = 登録(JSON.stringify(値) ?? 'null');
      return { 合う, 外れ: 今.外れ };
    };
  };
}
