#!/usr/bin/env node
// 目的: 一式の設定の値をひな形に入れて、説明の HTML を作る
// 引数: "<一式の設定のファイルのパス>" "<一式のフォルダのパス>" "<書く HTML のパス>"
// 読むもの: 一式の設定のファイル、assets/ の page-template.html と skill-output.css と skill-output-theme.js、references/一式の設定.schema.json、.tools/node_modules の Ajv、設定が指すファイルとフォルダの有無
// 書くもの: <書く HTML のパス>
// 終了コード: 0 は書いた。1 は設定に外れがあるか、書けない。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, PLACEHOLDER } from './validate-config.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const STAGES = ['結合', '総合'];

// HTML の特殊文字を、タグや属性の区切りとしてでなく文字として出す
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 設定の文の `名前` は、ファイルやフォルダの名前の札にする
const rich = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
// 日本語と空白を含むパスを、区切りを残して URL の形にする。先頭の ./ は、コロンを持つ名前を URL の種類と読ませないため
const href = (rel) => './' + String(rel).split('/').map(encodeURIComponent).join('/');
const newTab = 'target="_blank" rel="noopener noreferrer"';

// cls を持つ表は、幅が狭いときに 1 行ずつの塊にする。行は、見出しのセルを {th} で渡せる
const table = (head, rows, cls = '') => `<div class="box stack-table ${cls}"><table><thead><tr>${head.map((h) => `<th scope="col">${h.html ?? esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((cells) => `<tr>${cells.map((c, i) => (c.th !== undefined ? `<th scope="row">${c.th}</th>` : `<td data-label="${esc(head[i].label ?? head[i])}">${c}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;

// 渡すスキルは、区分ごとに 1 列の流れ図にする。番号は、並ぶ順に通して振る
function skills(c) {
  const groups = [...new Set(c.渡すスキル.map((s) => s.区分))];
  let number = 0;
  return groups.map((group) => {
    const cards = c.渡すスキル.filter((s) => s.区分 === group).map((s, at) => {
      number += 1;
      const done = s.扱い === '実施済み';
      const later = s.扱い === '実行のあとに使う';
      const tag = done ? '<span class="tag">実施済み</span>' : later ? '<span class="tag after">実行のあとに使う</span>' : '';
      const asks = (s.頼み方 ?? []).map((a, i) => `<div class="ask"><button type="button" class="ask-button" data-copy="ask-${number}-${i}">頼み方をコピー${a.名前 ? `(${esc(a.名前)})` : ''}</button><span class="copy-status" role="status"></span><span id="ask-${number}-${i}" hidden>${esc(a.文)}</span></div>`).join('');
      // 4 枚で折り返すので、行の先頭の矢印は、横に並ぶ幅では隠し、縦に並ぶ幅では出す
      const arrow = at ? `<li class="arrow${at % 4 ? '' : ' row-start'}" aria-hidden="true">→</li>` : '';
      return `${arrow}<li class="skill${done ? ' done' : ''}${later ? ' later' : ''}" data-skill><p class="skill-title"><span class="num">${number}</span><span>${esc(s.説明)}</span></p>${tag}<p class="folder">${esc(s.フォルダの名前)}</p>${asks}<p class="result">${rich(s.できるものの名前)}</p></li>`;
    }).join('');
    return `<p class="group">${esc(group)}</p><ol class="flow">${cards}</ol>`;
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
  const jobs = c.確かめた範囲.業務;
  const stages = STAGES.filter((s) => c.確かめた範囲.工程.includes(s));
  const link = (s) => `<div class="sample">${picture(s.パス)}<div>${jobs.length > 1 ? `<span class="job">業務: ${esc(s.業務の名前)}</span>` : ''}<a href="${esc(href(s.パス))}" ${newTab} data-sample>${esc(s.パス)}</a>${s.印 ? `<br><span class="tag">${esc(s.印)}</span>` : ''}</div></div>`;
  const rows = c.見本の種類.filter((k) => c.見本.some((s) => s.種類 === k.名前)).map((k) => [
    { th: `<span class="kind">${esc(k.名前)}${k.説明 ? `<small>${rich(k.説明)}</small>` : ''}</span>` },
    ...stages.map((stage) => jobs.flatMap((job) => c.見本.filter((s) => s.種類 === k.名前 && s.工程 === stage && s.業務の名前 === job)).map(link).join('') || 'なし'),
  ]);
  const head = [{ html: '', label: '' }, ...stages.map((s) => ({ html: `<span class="stage${s === '総合' ? ' system' : ''}">${s}テスト</span>`, label: `${s}テスト` }))];
  return table(head, rows, 'matrix');
}

function materials(c) {
  const lead = `<p class="lead">skill が「${esc(c.プロジェクトの名前)}」の資料で動くために、こちらで用意した資料です。置く場所へは、4 章の設置のプロンプトが写します。</p>`;
  if (c.補足資料.length === 0) return '<p class="lead">なし</p>';
  return lead + table(['資料', '何のために要るか', '置く場所'], c.補足資料.map((m) => [
    `<span class="chips">${m.名前.map((n) => `<code>${esc(n)}</code>`).join('')}</span>`,
    `<span class="text">${rich(m.目的)}</span>`,
    rich(m.置く場所),
  ]), 'materials');
}

const step = (n, title, body = '') => `<div class="step" data-step><h3><span class="num">${n}</span><span>${title}</span></h3>${body ? `<div class="step-body">${body}</div>` : ''}</div>`;
const LOOK = { ここに置く: 'tag here', 注意: 'tag warn', ふつう: 'tag' };

function prompts(c) {
  const need = table(['用意するもの', '条件'], c.用意するもの.map((x) => [esc(x.名前), `<span class="text">${rich(x.条件)}</span>`]), 'need');
  const trees = `<div class="trees">${c.フォルダの図.map((t) => `<div class="tree"><b>${esc(t.名前)}</b><p>${esc(t.説明)}</p><ul>${t.行.map((line) => `<li${(line.印 ?? []).some((m) => m.見た目 === 'ここに置く') ? ' class="here"' : ''}><span>${esc(line.パス)}</span>${(line.印 ?? []).map((m) => `<span class="${LOOK[m.見た目]}">${esc(m.文)}</span>`).join('')}</li>`).join('')}</ul></div>`).join('')}</div>`;
  const fields = `<div class="fields">${c.入力する値.map((v) => (v.選べる値
    ? `<fieldset class="field"><legend>${esc(v.名前)}</legend><div class="segment">${v.選べる値.map((o, i) => `<label><input type="radio" name="${esc(v.名前)}" data-field="${esc(v.名前)}" value="${esc(o)}" autocomplete="off"${i ? '' : ' checked'}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`
    : `<label class="field"><span>${esc(v.名前)}</span><input type="text" data-field="${esc(v.名前)}" autocomplete="off" spellcheck="false"${v.例 ? ` placeholder="例: ${esc(v.例)}"` : ''}></label>`)).join('')}</div>`;
  const block = (key, i) => {
    // split の結果は、偶数番目が地の文、奇数番目が差し込みの名前
    const body = c.プロンプト[key].split(PLACEHOLDER).map((part, n) => (n % 2 ? `<span class="slot" data-slot="${esc(part)}">(${esc(part)})</span>` : esc(part))).join('');
    return `<div class="prompt"><div class="prompt-copy"><button type="button" data-copy="prompt-${i}">コピー</button><span class="copy-status" role="status"></span></div><pre id="prompt-${i}">${body}</pre></div>`;
  };
  return need + [
    step(1, '一式のフォルダを、プロジェクトのフォルダの直下に置く', trees),
    step(2, '値を入れる', `${fields}<p class="hint">アプリのリポジトリのパスを入れると、コピーできます。</p>`),
    step(3, '設置のプロンプトを、Claude Code に入力する', block('設置', 0)),
    step(4, '一式のフォルダを、プロジェクトのフォルダの外へ出して、Claude Code を開き直す'),
    step(5, '実行のプロンプトを、Claude Code に入力する', block('実行', 1)),
  ].join('');
}

function tools(c) {
  const lead = '<p class="lead">skill は、次のツールを使います。どれも公開されているツールです。プロジェクトで使ってよいかを、実行の前に確認してください。</p>';
  return lead + table(['ツール', '何に使うか', '確かめた版', 'ライセンス', '出典'], c.使うツール.map((t) => [
    `<strong>${esc(t.名前)}</strong>`, `<span class="text">${rich(t.用途)}</span>`, esc(t.確かめた版), esc(t.ライセンス),
    `<a href="${esc(t['出典の URL'])}" ${newTab}>${esc(t['出典の URL'])}</a>`,
  ]), 'tools');
}

const notes = (c) => `<ul class="notes">${c.注意.map((n) => `<li class="text">${rich(n)}</li>`).join('')}</ul>`;

// 添える見本は、「開く」の札と一式の中のパスを 1 つのリンクにする
const attach = (rel) => `<li><a href="${esc(href(rel))}" ${newTab} data-sample><span class="tag here">開く</span><span class="attach-path">${esc(rel)}</span></a></li>`;

function requests(c) {
  if (c.資料へのお願い.length === 0) return '<p class="lead">なし</p>';
  return c.資料へのお願い.map((r) => `<div class="request" data-request><h3>${esc(r.見出し)}</h3>${table(['いま', 'お願い'], [[`<span class="text">${rich(r.いま)}</span>`, `<span class="text">${rich(r.お願い)}</span>`]])}<ul class="attach">${r.見本のパス.map(attach).join('')}</ul></div>`).join('');
}

export function render(c) {
  const jobs = c.確かめた範囲.業務.map((j) => `「${j}」`).join('');
  const project = `「${c.プロジェクトの名前}」`;
  const pages = [
    { title: 'お渡しするもの', menu: 'skill、見本、補足資料、プロンプト', lead: `<p>${esc(c.一式の説明)}${esc(c.確かめた日)} に、${esc(project)}の${esc(jobs)}で確かめました。</p>`, chapters: [
      ['お渡しする skill', skills],
      [`${project}の${jobs}での見本`, samples],
      [`${project}のための補足資料`, materials],
      ['最初から最後までを実行するプロンプト', prompts],
    ] },
    { title: '注意事項', menu: '必ずお読みください', lead: '', chapters: [
      ['使うツールと、使ってよいかの確認', tools],
      ['取り扱いと実行のときの注意', notes],
      ['資料へのお願い', requests],
    ] },
  ];
  const side = `<p class="kit">${esc(c.一式の名前)}</p><p class="project">${esc(c.プロジェクトの名前)}</p>${pages.map((page, p) => `<a class="page-link" href="#page-${p + 1}"><b>${page.title}</b><small>${page.menu}</small></a>`).join('')}`;
  const main = pages.map((page, p) => `<section class="page" id="page-${p + 1}" data-page><h1>${page.title}</h1>${page.lead}${page.chapters.map(([name, body], i) => `<section class="chapter" id="c${p + 1}-${i + 1}" data-chapter><h2>${i + 1}. ${esc(name)}</h2>${body(c)}</section>`).join('\n')}</section>`).join('\n');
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
  try {
    const { config, problems } = checked;
    if (problems.length) stop(1, `一式の設定に外れが ${problems.length} 件ある(${problems.join(' / ')})`, '外れの欄の正しい値を、一式の設定のファイルを作った AI に伝えて作り直させてから、もう一度頼む。');
    fs.writeFileSync(outPath, render(config));
    console.log(`書いた: ${outPath}`);
  } catch (e) {
    stop(1, `HTML を作れない(${e.message})。`, `${outPath} に書けるかを確かめてから、もう一度頼む。`);
  }
}
