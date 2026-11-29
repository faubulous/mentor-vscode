import { URI as _URI, Utils } from 'vscode-uri';

const workspaceRoot = _URI.parse('file:///w');

/**
 * Emitters behind the workspace/window event registrations, created lazily so
 * the {@link EventEmitter} class can be declared later in this module. Tests
 * drive ordered event sequences through {@link __events} instead of each
 * re-implementing a handler-capture slot; registrations made by services under
 * test receive the fired events like they would in the real API.
 */
const _eventEmitters = new Map<string, EventEmitter<any>>();

function _getEventEmitter(name: string): EventEmitter<any> {
  let emitter = _eventEmitters.get(name);

  if (!emitter) {
    emitter = new EventEmitter<any>();
    _eventEmitters.set(name, emitter);
  }

  return emitter;
}

/**
 * Test-only helpers to fire the mock workspace/window events. Call
 * {@link __events.reset} in `beforeEach` when a test file fires events, so
 * listeners registered by services from previous tests do not react.
 */
export const __events = {
  fireDidOpenTextDocument: (e: any) => _getEventEmitter('onDidOpenTextDocument').fire(e),
  fireDidChangeTextDocument: (e: any) => _getEventEmitter('onDidChangeTextDocument').fire(e),
  fireDidCloseTextDocument: (e: any) => _getEventEmitter('onDidCloseTextDocument').fire(e),
  fireDidSaveTextDocument: (e: any) => _getEventEmitter('onDidSaveTextDocument').fire(e),
  fireDidChangeConfiguration: (e: any) => _getEventEmitter('onDidChangeConfiguration').fire(e),
  fireDidRenameFiles: (e: any) => _getEventEmitter('onDidRenameFiles').fire(e),
  fireDidDeleteFiles: (e: any) => _getEventEmitter('onDidDeleteFiles').fire(e),
  fireDidOpenNotebookDocument: (e: any) => _getEventEmitter('onDidOpenNotebookDocument').fire(e),
  fireDidChangeNotebookDocument: (e: any) => _getEventEmitter('onDidChangeNotebookDocument').fire(e),
  fireDidCloseNotebookDocument: (e: any) => _getEventEmitter('onDidCloseNotebookDocument').fire(e),
  fireDidChangeActiveTextEditor: (e: any) => _getEventEmitter('onDidChangeActiveTextEditor').fire(e),
  fireDidChangeVisibleTextEditors: (e: any) => _getEventEmitter('onDidChangeVisibleTextEditors').fire(e),
  fireDidChangeActiveNotebookEditor: (e: any) => _getEventEmitter('onDidChangeActiveNotebookEditor').fire(e),
  fireDidChangeTabs: (e: any) => _getEventEmitter('onDidChangeTabs').fire(e),

  /**
   * Drops all listeners of all mock events.
   */
  reset: () => {
    for (const emitter of _eventEmitters.values()) {
      emitter.dispose();
    }
  },
};

