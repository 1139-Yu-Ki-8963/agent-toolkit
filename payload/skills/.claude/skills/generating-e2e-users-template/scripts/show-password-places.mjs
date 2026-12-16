#!/usr/bin/env node
// 目的: 実行している環境(Windows、WSL、macOS、画面のある Linux、画面のない環境)を見分けて、使う人がすることの表示(「━━ ここから、あなたがすること ━━」の枠)を作る。枠は、users.env とパスワードが書いてあるファイルを、使う人のパソコンで決まっているアプリで開くコマンドと、利用者ごとの「users.env の行 ↔ 見る行の番号」の表を持つ。パスワードがリポジトリにない利用者は、管理者に確かめるように出す。
// 引数: "<一時フォルダのパス>" "<アプリのリポジトリのパス>" [--platform <windows|wsl|mac|linux-gui|none>](--platform がないときは、実行している環境から決める)
// 読むもの: <一時フォルダのパス>/利用者の一覧.json と 書いた結果.json、開くファイルがあるか(中身は開かない)。WSL では wslpath -w の出力
// 書くもの: なし(標準出力に表示を出す)
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、一覧を読めない
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { LIST_FILE } from './check-users.mjs';
import { WRITTEN_FILE, linesOf } from './write-users-env.mjs';

export const PLATFORMS = ['windows', 'wsl', 'mac', 'linux-gui', 'none'];

export function detectPlatform() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'mac';
  if (process.platform === 'linux') {
    let version = '';
    try { version = fs.readFileSync('/proc/version', 'utf8'); } catch { version = ''; }
    if (/microsoft/i.test(version) || process.env.WSL_DISTRO_NAME) return 'wsl';
    if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) return 'linux-gui';
  }
  return 'none';
}

// bash と zsh では "" の中の \\ が \ 1 つに変わるので、' で囲み、中の ' は '\'' にする
const single = (p) => `'${String(p).replace(/'/g, "'\\''")}'`;

// ファイルを、使う人のパソコンで決まっているアプリで開くコマンド。画面のない環境は null(パスだけを出す)。toWindows は WSL のパスを Windows の形にする関数
// WSL のパスを Windows の形にする。wslpath が失敗したときは、パスをそのまま使う
const wslToWindows = (p) => { try { return execFileSync('wslpath', ['-w', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || p; } catch { return p; } };

export function openCommand(platform, file, toWindows = wslToWindows) {
  // explorer は / で区切ったパスを開けないので、\ で区切る
  if (platform === 'windows') return `explorer "${String(file).replace(/\//g, '\\')}"`;
  // 変換の関数が失敗したとき(wslpath がないときなど)は、パスをそのまま使う
  if (platform === 'wsl') { let win = file; try { win = toWindows(file) || file; } catch { win = file; } return `explorer.exe ${single(win)}`; }
  if (platform === 'mac') return `open ${single(file)}`;
  if (platform === 'linux-gui') return `xdg-open ${single(file)}`;
  return null;
}

// 1 つのファイルの、開くコマンドの行(ファイルがないときは「見つからない」、画面のない環境はパスだけ)
function openLines(platform, label, file, toWindows) {
  if (!fs.existsSync(file)) return [`${label}: 見つからない(${file})`];
  const cmd = openCommand(platform, file, toWindows);
  return cmd ? [`${label}: ${file}`, '開くコマンド:', '```', cmd, '```'] : [`${label}: ${file}(画面のない環境なので、開くコマンドを出さない。このパスを、使っているエディタで開く)`];
}

export function placesText(list, written, repo, platform, toWindows) {
  const root = path.resolve(repo);
  const full = (rel) => path.join(root, rel);
  const usersEnv = written.usersEnv;
  const envLine = (u) => (written.written && written.passwordLines[u.name] ? String(written.passwordLines[u.name]) : `E2E_USER_${u.name}_PASSWORD`);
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
  lines.push('', '━━━━━━━━━━━━━━━━━━━━');
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const p = args.indexOf('--platform');
  const platform = p >= 0 ? args[p + 1] : detectPlatform();
  const [tmp, repo, ...extra] = p >= 0 ? [...args.slice(0, p), ...args.slice(p + 2)] : args;
  if (!tmp || !repo || extra.length > 0 || !PLATFORMS.includes(platform)) {
    console.error(`理由: 引数が、node scripts/show-password-places.mjs "<一時フォルダのパス>" "<アプリのリポジトリのパス>" [--platform <${PLATFORMS.join('|')}>] の形でない。`);
    console.error('ユーザーが次にすること: 引数を直して、もう一度実行する。');
    process.exit(2);
  }
  let list;
  let written;
  try {
    list = JSON.parse(fs.readFileSync(path.join(tmp, LIST_FILE), 'utf8'));
    written = JSON.parse(fs.readFileSync(path.join(tmp, WRITTEN_FILE), 'utf8'));
  } catch (e) {
    console.error(`理由: ${tmp} の利用者の一覧か書いた結果を読めない(${e.code || e.name})。`);
    console.error('ユーザーが次にすること: step 3-6 と 5-1 を通ったかを確かめてから、もう一度実行する。');
    process.exit(2);
  }
  process.stdout.write(placesText(list, written, repo, platform));
}
