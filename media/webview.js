(function () {
  'use strict';

  const vscode = acquireVsCodeApi();
  let activeLineNumber = -1;
  let lineIndex = {};

  window.addEventListener('message', function (event) {
    var msg = event.data;
    if (msg.type === 'index') { buildList(msg.records); }
    if (msg.type === 'update') { updateDetail(msg.record, msg.lineNumber); }
  });

  vscode.postMessage({ type: 'ready' });

  // ---- Record list ----

  function buildList(records) {
    lineIndex = {};
    var list = document.getElementById('recordList');
    list.innerHTML = '';

    records.forEach(function (rec, i) {
      lineIndex[rec.lineNumber] = i;

      var div = document.createElement('div');
      div.className = 'record-item' + (rec.lineNumber === activeLineNumber ? ' active' : '');
      div.dataset.line = rec.lineNumber;

      var num = document.createElement('span');
      num.className = 'rec-num';
      num.textContent = '#' + (i + 1);

      var label = document.createElement('span');
      label.className = 'rec-label';
      label.textContent = rec.summary;

      div.appendChild(num);
      div.appendChild(label);
      div.addEventListener('click', function () {
        vscode.postMessage({ type: 'jumpTo', lineNumber: rec.lineNumber });
      });
      list.appendChild(div);
    });
  }

  function setActiveListItem(lineNumber) {
    activeLineNumber = lineNumber;
    var prev = document.querySelector('.record-item.active');
    if (prev) { prev.classList.remove('active'); }

    var idx = lineIndex[lineNumber];
    if (idx == null) { return; }
    var items = document.querySelectorAll('.record-item');
    var item = items[idx];
    if (item) {
      item.classList.add('active');
      item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // ---- Detail pane ----

  function updateDetail(record, lineNumber) {
    setActiveListItem(lineNumber);
    var pane = document.getElementById('detailPane');

    if (record === null || record === undefined) {
      pane.innerHTML = '<div class="error-msg">No valid JSON on this line.</div>';
      return;
    }

    pane.innerHTML = '';
    var tree = document.createElement('div');
    tree.className = 'json-tree';
    _nodeId = 0;
    tree.innerHTML = renderValue(record, 0);
    pane.appendChild(tree);
  }

  // ---- JSON tree renderer ----

  var _nodeId = 0;

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderValue(val, depth) {
    if (val === null)           { return '<span class="j-null">null</span>'; }
    if (val === true)           { return '<span class="j-bool">true</span>'; }
    if (val === false)          { return '<span class="j-bool">false</span>'; }
    if (typeof val === 'number') { return '<span class="j-num">' + esc(val) + '</span>'; }
    if (typeof val === 'string') { return '<span class="j-str">&quot;' + esc(val) + '&quot;</span>'; }

    if (Array.isArray(val)) {
      if (val.length === 0) { return '<span class="j-bracket">[]</span>'; }
      var id = 'n' + (++_nodeId);
      var summary = 'Array[' + val.length + ']';
      var items = val.map(function (v, i) {
        var comma = i < val.length - 1 ? '<span class="j-punct">,</span>' : '';
        return '<span class="jn">' + renderValue(v, depth + 1) + comma + '</span>';
      }).join('');
      return collapsible(id, '[', ']', summary, items);
    }

    if (typeof val === 'object') {
      var entries = Object.entries(val);
      if (entries.length === 0) { return '<span class="j-bracket">{}</span>'; }
      var id2 = 'n' + (++_nodeId);
      var previewKeys = entries.slice(0, 3).map(function (e) { return esc(e[0]); }).join(', ');
      var summary2 = entries.length > 3 ? previewKeys + ', ...' : previewKeys;
      var items2 = entries.map(function (entry, i) {
        var k = entry[0];
        var v = entry[1];
        var comma = i < entries.length - 1 ? '<span class="j-punct">,</span>' : '';
        return '<span class="jn"><span class="j-key">&quot;' + esc(k) + '&quot;</span>' +
          '<span class="j-punct">: </span>' + renderValue(v, depth + 1) + comma + '</span>';
      }).join('');
      return collapsible(id2, '{', '}', summary2, items2);
    }

    return esc(String(val));
  }

  function collapsible(id, open, close, summary, innerHtml) {
    return (
      '<span id="' + id + '">' +
        '<span class="j-toggle" onclick="toggle(\'' + id + '\')">&#x25BE;</span>' +
        '<span class="j-bracket">' + open + '</span>' +
        '<div class="j-children" id="' + id + '-c">' + innerHtml + '</div>' +
        '<span class="j-summary" id="' + id + '-s"> ' + esc(summary) + ' </span>' +
        '<span class="j-bracket">' + close + '</span>' +
      '</span>'
    );
  }

  window.toggle = function toggle(id) {
    var children = document.getElementById(id + '-c');
    var arrow = document.querySelector('#' + id + ' > .j-toggle');
    if (!children || !arrow) { return; }
    var collapsed = children.classList.toggle('collapsed');
    arrow.innerHTML = collapsed ? '&#x25B8;' : '&#x25BE;';
  };
}());
