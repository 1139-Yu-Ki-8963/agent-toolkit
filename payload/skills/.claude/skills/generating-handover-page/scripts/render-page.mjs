#!/usr/bin/env node
// 目的: 一式の設定の値をひな形に入れて、説明の HTML を作る
// 引数: "<一式の設定のファイルのパス>" "<一式のフォルダのパス>" "<書く HTML のパス>"
// 読むもの: 一式の設定のファイル、assets/ の page-template.html と skill-output.css と skill-output-theme.js、references/一式の設定.schema.json、.tools/node_modules の Ajv、設定が指すファイルとフォルダの有無
// 書くもの: <書く HTML のパス>
// 終了コード: 0 は書いた。1 は設定に外れがあるか、設定を確かめられない(Ajv を読めないときを含む)か、HTML を作れないか書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextAction, validate, PLACEHOLDER } from './validate-config.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');

// HTML の特殊文字を、タグや属性の区切りとしてでなく文字として出す
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// ファイルやフォルダの名前を地の文と見分けられるように、設定の文の `名前` を札にする
const rich = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
// 日本語と空白を含むパスを、区切りを残して URL の形にする。先頭の ./ は、コロンを持つ名前を URL の種類と読ませないため。
// ' は encodeURIComponent が残し、属性の中で別の書き方になってリンクの先を探せなくなるので、%27 にする
const href = (rel) => './' + String(rel).split('/').map(encodeURIComponent).join('/').replaceAll("'", '%27');
const newTab = 'target="_blank" rel="noopener noreferrer"';

