#!/usr/bin/env node
// 目的: 入力の定義を、確かめる、新しく組み立てる、直しを当てる関数を持つ
// 引数: なし(ほかのスクリプトが import する)
// 読むもの: 資料のフォルダの下のファイルの有無(中身は読まない)
// 書くもの: なし
// 終了コード: なし
import fs from 'node:fs';
import path from 'node:path';
import { F, HOW } from './field-names.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v !== '';
// macOS のファイルの名前は、濁点を別の文字に分けた形で返ることがあるので、合わせた形にそろえてから比べる
const nfc = (s) => s.normalize('NFC');

export function createDefinition(voc) {
  return {
    [F.chat]: voc['チャットで渡す情報'].map((c) => ({ '情報': c['情報'], '必須': c['必須'] })),
    [F.folders]: {},
    [F.values]: [{ '値': '{業務}', '決まり方': 'チャットで渡す' }],
    [F.mapping]: Object.fromEntries(voc['工程'].map((p) => [p, voc['求める情報'][p].map((i) => ({ '情報': i['名前'], '資料': [] }))])),
    [F.rules]: Object.fromEntries(voc['工程'].map((p) => [p, []])),
  };
}

// パスの 1 区切りを、{名前} が何にでも当たる正規表現にする。名前の中の . や ( を正規表現の記号と取り違えないように、逆斜線を付ける
const segmentRe = (seg) => new RegExp('^' + nfc(seg).split(/\{[^{}]*\}/).map((s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('.*') + '$');

export function matches(root, pattern) {
  let dirs = [root];
  // フォルダを 1 段ずつ調べるために、パスを区切りで分け、空の区切りと「.」を除く
  const segs = pattern.split('/').filter((s) => s !== '' && s !== '.');
  for (let i = 0; i < segs.length; i++) {
    const re = segmentRe(segs[i]);
    const last = i === segs.length - 1;
    const next = [];
    for (const d of dirs) {
      let entries;
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (!re.test(nfc(e.name))) continue;
        const full = path.join(d, e.name);
        let st;
        try { st = fs.statSync(full); } catch { continue; }
        if (last ? st.isFile() : st.isDirectory()) next.push(full);
      }
    }
    dirs = next;
  }
  return segs.length ? dirs.length : 0;
}

// 外れの文に添える、選べる名前の並び
const choices = (rows, key) => rows.map((x) => x[key]).join('、');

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

// 定義を確かめる。errors は外れ、notes は「確かめていない」
export function validate(def, voc, baseDir) {
  const errors = [];
  const notes = [];
  const bad = (m) => errors.push(m);
  if (!isObj(def)) return { errors: ['定義が JSON のオブジェクトでない。直し方: 別のパスで「新しく作る」を依頼する'], notes };
  for (const k of Object.values(F)) if (!Object.hasOwn(def, k)) bad(`欄「${k}」が無い。直し方: ${remake(k)}`);
  const kinds = voc['資料の種類'];
  const get = (k, ok, shape) => {
    if (!Object.hasOwn(def, k)) return null;
    if (ok(def[k])) return def[k];
    bad(`欄「${k}」が ${shape} でない。直し方: ${remake(k)}`);
    return null;
  };

  const chat = get(F.chat, Array.isArray, '並び') ?? [];
  const chatNames = voc['チャットで渡す情報'].map((c) => c['情報']);
  chat.forEach((c, i) => {
    if (!isObj(c) || !isStr(c['情報']) || typeof c['必須'] !== 'boolean') return bad(`${F.chat} の ${i + 1} 件目が {情報, 必須} でない。直し方: ${remake(F.chat)}`);
    if (!chatNames.includes(c['情報'])) bad(`${F.chat} の情報「${c['情報']}」が、言葉の一覧に無い。直し方: ${remake(F.chat)}`);
  });

  const folders = get(F.folders, isObj, 'オブジェクト') ?? {};
  for (const [kind, dir] of Object.entries(folders)) {
    if (!kinds.includes(kind)) bad(`${F.folders} の資料の種類「${kind}」は受け付けない。直し方: ${drop(F.folders, kind)}、「フォルダを書く」で次の種類から選んで書き直す: ${kinds.join('、')}`);
    if (!isStr(dir)) bad(`${F.folders} の「${kind}」のフォルダが文字列でない。直し方: ${drop(F.folders, kind)}`);
  }

  const values = get(F.values, Array.isArray, '並び') ?? [];
  const valueNames = [];
  values.forEach((v, i) => {
    // 値は、パスに書く {名前} とそのまま照らし合わせるので、波かっこの囲みが 1 つだけの形かを見る
    if (!isObj(v) || !isStr(v['値']) || !/^\{[^{}]+\}$/.test(v['値'])) return bad(`${F.values} の ${i + 1} 件目の値が {名前} の形でない。直し方: ${drop(F.values, i)}`);
    if (valueNames.includes(v['値'])) bad(`${F.values} の値「${v['値']}」が 2 回ある。直し方: ${drop(F.values, i)}`);
    valueNames.push(v['値']);
    if (!HOW.includes(v['決まり方'])) bad(`${F.values} の「${v['値']}」の決まり方「${v['決まり方']}」は選べない。直し方: ${drop(F.values, i)}、「パスの中の値を足す」で次の決まり方から選んで書き直す: ${HOW.join('、')}`);
  });

  const perPhase = (field, each) => {
    const obj = get(field, isObj, 'オブジェクト') ?? {};
    for (const [phase, rows] of Object.entries(obj)) {
      if (!voc['工程'].includes(phase)) { bad(`${field} の工程「${phase}」が、言葉の一覧に無い。直し方: ${drop(field, phase)}`); continue; }
      if (!Array.isArray(rows)) { bad(`${field} の ${phase} が並びでない。直し方: ${drop(field, phase)}`); continue; }
      rows.forEach((row, i) => (isObj(row) ? each(phase, row, i) : bad(`${field} の ${phase} の ${i + 1} 件目がオブジェクトでない。直し方: ${drop(field, phase, i)}`)));
    }
  };

  perPhase(F.mapping, (phase, row, i) => {
    const at = `${F.mapping} の ${phase} の「${row['情報']}」`;
    if (!voc['求める情報'][phase].some((x) => x['名前'] === row['情報'])) bad(`${F.mapping} の ${phase} の ${i + 1} 件目の情報「${row['情報']}」が、言葉の一覧に無い。直し方: ${drop(F.mapping, phase, i)}、「資料を足す」で次の名前から選んで書き直す: ${choices(voc['求める情報'][phase], '名前')}`);
    if (row['備考'] !== undefined && typeof row['備考'] !== 'string') bad(`${at} の備考が文字列でない。直し方: ${drop(F.mapping, phase, i, '備考')}、「備考を書く」で書き直す`);
    if (!Array.isArray(row['資料'])) return bad(`${at} の資料が並びでない。直し方: ${drop(F.mapping, phase, i)}、「資料を足す」で書き直す`);
    for (const [n, doc] of row['資料'].entries()) {
      const dropDoc = drop(F.mapping, phase, i, '資料', n);
      if (!isObj(doc) || !isStr(doc['種類']) || !isStr(doc['パス'])) { bad(`${at} の資料が {種類, パス} でない。直し方: ${dropDoc}`); continue; }
      if (doc['見出し'] !== undefined && typeof doc['見出し'] !== 'string') bad(`${at} の見出しが文字列でない。直し方: ${drop(F.mapping, phase, i, '資料', n, '見出し')}`);
      const p = doc['パス'];
      const kindOk = kinds.includes(doc['種類']);
      if (!kindOk) bad(`${at} の資料の種類「${doc['種類']}」は受け付けない。直し方: ${dropDoc}、「資料を足す」で次の種類から選んで書き直す: ${kinds.join('、')}`);
      let pathOk = true;
      // 「C:」のようなドライブの名前で始まるパスも、Windows では絶対パスなので外れにする
      if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) { bad(`${at} のパス「${p}」が、資料のフォルダからの相対でない。直し方: ${dropDoc}、「資料を足す」で、資料のフォルダから数えた相対パスを書く`); pathOk = false; }
      if (p.includes('\\')) { bad(`${at} のパス「${p}」が「\\」を含む。直し方: ${dropDoc}、「資料を足す」で、区切りを「/」にしたパスを書く`); pathOk = false; }
      if (p.includes('..')) { bad(`${at} のパス「${p}」が「..」を含む。直し方: ${dropDoc}、「資料を足す」で、資料のフォルダの下のパスを書く`); pathOk = false; }
      // パスに書いた {名前} を 1 つずつ取り出し、値の決まり方が書かれているかを見る
      for (const name of p.match(/\{[^{}]*\}/g) ?? []) if (!valueNames.includes(name)) bad(`${at} のパス「${p}」の ${name} が、${F.values} の表に無い。直し方: ${name === '{}' ? dropDoc : `「パスの中の値を足す」で ${name} を書く`}`);
      if (!pathOk || !kindOk) continue;
      const dir = folders[doc['種類']];
      if (!isStr(dir)) { notes.push(`確かめていない: ${at} の「${p}」(種類「${doc['種類']}」のフォルダが書かれていない)`); continue; }
      if (matches(path.resolve(baseDir, dir), p) === 0) bad(`${at} のパス「${p}」に当たるファイルが、フォルダ「${dir}」に無い。直し方: ${dropDoc}、「資料を足す」であるファイルのパスを書くか、「フォルダを書く」でフォルダのパスを直す`);
    }
  });

  perPhase(F.rules, (phase, row, i) => {
    const rule = voc['決めごと'][phase].find((x) => x['名前'] === row['決めごと']);
    if (!rule) return bad(`${F.rules} の ${phase} の ${i + 1} 件目の決めごと「${row['決めごと']}」が、言葉の一覧に無い。直し方: ${drop(F.rules, phase, i)}、「決めを替える」で次の決めごとから選んで書き直す: ${choices(voc['決めごと'][phase], '名前')}`);
    if (!rule['選べる値'].includes(row['値'])) bad(`${F.rules} の ${phase} の「${row['決めごと']}」の値「${row['値']}」は選べない。直し方: 「決めを替える」で、次の値から選ぶ: ${rule['選べる値'].join('、')}`);
    if (row['根拠'] !== undefined && typeof row['根拠'] !== 'string') bad(`${F.rules} の ${phase} の「${row['決めごと']}」の根拠が文字列でない。直し方: ${drop(F.rules, phase, i, '根拠')}`);
  });

  return { errors: [...new Set(errors)], notes };
}

