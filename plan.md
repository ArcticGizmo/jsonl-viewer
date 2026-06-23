# JSONL Viewer VSCode Extension — Plan

## Overview

A VSCode extension that provides a side-by-side preview panel for `.jsonl` files, similar to how Markdown Preview Enhanced works. The left pane shows the raw `.jsonl` source (standard VSCode editor); the right pane is a webview split into:

- A **record list** (narrow left strip) — all records indexed, clickable to jump cursor and update detail
- A **detail view** (main area) — collapsible JSON tree for the record at the cursor

Primary use case: exploring AI/LLM conversation logs (Claude Code transcripts, OpenAI logs, etc.).

---

## Decisions

| Question | Answer |
|---|---|
| Sync trigger | Live — preview updates as cursor moves line by line |
| Nested values | Collapsible tree view |
| File size target | Medium (1 000–100 000 lines) — lazy parsing required |
| Use case | AI/LLM conversation logs (generic tree, no special role/content rendering) |
| Record list | Yes — narrow strip in the webview; clicking a record jumps the editor cursor |

---

## Architecture

### Approach
Use a **WebviewPanel** alongside VSCode's standard text editor (not a CustomEditorProvider). This retains all built-in editor features (search, git diff, multi-cursor) and is simpler to implement. A command `JSONL: Open Preview` opens the panel to the side; the extension also auto-opens it when a `.jsonl` file becomes the active editor.

### Two-pane webview layout

```
┌─────────────────────────────────────────────────────────┐
│  VSCode Editor (left)    │  Webview Panel (right)       │
│  ──────────────────────  │  ────────────────────────── │
│  {"role":"user",...}     │ [Records] │ Detail View      │
│  {"role":"asst",...}  ◄──┤  #1       │ {               │
│  {"role":"user",...}     │  #2  ●    │   "role": "user" │
│  ...                     │  #3       │   "content": [   │
│                          │  ...      │     ▶ { ... }    │
│                          │           │   ]              │
│                          │           │ }                │
└─────────────────────────────────────────────────────────┘
```

### Project structure

```
jsonl-viewer/
├── package.json                  # Extension manifest & activation events
├── tsconfig.json
├── esbuild.js                    # Build script
├── src/
│   ├── extension.ts              # Activate, register command & auto-open logic
│   ├── JsonlPreviewPanel.ts      # Webview panel lifecycle, message routing
│   ├── JsonlDocument.ts          # Line index, lazy JSON parsing, cursor→line mapping
│   └── webview/
│       ├── index.html            # Webview shell (CSP-safe)
│       ├── main.ts               # Webview JS — record list, tree renderer
│       └── style.css             # Preview styles (light + dark theme vars)
└── .vscodeignore
```

### Data flow

```
Cursor moves in editor
        │
        ▼
extension.ts  →  onDidChangeTextEditorSelection
        │
        ▼
JsonlDocument.ts  →  getLine(lineNumber) → parse JSON
        │
        ▼
JsonlPreviewPanel.ts  →  panel.webview.postMessage({ type: 'update', record, index })
        │
        ▼
webview/main.ts  →  highlight active row in list + render collapsible tree
```

**Record list population:** On file open, the extension scans line-by-line in a background pass to build an index of `{ lineNumber, summary }` pairs (summary = first 60 chars of the line, or a key field if found). This index is sent to the webview once ready. For files > 10 000 lines the list uses virtual scrolling (only DOM nodes for visible rows).

**Bidirectional sync:** Clicking a record in the webview list posts `{ type: 'jumpTo', lineNumber }` back to the extension, which moves `editor.selection` to that line.

---

## Milestone Plan

### M1 — Scaffold & basic preview
- [ ] Init extension with `yo code` (TypeScript, esbuild bundler)
- [ ] Register `JSONL: Open Preview` command; auto-open when `.jsonl` becomes active
- [ ] Open `WebviewPanel` to the side with correct CSP and theme support
- [ ] Parse cursor line → post message → render pretty-printed JSON in webview

### M2 — Collapsible tree + live sync
- [ ] Implement collapsible JSON tree renderer in the webview (vanilla JS, no framework)
- [ ] Live cursor tracking: debounce `onDidChangeTextEditorSelection` (50 ms) for smooth UX
- [ ] Handle invalid/blank lines gracefully (show an error state in detail view)
- [ ] Syntax colouring in tree: keys, strings, numbers, booleans, null — using VSCode theme CSS vars

### M3 — Record list
- [ ] Background line-index scan on file open; stream index to webview in batches of 500
- [ ] Render record list strip with active-row highlight
- [ ] Bidirectional sync: clicking list row → moves editor cursor; cursor move → highlights list row
- [ ] Virtual scrolling for the record list when line count > 10 000

### M4 — Polish & settings
- [ ] Config: `jsonlViewer.autoOpen` (default true), `jsonlViewer.summaryKey` (field to use as list label, e.g. `"type"`)
- [ ] Copy-to-clipboard button in detail view
- [ ] Status bar item showing current record index / total
- [ ] Handle `.ndjson` and `.jsonlines` extensions as aliases
- [ ] Package and publish to VS Marketplace

---

## Tech Stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript | Standard for VSCode extensions |
| Build | esbuild | Fast, simple bundling for both extension and webview |
| Webview UI | Vanilla TS/JS + CSS | No framework overhead; full control over tree rendering |
| JSON tree | Custom renderer | Lightweight, no external dependency; ~100 lines |
| Virtualisation | Custom windowed list | Only needed for record list; avoid pulling in a library |

---

## Out of scope (v1)

- Special chat-bubble rendering for role/content fields (can be added later as a theme)
- Schema inference across records
- Filtering / searching within the record list
- Export to formatted JSON file
