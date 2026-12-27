#!/usr/bin/env node
// 目的: 選ぶ画面が作る文(1 行目「<一覧の場所> の指摘(崩れ)を直して。」、2 行目「一覧の版: <先頭 12 桁>」、3 行目から直す番号、案か候補、値、直さない番号と理由の行)と、手で書いた「1、3 を直して」「全部直して」の形の文から、番号を読み取る共通の部品。parseAnswer は DESIGN.md の組の言い方、parseBreakReply は崩れの組の言い方(「決めてほしいこと 1 は候補 2」)を読む。今の一覧の版と合わない文は、読まずに stale を返す。パスの中の数字と、理由の中の数字、丸括弧、句点は、番号として読まない。正本は shared-scripts/finding-selection/ に置き、スキルは写しを持つ
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: なし
'use strict';
// 「1〜3」の形は、始めと終わりの間の番号に広げるため、範囲の終わりも取り出す
const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));

// 貼られた文の頭の行(結果のフォルダの行、画面のパスの行、一覧の版の行)を除いた文と、書かれた一覧の版の配列と、除いた行に番号が書かれていて読めない文(unread)を返す。パスと版の数字を番号として読まないため、文に分ける前に行ごとに除く
function takeHead(text) {
  const versions = [];
  const heads = [];
  // 改行の書き方の違いで行の末尾に残る文字を、行に分ける前に除く
  const body = text.replace(/\r/g, '').split('\n').map((line) => line
    // 絶対パス(/、C:\ の形)、./、../、~/ のどれかで始まる行と、数字でない字で始まり / を持つ相対パスの行だけを除く(引用符で囲んだパスも除く)。「1、3 の指摘を直して」は、番号の答えとして残す
    .replace(/^\s*["'`「]?(?:\/|\\\\|[A-Za-z]:[\\/]|~\/|\.{1,2}\/|[^\s、。()\d][^\s、。()]*\/).*?の(?:指摘|崩れ)を直して(?:。|$)/, (head) => { heads.push(head); return ''; })
    // 依頼の文の 2 行目の、画面のパスの中の数字を番号として読まないため
    .replace(/^\s*画面のパス\s*:.*$/, '')
    // 値が空か途中で切れた版も、合わない版として返すため、16 進でない文字も値として取り出す
    .replace(/^\s*一覧の版\s*:\s*([^\s。、]*)。?/, (_, v) => { versions.push(v); return ''; })).join('\n');
  // 「<パス> の 1、3 の指摘を直して。」のように、版の行がない文のパスのあとに番号があるときは、番号を黙って捨てずに聞き直す(フォルダの名前の数字と見分けられないため、番号としては読まない)
  const unread = versions.length > 0 ? [] : heads.filter((h) => /の\s*\d[\d\s、,~〜-]*番?\s*の(?:指摘|崩れ)を直して/.test(h));
  return { body, versions, unread };
}

// 書かれた一覧の版が、今の一覧の版の先頭 12 桁以上と同じか
// 先頭が短すぎる版は、別の一覧の版と重なるので、合わないとする
const sameVersion = (v, version) => /^[0-9a-f]{12,64}$/.test(v) && String(version ?? '').startsWith(v);

// 丸括弧の深さを数え、終わりの深さ(end)と、開く前に閉じたか(early)を返す
function depthOf(text) {
  let end = 0;
  let early = false;
  for (const c of text) {
    if (c === '(') end++;
    else if (c === ')' && end === 0) early = true;
    else if (c === ')') end--;
  }
  return { end, early };
}

// 「。」と改行で文に分ける(丸括弧の中では、入れ子も含めて切らない)
function sentences(text) {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (c === '。' || c === '\n')) out.push('');
    else out[out.length - 1] += c;
  }
  return out.filter((s) => s !== '');
}

