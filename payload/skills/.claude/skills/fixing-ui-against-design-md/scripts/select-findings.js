#!/usr/bin/env node
// 目的: 返事の文か、直す指摘の選択のファイル(承認の配列を持つ JSON)から、直す番号、選んだ案の番号、直さない番号と理由を取り出し、「勧める案で」の返事のときは一覧の JSON の勧める案を選んだ案に入れ、直す対象の SARIF の指摘の一覧から番号の指摘を抜き出して重さの重い順に並べ、選んだ指摘の中身と直す前の文を書く(step 3-1)
// 引数: "<直す対象の json のパス>" "<返事のファイルのパス>" "<選んだ指摘の JSON のパス>"。返事のファイルが「承認」の配列を持つ JSON なら、選択のファイルとして読み(欄「選んだもの」と、すべての件の指紋と規則を持ち、一覧の版が今の一覧と合う最後の承認を使い、合う承認がないか、番号が指紋か規則と食い違えば終了コード 1)、承認の fix(番号と案)と skip を使い、「勧める案で」が true なら一覧の JSON の勧める案を選んだ案にする。返事の文は、checking-ui-against-design-md の一覧の HTML の「直す指摘を選ぶ」が作る文(1 行目「<結果のフォルダ> の指摘を直して。」、2 行目「一覧の版: <先頭 12 桁>」、3 行目から次の形の文)か、番号を直接書いた文とし、「一覧の版: 」の行が今の一覧の版と合わない文は使わずに終了コード 1 にする。文は、「全部直して」、「1、3 を直して。9 は案 2」、「4 は直さない(理由)」、「決めてもらう指摘は、勧める案で」、「決めてもらう指摘は、案 2 で」、「7 は 80 で直して」(値が要る指摘の値。丸括弧の外だけ)の形と、その組み合わせを読む。パスの中の数字と、理由の中の数字、丸括弧、句点は、番号として読まない(checking-ui-against-design-md と共通の parse-reply.js が読む)。ユーザーが指定した値は、指摘の案の {値} に入れる。全角の数字と括弧と読点「,」は、半角と同じに読む
// 読むもの: <直す対象の json のパス>、<返事のファイルのパス>、直す対象の json の結果ごとの 勧める案。書いた 3 つの JSON の形の確かめのための references/ の 選んだ指摘.schema.json、直す前の文.schema.json、選んだ指摘の中身.schema.json(check-shape.mjs が読む)と、承認の指摘のつながりの確かめのための 直す指摘の選択.つながり.json(check-links.mjs が読む)。部品の sarif-findings.js、checked-json.js、verify-data.js、parse-reply.js
// 書くもの: <選んだ指摘の JSON のパス>と、同じフォルダの 選んだ指摘の中身.json(直す番号と直さない番号の指摘の旧欄の配列。直す番号を先に、直さない番号を後に並べる)と、同じフォルダの 直す前の文.json(JSON は {"<番号>": {"line", "before"(指摘の fix_before)}}。kind が insert の指摘と、fix_before が空の指摘は入れない)(どれも、書いた直後に形のファイルで確かめる。書くのは、返事の誤りがなく、直す番号か直さない番号が 1 件以上あるときだけ)。標準出力にも同じ 1 行の JSON を出す。JSON は {"fix": 重さが「直す」の番号を先に、同じ重さの中を番号の小さい順に並べた直す番号の配列, "skip": [{"number", "reason"(返事の括弧の中の理由。ないときは空の文字列)}], "plans": {"<直す番号>": <使う案の番号(案が 2 つ以上ある直す指摘のすべてが持つ。返事で案を選んでいないときは、勧める案、なければ 1)>}} と、選んだ案が 2 件目からの変更を持つ番号だけの "changes"({"<番号>": [{"file", "before", "occurrence", "after"}]}。選んだ案がないときは勧める案、なければ案 1)と、直したあとの見た目を持つ番号の "looks"({"<番号>": "<直したあとの見た目の 1 文>"})と、「勧める案で」の返事のときだけ "no_recommended"(一覧の JSON に勧める案がないか、勧める案が案の数の範囲の外で、案 1 にした番号の配列)と、1 件以上のときだけの "value_needed"(値が要るのに直す番号にも直さない番号にもない番号の配列)と "manual_needed"(手で直す指摘の番号の配列)を持つ。終了コード 1 のときは、標準出力に「一覧にない番号: 」か「読み取れない返事: 」か「貼られた文の「一覧の版: 」が、」で始まる行(選択のファイルに使える承認がないときは出さない)。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。1 は一覧にない番号か読み取れない返事があるか、返事の文か選択のファイルの一覧の版が今の一覧と合わないか、選択のファイルの承認が前の形か指摘とつながらないか、直す番号も直さない番号も 0 件。2 は引数か json か返事のファイルの誤りか、書けないファイルか、書いた JSON が形に合わないか、つながりの確かめを実行できないか、想定外の誤りがある
// ファイルを読み書きする関数とパスの関数を読み込み、直す対象の json と返事を読み、選んだ指摘を書く
const fs = require("fs");
const path = require("path");
const { chooseApproval, listVersion, toFindings } = require("./sarif-findings.js");
const { Trouble, stop, writeChecked } = require("./checked-json.js");
const { identityLinks } = require("./verify-data.js");
const { PLACEHOLDER } = require("./limit-values.js");
// 貼られた文の読み方は、checking-ui-against-design-md の選ぶ画面と同じ部品を使う
const { collectAnswer } = require("./parse-reply.js");
// 想定外の誤りも、実行者が理由と次にすることを出せるように、2 行を標準エラーに出し、返事の誤りの 1 と分けて終了コード 2 で終わる
process.on("uncaughtException", (e) => { console.error(`理由: select-findings.js で想定外の誤りが起きた(${e?.message ?? e})。\nユーザーが次にすること: 指摘の一覧のフォルダを確かめてから、もう一度返事をする。続けて起きるときは、この理由の行を添えて、スキルの作成者に知らせる。`); process.exit(2); });
// 指定された値を {値} に入れる。引用符のない ={値} は、jsx と tsx では ={80}、ほかは ="80" にする
const fill = (text, value, file) => String(text)
  // jsx と tsx だけが、数の属性の値を {} で書くため、拡張子で書き方を分ける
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
// 選び直すときの手順(どの止まり方でも同じ文を使う)
const html = path.join(path.dirname(path.resolve(jsonPath)), path.basename(jsonPath) === "指摘の一覧.json" ? "指摘の一覧.html" : "調べ直しの結果.html");
const how = `${html} の「直す指摘を選ぶ」で直す指摘を選び、「チャットに貼る文をコピー」を押し、できた文をチャットに貼る。画面を使えないときは、「1、3 を直して。9 は案 2」の形で番号を書く。`;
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
  const { approval, why } = chooseApproval(selJson, listVersion(listBuf), path.basename(jsonPath));
  if (!approval) stop(1, `選択のファイル ${replyPath} の承認は使えない。承認が、${why}。`, how);
  const okShape = approval && Array.isArray(approval.fix) && approval.fix.every((x) => x && Number.isInteger(x.number)) && Array.isArray(approval.skip) && approval.skip.every((x) => x && Number.isInteger(x.number));
  if (!okShape) { console.error(`理由: 選択のファイルの承認が、番号を持つ fix と skip を持つ形でない。\nユーザーが次にすること: ${how}`); process.exit(1); }
  // 番号だけを信じて別の指摘を直さないように、番号と指紋と規則が一覧の同じ 1 件を指すことを、読む直前に確かめる。一覧にない番号は、あとの「一覧にない番号」の行で返す
  const inList = new Set(JSON.parse(listBuf.toString("utf8")).runs[0].results.map((r) => r.properties.number));
  const known = (items) => items.filter((x) => inList.has(x.number));
  const linked = identityLinks("直す指摘の選択.つながり.json", { fix: known(approval.fix), skip: known(approval.skip) }, ["fix", "skip"], jsonPath);
  if (linked.code === 2) stop(2, `選択のファイル ${replyPath} の承認を、一覧 ${jsonPath} と突き合わせられない。`, "指摘の一覧のフォルダを確かめてから、もう一度返事をする。", linked.lines);
  if (linked.code !== 0) stop(1, `選択のファイル ${replyPath} の承認の番号と、指紋か規則が、今の一覧 ${jsonPath} の同じ指摘を指さないので、この承認を使わない。`, how, linked.lines);
  approval.fix.forEach((x) => { fix.add(x.number); if (x.plan !== undefined) plans[x.number] = Number(x.plan); if (x.value !== undefined) values[x.number] = Number(x.value); });
  approval.skip.forEach((x) => skip.set(x.number, String(x.reason ?? "").trim()));
  useRec = approval["勧める案で"] === true;
}
// 貼られた文か番号を直接書いた文を読む。選択のファイルのときは、文を読まない
if (!selJson) {
  const got = collectAnswer(reply, listVersion(listBuf));
  // 前の一覧で選んだ文を今の一覧の番号に当てないために、「一覧の版: 」の行が今の一覧の版と合わない文は使わない
  if (got.stale) { console.log(got.stale); console.error(`理由: ${got.stale}。\nユーザーが次にすること: ${how}`); process.exit(1); }
  got.fix.forEach((n) => fix.add(n));
  got.skip.forEach((reason, n) => skip.set(n, reason));
  Object.assign(plans, got.plans);
  Object.assign(values, got.values);
  bad.push(...got.bad);
  ({ all, useRec, allPlan } = got);
}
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
if (unknown.length || bad.length) { console.error(`理由: 返事から直す番号を読み取れないか、指摘の一覧にない番号がある(${[unknown.length ? `一覧にない番号: ${unknown.join("、")}` : "", bad.length ? `読み取れない返事: ${bad.join("、")}` : ""].filter(Boolean).join("。")})。\nユーザーが次にすること: 指摘の一覧にある番号か「全部直して」を書くか、${html} の「直す指摘を選ぶ」で作り直した文を貼って、もう一度返事をする。`); process.exit(1); }
// 直すものも、直さないと記録するものもない返事では、後のスクリプトに渡す中身がないので、ファイルを書く前に止まる
if (fix.size === 0 && skip.size === 0) stop(1, "直す指摘も直さない指摘もない。", "指摘の一覧にある番号か「全部直して」を書いて、もう一度返事をする。");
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
// 値がないために直さない指摘を、直しの報告に書けるように、番号の小さい順に並べて渡す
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
// JSON を書き、書いた直後に形のファイルで確かめる。外れたときは、外れの行と 2 行を出して、終了コード 2 で止まる
const save = (file, value, schema) => {
  try { writeChecked(file, value, schema, { next: "step 3-1 から、もう一度返事をする。続けて起きるときは、外れの行を添えて、スキルの作成者に知らせる。" }); } catch (e) {
    if (!(e instanceof Trouble)) throw e;
    stop(e.code, e.reason, e.next, e.lines);
  }
};
// 後のスクリプトが読む、選んだ指摘の JSON のファイルに書く。親が読めるように、最後に標準出力にも 1 行で出す
save(outPath, out, "選んだ指摘");
// check-fix-plan.mjs が、まとめた直しの前の文を比べられるように、直す番号の指摘の行と直す前の文を、選んだ指摘の JSON と同じフォルダの 直す前の文.json に書く。kind が insert の指摘と、直す前の文が空の指摘は入れない
const befores = Object.fromEntries(out.fix.map((n) => byNumber.get(n)).filter((e) => e && e.kind !== "insert" && typeof e.fix_before === "string" && e.fix_before.trim() !== "").map((e) => [e.number, { line: e.line, before: e.fix_before }]));
save(path.join(path.dirname(outPath), "直す前の文.json"), befores, "直す前の文");
// step 3-2 が旧欄で読めるように、直す番号と直さない番号の指摘の旧欄を、選んだ指摘の JSON と同じフォルダの 選んだ指摘の中身.json に書く
const contents = [...out.fix, ...out.skip.map((x) => x.number)].map((n) => byNumber.get(n));
save(path.join(path.dirname(outPath), "選んだ指摘の中身.json"), contents, "選んだ指摘の中身");
console.log(JSON.stringify(out));