// cls を持つ表は、幅が狭いときに 1 行ずつの塊にする。行は、見出しのセルを {th} で渡せる
const table = (head, rows, cls = '', headed = true) => `<div class="box stack-table ${cls}"><table>${headed ? `<thead><tr>${head.map((h) => `<th scope="col">${h.html ?? esc(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows.map((cells) => `<tr>${cells.map((c, i) => (c.th !== undefined ? `<th scope="row">${c.th}</th>` : `<td data-label="${esc(head[i].label ?? head[i])}">${c}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;

// 章の頭の文。設定にないときは出さない
const lead = (chapter) => (chapter.頭の文 ? `<p class="lead">${rich(chapter.頭の文)}</p>` : '');

// 渡すものは、区分ごとに 1 列に並べる。番号は、並ぶ順に通して振る。順に使うときだけ矢印でつなぐ
function deliverables(c) {
  const { 項目, 順に使う } = c.渡すもの;
  const groups = [...new Set(項目.map((s) => s.区分))];
  let number = 0;
  return lead(c.渡すもの) + groups.map((group) => {
    const cards = 項目.filter((s) => s.区分 === group).map((s, at) => {
      number += 1;
      const done = s.印?.見た目 === '済み';
      const later = s.印?.見た目 === 'あとで';
      const tag = s.印 ? `<span class="tag${later ? ' after' : ''}">${esc(s.印.文)}</span>` : '';
      const asks = (s.頼み方 ?? []).map((a, i) => `<div class="ask"><button type="button" class="ask-button" data-copy="ask-${number}-${i}">頼み方をコピー${a.名前 ? `(${esc(a.名前)})` : ''}</button><span class="copy-status" role="status"></span><span id="ask-${number}-${i}" hidden>${esc(a.文)}</span></div>`).join('');
      // 4 枚で折り返すので、行の先頭の矢印は、横に並ぶ幅では隠し、縦に並ぶ幅では出す
      const arrow = 順に使う && at ? `<li class="arrow${at % 4 ? '' : ' row-start'}" aria-hidden="true">→</li>` : '';
      const place = s.置く場所 ? `<p class="place">置く場所: ${rich(s.置く場所)}</p>` : '';
      const result = s.できるもの ? `<p class="result">${rich(s.できるもの)}</p>` : '';
      return `${arrow}<li class="skill${done ? ' done' : ''}${later ? ' later' : ''}" data-skill><p class="skill-title"><span class="num">${number}</span><span>${esc(s.説明)}</span></p>${tag}<p class="folder">${esc(s.名前)}</p>${place}${asks}${result}</li>`;
    }).join('');
    return `<p class="group">${esc(group)}</p><ol class="flow${順に使う ? '' : ' loose'}">${cards}</ol>`;
  }).join('');
}

// ファイルは文書の絵に拡張子を書く。フォルダは絵を付けない
function picture(rel) {
  // 末尾の英数字 1〜4 字だけを拡張子とし、日本語の名前の中の「.」を拡張子にしない
  const ext = /\.([A-Za-z0-9]{1,4})$/.exec(rel)?.[1];
  if (!ext) return '';
  return `<svg viewBox="0 0 34 42" aria-hidden="true"><path d="M3 2h19l9 9v29H3z M22 2v9h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="0" y="24" width="28" height="11" rx="2" fill="currentColor"/><text x="14" y="32.5" text-anchor="middle" font-size="8">${esc(ext.toUpperCase())}</text></svg>`;
}

function samples(c) {
  const { 列, 組の名前, 種類, 項目 } = c.見本;
  // 組は、項目に書いた順に並べる。組が 2 つ以上あるときだけ、マスに組の名前を出す
  const groups = [...new Set(項目.map((s) => s.組))];
  const named = new Set(groups.filter(Boolean)).size > 1;
  const group = (s) => (named && s.組 ? `<span class="job">${組の名前 ? `${esc(組の名前)}: ` : ''}${esc(s.組)}</span>` : '');
  const link = (s) => `<div class="sample">${picture(s.パス)}<div>${group(s)}<a href="${esc(href(s.パス))}" ${newTab} data-sample>${esc(s.パス)}</a>${s.印 ? `<br><span class="tag">${esc(s.印)}</span>` : ''}</div></div>`;
  const cell = (list) => groups.flatMap((g) => list.filter((s) => s.組 === g)).map(link).join('') || 'なし';
  const rows = 種類.filter((k) => 項目.some((s) => s.種類 === k.名前)).map((k) => {
    const mine = 項目.filter((s) => s.種類 === k.名前);
    return [
      { th: `<span class="kind">${esc(k.名前)}${k.説明 ? `<small>${rich(k.説明)}</small>` : ''}</span>` },
      ...(列 ? 列.map((column) => cell(mine.filter((s) => s.列 === column))) : [cell(mine)]),
    ];
  });
  // 列の札の色は、並びの順に交互に当てる。列がないときは、見出しの行を出さない
  const head = [{ html: '', label: '' }, ...(列 ?? ['']).map((column, i) => ({ html: column ? `<span class="stage${i % 2 ? ' system' : ''}">${esc(column)}</span>` : '', label: column }))];
  return lead(c.見本) + table(head, rows, 'matrix', Boolean(列));
}

const materials = (c) => lead(c.補足資料) + table(['資料', '何のために要るか', '置く場所'], c.補足資料.項目.map((m) => [
  `<span class="chips">${m.名前.map((n) => `<code>${esc(n)}</code>`).join('')}</span>`,
  `<span class="text">${rich(m.目的)}</span>`,
  rich(m.置く場所),
]), 'materials');

const step = (n, title, body = '') => `<div class="step" data-step><h3><span class="num">${n}</span><span>${title}</span></h3>${body ? `<div class="step-body">${body}</div>` : ''}</div>`;
const LOOK = { ここに置く: 'tag here', 注意: 'tag warn', ふつう: 'tag' };

const trees = (list) => `<div class="trees">${list.map((t) => `<div class="tree"><b>${esc(t.名前)}</b><p>${esc(t.説明)}</p><ul>${t.行.map((line) => `<li${(line.印 ?? []).some((m) => m.見た目 === 'ここに置く') ? ' class="here"' : ''}><span>${esc(line.パス)}</span>${(line.印 ?? []).map((m) => `<span class="${LOOK[m.見た目]}">${esc(m.文)}</span>`).join('')}</li>`).join('')}</ul></div>`).join('')}</div>`;

// 入力欄と、その下の案内の文。案内は、文字を入れる値があるときだけ出す
function fields(values) {
  const inputs = values.map((v) => (v.選べる値
    ? `<fieldset class="field"><legend>${esc(v.名前)}</legend><div class="segment">${v.選べる値.map((o, i) => `<label><input type="radio" name="${esc(v.名前)}" data-field="${esc(v.名前)}" value="${esc(o)}" autocomplete="off"${i ? '' : ' checked'}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`
    : `<label class="field"><span>${esc(v.名前)}</span><input type="text" data-field="${esc(v.名前)}" autocomplete="off" spellcheck="false"${v.例 ? ` placeholder="例: ${esc(v.例)}"` : ''}></label>`)).join('');
  const typed = values.filter((v) => !v.選べる値).map((v) => v.名前);
  return `<div class="fields">${inputs}</div>${typed.length ? `<p class="hint">${esc(typed.join('と'))}を入れると、コピーできます。</p>` : ''}`;
}

function start(c) {
  const chapter = c.使い始め方;
  const need = chapter.用意するもの ? table(['用意するもの', '条件'], chapter.用意するもの.map((x) => [esc(x.名前), `<span class="text">${rich(x.条件)}</span>`]), 'need') : '';
  // プロンプトの番号は、出た順に振る
  let prompts = 0;
  const block = (text) => {
    const i = prompts++;
    // split の結果は、偶数番目が地の文、奇数番目が差し込みの名前
    const body = text.split(PLACEHOLDER).map((part, n) => (n % 2 ? `<span class="slot" data-slot="${esc(part)}">(${esc(part)})</span>` : esc(part))).join('');
    return `<div class="prompt"><div class="prompt-copy"><button type="button" data-copy="prompt-${i}">コピー</button><span class="copy-status" role="status"></span></div><pre id="prompt-${i}">${body}</pre></div>`;
  };
  return lead(chapter) + need + chapter.手順.map((s, i) => step(i + 1, rich(s.題), [
    s.フォルダの図 ? trees(s.フォルダの図) : '',
    s.値を入れる ? fields(c.入力する値) : '',
    s.プロンプト ? block(s.プロンプト) : '',
  ].join(''))).join('');
}

const tools = (list) => table(['ツール', '何に使うか', '確かめた版', 'ライセンス', '出典'], list.map((t) => [
  `<strong>${esc(t.名前)}</strong>`, `<span class="text">${rich(t.用途)}</span>`, esc(t.確かめた版), esc(t.ライセンス),
  t['出典の URL'].map((url) => `<a href="${esc(url)}" ${newTab}>${esc(url)}</a>`).join('<br>'),
]), 'tools');

const bullets = (list) => `<ul class="notes">${list.map((n) => `<li class="text">${rich(n)}</li>`).join('')}</ul>`;

// 添える見本は、「開く」の札と一式の中のパスを 1 つのリンクにする
const attach = (rel) => `<li><a href="${esc(href(rel))}" ${newTab} data-sample><span class="tag here">開く</span><span class="attach-path">${esc(rel)}</span></a></li>`;

const requests = (list) => list.map((r) => `<div class="request" data-request><h3>${esc(r.見出し)}</h3>${table(['いま', 'お願い'], [[`<span class="text">${rich(r.いま)}</span>`, `<span class="text">${rich(r.お願い)}</span>`]])}${r.見本のパス ? `<ul class="attach">${r.見本のパス.map(attach).join('')}</ul>` : ''}</div>`).join('');

// 注意事項の章の中身は、ツールの表、箇条書き、お願いの枠のうちの 1 つ
const note = (chapter) => lead(chapter) + (chapter.ツール ? tools(chapter.ツール) : chapter.箇条書き ? bullets(chapter.箇条書き) : requests(chapter.お願い));

export function render(c) {
  const body = (chapter, make) => [chapter.章の題, make(c)];
  const pages = [
    { title: 'お渡しするもの', lead: `<p>${esc(c.一式の説明)}${esc(c.確かめた範囲の文 ?? '')}</p>`, chapters: [
      body(c.渡すもの, deliverables),
      ...(c.見本 ? [body(c.見本, samples)] : []),
      ...(c.補足資料 ? [body(c.補足資料, materials)] : []),
      body(c.使い始め方, start),
    ] },
    { title: '注意事項', lead: '', chapters: c.注意事項.map((chapter) => [chapter.章の題, note(chapter)]) },
  ];
  const menu = (title) => (c.メニューの補足 ? `<small>${esc(c.メニューの補足[title])}</small>` : '');
  const side = `<p class="kit">${esc(c.一式の名前)}</p><p class="project">${esc(c.プロジェクトの名前)}</p>${pages.map((page, p) => `<a class="page-link" href="#page-${p + 1}"><b>${page.title}</b>${menu(page.title)}</a>`).join('')}`;
  const main = pages.map((page, p) => `<section class="page" id="page-${p + 1}" data-page><h1>${page.title}</h1>${page.lead}${page.chapters.map(([name, html], i) => `<section class="chapter" id="c${p + 1}-${i + 1}" data-chapter><h2>${i + 1}. ${rich(name)}</h2>${html}</section>`).join('\n')}</section>`).join('\n');
  const read = (name) => fs.readFileSync(path.join(ASSETS, name), 'utf8').trimEnd();
  const parts = {
    TITLE: `これだけお読みください - ${esc(c.プロジェクトの名前)}`,
    SIDE: side,
    MAIN: main,
    // 外のファイルを読まない 1 枚にするため、共通の CSS と切り替えのボタンの JS を中に入れる
    CSS: read('skill-output.css'),
    THEME_JS: read('skill-output-theme.js'),
  };
  // 1 回の置き換えで入れるので、設定の値の中の {{ }} は置き換わらない
  return read('page-template.html').replace(/\{\{(TITLE|SIDE|MAIN|CSS|THEME_JS)\}\}/g, (m, key) => parts[key]) + '\n';
}

// スキルのフォルダがリンクで置かれていても、直接の実行と見分けるために、リンクを解いたパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [configPath, kitDir, outPath, ...rest] = process.argv.slice(2);
  const stop = (code, reason, next) => {
    console.error(`理由: ${reason}`);
    console.error(`ユーザーが次にすること: ${next}`);
    process.exit(code);
  };
  if (!configPath || !kitDir || !outPath || rest.length) stop(2, '引数が 3 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/render-page.mjs" "<一式の設定のファイルのパス>" "<一式のフォルダのパス>" "<書く HTML のパス>" の形で実行する。');
  let checked;
  try {
    checked = validate(configPath, kitDir);
  } catch (e) {
    // Ajv を読めないときの文は「理由:」と「ユーザーが次にすること:」を持つので、2 行に分けてそのまま出す
    if (e.message.startsWith('理由: ')) {
      console.error(e.message.replace('。ユーザーが次にすること: ', '。\nユーザーが次にすること: '));
      process.exit(1);
    }
    stop(1, `一式の設定を確かめられない(${e.message})。`, '一式の設定のファイルとスキルのフォルダを読めるかを確かめてから、もう一度頼む。');
  }
  const { config, problems } = checked;
  if (problems.length) stop(1, `一式の設定に外れが ${problems.length} 件ある(${problems.join(' / ')})`, nextAction(config));
  let page;
  try {
    page = render(config);
  } catch (e) {
    stop(1, `HTML を作れない(${e.message})。`, 'スキルのフォルダの assets/ のファイルを読めるかを確かめ、なければスキルを入れ直してから、もう一度頼む。');
  }
  try {
    fs.writeFileSync(outPath, page);
    console.log(`書いた: ${outPath}`);
  } catch (e) {
    stop(1, `${outPath} を書けない(${e.code || e.message})。`, `${outPath} に書けるかを確かめてから、もう一度頼む。`);
  }
}
