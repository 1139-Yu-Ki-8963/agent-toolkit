#!/usr/bin/env node
// 目的: 前の版のスキルが書いた準備情報.json も止めずに読めるように、空の字の値を埋め、欄「プロジェクトが持つ部品」の件が形に合うかを確かめる
// 引数: なし(関数 fillEmpty と partProblems を import して使う)
// 読むもの: このスキルの references/準備情報.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(値を返す)
// 終了コード: なし(直接は実行しない)
import fs from 'node:fs';
import { loadAjv } from './load-ajv.mjs';
import { describeError } from './check-shape.mjs';
import { PARTS } from './number-preparation-items.mjs';

const SCHEMA = JSON.parse(fs.readFileSync(new URL('../references/準備情報.schema.json', import.meta.url), 'utf8'));
// 前の版は、値が決まっていない欄を空の字で書けた。今の形は空の字を拒むので、説明の必須の欄は、この文で埋める
export const EMPTY_BEFORE = '前の版が空で書いた値';
// 値をそのまま実行、接続、検索、削除に使う欄は、文で埋めると値があるものとして使われるので、空のまま残し、形の確かめに「値がない」と出させる。形のファイルの $comment がコマンドや URL の欄とする欄と、次の名前の欄がこれに当たる
const USED_AS_IS = ['cwd', 'stop', 'create', 'read', 'remove', 'count', 'file'];
const CODE_COMMENT = 'HTML では、コマンドや URL と同じ、等幅の字で出す';
// アプリの作りによって値がないのが正しい欄で、その作りだと準備情報から分かるときは、雛形の決まりの「なし」を入れる。戻り値は、「なし」を入れる理由。入れない欄では空の字
function noneIfNotNeeded(data, key, at, row) {
  const c = data?.categories ?? {};
  const running = c.環境?.shape?.shape?.value === '起動済みのテスト専用の環境を使う';
  // 起動済みの環境では、サービスが DB を消さず、表の写しも残さない。立てて止める形では、起動済みの環境の URL を使わない
  if (at === '$.categories.データ.counting.dbFile.value') return running ? '起動済みのテスト専用の環境を使う形なので、表の写しを残さない' : '';
  if (at === '$.categories.環境.shape.runningUrl.value') return running ? '' : '起動済みの環境を使わない形なので、つなぐ URL がない';
  // ログインの仕方、ログインで使う部品、役割のどれも 1 行もないアプリは、ログインの画面を持たない。1 つでも行があれば、URL の書き忘れとして止める
  if (at.startsWith('$.categories.ログイン.urls.')) return [c.ログイン?.facts, c.ログイン?.elements, c.アカウント?.roles].every((x) => Array.isArray(x) && x.length === 0) ? 'ログインの仕方、ログインで使う部品、役割が 1 行もないので、ログインを持たないアプリとみなした(推測)。ログインがあるときは、URL を書く' : '';
  // 「〜がない」の形のデータは、作らずに、ないことを数えて確かめる
  if (at.startsWith('$.categories.データ.kinds[')) return ['create', 'read', 'remove'].includes(key) && /がない|0 件/u.test(row.name ?? '') ? `「${row.name}」は、ないことを確かめるデータなので、作る、読む、消す手段がない` : '';
  return '';
}
// 形のファイルの中の #/$defs/ の参照を、中身に置き換えるため
const open = (node) => (node?.$ref ? { ...open(node.$ref.slice(2).split('/').reduce((o, k) => o[k], SCHEMA)), ...node, $ref: undefined } : node);

// 空の字の値を、説明の必須の欄は EMPTY_BEFORE にし、値をそのまま使う必須の欄は空のまま残し、なくてもよい欄と一覧の要素は除いた、新しい値を返す。要素が 1 つ以上要る一覧は、空にしない。filled は、埋めたか除いた欄の場所。none は、「なし」を入れた欄の場所と理由
export function fillEmpty(data) {
  const filled = [];
  const none = [];
  // 使うポートと応答の URL と環境変数を持たないプロセスがあるので、起動と停止の行の healthUrl は埋める
  const usedAsIs = (key, node, at) => (at.includes('.evidence[') || key === 'healthUrl' ? false : USED_AS_IS.includes(key) || open(node).$comment === CODE_COMMENT || /\.cleanupRows\[\d+\]\.(name|value)$/u.test(at));
  const isEmpty = (v, node) => v === '' && open(node)?.minLength >= 1;
  const walk = (v, raw, at) => {
    const node = open(raw);
    if (Array.isArray(v)) {
      const rows = v.map((x, i) => [x, `${at}[${i}]`]).filter(([x, p]) => !(isEmpty(x, node?.items) && filled.push(p)));
      // 空の字を除くと要素が足りなくなる一覧は、1 つの要素を EMPTY_BEFORE にする
      if (rows.length === 0 && v.length > 0 && node?.minItems >= 1) return [EMPTY_BEFORE];
      return rows.map(([x, p]) => walk(x, node?.items, p));
    }
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      // どちらか 1 つの形(根拠)は、欄の名前を持つ側の形で読む
      const side = node?.oneOf?.find((s) => s.properties?.[k]) ?? node;
      const sub = side?.properties?.[k];
      const p = `${at}.${k}`;
      if (!isEmpty(x, sub)) out[k] = walk(x, sub, p);
      else if (noneIfNotNeeded(data, k, p, v)) { none.push({ at: p, reason: noneIfNotNeeded(data, k, p, v) }); out[k] = 'なし'; }
      else if ((side.required ?? []).includes(k) && usedAsIs(k, sub, p)) out[k] = x;
      else { filled.push(p); if ((side.required ?? []).includes(k)) out[k] = EMPTY_BEFORE; }
    }
    return out;
  };
  return { data: walk(data, SCHEMA, '$'), filled, none };
}

let compiled = null;
// 部品の件を書くスキルが、書く件の外れだけで止まるための確かめ。ほかの欄の外れ(前の版の形で、足りない欄がある)では止まらない。合わない行の配列を返す
export function partProblems(data) {
  if (!compiled) compiled = new (loadAjv().Ajv)({ strict: true, allErrors: true }).compile(SCHEMA);
  if (compiled(data)) return [];
  const head = `/${PARTS}`;
  return compiled.errors.filter((e) => e.instancePath === head || e.instancePath.startsWith(`${head}/`)).map(describeError);
}
