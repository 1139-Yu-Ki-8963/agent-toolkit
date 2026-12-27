#!/usr/bin/env node
// 目的: zip に入れるツールを、ツールごとに 1 つのファイルにまとめて、配るファイルの数を減らす。中身の処理は変えず、入口のパスと版も元のパッケージと同じにする。
// 使い方: node scripts/bundle-download-tools.mjs [--check]
//   --check: 書かずに、今の scripts/download-tools/ が、版の一覧から作ったものと違えば終了コード 1 で終わる
// ツールの版を上げるとき: scripts/download-tools-src/package.json の版を直し、そのフォルダで npm install --package-lock-only を実行してから、このスクリプトを実行する
// 読むもの: scripts/download-tools-src/ の package.json と package-lock.json。npm から、その版を一時フォルダに取得する
// 書くもの: scripts/download-tools/(全部を作り直す)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const HERE = import.meta.dirname;
const OUT = path.join(HERE, 'download-tools');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'download-tools-')));
const out = new Map();
try {
  for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(HERE, 'download-tools-src', f), path.join(tmp, f));
  execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: tmp, stdio: 'inherit' });
  const src = path.join(tmp, 'node_modules');
  const esbuild = createRequire(path.join(tmp, 'package.json'))('esbuild');
  const pack = (name) => JSON.parse(fs.readFileSync(path.join(src, name, 'package.json'), 'utf8'));
  // LICENSE のファイルがないパッケージは、README.md のライセンスの章を使う
  const license = (name) => {
    const file = fs.readdirSync(path.join(src, name)).find((f) => /^licen[sc]e/i.test(f));
    if (file) return fs.readFileSync(path.join(src, name, file), 'utf8').trim();
    const readme = fs.readFileSync(path.join(src, name, 'README.md'), 'utf8'); const at = readme.search(/^#+ *License/mi);
    if (at < 0) throw new Error(`${name} のライセンスの文が見つからない`);
    return readme.slice(at).trim();
  };
  // まとめた 1 ファイルと、そこに含まれるパッケージの名前を返す
  const bundle = (entry, format) => {
    const r = esbuild.buildSync({ ...entry, absWorkingDir: src, bundle: true, platform: 'node', target: 'node18', format, write: false, metafile: true, legalComments: 'inline', charset: 'utf8', logLevel: 'warning', outfile: 'out.js' });
    const inputs = Object.keys(r.metafile.inputs).filter((f) => f !== '<stdin>');
    return { body: Buffer.from(r.outputFiles[0].contents), inputs, names: [...new Set(inputs.map((f) => f.split('/')[0]))] };
  };
  const put = (name, main, names, dependencies) => {
    const { version, license: kind, type } = pack(name);
    const exportsOf = name === 'eslint-scope' ? { exports: { '.': { require: `./${main}` } } } : {};
    out.set(`${name}/package.json`, Buffer.from(`${JSON.stringify({ name, version, license: kind, ...(type ? { type } : {}), main, ...exportsOf, ...(dependencies ? { dependencies } : {}) }, null, 2)}\n`));
    out.set(`${name}/LICENSE`, Buffer.from(names.map((n) => `==== ${n} ${pack(n).version} ====\n${license(n)}\n`).join('\n')));
  };
  // ajv-formats と ajv-keywords は ajv のクラスを使うので、3 つを ajv の 1 ファイルにまとめる。別々にまとめると、クラスが 2 組できる
  const ajv = bundle({ stdin: { contents: "const Ajv = require('./ajv/dist/ajv.js');\nAjv.bundled = { formats: require('./ajv-formats/dist/index.js'), keywords: require('./ajv-keywords/dist/index.js') };\nmodule.exports = Ajv;\n", resolveDir: src, loader: 'js' } }, 'cjs');
  out.set('ajv/dist/ajv.js', ajv.body);
  put('ajv', 'dist/ajv.js', ajv.names.filter((n) => !/^ajv-/.test(n)).sort());
  for (const [name, key] of [['ajv-formats', 'formats'], ['ajv-keywords', 'keywords']]) {
    out.set(`${name}/dist/index.js`, Buffer.from(`'use strict';\n// 中身は、ajv/dist/ajv.js にまとめてある\nmodule.exports = require('../../ajv/dist/ajv.js').bundled.${key};\n`));
    put(name, 'dist/index.js', [name], { ajv: pack('ajv').version });
  }
  for (const [name, main, format] of [
    ['acorn', 'dist/acorn.js', 'cjs'], ['eslint-scope', 'dist/eslint-scope.cjs', 'cjs'], ['eta', 'dist/index.cjs', 'cjs'],
    ['minisearch', 'dist/cjs/index.cjs', 'cjs'], ['pixelmatch', 'index.js', 'esm'], ['pngjs', 'lib/png.js', 'cjs'],
  ]) {
    const b = bundle({ entryPoints: [`./${name}/${main}`] }, format);
    // 元から 1 ファイルのツールは、そのまま写す
    out.set(`${name}/${main}`, b.inputs.length === 1 ? fs.readFileSync(path.join(src, name, main)) : b.body);
    put(name, main, b.names.sort((x, y) => (x === name ? -1 : y === name ? 1 : x < y ? -1 : 1)));
  }
  // ブラウザの画面に埋め込むときに読むファイル
  out.set('minisearch/dist/umd/index.js', fs.readFileSync(path.join(src, 'minisearch/dist/umd/index.js')));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

const now = fs.existsSync(OUT) ? fs.readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(OUT, path.join(e.parentPath, e.name)).split(path.sep).join('/')) : [];
if (process.argv.includes('--check')) {
  const diff = [...new Set([...now, ...out.keys()])].filter((f) => !out.has(f) || !now.includes(f) || !fs.readFileSync(path.join(OUT, f)).equals(out.get(f)));
  if (diff.length) { console.error(`scripts/download-tools/ が、版の一覧から作ったものと違う: ${diff.join('、')}\n直し方: node scripts/bundle-download-tools.mjs を実行する`); process.exit(1); }
  console.log(`違いはない(${out.size} ファイル)`);
} else {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const [rel, body] of out) { fs.mkdirSync(path.dirname(path.join(OUT, rel)), { recursive: true }); fs.writeFileSync(path.join(OUT, rel), body); }
  console.log(`scripts/download-tools/ に ${out.size} ファイルを書いた`);
}
