#!/usr/bin/env node
// 目的: result.json から、違反と要確認を別の章に出す 1 ファイルの HTML を作り、出力先に結果の JSON と HTML を書く。出力先に中身の違う同名のファイルがあるときは、書かずに上書きの確認が要ると伝える。中身が同じファイルは書かない
// 引数: --tmp "<一時フォルダ>" [--overwrite yes](中身の違う既存のファイルを上書きしてよいとユーザーが答えたときだけ付ける)
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/result.json、assets/skill-output.css、assets/skill-output-theme.js、出力先にある同名のファイル
// 書くもの: <出力先>/アクセシビリティの検査結果.json、<出力先>/アクセシビリティの検査結果.html、<一時フォルダ>/write-status.json
// 終了コード: 0 は書いたか、同じ中身で書かなかった。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)。3 は中身の違う既存のファイルがあり、上書きの確認が要る(何も書かず、標準出力に上書きするパスの JSON の配列)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IMPACT_LABEL = { critical: '致命的', serious: '重大', moderate: '中程度', minor: '軽微' };

// HTML に値を出すとき、値の中の記号がタグや属性として読まれないようにする
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// script の中に </script> が出ても HTML が壊れないようにする
const safeScript = (s) => s.replace(/<\/script/gi, '<\\/script');

const TAG_CLASS = { error: 'so-tag so-tag-fix', warning: 'so-tag so-tag-warn', note: 'so-tag' };

function card(r, rulesById) {
  const rule = rulesById.get(r.ruleId);
  const p = r.properties;
  const sc = p.達成基準.length ? `WCAG ${p.達成基準.join('、')}` : 'WCAG の達成基準なし';
  return `<div class="so-card" id="${esc(p.number)}">
<p><span class="${TAG_CLASS[r.level]}">${esc(IMPACT_LABEL[p.impact] ?? '重さ不明')}</span> <strong>${esc(p.number)}</strong> ${esc(r.message.text)}</p>
<p class="so-sub">規則 <a href="${esc(rule.helpUri)}">${esc(r.ruleId)}</a> / ${esc(sc)}</p>
<p class="so-sub">要素の対象</p>
<p><code class="so-code">${esc(r.locations[0].logicalLocations[0].fullyQualifiedName)}</code></p>
<p class="so-sub">要素の html</p>
<pre class="so-code">${esc(p.html)}</pre>
${p.概要 ? `<p class="so-sub">axe-core の指摘</p>\n<pre class="so-code pre-wrap">${esc(p.概要)}</pre>` : ''}
</div>`;
}

