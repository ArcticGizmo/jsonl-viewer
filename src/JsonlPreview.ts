import * as vscode from 'vscode';
import { parseLine } from './JsonlDocument';

const SCHEME = 'jsonl-preview';

// The `.json` extension makes VS Code apply its native JSON editor to the
// virtual document: syntax highlighting, folding (collapse), and raw escape
// sequences (e.g. \n, \t shown literally). The basename becomes the tab title.
// Documents served by a TextDocumentContentProvider are read-only.
const PREVIEW_URI = vscode.Uri.parse(`${SCHEME}:JSONL Record.json`);

export class JsonlPreview {
  private static instance: JsonlPreview | undefined;

  private readonly onDidChangeEmitter = new vscode.EventEmitter<vscode.Uri>();
  private readonly disposables: vscode.Disposable[] = [];
  private editor: vscode.TextEditor | undefined;
  private content = '';
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  private constructor(editor: vscode.TextEditor) {
    this.editor = editor;

    const provider: vscode.TextDocumentContentProvider = {
      onDidChange: this.onDidChangeEmitter.event,
      provideTextDocumentContent: () => this.content,
    };
    this.disposables.push(
      vscode.workspace.registerTextDocumentContentProvider(SCHEME, provider)
    );

    // If the user closes the preview tab, tear down so cursor moves no longer
    // reopen it; it reopens only on an explicit command or editor switch.
    this.disposables.push(
      vscode.window.tabGroups.onDidChangeTabs(event => {
        for (const tab of event.closed) {
          if (
            tab.input instanceof vscode.TabInputText &&
            tab.input.uri.toString() === PREVIEW_URI.toString()
          ) {
            this.teardown();
          }
        }
      })
    );
  }

  // ---- Public static API ----

  static createOrShow(_context: vscode.ExtensionContext, editor: vscode.TextEditor): void {
    if (!JsonlPreview.instance) {
      JsonlPreview.instance = new JsonlPreview(editor);
    } else {
      JsonlPreview.instance.editor = editor;
    }
    void JsonlPreview.instance.pushRecord();
  }

  static setEditor(editor: vscode.TextEditor): void {
    const inst = JsonlPreview.instance;
    if (!inst) {
      return;
    }
    inst.editor = editor;
    void inst.pushRecord();
  }

  static onCursorMove(editor: vscode.TextEditor): void {
    const inst = JsonlPreview.instance;
    if (!inst) {
      return;
    }
    inst.editor = editor;
    inst.schedulePushRecord();
  }

  static onDocumentChange(document: vscode.TextDocument): void {
    const inst = JsonlPreview.instance;
    if (!inst || inst.editor?.document !== document) {
      return;
    }
    inst.schedulePushRecord();
  }

  static disposeAll(): void {
    JsonlPreview.instance?.teardown();
  }

  // ---- Private ----

  private schedulePushRecord(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => void this.pushRecord(), 50);
  }

  private async pushRecord(): Promise<void> {
    if (this.disposed || !this.editor) {
      return;
    }
    const doc = this.editor.document;
    const lineNumber = this.editor.selection.active.line;
    const record = parseLine(doc, lineNumber);

    if (record !== undefined) {
      this.content = JSON.stringify(record, null, 2);
    } else {
      // Fall back to the raw line text so a malformed record is still visible
      // (and the JSON editor highlights exactly where it breaks).
      const raw = lineNumber < doc.lineCount ? doc.lineAt(lineNumber).text.trim() : '';
      this.content = raw;
    }

    await this.ensureVisible();
    // Refresh in case the document was served from cache on open (a closed
    // virtual doc can linger), so the preview reflects the current line.
    this.onDidChangeEmitter.fire(PREVIEW_URI);
  }

  private async ensureVisible(): Promise<void> {
    if (this.disposed || this.isPreviewTabOpen()) {
      return;
    }
    const doc = await vscode.workspace.openTextDocument(PREVIEW_URI);
    await vscode.window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.Beside,
      preserveFocus: true,
      preview: true,
    });
  }

  private isPreviewTabOpen(): boolean {
    return vscode.window.tabGroups.all.some(group =>
      group.tabs.some(
        tab =>
          tab.input instanceof vscode.TabInputText &&
          tab.input.uri.toString() === PREVIEW_URI.toString()
      )
    );
  }

  private teardown(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    JsonlPreview.instance = undefined;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.onDidChangeEmitter.dispose();
    this.disposables.forEach(d => d.dispose());
  }
}