// 返事を文の配列({ s: 文, reason: 切り出した理由 })に分ける。直さない理由の丸括弧の対が崩れた行は、行の最後の「)」までを理由とする。どこまでが理由かが決まらない行は broken に入れ、続く行の番号を理由に取り込まない
function statements(text) {
  // 理由の丸括弧を開いた文を見分けるため
  const opensReason = (s) => /直さない\s*\(/.test(s);
  // 行が、番号で始まる次の指示かを見分けるため(閉じていない理由の続きの行と分ける)
  const isOrder = (s) => /^\s*\d[\d\s、,~〜-]*(?:を?\s*直|は?\s*案|は\s*(?:直さない|\d+\s*(?:文字)?\s*で))/.test(s);
  const out = [];
  const broken = [];
  let open = '';
  const add = (s) => out.push(...sentences(s).map((x) => ({ s: x })));
  for (const line of text.split('\n')) {
    if (open !== '' && opensReason(open) && isOrder(line)) { broken.push(open); open = ''; }
    if (open !== '') {
      open += `\n${line}`;
      if (depthOf(open).end === 0) { add(open); open = ''; }
      continue;
    }
    const { end, early } = depthOf(line);
    if (opensReason(line) && (end > 0 || early)) {
      // 行の最後の「)」までを理由として取り出すため
      const m = line.match(/^([^()]*直さない)\s*\((.*)\)\s*。?\s*$/);
      // 理由の中に、文の終わりか次の「直さない(」があると、理由の終わりが 2 通りに読めるため
      if (m && !/\)\s*[。、]|直さない\s*\(/.test(m[2])) {
        const parts = sentences(m[1]);
        out.push(...parts.slice(0, -1).map((s) => ({ s })), { s: parts.at(-1), reason: m[2].trim() });
        continue;
      }
      if (m) { broken.push(line); continue; }
    }
    if (end > 0) open = line;
    else add(line);
  }
  if (open !== '' && opensReason(open)) broken.push(open);
  else if (open !== '') add(open);
  return { out, broken };
}

// 「直さない」のある文を、前の部分(head)と、後ろの丸括弧の中の理由(reason。入れ子の丸括弧も含める)に分ける。ない文は null
function skipOf(s, reason) {
  const at = s.indexOf('直さない');
  if (at < 0) return null;
  const head = s.slice(0, at);
  if (reason !== undefined) return { head, reason };
  const rest = s.slice(at + '直さない'.length).trimStart();
  if (!rest.startsWith('(')) return { head, reason: '' };
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '(') depth++;
    else if (rest[i] === ')') depth--;
    if (depth === 0) return { head, reason: rest.slice(1, i).trim() };
  }
  return { head, reason: '' };
}

// 直さない理由(丸括弧の中)の「勧める案」などを、指示として読んで消さないように、丸括弧の外の文だけを置き換える
function outside(text, re, fn) {
  let out = '';
  let plain = '';
  let depth = 0;
  for (const c of text) {
    if (c === '(') {
      if (depth === 0) { out += plain.replace(re, fn); plain = ''; }
      depth++;
    }
    if (depth > 0) out += c;
    else plain += c;
    if (c === ')' && depth > 0) depth--;
  }
  return out + plain.replace(re, fn);
}