export function renderHtml(result, css, themeJs) {
  const run = result.runs[0];
  const rulesById = new Map(run.tool.driver.rules.map((x) => [x.id, x]));
  const c = run.properties.件数;
  const screens = run.properties.画面;
  const nav = screens.map((s) => `<a href="#${esc(s.id)}">${esc(s.id)} ${esc(s.url)}</a>`).join('\n');
  const sections = screens.map((s) => {
    const head = `<h2 id="${esc(s.id)}">${esc(s.id)} ${esc(s.ページの題名 ?? s.url)}</h2>\n<p class="so-sub">${esc(s.url)}</p>`;
    if (!s.開けた) return `${head}\n<div class="so-card"><p><span class="so-tag so-tag-fix">開けなかった</span> ${esc(s.理由)}</p></div>`;
    const redirect = s.最終のURL && s.最終のURL !== s.url ? `<p class="so-sub">開いたあとの URL: ${esc(s.最終のURL)}(ログインの画面などへの移動の可能性があります)</p>` : '';
    const mine = (kind) => run.results.filter((r) => r.kind === kind && r.properties.画面 === s.id);
    const v = mine('fail');
    const rv = mine('review');
    return `${head}
<p class="so-sub">実行した規則 ${s.実行した規則の数} 件 / 違反 ${s.違反の数} 件 / 要確認 ${s.要確認の数} 件</p>
${redirect}
<h3>違反(${v.length} 件)</h3>
${v.length ? v.map((r) => card(r, rulesById)).join('\n') : '<p>なし</p>'}
<h3>要確認(${rv.length} 件)</h3>
<p class="so-sub">axe-core が自動では決められなかった項目です。人が画面を見て、違反かどうかを決めます。</p>
${rv.length ? rv.map((r) => card(r, rulesById)).join('\n') : '<p>なし</p>'}`;
  }).join('\n');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>アクセシビリティの検査結果</title>
<style>
${css}
.so-nav{display:flex;flex-direction:column;gap:var(--so-space-xs);margin:var(--so-space-md) 0}
.pre-wrap{white-space:pre-wrap}
pre.so-code{overflow-x:auto;margin:0 0 var(--so-space-sm)}
main{max-width:960px;margin:0 auto;padding:var(--so-space-lg)}
</style>
<script>
${safeScript(themeJs)}
</script>
</head>
<body>
<main>
<h1>アクセシビリティの検査結果</h1>
<p class="so-sub">axe-core ${esc(run.tool.driver.version)} / 検査したタグ ${esc(run.properties.検査したタグ.join('、'))}</p>
<div class="so-card">
<p>違反 <strong>${c.違反}</strong> 件 / 要確認 <strong>${c.要確認}</strong> 件 / 開けなかった画面 <strong>${c.開けなかった画面}</strong> 件(画面 ${screens.length} 件)</p>
</div>
<nav class="so-nav" aria-label="画面の一覧">
${nav}
</nav>
${sections}
</main>
</body>
</html>
`;
}

function stop(reason, next) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
}

function main() {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  if (!get('--tmp')) stop('引数 --tmp がない', 'scripts/decide-inputs.mjs が出した一時フォルダを --tmp に渡してから、もう一度実行する');
  const tmp = path.resolve(get('--tmp'));
  const overwrite = get('--overwrite') === 'yes';
  let inputs, resultText, css, themeJs;
  try {
    inputs = JSON.parse(fs.readFileSync(path.join(tmp, 'inputs.json'), 'utf8'));
    resultText = fs.readFileSync(path.join(tmp, 'result.json'), 'utf8');
    css = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
    themeJs = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
  } catch (e) {
    stop(`入力のファイルを読めない(${e.message})`, 'scripts/decide-inputs.mjs、scripts/run-axe.mjs、scripts/build-result.mjs を実行してから、もう一度実行する');
  }
  const html = renderHtml(JSON.parse(resultText), css, themeJs);
  const targets = [{ key: 'json', path: inputs.結果のJSON, text: resultText }, { key: 'html', path: inputs.結果のHTML, text: html }];
  // 書く前に、出力先にある今の中身を読んで比べる
  for (const t of targets) {
    t.existing = fs.existsSync(t.path) ? fs.readFileSync(t.path, 'utf8') : null;
    t.status = t.existing === null ? '新しく書いた' : t.existing === t.text ? '変更なし' : '上書きした';
  }
  const needConfirm = targets.filter((t) => t.status === '上書きした').map((t) => t.path);
  if (needConfirm.length > 0 && !overwrite) {
    console.log(JSON.stringify(needConfirm));
    console.error(`理由: 出力先に中身の違う同名のファイルがある(${needConfirm.join('、')})`);
    console.error('ユーザーが次にすること: 上書きしてよいかを答える。上書きするときは --overwrite yes を付けて、もう一度実行する');
    process.exit(3);
  }
  fs.mkdirSync(inputs.出力先, { recursive: true });
  for (const t of targets) if (t.status !== '変更なし') fs.writeFileSync(t.path, t.text);
  fs.writeFileSync(path.join(tmp, 'write-status.json'), JSON.stringify(Object.fromEntries(targets.map((t) => [t.key, { path: t.path, status: t.status }])), null, 2) + '\n');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