export const workspace = {
  workspaceFolders: [
    { name: 'root', index: 0, uri: workspaceRoot },
  ],
  isTrusted: true,
  onDidGrantWorkspaceTrust: (_handler: any) => ({ dispose: () => {} }),
  findFiles: async () => [] as any[],
  createFileSystemWatcher: () => ({
    onDidCreate: () => ({ dispose: () => {} }),
    onDidChange: () => ({ dispose: () => {} }),
    onDidDelete: () => ({ dispose: () => {} }),
    dispose: () => {}
  }),
  fs: {
    readFile: async (_uri: any): Promise<Uint8Array> => { throw new Error('file not found'); },
    stat: async (_uri: any): Promise<any> => { throw new Error('file not found'); },
    writeFile: async (_uri: any, _content: Uint8Array): Promise<void> => {},
    isWritableFileSystem: (scheme: string): boolean | undefined => (scheme === 'git' ? false : scheme === 'file' ? true : undefined),
  },
  getConfiguration: (section?: string) => ({
    get: (key: string, defaultValue?: any) => defaultValue,
    has: (key: string) => false,
    inspect: (key: string) => undefined,
    update: async (key: string, value: any) => {},
  }),
  asRelativePath: (pathOrUri: any, _includeWorkspaceFolder?: boolean) => {
    const path = typeof pathOrUri === 'string' ? pathOrUri : pathOrUri?.path ?? '';
    return path.replace(/^\/+/, '');
  },
  onDidOpenTextDocument: (handler: any) => _getEventEmitter('onDidOpenTextDocument').event(handler),
  onDidChangeTextDocument: (handler: any) => _getEventEmitter('onDidChangeTextDocument').event(handler),
  onDidCloseTextDocument: (handler: any) => _getEventEmitter('onDidCloseTextDocument').event(handler),
  onWillSaveTextDocument: (_handler: any) => ({ dispose: () => {} }),
  onDidSaveTextDocument: (handler: any) => _getEventEmitter('onDidSaveTextDocument').event(handler),
  onDidChangeConfiguration: (handler: any) => _getEventEmitter('onDidChangeConfiguration').event(handler),
  onDidRenameFiles: (handler: any) => _getEventEmitter('onDidRenameFiles').event(handler),
  onDidDeleteFiles: (handler: any) => _getEventEmitter('onDidDeleteFiles').event(handler),
  onDidOpenNotebookDocument: (handler: any) => _getEventEmitter('onDidOpenNotebookDocument').event(handler),
  onDidChangeNotebookDocument: (handler: any) => _getEventEmitter('onDidChangeNotebookDocument').event(handler),
  onDidCloseNotebookDocument: (handler: any) => _getEventEmitter('onDidCloseNotebookDocument').event(handler),
  /**
   * Applies notebook cell-metadata edits to mock notebooks registered in
   * `workspace.notebookDocuments` (matching cells by their `index` property,
   * as created by `createMockNotebook`) and fires the notebook change event,
   * so metadata round-trips can be asserted. Text edits and unknown targets
   * keep the previous behavior of succeeding without applying anything.
   */
  applyEdit: async (edit: any) => {
    const entries = typeof edit?.entries === 'function' ? edit.entries() : [];

    for (const [uri, edits] of entries) {
      const notebook = workspace.notebookDocuments.find((nb: any) => nb?.uri?.toString?.() === uri.toString());

      if (!notebook) {
        continue;
      }

      const cellChanges: any[] = [];

      for (const cellEdit of edits as any[]) {
        if (cellEdit?.type !== 'updateCellMetadata' || cellEdit.index === undefined) {
          continue;
        }

        const cell = (notebook.getCells?.() ?? []).find((c: any) => c.index === cellEdit.index);

        if (cell) {
          cell.metadata = cellEdit.metadata;
          cellChanges.push({ cell, metadata: cellEdit.metadata });
        }
      }

      if (cellChanges.length > 0) {
        _getEventEmitter('onDidChangeNotebookDocument').fire({ notebook, contentChanges: [], cellChanges });
      }
    }

    return true;
  },
  textDocuments: [] as any[],
  workspaceFile: undefined as any,
  openTextDocument: async (_uri: any) => undefined as any,
  openNotebookDocument: async (_type: string, _content?: any) => undefined as any,
  notebookDocuments: [] as any[],
  registerFileSystemProvider: (_scheme: string, _provider: any, _options?: any) => ({ dispose: () => {} }),
  registerNotebookSerializer: (_type: string, _serializer: any, _options?: any) => ({ dispose: () => {} }),
};

// Provide a minimal Uri namespace compatible with vscode.Uri
export const Uri = {
  parse: (value: string) => _URI.parse(value),
  file: (path: string) => _URI.file(path),
  from: (components: { scheme: string; authority?: string; path?: string; query?: string; fragment?: string }) => _URI.from(components),
  joinPath: (base: any, ...pathSegments: string[]) => Utils.joinPath(base, ...pathSegments),
};

