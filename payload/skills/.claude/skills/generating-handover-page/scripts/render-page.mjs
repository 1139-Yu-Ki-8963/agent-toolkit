#!/usr/bin/env node
// 目的: 一式の設定の値をひな形に入れて、説明の HTML を作る
// 引数: "<一式の設定のファイルのパス>" "<一式のフォルダのパス>" "<書く HTML のパス>"
// 読むもの: 一式の設定のファイル、assets/page-template.html、assets/skill-output.css、assets/skill-output-theme.js、references/一式の設定.schema.json、.tools/node_modules の Ajv、設定が指すファイルとフォルダの有無
// 書くもの: <書く HTML のパス>
// 終了コード: 0 は書いた。1 は設定に外れがあるか、書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, PLACEHOLDER } from './validate-config.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const KINDS = ['E2E の結果', 'E2E のテストコード', 'テストケース', 'シナリオ'];
const STAGES = ['結合', '総合'];
const HANDLING = {
  'プロンプトで流す': { kind: 'run', tag: 'mark-run', icon: '▶' },
  '実施済み。補足資料で渡す': { kind: 'done', tag: 'so-tag-ok', icon: '✓' },
  '必要なときに使う': { kind: 'need', tag: 'so-tag-warn', icon: '◇' },
};

// HTML の特殊文字を、タグや属性の区切りとしてでなく文字として出す
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 日本語と空白を含むパスを、区切りを残して URL の形にする。先頭の ./ は、コロンを持つ名前を URL の種類と読ませないため
const href = (rel) => './' + String(rel).split('/').map(encodeURIComponent).join('/');
const newTab = 'target="_blank" rel="noopener noreferrer"';

// 文書の絵。種類ごとに中の線を変える
const GLYPHS = [
  '<path d="M13 37l7 7 13-14"/>',
  '<path d="M19 28l-7 8 7 8M29 28l7 8-7 8"/>',
  '<path d="M12 29l3 3 5-5M24 30h12M12 42l3 3 5-5M24 43h12"/>',
  '<circle cx="15" cy="29" r="3"/><circle cx="33" cy="45" r="3"/><path d="M18 29h12a4 4 0 0 1 0 8H18a4 4 0 0 0 0 8h12"/>',
];
const picture = (i) => `<svg viewBox="0 0 48 60" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h26l12 12v42H5z"/><path d="M31 3v12h12"/>${GLYPHS[i]}</svg>`;
const WARNING = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/></svg>';

const table = (head, rows) => `<table class="so-table rows"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((c, i) => `<td data-label="${head[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

function skills(c) {
  return `<ul class="stack">${c.渡すスキル.map((s, i) => {
    const h = HANDLING[s.扱い];
    const ask = s.頼み方の文 === undefined ? '' : `<div class="ask"><span class="so-sub">頼み方</span><span class="ask-text" id="ask-${i}">${esc(s.頼み方の文)}</span><button type="button" class="so-btn" data-copy="ask-${i}">コピー</button><span class="copy-status" role="status"></span></div>`;
    return `<li class="so-card card-row kind-${h.kind}"><span class="so-tag mark ${h.tag}"><span aria-hidden="true">${h.icon}</span>${esc(s.扱い)}</span><div><p class="lead-line">${esc(s.説明)}</p><div class="meta"><span>できるもの <strong>${esc(s.できるものの名前)}</strong></span><span class="so-sub">${esc(s.区分)}</span><span class="path so-sub">${esc(s.フォルダの名前)}</span></div>${ask}</div></li>`;
  }).join('')}</ul>`;
}

