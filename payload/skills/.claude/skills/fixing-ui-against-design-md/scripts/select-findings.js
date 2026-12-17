#!/usr/bin/env node
// 目的: 返事の文か、直す指摘の選択のファイル(一覧の版を持つ JSON)から、直す番号、選んだ案の番号、直さない番号と理由を取り出し、「勧める案で」の返事のときは md の勧める案を選んだ案に入れ、直す対象の json から番号の指摘を抜き出して重さの重い順に並べ、直す前の文を書く(step 3-1)
// 引数: "<直す対象の json のパス>" "<返事のファイルのパス>" "<選んだ指摘の JSON のパス>"。返事のファイルが「一覧の版」を持つ JSON なら、選択のファイルとして読み(一覧の版と確かめの印が合わなければ終了コード 1)、fix と skip と plans を使い、「勧める案で」が true なら md の勧める案を選んだ案にする。返事が文で、直す対象の json と同じフォルダの 照合の記録/確定した入力.json の終わり方が「修正まで」なら、終了コード 1 にする。返事の文は、「全部直して」、「1、3 を直して。9 は案 2」、「4 は直さない(理由)」、「決めてもらう指摘は、勧める案で」、「決めてもらう指摘は、案 2 で」の形と、その組み合わせを読む。全角の数字と括弧と読点「,」は、半角と同じに読む
// 読むもの: <直す対象の json のパス>、<返事のファイルのパス>、返事が文のときの、直す対象の json と同じフォルダの 照合の記録/確定した入力.json、勧める案を読む md(直す対象の json が `調べ直し-<回>/調べ直しの結果.json` のときは、その 1 つ上のフォルダの 指摘の一覧.md と、同じフォルダの 調べ直しの結果.md。ほかのときは、同じフォルダの 指摘の一覧.md。ないファイルは読まない)の章「決めてもらうこと」の「**<番号>. 」の行と「勧める案と理由: 案 <番号>」の行。2 つの md に同じ番号があるときは、後の md の案を使う
// 書くもの: <選んだ指摘の JSON のパス>と、同じフォルダの 直す前の文.json(JSON は {"<番号>": {"line", "before"(指摘の fix_before)}}。kind が insert の指摘と、fix_before が空の指摘は入れない)(どちらも終了コード 0 のときだけ)。標準出力にも同じ 1 行の JSON を出す。JSON は {"fix": 重さが「直す」の番号を先に、同じ重さの中を番号の小さい順に並べた直す番号の配列, "skip": [{"number", "reason"(返事の括弧の中の理由。ないときは空の文字列)}], "plans": {"<直す番号>": <選んだ案の番号>}} と、「勧める案で」の返事のときだけ "no_recommended"(md に勧める案がないか、勧める案が案の数の範囲の外で、案 1 にした番号の配列)を持つ。終了コード 1 のときは、標準出力に「一覧にない番号: 」か「読み取れない返事: 」の行。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。1 は一覧にない番号か読み取れない返事がある。2 は引数か json か返事のファイルか md の誤り
// ファイルを読み書きする関数とパスの関数を読み込み、直す対象の json と返事と md を読み、選んだ指摘を書く
const fs = require("fs");
const path = require("path");
const { listVersion, selectionKey, fnv } = require("./reply-mark.js");
// 引数が 3 つでなければ、呼び出しの誤りを、返事の誤りの 1 と分けて、終了コード 2 で返す
if (process.argv.length !== 5) { console.error("使い方: node select-findings.js <直す対象の json のパス> <返事のファイルのパス> <選んだ指摘の JSON のパス>\n理由: select-findings.js の引数が、直す対象の json のパスと返事のファイルのパスと選んだ指摘の JSON のパスの 3 つでない。\nユーザーが次にすること: もう一度返事をする。"); process.exit(2); }
// 読むファイルと書くファイルを決める
const [jsonPath, replyPath, outPath] = process.argv.slice(2);
// 読んだ配列を次の行で入れる
let list;
// 読めない json を、返事の誤りの 1 と分けて、終了コード 2 で返す
try { list = JSON.parse(fs.readFileSync(jsonPath, "utf8")); } catch { console.error(`json を読めない: ${jsonPath}\n理由: ${jsonPath} を読めないか、指摘の一覧の形と違う。\nユーザーが次にすること: checking-ui-against-design-md で照合し、指摘の一覧のフォルダを確かめてから、もう一度依頼する。`); process.exit(2); }
// 配列でないか、整数の number を持たない要素がある json は、番号で指摘を引けないので、呼び出しの誤りとして返す
if (!Array.isArray(list) || list.some((e) => !e || !Number.isInteger(e.number))) { console.error(`json が番号を持つ指摘の配列でない: ${jsonPath}\n理由: ${jsonPath} が指摘の一覧の形と違う(番号を持つ指摘の配列でない)。\nユーザーが次にすること: checking-ui-against-design-md で照合し、指摘の一覧のフォルダを確かめてから、もう一度依頼する。`); process.exit(2); }
// 調べ直しの結果.json の「直さないと決めた箇所への、別の決まりの指摘」の件は、直す指摘ではないので、選べる指摘から外す
list = list.filter((e) => e.status !== "直さないと決めた箇所への、別の決まりの指摘");
let reply;
try { reply = fs.readFileSync(replyPath, "utf8"); } catch { console.error(`返事のファイルを読めない: ${replyPath}\n理由: 返事のファイル ${replyPath} を読めない。\nユーザーが次にすること: もう一度返事をする。`); process.exit(2); }
// 返事のファイルが「一覧の版」を持つ JSON なら、直す指摘の選択のファイルとして読む
let selJson = null;
try { const o = JSON.parse(reply); if (o && typeof o === "object" && !Array.isArray(o) && "一覧の版" in o) selJson = o; } catch { selJson = null; }
// 返事が文のとき、終わり方が「修正まで」の一覧は、文の返事を受け付けずに、HTML で選んで保存する手順を返す
if (!selJson) {
  let end = null;
  try { end = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(jsonPath)), "照合の記録", "確定した入力.json"), "utf8"))["終わり方"]; } catch { end = null; }
  if (end === "修正まで") { const html = path.join(path.dirname(path.resolve(jsonPath)), path.basename(jsonPath) === "指摘の一覧.json" ? "指摘の一覧.html" : "調べ直しの結果.html"); console.error(`理由: 終わり方が「修正まで」の一覧は、文の返事を受け付けない。\nユーザーが次にすること: ${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、もう一度「直して」と頼む。`); process.exit(1); }
}
// 勧める案を読む md を、直す対象の json の置き場から決める。調べ直しで新しく出た指摘の勧める案は 調べ直しの結果.md にだけあり、後に並べて、同じ番号の案を上書きさせる
const jsonDir = path.dirname(path.resolve(jsonPath));
const mdPaths = (/^調べ直し-\d+$/.test(path.basename(jsonDir)) ? [path.join(path.dirname(jsonDir), "指摘の一覧.md"), path.join(jsonDir, "調べ直しの結果.md")] : [path.join(jsonDir, "指摘の一覧.md")]).filter((p) => fs.existsSync(p));
// md から読んだ勧める案を、番号から引く表に入れる
const rec = {};
// 指摘の一覧.md と 調べ直しの結果.md の両方を読む
for (const p of mdPaths) {
  // 読んだ中身を次の行で入れる
  let md;
  // md を全角から半角に揃えて読む。読めない md は、返事の誤りの 1 と分けて、終了コード 2 で返す
  try { md = fs.readFileSync(p, "utf8").normalize("NFKC"); } catch { console.error(`md を読めない: ${p}\n理由: 勧める案を読む md ${p} を読めない。\nユーザーが次にすること: checking-ui-against-design-md で照合し、指摘の一覧のフォルダを確かめてから、もう一度依頼する。`); process.exit(2); }
  // 章の外の行と、番号の見出しより前の行を読まないために、章「決めてもらうこと」の中かと、いま読んでいる指摘の番号の印を持つ
  let inSection = false, cur = null;
  // 1 行ずつ、「## 」の行で章の中かを決め直し、章の中の「**<番号>. 」の行で番号を覚え、章の中の「勧める案と理由: 案 <番号>」の行で勧める案を表に入れる。章「指摘」の行を勧める案と取り違えないためと、後の md が同じ番号の案を上書きするため
  for (const line of md.split(/\r?\n/)) { if (/^## /.test(line)) inSection = /^## 決めてもらうこと/.test(line); else if (inSection && /^\*\*(\d+)\./.test(line)) cur = Number(line.match(/^\*\*(\d+)\./)[1]); else if (inSection && cur !== null && /勧める案と理由:\s*案\s*(\d+)/.test(line)) rec[cur] = Number(line.match(/勧める案と理由:\s*案\s*(\d+)/)[1]); }
}
// 番号が一覧にあるかと、重さと案の数を引くために、番号から指摘を引く表を作る
const byNumber = new Map(list.map((e) => [e.number, e]));
// 番号の並びと範囲の両方を読むために、文から番号を取り出し、「1〜3」の形は 1 から 3 の番号に広げる
const nums = (s) => [...s.matchAll(/(\d+)(?:\s*[~〜-]\s*(\d+))?/g)].flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1] + 1) }, (_, i) => Number(m[1]) + i) : [Number(m[1])]));
// 文ごとに読んだ結果を集める入れ物(直す番号、直さない番号と理由、選んだ案、読み取れない文)
const fix = new Set(), skip = new Map(), plans = {}, bad = [];
// 返事のどの文に書かれたかによらず、あとで使うために、「全部」の印、「勧める案で」の印、決めてもらう指摘のすべてに当てる案の番号を持つ
let all = false, useRec = false, allPlan = null;
// 選択のファイルのときは、一覧の版と確かめの印を確かめ、fix と skip と plans と「勧める案で」を読む。合わないときと形が違うときは、返事の誤りの終了コード 1 で返す
if (selJson) {
  const okShape = Array.isArray(selJson.fix) && selJson.fix.every(Number.isInteger) && Array.isArray(selJson.skip) && selJson.skip.every((x) => x && Number.isInteger(x.number)) && selJson.plans && typeof selJson.plans === "object" && !Array.isArray(selJson.plans);
  const html = path.join(path.dirname(path.resolve(jsonPath)), path.basename(jsonPath) === "指摘の一覧.json" ? "指摘の一覧.html" : "調べ直しの結果.html");
  const how = `${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、もう一度「直して」と頼む。`;
  if (!okShape) { console.error(`理由: 選択のファイルが、fix と skip と plans を持つ形でない。\nユーザーが次にすること: ${how}`); process.exit(1); }
  if (selJson["一覧の版"] !== listVersion(fs.readFileSync(jsonPath)) || selJson["確かめの印"] !== fnv(selectionKey(selJson.fix, selJson.skip.map((x) => x.number), selJson.plans))) { console.error(`理由: 選択のファイルの一覧の版か確かめの印が、今の一覧 ${jsonPath} と合わない。\nユーザーが次にすること: ${how}`); process.exit(1); }
  selJson.fix.forEach((n) => fix.add(n));
  selJson.skip.forEach((x) => skip.set(x.number, String(x.reason ?? "").trim()));
  Object.entries(selJson.plans).forEach(([n, k]) => { plans[Number(n)] = Number(k); });
  useRec = selJson["勧める案で"] === true;
}
// 返事を全角から半角に揃え、「。」と改行で文に分けて 1 文ずつ読む。括弧の中は切らないので、理由の括弧の中の「。」で文を切らない。選択のファイルのときは、文を読まない
for (const raw of selJson ? [] : reply.normalize("NFKC").match(/(?:\([^)]*\)|[^。\n(])+/g) || []) {
  // 「<番号> は案 <番号>」を取り出して、選んだ案と直す番号に入れ、文から消す。案を選んだ指摘を直す番号に入れ、残りの文を次の行で読むため
  let s = raw.trim().replace(/(\d+)\s*は?\s*案\s*(\d+)/g, (_, n, k) => { plans[n] = Number(k); fix.add(Number(n)); return ""; });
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
// 「全部直して」を配列のすべての番号にする
if (all) list.forEach((e) => fix.add(e.number));
// 「全部直して。4 は直さない」の 4 を直さないために、直さない番号を直す番号から除く
skip.forEach((_, n) => fix.delete(n));
// 案 1 にした番号を親に返すために、勧める案のない番号を集める
const noRec = [];
// 直す番号のうち、決めてもらうことの指摘(decision_needed が true で、fix_after が配列)で番号で案を選んでいないものに、すべてに当てる案の番号か、「勧める案で」の印があれば md の勧める案を入れ、勧める案がないか範囲の外なら案 1 を入れて、勧める案のない番号に入れる。番号で選んだ案(「9 は案 2」)を先に使う
for (const n of fix) { const e = byNumber.get(n); if (!e || e.decision_needed !== true || !Array.isArray(e.fix_after) || plans[n] !== undefined) continue; if (allPlan !== null) plans[n] = allPlan; else if (useRec && rec[n] >= 1 && rec[n] <= e.fix_after.length) plans[n] = rec[n]; else if (useRec) { plans[n] = 1; noRec.push(n); } }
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
// 重さの重い順に並べるために、重さが「直す」なら 0、ほかは 1 を返す
const rank = (n) => (byNumber.get(n).weight === "直す" ? 0 : 1);
// 決めた形と順で結果を返すために、直す番号を重さと番号の順に並べ、直さない番号を番号の順に並べ、直す番号の案だけを残す
const out = { fix: [...fix].sort((a, b) => rank(a) - rank(b) || a - b), skip: [...skip].sort((a, b) => a[0] - b[0]).map(([number, reason]) => ({ number, reason })), plans: Object.fromEntries(Object.entries(plans).filter(([n]) => fix.has(Number(n)))) };
// 親が直しの報告に、案 1 で直した番号を書けるように、「勧める案で」の印があれば、勧める案のない番号を小さい順に並べて no_recommended にする
if (useRec) out.no_recommended = noRec.sort((a, b) => a - b);
// 行の範囲が 2 行以上の指摘は、範囲の中に同じ文が残らないかを check-fix-plan.mjs が確かめるので、範囲と直す前の文を渡す
const places = Object.fromEntries(out.fix.map((n) => byNumber.get(n)).filter((e) => e && e.line_end > e.line && typeof e.fix_before === "string" && e.fix_before.trim() !== "").map((e) => [e.number, { line: e.line, line_end: e.line_end, before: e.fix_before }]));
if (Object.keys(places).length) out.places = places;
// 親と結果を確かめるスクリプトが結果を JSON として読めるように、選んだ指摘の JSON のファイルに書き、標準出力にも 1 行で出す
try { fs.writeFileSync(outPath, JSON.stringify(out) + "\n"); } catch { console.error(`選んだ指摘の JSON を書けない: ${outPath}\n理由: ${outPath} に書けない。\nユーザーが次にすること: 一時フォルダに書けるかを確かめてから、もう一度返事をする。`); process.exit(2); }
// check-fix-plan.mjs が、まとめた直しの前の文を比べられるように、直す番号の指摘の行と直す前の文を、選んだ指摘の JSON と同じフォルダの 直す前の文.json に書く。kind が insert の指摘と、直す前の文が空の指摘は入れない
const befores = Object.fromEntries(out.fix.map((n) => byNumber.get(n)).filter((e) => e && e.kind !== "insert" && typeof e.fix_before === "string" && e.fix_before.trim() !== "").map((e) => [e.number, { line: e.line, before: e.fix_before }]));
try { fs.writeFileSync(path.join(path.dirname(outPath), "直す前の文.json"), JSON.stringify(befores) + "\n"); } catch { console.error(`直す前の文.json を書けない: ${path.dirname(outPath)}\n理由: ${path.dirname(outPath)} に書けない。\nユーザーが次にすること: 一時フォルダに書けるかを確かめてから、もう一度返事をする。`); process.exit(2); }
console.log(JSON.stringify(out));
