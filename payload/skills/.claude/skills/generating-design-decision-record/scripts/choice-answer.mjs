#!/usr/bin/env node
// 目的: 決定の選択の画面が作る「チャットに貼る文」(答えの文)を作る関数(画面にも関数の文のまま埋める)と、答えの文を読み、決定の候補の初めの案と合わせて、決定の選択.json の中身の全体に戻す部品。答えの文は、初めの案から変えた項目と、食い違う組と、書き入れた決まりの対象だけを持つ。build-choices.mjs(画面に初めの案を埋める)と find-choices.mjs(答えの文を読む)が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし(答えの文と決定の候補は、引数で受け取る)
// 書くもの: なし
// 終了コード: なし(答えの文を読めないときは、AnswerError を投げる)
import { canonical, fnv } from './choices.mjs';
import { addSelectionIds } from './read-decisions.mjs';

export const ANSWER_HEAD = '決定の選択の答え';
export const ANSWER_TAIL = '決定の選択の答えの終わり';
export const HOLD = '保留';
export const NOT_USED = '使わない';
export class AnswerError extends Error {}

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
  lines.push('確かめの印: ' + sel['確かめの印'], tail);
  return lines.join('\n');
}

// 答えの文の始まりの行から終わりの行までを、版と、項目の行と、確かめの印に分ける。前後に書かれた文は読み飛ばす。
export function parseAnswer(text) {
  // 貼るときに行末に付く CR と空白で行の一致が外れないように、行末の空白を除く
  const lines = String(text).split('\n').map((l) => l.replace(/\s+$/, ''));
  const head = lines.lastIndexOf(ANSWER_HEAD);
  if (head < 0) throw new AnswerError(`答えの文に、始まりの行「${ANSWER_HEAD}」がない`);
  const tail = lines.indexOf(ANSWER_TAIL, head);
  if (tail < 0) throw new AnswerError(`答えの文に、終わりの行「${ANSWER_TAIL}」がない(文が途中で切れている)`);
  const out = { version: null, mark: null, items: [] };
  for (const line of lines.slice(head + 1, tail)) {
    if (line === '') continue;
    // 版と確かめの印の行は、名前と値の 2 つに分ける
    const single = line.match(/^(版|確かめの印): (\S+)$/);
    if (single) { out[single[1] === '版' ? 'version' : 'mark'] = single[2]; continue; }
    // 項目の行は、項目の種類、番号か名前、選んだものの 3 つに分ける。選んだものは「: 」を含むので、最初の「: 」で分ける
    const item = line.match(/^(値|部品|画面に出た見た目|文|食い違い|決まりの対象) (.+?): (.+)$/);
    if (!item) throw new AnswerError(`答えの文の行「${line.slice(0, 80)}」が、決めた形でない`);
    out.items.push({ kind: item[1], key: item[2], value: item[3] });
  }
  if (!out.version || !out.mark) throw new AnswerError('答えの文に、「版: 」か「確かめの印: 」の行がない');
  return out;
}

// 答えの文と決定の候補から、決定の選択の全体を作る。画面が集めた選択の確かめの印と、作った選択の確かめの印が違うときは、文が欠けたか書き換わっているので止める。
export function selectionFromAnswer(text, candidates, version) {
  const answer = parseAnswer(text);
  if (answer.version !== version) throw new AnswerError('答えの文の版が、今の決定の候補と違う(前の画面で作った文である)');
  const picked = { ...baseOf(candidates), 食い違い: {}, 決まりの対象: {} };
  const pairs = new Set((candidates.conflicts ?? []).map((p) => p.id));
  const sentences = new Set(candidates.sentences.map((s) => s.key));
  for (const { kind, key, value } of answer.items) {
    const known = kind === '食い違い' ? pairs.has(key) : kind === '決まりの対象' ? sentences.has(key) : Object.hasOwn(picked[kind], key);
    if (!known) throw new AnswerError(`答えの文の「${kind} ${key}」が、今の決定の候補にない`);
    picked[kind][key] = value;
  }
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
  if (mark !== answer.mark) throw new AnswerError('答えの文の確かめの印が、書かれた選びと合わない(文が欠けたか、書き換わっている)');
  return addSelectionIds({ ...sel, 確かめの印: mark });
}
