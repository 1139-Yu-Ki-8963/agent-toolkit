#!/usr/bin/env node
// 目的: measure-screen.js の画面を測って写真を撮ること(ツールのフォルダに Playwright がないときと、ブラウザを起動できないときは、そのケースを飛ばしたと出す)と、呼び出しの誤りのときの終了コード 2 と標準エラーの 2 行を確かめる。ブラウザを起動するケースは、ツールのフォルダに Playwright がないときと、ブラウザを起動できないとき(sandbox の中など)に、飛ばしたと出す。
// 引数: なし(node で直接実行するか、node --test で実行する)
// 読むもの: 1 つ上の measure-screen.js
// 書くもの: 環境変数 TMPDIR の下(なければ /tmp)の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = path.join(__dirname, "..", "measure-screen.js");
const { parseColor, contrastRatio, gradientColors, toContrast } = require(S);
const D = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "test-measure-screen-"));
process.on("exit", () => fs.rmSync(D, { recursive: true, force: true }));
let failed = 0;
const run = (args) => spawnSync(process.execPath, [S, ...args], { encoding: "utf8", timeout: 120000 });
const t = (name, ok) => { if (ok) console.log(`成功: ${name}`); else { console.log(`失敗: ${name}`); failed = 1; } };
const round = (x) => Math.round(x * 100) / 100;

const r1 = contrastRatio(parseColor("#999999"), parseColor("#ffffff"));
t(`#999999 と #ffffff の比が 2.85 対 1(${r1.toFixed(4)})`, round(r1) === 2.85);
const r2 = contrastRatio(parseColor("rgb(26, 26, 26)"), parseColor("rgb(255, 255, 255)"));
t(`#1a1a1a と #ffffff の比が 17.40 対 1(${r2.toFixed(4)})`, round(r2) === 17.4);
t("黒と白の比が 21 対 1", Math.abs(contrastRatio(parseColor("#000000"), parseColor("#ffffff")) - 21) < 1e-9);
t("比は色の順によらない", contrastRatio(parseColor("#ffffff"), parseColor("#999999")) === r1);
t("rgba の透明度を読む", parseColor("rgba(0, 0, 0, 0.5)").a === 0.5);
t("読めない色は null", parseColor("transparent") === null);
const grad = "linear-gradient(rgb(20, 9, 31) 0%, rgb(12, 5, 23) 100%)";
t("グラデーションの色を 2 つ読む", gradientColors(grad).length === 2 && gradientColors(grad)[1].b === 23);
t("透明の色を持つグラデーションは null", gradientColors("linear-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0))") === null);
const c = toContrast([
  { selector: ".a", text: "a", color: "rgb(153, 153, 153)", background: { color: "rgb(255, 255, 255)" } },
  { selector: ".b", text: "b", color: "rgb(0, 0, 0)", background: { undetermined: "背景の画像" } },
  { selector: ".c", text: "c", color: "rgba(0, 0, 0, 0.5)", background: { color: "rgb(255, 255, 255)" } },
  { selector: ".d", text: "d", color: "rgb(245, 237, 224)", background: { gradient: grad } },
  { selector: ".e", text: "e", kind: "placeholder", color: "rgb(153, 153, 153)", background: { color: "rgb(255, 255, 255)" } },
  { selector: ".f", text: "f", color: "rgb(0, 0, 0)", background: { gradient: "linear-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0.5))" } },
]);
const fg = parseColor("rgb(245, 237, 224)");
t("測った文字の比を 2 桁に丸め、kind を文字にする", c[0].ratio === 2.85 && c[0].kind === "文字");
t("背景の画像の上の文字は比が決まらない", c[1].ratio === null && c[1].reason === "背景の画像");
t("半透明の文字は比が決まらない", c[2].ratio === null);
t("グラデーションの上の文字は、グラデーションの色のうち比が最も低い色との比にする", c[3].ratio === round(Math.min(contrastRatio(fg, parseColor("rgb(20, 9, 31)")), contrastRatio(fg, parseColor("rgb(12, 5, 23)")))) && c[3].basis.includes("最も低い"));
t("placeholder の 1 件は kind が placeholder", c[4].kind === "placeholder" && c[4].ratio === 2.85);
t("半透明の色を持つグラデーションの上の文字は比が決まらない", c[5].ratio === null && c[5].reason === "半透明の色を持つグラデーション");

t("引数がないと終了コード 2", run([]).status === 2);
const noTools = run(["--tools", path.join(D, "none"), "--photos", path.join(D, "p"), "--data", path.join(D, "d.json"), "file:///x.html"]);
t("ツールのフォルダに Playwright がないと終了コード 2", noTools.status === 2 && noTools.stdout.includes("ブラウザの道具がない"));

const tools = path.join(__dirname, "..", "..", ".tools");
if (!fs.existsSync(path.join(tools, "node_modules", "playwright"))) {
  console.log(`飛ばした: ツールのフォルダ ${tools} に Playwright がないので、ブラウザを起動するケースを流さない`);
} else {
  const html = path.join(D, "index.html");
  fs.writeFileSync(html, [
    '<html><head><style>input::placeholder{color:#999999}</style></head>',
    '<body style="background:#fff"><p class="note" style="color:#999999">note</p><button class="small" style="height:32px">b</button>',
    '<input id="name" placeholder="名前" style="background:#ffffff;color:#111111">',
    '<div class="band" style="background:linear-gradient(180deg,#14091f 0%,#0c0517 100%)"><span class="on" style="color:#f5ede0">on</span></div>',
    "</body></html>",
  ].join(""));
  const out = run(["--tools", tools, "--photos", path.join(D, "写真"), "--data", path.join(D, "d.json"), "file://" + html]);
  if (out.status === 2 && out.stdout.includes("ブラウザを起動できない")) {
    console.log(`飛ばした: ブラウザを起動できない(${out.stdout.trim().split("\n")[0]})ので、ブラウザを起動するケースを流さない。sandbox の外で流す`);
  } else {
    const data = JSON.parse(fs.readFileSync(path.join(D, "d.json"), "utf8"));
    t("幅 3 つの写真を撮る", ["1-1440.png", "1-768.png", "1-375.png"].every((f) => fs.existsSync(path.join(D, "写真", f))));
    t("文字の比を測る", data[0].contrast.some((x) => x.selector === "p.note" && x.ratio === 2.85));
    t("ボタンの高さを測る", data[0].targets.some((x) => x.selector === "button.small" && x.height === 32));
    t("入力欄の placeholder の比を測る", data[0].contrast.some((x) => x.selector === "#name" && x.kind === "placeholder" && x.ratio === 2.85));
    t("ページの背景(body の背景)を page_background に出す", data[0].page_background === "rgb(255, 255, 255)");
    t("グラデーションの上の文字の比を数で出す", data[0].contrast.some((x) => x.selector === "span.on" && typeof x.ratio === "number" && x.ratio > 10));
  }
}
{
  const bad = run(["--知らない引数のテスト"]);
  t("呼び出しの誤りは終了コード 2 で、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す", bad.status === 2 && /^理由: .+\nユーザーが次にすること: .+/m.test(bad.stderr));
}
process.exit(failed);