export const window = {
  activeColorTheme: { kind: 1 },
  activeTextEditor: undefined as any,
  activeNotebookEditor: undefined as any,
  visibleTextEditors: [] as any[],
  visibleNotebookEditors: [] as any[],
  onDidChangeActiveTextEditor: (handler: any) => _getEventEmitter('onDidChangeActiveTextEditor').event(handler),
  onDidChangeVisibleTextEditors: (handler: any) => _getEventEmitter('onDidChangeVisibleTextEditors').event(handler),
  onDidChangeTextEditorSelection: (_handler: any) => ({ dispose: () => {} }),
  onDidChangeActiveNotebookEditor: (handler: any) => _getEventEmitter('onDidChangeActiveNotebookEditor').event(handler),
  setStatusBarMessage: (_text: string, _timeout?: number) => ({ dispose: () => {} }),
  createTreeView: (_id: string, _options: any) => {
    const visibilityEmitter = new EventEmitter<any>();

    return {
      title: '',
      visible: true,
      onDidChangeVisibility: visibilityEmitter.event,
      /**
       * Test-only: fires the visibility event; set `visible` first to match.
       */
      __fireVisibilityChanged: (e: any) => visibilityEmitter.fire(e),
      onDidExpandElement: () => ({ dispose: () => {} }),
      onDidCollapseElement: () => ({ dispose: () => {} }),
      reveal: async () => {},
      dispose: () => {},
    };
  },
  showNotebookDocument: async (_notebook: any, _options?: any) => undefined as any,
  showTextDocument: async (_document: any, _options?: any) => undefined as any,
  createQuickPick: () => ({
    title: '',
    placeholder: '',
    items: [] as any[],
    onDidChangeSelection: (_handler: any) => ({ dispose: () => {} }),
    onDidTriggerItemButton: (_handler: any) => ({ dispose: () => {} }),
    onDidHide: (_handler: any) => ({ dispose: () => {} }),
    show: () => {},
    hide: () => {},
    dispose: () => {},
  }),
  showErrorMessage: (_message: string, ..._items: any[]) => Promise.resolve(undefined as any),
  showWarningMessage: (_message: string, ..._items: any[]) => Promise.resolve(undefined as any),
  showInformationMessage: (_message: string, ..._items: any[]) => Promise.resolve(undefined as any),
  showInputBox: (_options?: any) => Promise.resolve(undefined as any),
  showQuickPick: (_items: any, _options?: any) => Promise.resolve(undefined as any),
  withProgress: async (_options: any, task: (progress: any, token: any) => any) => task({ report: () => {} }, { isCancellationRequested: false }),
  createOutputChannel: (_name: string) => ({
    appendLine: () => {},
    append: () => {},
    trace: () => {},
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    clear: () => {},
    dispose: () => {},
    show: () => {},
    hide: () => {},
  }),
  createStatusBarItem: (_alignment?: number, _priority?: number) => ({
    alignment: _alignment,
    priority: _priority,
    text: '',
    tooltip: '',
    command: undefined as any,
    show: () => {},
    hide: () => {},
    dispose: () => {},
  }),
  registerFileDecorationProvider: (_provider: any) => ({ dispose: () => {} }),
  registerUriHandler: (_handler: any) => ({ dispose: () => {} }),
  registerCustomEditorProvider: (_viewType: string, _provider: any, _options?: any) => ({ dispose: () => {} }),
  createWebviewPanel: (_viewType: string, _title: string, _column?: any, _options?: any) => createMockWebviewPanel(),
  tabGroups: {
    activeTabGroup: { activeTab: undefined as any, tabs: [] as any[] },
    all: [] as any[],
    close: async (_tabs: any, _preserveFocus?: boolean) => true,
    onDidChangeTabs: (handler: any) => _getEventEmitter('onDidChangeTabs').event(handler),
    onDidChangeTabGroups: (handler: any) => _getEventEmitter('onDidChangeTabGroups').event(handler),
  },
};

