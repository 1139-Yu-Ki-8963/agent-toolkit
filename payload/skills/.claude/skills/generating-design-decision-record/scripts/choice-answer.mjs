#!/usr/bin/env node
// 目的: 決定の選択の画面が作る「チャットに貼る文」(答えの文)を作る関数(画面にも関数の文のまま埋める)と、答えの文を読み、決定の候補の初めの案と合わせて、決定の選択.json の中身の全体に戻す部品。答えの文は、初めの案から変えた項目と、食い違う組と、書き入れた決まりの対象だけを持つ。build-choices.mjs(画面に初めの案を埋める)と find-choices.mjs(答えの文を読む)が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: 同じフォルダの 決まり/まとめ.sql/答えの文の外れ.sql(答えの文と決定の候補は、引数で受け取る)
// 書くもの: なし
// 終了コード: なし(答えの文を読めないときは、AnswerError を投げる)
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { canonical, fnv } from './choices.mjs';
import { addSelectionIds } from './read-decisions.mjs';

export const ANSWER_HEAD = '決定の選択の答え';
export const ANSWER_TAIL = '決定の選択の答えの終わり';
export const HOLD = '保留';
export const NOT_USED = '使わない';
export class AnswerError extends Error {}
const RULES = fileURLToPath(new URL('./決まり/まとめ.sql/答えの文の外れ.sql', import.meta.url));

// 字を、JSON の字の中身の形にする。NUL と片方だけのサロゲートを、SQL を通しても変えないため
const escaped = (s) => JSON.stringify(s).slice(1, -1);
// 止まるかと止まる文は、決まり/まとめ.sql/答えの文の外れ.sql が決める
function check(name, value) {
  const [p] = judgeSync({ rules: RULES, inputs: { [name]: { 中身: value } } }).問題;
  if (p) throw new AnswerError(JSON.parse(`"${p.理由}"`));
}

// 決定の候補の初めの案。画面と、答えの文を読む側が、同じ案を元に差を取るために使う。画面の初めの選択(前の選択を引き継いだもの)は使わない。
export function baseOf(c) {
  return {
    値: Object.fromEntries(c.values.map((v) => [v.key, v.initial ?? HOLD])),
    部品: Object.fromEntries(c.parts.flatMap((g) => g.variants.map((v) => [`${g.id} ${v.id}`, g.kinds[v.id]]))),
    画面に出た見た目: Object.fromEntries((c.looks ?? []).map((l) => [l.use, l.initial ?? NOT_USED])),
    文: Object.fromEntries(c.sentences.map((s) => [s.key, s.kind])),
  };
}

// 決定の選択から答えの文を作る。初めの案(base)から変えた項目だけを行にする。食い違う組と、書き入れた決まりの対象は、初めの案を持たないので、いつも行にする。ブラウザにも関数の文のまま埋めるので、外の名前を使わない。
export function answerText(sel, base, head, tail) {
  var picked = { '値': {}, '部品': {}, '画面に出た見た目': {}, '文': sel['文'] };
  Object.keys(base['値']).forEach(function (k) {
    var ids = sel['値'].filter(function (e) { return e['値の使いみちのキー'] === k; }).map(function (e) { return e['値の内容の番号']; });
    picked['値'][k] = ids.length ? ids.join('+') : '保留';
  });
  sel['部品'].forEach(function (e) { picked['部品'][e['まとまりの内容の番号'] + ' ' + e['部品の内容の番号']] = e['区分']; });
  (sel['画面に出た見た目'] || []).forEach(function (e) { picked['画面に出た見た目'][e['使いみち']] = e['見た目の番号'] === null ? '使わない' : e['見た目の番号']; });
  var lines = [head, '版: ' + sel['版']];
  Object.keys(picked).forEach(function (kind) {
    Object.keys(picked[kind]).forEach(function (k) { if (base[kind][k] !== picked[kind][k]) lines.push(kind + ' ' + k + ': ' + picked[kind][k]); });
  });
  ['食い違い', '決まりの対象'].forEach(function (kind) {
    Object.keys(sel[kind] || {}).forEach(function (k) { lines.push(kind + ' ' + k + ': ' + sel[kind][k]); });
  });
  lines.push('確認用のコード: ' + sel['確かめの印'], tail);
  return lines.join('\n');
}

