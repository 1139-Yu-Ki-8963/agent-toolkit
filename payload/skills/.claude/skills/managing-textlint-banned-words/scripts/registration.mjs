#!/usr/bin/env node
// 目的: 禁止語の辞書、textlint の設定、hooks の登録の今の中身を読む関数と、変更を反映した中身を組み立てる関数を持つ部品
// 引数: なし(import して使う)
// 読むもの: <一時フォルダのパス>/変更の内容.json と references/変更の内容.schema.json、<設定のフォルダ>/ai-words-dict.json、<設定のフォルダ>/.textlintrc.json、<settings.json のパス>、assets/textlintrc.json、assets/hooks の項目.json
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品)。呼び出し元は、1 は変更の内容が形に合わない、2 は引数か Ajv 一式の不足、5 は読めない、で終わる
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, readShaped, stop } from './guard-shape.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
// Windows の区切りも / にして、settings.json の command と比べる文字列を OS によらず同じにする
const slash = (p) => p.split(path.sep).join('/');

export const TEMP = {
  変更の内容: '変更の内容.json',
  語の項目: '語の項目.json',
  試験の結果: '試験の結果.json',
  見送った項目: '見送った項目.json',
  番号と形の一覧: '番号と形の一覧.json',
};
export const PROPOSAL = '案';

export function twoArgs(argv, script) {
  if (argv.length !== 2 || argv.some((a) => !a)) stop(2, '引数が 2 つでない', `node ${script} "<一時フォルダのパス>" "<ツールのフォルダのパス>" の形で実行する`);
  return argv;
}

export function readAsset(name) {
  return JSON.parse(fs.readFileSync(path.join(ASSETS, name), 'utf8'));
}

// 登録に使う 3 つのパス。スキルのフォルダは、ツールのフォルダの 1 つ上にある
export function commandPaths(configFolder, toolsFolder) {
  return {
    スクリプト: `${slash(path.dirname(toolsFolder))}/scripts/textlint-hook.js`,
    設定: `${slash(configFolder)}/.textlintrc.json`,
    本体: `${slash(toolsFolder)}/node_modules/textlint/bin/textlint.js`,
  };
}

export function hookItem(paths) {
  // JSON の文字列の中に値を入れるので、値も JSON の文字列の形にしてから、前後の引用符を除く
  const inside = (v) => JSON.stringify(v).slice(1, -1);
  let text = JSON.stringify(readAsset('hooks の項目.json'));
  // 置き換える先を関数で渡すのは、パスに「$」で始まる並びがあっても、置き換えの記号として読まれないようにするため
  for (const [name, value] of Object.entries(paths)) text = text.replace(`<${name}>`, () => inside(value));
  return JSON.parse(text);
}

const commandsOf = (item) => (Array.isArray(item?.hooks) ? item.hooks.map((h) => String(h?.command ?? '')) : []);

export function hookState(settings, paths) {
  const items = settings?.hooks?.PostToolUse;
  const commands = (Array.isArray(items) ? items : []).flatMap(commandsOf);
  if (commands.some((c) => Object.values(paths).every((p) => c.includes(p)))) return 'あり';
  return commands.some((c) => c.includes(paths.設定)) ? '古い形' : 'なし';
}

// 戻り値が null のときは、settings.json を書かない
export function buildSettings(settings, paths) {
  const state = hookState(settings, paths);
  if (state === 'あり') return null;
  const next = structuredClone(settings ?? {});
  next.hooks ??= {};
  next.hooks.PostToolUse ??= [];
  const added = hookItem(paths);
  if (state === 'なし') {
    next.hooks.PostToolUse.push(added);
    return next;
  }
  let placed = false;
  next.hooks.PostToolUse = next.hooks.PostToolUse.flatMap((item) => {
    if (!commandsOf(item).some((c) => c.includes(paths.設定))) return [item];
    // 同じ項目に並ぶ、別の道具のコマンドを消さないように、古い形のコマンドだけを除いて残す
    const others = item.hooks.filter((h) => !String(h?.command ?? '').includes(paths.設定));
    const result = others.length ? [{ ...item, hooks: others }] : [];
    // hook は並びの順に動くので、ほかの項目との前後が変わらないように、最初の古い項目の位置に置く
    if (!placed) result.unshift(added);
    placed = true;
    return result;
  });
  return next;
}

