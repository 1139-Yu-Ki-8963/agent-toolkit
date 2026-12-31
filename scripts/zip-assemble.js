// 目的: 選んだセットの部品の zip を、1 つの zip に組み立てる。一覧とダウンロードのページの中に、このまま入れる。テストは、Node.js で読む。
// 部品の zip は、build-downloads.mjs が payload/downloads/parts/ に 1 つずつ置く。どのセットの部品も、同じ版から作ってある。
var ZIP_ASSEMBLE = (function () {
  // zip の終わりの目録から、入っているファイルの名前、目録の行、圧縮したままの中身を取り出す
  function entries(bytes) {
    var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.length - 22, list = [];
    if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error("zip の形が違う");
    for (var n = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true); n > 0; n--) {
      var size = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), rest = v.getUint16(at + 30, true) + v.getUint16(at + 32, true), from = v.getUint32(at + 42, true);
      var body = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
      list.push({ name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen)), head: bytes.slice(at, at + 46), crc: v.getUint32(at + 16, true), length: v.getUint32(at + 24, true), body: bytes.subarray(body, body + size) });
      at += 46 + nameLen + rest;
    }
    return list;
  }
  // items は [{ bytes, at }]。at は、部品の中身を置くフォルダ。同じ道のファイルは 1 つだけ入れ、中身が違うときは止める
  function join(items) {
    var seen = new Map(), out = [], dir = [], offset = 0, dirSize = 0;
    items.forEach(function (it) {
      entries(it.bytes).forEach(function (e) {
        var name = it.at + e.name, had = seen.get(name);
        if (had) { if (had.crc !== e.crc || had.length !== e.length) throw new Error("同じ場所に、中身の違うファイルがある: " + name); return; }
        seen.set(name, e);
      });
    });
    Array.from(seen.keys()).sort().forEach(function (name) {
      var e = seen.get(name), raw = new TextEncoder().encode(name), local = new Uint8Array(30), head = e.head.slice(), lv = new DataView(local.buffer), hv = new DataView(head.buffer);
      lv.setUint32(0, 0x04034b50, true); local.set(head.subarray(6, 28), 4); lv.setUint16(26, raw.length, true);
      hv.setUint16(28, raw.length, true); hv.setUint16(30, 0, true); hv.setUint16(32, 0, true); hv.setUint32(42, offset, true);
      out.push(local, raw, e.body); dir.push(head, raw);
      offset += 30 + raw.length + e.body.length; dirSize += 46 + raw.length;
    });
    var end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, seen.size, true); ev.setUint16(10, seen.size, true); ev.setUint32(12, dirSize, true); ev.setUint32(16, offset, true);
    return out.concat(dir, [end]);
  }
  // セットを合わせる。sets は [{ zip, parts: [[部品, 置く場所, 種類]] }]。種類は、スキル、一式、規約のどれか。同じ部品を同じ場所に置くのは 1 回だけにする
  // zip の名前は、1 つのセットならそのセットの名前、2 つ以上なら、部品の組から決まる名前にする
  function plan(sets, kinds) {
    var seen = {}, parts = [];
    sets.forEach(function (s) { s.parts.forEach(function (p) { var k = p[0] + " " + p[1]; if (kinds.indexOf(p[2]) >= 0 && !seen[k]) { seen[k] = 1; parts.push(p); } }); });
    var h = 0x811c9dc5, key = parts.map(function (p) { return p[0] + " " + p[1]; }).sort().join("\n");
    for (var i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
    var has = kinds.filter(function (k) { return parts.some(function (p) { return p[2] === k; }); });
    return { parts: parts, has: has, name: sets.length === 1 ? sets[0].zip : "agent-toolkit-" + ("0000000" + h.toString(16)).slice(-8) };
  }
  // 部品を読み、1 つの zip にして返す。base は部品のフォルダ、versions は部品の表(値の 2 つ目が版)。展開したときの一番上のフォルダは、zip の名前にする
  function fetchZip(p, base, versions) {
    return Promise.all(p.parts.map(function (x) {
      return fetch(base + encodeURIComponent(x[0]) + ".zip?v=" + versions[x[0]][1]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(function (b) { return { bytes: new Uint8Array(b), at: p.name + "/" + x[1] }; });
    })).then(function (items) { return new Blob(join(items), { type: "application/zip" }); });
  }
  function save(blob, file) {
    var a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  // 展開と置き場への写しを 1 行にする。Safari は、保存した zip を自動で展開して zip を消すので、zip があれば展開してから写す
  function command(name, has, win) {
    var WHERE = { スキル: [".claude/skills/agent-toolkit", "agent-toolkit"], 規約: [".claude/rules", "rules"], 一式: ["skill-factory", "skill-factory"] };
    var tool = has.indexOf("一式") >= 0;
    if (win) return 'cd "$HOME\\Downloads"; Expand-Archive -Force ' + name + ".zip ." + has.map(function (k) { var to = '"$HOME\\' + WHERE[k][0].replace(/\//g, "\\"); return "; mkdir -Force " + to + '" | Out-Null; Copy-Item -Recurse -Force ' + name + "\\" + WHERE[k][1] + "\\* " + to + '\\"'; }).join("") + (tool ? '; node "$HOME\\skill-factory\\shared-scripts\\install-tools\\install-tools.mjs"' : "");
    return "cd ~/Downloads && if [ -f " + name + ".zip ]; then unzip -oq " + name + ".zip; fi" + has.map(function (k) { return " && mkdir -p ~/" + WHERE[k][0] + " && cp -R " + name + "/" + WHERE[k][1] + "/. ~/" + WHERE[k][0] + "/"; }).join("") + (tool ? " && node ~/skill-factory/shared-scripts/install-tools/install-tools.mjs" : "");
  }
  return { entries: entries, join: join, plan: plan, fetchZip: fetchZip, save: save, command: command };
})();
if (typeof module !== "undefined") module.exports = ZIP_ASSEMBLE;
