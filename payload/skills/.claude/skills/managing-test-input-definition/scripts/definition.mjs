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

// パスの 1 区切りを、{名前} が何にでも当たる正規表現にする
const segmentRe = (seg) => new RegExp('^' + nfc(seg).split(/\{[^{}]*\}/).map((s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('.*') + '$');

export function matches(root, pattern) {
  let dirs = [root];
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

// 定義を確かめる。errors は外れ、notes は「確かめていない」
export function validate(def, voc, baseDir) {
  const errors = [];
  const notes = [];
  const bad = (m) => errors.push(m);
  if (!isObj(def)) return { errors: ['定義が JSON のオブジェクトでない'], notes };
  for (const k of Object.values(F)) if (!Object.hasOwn(def, k)) bad(`欄「${k}」が無い`);
  const kinds = voc['資料の種類'];
  const get = (k, ok, shape) => {
    if (!Object.hasOwn(def, k)) return null;
    if (ok(def[k])) return def[k];
    bad(`欄「${k}」が ${shape} でない`);
    return null;
  };

  const chat = get(F.chat, Array.isArray, '並び') ?? [];
  const chatNames = voc['チャットで渡す情報'].map((c) => c['情報']);
  chat.forEach((c, i) => {
    if (!isObj(c) || !isStr(c['情報']) || typeof c['必須'] !== 'boolean') return bad(`${F.chat} の ${i + 1} 件目が {情報, 必須} でない`);
    if (!chatNames.includes(c['情報'])) bad(`${F.chat} の情報「${c['情報']}」が、言葉の一覧に無い`);
  });

  const folders = get(F.folders, isObj, 'オブジェクト') ?? {};
  for (const [kind, dir] of Object.entries(folders)) {
    if (!kinds.includes(kind)) bad(`${F.folders} の資料の種類「${kind}」は受け付けない(受け付ける種類: ${kinds.join('、')})`);
    if (!isStr(dir)) bad(`${F.folders} の「${kind}」のフォルダが文字列でない`);
  }

  const values = get(F.values, Array.isArray, '並び') ?? [];
  const valueNames = [];
  values.forEach((v, i) => {
    if (!isObj(v) || !isStr(v['値']) || !/^\{[^{}]+\}$/.test(v['値'])) return bad(`${F.values} の ${i + 1} 件目の値が {名前} の形でない`);
    if (valueNames.includes(v['値'])) bad(`${F.values} の値「${v['値']}」が 2 回ある`);
    valueNames.push(v['値']);
    if (!HOW.includes(v['決まり方'])) bad(`${F.values} の「${v['値']}」の決まり方「${v['決まり方']}」は選べない(選べる値: ${HOW.join('、')})`);
  });

  const perPhase = (field, each) => {
    const obj = get(field, isObj, 'オブジェクト') ?? {};
    for (const [phase, rows] of Object.entries(obj)) {
      if (!voc['工程'].includes(phase)) { bad(`${field} の工程「${phase}」が、言葉の一覧に無い`); continue; }
      if (!Array.isArray(rows)) { bad(`${field} の ${phase} が並びでない`); continue; }
      rows.forEach((row, i) => (isObj(row) ? each(phase, row, i) : bad(`${field} の ${phase} の ${i + 1} 件目がオブジェクトでない`)));
    }
  };

  perPhase(F.mapping, (phase, row, i) => {
    const at = `${F.mapping} の ${phase} の「${row['情報']}」`;
    if (!voc['求める情報'][phase].some((x) => x['名前'] === row['情報'])) bad(`${F.mapping} の ${phase} の ${i + 1} 件目の情報「${row['情報']}」が、言葉の一覧に無い`);
    if (row['備考'] !== undefined && typeof row['備考'] !== 'string') bad(`${at} の備考が文字列でない`);
    if (!Array.isArray(row['資料'])) return bad(`${at} の資料が並びでない`);
    for (const doc of row['資料']) {
      if (!isObj(doc) || !isStr(doc['種類']) || !isStr(doc['パス'])) { bad(`${at} の資料が {種類, パス} でない`); continue; }
      if (doc['見出し'] !== undefined && typeof doc['見出し'] !== 'string') bad(`${at} の見出しが文字列でない`);
      const p = doc['パス'];
      const kindOk = kinds.includes(doc['種類']);
      if (!kindOk) bad(`${at} の資料の種類「${doc['種類']}」は受け付けない(受け付ける種類: ${kinds.join('、')})`);
      let pathOk = true;
      if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) { bad(`${at} のパス「${p}」が、資料のフォルダからの相対でない`); pathOk = false; }
      if (p.includes('\\')) { bad(`${at} のパス「${p}」が「\\」を含む`); pathOk = false; }
      if (p.includes('..')) { bad(`${at} のパス「${p}」が「..」を含む`); pathOk = false; }
      for (const name of p.match(/\{[^{}]*\}/g) ?? []) if (!valueNames.includes(name)) bad(`${at} のパス「${p}」の ${name} が、${F.values} の表に無い`);
      if (!pathOk || !kindOk) continue;
      const dir = folders[doc['種類']];
      if (!isStr(dir)) { notes.push(`確かめていない: ${at} の「${p}」(種類「${doc['種類']}」のフォルダが書かれていない)`); continue; }
      if (matches(path.resolve(baseDir, dir), p) === 0) bad(`${at} のパス「${p}」に当たるファイルが、フォルダ「${dir}」に無い`);
    }
  });

  perPhase(F.rules, (phase, row, i) => {
    const rule = voc['決めごと'][phase].find((x) => x['名前'] === row['決めごと']);
    if (!rule) return bad(`${F.rules} の ${phase} の ${i + 1} 件目の決めごと「${row['決めごと']}」が、言葉の一覧に無い`);
    if (!rule['選べる値'].includes(row['値'])) bad(`${F.rules} の ${phase} の「${row['決めごと']}」の値「${row['値']}」は選べない(選べる値: ${rule['選べる値'].join('、')})`);
    if (row['根拠'] !== undefined && typeof row['根拠'] !== 'string') bad(`${F.rules} の ${phase} の「${row['決めごと']}」の根拠が文字列でない`);
  });

  return { errors: [...new Set(errors)], notes };
}

const KEYS = {
  '資料を足す': [['工程', '情報', '種類', 'パス'], ['見出し']],
  '資料を消す': [['工程', '情報', 'パス'], ['見出し']],
  '備考を書く': [['工程', '情報'], ['備考']],
  '決めを替える': [['工程', '決めごと'], ['決め', '根拠']],
  'フォルダを書く': [['種類', 'フォルダ'], []],
  '種類を消す': [['種類'], []],
  'パスの中の値を足す': [['値', '決まり方'], []],
  'パスの中の値を消す': [['値'], []],
};

// 直しを順に当てる。元の定義は変えずに、当てたあとの定義と外れを返す
export function applyFixes(source, fixes, voc) {
  const def = structuredClone(source);
  const errors = [];
  if (!Array.isArray(fixes) || fixes.length === 0) return { def, errors: ['直しが、1 件以上の JSON の配列でない'] };
  const obj = (k) => (isObj(def[k]) ? def[k] : (def[k] = {}));
  const list = (o, k) => (Array.isArray(o[k]) ? o[k] : (o[k] = []));
  fixes.forEach((fix, i) => {
    const bad = (m) => errors.push(`直しの ${i + 1} 件目: ${m}`);
    const kind = isObj(fix) ? fix['直し'] : undefined;
    if (!Object.hasOwn(KEYS, kind)) return bad(`知らない直し「${kind}」(直し: ${Object.keys(KEYS).join('、')})`);
    const [required, optional] = KEYS[kind];
    const unknown = Object.keys(fix).filter((k) => k !== '直し' && !required.includes(k) && !optional.includes(k));
    const lack = required.filter((k) => !isStr(fix[k]));
    const wrong = optional.filter((k) => fix[k] !== undefined && typeof fix[k] !== 'string');
    if (unknown.length) bad(`「${kind}」に無い欄: ${unknown.join('、')}`);
    if (lack.length) bad(`「${kind}」に欄が足りない: ${lack.join('、')}`);
    if (wrong.length) bad(`「${kind}」の欄が文字列でない: ${wrong.join('、')}`);
    if (unknown.length || lack.length || wrong.length) return;
    const phase = fix['工程'];
    if (required.includes('工程') && !voc['工程'].includes(phase)) return bad(`工程「${phase}」が、言葉の一覧に無い`);
    if (required.includes('情報') && !voc['求める情報'][phase].some((x) => x['名前'] === fix['情報'])) return bad(`情報「${fix['情報']}」が、言葉の一覧の ${phase} に無い`);
    const rowsOf = () => list(obj(F.mapping), phase).filter((r) => isObj(r) && r['情報'] === fix['情報']);
    const ensureRow = () => rowsOf()[0] ?? (list(obj(F.mapping), phase).push({ '情報': fix['情報'], '資料': [] }), rowsOf()[0]);
    const same = (d) => isObj(d) && d['パス'] === fix['パス'] && (d['見出し'] ?? '') === (fix['見出し'] ?? '');

    if (kind === '資料を足す') {
      if (rowsOf().some((r) => (r['資料'] ?? []).some((d) => same(d) && d['種類'] === fix['種類']))) return bad(`同じ資料がすでにある: ${fix['パス']}`);
      const doc = { '種類': fix['種類'], 'パス': fix['パス'] };
      if (fix['見出し']) doc['見出し'] = fix['見出し'];
      list(ensureRow(), '資料').push(doc);
    } else if (kind === '資料を消す') {
      const hits = rowsOf().flatMap((r) => (r['資料'] ?? []).filter(same).map((d) => [r, d]));
      if (hits.length === 0) return bad(`消す資料が無い: ${fix['パス']}`);
      if (hits.length > 1) return bad(`同じパスと見出しの資料が ${hits.length} 件あるので、どれを消すかが決まらない: ${fix['パス']}`);
      const [row, doc] = hits[0];
      row['資料'].splice(row['資料'].indexOf(doc), 1);
    } else if (kind === '備考を書く') {
      if (fix['備考']) ensureRow()['備考'] = fix['備考'];
      else for (const r of rowsOf()) delete r['備考'];
    } else if (kind === '決めを替える') {
      const rule = voc['決めごと'][phase].find((x) => x['名前'] === fix['決めごと']);
      if (!rule) return bad(`決めごと「${fix['決めごと']}」が、言葉の一覧の ${phase} に無い`);
      const rows = list(obj(F.rules), phase);
      const at = rows.findIndex((r) => isObj(r) && r['決めごと'] === fix['決めごと']);
      if (!fix['決め'] || fix['決め'] === rule['既定']) { if (at >= 0) rows.splice(at, 1); return; }
      if (!rule['選べる値'].includes(fix['決め'])) return bad(`「${fix['決めごと']}」の値「${fix['決め']}」は選べない(選べる値: ${rule['選べる値'].join('、')})`);
      const row = { '決めごと': fix['決めごと'], '値': fix['決め'] };
      if (fix['根拠']) row['根拠'] = fix['根拠'];
      if (at >= 0) rows[at] = row; else rows.push(row);
    } else if (kind === 'フォルダを書く') {
      if (!voc['資料の種類'].includes(fix['種類'])) return bad(`資料の種類「${fix['種類']}」は受け付けない(受け付ける種類: ${voc['資料の種類'].join('、')})`);
      obj(F.folders)[fix['種類']] = fix['フォルダ'];
    } else if (kind === '種類を消す') {
      const used = Object.values(obj(F.mapping)).flat().some((r) => (r?.['資料'] ?? []).some((d) => d?.['種類'] === fix['種類']));
      if (used) return bad(`種類「${fix['種類']}」を使っている資料が残っている`);
      if (!Object.hasOwn(obj(F.folders), fix['種類'])) return bad(`${F.folders} に種類「${fix['種類']}」が無い`);
      delete obj(F.folders)[fix['種類']];
    } else if (kind === 'パスの中の値を足す') {
      const rows = list(def, F.values);
      if (!/^\{[^{}]+\}$/.test(fix['値'])) return bad(`値「${fix['値']}」が {名前} の形でない`);
      if (rows.some((v) => v?.['値'] === fix['値'])) return bad(`値「${fix['値']}」はすでにある`);
      rows.push({ '値': fix['値'], '決まり方': fix['決まり方'] });
    } else {
      const rows = list(def, F.values);
      const at = rows.findIndex((v) => v?.['値'] === fix['値']);
      if (at < 0) return bad(`値「${fix['値']}」が無い`);
      const used = Object.values(obj(F.mapping)).flat().some((r) => (r?.['資料'] ?? []).some((d) => String(d?.['パス']).includes(fix['値'])));
      if (used) return bad(`値「${fix['値']}」は、資料のパスで使われている`);
      rows.splice(at, 1);
    }
  });
  return { def, errors };
}
