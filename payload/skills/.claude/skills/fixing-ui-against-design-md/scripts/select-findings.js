#!/usr/bin/env node
// 目的: 返事の文か、直す指摘の選択のファイル(承認の配列を持つ JSON)から、直す番号、選んだ案の番号、直さない番号と理由を取り出し、「勧める案で」の返事のときは一覧の JSON の勧める案を選んだ案に入れ、直す対象の SARIF の指摘の一覧から番号の指摘を抜き出して重さの重い順に並べ、選んだ指摘の中身と直す前の文を書く(step 3-1)
// 引数: "<直す対象の json のパス>" "<返事のファイルのパス>" "<選んだ指摘の JSON のパス>"。返事のファイルが「承認」の配列を持つ JSON なら、選択のファイルとして読み(一覧の版が今の一覧と合う最後の承認を使い、合う承認がなければ終了コード 1)、承認の fix(番号と案)と skip を使い、「勧める案で」が true なら一覧の JSON の勧める案を選んだ案にする。返事が文で、直す対象の json と同じフォルダの 照合の記録/確定した入力.json の終わり方が「修正まで」なら、終了コード 1 にする。返事の文は、「全部直して」、「1、3 を直して。9 は案 2」、「4 は直さない(理由)」、「決めてもらう指摘は、勧める案で」、「決めてもらう指摘は、案 2 で」、「7 は 80 で直して」(値が要る指摘の値。丸括弧の外だけ)の形と、その組み合わせを読む。利用者が指定した値は、指摘の案の {値} に入れる。全角の数字と括弧と読点「,」は、半角と同じに読む
// 読むもの: <直す対象の json のパス>、<返事のファイルのパス>、返事が文のときの、直す対象の json と同じフォルダの 照合の記録/確定した入力.json、直す対象の json の結果ごとの 勧める案
// 書くもの: <選んだ指摘の JSON のパス>と、同じフォルダの 選んだ指摘の中身.json(直す番号と直さない番号の指摘の旧欄の配列。直す番号を先に、直さない番号を後に並べる)と、同じフォルダの 直す前の文.json(JSON は {"<番号>": {"line", "before"(指摘の fix_before)}}。kind が insert の指摘と、fix_before が空の指摘は入れない)(どれも終了コード 0 のときだけ)。標準出力にも同じ 1 行の JSON を出す。JSON は {"fix": 重さが「直す」の番号を先に、同じ重さの中を番号の小さい順に並べた直す番号の配列, "skip": [{"number", "reason"(返事の括弧の中の理由。ないときは空の文字列)}], "plans": {"<直す番号>": <使う案の番号(案が 2 つ以上ある直す指摘のすべてが持つ。返事で案を選んでいないときは、勧める案、なければ 1)>}} と、選んだ案が 2 件目からの変更を持つ番号だけの "changes"({"<番号>": [{"file", "before", "occurrence", "after"}]}。選んだ案がないときは勧める案、なければ案 1)と、直したあとの見た目を持つ番号の "looks"({"<番号>": "<直したあとの見た目の 1 文>"})と、「勧める案で」の返事のときだけ "no_recommended"(一覧の JSON に勧める案がないか、勧める案が案の数の範囲の外で、案 1 にした番号の配列)と、1 件以上のときだけの "value_needed"(値が要るのに直す番号にも直さない番号にもない番号の配列)と "manual_needed"(手で直す指摘の番号の配列)を持つ。終了コード 1 のときは、標準出力に「一覧にない番号: 」か「読み取れない返事: 」の行。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。1 は一覧にない番号か読み取れない返事がある。2 は引数か json か返事のファイルの誤り
// ファイルを読み書きする関数とパスの関数を読み込み、直す対象の json と返事を読み、選んだ指摘を書く
const fs = require("fs");
const path = require("path");
const { listVersion, toFindings, pickApproval } = require("./sarif-findings.js");
const { PLACEHOLDER } = require("./limit-values.js");
// 「。」と改行で文に分ける(丸括弧の中では、入れ子も含めて切らない)
const sentences = (text) => {
  const out = [""];
  let depth = 0;
  for (const c of text) {
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && (c === "。" || c === "\n")) out.push("");
    else out[out.length - 1] += c;
  }
  return out.filter((s) => s !== "");
};
// 丸括弧の外の文だけを置き換える
const outside = (text, re, fn) => {
  let out = "", plain = "", depth = 0;
  for (const c of text) {
    if (c === "(") { if (depth === 0) { out += plain.replace(re, fn); plain = ""; } depth++; }
    if (depth > 0) out += c;
    else plain += c;
    if (c === ")" && depth > 0) depth--;
  }
  return out + plain.replace(re, fn);
};
// 指定された値を {値} に入れる。引用符のない ={値} は、jsx と tsx では ={80}、ほかは ="80" にする
const fill = (text, value, file) => String(text)
  .split("=" + PLACEHOLDER).join(/\.(jsx|tsx)$/i.test(file) ? `={${value}}` : `="${value}"`)
  .split(PLACEHOLDER).join(String(value));
