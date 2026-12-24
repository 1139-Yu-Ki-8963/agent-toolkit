#!/usr/bin/env node
// 目的: 実行している環境(Windows、WSL、macOS、xdg-open がある画面のある Linux、画面か xdg-open のない環境)を見分けて、ユーザーがすることの表示(「━━ ここから、あなたがすること ━━」の枠)を作る。枠は、users.env とパスワードが書いてあるファイルを、ユーザーのパソコンで決まっているアプリで開くコマンドと、利用者ごとの「users.env の行 ↔ 見る行の番号」の表と、書いたパスワードを AI に読ませないための設定の案内を持つ。パスワードがリポジトリにない利用者は、管理者に確かめるように出す。
// 引数: "<一時フォルダのパス>" "<アプリのリポジトリのパス>" [--platform <windows|wsl|mac|linux-gui|none>](--platform がないときは、実行している環境から決める)
// 読むもの: <一時フォルダのパス>/利用者の一覧.json と 書いた結果.json、開くファイルがあるか(中身は開かない)。Linux では /proc/version(WSL かを見分けるため)と、環境変数 PATH のフォルダに xdg-open があるか。WSL では wslpath -w の出力。形のファイル references/利用者の一覧.schema.json、references/書いた結果.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(標準出力に表示を出す)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、一覧を読めない。一時フォルダの JSON が形に合わないか、形を確かめられないときも 2
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readShaped, stopOnShapeError } from './shape-guard.mjs';
import { LIST_FILE } from './check-users.mjs';
import { WRITTEN_FILE, linesOf } from './write-users-env.mjs';

// 書いたパスワードを AI に読ませないための、ユーザーの環境の設定の案内。パスワードを書く前に読めるように、枠の中に出す
const READ_GUARD = [
  '**書いたパスワードを AI に読ませないための設定**',
  '- 設定は、あなたの環境で行う。スキルは、この設定を書き換えない。',
  '- Claude Code の設定の読み取り禁止の行(permissions.deny の Read)は、ファイルを読むツールには効くが、Bash で動かす、ファイル名を書かない検索(例: grep -r で、フォルダの下をまとめて探す)と、スクリプトが自分でファイルを開く読み取りには効かない。',
  '- これらも止めるには、Claude Code のサンドボックスを有効にし、読み取り禁止の行と合わせて使う(Claude Code の公式の資料の、permissions と sandboxing の章)。',
];
export const PLATFORMS = ['windows', 'wsl', 'mac', 'linux-gui', 'none'];

// コマンドのファイルが、環境変数 PATH のフォルダのどれかにあるか
export const onPath = (name, dirs = process.env.PATH || '') => dirs.split(path.delimiter).some((d) => d !== '' && fs.existsSync(path.join(d, name)));

export function detectPlatform() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'mac';
  if (process.platform === 'linux') {
    let version = '';
    try { version = fs.readFileSync('/proc/version', 'utf8'); } catch { version = ''; }
    // WSL の /proc/version は、Microsoft か microsoft の語を持つ(版で大文字と小文字が違う)
    if (/microsoft/i.test(version) || process.env.WSL_DISTRO_NAME) return 'wsl';
    // xdg-open は、入っていない Linux があるので、PATH にあるときだけ使う
    if ((process.env.DISPLAY || process.env.WAYLAND_DISPLAY) && onPath('xdg-open')) return 'linux-gui';
  }
  return 'none';
}

// bash と zsh では "" の中の \\ が \ 1 つに変わるので、' で囲み、中の ' は '\'' にする
const single = (p) => `'${String(p).replace(/'/g, "'\\''")}'`;