// 答えの文の始まりの行から終わりの行までを、版と、項目の行と、確認用のコードに分ける。前後に書かれた文は読み飛ばす。
export function parseAnswer(text) {
  // 貼るときに行末に付く CR と空白で行の一致が外れないように、行末の空白を除く
  const lines = String(text).split('\n').map((l) => l.replace(/\s+$/, ''));
  const head = lines.lastIndexOf(ANSWER_HEAD);
  const tail = head < 0 ? -1 : lines.indexOf(ANSWER_TAIL, head);
  const rows = (tail < 0 ? [] : lines.slice(head + 1, tail)).filter((line) => line !== '').map((line) => {
    // 版と確認用のコードの行は、名前と値の 2 つに分ける
    const single = line.match(/^(版|確認用のコード): (\S+)$/);
    // 項目の行は、項目の種類、番号か名前、選んだものの 3 つに分ける。選んだものは「: 」を含むので、最初の「: 」で分ける
    const item = single ? null : line.match(/^(値|部品|画面に出た見た目|文|食い違い|決まりの対象) (.+?): (.+)$/);
    return { line, single, item };
  });
  check('文', {
    始まり: head,
    終わり: tail,
    始まりの行: ANSWER_HEAD,
    終わりの行: ANSWER_TAIL,
    行: rows.map(({ line, single, item }) => ({ 版か印: single?.[1] ?? null, 項目: item ? 1 : 0, 字: single || item ? null : escaped(line.slice(0, 80)) })),
  });
  const out = { version: null, mark: null, items: [] };
  for (const { single, item } of rows) {
    if (single) out[single[1] === '版' ? 'version' : 'mark'] = single[2];
    else out.items.push({ kind: item[1], key: item[2], value: item[3] });
  }
  return out;
}

// 答えの文と決定の候補から、決定の選択の全体を作る。画面が集めた選択の確認用のコードと、作った選択の確認用のコードが違うときは、文が欠けたか書き換わっているので止める。
export function selectionFromAnswer(text, candidates, version) {
  const answer = parseAnswer(text);
  check('版', { 答え: escaped(answer.version), 今: typeof version === 'string' ? escaped(version) : null });
  const picked = { ...baseOf(candidates), 食い違い: {}, 決まりの対象: {} };
  const pairs = new Set((candidates.conflicts ?? []).map((p) => p.id));
  const sentences = new Set(candidates.sentences.map((s) => s.key));
  // 番号が文字でない候補は、答えの文の字と同じにならないので、渡さない
  const known = (keys) => [...keys].filter((k) => typeof k === 'string').map(escaped);
  check('項目', {
    項目: answer.items.map(({ kind, key }) => ({ 種: kind, 番: escaped(key) })),
    候補: { 食い違い: known(pairs), 決まりの対象: known(sentences), ...Object.fromEntries(['値', '部品', '画面に出た見た目', '文'].map((kind) => [kind, known(Object.keys(picked[kind]))])) },
  });
  for (const { kind, key, value } of answer.items) picked[kind][key] = value;
  const sel = {
    版: version,
    // 段の候補の番号は、値の内容の番号を「+」でつないだ形なので、1 件ずつに分ける
    値: Object.entries(picked['値']).filter(([, v]) => v !== HOLD).flatMap(([key, v]) => v.split('+').map((n) => ({ 値の使いみちのキー: key, 値の内容の番号: n }))),
    部品: Object.entries(picked['部品']).map(([key, kind]) => ({ まとまりの内容の番号: key.split(' ')[0], 部品の内容の番号: key.split(' ')[1], 区分: kind })),
    文: picked['文'],
    食い違い: picked['食い違い'],
    決まりの対象: picked['決まりの対象'],
    ...(candidates.looks?.length ? { 画面に出た見た目: Object.entries(picked['画面に出た見た目']).map(([use, v]) => ({ 使いみち: use, 見た目の番号: v === NOT_USED ? null : v })) } : {}),
  };
  const mark = fnv(canonical(sel));
  check('印', { 答え: escaped(answer.mark), 今: mark });
  return addSelectionIds({ ...sel, 確かめの印: mark });
}
