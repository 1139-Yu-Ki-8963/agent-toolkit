#!/usr/bin/env node
// 枠のデータの JSON を確かめ、スキルの構成の図(マインドマップ)の HTML を 1 つ書く。
// 使い方: node render-mindmap.js <枠のデータの JSON のパス> <対象のスキルのフォルダ> <書く HTML のパス>
const fs = require("fs");
const path = require("path");

const BRANCHES = ["一言で", "入力", "出力", "フロー", "リファレンス", "スクリプト"];
const OTHER = "ほかのファイル";
const TYPES = ["skill", "branch", "phase", "example", "file", "none", ""];

function listFiles(dir, base) {
  if (!fs.existsSync(dir)) return null;
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const rel = base ? base + "/" + e.name : e.name;
    if (e.isDirectory()) out.push(...listFiles(path.join(dir, e.name), rel));
    else out.push(rel);
  }
  return out;
}

function nodePaths(node, prefix, out) {
  const p = prefix + node.n;
  out.add(p);
  const next = node.n.endsWith("/") ? p : prefix;
  for (const k of node.k) nodePaths(k, next, out);
  return out;
}

function checkShape(node, where, errors) {
  if (typeof node !== "object" || node === null || typeof node.n !== "string" || node.n === "") {
    errors.push(where + ": 枠が名前 n を持たない");
    return;
  }
  if (!Array.isArray(node.k)) errors.push(where + " の「" + node.n + "」: 子 k が配列でない");
  if (node.t !== undefined && !TYPES.includes(node.t)) errors.push(where + " の「" + node.n + "」: 種類 t が決まった値でない");
  for (const [i, k] of (node.k || []).entries()) checkShape(k, where + "." + i, errors);
}

function checkFolder(branch, files, label, skip, errors) {
  const want = (files || []).filter((f) => f !== skip);
  if (want.length === 0) {
    if (branch.k.length !== 1 || branch.k[0].n !== "なし") errors.push(label + " の枝: ファイルがないので、子は「なし」の枠 1 つだけとする");
    return;
  }
  const have = new Set();
  for (const k of branch.k) nodePaths(k, "", have);
  for (const f of want) if (!have.has(f)) errors.push(label + " の枝: ファイル " + f + " の枠がない");
}

function check(data, skillDir) {
  const errors = [];
  if (!data || typeof data.title !== "string" || !data.root) return ["JSON が title と root を持たない"];
  checkShape(data.root, "root", errors);
  if (errors.length) return errors;
  const names = data.root.k.map((k) => k.n);
  const others = otherFiles(skillDir);
  const want = others.length ? BRANCHES.concat([OTHER]) : BRANCHES;
  if (names.join("|") !== want.join("|")) errors.push("根の枝が「" + want.join("、") + "」の順でない(今は「" + names.join("、") + "」)");
  if (errors.length) return errors;
  const b = Object.fromEntries(data.root.k.map((k) => [k.n, k]));
  if (!b["一言で"].k.some((k) => k.n === "何をするか" && k.k.length > 0)) errors.push("一言で の枝: 「何をするか」の枠が、文の中の語の子の枠を持たない");
  checkFolder(b["リファレンス"], listFiles(path.join(skillDir, "references"), ""), "リファレンス", "スキルの構成.html", errors);
  checkFolder(b["スクリプト"], listFiles(path.join(skillDir, "scripts"), ""), "スクリプト", null, errors);
  if (others.length) checkFolder(b[OTHER], others, OTHER, null, errors);
  return errors;
}

function otherFiles(skillDir) {
  const all = listFiles(skillDir, "") || [];
  return all.filter((f) => f !== "SKILL.md" && !f.startsWith("references/") && !f.startsWith("scripts/"));
}