/**
 * Test-only: creates a webview panel stub whose messages can be observed and injected.
 */
export function createMockWebviewPanel() {
  const messageEmitter = new EventEmitter<any>();
  const disposeEmitter = new EventEmitter<any>();
  const viewStateEmitter = new EventEmitter<any>();

  return {
    viewType: 'mock',
    title: '',
    iconPath: undefined as any,
    active: true,
    visible: true,
    viewColumn: 1,
    webview: {
      html: '',
      options: {},
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: any) => uri,
      postMessage: async (message: any) => {
        (viewStateEmitter as any).__posted?.push(message);
        return true;
      },
      onDidReceiveMessage: (handler: any) => messageEmitter.event(handler),
      __receive: (message: any) => messageEmitter.fire(message),
    },
    onDidDispose: (handler: any) => disposeEmitter.event(handler),
    onDidChangeViewState: (handler: any) => viewStateEmitter.event(handler),
    reveal: () => {},
    dispose: () => disposeEmitter.fire(undefined),
  };
}

/**
 * The kind of resource shown by a tab that hosts a custom editor.
 */
export class TabInputCustom {
  constructor(public readonly uri: any, public readonly viewType: string) { }
}

/**
 * The kind of resource shown by a tab that hosts a text editor.
 */
export class TabInputText {
  constructor(public readonly uri: any) { }
}

export const StatusBarAlignment = {
  Left: 1,
  Right: 2,
};

/**
 * The handlers of the commands registered with the mock, by their identifiers.
 */
export const registeredCommands = new Map<string, (...args: any[]) => unknown>();

export const commands = {
  executeCommand: async (..._args: any[]) => undefined as any,
  registerCommand: (id: string, handler: (...args: any[]) => unknown) => {
    registeredCommands.set(id, handler);

    return { dispose: () => registeredCommands.delete(id) };
  },
};

export const authentication = {
  getSession: async (_providerId: string, _scopes: string[], _options?: any) => undefined as any,
};

export const env = {
  openExternal: async () => true,
  language: 'en',
  clipboard: {
    writeText: async (_text: string) => {},
    readText: async () => '',
  },
};

export const languages = {
  createDiagnosticCollection: (name?: string) => new DiagnosticCollection(name),
  /**
   * Returns the union of the entries of all created mock diagnostic
   * collections for the URI — mirroring what the real Problems panel would
   * show, so tests can read published diagnostics back.
   */
  getDiagnostics: (uri?: any) => {
    if (!uri) {
      return [] as any[];
    }

    return _diagnosticCollections.flatMap(collection => collection.get(uri) ?? []);
  },
  onDidChangeDiagnostics: (handler: any) => _getEventEmitter('onDidChangeDiagnostics').event(handler),
  registerCodeActionsProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerCodeLensProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerCompletionItemProvider: (_selector: any, _provider: any, ..._triggers: string[]) => ({ dispose: () => {} }),
  registerDefinitionProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerDocumentFormattingEditProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerDocumentLinkProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerHoverProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerInlineCompletionItemProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerReferenceProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
  registerRenameProvider: (_selector: any, _provider: any) => ({ dispose: () => {} }),
};

export const CodeActionKind = {
  Empty: { value: '' },
  QuickFix: { value: 'quickfix' },
  Refactor: { value: 'refactor' },
  RefactorExtract: { value: 'refactor.extract' },
  RefactorInline: { value: 'refactor.inline' },
  RefactorMove: { value: 'refactor.move' },
  RefactorRewrite: { value: 'refactor.rewrite' },
  Source: { value: 'source' },
  SourceOrganizeImports: { value: 'source.organizeImports' },
  SourceFixAll: { value: 'source.fixAll' },
};

export class CodeAction {
  diagnostics?: any[];
  isPreferred?: boolean;
  edit?: WorkspaceEdit;
  command?: any;