// 返事の文から、直す番号、直さない番号と理由、案、値、「全部」と「勧める案で」の印、読めない文を集める。version は今の一覧の版(sha256 の 16 進 64 桁)で、「一覧の版: 」の行を持つ文だけが使う。
// 版が合わない文は stale に理由を入れ、番号を集めない。直すのスキルは、この戻り値を自分の一覧の形に合わせて仕上げる
function collectAnswer(reply, version) {
  const out = { fix: new Set(), skip: new Map(), plans: {}, values: {}, all: false, useRec: false, allPlan: null, bad: [], stale: '' };
  // ファイルの先頭に付くことがある見えない文字(BOM)を除き、全角の数字と括弧と読点を半角にそろえる
  const { body, versions, unread } = takeHead(String(reply).replace(/^\uFEFF/, '').normalize('NFKC'));
  const old = versions.filter((v) => !sameVersion(v, version));
  if (old.length > 0) { out.stale = `貼られた文の「一覧の版: ${old.join('、')}」が、今の一覧の版 ${String(version ?? '').slice(0, 12)} と合わないので、この文を使わない`; return out; }
  const { fix, skip, plans, values, bad } = out;
  const { out: parts, broken } = statements(body);
  unread.forEach((x) => bad.push(`${x.trim()}(番号は、パスの行と分けて「1、3 を直して」の形で書く)`));
  // 読めない文を 1 行で出すため、行の切れ目を空白にする
  broken.forEach((x) => bad.push(`${x.trim().replace(/\s+/g, ' ')}(理由の丸括弧の対が合わない。理由の中の丸括弧を「」に替える)`));
  // 「。」と改行で分けた文を、1 文ずつ読む(括弧の中の「。」では切らない)
  for (const part of parts) {
    // 「9 は案 2」を先に取り出し、案の番号を直す番号と取り違えないため
    let s = outside(part.s.trim(), /(\d+)\s*は?\s*案\s*(\d+)/g, (_, n, k) => { plans[n] = Number(k); fix.add(Number(n)); return ''; });
    // 「7 は 80 で」を先に取り出し、値を直す番号と取り違えないため
    s = outside(s, /(\d+)\s*は\s*(\d+)\s*(?:文字)?\s*で/g, (_, n, v) => { values[n] = Number(v); fix.add(Number(n)); return ''; });
    // 直さない理由の中の「勧める案」などを指示として読まないように、「直さない」のある文では丸括弧の外だけを置き換える
    const swap = (re, fn) => (s.includes('直さない') ? outside(s, re, fn) : s.replace(re, fn));
    // 「決めてもらう指摘は、案 2 で」を、すべてに当てる案の番号として取り出すため
    s = swap(/決めて[^\d。]*?案\s*(\d+)\s*で?/g, (_, k) => { out.allPlan = Number(k); return ''; });
    // 「勧める案で」を、番号のない案の指定として取り出すため
    s = swap(/(?:決めて[^。]*?)?(?:勧める|おすすめ|お勧め|推奨)\s*の?\s*案\s*で?/g, () => { out.useRec = true; return ''; });
    const no = skipOf(s, part.reason);
    // 「全部直して、4 は直さない」の「全部」も読むため、「直さない」の前の部分を見る
    if (/全部|すべて|全て/.test(no ? no.head : s) && /直/.test(s)) out.all = true;
    if (no) {
      const cut = no.head.lastIndexOf('直');
      nums(no.head.slice(0, cut + 1)).forEach((n) => fix.add(n));
      nums(no.head.slice(cut + 1)).forEach((n) => skip.set(n, no.reason));
    // 「1、3 を直して」と、番号と区切りだけの「1、3」を、直す番号として読むため
    } else if (/直/.test(s) || /^[\d\s、,~〜-]+$/.test(s)) nums(s).forEach((n) => fix.add(n));
    // どの形にも当たらない番号を、黙って捨てないため
    else if (/\d/.test(s)) bad.push(s);
  }
  if (!out.all && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(String(reply).trim());
  return out;
}

// items は選べる指摘(number、weight、decision_needed、options(案の数)、recommended(勧める案の番号か null)、needs_value(「値」「手」かなし))の配列
function parseAnswer(reply, items, version) {
  const got = collectAnswer(reply, version);
  if (got.stale) return { ok: false, unknown: [], bad: [], stale: got.stale };
  const { fix, skip, plans, values, all, useRec, allPlan, bad } = got;
  const by = new Map(items.map((e) => [e.number, e]));
  const asked = new Set(fix);
  if (all) items.forEach((e) => { if (!e.needs_value) fix.add(e.number); });
  skip.forEach((reason, n) => {
    fix.delete(n);
    asked.delete(n);
    if (reason === '') bad.push(`${n} は直さない理由が要る(「${n} は直さない(理由)」の形)`);
  });
  for (const n of fix) {
    const need = by.get(n)?.needs_value;
    if (!by.has(n)) continue;
    if (need === '手' && asked.has(n)) bad.push(`${n} は、値の決まらない箇所を手で直す指摘なので、番号で頼めない`);
    else if (need === '値' && values[n] === undefined) bad.push(`${n} は値が要る指摘なので、「${n} は (値) で直して」の形で値を添える`);
    else if (!need && values[n] !== undefined) bad.push(`${n} は値が要らない指摘なので、値を指定できない`);
    else if (values[n] < 1) bad.push(`${n} の値は 1 以上の整数にする`);
  }
  const waiting = items.find((e) => e.needs_value === '値');
  if (waiting && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(`直す指摘がない。値が要る指摘は「${waiting.number} は (値) で直して」の形で値を添える`);
  for (const n of fix) {
    const e = by.get(n);
    if (!e || e.decision_needed !== true || plans[n] !== undefined) continue;
    if (allPlan !== null) plans[n] = allPlan;
    else if (useRec) plans[n] = e.recommended >= 1 && e.recommended <= e.options ? e.recommended : 1;
    else bad.push(`${n} は、決めてもらう指摘なので、案の番号か「勧める案で」が要る`);
  }
  // 一覧にない番号を、小さい順に出して見つけやすくするため
  const unknown = [...new Set([...fix, ...skip.keys(), ...Object.keys(plans).map(Number)])].filter((n) => !by.has(n)).sort((a, b) => a - b);
  for (const [n, k] of Object.entries(plans)) {
    const e = by.get(Number(n));
    if (e && fix.has(Number(n)) && (e.decision_needed !== true || k < 1 || k > e.options)) bad.push(`${n} は案 ${k}`);
  }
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

// 崩れの組の返事を読む。「決めてほしいこと N」は一覧の番号(直すところの件数 + N)に替えて読む。
// 戻り値は { fix: Set, skip: Map(番号, 理由), chosen: { 番号: 候補の名前 }, all, recommended, bad: [読めない文], stale: 使わない理由 か '' }
function parseBreakReply(text, fixCount, version) {
  // 貼った文の先頭の BOM を除き、全角の数字と記号を半角にそろえてから読む
  const { body, versions, unread } = takeHead(String(text).replace(/^\uFEFF/, '').normalize('NFKC'));
  const out = { fix: new Set(), skip: new Map(), chosen: {}, all: false, recommended: false, bad: [], stale: '' };
  const old = versions.filter((v) => !sameVersion(v, version));
  if (old.length > 0) { out.stale = `貼られた文の「一覧の版: ${old.join('、')}」が、今の一覧の版 ${String(version ?? '').slice(0, 12)} と合わないので、この文を使わない`; return out; }
  // 依頼の文の頭の行のうち、パスが区切りを持たない形と、画面のパスと DESIGN.md の行を除くため
  const plain = body.replace(/^[^\n]*\.json\s*の(?:崩れ|指摘)?を?\s*(?:直して)?[。,、]?/gm, '').replace(/^\s*DESIGN\.md\s*:.*$/gm, '');
  const { out: parts, broken } = statements(plain);
  unread.forEach((x) => out.bad.push(x.trim()));
  // 読めなかった文は、改行と続く空白を 1 つの空白にして、1 行で表示する
  broken.forEach((x) => out.bad.push(x.trim().replace(/\s+/g, ' ')));
  // 候補を選んだ番号を、番号だけの指示より先に直す番号に入れるため、候補の文を全部の文から先に取り出す
  const rest = parts.map((part) => {
    let s = outside(part.s.trim(), /決めてほしいこと\s*(\d+)/g, (_, n) => String(fixCount + Number(n)));
    s = outside(s, /直すところ\s*(\d+)/g, (_, n) => n);
    s = outside(s, /(\d+)\s*は?\s*候補\s*(\d+|「[^」]*」)\s*で?/g, (_, n, k) => { out.fix.add(Number(n)); out.chosen[n] = k.startsWith('「') ? k.slice(1, -1) : `候補 ${k}`; return ''; });
    s = outside(s, /(\d+)\s*は?\s*勧める候補\s*で?/g, (_, n) => { out.fix.add(Number(n)); out.chosen[n] = '勧める候補'; return ''; });
    s = outside(s, /(?:決めてほしいこと|決める件)?\s*は?[、,]?\s*勧める候補\s*で/g, () => { out.recommended = true; return ''; });
    return { s, reason: part.reason };
  });
  for (const { s, reason } of rest) {
    const no = skipOf(s, reason);
    // 「全部直して」の形は、指摘の番号を持たないので、語の組で見分ける
    if (/全部|すべて|全て/.test(no ? no.head : s) && /直/.test(s)) out.all = true;
    if (no) {
      // 「直さない」の前に直す番号があるときは、「直」の字で分ける
      const cut = no.head.lastIndexOf('直');
      nums(no.head.slice(0, cut + 1)).forEach((n) => out.fix.add(n));
      nums(no.head.slice(cut + 1)).forEach((n) => out.skip.set(n, no.reason));
    } else if (/直/.test(s) || /^[\d\s,、~〜-]+$/.test(s)) nums(s).forEach((n) => out.fix.add(n));
    // 番号でも語でもない文に数字があるときは、読めなかった番号の書き損じとして扱う
    else if (/\d/.test(s)) out.bad.push(s);
  }
  out.skip.forEach((_, n) => out.fix.delete(n));
  return out;
}

// 崩れの一覧の版。調べ直しは、最初の一覧の欄「組み込み」だけを書き換えるので、その欄を除いて計算し、前のレポートで選んだ文が使えるようにする
function breakListVersion(bytes) {
  const list = JSON.parse(Buffer.from(bytes).toString('utf8'));
  delete list.runs[0].properties.組み込み;
  return require('crypto').createHash('sha256').update(JSON.stringify(list)).digest('hex');
}

// 崩れの候補の文を、読点で分ける。かぎ括弧と丸括弧の中の読点では分けない。選ぶ画面と直すスキルが、同じ番号で同じ候補を指すために、ここに置く
function splitCandidates(text) {
  const out = [''];
  let depth = 0;
  for (const c of String(text || '')) {
    if ('「(（'.includes(c)) depth++;
    else if ('」)）'.includes(c)) depth = Math.max(0, depth - 1);
    if (depth === 0 && c === '、') out.push('');
    else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

module.exports = { breakListVersion, collectAnswer, parseAnswer, parseBreakReply, sameVersion, splitCandidates };