const CSS = 'html,body{height:100%}body{margin:0;display:flex;flex-direction:column;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;font-size:14px;color:#1f1e1d;background:#fff}#bar{display:flex;gap:8px;padding:8px 12px;border-bottom:1px solid #e5e2da;align-items:center;flex-wrap:wrap}#bar button{font:inherit;font-size:13px;padding:4px 10px;border:1px solid #c9c5bb;border-radius:6px;background:#faf9f5;cursor:pointer}#bar span{font-size:12px;color:#6b6a65}#wrap{flex:1;overflow:auto;cursor:grab}#wrap.drag{cursor:grabbing;user-select:none}#map{padding:24px 24px 40px;display:inline-block;width:max-content}.row{display:flex;align-items:center}.kids{display:flex;flex-direction:column;margin-left:28px}.kids>.row{position:relative;padding:4px 0 4px 20px}.kids>.row:before{content:"";position:absolute;left:0;top:50%;width:20px;border-top:1.5px solid #b8b4aa}.kids>.row:after{content:"";position:absolute;left:0;top:0;bottom:0;border-left:1.5px solid #b8b4aa}.kids>.row:first-child:after{top:50%}.kids>.row:last-child:after{bottom:50%}.kids>.row:only-child:after{display:none}.n{border:1px solid #c9c5bb;border-radius:8px;padding:6px 10px;background:#fff;max-width:360px;line-height:1.45}.n.has{cursor:pointer}.n.has:hover{border-color:#6b6a65}.n .c{display:inline-block;width:16px;color:#8a867c;font-size:12px}.n .s{display:block;font-size:12px;color:#55544f;margin-top:2px;font-weight:400}.n .e{display:block;font-size:11px;color:#22548f;margin-top:3px;font-weight:400}.t-skill{background:#1f1e1d;color:#fff;border-color:#1f1e1d;font-weight:600}.t-skill .s,.t-skill .c{color:#d8d5cc}.t-skill .e{color:#a9c6ec}.t-branch{background:#e6f4ea;border-color:#8cc29b;font-weight:600}.t-phase{background:#e8f0fb;border-color:#9fbbe0}.t-example{background:#fff4c2;border-color:#e0c45c}.t-file{background:#f4f2ec;font-family:ui-monospace,Menlo,monospace;font-size:13px}.t-none{color:#8a867c;border-style:dashed}.k{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 3px 0 8px;vertical-align:-1px;border:1px solid #b8b4aa}';

const LEGEND = '枠をクリックで広げる。ドラッグで動かす。色: <i class="k" style="background:#1f1e1d"></i>skill<i class="k" style="background:#e6f4ea"></i>枝<i class="k" style="background:#e8f0fb"></i>Phase<i class="k" style="background:#f4f2ec"></i>ファイル<i class="k" style="background:#fff4c2"></i>具体例<i class="k"></i>そのほか。青い字は根拠。';

const JS = 'var open={};function key(p){return p.join(".")}function build(nd,p,d){var r=document.createElement("div");r.className="row";var b=document.createElement("div");b.className="n t-"+(d==0?"skill":nd.t||"");var c=document.createElement("span");c.className="c";if(nd.k.length){b.className+=" has";c.textContent=open[key(p)]?"\\u25be":"\\u25b8"}b.appendChild(c);b.appendChild(document.createTextNode(nd.n));if(nd.s){var s=document.createElement("span");s.className="s";s.textContent=nd.s;b.appendChild(s)}if(nd.e){var e=document.createElement("span");e.className="e";e.textContent="根拠: "+nd.e;b.appendChild(e)}r.appendChild(b);if(nd.k.length){b.addEventListener("click",function(ev){ev.stopPropagation();open[key(p)]=!open[key(p)];draw()});if(open[key(p)]){var k=document.createElement("div");k.className="kids";nd.k.forEach(function(ch,i){k.appendChild(build(ch,p.concat(i),d+1))});r.appendChild(k)}}return r}function draw(){var m=document.getElementById("map");m.textContent="";m.appendChild(build(D,[0],0))}function walk(nd,p,f){f(p,nd);nd.k.forEach(function(ch,i){walk(ch,p.concat(i),f)})}function reset(){open={};open["0"]=true}document.getElementById("ex").addEventListener("click",function(){walk(D,[0],function(p,n){if(n.k.length)open[key(p)]=true});draw()});document.getElementById("co").addEventListener("click",function(){reset();draw()});var w=document.getElementById("wrap"),dr=null;w.addEventListener("mousedown",function(e){if(e.target.closest(".n"))return;dr={x:e.clientX,y:e.clientY,l:w.scrollLeft,t:w.scrollTop};w.classList.add("drag")});window.addEventListener("mousemove",function(e){if(!dr)return;w.scrollLeft=dr.l-(e.clientX-dr.x);w.scrollTop=dr.t-(e.clientY-dr.y)});window.addEventListener("mouseup",function(){dr=null;w.classList.remove("drag")});reset();draw();';

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function render(data) {
  const json = JSON.stringify(data.root).replace(/</g, "\\u003c");
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(data.title) + "</title>\n<style>" + CSS + '</style></head><body>\n<div id="bar"><button type="button" id="ex">すべて広げる</button><button type="button" id="co">最初に戻す</button><span>' + LEGEND + '</span></div>\n<div id="wrap"><div id="map"></div></div>\n<script>\nvar D=' + json + ";\n" + JS + "\n</script>\n</body></html>\n";
}

function main(argv) {
  if (argv.length !== 3) {
    process.stderr.write("使い方: node render-mindmap.js <枠のデータの JSON のパス> <対象のスキルのフォルダ> <書く HTML のパス>\n");
    return 2;
  }
  const [dataPath, skillDir, outPath] = argv;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  } catch (e) {
    process.stderr.write("JSON を読めない: " + e.message + "\n");
    return 2;
  }
  const errors = check(data, skillDir);
  if (errors.length) {
    process.stderr.write(errors.map((x) => "NG " + x).join("\n") + "\n");
    return 1;
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, render(data));
  process.stdout.write("OK " + outPath + "\n");
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { check, render, main };
