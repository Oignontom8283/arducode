import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import * as project from './project';
import { tr } from './l10n';

export function folderOf(dir?: string): vscode.WorkspaceFolder | undefined {
  return (dir && vscode.workspace.getWorkspaceFolder(vscode.Uri.file(dir))) || vscode.workspace.workspaceFolders?.[0];
}

/** Dossier auquel les chemins relatifs des réglages se rapportent. */
export function baseDir(sketchDir?: string): string {
  if (sketchDir) {
    const own = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(sketchDir));
    return own ? own.uri.fsPath : sketchDir;
  }
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? os.homedir();
}

// --- sketch.yaml : à côté du croquis (ou dans un dossier parent du projet), prioritaire sur les réglages VS Code ---

interface Loaded { stamp: number; values: Record<string, unknown> }
const loaded = new Map<string, Loaded>();
const problemsView = vscode.languages.createDiagnosticCollection('arducode-config');
const warned = new Set<string>();
const projectChanged = new vscode.EventEmitter<string[]>();
/** Réglages modifiés dans un sketch.yaml (noms comme dans les réglages VS Code). */
export const onDidChangeProject = projectChanged.event;
export const affects = (keys: string[], ...names: string[]) => names.some(n => keys.includes(n));

/** Fichier sketch.yaml qui s'applique à ce croquis : son dossier, puis ses parents jusqu'à la racine du projet. */
export function projectFile(sketchDir?: string): string | undefined {
  const start = sketchDir ?? baseDir();
  const stop = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(start))?.uri.fsPath ?? start;
  for (let dir = start; ; dir = path.dirname(dir)) {
    const f = path.join(dir, project.FILE);
    if (fs.existsSync(f)) { return f; }
    if (norm(dir) === norm(stop) || path.dirname(dir) === dir) { return undefined; }
  }
}

/** Dossier auquel les chemins relatifs se rapportent : celui du sketch.yaml s'il existe. */
export function pathBase(sketchDir?: string): string {
  const f = projectFile(sketchDir);
  return f ? path.dirname(f) : baseDir(sketchDir);
}