// 直しの種類ごとの、必須の欄と任意の欄
export const KEYS = {
  '資料を足す': [['工程', '情報', '種類', 'パス'], ['見出し']],
  '資料を消す': [['工程', '情報', 'パス'], ['見出し', '種類']],
  '備考を書く': [['工程', '情報'], ['備考']],
  '決めを替える': [['工程', '決めごと'], ['決め', '根拠']],
  'フォルダを書く': [['種類', 'フォルダ'], []],
  '種類を消す': [['種類'], []],
  'パスの中の値を足す': [['値', '決まり方'], []],
  'パスの中の値を消す': [['値'], []],
  '欄を作り直す': [['欄'], []],
  '場所を消す': [['場所'], []],
};

// 壊れた定義を、ほかの直しを当てられる形に戻す直し
const REPAIRS = ['欄を作り直す', '場所を消す'];

// 壊れた所を戻す直しだけを当てる。直しは、直し.schema.json の形に合うものを受け取る。並べた順によらず、ほかの直しより先に当てる。場所は、どの直しも当てる前の定義の場所として読む(前の直しで番号がずれないようにするため)
export function repair(source, fixes, voc) {
  const def = structuredClone(source);
  const errors = [];
  const removed = [];
  const fresh = createDefinition(voc);
  const spots = [];
  fixes.forEach((fix, i) => {
    if (!REPAIRS.includes(fix['直し'])) return;
    const bad = (m) => errors.push(`直しの ${i + 1} 件目: ${m}`);
    if (fix['直し'] === '欄を作り直す') {
      const field = fix['欄'];
      if (!Object.hasOwn(fresh, field) && !Object.hasOwn(def, field)) return bad(`欄「${field}」が、定義に無い。直し方: 次の欄から選ぶ: ${Object.keys(fresh).join('、')}`);
      return spots.push({ place: pointer([field]), owner: def, key: field, value: fresh[field] });
    }
    // JSON ポインタの書き方では「~1」が「/」、「~0」が「~」を表す。「~1」を先に戻さないと、「~01」を「/」に戻してしまう
    const keys = fix['場所'].split('/').slice(1).map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
    let owner = def;
    for (const k of keys.slice(0, -1)) owner = owner !== null && typeof owner === 'object' && Object.hasOwn(owner, k) ? owner[k] : undefined;
    const key = keys.at(-1);
    if (keys.length < 2 || owner === null || typeof owner !== 'object' || !Object.hasOwn(owner, key) || key === 'length') return bad(`場所「${fix['場所']}」が、定義に無い。直し方: 「確かめる」の外れの行にある場所を、そのまま書く`);
    spots.push({ place: fix['場所'], owner, key });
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
  if (!isObj(def)) return { def, errors: ['定義が JSON のオブジェクトでない。直し方: 別のパスで「新しく作る」を依頼する'] };
  const obj = (k) => (isObj(def[k]) ? def[k] : (def[k] = {}));
  const list = (o, k) => (Array.isArray(o[k]) ? o[k] : (o[k] = []));
  fixes.forEach((fix, i) => {
    const bad = (m) => errors.push(`直しの ${i + 1} 件目: ${m}`);
    const kind = fix['直し'];
    if (REPAIRS.includes(kind)) return;
    const phase = fix['工程'];
    if (KEYS[kind][0].includes('情報') && !voc['求める情報'][phase].some((x) => x['名前'] === fix['情報'])) return bad(`情報「${fix['情報']}」が、言葉の一覧の ${phase} に無い。直し方: 次の名前から選ぶ: ${choices(voc['求める情報'][phase], '名前')}`);
    const rowsOf = () => list(obj(F.mapping), phase).filter((r) => isObj(r) && r['情報'] === fix['情報']);
    const ensureRow = () => rowsOf()[0] ?? (list(obj(F.mapping), phase).push({ '情報': fix['情報'], '資料': [] }), rowsOf()[0]);
    const same = (d) => isObj(d) && d['パス'] === fix['パス'] && (d['見出し'] ?? '') === (fix['見出し'] ?? '');

    if (kind === '資料を足す') {
      if (rowsOf().some((r) => (r['資料'] ?? []).some((d) => same(d) && d['種類'] === fix['種類']))) return bad(`同じ資料がすでにある: ${fix['パス']}。直し方: この直しを消す`);
      const doc = { '種類': fix['種類'], 'パス': fix['パス'] };
      if (fix['見出し']) doc['見出し'] = fix['見出し'];
      list(ensureRow(), '資料').push(doc);
    } else if (kind === '資料を消す') {
      const hits = rowsOf().flatMap((r) => (r['資料'] ?? []).filter((d) => same(d) && (!fix['種類'] || d['種類'] === fix['種類'])).map((d) => [r, d]));
      if (hits.length === 0) return bad(`消す資料が無い: ${fix['パス']}。直し方: 定義にある資料のパスと見出しを、そのまま書く`);
      // 種類まで同じ資料はどれを消しても同じなので、1 件だけを消す
      if (hits.some(([, d]) => d['種類'] !== hits[0][1]['種類'])) return bad(`同じパスと見出しの資料が ${hits.length} 件あるので、どれを消すかが決まらない: ${fix['パス']}。直し方: この直しに、消す資料の「種類」を書く`);
      const [row, doc] = hits[0];
      row['資料'].splice(row['資料'].indexOf(doc), 1);
    } else if (kind === '備考を書く') {
      if (fix['備考']) ensureRow()['備考'] = fix['備考'];
      else for (const r of rowsOf()) delete r['備考'];
    } else if (kind === '決めを替える') {
      const rule = voc['決めごと'][phase].find((x) => x['名前'] === fix['決めごと']);
      if (!rule) return bad(`決めごと「${fix['決めごと']}」が、言葉の一覧の ${phase} に無い。直し方: 次の決めごとから選ぶ: ${choices(voc['決めごと'][phase], '名前')}`);
      const rows = list(obj(F.rules), phase);
      const at = rows.findIndex((r) => isObj(r) && r['決めごと'] === fix['決めごと']);
      if (!fix['決め'] || fix['決め'] === rule['既定']) { if (at >= 0) rows.splice(at, 1); return; }
      if (!rule['選べる値'].includes(fix['決め'])) return bad(`「${fix['決めごと']}」の値「${fix['決め']}」は選べない。直し方: 次の値から選ぶ: ${rule['選べる値'].join('、')}`);
      const row = { '決めごと': fix['決めごと'], '値': fix['決め'] };
      if (fix['根拠']) row['根拠'] = fix['根拠'];
      if (at >= 0) rows[at] = row; else rows.push(row);
    } else if (kind === 'フォルダを書く') {
      obj(F.folders)[fix['種類']] = fix['フォルダ'];
    } else if (kind === '種類を消す') {
      const used = Object.values(obj(F.mapping)).flat().some((r) => (r?.['資料'] ?? []).some((d) => d?.['種類'] === fix['種類']));
      if (used) return bad(`種類「${fix['種類']}」を使っている資料が残っている。直し方: 先に「資料を消す」で、この種類の資料をすべて消す`);
      if (!Object.hasOwn(obj(F.folders), fix['種類'])) return bad(`${F.folders} に種類「${fix['種類']}」が無い。直し方: この直しを消す`);
      delete obj(F.folders)[fix['種類']];
    } else if (kind === 'パスの中の値を足す') {
      const rows = list(def, F.values);
      // パスに書く形と同じ、波かっこの囲みが 1 つだけの形かを見る
      if (!/^\{[^{}]+\}$/.test(fix['値'])) return bad(`値「${fix['値']}」が {名前} の形でない。直し方: 名前を波かっこ 1 組で囲んで書く`);
      if (rows.some((v) => v?.['値'] === fix['値'])) return bad(`値「${fix['値']}」はすでにある。直し方: この直しを消す`);
      rows.push({ '値': fix['値'], '決まり方': fix['決まり方'] });
    } else {
      const rows = list(def, F.values);
      const at = rows.findIndex((v) => v?.['値'] === fix['値']);
      if (at < 0) return bad(`値「${fix['値']}」が無い。直し方: 定義にある値の名前を書く`);
      const used = Object.values(obj(F.mapping)).flat().some((r) => (r?.['資料'] ?? []).some((d) => String(d?.['パス']).includes(fix['値'])));
      if (used) return bad(`値「${fix['値']}」は、資料のパスで使われている。直し方: 先に「資料を消す」で、この値を使う資料をすべて消す`);
      rows.splice(at, 1);
    }
  });
  return { def, errors };
}