// 引数が 3 つでなければ、呼び出しの誤りを、返事の誤りの 1 と分けて、終了コード 2 で返す
if (process.argv.length !== 5) { console.error("使い方: node select-findings.js <直す対象の json のパス> <返事のファイルのパス> <選んだ指摘の JSON のパス>\n理由: select-findings.js の引数が、直す対象の json のパスと返事のファイルのパスと選んだ指摘の JSON のパスの 3 つでない。\nユーザーが次にすること: もう一度返事をする。"); process.exit(2); }
// 読むファイルと書くファイルを決める
const [jsonPath, replyPath, outPath] = process.argv.slice(2);
// 読んだ配列を次の行で入れる
let list;
// 読めないか SARIF の指摘の一覧でない json を、返事の誤りの 1 と分けて、終了コード 2 で返す
const bye = (why) => { console.error(`${why}: ${jsonPath}\n理由: ${jsonPath} を読めないか、指摘の一覧の形と違う。\nユーザーが次にすること: checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。`); process.exit(2); };
let listBuf;
try { listBuf = fs.readFileSync(jsonPath); } catch { bye("json を読めない"); }
// SARIF の結果を、旧欄の指摘の配列にする
try { list = toFindings(JSON.parse(listBuf.toString("utf8"))); } catch { bye("json が SARIF の指摘の一覧でない"); }
// 整数の number を持たない結果がある json は、番号で指摘を引けないので、呼び出しの誤りとして返す
if (list.some((e) => !Number.isInteger(e.number))) bye("json が番号を持つ指摘の一覧でない");
// 直さないと決めた箇所への別の決まりの指摘と、前の回の写しのなくなった指摘は、直す指摘ではないので、選べる指摘から外す
list = list.filter((e) => e.status !== "直さないと決めた箇所への、別の決まりの指摘" && e.status !== "なくなった");
let reply;
try { reply = fs.readFileSync(replyPath, "utf8"); } catch { console.error(`返事のファイルを読めない: ${replyPath}\n理由: 返事のファイル ${replyPath} を読めない。\nユーザーが次にすること: もう一度返事をする。`); process.exit(2); }
// 返事のファイルが「一覧の版」を持つ JSON なら、直す指摘の選択のファイルとして読む
let selJson = null;
try { const o = JSON.parse(reply); if (o && typeof o === "object" && !Array.isArray(o) && "承認" in o) selJson = o; } catch { selJson = null; }
// 返事が文のとき、終わり方が「修正まで」の一覧は、文の返事を受け付けずに、HTML で選んで保存する手順を返す
if (!selJson) {
  let end = null;
  try { end = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(jsonPath)), "照合の記録", "確定した入力.json"), "utf8"))["終わり方"]; } catch { end = null; }
  if (end === "修正まで") { const html = path.join(path.dirname(path.resolve(jsonPath)), path.basename(jsonPath) === "指摘の一覧.json" ? "指摘の一覧.html" : "調べ直しの結果.html"); console.error(`理由: 終わり方が「修正まで」の一覧は、文の返事を受け付けない。\nユーザーが次にすること: ${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、もう一度「直して」と頼む。`); process.exit(1); }
}
// 一覧の JSON の結果ごとの 勧める案(突き合わせのスキルが決めてもらう指摘に書いた案の番号)を、番号から引く表に入れる
const rec = {};
for (const r of JSON.parse(listBuf.toString("utf8")).runs[0].results) if (Number.isInteger(r.properties.勧める案)) rec[r.properties.number] = r.properties.勧める案;
// 番号が一覧にあるかと、重さと案の数を引くために、番号から指摘を引く表を作る
const byNumber = new Map(list.map((e) => [e.number, e]));
// 番号の並びと範囲の両方を読むために、文から番号を取り出し、「1〜3」の形は 1 から 3 の番号に広げる
const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));
// 文ごとに読んだ結果を集める入れ物(直す番号、直さない番号と理由、選んだ案、読み取れない文)
const fix = new Set(), skip = new Map(), plans = {}, values = {}, bad = [];
// 返事のどの文に書かれたかによらず、あとで使うために、「全部」の印、「勧める案で」の印、決めてもらう指摘のすべてに当てる案の番号を持つ
let all = false, useRec = false, allPlan = null;
// 選択のファイルのときは、一覧の版が今の一覧と合う最後の承認を使い、承認の fix(番号と案)と skip と「勧める案で」を読む。合う承認がないときと形が違うときは、返事の誤りの終了コード 1 で返す
if (selJson) {
  const html = path.join(path.dirname(path.resolve(jsonPath)), path.basename(jsonPath) === "指摘の一覧.json" ? "指摘の一覧.html" : "調べ直しの結果.html");
  const how = `${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、もう一度「直して」と頼む。`;
  const approval = pickApproval(selJson, listVersion(listBuf), path.basename(jsonPath));
  const okShape = approval && Array.isArray(approval.fix) && approval.fix.every((x) => x && Number.isInteger(x.number)) && Array.isArray(approval.skip) && approval.skip.every((x) => x && Number.isInteger(x.number));
  if (!okShape) { console.error(`理由: 選択のファイルに、一覧の版が今の一覧 ${jsonPath} と合う承認がないか、承認が fix と skip を持つ形でない。\nユーザーが次にすること: ${how}`); process.exit(1); }
  approval.fix.forEach((x) => { fix.add(x.number); if (x.plan !== undefined) plans[x.number] = Number(x.plan); if (x.value !== undefined) values[x.number] = Number(x.value); });
  approval.skip.forEach((x) => skip.set(x.number, String(x.reason ?? "").trim()));
  useRec = approval["勧める案で"] === true;
}
// 返事を全角から半角に揃え、「。」と改行で文に分けて 1 文ずつ読む。括弧の中は切らないので、理由の括弧の中の「。」で文を切らない。選択のファイルのときは、文を読まない
for (const raw of selJson ? [] : sentences(reply.normalize("NFKC"))) {
  // 「<番号> は案 <番号>」を取り出して、選んだ案と直す番号に入れ、文から消す。案を選んだ指摘を直す番号に入れ、残りの文を次の行で読むため
  let s = outside(raw.trim(), /(\d+)\s*は?\s*案\s*(\d+)/g, (_, n, k) => { plans[n] = Number(k); fix.add(Number(n)); return ""; });
  // 「<番号> は <値> で」を値の指定にし、直す番号に入れる
  s = outside(s, /(\d+)\s*は\s*(\d+)\s*(?:文字)?\s*で/g, (_, n, v) => { values[n] = Number(v); fix.add(Number(n)); return ""; });
  // 「決めて〜案 <番号> で」をすべてに当てる案の番号にし、「勧める案で」「おすすめの案で」「推奨の案で」で「勧める案で」の印を立て、どちらも文から消す。番号のない案の指定を、読み取れない文や直す番号と取り違えないため
  s = s.replace(/決めて[^\d。]*?案\s*(\d+)\s*で?/g, (_, k) => { allPlan = Number(k); return ""; }).replace(/(?:決めて[^。]*?)?(?:勧める|おすすめ|お勧め|推奨)\s*の?\s*案\s*で?/g, () => { useRec = true; return ""; });
  // 直さない番号と理由を分けて読むために、「直さない」の前の部分と、後ろの括弧の中の理由を取り出す
  const no = s.match(/^(.*?)直さない\s*(?:\(([^)]*)\))?/);
  // 「直さない」の前の部分か文が「全部」「すべて」「全て」を持ち、文が「直」を持てば、「全部」の印を立てる。「全部直して」を、直さない番号と同じ文に書いた返事も読むため
  if (/全部|すべて|全て/.test(no ? no[1] : s) && /直/.test(s)) all = true;
  // 「直さない」があれば、その前の部分の最後の「直」より前の番号を直す番号に、後ろの番号を直さない番号と理由に入れる。「1 を直して、4 は直さない」の 1 を直さない番号に入れないため
  if (no) { const cut = no[1].lastIndexOf("直"); nums(no[1].slice(0, cut + 1)).forEach((n) => fix.add(n)); nums(no[1].slice(cut + 1)).forEach((n) => skip.set(n, (no[2] || "").trim())); }
  // 「直さない」がなく、文が「直」を持つか番号と区切りだけなら、文の番号を直す番号に入れる。「1、3 を直して」と「1、3」を読むため
  else if (/直/.test(s) || /^[\d\s、,~〜-]+$/.test(s)) nums(s).forEach((n) => fix.add(n));
  // どの形にも当たらず数字を持つ文は、読めなかった番号を黙って捨てないために、読み取れない文に入れる
  else if (/\d/.test(s)) bad.push(s);
}
// 番号のない返事を、0 件の正常と分けて返すために、直す番号も直さない番号も「全部」の印も読み取れない文もなければ、返事の全文を読み取れない文に入れる
if (!selJson && !all && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(reply.trim());
// 番号で頼んだ指摘を、「全部直して」で入る指摘と分けて持つ
const asked = new Set(fix);
// 「全部直して」を、直さないと決めた指摘と、値が要る指摘と手で直す指摘を除く配列のすべての番号にする
if (all) list.filter((e) => e.status !== "直さないと決めた" && !e.needs_value).forEach((e) => fix.add(e.number));
// 「全部直して。4 は直さない」の 4 を直さないために、直さない番号を直す番号から除く
skip.forEach((_, n) => { fix.delete(n); asked.delete(n); });
// 値の指定と指摘が合わない返事を、読み取れない文に入れる
for (const n of fix) {
  const e = byNumber.get(n);
  if (!e) continue;
  if (e.needs_value === "手") { if (selJson || asked.has(n)) bad.push(`${n} は、値の決まらない箇所を手で直す指摘なので、番号で頼めない`); }
  else if (e.needs_value === "値" && values[n] === undefined) bad.push(`${n} は値が要る指摘なので、「${n} は (値) で直して」の形で値を添える`);
  else if (!e.needs_value && values[n] !== undefined) bad.push(`${n} は値が要らない指摘なので、値を指定できない`);
  else if (values[n] !== undefined && !(Number.isInteger(values[n]) && values[n] >= 1)) bad.push(`${n} の値は 1 以上の整数にする`);
}
const waiting = list.find((e) => e.needs_value === "値" && e.status !== "直さないと決めた");
if (waiting && fix.size === 0 && skip.size === 0 && bad.length === 0) bad.push(`直す指摘がない。値が要る指摘は「${waiting.number} は (値) で直して」の形で値を添える`);
// 案 1 にした番号を親に返すために、勧める案のない番号を集める
const noRec = [];
// 直す番号のうち、決めてもらうことの指摘(decision_needed が true で、fix_after が配列)で番号で案を選んでいないものに、すべてに当てる案の番号か、「勧める案で」の印があれば一覧の JSON の勧める案を入れ、勧める案がないか範囲の外なら案 1 を入れて、勧める案のない番号に入れる。番号で選んだ案(「9 は案 2」)を先に使う
for (const n of fix) { const e = byNumber.get(n); if (!e || e.decision_needed !== true || !Array.isArray(e.fix_after) || plans[n] !== undefined) continue; if (allPlan !== null) plans[n] = allPlan; else if (useRec && rec[n] >= 1 && rec[n] <= e.fix_after.length) plans[n] = rec[n]; else if (useRec) { plans[n] = 1; noRec.push(n); } }
// 後のスクリプトが違う案を見ないように、案が 2 つ以上ある直す指摘のうち、返事で案を選んでいないものにも、使う案の番号(勧める案、なければ 1)を入れる
for (const n of fix) { const e = byNumber.get(n); if (e && Array.isArray(e.fix_after) && e.fix_after.length >= 2 && plans[n] === undefined) plans[n] = rec[n] >= 1 && rec[n] <= e.fix_after.length ? rec[n] : 1; }
// 一覧にない番号を中止の理由に書けるように、直す番号、直さない番号、案を選んだ番号のうち配列にない番号を、小さい順に集める
const unknown = [...new Set([...fix, ...skip.keys(), ...Object.keys(plans).map(Number)])].filter((n) => !byNumber.has(n)).sort((a, b) => a - b);
// ない案で直さないために、直す番号の選んだ案が、案の配列を持たないか、案の数の範囲の外なら、読み取れない文に入れる
for (const [n, k] of Object.entries(plans)) { const e = byNumber.get(Number(n)); if (e && fix.has(Number(n)) && (!Array.isArray(e.fix_after) || k < 1 || k > e.fix_after.length)) bad.push(`${n} は案 ${k}`); }
// 親が中止の理由に番号を写せるように、一覧にない番号の行を標準出力に出す
if (unknown.length) console.log(`一覧にない番号: ${unknown.join("、")}`);
// 親が中止の理由に文を写せるように、読み取れない文の行を標準出力に出す
if (bad.length) console.log(`読み取れない返事: ${bad.join("、")}`);
// 返事の誤りを、終了コード 1 で返す
if (unknown.length || bad.length) { console.error(`理由: 返事から直す番号を読み取れないか、指摘の一覧にない番号がある(${[unknown.length ? `一覧にない番号: ${unknown.join("、")}` : "", bad.length ? `読み取れない返事: ${bad.join("、")}` : ""].filter(Boolean).join("。")})。\nユーザーが次にすること: 指摘の一覧にある番号か「全部直して」を書いて、もう一度返事をする。`); process.exit(1); }
// 指定された値を、案と 2 件目からの変更の {値} に入れ、指摘に user_value を持たせる
for (const n of fix) {
  if (values[n] === undefined) continue;
  const e = byNumber.get(n);
  e.user_value = values[n];
  e.fix_after = Array.isArray(e.fix_after) ? e.fix_after.map((x) => fill(x, values[n], e.file)) : fill(e.fix_after, values[n], e.file);
  e.other_changes = e.other_changes.map((g) => g.map((c) => ({ ...c, after: fill(c.after, values[n], c.file) })));
}
// 重さの重い順に並べるために、重さが「直す」なら 0、ほかは 1 を返す
const rank = (n) => (byNumber.get(n).weight === "直す" ? 0 : 1);
// 決めた形と順で結果を返すために、直す番号を重さと番号の順に並べ、直さない番号を番号の順に並べ、直す番号の案だけを残す
const out = { fix: [...fix].sort((a, b) => rank(a) - rank(b) || a - b), skip: [...skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => ({ number, reason })), plans: Object.fromEntries(Object.entries(plans).filter(([n]) => fix.has(Number(n)))) };
// 親が直しの報告に、案 1 で直した番号を書けるように、「勧める案で」の印があれば、勧める案のない番号を小さい順に並べて no_recommended にする
if (useRec) out.no_recommended = noRec.sort((a, b) => a - b);
// 値がないために直さない指摘を、直しの報告に書けるように渡す
const waitingFor = (kind) => list.filter((e) => e.needs_value === kind && e.status !== "直さないと決めた" && !fix.has(e.number) && !skip.has(e.number)).map((e) => e.number).sort((a, b) => a - b);
const valueNeeded = waitingFor("値"), manualNeeded = waitingFor("手");
if (valueNeeded.length) out.value_needed = valueNeeded;
if (manualNeeded.length) out.manual_needed = manualNeeded;
// 行の範囲が 2 行以上の指摘は、範囲の中に同じ文が残らないかを check-fix-plan.mjs が確かめるので、範囲と直す前の文を渡す
const places = Object.fromEntries(out.fix.map((n) => byNumber.get(n)).filter((e) => e && e.line_end > e.line && typeof e.fix_before === "string" && e.fix_before.trim() !== "").map((e) => [e.number, { line: e.line, line_end: e.line_end, before: e.fix_before }]));
if (Object.keys(places).length) out.places = places;
// 変更の組のすべてを 1 つの直しとして書くため、選んだ案の、2 件目からの変更(changes)と、直したあとの見た目(looks)を、直す番号ごとに渡す。選んだ案がない決めてもらう指摘は、勧める案、なければ案 1 とする(step 3-2 の決まりと同じ)。
const chosenIndex = (n) => { const e = byNumber.get(n); if (!e || !Array.isArray(e.fix_after)) return 0; const k = plans[n] !== undefined ? plans[n] : (rec[n] >= 1 && rec[n] <= e.fix_after.length ? rec[n] : 1); return k - 1; };
const changes = {}, looks = {};
for (const n of out.fix) {
  const e = byNumber.get(n), k = chosenIndex(n);
  const group = Array.isArray(e.other_changes) && Array.isArray(e.other_changes[k]) ? e.other_changes[k] : [];
  if (group.length) changes[n] = group.map((c) => ({ file: c.file, before: c.before, occurrence: c.occurrence ?? 1, after: c.after }));
  const look = Array.isArray(e.after_look) ? e.after_look[k] : e.after_look;
  if (typeof look === "string" && look !== "") looks[n] = look;
}
if (Object.keys(changes).length) out.changes = changes;
if (Object.keys(looks).length) out.looks = looks;
// 親と結果を確かめるスクリプトが結果を JSON として読めるように、選んだ指摘の JSON のファイルに書き、標準出力にも 1 行で出す
try { fs.writeFileSync(outPath, JSON.stringify(out) + "\n"); } catch { console.error(`選んだ指摘の JSON を書けない: ${outPath}\n理由: ${outPath} に書けない。\nユーザーが次にすること: 一時フォルダに書けるかを確かめてから、もう一度返事をする。`); process.exit(2); }
// check-fix-plan.mjs が、まとめた直しの前の文を比べられるように、直す番号の指摘の行と直す前の文を、選んだ指摘の JSON と同じフォルダの 直す前の文.json に書く。kind が insert の指摘と、直す前の文が空の指摘は入れない
const befores = Object.fromEntries(out.fix.map((n) => byNumber.get(n)).filter((e) => e && e.kind !== "insert" && typeof e.fix_before === "string" && e.fix_before.trim() !== "").map((e) => [e.number, { line: e.line, before: e.fix_before }]));
try { fs.writeFileSync(path.join(path.dirname(outPath), "直す前の文.json"), JSON.stringify(befores) + "\n"); } catch { console.error(`直す前の文.json を書けない: ${path.dirname(outPath)}\n理由: ${path.dirname(outPath)} に書けない。\nユーザーが次にすること: 一時フォルダに書けるかを確かめてから、もう一度返事をする。`); process.exit(2); }
// step 3-2 が旧欄で読めるように、直す番号と直さない番号の指摘の旧欄を、選んだ指摘の JSON と同じフォルダの 選んだ指摘の中身.json に書く
const contents = [...out.fix, ...out.skip.map((x) => x.number)].map((n) => byNumber.get(n));
try { fs.writeFileSync(path.join(path.dirname(outPath), "選んだ指摘の中身.json"), JSON.stringify(contents) + "\n"); } catch { console.error(`選んだ指摘の中身.json を書けない: ${path.dirname(outPath)}\n理由: ${path.dirname(outPath)} に書けない。\nユーザーが次にすること: 一時フォルダに書けるかを確かめてから、もう一度返事をする。`); process.exit(2); }
console.log(JSON.stringify(out));
