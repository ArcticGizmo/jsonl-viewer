import * as vscode from 'vscode';
import { parseLine, buildIndex } from './JsonlDocument';

type WebviewMessage =
  | { type: 'jumpTo'; lineNumber: number }
  | { type: 'ready' };

export class JsonlPreviewPanel {
  private static instance: JsonlPreviewPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;
  private editor: vscode.TextEditor | undefined;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  private constructor(context: vscode.ExtensionContext, editor: vscode.TextEditor) {
    this.context = context;
    this.editor = editor;

    this.panel = vscode.window.createWebviewPanel(
      'jsonlPreview',
      'JSONL Preview',
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );

    this.panel.webview.html = this.buildHtml();

    this.panel.webview.onDidReceiveMessage(
      (msg: WebviewMessage) => this.handleMessage(msg),
      null,
      this.disposables
    );

    this.panel.onDidDispose(() => this.teardown(), null, this.disposables);

    // Give webview time to initialise before sending data
    setTimeout(() => {
      this.pushIndex();
      this.pushRecord();
    }, 150);
  }

  // ---- Public static API ----

  static createOrShow(context: vscode.ExtensionContext, editor: vscode.TextEditor): void {
    if (JsonlPreviewPanel.instance) {
      JsonlPreviewPanel.instance.panel.reveal(vscode.ViewColumn.Beside, true);
      JsonlPreviewPanel.instance.switchEditor(editor);
      return;
    }
    JsonlPreviewPanel.instance = new JsonlPreviewPanel(context, editor);
  }

  static setEditor(editor: vscode.TextEditor): void {
    JsonlPreviewPanel.instance?.switchEditor(editor);
  }

  static onCursorMove(editor: vscode.TextEditor): void {
    const inst = JsonlPreviewPanel.instance;
    if (!inst) {
      return;
    }
    inst.editor = editor;
    inst.schedulePushRecord();
  }

  static onDocumentChange(document: vscode.TextDocument): void {
    const inst = JsonlPreviewPanel.instance;
    if (!inst || inst.editor?.document !== document) {
      return;
    }
    inst.pushIndex();
    inst.schedulePushRecord();
  }

  static disposeAll(): void {
    JsonlPreviewPanel.instance?.panel.dispose();
  }

  // ---- Private ----

  private switchEditor(editor: vscode.TextEditor): void {
    this.editor = editor;
    this.pushIndex();
    this.pushRecord();
  }