  constructor(public title: string, public kind?: any) {}
}

export const FileChangeType = {
  Created: 1,
  Changed: 2,
  Deleted: 3,
};

export class FileSystemError extends Error {
  code = 'Unknown';

  constructor(messageOrUri?: string | any) {
    super(typeof messageOrUri === 'string' ? messageOrUri : messageOrUri?.toString?.() ?? '');
  }

  private static _create(code: string, messageOrUri?: string | any): FileSystemError {
    const error = new FileSystemError(messageOrUri);
    error.code = code;
    return error;
  }

  static FileNotFound(messageOrUri?: string | any) { return FileSystemError._create('FileNotFound', messageOrUri); }
  static FileExists(messageOrUri?: string | any) { return FileSystemError._create('FileExists', messageOrUri); }
  static FileNotADirectory(messageOrUri?: string | any) { return FileSystemError._create('FileNotADirectory', messageOrUri); }
  static FileIsADirectory(messageOrUri?: string | any) { return FileSystemError._create('FileIsADirectory', messageOrUri); }
  static NoPermissions(messageOrUri?: string | any) { return FileSystemError._create('NoPermissions', messageOrUri); }
  static Unavailable(messageOrUri?: string | any) { return FileSystemError._create('Unavailable', messageOrUri); }
}

export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64,
};

export const ProgressLocation = {
  SourceControl: 1,
  Window: 10,
  Notification: 15,
};

export const ConfigurationTarget = {
  Global: 1,
  Workspace: 2,
  WorkspaceFolder: 3,
};

export const QuickPickItemKind = {
  Default: 0,
  Separator: -1,
};

export const ViewColumn = {
  Active: -1,
  Beside: -2,
  One: 1,
  Two: 2,
  Three: 3,
};

export const NotebookEdit = {
  updateCellMetadata: (_index: number, _metadata: any) => ({ type: 'updateCellMetadata', index: _index, metadata: _metadata }),
  insertCells: (_index: number, _cells: any[]) => ({ type: 'insertCells', index: _index, cells: _cells }),
  deleteCells: (_range: any) => ({ type: 'deleteCells', range: _range }),
  updateNotebookMetadata: (_metadata: any) => ({ type: 'updateNotebookMetadata', metadata: _metadata }),
};

export class FileDecoration {
  public badge: string | undefined;
  public tooltip: string | undefined;
  public color: any | undefined;
  public propagate: boolean | undefined;

  constructor(badge?: string, tooltip?: string, color?: ThemeColor) {
    this.badge = badge;
    this.tooltip = tooltip;
    this.color = color;
  }
}

export class NotebookRange {
  constructor(public readonly start: number, public readonly end: number) {}
}

export const NotebookEditorRevealType = {
  Default: 0,
  InCenter: 1,
  InCenterIfOutsideViewport: 2,
  AtTop: 3,
};

export class NotebookData {
  constructor(public cells: any[]) {}
}

export class NotebookCellData {
  constructor(public kind: number, public value: string, public languageId: string) {}
}

export const NotebookCellKind = {
  Markup: 1,
  Code: 2,
};

export const RelativePattern = class {
  constructor(public base: any, public pattern: string) {}
};

export class Disposable {
  constructor(private readonly _callOnDispose: () => void) {}
  dispose() { this._callOnDispose(); }
}

/**
 * Mock EventEmitter for tests.
 */
export class EventEmitter<T> {
  private listeners: Array<(e: T) => void> = [];

  get event() {
    return (listener: (e: T) => void) => {
      this.listeners.push(listener);
      return { dispose: () => this.listeners = this.listeners.filter(l => l !== listener) };
    };
  }

  fire(data: T) {
    this.listeners.forEach(l => l(data));
  }

  dispose() {
    this.listeners = [];
  }
}

export class Position {
  constructor(public readonly line: number, public readonly character: number) {}

  translate(lineDelta: number, characterDelta: number = 0): Position {
    return new Position(this.line + lineDelta, this.character + characterDelta);
  }