function load(file: string): Record<string, unknown> {
  let stamp = 0;
  try { stamp = fs.statSync(file).mtimeMs; } catch { loaded.delete(file); problemsView.delete(vscode.Uri.file(file)); return {}; }
  const cached = loaded.get(file);
  if (cached?.stamp === stamp) { return cached.values; }
  const text = fs.readFileSync(file, 'utf8'), parsed = project.parseProject(text);
  loaded.set(file, { stamp, values: parsed.values });
  problemsView.set(vscode.Uri.file(file), parsed.problems.map(p => {
    const line = text.split(/\r?\n/)[p.line] ?? '';
    const d = new vscode.Diagnostic(new vscode.Range(p.line, 0, p.line, Math.max(1, line.length)), p.message, parsed.invalid ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
    d.source = 'arducode';
    return d;
  }));
  const key = `${file}:${stamp}`;
  if (parsed.problems.length && !warned.has(key)) {
    warned.add(key);
    const first = parsed.problems[0];
    void vscode.window.showErrorMessage(parsed.invalid
      ? tr("{0}: {1} (line {2}). The file is ignored until it is fixed.", project.FILE, first.message, first.line + 1)
      : tr("{0}: {1} (line {2})", project.FILE, first.message, first.line + 1), tr("Open")).then(x => { if (x) { void vscode.window.showTextDocument(vscode.Uri.file(file), { selection: new vscode.Range(first.line, 0, first.line, 0) }); } });
  }
  return parsed.values;
}

function changedKeys(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  return Object.keys(project.FIELDS).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

export function get<T>(key: string, sketchDir?: string): T {
  const file = key in project.FIELDS ? projectFile(sketchDir) : undefined;
  const fromFile = file ? load(file)[key] : undefined;
  if (fromFile !== undefined) { return fromFile as T; }
  return vscode.workspace.getConfiguration('arducode', folderOf(sketchDir)?.uri).get<T>(key) as T;
}

export async function set(key: string, value: unknown, sketchDir?: string): Promise<void> {
  if (key in project.FIELDS) {
    // Les réglages du projet vivent dans sketch.yaml, créé au besoin à côté du croquis.
    const file = projectFile(sketchDir) ?? path.join(sketchDir ?? baseDir(), project.FILE);
    const before = fs.existsSync(file) ? load(file) : {};
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    await fs.promises.writeFile(file, project.setKey(text, key, value));
    projectChanged.fire(changedKeys(before, load(file)));
    return;
  }
  const folder = folderOf(sketchDir);
  const target = folder ? vscode.ConfigurationTarget.WorkspaceFolder : vscode.ConfigurationTarget.Global;
  await vscode.workspace.getConfiguration('arducode', folder?.uri).update(key, value, target);
}

export function expandPath(p: string, base: string): string {
  const s = p
    .replace(/\$\{workspaceFolder\}/g, () => base)
    .replace(/\$\{env:([^}]+)\}/g, (_, n: string) => process.env[n] ?? '')
    .replace(/^~(?=$|[\/])/, () => os.homedir());
  return path.resolve(base, s);
}

/** Crée sketch.yaml à partir des réglages Arducode déjà présents dans les réglages du projet. */
export async function createProjectFile(sketchDir?: string): Promise<string> {
  const file = projectFile(sketchDir) ?? path.join(sketchDir ?? baseDir(), project.FILE);
  if (fs.existsSync(file)) { return file; }
  const cfg = vscode.workspace.getConfiguration('arducode', folderOf(sketchDir)?.uri);
  let text = '';
  for (const key of Object.keys(project.FIELDS)) {
    const i = cfg.inspect(key), v = i?.workspaceFolderValue ?? i?.workspaceValue;
    if (v !== undefined) { text = project.setKey(text, key, v); }
  }
  await fs.promises.writeFile(file, text);
  projectChanged.fire(Object.keys(project.FIELDS));
  return file;
}

/** Tous les dossiers de bibliothèques configurés (existants ou non). */
export function libraryPaths(sketchDir?: string): string[] {
  const base = pathBase(sketchDir);
  const list = get<string[]>('libraryPaths', sketchDir) ?? [];
  return [...new Set(list.filter(p => p.trim()).map(p => expandPath(p, base)))];
}

export const isDir = (p: string) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
export const existingLibraryPaths = (sketchDir?: string) => libraryPaths(sketchDir).filter(isDir);
export const norm = (p: string) => process.platform === 'win32' ? path.normalize(p).toLowerCase() : path.normalize(p);
export const isInside = (file: string, dir: string) => {
  const f = norm(file), d = norm(dir).replace(/[\/]+$/, '');
  return f === d || f.startsWith(d + path.sep);
};

let memory: vscode.Memento | undefined;
const portChanged = new vscode.EventEmitter<void>();
export const onDidChangePort = portChanged.event;

export function init(ctx: vscode.ExtensionContext) {
  memory = ctx.workspaceState;
  const watcher = vscode.workspace.createFileSystemWatcher('**/' + project.FILE);
  const reload = (uri: vscode.Uri) => {
    const old = loaded.get(uri.fsPath)?.values ?? {};
    loaded.delete(uri.fsPath);
    const keys = changedKeys(old, fs.existsSync(uri.fsPath) ? load(uri.fsPath) : {});
    if (keys.length) { projectChanged.fire(keys); }
  };
  ctx.subscriptions.push(watcher, problemsView, projectChanged, watcher.onDidChange(reload), watcher.onDidCreate(reload), watcher.onDidDelete(reload), portChanged, vscode.workspace.onDidChangeConfiguration(async e => {
    if (!e.affectsConfiguration('arducode.port')) { return; }
    // Un réglage modifié à la main l'emporte sur le dernier choix.
    for (const k of memory?.keys() ?? []) { if (k.startsWith('port:')) { await memory?.update(k, undefined); } }
    portChanged.fire();
  }));
}

/** Port choisi sur ce poste (mémorisé hors du projet), sinon réglage arducode.port. */
export const port = (sketchDir?: string): string => memory?.get<string>('port:' + norm(baseDir(sketchDir))) || get<string>('port', sketchDir) || '';

/** Croquis actif choisi sur ce poste (mémorisé hors du projet). */
export const chosenSketch = (): string | undefined => memory?.get<string>('sketch:' + norm(baseDir()));
export const setChosenSketch = async (dir: string) => { await memory?.update('sketch:' + norm(baseDir()), dir); };

export async function setPort(address: string, sketchDir?: string): Promise<void> {
  await memory?.update('port:' + norm(baseDir(sketchDir)), address);
  portChanged.fire();
}
