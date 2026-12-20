#!/usr/bin/env node
// 目的: 基準の画像を書く前に、書く写真の一覧と写真の集まりの識別を決め(--prepare)、ユーザーの承認の文と識別が合うときだけ、基準の画像と基準の記録(隠す箇所と承認の記録を含む)を書く(--apply)
// 引数: --prepare --tmp "<一時フォルダ>" か、--apply --tmp "<一時フォルダ>" --answer-file "<ユーザーの答えの文を書いたファイル>"
// 読むもの: <一時フォルダ>/plan.json、<一時フォルダ>/result/結果.json、<一時フォルダ>/shots.json、<一時フォルダ>/masks.json(あるとき)、baseline-set.json(--apply のとき)、<アプリのリポジトリ>/e2e/screens/<画面>/vrt/ の既にある基準の記録
// 書くもの: --prepare は <一時フォルダ>/baseline-set.json。--apply は <アプリのリポジトリ>/e2e/screens/<画面>/vrt/<幅>px-<配色>.png と 基準.json(中身が同じファイルは書かない)
// 終了コード: 0 は、書く一覧を決めたか、基準を書いた(標準出力に「書いた:」「変更なし:」の行)。1 は、基準を書けない状態(安定しない写真、既にある基準、環境の違い、隠す箇所の根拠の不足)。2 は引数の誤りか、ファイルを読めない。3 は、承認の答えが選択肢の文と同じでない(聞き直す)。4 は、承認した写真の集まりの識別が今の写真の集まりの識別と違う(書く一覧を決め直す)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUS, die, numberOf, readJson, sha256, shapeLines, writeJson } from './vrt-lib.mjs';

export const APPROVE = '書く';

// 写真の集まりの識別。識別と写真の SHA-256 の組を並べ替えて連ねた文字列の SHA-256。
export const setIdOf = (files) => sha256(files.map((f) => `${f.identity}:${f.sha256}`).sort().join('\n'));

// 書く一覧を作る。書けない状態の行の配列も返す。
export function prepare(plan, result, shots, tmp) {
  const problems = [];
  const files = [];
  const byId = new Map(result.items.map((i) => [i.id, i]));
  for (const c of plan.captures) {
    const item = byId.get(c.id);
    if (!item || item.status === STATUS.failed || item.status === STATUS.unstable) {
      problems.push(`外れ: ${c.id}: 状態が「${item ? item.status : 'なし'}」で、基準にできない(${item ? item.note : '結果にない'})。直し方: 撮れない原因か、揺れる箇所を直してから、もう一度行う`);
      continue;
    }
    if (plan.mode === '基準を作る' && c.hasBaseline) {
      problems.push(`外れ: ${c.id}: 基準の画像が既にある。直し方: 作り直すときは、動作を「基準を作り直す」にする`);
      continue;
    }
    const png = fs.readFileSync(path.join(tmp, 'result', item.currentFile));
    const dest = path.join(plan.e2eDir, c.baselineFile);
    const same = fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === item.currentSha256;
    const shot = shots.shots.find((s) => s.id === c.id && s.repeat === 1);
    files.push({
      identity: c.identity, id: c.id, screen: c.screen, url: c.url, width: c.width, scheme: c.scheme, from: item.currentFile, to: c.baselineFile, sha256: sha256(png),
      imageWidth: shot.width, imageHeight: shot.height, truncated: shot.truncated, change: same ? '同じ' : fs.existsSync(dest) ? '変更' : '新規',
    });
  }
  return { problems, set: { action: plan.mode === '基準を作る' ? '作る' : '作り直す', setId: setIdOf(files), environment: shots.environment, files } };
}