  isEqual(other: Position): boolean {
    return this.line === other.line && this.character === other.character;
  }
}

export class Range {
  public readonly start: Position;
  public readonly end: Position;

  constructor(startOrLine: Position | number, endOrChar: Position | number, endLine?: number, endChar?: number) {
    if (typeof startOrLine === 'number') {
      this.start = new Position(startOrLine as number, endOrChar as number);
      this.end = new Position(endLine!, endChar!);
    } else {
      this.start = startOrLine;
      this.end = endOrChar as Position;
    }
  }

  contains(positionOrRange: Position | Range): boolean {
    const start = (positionOrRange as Range).start ?? positionOrRange as Position;
    const end = (positionOrRange as Range).end ?? positionOrRange as Position;
    return (
      (start.line > this.start.line || (start.line === this.start.line && start.character >= this.start.character)) &&
      (end.line < this.end.line || (end.line === this.end.line && end.character <= this.end.character))
    );
  }

  intersection(other: Range): Range | undefined {
    const startLine = Math.max(this.start.line, other.start.line);
    const endLine = Math.min(this.end.line, other.end.line);

    if (startLine > endLine) return undefined;

    const startChar = startLine === this.start.line && startLine === other.start.line
      ? Math.max(this.start.character, other.start.character)
      : startLine === this.start.line ? this.start.character : other.start.character;

    const endChar = endLine === this.end.line && endLine === other.end.line
      ? Math.min(this.end.character, other.end.character)
      : endLine === this.end.line ? this.end.character : other.end.character;

    if (startLine === endLine && startChar > endChar) return undefined;

    return new Range(new Position(startLine, startChar), new Position(endLine, endChar));
  }
}

export class Location {
  constructor(public readonly uri: any, public readonly range: Range) {}
}

/**
 * Matches the real API: a single content value is normalized to a one-element array.
 */
export class Hover {
  public readonly contents: any[];

  constructor(contents: any, public readonly range?: Range) {
    this.contents = Array.isArray(contents) ? contents : [contents];
  }
}

export class DocumentLink {
  constructor(public range: Range, public target?: any) {}
}

export class Selection extends Range {
  constructor(
    anchorOrLine: Position | number,
    activeOrChar: Position | number,
    activeLine?: number,
    activeChar?: number
  ) {
    if (typeof anchorOrLine === 'number') {
      super(anchorOrLine, activeOrChar as number, activeLine, activeChar);
    } else {
      super(anchorOrLine as Position, activeOrChar as Position);
    }
    this.anchor = typeof anchorOrLine === 'number' ? new Position(anchorOrLine, activeOrChar as number) : anchorOrLine;
    this.active = typeof anchorOrLine === 'number' ? new Position(activeLine!, activeChar!) : activeOrChar as Position;
  }

  anchor: Position;
  active: Position;
}

export const EndOfLine = {
  LF: 1,
  CRLF: 2,
};

export const TextEditorRevealType = {
  Default: 0,
  InCenter: 1,
  InCenterIfOutsideViewport: 2,
  AtTop: 3,
};

/**
 * API-faithful WorkspaceEdit mock: text edits are grouped per resource and
 * exposed via the `entries()` method returning `[Uri, TextEdit[]]` tuples,
 * and `size` is the number of affected resources — both matching the real
 * vscode API semantics.
 */
export class WorkspaceEdit {
  private readonly _entries = new Map<string, [any, TextEdit[]]>();
  private readonly _fileOperations: Array<{ type: string; oldUri?: any; newUri?: any; options?: any }> = [];

  private _push(uri: any, edit: TextEdit): void {
    const key = uri.toString();

    if (!this._entries.has(key)) {
      this._entries.set(key, [uri, []]);
    }

    this._entries.get(key)![1].push(edit);
  }

  replace(uri: any, range: Range, newText: string, metadata?: any): void {
    const edit = new TextEdit(range, newText);

    if (metadata) {
      (edit as any).metadata = metadata;
    }

    this._push(uri, edit);
  }