function samples(c) {
  const many = c.確かめた範囲.業務.length > 1;
  const row = (s) => `<li><a class="so-card sample" href="${esc(href(s.パス))}" ${newTab} data-sample>${picture(KINDS.indexOf(s.種類))}<span><strong>${esc(s.種類)}</strong><span class="path">${esc(s.パス)}</span><span class="so-sub">できる場所: ${esc(s.できる場所)}</span></span><span class="open">開く ↗</span></a></li>`;
  // 読む人が工程ごとに同じ順で探せるように、見本を種類の一覧の順に並べる
  const ordered = (list) => `<ul class="stack">${[...list].sort((a, b) => KINDS.indexOf(a.種類) - KINDS.indexOf(b.種類)).map(row).join('')}</ul>`;
  return STAGES.map((stage) => {
    const list = c.見本.filter((s) => s.工程 === stage);
    if (list.length === 0) return '';
    const body = many
      ? c.確かめた範囲.業務.map((job) => {
        const of = list.filter((s) => s.業務の名前 === job);
        return of.length ? `<h4>業務: ${esc(job)}</h4>${ordered(of)}` : '';
      }).join('')
      : ordered(list);
    return `<h3 class="stage"><span class="so-tag mark-run">${stage}</span>テスト</h3>${body}`;
  }).join('');
}

function materials(c) {
  const lead = '<p>この資料は、スキルがプロジェクトの資料に合わせて動くためのものです。</p>';
  if (c.補足資料.length === 0) return `${lead}<p class="so-sub">なし</p>`;
  return lead + table(['資料', '何のために要るか', '置く場所'], c.補足資料.map((m) => [
    `<a href="${esc(href(m.パス))}" ${newTab}>${esc(m.名前)}</a><div class="path so-sub">${esc(m.パス)}</div>`,
    `<span class="text">${esc(m.目的)}</span>`,
    esc(m.置く場所),
  ]));
}

// 設定の文に書き忘れがあっても、設置のプロンプトだけでスキルと補足資料の設置が終わるように、置くものの一覧を必ず付ける
function installList(c) {
  const skillLines = c.渡すスキル.filter((s) => s.扱い !== '実施済み。補足資料で渡す').map((s) => `- ${s.フォルダの名前}`);
  const materialLines = c.補足資料.map((m) => `- ${m.パス} → ${m.置く場所}`);
  const groups = [['置くスキルのフォルダ(一式の中から探す):', skillLines], ['置く補足資料(一式の中のパス → 置く場所):', materialLines]];
  return groups.filter(([, lines]) => lines.length).map(([title, lines]) => `\n\n${title}\n${lines.join('\n')}`).join('');
}