// 画面ごとの基準の記録を、書く一覧に合わせて作り直す。既にある項目の番号は変えず、新しい項目に次の番号を付ける。
export function mergeManifest(old, group, set, plan, evidence, answer) {
  const items = old ? old.items.map((i) => ({ ...i })) : [];
  let next = items.reduce((m, i) => Math.max(m, Number(i.number.slice(1))), 0) + 1;
  for (const f of group) {
    const entry = { width: f.width, scheme: f.scheme, file: f.to, sha256: f.sha256, imageWidth: f.imageWidth, imageHeight: f.imageHeight, truncated: f.truncated };
    const at = items.findIndex((i) => i.identity === f.identity);
    if (at >= 0) items[at] = { identity: f.identity, number: items[at].number, ...entry };
    else items.push({ identity: f.identity, number: numberOf('V', next++), ...entry });
  }
  const masks = old ? old.masks.map((m) => ({ ...m })) : [];
  const selectors = [...new Set(plan.captures.filter((c) => c.screen === group[0].screen).flatMap((c) => c.masks))];
  const missing = [];
  let nextMask = masks.reduce((m, i) => Math.max(m, Number(i.number.slice(1))), 0) + 1;
  for (const s of selectors) {
    if (masks.some((m) => m.selector === s)) continue;
    const e = evidence.find((m) => m.url === group[0].url && m.selector === s);
    if (!e) missing.push(s);
    else masks.push({ identity: sha256(`${group[0].url}\n${s}`), number: numberOf('M', nextMask++), selector: s, file: e.file, line: e.line, quote: e.quote });
  }
  // 承認の記録は追記だけとし、同じ識別(写真の集まりの識別)を 2 回追記しない。
  const approvals = old ? old.approvals.map((a) => ({ ...a })) : [];
  if (!approvals.some((a) => a.identity === set.setId)) approvals.push({ identity: set.setId, number: numberOf('A', approvals.length + 1), action: set.action, answer });
  return { manifest: { version: 1, url: group[0].url, screen: group[0].screen, environment: set.environment, items, masks, approvals }, missing };
}

function apply(tmp, answerFile) {
  const setFile = path.join(tmp, 'baseline-set.json');
  if (!fs.existsSync(setFile) || !fs.existsSync(answerFile)) die(2, `${setFile} か ${answerFile} がない`, '書く一覧を決める手順と、承認を聞く手順を先に行ってから、もう一度実行する');
  const answer = fs.readFileSync(answerFile, 'utf8').trim();
  if (answer !== APPROVE) { console.error(`理由: 承認の答えが「${APPROVE}」と同じでない(答え: ${answer.slice(0, 40)})`); console.error('ユーザーが次にすること: 承認を、選択肢「書く」か「やめる」でもう一度聞く'); process.exit(3); }
  const set = readJson(setFile);
  const plan = readJson(path.join(tmp, 'plan.json'));
  const actual = set.files.map((f) => ({ ...f, sha256: sha256(fs.readFileSync(path.join(tmp, 'result', f.from))) }));
  if (setIdOf(actual) !== set.setId) { console.error('理由: 承認した写真の集まりの識別が、今の写真の集まりの識別と違う(承認のあとに写真が変わった)'); console.error('ユーザーが次にすること: 書く一覧を決める手順からやり直し、承認をもう一度聞く'); process.exit(4); }
  const masksFile = path.join(tmp, 'masks.json');
  const evidence = fs.existsSync(masksFile) ? readJson(masksFile).masks : [];
  const groups = new Map();
  for (const f of set.files) groups.set(f.screen, [...(groups.get(f.screen) || []), f]);
  const writes = [];
  for (const [screen, group] of groups) {
    const manifestFile = path.join(plan.e2eDir, 'screens', screen, 'vrt', '基準.json');
    const old = fs.existsSync(manifestFile) ? readJson(manifestFile) : null;
    if (old && JSON.stringify(old.environment) !== JSON.stringify(set.environment) && old.items.some((i) => !group.some((f) => f.identity === i.identity))) {
      die(1, `${screen} の基準を作った環境と今の環境が違い、今回書かない条件の基準が残る(環境が違う基準の画像が混ざる)`, 'その画面のすべての幅と配色を、同じ実行で作り直す');
    }
    const { manifest, missing } = mergeManifest(old, group, set, plan, evidence, answer);
    if (missing.length) die(1, `${screen} の隠す箇所 ${missing.join('、')} に、根拠(ファイル、行、引用)がない`, '隠す箇所を決める手順をやり直して、根拠を付ける');
    writes.push({ screen, group, manifestFile, manifest, old });
  }
  const lines = [];
  for (const w of writes) {
    for (const f of w.group) {
      const dest = path.join(plan.e2eDir, f.to);
      const png = fs.readFileSync(path.join(tmp, 'result', f.from));
      if (fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === f.sha256) { lines.push(`変更なし: ${f.to}`); continue; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, png);
      if (sha256(fs.readFileSync(dest)) !== f.sha256) die(1, `${f.to} を書いたあとの SHA-256 が合わない`, '書く先に書けるかを確かめてから、もう一度実行する');
      lines.push(`書いた: ${f.to}`);
    }
    const text = JSON.stringify(w.manifest, null, 2) + '\n';
    const rel = path.relative(plan.e2eDir, w.manifestFile).split(path.sep).join('/');
    if (w.old && fs.readFileSync(w.manifestFile, 'utf8') === text) { lines.push(`変更なし: ${rel}`); continue; }
    writeJson(w.manifestFile, w.manifest);
    const bad = shapeLines('基準の記録', w.manifestFile);
    if (bad.length) die(1, `${rel} が基準の記録の形に合わない(${bad[0]})`, 'スクリプトの不具合なので、作者に伝える');
    lines.push(`書いた: ${rel}`);
  }
  console.log(lines.join('\n'));
}