  insert(uri: any, position: Position, newText: string): void {
    this._push(uri, TextEdit.insert(position, newText));
  }

  delete(uri: any, range: Range): void {
    this._push(uri, TextEdit.delete(range));
  }

  has(uri: any): boolean {
    return this._entries.has(uri.toString());
  }

  get(uri: any): TextEdit[] {
    return this._entries.get(uri.toString())?.[1] ?? [];
  }

  set(uri: any, edits: readonly TextEdit[] | null | undefined): void {
    if (!edits || edits.length === 0) {
      this._entries.delete(uri.toString());
    } else {
      this._entries.set(uri.toString(), [uri, [...edits]]);
    }
  }

  renameFile(oldUri: any, newUri: any, options?: any): void {
    this._fileOperations.push({ type: 'renameFile', oldUri, newUri, options });
  }

  get size(): number {
    return this._entries.size;
  }

  entries(): Array<[any, TextEdit[]]> {
    return [...this._entries.values()].map(([uri, edits]) => [uri, [...edits]]);
  }
}

export class TextEdit {
  constructor(
    public readonly range: Range,
    public readonly newText: string,
  ) {}

  static replace(range: Range, newText: string): TextEdit {
    return new TextEdit(range, newText);
  }

  static insert(position: Position, newText: string): TextEdit {
    return new TextEdit(new Range(position, position), newText);
  }

  static delete(range: Range): TextEdit {
    return new TextEdit(range, '');
  }
}

/**
 * All mock diagnostic collections created in the current module instance, so
 * `languages.getDiagnostics` can read published diagnostics back.
 */
const _diagnosticCollections: DiagnosticCollection[] = [];

export class DiagnosticCollection {
  private _entries = new Map<string, any[]>();
  constructor(public readonly name: string = 'mock') { _diagnosticCollections.push(this); }
  set(uri: any, diagnostics: any[]) { this._entries.set(uri?.toString?.() ?? '', diagnostics); }
  get(uri: any) { return this._entries.get(uri?.toString?.() ?? ''); }
  has(uri: any) { return this._entries.has(uri?.toString?.() ?? ''); }
  delete(uri: any) { this._entries.delete(uri?.toString?.() ?? ''); }
  clear() { this._entries.clear(); }
  dispose() {
    this._entries.clear();

    const index = _diagnosticCollections.indexOf(this);

    if (index >= 0) {
      _diagnosticCollections.splice(index, 1);
    }
  }
}

export class SnippetString {
  constructor(public value: string = '') {}
}

export const CompletionItemKind = {
  Text: 0, Method: 1, Function: 2, Constructor: 3, Field: 4,
  Variable: 5, Class: 6, Interface: 7, Module: 8, Property: 9,
  Unit: 10, Value: 11, Enum: 12, Keyword: 13, Snippet: 14,
  Color: 15, Reference: 16, File: 17, Folder: 18, EnumMember: 19,
  Constant: 20, Struct: 21, Event: 22, Operator: 23, TypeParameter: 24,
};

export const CompletionTriggerKind = {
  Invoke: 0, TriggerCharacter: 1, TriggerForIncompleteCompletions: 2,
};

export class CompletionItem {
  detail?: string;
  documentation?: string;
  sortText?: string;
  filterText?: string;
  insertText?: string | SnippetString;
  range?: Range;
  command?: any;

  constructor(public label: string | any, public kind?: any) {}
}

export class CompletionList {
  constructor(public items: CompletionItem[] = [], public isIncomplete = false) {}
}

export class InlineCompletionItem {
  constructor(public insertText: string | SnippetString, public range?: Range, public command?: any) {}
}

export class InlineCompletionList {
  constructor(public items: InlineCompletionItem[]) {}
}

export class CodeLens {
  constructor(public range: Range, public command?: any) {}
}

