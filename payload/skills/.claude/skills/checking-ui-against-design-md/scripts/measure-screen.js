#!/usr/bin/env node
// 目的: Playwright で画面の URL を幅 1440、768、375 で開き、写真を撮り、はみ出し、押す場所の大きさ、色の比(グラデーションの背景の文字と placeholder の比を含む)、ページの背景、フォーカスの順、コンソールのエラーを測って JSON に書く
// 引数: --tools "<ツールのフォルダのパス>" --photos "<写真のフォルダ>" --data "<書く JSON のパス>" "<画面の URL>"...
// 読むもの: <ツールのフォルダのパス>/node_modules/playwright、画面の URL の画面
// 書くもの: <写真のフォルダ>/<URL の番号>-<幅>.png、<書く JSON のパス>。止まったときは、標準出力の 1 行目に誤り(「(ブラウザを起動できない」で始まる行ほか)と、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は正常。2 は呼び出しの誤りか、開けない URL か、ブラウザの道具がないか、ブラウザを起動できない
const fs = require("fs");
const path = require("path");
// 止まるときは、前からの標準出力の 1 行に加えて、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行を出す(手順の進め方 next.mjs と実行者が、中止の表示に写す)。
const stopWith = (line) => { console.log(line); console.error(`理由: ${line}。`); console.error(`ユーザーが次にすること: 開発用の画面を動かしてから、もう一度依頼する。ブラウザを起動できないとき(Claude Code の sandbox の中で、sandbox の外の実行を承認しなかったときなど)は、sandbox の外でコマンドを実行できるようにしてから、もう一度依頼する。`); };

// パソコン、タブレット、スマホの代表の幅で崩れを見るため、この 3 つの幅で撮る。
const WIDTHS = [1440, 768, 375];
// フォーカスが最初の部品に戻らない画面でも終わるようにするため、Tab キーを押す回数に上限を置く。
const FOCUS_LIMIT = 100;

