import * as vscode from 'vscode';
import { JsonlPreviewPanel } from './JsonlPreviewPanel';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('jsonlViewer.openPreview', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor && isJsonl(editor.document)) {
        JsonlPreviewPanel.createOrShow(context, editor);
      }
    }),

    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (!editor || !isJsonl(editor.document)) {
        return;
      }
      const cfg = vscode.workspace.getConfiguration('jsonlViewer');
      if (cfg.get<boolean>('autoOpen', true)) {
        JsonlPreviewPanel.createOrShow(context, editor);
      } else {
        JsonlPreviewPanel.setEditor(editor);
      }
    }),

    vscode.window.onDidChangeTextEditorSelection(event => {
      if (isJsonl(event.textEditor.document)) {
        JsonlPreviewPanel.onCursorMove(event.textEditor);
      }
    }),

    vscode.workspace.onDidChangeTextDocument(event => {
      if (isJsonl(event.document)) {
        JsonlPreviewPanel.onDocumentChange(event.document);
      }
    })
  );

  // Auto-open if a .jsonl file is already active when the extension loads
  const editor = vscode.window.activeTextEditor;
  if (editor && isJsonl(editor.document)) {
    const cfg = vscode.workspace.getConfiguration('jsonlViewer');
    if (cfg.get<boolean>('autoOpen', true)) {
      JsonlPreviewPanel.createOrShow(context, editor);
    }
  }
}

export function deactivate(): void {
  JsonlPreviewPanel.disposeAll();
}

function isJsonl(document: vscode.TextDocument): boolean {
  return document.languageId === 'jsonl';
}