// WSL のパスを Windows の形にする。wslpath が失敗したときは、パスをそのまま使う
const wslToWindows = (p) => { try { return execFileSync('wslpath', ['-w', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || p; } catch { return p; } };

// ファイルを、ユーザーのパソコンで決まっているアプリで開くコマンド。画面か xdg-open のない環境は null(パスだけを出す)。toWindows は WSL のパスを Windows の形にする関数
export function openCommand(platform, file, toWindows = wslToWindows) {
  // explorer は / で区切ったパスを開けないので、\ で区切る
  if (platform === 'windows') return `explorer "${String(file).replace(/\//g, '\\')}"`;
  // 変換の関数が失敗したとき(wslpath がないときなど)は、パスをそのまま使う
  if (platform === 'wsl') { let win = file; try { win = toWindows(file) || file; } catch { win = file; } return `explorer.exe ${single(win)}`; }
  if (platform === 'mac') return `open ${single(file)}`;
  if (platform === 'linux-gui') return `xdg-open ${single(file)}`;
  return null;
}

// 1 つのファイルの、開くコマンドの行(ファイルがないときは「見つからない」、画面か xdg-open のない環境はパスだけ)
function openLines(platform, label, file, toWindows) {
  if (!fs.existsSync(file)) return [`${label}: 見つからない(${file})`];
  const cmd = openCommand(platform, file, toWindows);
  return cmd ? [`${label}: ${file}`, '開くコマンド:', '```', cmd, '```'] : [`${label}: ${file}(画面か xdg-open のない環境なので、開くコマンドを出さない。このパスを、使っているエディタで開く)`];
}

export function placesText(list, written, repo, platform, toWindows) {
  const root = path.resolve(repo);
  const full = (rel) => path.join(root, rel);
  const usersEnv = written.usersEnv;
  const lineOf = new Map(written.passwordLines.map((p) => [p.name, p.line]));
  const envLine = (u) => (written.written && lineOf.has(u.name) ? String(lineOf.get(u.name)) : `E2E_USER_${u.name}_PASSWORD`);
  const withPw = list.users.filter((u) => u.password);
  const noPw = list.users.filter((u) => !u.password);
  const pwFiles = [...new Set(withPw.map((u) => u.password.path))];
  // users.env が既にあったときは、スキルが書いていないので、先に追加する行を枠の中に出す
  const add = written.written ? [] : ['users.env は前からあったので、スキルは書いていない。次の行のうち、users.env にない行を先に追加してから書く:', '```', ...list.users.flatMap((u) => linesOf(u)), '```'];
  const lines = ['━━ ここから、あなたがすること ━━', '', '1. users.env を開いて、利用者ごとの PASSWORD の行に、パスワードを書く。値に空白か # があるときは、値を \' で囲んでください。', ...openLines(platform, 'users.env', usersEnv, toWindows), ...add];
  if (platform === 'mac') lines.push('テキストエディットで書くときは、メニューの「編集」>「自動置換」>「スマート引用符」を切ってから書く(切らないと、引用符が別の字に変わる)。');
  if (withPw.length > 0) {
    lines.push('', '2. パスワードは、次のファイルの行にある。');
    // 同じ長いパスを表の行ごとに繰り返さないため、ファイルが 1 つのときは表の上に 1 回だけ出す
    if (pwFiles.length === 1) lines.push(...openLines(platform, 'パスワードが書いてあるファイル', full(pwFiles[0]), toWindows));
    else for (const f of pwFiles) lines.push(...openLines(platform, `パスワードが書いてあるファイル ${f}`, full(f), toWindows));
    lines.push('', '| 利用者 | users.env の行 | 見る行の番号 |', '|---|---|---|');
    for (const u of withPw) lines.push(`| ${u.name} | ${envLine(u)} | ${pwFiles.length === 1 ? u.password.line : `${u.password.path}:${u.password.line}`} |`);
  }
  if (noPw.length > 0) lines.push('', `${withPw.length > 0 ? 3 : 2}. 次の利用者のパスワードは、リポジトリにない。アプリの管理者に確かめてから書く: ${noPw.map((u) => `${u.name}(users.env の行 ${envLine(u)})`).join('、')}`);
  lines.push('', ...READ_GUARD, '', '━━━━━━━━━━━━━━━━━━━━');
  return lines.join('\n') + '\n';
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const p = args.indexOf('--platform');
  const platform = p >= 0 ? args[p + 1] : detectPlatform();
  const [tmp, repo, ...extra] = p >= 0 ? [...args.slice(0, p), ...args.slice(p + 2)] : args;
  if (!tmp || !repo || extra.length > 0 || !PLATFORMS.includes(platform)) {
    console.error(`理由: 引数が、node scripts/show-password-places.mjs "<一時フォルダのパス>" "<アプリのリポジトリのパス>" [--platform <${PLATFORMS.join('|')}>] の形でない。`);
    console.error('ユーザーが次にすること: 引数を直して、もう一度実行する。');
    process.exit(2);
  }
  const [list, written] = stopOnShapeError(() => [LIST_FILE, WRITTEN_FILE].map((f) => readShaped(path.join(tmp, f))));
  process.stdout.write(placesText(list, written, repo, platform));
}