  private schedulePushRecord(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => this.pushRecord(), 50);
  }

  private pushRecord(): void {
    if (!this.editor) {
      return;
    }
    const lineNumber = this.editor.selection.active.line;
    const record = parseLine(this.editor.document, lineNumber);
    this.panel.webview.postMessage({ type: 'update', record, lineNumber });
  }

  private pushIndex(): void {
    if (!this.editor) {
      return;
    }
    const cfg = vscode.workspace.getConfiguration('jsonlViewer');
    const summaryKey = cfg.get<string>('summaryKey', '') || undefined;
    const records = buildIndex(this.editor.document, summaryKey);
    this.panel.webview.postMessage({ type: 'index', records });
  }

  private handleMessage(msg: WebviewMessage): void {
    if (msg.type === 'jumpTo') {
      const target = vscode.window.visibleTextEditors.find(
        e => e.document === this.editor?.document
      );
      if (target) {
        const pos = new vscode.Position(msg.lineNumber, 0);
        target.selection = new vscode.Selection(pos, pos);
        target.revealRange(
          new vscode.Range(pos, pos),
          vscode.TextEditorRevealType.InCenterIfOutsideViewport
        );
      }
    } else if (msg.type === 'ready') {
      this.pushIndex();
      this.pushRecord();
    }
  }

  private teardown(): void {
    JsonlPreviewPanel.instance = undefined;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.disposables.forEach(d => d.dispose());
  }

  // ---- HTML ----

  private buildHtml(): string {
    const nonce = randomNonce();
    const csp = [
      `default-src 'none'`,
      `style-src 'nonce-${nonce}'`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <title>JSONL Preview</title>
  <style nonce="${nonce}">${CSS}</style>
</head>
<body>
  <div class="layout">
    <div class="record-list" id="recordList">
      <div class="placeholder">Loading…</div>
    </div>
    <div class="detail-pane" id="detailPane">
      <div class="placeholder">Move cursor to a JSONL record.</div>
    </div>
  </div>
  <script nonce="${nonce}">${JS}</script>
</body>
</html>`;
  }
}

// ---- Helpers ----

function randomNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 32; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// ---- Webview CSS (injected inline) ----

const CSS = /* css */ `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    background: var(--vscode-editor-background);
    color: var(--vscode-editor-foreground);
    font-family: var(--vscode-editor-font-family, 'Menlo', 'Consolas', monospace);
    font-size: var(--vscode-editor-font-size, 13px);
    height: 100vh;
    overflow: hidden;
  }

  .layout {
    display: flex;
    height: 100vh;
    overflow: hidden;
  }

  /* ---- Record list ---- */
  .record-list {
    width: 220px;
    flex-shrink: 0;
    overflow-y: auto;
    overflow-x: hidden;
    border-right: 1px solid var(--vscode-panel-border, rgba(128,128,128,0.25));
    background: var(--vscode-sideBar-background, var(--vscode-editor-background));
    font-size: 12px;
  }

  .record-item {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 4px 8px;
    cursor: pointer;
    line-height: 1.5;
    white-space: nowrap;
    overflow: hidden;
    border-left: 2px solid transparent;
  }

  .record-item:hover {
    background: var(--vscode-list-hoverBackground);
  }

  .record-item.active {
    background: var(--vscode-list-activeSelectionBackground);
    color: var(--vscode-list-activeSelectionForeground);
    border-left-color: var(--vscode-focusBorder, var(--vscode-list-activeSelectionBackground));
  }

  .rec-num {
    flex-shrink: 0;
    font-size: 10px;
    opacity: 0.55;
    min-width: 26px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .rec-label {
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }

  /* ---- Detail pane ---- */
  .detail-pane {
    flex: 1;
    overflow: auto;
    padding: 10px 14px;
  }

  .placeholder {
    padding: 12px;
    color: var(--vscode-descriptionForeground);
    font-family: var(--vscode-font-family, sans-serif);
    font-size: 13px;
    font-style: italic;
  }

  .error-msg {
    padding: 8px 12px;
    color: var(--vscode-errorForeground, #f44747);
    font-family: var(--vscode-font-family, sans-serif);
    font-size: 13px;
  }

  /* ---- JSON tree ---- */
  .json-tree {
    line-height: 1.65;
  }

  .jn { display: block; }

  .j-key   { color: var(--vscode-symbolIcon-propertyForeground, #9cdcfe); }
  .j-str   { color: var(--vscode-debugTokenExpression-string, #ce9178); }
  .j-num   { color: var(--vscode-debugTokenExpression-number, #b5cea8); }
  .j-bool  { color: var(--vscode-debugTokenExpression-boolean, #569cd6); }
  .j-null  { color: var(--vscode-debugTokenExpression-boolean, #569cd6); }
  .j-punct { color: var(--vscode-editor-foreground); opacity: 0.6; }

  .j-toggle {
    display: inline-block;
    width: 14px;
    cursor: pointer;
    user-select: none;
    color: var(--vscode-descriptionForeground);
    font-size: 10px;
    text-align: center;
    flex-shrink: 0;
  }

  .j-bracket { opacity: 0.7; }

  .j-summary {
    display: none;
    color: var(--vscode-descriptionForeground);
    font-style: italic;
    font-size: 0.9em;
  }

  .j-children {
    margin-left: 18px;
  }

  .j-children.collapsed { display: none; }
  .collapsed + .j-summary { display: inline; }
`;

// ---- Webview JS (injected inline) ----

const JS = /* js */ `
(function () {
  const vscode = acquireVsCodeApi();
  let activeLineNumber = -1;
  // Maps lineNumber → index in the rendered list
  let lineIndex = {};

  // ---- Message handling ----
  window.addEventListener('message', ({ data }) => {
    if (data.type === 'index') { buildList(data.records); }
    if (data.type === 'update') { updateDetail(data.record, data.lineNumber); }
  });

  vscode.postMessage({ type: 'ready' });

  // ---- Record list ----
  function buildList(records) {
    lineIndex = {};
    const list = document.getElementById('recordList');
    list.innerHTML = '';

    records.forEach((rec, i) => {
      lineIndex[rec.lineNumber] = i;
      const div = document.createElement('div');
      div.className = 'record-item' + (rec.lineNumber === activeLineNumber ? ' active' : '');
      div.dataset.line = rec.lineNumber;

      const num = document.createElement('span');
      num.className = 'rec-num';
      num.textContent = '#' + (i + 1);

      const label = document.createElement('span');
      label.className = 'rec-label';
      label.textContent = rec.summary;

      div.appendChild(num);
      div.appendChild(label);
      div.addEventListener('click', () => {
        vscode.postMessage({ type: 'jumpTo', lineNumber: rec.lineNumber });
      });
      list.appendChild(div);
    });
  }

  function setActiveListItem(lineNumber) {
    activeLineNumber = lineNumber;
    const prev = document.querySelector('.record-item.active');
    if (prev) { prev.classList.remove('active'); }

    const idx = lineIndex[lineNumber];
    if (idx == null) { return; }
    const items = document.querySelectorAll('.record-item');
    const item = items[idx];
    if (item) {
      item.classList.add('active');
      item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // ---- Detail view ----
  function updateDetail(record, lineNumber) {
    setActiveListItem(lineNumber);
    const pane = document.getElementById('detailPane');

    if (record === null || record === undefined) {
      pane.innerHTML = '<div class="error-msg">No valid JSON on this line.</div>';
      return;
    }

    pane.innerHTML = '';
    const tree = document.createElement('div');
    tree.className = 'json-tree';
    // Reset node counter so IDs are stable across re-renders
    _nodeId = 0;
    tree.innerHTML = renderValue(record, 0);
    pane.appendChild(tree);
  }

  // ---- JSON tree renderer ----
  let _nodeId = 0;

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderValue(val, depth) {
    if (val === null)      { return '<span class="j-null">null</span>'; }
    if (val === true)      { return '<span class="j-bool">true</span>'; }
    if (val === false)     { return '<span class="j-bool">false</span>'; }
    if (typeof val === 'number') { return '<span class="j-num">' + esc(val) + '</span>'; }
    if (typeof val === 'string') { return '<span class="j-str">&quot;' + esc(val) + '&quot;</span>'; }

    if (Array.isArray(val)) {
      if (val.length === 0) { return '<span class="j-bracket">[]</span>'; }
      const id = 'n' + (++_nodeId);
      const summary = 'Array[' + val.length + ']';
      const items = val.map((v, i) => {
        const comma = i < val.length - 1 ? '<span class="j-punct">,</span>' : '';
        return '<span class="jn">' + renderValue(v, depth + 1) + comma + '</span>';
      }).join('');
      return collapsible(id, '[', ']', summary, items);
    }

    if (typeof val === 'object') {
      const entries = Object.entries(val);
      if (entries.length === 0) { return '<span class="j-bracket">{}</span>'; }
      const id = 'n' + (++_nodeId);
      const previewKeys = entries.slice(0, 3).map(([k]) => esc(k)).join(', ');
      const summary = entries.length > 3 ? previewKeys + ', …' : previewKeys;
      const items = entries.map(([k, v], i) => {
        const comma = i < entries.length - 1 ? '<span class="j-punct">,</span>' : '';
        return '<span class="jn"><span class="j-key">&quot;' + esc(k) + '&quot;</span>' +
          '<span class="j-punct">: </span>' + renderValue(v, depth + 1) + comma + '</span>';
      }).join('');
      return collapsible(id, '{', '}', summary, items);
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
    const children = document.getElementById(id + '-c');
    const arrow    = document.querySelector('#' + id + ' > .j-toggle');
    if (!children || !arrow) { return; }
    const collapsed = children.classList.toggle('collapsed');
    arrow.innerHTML = collapsed ? '&#x25B8;' : '&#x25BE;';
  };
}());
`;