export function buildDictionary(current, change, groups, dropped) {
  const before = current?.entries ?? [];
  const slots = before.map((entry) => (change.削除.includes(entry.word) ? [] : [entry]));
  const tail = [];
  for (const group of groups) {
    const replaced = group.置き換える項目;
    const base = isFix(change, group.変更の番号) ? before[replaced[0] - 1] : null;
    const request = base ? { 語: base.word, 言い換え: base.replacement } : change.追加と変更[group.変更の番号 - 1];
    const made = group.項目.map((e) => ({
      word: request.語, usage: e.usage, flagged: e.flagged, allowed: e.allowed, replacement: request.言い換え, message: e.message, tokens: e.tokens,
    }));
    for (const n of replaced) slots[n - 1] = [];
    // 一覧を見比べたときに同じ語だと分かるように、置き換える項目のうち最も前の位置に置く
    if (replaced.length) {
      slots[Math.min(...replaced) - 1] = made;
      continue;
    }
    // 一覧で同じ語の項目が続くように、同じ語の最後の項目の後ろに置く
    const last = before.findLastIndex((entry) => entry.word === request.語);
    if (last === -1) tail.push(...made);
    else slots[last].push(...made);
  }
  const removed = (entry) => dropped.some((d) => d.項目の文字列 === JSON.stringify(entry));
  return { ...(current ?? {}), entries: [...slots.flat(), ...tail].filter((entry) => !removed(entry)) };
}

// 変更の内容にない今の項目を直す組が 2 件以上あっても区別できるように、今の項目 1 件ごとに、変更の件数のあとの番号を割り当てる
export const fixNumber = (change, entryNumber) => change.追加と変更.length + entryNumber;
export const isFix = (change, number) => number > change.追加と変更.length;

// 組ごとに、置き換える今の項目の番号を添える
export const groupsOf = (decided) => decided.項目の組.map((g) => ({ ...g, 置き換える項目: decided.置き換え.filter((r) => r.変更の番号 === g.変更の番号).map((r) => r.今の項目の番号) }));

const NOT_GIVEN = 'ユーザーのチャット入力にない';

// 見送ったときの依頼と今の依頼が同じかを比べ、直した語だけを、もう一度試せるようにする
export const requestText = (change, word) => JSON.stringify(change.追加と変更.filter((c) => c.語 === word));

export function readState(temp, tools, cwd = process.cwd()) {
  const change = readShaped('変更の内容', path.join(temp, TEMP.変更の内容));
  if (!change) stop(5, `${path.join(temp, TEMP.変更の内容)} がない`, 'スキルを最初から実行し直す');
  const folder = path.resolve(cwd, change.設定のフォルダ);
  // 設定のフォルダの隣に .claude を置くプロジェクトの形に合わせて、既定のパスを決める
  const settingsPath = change['settings.json のパス'] === NOT_GIVEN ? path.join(path.dirname(folder), '.claude', 'settings.json') : path.resolve(cwd, change['settings.json のパス']);
  const files = [
    { 名前: '禁止語の辞書', 案の名前: 'ai-words-dict.json', パス: path.join(folder, 'ai-words-dict.json') },
    { 名前: 'textlint の設定', 案の名前: '.textlintrc.json', パス: path.join(folder, '.textlintrc.json') },
    { 名前: 'hooks の登録', 案の名前: 'settings.json', パス: settingsPath },
  ].map((f) => ({ ...f, パス: slash(f.パス), 今: readJson(f.パス) }));
  const [dictionary, config, settings] = files.map((f) => f.今);
  if (dictionary !== null && !(Array.isArray(dictionary.entries) && dictionary.entries.every((e) => e && typeof e === 'object'))) {
    stop(5, `${files[0].パス} が、項目の配列 entries を持つ JSON でない`, '辞書のファイルを、entries の配列を持つ形に直してから、もう一度実行する');
  }
  const paths = commandPaths(folder, path.resolve(tools));
  return { change, folder: slash(folder), files, dictionary, config, settings, paths, hooks: hookState(settings, paths) };
}

export function nextAction({ change, dictionary, config, hooks }) {
  if (change.追加と変更.length) return '語の項目を決める';
  if (!change.削除.length && dictionary && config && hooks === 'あり') return '一覧だけを表示する';
  return '案を作る';
}

export function readProposal(temp, state) {
  return state.files.map((f) => ({ ...f, 一時のパス: slash(path.join(temp, PROPOSAL, f.案の名前)), 案: readJson(path.join(temp, PROPOSAL, f.案の名前)) }));
}
