#!/usr/bin/env node
// 目的: 選ぶ画面が作る文(1 行目「<一覧の場所> の指摘(崩れ)を直して。」、2 行目「一覧の版: <先頭 12 桁>」、3 行目から直す番号、案か候補、値、直さない番号と理由の行)と、手で書いた「1、3 を直して」「全部直して」の形の文から、番号を読み取る共通の部品。parseAnswer は DESIGN.md の組の言い方、parseBreakReply は崩れの組の言い方(「決めてほしいこと 1 は候補 2」)を読む。今の一覧の版と合わない文は、読まずに stale を返す。パスの中の数字と、理由の中の数字、丸括弧、句点は、番号として読まない。正本は shared-scripts/finding-selection/ に置き、スキルは写しを持つ
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
'use strict';
const path = require('node:path');
require('./スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync, 字を替える } = require('./shared/確かめる.mjs');
// 字を SQL の決まりに渡して、答えを受け取る。NUL の字と、対のないサロゲートは、SQL に渡すと別の字になるので、文にない私用領域の字に 1 つずつ替えて run に渡し、戻った字で元に戻す
function swapped(text, run) {
  const { 替える, 戻す } = 字を替える(text);
  const sent = 替える(text);
  const got = run(sent);
  return 戻す(got);
}
// 返事の文を渡して、決まりの答えを受け取る
const judgeReply = (rules, reply, extra) => swapped(String(reply), (sent) => judgeSync({ rules: path.join(__dirname, rules), inputs: { 返事: { 中身: { 文: sent, ...extra } } } }).出す物.答え);

// 返事の文から、直す番号、直さない番号と理由、案、値、「全部」と「勧める案で」の指定、読めない文を集める。version は今の一覧の版(sha256 の 16 進 64 桁)で、「一覧の版: 」の行を持つ文だけが使う。
// 版が合わない文は stale に理由を入れ、番号を集めない。直すのスキルは、この戻り値を自分の一覧の形に合わせて仕上げる
function collectAnswer(reply, version) {
  const got = judgeReply('決まり/まとめ.sql/返事を読む.sql', reply, { 版: String(version ?? '') });
  return { ...got, fix: new Set(got.fix), skip: new Map(got.skip), plans: Object.fromEntries(got.plans), values: Object.fromEntries(got.values) };
}

// items は選べる指摘(number、weight、decision_needed、options(案の数)、recommended(勧める案の番号か null)、needs_value(「値」「手」かなし))の配列
function parseAnswer(reply, items, version) {
  const got = collectAnswer(reply, version);
  if (got.stale) return { ok: false, unknown: [], bad: [], stale: got.stale };
  const { fix, skip, plans, values, all, useRec, allPlan, bad } = got;
  const by = new Map(items.map((e) => [e.number, e]));
  const asked = new Set(fix);
  if (all) items.forEach((e) => { if (!e.needs_value) fix.add(e.number); });
  skip.forEach((_, n) => {
    fix.delete(n);
    asked.delete(n);
  });
  // 決めてもらう指摘で案の番号がないものに、返事の全部に当てる案か、勧める案を入れる
  for (const n of fix) {
    const e = by.get(n);
    if (!e || e.decision_needed !== true || plans[n] !== undefined) continue;
    if (allPlan !== null) plans[n] = allPlan;
    else if (useRec) plans[n] = e.recommended >= 1 && e.recommended <= e.options ? e.recommended : 1;
  }
  // 外れの文と、一覧にない番号は、決まり 決まり/まとめ.sql/返事の外れ.sql が決める
  const found = judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/返事の外れ.sql'), inputs: { 返事: { 中身: {
    items,
    fix: [...fix].map((n) => ({ n, 字: String(n), 頼んだ: asked.has(n) })),
    skip: [...skip].map(([n, reason]) => ({ n, 字: String(n), 理由: reason })),
    値: values,
    案: plans,
    案の組: Object.entries(plans).map(([n, k]) => ({ n: Number(n), 番号: n, 案: String(k), 直す: fix.has(Number(n)) })),
    先の外れ: bad.length,
  } } } }).出す物;
  bad.push(...found.bad);
  const { unknown } = found;
  if (unknown.length > 0 || bad.length > 0) return { ok: false, unknown, bad };
  const rank = (n) => (by.get(n).weight === '直す' ? 0 : 1);
  // 重さが「直す」の番号を先に、同じ重さの中を番号の小さい順に並べるため
  const fixList = [...fix].sort((a, b) => rank(a) - rank(b) || a - b);
  return {
    ok: true,
    fix: fixList.map((number) => ({ number, ...(plans[number] !== undefined ? { plan: plans[number] } : {}), ...(values[number] !== undefined ? { value: values[number] } : {}) })),
    // 直さない番号は、番号の小さい順に残すため
    skip: [...skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => ({ number, reason })),
    useRec,
  };
}

// 崩れの組の返事を読む。「決めてほしいこと N」は一覧の番号(直すところの件数 + N)に替えて読む。読み方は、決まり 決まり/まとめ.sql/崩れの返事.sql が決める
// 戻り値は { fix: Set, skip: Map(番号, 理由), chosen: { 番号: 候補の名前 }, all, recommended, bad: [読めない文], stale: 使わない理由 か '' }
function parseBreakReply(text, fixCount, version) {
  const got = judgeReply('決まり/まとめ.sql/崩れの返事.sql', text, { 版: String(version ?? ''), 件数: fixCount });
  return { ...got, fix: new Set(got.fix), skip: new Map(got.skip), chosen: Object.fromEntries(got.chosen) };
}

// 崩れの一覧の版。調べ直しは、最初の一覧の欄「組み込み」だけを書き換えるので、その欄を除いて計算し、前のレポートで選んだ文が使えるようにする
function breakListVersion(bytes) {
  const list = JSON.parse(Buffer.from(bytes).toString('utf8'));
  delete list.runs[0].properties.組み込み;
  // 版の字は、決まり 決まり/まとめ.sql/一覧の版.sql が作る
  return judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/一覧の版.sql'), inputs: { 一覧: { 値: JSON.stringify(list) } } }).出す物.版;
}

// 崩れの候補の文を、読点で分ける。かぎ括弧と丸括弧の中の読点では分けない。選ぶ画面と直すスキルが、同じ番号で同じ候補を指すために、ここに置く。分け方は、決まり 決まり/まとめ.sql/候補の名前.sql が決める
function splitCandidates(text) {
  return swapped(String(text || ''), (sent) => judgeSync({ rules: path.join(__dirname, '決まり/まとめ.sql/候補の名前.sql'), inputs: { 文: { 値: sent } } }).出す物.labels);
}

module.exports = { breakListVersion, collectAnswer, judgeReply, parseAnswer, parseBreakReply, splitCandidates };
