(function (g) {
  'use strict';
  var KIND_LABEL = { md: 'ファイル md', json: 'ファイル JSON', folder: 'フォルダ', chat: 'チャット', text: 'ファイル', html: 'ファイル' };
  var KIND_ICON = { md: 'M', json: '{}', folder: '▸', chat: '●', text: '≡', html: '<>' };
  var TOGGLE = { md: 1, json: 1, folder: 1 };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function detect(text) {
    var t = String(text == null ? '' : text);
    var s = t.trim();
    if (s.charAt(0) === '{' || s.charAt(0) === '[') {
      try { JSON.parse(s); return 'json'; } catch (e) { /* JSON ではない */ }
    }
    if (/^.*(├──|└──)/m.test(t)) return 'folder';
    if (/^#{1,6}\s/m.test(t) || /^\s*\|?\s*:?-{3,}:?\s*\|/m.test(t)) return 'md';
    return 'text';
  }

  // ---- md ----
  function inline(raw) {
    var s = esc(raw);
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) { return '<code>' + codes[+i] + '</code>'; });
    return s;
  }

  function splitRow(line) {
    var t = line.trim();
    if (t.charAt(0) === '|') t = t.slice(1);
    if (t.charAt(t.length - 1) === '|' && t.charAt(t.length - 2) !== '\\') t = t.slice(0, -1);
    return t.split(/(?<!\\)\|/).map(function (c) { return c.trim().replace(/\\\|/g, '|'); });
  }
  function isSep(line) { return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line) && line.indexOf('-') >= 0; }

  function mdToHtml(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;
    if (lines[0] && lines[0].trim() === '---') {
      var j = 1;
      while (j < lines.length && lines[j].trim() !== '---') j++;
      if (j < lines.length) {
        var rows = [];
        for (var k = 1; k < j; k++) {
          var m = /^([^:\s][^:]*):\s*(.*)$/.exec(lines[k]);
          if (m) rows.push('<tr><th>' + inline(m[1]) + '</th><td>' + inline(m[2]) + '</td></tr>');
        }
        out.push('<table class="sv-front"><tbody>' + rows.join('') + '</tbody></table>');
        i = j + 1;
      }
    }
    var para = [];
    function flush() {
      if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; }
    }
    var stack = [];
    function closeLists(to) {
      while (stack.length > to) out.push('</li></' + stack.pop().tag + '>');
    }
    for (; i < lines.length; i++) {
      var line = lines[i];
      var fence = /^\s*```/.exec(line);
      if (fence) {
        flush(); closeLists(0);
        var buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i++; }
        out.push('<pre class="sv-code"><code>' + esc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (/^\s*$/.test(line)) { flush(); closeLists(0); continue; }
      var h = /^(#{1,4})\s+(.*)$/.exec(line);
      if (h) { flush(); closeLists(0); out.push('<h' + h[1].length + '>' + inline(h[2]) + '</h' + h[1].length + '>'); continue; }
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); closeLists(0); out.push('<hr>'); continue; }
      if (line.trim().charAt(0) === '|' && i + 1 < lines.length && isSep(lines[i + 1])) {
        flush(); closeLists(0);
        var head = splitRow(line);
        var body = [];
        i += 2;
        while (i < lines.length && lines[i].trim().charAt(0) === '|') { body.push(splitRow(lines[i])); i++; }
        i--;
        out.push('<div class="sv-tablewrap"><table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          body.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
        continue;
      }
      var li = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line);
      if (li) {
        flush();
        var indent = li[1].replace(/\t/g, '    ').length;
        var tag = /\d/.test(li[2]) ? 'ol' : 'ul';
        while (stack.length && stack[stack.length - 1].indent > indent) out.push('</li></' + stack.pop().tag + '>');
        if (stack.length && stack[stack.length - 1].indent === indent && stack[stack.length - 1].tag !== tag) {
          out.push('</li></' + stack.pop().tag + '>');
        }
        if (stack.length && stack[stack.length - 1].indent === indent) {
          out.push('</li><li>');
        } else {
          stack.push({ indent: indent, tag: tag });
          out.push('<' + tag + '><li>');
        }
        out.push(inline(li[3]));
        continue;
      }
      closeLists(0);
      para.push(line.trim());
    }
    flush(); closeLists(0);
    return out.join('');
  }

  // ---- json ----
  function isScalar(v) { return v === null || typeof v !== 'object'; }
  function cell(v) {
    if (v === null || v === undefined) return '<span class="sv-none">なし</span>';
    if (typeof v === 'object') return '<code>' + esc(JSON.stringify(v)) + '</code>';
    return esc(v);
  }
  function jsonValue(v, level) {
    if (isScalar(v)) return '<div class="sv-kv"><span class="sv-v">' + cell(v) + '</span></div>';
    if (Array.isArray(v)) {
      if (v.length && v.every(function (x) { return x && typeof x === 'object' && !Array.isArray(x); })) {
        var cols = [];
        v.forEach(function (o) { Object.keys(o).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); }); });
        return '<div class="sv-tablewrap sv-jtable"><table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          v.map(function (o) { return '<tr>' + cols.map(function (c) { return '<td>' + (Object.prototype.hasOwnProperty.call(o, c) ? cell(o[c]) : '<span class="sv-none">なし</span>') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
      }
      if (v.every(isScalar)) {
        return '<div class="sv-chips">' + v.map(function (x) { return '<span class="sv-chip">' + cell(x) + '</span>'; }).join('') + '</div>';
      }
      return '<pre class="sv-code"><code>' + esc(JSON.stringify(v, null, 2)) + '</code></pre>';
    }
    if (level >= 4) return '<pre class="sv-code"><code>' + esc(JSON.stringify(v, null, 2)) + '</code></pre>';
    return jsonObject(v, level);
  }
  function headCount(v) {
    return Array.isArray(v) ? '<span class="sv-count">' + v.length + ' 件</span>' : '';
  }
  function jsonObject(o, level) {
    var keys = Object.keys(o);
    var scalars = keys.filter(function (k) { return isScalar(o[k]); });
    var html = '';
    if (scalars.length) {
      html += '<div class="sv-jcard sv-l' + level + '"><div class="sv-kvs">' + scalars.map(function (k) {
        return '<div class="sv-kv"><span class="sv-k">' + esc(k) + '</span><span class="sv-v">' + cell(o[k]) + '</span></div>';
      }).join('') + '</div></div>';
    }
    keys.forEach(function (k) {
      if (isScalar(o[k])) return;
      var nextLevel = Array.isArray(o[k]) ? level : level + 1;
      html += '<div class="sv-jcard sv-l' + level + '"><div class="sv-jhead"><span class="sv-k">' + esc(k) + '</span>' + headCount(o[k]) + '</div>' + jsonValue(o[k], nextLevel) + '</div>';
    });
    return html;
  }
  function jsonToHtml(text) {
    var v;
    try { v = JSON.parse(text); } catch (e) { return '<pre class="sv-code"><code>' + esc(text) + '</code></pre>'; }
    if (isScalar(v)) return '<div class="sv-jcard sv-l1">' + jsonValue(v, 1) + '</div>';
    if (Array.isArray(v)) return '<div class="sv-jcard sv-l1"><div class="sv-jhead"><span class="sv-k">(最上位)</span>' + headCount(v) + '</div>' + jsonValue(v, 1) + '</div>';
    return jsonObject(v, 1);
  }

  // ---- folder ----
  function folderParse(text) {
    var items = [];
    String(text).replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      if (!line.trim()) return;
      var prefix = /^[│├└─\s ]*/.exec(line)[0];
      var name = line.slice(prefix.length).trim();
      if (!name) return;
      items.push({ depth: Math.floor(prefix.length / 4), name: name, dir: /\/$/.test(name), secret: /\.env$/.test(name) });
    });
    return items;
  }
  function folderToHtml(text) {
    var items = folderParse(text);
    return '<ul class="sv-tree">' + items.map(function (it) {
      return '<li class="sv-node" style="padding-left:calc(var(--so-space-xl, 20px) * ' + it.depth + ')"><span class="sv-ico ' + (it.dir ? 'sv-dir' : 'sv-file') + '">' + (it.dir ? '▸' : '·') + '</span><span class="sv-name">' + esc(it.name) + '</span>' +
        (it.secret ? '<span class="sv-secret">秘密の値</span>' : '') + '</li>';
    }).join('') + '</ul>';
  }
  function folderCounts(text) {
    var items = folderParse(text);
    var d = items.filter(function (x) { return x.dir; }).length;
    return { dirs: d, files: items.length - d };
  }

  // ---- text ----
  function textToHtml(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    return '<div class="sv-lines">' + lines.map(function (l, i) {
      return '<div class="sv-line"><span class="sv-ln">' + (i + 1) + '</span><span class="sv-lt">' + esc(l) + '</span></div>';
    }).join('') + '</div>';
  }

  function bar(kind, name, note, extra, toggle) {
    return '<div class="sv-bar"><span class="sv-kicon">' + esc(KIND_ICON[kind]) + '</span>' +
      '<span class="sv-fname">' + esc(name || '') + '</span>' +
      '<span class="sv-tag">' + esc(KIND_LABEL[kind]) + '</span>' +
      (extra ? '<span class="sv-extra">' + esc(extra) + '</span>' : '') +
      (note ? '<span class="sv-note">' + esc(note) + '</span>' : '') +
      (toggle ? '<span class="sv-toggle"><button type="button" data-sv="view" aria-pressed="true">整えた表示</button><button type="button" data-sv="raw" aria-pressed="false">元の文字</button></span>' : '') +
      '</div>';
  }

  function toHtml(data) {
    data = data || {};
    var text = data.text == null ? '' : String(data.text);
    var kind = data.kind || detect(text);
    if (!KIND_LABEL[kind]) kind = detect(text);
    var extra = '';
    var body;
    if (kind === 'html') {
      body = '<iframe class="sv-frame" sandbox="allow-scripts" srcdoc="' + esc(text) + '"></iframe>';
    } else if (kind === 'chat') {
      body = '<div class="sv-chat"><div class="sv-msg"><span class="sv-ai">AI</span><div class="sv-bubble sv-doc">' + mdToHtml(text) + '</div></div></div>';
    } else if (kind === 'text') {
      extra = 'md、JSON、フォルダの木のどれでもないので、文字のまま出します';
      body = '<div class="sv-body">' + textToHtml(text) + '</div>';
    } else {
      var view = kind === 'md' ? '<div class="sv-doc">' + mdToHtml(text) + '</div>' : kind === 'json' ? jsonToHtml(text) : folderToHtml(text);
      if (kind === 'folder') { var c = folderCounts(text); extra = 'フォルダ ' + c.dirs + '、ファイル ' + c.files; }
      body = '<div class="sv-body"><div class="sv-pane" data-pane="view">' + view + '</div><div class="sv-pane" data-pane="raw" hidden><pre class="sv-raw">' + esc(text) + '</pre></div></div>';
    }
    return '<div class="sv-root sv-k-' + kind + '">' + bar(kind, data.name, data.note, extra, !!TOGGLE[kind]) + body + '</div>';
  }

  function render(el, data) {
    el.innerHTML = toHtml(data);
    var root = el.querySelector('.sv-root');
    if (!root) return;
    var buttons = root.querySelectorAll('.sv-toggle button');
    Array.prototype.forEach.call(buttons, function (b) {
      b.addEventListener('click', function () {
        var want = b.getAttribute('data-sv');
        Array.prototype.forEach.call(buttons, function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        Array.prototype.forEach.call(root.querySelectorAll('.sv-pane'), function (p) {
          if (p.getAttribute('data-pane') === want) p.removeAttribute('hidden'); else p.setAttribute('hidden', '');
        });
      });
    });
  }

  g.SampleViewer = { detect: detect, toHtml: toHtml, render: render };
})(typeof window !== 'undefined' ? window : this);
