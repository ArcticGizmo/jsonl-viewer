import * as vscode from 'vscode';

export function parseLine(document: vscode.TextDocument, lineNumber: number): unknown {
  if (lineNumber < 0 || lineNumber >= document.lineCount) {
    return undefined;
  }
  const text = document.lineAt(lineNumber).text.trim();
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
