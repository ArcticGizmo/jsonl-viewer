import * as vscode from 'vscode';
import { parseLine } from './JsonlDocument';

type WebviewMessage = { type: 'ready' };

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

    const mediaUri = vscode.Uri.joinPath(context.extensionUri, 'media');

    this.panel = vscode.window.createWebviewPanel(
      'jsonlPreview',
      'JSONL Preview',
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [mediaUri],
      }
    );

    // Register listener BEFORE setting html so the webview's 'ready' message is never dropped
    this.panel.webview.onDidReceiveMessage(
      (msg: WebviewMessage) => this.handleMessage(msg),
      null,
      this.disposables
    );

    this.panel.onDidDispose(() => this.teardown(), null, this.disposables);

    // Re-push whenever the panel becomes visible (handles late reveals)
    this.panel.onDidChangeViewState(({ webviewPanel }) => {
      if (webviewPanel.visible) {
        this.pushRecord();
      }
    }, null, this.disposables);

    // Set html last — this triggers the webview to load and post 'ready'
    this.panel.webview.html = this.buildHtml();

    // Fallback: push after 500ms in case 'ready' message was still missed
    setTimeout(() => {
      this.pushRecord();
    }, 500);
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
    inst.schedulePushRecord();
  }

  static disposeAll(): void {
    JsonlPreviewPanel.instance?.panel.dispose();
  }

  // ---- Private ----

  private switchEditor(editor: vscode.TextEditor): void {
    this.editor = editor;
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

  private handleMessage(msg: WebviewMessage): void {
    if (msg.type === 'ready') {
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
    const webview = this.panel.webview;
    const extensionUri = this.context.extensionUri;

    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(extensionUri, 'media', 'webview.js')
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(extensionUri, 'media', 'webview.css')
    );

    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource}`,
      `script-src ${webview.cspSource}`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <title>JSONL Preview</title>
  <link rel="stylesheet" href="${styleUri}">
</head>
<body>
  <div class="detail-pane" id="detailPane">
    <div class="placeholder">Move cursor to a JSONL record.</div>
  </div>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }
}