export class MarkdownString {
  value: string;
  isTrusted?: boolean;
  supportThemeIcons?: boolean;
  supportHtml?: boolean;
  baseUri?: any;

  constructor(value = '', isTrusted = false) {
    this.value = value;
    this.isTrusted = isTrusted;
  }

  appendText(value: string): this { this.value += value; return this; }
  appendMarkdown(value: string): this { this.value += value; return this; }
  appendCodeblock(value: string, language?: string): this { this.value += '```' + (language ?? '') + '\n' + value + '\n```'; return this; }
}

export const extensions = {
  all: [] as any[],
  getExtension: (_id: string) => undefined as any,
};

export const DiagnosticSeverity = {
  Error: 0,
  Warning: 1,
  Information: 2,
  Hint: 3,
};

export const DiagnosticTag = {
  Unnecessary: 1,
  Deprecated: 2,
};

export class Diagnostic {
  code?: string | number;
  source?: string;
  tags?: number[];

  constructor(
    public range: Range,
    public message: string,
    public severity: number = DiagnosticSeverity.Error,
  ) {}
}

export const TreeItemCollapsibleState = {
  None: 0,
  Collapsed: 1,
  Expanded: 2,
};

export class ThemeColor {
  constructor(public readonly id: string) {}
}

export class ThemeIcon {
  static readonly File = new (class ThemeIconStatic { id = 'file'; })();
  static readonly Folder = new (class ThemeIconStatic { id = 'folder'; })();

  constructor(public readonly id: string, public readonly color?: ThemeColor) {}
}

export const QuickInputButtons = {
  Back: { iconPath: new ThemeIcon('arrow-left'), tooltip: 'Back' },
};

export class TreeItem {
  label?: string;
  id?: string;
  description?: string;
  tooltip?: string | any;
  iconPath?: string | any;
  contextValue?: string;
  command?: any;
  collapsibleState: number;
  resourceUri?: any;

  constructor(public uri: any, collapsibleState?: number) {
    this.collapsibleState = collapsibleState ?? TreeItemCollapsibleState.None;
  }
}

export class CancellationTokenSource {
  private _isCancellationRequested = false;

  readonly token = {
    get isCancellationRequested() { return (this as any)._source._isCancellationRequested; },
    onCancellationRequested: (_handler: any) => ({ dispose: () => {} }),
    _source: this,
  };

  cancel() {
    this._isCancellationRequested = true;
  }

  dispose() {}
}

export class NotebookCellOutput {
  constructor(public items: any[], public metadata?: Record<string, any>) {}
}

export class NotebookCellOutputItem {
  constructor(public data: Uint8Array, public mime: string) {}

  static json(value: any, mime = 'application/json'): NotebookCellOutputItem {
    return new NotebookCellOutputItem(new TextEncoder().encode(JSON.stringify(value)), mime);
  }

  static text(value: string, mime = 'text/plain'): NotebookCellOutputItem {
    return new NotebookCellOutputItem(new TextEncoder().encode(value), mime);
  }

  static error(err: Error): NotebookCellOutputItem {
    return new NotebookCellOutputItem(new TextEncoder().encode(err.message), 'application/vnd.code.notebook.error');
  }
}

export const notebooks = {
  createNotebookController: (_id: string, _type: string, _label: string) => ({
    executeHandler: undefined as any,
    supportedLanguages: [] as string[],
    supportsExecutionOrder: false,
    createNotebookCellExecution: (_cell: any) => ({
      executionOrder: 0,
      token: { onCancellationRequested: (_h: any) => ({ dispose: () => {} }) },
      start: (_time?: number) => {},
      end: (_success: boolean, _time?: number) => {},
      replaceOutput: async (_output: any) => {},
    }),
    dispose: () => {},
  }),
  createRendererMessaging: (_rendererId: string) => ({
    onDidReceiveMessage: (_handler: any) => ({ dispose: () => {} }),
    postMessage: async (_message: any, _editorOrCells?: any) => undefined as any,
  }),
};
