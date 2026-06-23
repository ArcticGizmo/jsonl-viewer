import * as vscode from 'vscode';
import { JsonlPreview } from './JsonlPreview';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('jsonlViewer.openPreview', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isJsonl(editor.document)) {
        JsonlPreview.createOrShow(context, editor);
      }
    }),

    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (!editor || !isJsonl(editor.document)) {
        return;
      }
      const cfg = vscode.workspace.getConfiguration('jsonlViewer');
      if (cfg.get<boolean>('autoOpen', true)) {
        JsonlPreview.createOrShow(context, editor);
      } else {
        JsonlPreview.setEditor(editor);
      }
    }),

    vscode.window.onDidChangeTextEditorSelection(event => {
      if (isJsonl(event.textEditor.document)) {
        JsonlPreview.onCursorMove(event.textEditor);
      }
    }),

    vscode.workspace.onDidChangeTextDocument(event => {
      if (isJsonl(event.document)) {
        JsonlPreview.onDocumentChange(event.document);
      }
    })
  );

  // Auto-open if a .jsonl file is already active when the extension loads
  const editor = vscode.window.activeTextEditor;
  if (editor && isJsonl(editor.document)) {
    const cfg = vscode.workspace.getConfiguration('jsonlViewer');
    if (cfg.get<boolean>('autoOpen', true)) {
      JsonlPreview.createOrShow(context, editor);
    }
  }
}

export function deactivate(): void {
  JsonlPreview.disposeAll();
}

function isJsonl(document: vscode.TextDocument): boolean {
  return document.languageId === 'jsonl';
}