function main(argv) {
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp');
  if (!tmp || (!argv.includes('--prepare') && !argv.includes('--apply'))) die(2, '引数が足りない', 'node write-baseline.mjs --prepare --tmp "<一時フォルダ>" か、--apply --tmp "<一時フォルダ>" --answer-file "<答えのファイル>" の形で実行する');
  if (argv.includes('--apply')) {
    if (!get('--answer-file')) die(2, '引数 --answer-file がない', '--answer-file にユーザーの答えの文を書いたファイルを渡す');
    return apply(tmp, get('--answer-file'));
  }
  for (const [f, n] of [['plan.json', '撮影の計画'], ['shots.json', '撮った写真の一覧'], [path.join('result', '結果.json'), '比べた結果']]) {
    const file = path.join(tmp, f);
    if (!fs.existsSync(file)) die(2, `${file} がない`, '写真を撮って比べる手順を先に行ってから、もう一度実行する');
    const bad = shapeLines(n, file);
    if (bad.length) die(2, `${f} が形に合わない(${bad[0]})`, '写真を撮って比べる手順をやり直す');
  }
  const plan = readJson(path.join(tmp, 'plan.json'));
  if (plan.mode === '比べる') die(2, '動作が「比べる」で、基準を書く動作ではない', '動作を「基準を作る」か「基準を作り直す」にして、撮影の計画を作り直す');
  const { problems, set } = prepare(plan, readJson(path.join(tmp, 'result', '結果.json')), readJson(path.join(tmp, 'shots.json')), tmp);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  writeJson(path.join(tmp, 'baseline-set.json'), set);
  const bad = shapeLines('書く基準の一覧', path.join(tmp, 'baseline-set.json'));
  if (bad.length) die(2, `baseline-set.json が形に合わない(${bad[0]})`, 'スクリプトの不具合なので、作者に伝える');
  console.log(`書く基準の画像: ${set.files.length} 枚(新規 ${set.files.filter((f) => f.change === '新規').length}、変更 ${set.files.filter((f) => f.change === '変更').length}、同じ ${set.files.filter((f) => f.change === '同じ').length})`);
  console.log(`写真の集まりの識別: ${set.setId}`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