function parseColor(text) {
  // ブラウザが計算した色は rgb( か rgba( の形で返るため、この形から値を取る。
  const m = String(text).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  // テストと DESIGN.md の数値を同じ式で確かめるため、#rrggbb の形も読む。
  const h = String(text).match(/^#([0-9a-f]{6})$/i);
  if (h) return { r: parseInt(h[1].slice(0, 2), 16), g: parseInt(h[1].slice(2, 4), 16), b: parseInt(h[1].slice(4, 6), 16), a: 1 };
  return null;
}

function channel(v) {
  const c = v / 255;
  // WCAG 2.2 の relative luminance の式に従う。
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(color) {
  // WCAG 2.2 の relative luminance の式に従う。
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrastRatio(fg, bg) {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  // WCAG 2.2 の contrast ratio の式に従う。
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseArgs(argv) {
  const a = { tools: null, photos: null, data: null, urls: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tools") a.tools = argv[++i];
    else if (argv[i] === "--photos") a.photos = argv[++i];
    else if (argv[i] === "--data") a.data = argv[++i];
    else a.urls.push(argv[i]);
  }
  if (!a.tools || !a.photos || !a.data || a.urls.length === 0) throw new Error("--tools、--photos、--data と、画面の URL が 1 つ以上要る");
  return a;
}

function collectInPage() {
  const sel = (el) => el.id ? `#${el.id}` : el.tagName.toLowerCase() + [...el.classList].map((c) => `.${c}`).join("");
  const bgOf = (el) => {
    // 背景が透明なときは親の背景が見えるため、親の要素へたどる。
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== "none") {
        // 背景の画像の色は場所ごとに違い、1 つの比に決まらないため、比が決まらない背景とする。
        if (/url\(/.test(s.backgroundImage) || !/gradient\(/.test(s.backgroundImage)) return { undetermined: "背景の画像" };
        // グラデーションの色から比を決めるため、ブラウザが計算したグラデーションの文(色は rgb の形)を返す。
        return { gradient: s.backgroundImage };
      }
      const m = s.backgroundColor.match(/[\d.]+/g);
      const alpha = m && m.length === 4 ? +m[3] : 1;
      if (alpha === 0) continue;
      // 半透明の背景は下の色と混ざり、1 つの色に決まらないため、比が決まらない背景とする。
      if (alpha < 1) return { undetermined: "半透明の背景" };
      return { color: s.backgroundColor };
    }
    // ブラウザの既定の背景が白なので、塗られた背景がないときは白とする。
    return { color: "rgb(255, 255, 255)" };
  };
  const texts = [];
  for (const el of document.body.querySelectorAll("*")) {
    // 文字の色を持つ要素だけを測るため、空白でない文字を直接持つ要素だけを選ぶ。
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    texts.push({ selector: sel(el), text: el.textContent.trim().slice(0, 40), kind: "文字", color: getComputedStyle(el).color, background: bgOf(el) });
  }
  // placeholder の文字は文字のノードでないので、前の繰り返しでは集まらないため、入力欄を別に集める。
  for (const el of document.querySelectorAll("input[placeholder], textarea[placeholder]")) {
    // 値が入っている入力欄は placeholder が出ないので飛ばす。
    if (el.value) continue;
    texts.push({ selector: sel(el), text: el.placeholder.slice(0, 40), kind: "placeholder", color: getComputedStyle(el, "::placeholder").color, background: bgOf(el) });
  }
  const targets = [...document.querySelectorAll("button, a[href], [role=button], input[type=button], input[type=submit]")].map((el) => {
    const r = el.getBoundingClientRect();
    return { selector: sel(el), width: Math.round(r.width), height: Math.round(r.height) };
  });
  // 透明の背景の上の色の比をあとで出せるようにするため(rank-options.js が使う)、ページの背景を取る。
  const page = bgOf(document.body);
  return { overflow: document.documentElement.scrollWidth > window.innerWidth, targets, texts, page: page.gradient || page.color || null };
}

function gradientColors(text) {
  // ブラウザが計算したグラデーションの文は、色を rgb( か rgba( の形で書くため、この形をすべて取る。
  const found = String(text).match(/rgba?\([^)]*\)/g);
  if (!found) return null;
  const colors = found.map(parseColor);
  // 半透明の色は下の色によって見える色が変わり、比が決まらないため、半透明の色を持つグラデーションは null とする。
  return colors.every((c) => c && c.a === 1) ? colors : null;
}

function toContrast(texts) {
  return texts.map((t) => {
    const kind = t.kind || "文字";
    const fg = parseColor(t.color);
    if (t.background.undetermined) return { selector: t.selector, text: t.text, kind, ratio: null, reason: t.background.undetermined };
    if (!fg || fg.a < 1) return { selector: t.selector, text: t.text, kind, ratio: null, reason: "半透明の文字の色" };
    if (t.background.gradient) {
      const stops = gradientColors(t.background.gradient);
      if (!stops) return { selector: t.selector, text: t.text, kind, ratio: null, reason: "半透明の色を持つグラデーション" };
      // 文字がグラデーションのどの位置にあっても足りる比かを確かめるため、最も低い比を取る。
      const worst = Math.min(...stops.map((c) => contrastRatio(fg, c)));
      return { selector: t.selector, text: t.text, kind, color: t.color, background: t.background.gradient, basis: "グラデーションの色のうち比が最も低い色との比", ratio: Math.round(worst * 100) / 100 };
    }
    const bg = parseColor(t.background.color);
    if (!bg) return { selector: t.selector, text: t.text, kind, ratio: null, reason: "読めない背景の色" };
    return { selector: t.selector, text: t.text, kind, color: t.color, background: t.background.color, ratio: Math.round(contrastRatio(fg, bg) * 100) / 100 };
  });
}

async function focusOrder(page) {
  const order = [];
  for (let i = 0; i < FOCUS_LIMIT; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      return el.id ? `#${el.id}` : el.tagName.toLowerCase() + [...el.classList].map((c) => `.${c}`).join("");
    });
    if (s === null || (order.length > 0 && s === order[0])) break;
    order.push(s);
  }
  return order;
}

async function main() {
  let a;
  try {
    a = parseArgs(process.argv.slice(2));
  } catch (e) {
    stopWith(`呼び出しの誤り: ${e.message}`);
    process.exit(2);
  }
  // 利用者の環境の Playwright でなく、ツールのフォルダの Playwright を使うため、ツールのフォルダからパスを作る。
  const pw = path.join(a.tools, "node_modules", "playwright");
  if (!fs.existsSync(pw)) {
    stopWith(`(ブラウザの道具がない: ${pw})`);
    process.exit(2);
  }
  let browser;
  try {
    browser = await require(pw).chromium.launch({ headless: true });
  } catch (e) {
    stopWith(`(ブラウザを起動できない: ${String(e.message).split("\n")[0]})`);
    process.exit(2);
  }
  fs.mkdirSync(a.photos, { recursive: true });
  const result = [];
  try {
    for (let i = 0; i < a.urls.length; i++) {
      const url = a.urls[i];
      for (const width of WIDTHS) {
        // 幅ごとに、読み込みが終わった直後の状態を測るため、幅ごとに新しいページを開く。
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        const consoleErrors = [];
        // 画面の一部が動いていないことを見つけるため、コンソールのエラーを集める。
        page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
        page.on("pageerror", (e) => consoleErrors.push(String(e.message)));
        try {
          // 開いて読み込みが終わった直後の状態だけを測るため、load まで待つ。
          await page.goto(url, { waitUntil: "load" });
        } catch (e) {
          stopWith(`${url}(開けない: ${String(e.message).split("\n")[0]})`);
          await browser.close();
          process.exit(2);
        }
        const photo = path.join(a.photos, `${i + 1}-${width}.png`);
        await page.screenshot({ path: photo, fullPage: true });
        const m = await page.evaluate(collectInPage);
        const focus = await focusOrder(page);
        result.push({ url, number: i + 1, width, photo, overflow: m.overflow, targets: m.targets, contrast: toContrast(m.texts), page_background: m.page, focus, console_errors: consoleErrors });
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(a.data, JSON.stringify(result, null, 2));
  console.log(`測った: ${a.urls.length} 件の URL、写真 ${result.length} 枚`);
}

if (require.main === module) main();
module.exports = { parseColor, luminance, contrastRatio, gradientColors, toContrast };