function prompts(c) {
  const need = `<h3>用意するもの</h3>${table(['名前', '条件'], c.用意するもの.map((x) => [`<strong>${esc(x.名前)}</strong>`, `<span class="text">${esc(x.条件)}</span>`]))}`;
  const fields = c.入力する値.length === 0 ? '' : `<h3>入れる値</h3><div class="fields">${c.入力する値.map((v) => {
    const control = v.選べる値
      ? `<select data-field="${esc(v.名前)}" autocomplete="off"><option value="">選んでください</option>${v.選べる値.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`
      : `<input type="text" data-field="${esc(v.名前)}" autocomplete="off" spellcheck="false">`;
    return `<label>${esc(v.名前)}${control}</label>`;
  }).join('')}</div>`;
  const block = (key, i) => {
    // split の結果は、偶数番目が地の文、奇数番目が差し込みの名前
    const body = c.プロンプト[key].split(PLACEHOLDER).map((part, n) => (n % 2 ? `<span class="slot" data-slot="${esc(part)}">【入れる値: ${esc(part)}】</span>` : esc(part))).join('') + (key === '設置' ? esc(installList(c)) : '');
    return `<div class="so-card prompt"><div class="prompt-head"><h3>${i + 1}. ${key}のプロンプト</h3><span><span class="copy-status" role="status"></span> <button type="button" class="so-btn-primary" data-copy="prompt-${i}">コピー</button></span></div><pre id="prompt-${i}">${body}</pre></div>`;
  };
  return `${need}${fields}<div class="stack">${['設置', '実行'].map(block).join('')}</div>`;
}

function tools(c) {
  return table(['ツール', '用途', '確かめた版', 'ライセンス', '出典'], c.使うツール.map((t) => [
    `<strong>${esc(t.名前)}</strong>`, `<span class="text">${esc(t.用途)}</span>`, esc(t.確かめた版), esc(t.ライセンス),
    `<a href="${esc(t['出典の URL'])}" ${newTab}>${esc(t['出典の URL'])}</a>`,
  ]));
}

const notes = (c) => `<ul class="stack">${c.注意.map((n) => `<li class="so-card note">${WARNING}<span class="text">${esc(n)}</span></li>`).join('')}</ul>`;

function requests(c) {
  if (c.資料へのお願い.length === 0) return '<p class="so-sub">なし</p>';
  return `<ul class="stack">${c.資料へのお願い.map((r) => `<li class="so-card"><h3 class="change-title">${esc(r.見出し)}</h3><div class="change"><div><b>いま</b><span class="text">${esc(r.いま)}</span></div><span aria-hidden="true">→</span><div class="to"><b>お願い</b><span class="text">${esc(r.お願い)}</span></div></div><a href="${esc(href(r.見本のパス))}" ${newTab} data-sample>見本を開く ↗ <span class="path">${esc(r.見本のパス)}</span></a></li>`).join('')}</ul>`;
}

export function render(c) {
  const pages = [
    ['お渡しするもの', [
      ['渡すスキル', skills],
      [`${c.プロジェクトの名前}での見本`, samples],
      ['プロジェクトのための補足資料', materials],
      ['最初から最後までを実行するプロンプト', prompts],
    ]],
    ['注意事項(必ずお読みください)', [
      ['使うツールと、使ってよいかの確認', tools],
      ['取り扱いと、実行のときの注意', notes],
      ['資料へのお願い', requests],
    ]],
  ];
  const side = `<p class="project">${esc(c.プロジェクトの名前)}</p><dl class="facts"><dt>確かめた日</dt><dd>${esc(c.確かめた日)}</dd><dt>業務</dt><dd>${esc(c.確かめた範囲.業務.join('、'))}</dd><dt>工程</dt><dd>${esc(STAGES.filter((s) => c.確かめた範囲.工程.includes(s)).join('、'))}</dd></dl><ol class="pages">${pages.map(([title, chapters], p) => `<li><a class="page-link" href="#page-${p + 1}">${title}</a><ol class="sub">${chapters.map(([name], i) => `<li><a href="#c${p + 1}-${i + 1}"><span>${i + 1}.</span><span>${esc(name)}</span></a></li>`).join('')}</ol></li>`).join('')}</ol>`;
  const main = pages.map(([title, chapters], p) => `<section class="page" id="page-${p + 1}" data-page><h1>${title}</h1>${chapters.map(([name, body], i) => `<section class="chapter" id="c${p + 1}-${i + 1}" data-chapter><h2><span class="num">${i + 1}</span><span>${esc(name)}</span></h2>${body(c)}</section>`).join('\n')}</section>`).join('\n');
  const read = (name) => fs.readFileSync(path.join(ASSETS, name), 'utf8').trimEnd();
  const parts = {
    TITLE: `これだけお読みください - ${esc(c.プロジェクトの名前)}`,
    SKILL_OUTPUT_CSS: read('skill-output.css'),
    THEME_JS: read('skill-output-theme.js'),
    SIDE: side,
    MAIN: main,
  };
  // 1 回の置き換えで入れるので、設定の値の中の {{ }} は置き換わらない
  return read('page-template.html').replace(/\{\{(TITLE|SKILL_OUTPUT_CSS|THEME_JS|SIDE|MAIN)\}\}/g, (m, key) => parts[key]) + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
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
  try {
    const { config, problems } = checked;
    if (problems.length) stop(1, `一式の設定に外れが ${problems.length} 件ある(${problems.join(' / ')})`, '外れの欄の正しい値を持つ一式の設定のファイルを用意してから、もう一度頼む。');
    fs.writeFileSync(outPath, render(config));
    console.log(`書いた: ${outPath}`);
  } catch (e) {
    stop(1, `HTML を作れない(${e.message})。`, `${outPath} に書けるかを確かめてから、もう一度頼む。`);
  }
}
