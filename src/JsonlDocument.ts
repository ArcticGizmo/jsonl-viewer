import * as vscode from 'vscode';

export interface RecordSummary {
  lineNumber: number;
  summary: string;
}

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

export function buildIndex(document: vscode.TextDocument, summaryKey?: string): RecordSummary[] {
  const index: RecordSummary[] = [];
  for (let i = 0; i < document.lineCount; i++) {
    const text = document.lineAt(i).text.trim();
    if (!text) {
      continue;
    }
    let summary = text.length > 80 ? text.slice(0, 80) + '…' : text;
    if (summaryKey) {
      try {
        const obj = JSON.parse(text) as Record<string, unknown>;
        if (obj && typeof obj === 'object' && summaryKey in obj) {
          const val = String(obj[summaryKey]);
          summary = val.length > 80 ? val.slice(0, 80) + '…' : val;
        }
      } catch {
        // keep raw text summary
      }
    }
    index.push({ lineNumber: i, summary });
  }
  return index;
}
