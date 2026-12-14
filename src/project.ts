/**
 * Réglages du projet dans sketch.yaml, le fichier de projet d'arduino-cli. Analyse et édition pures, sans vscode.
 * La carte et le programmateur utilisent les clés natives (default_fqbn, default_programmer) ; le reste vit dans la section « arducode: ».
 * arduino-cli ignore les clés qu'il ne connaît pas et les conserve (avec les commentaires) quand il réécrit le fichier.
 */
import { parseDocument, isMap, isScalar, isSeq, LineCounter, Document, YAMLMap } from 'yaml';

export const FILE = 'sketch.yaml';
export const SECTION = 'arducode';

type Kind = 'string' | 'boolean' | 'number' | 'strings';
/** `native` : clé de premier niveau comprise par arduino-cli ; sinon clé de la section arducode. */
interface Field { name: string; kind: Kind; native?: boolean; choices?: string[] }

/** Réglage VS Code -> clé du fichier. */
export const FIELDS: Record<string, Field> = {
  board: { name: 'default_fqbn', kind: 'string', native: true },
  programmer: { name: 'default_programmer', kind: 'string', native: true },
  libraryPaths: { name: 'library_paths', kind: 'strings' },
  useGlobalLibraries: { name: 'use_global_libraries', kind: 'boolean' },
  warnings: { name: 'warnings', kind: 'string', choices: ['none', 'default', 'more', 'all'] },
  buildProperties: { name: 'build_properties', kind: 'strings' },
  verifyAfterUpload: { name: 'verify_after_upload', kind: 'boolean' },
  verbose: { name: 'verbose', kind: 'boolean' },
  baudRate: { name: 'baud_rate', kind: 'number' },
  monitorConfig: { name: 'monitor_config', kind: 'strings' },
  additionalBoardUrls: { name: 'additional_board_urls', kind: 'strings' },
  exportDir: { name: 'export_dir', kind: 'string' },
};
const BY_NAME = new Map(Object.entries(FIELDS).filter(([, f]) => !f.native).map(([k, f]) => [f.name, k]));
const NATIVE = new Map(Object.entries(FIELDS).filter(([, f]) => f.native).map(([k, f]) => [f.name, k]));

/** Nom de la clé telle qu'on l'écrit dans le fichier, pour les messages. */
export const where = (key: string) => FIELDS[key].native ? FIELDS[key].name : `${SECTION}.${FIELDS[key].name}`;

export interface Problem { line: number; message: string }
export interface Parsed { values: Record<string, unknown>; problems: Problem[]; invalid: boolean }

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) { d[0][j] = j; }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); }
  }
  return d[a.length][b.length];
}

const describe = (f: Field) => f.kind === 'strings' ? 'a list of strings, like [a, b]' : f.kind === 'number' ? 'a number' : f.kind === 'boolean' ? 'true or false' : 'a string';

function typeOk(f: Field, v: unknown): boolean {
  return f.kind === 'strings' ? Array.isArray(v) && v.every(x => typeof x === 'string') : typeof v === f.kind;
}

function open(text: string) {
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines, prettyErrors: false });
  const line = (offset: number) => Math.max(0, lines.linePos(offset).line - 1);
  return { doc, line };
}

export function parseProject(text: string): Parsed {
  const { doc, line } = open(text);
  if (doc.errors.length) {
    const e = doc.errors[0];
    return { values: {}, invalid: true, problems: [{ line: line(e.pos[0]), message: e.message.split('\n')[0] }] };
  }
  const values: Record<string, unknown> = {}, problems: Problem[] = [];
  const root = doc.contents;
  if (!isMap(root)) { return { values, problems, invalid: false }; }
  const check = (key: string, node: unknown, at: number) => {
    const f = FIELDS[key], v = isScalar(node) ? node.value : (node as { toJSON?: () => unknown })?.toJSON?.();
    if (!typeOk(f, v)) { problems.push({ line: line(at), message: `"${where(key)}" must be ${describe(f)}. It is ignored.` }); return; }
    if (f.choices && !f.choices.includes(v as string)) { problems.push({ line: line(at), message: `"${where(key)}" must be one of: ${f.choices.join(', ')}. It is ignored.` }); return; }
    values[key] = v;
  };
  for (const pair of root.items) {
    const name = String((pair.key as { value?: unknown })?.value ?? ''), at = (pair.key as { range?: number[] })?.range?.[0] ?? 0;
    const key = NATIVE.get(name);
    if (key) { check(key, pair.value, at); }
    else if (name === SECTION) {
      if (!isMap(pair.value)) { if (!(isScalar(pair.value) && pair.value.value === null) && pair.value !== null) { problems.push({ line: line(at), message: `"${SECTION}" must contain keys, like "baud_rate: 9600". It is ignored.` }); } continue; }
      for (const item of (pair.value as YAMLMap).items) {
        const n = String((item.key as { value?: unknown })?.value ?? ''), p = (item.key as { range?: number[] })?.range?.[0] ?? at;
        const k = BY_NAME.get(n);
        if (!k) {
          const near = [...BY_NAME.keys()].map(x => ({ x, d: distance(n, x) })).sort((a, b) => a.d - b.d)[0];
          problems.push({ line: line(p), message: `Unknown key "${n}" in "${SECTION}"` + (near && near.d <= 3 ? `. Did you mean "${near.x}"?` : '. It is ignored.') });
          continue;
        }
        check(k, item.value, p);
      }
    }
    // Les autres clés (default_port, profiles…) appartiennent à arduino-cli.
  }
  return { values, problems, invalid: false };
}

/** Écrit un réglage en gardant commentaires, ordre et clés des autres outils. Renvoie un YAML toujours valide. */
export function setKey(text: string, key: string, value: unknown): string {
  const f = FIELDS[key], eol = text.includes('\r\n') ? '\r\n' : '\n';
  const doc: Document = parseDocument(text);
  if (doc.errors.length) { throw new Error(`${FILE}: ${doc.errors[0].message.split('\n')[0]}`); }
  if (!isMap(doc.contents)) { doc.contents = doc.createNode({}) as YAMLMap; }
  const path = f.native ? [f.name] : [SECTION, f.name];
  if (!f.native && !isMap(doc.get(SECTION))) { doc.set(SECTION, doc.createNode({})); }
  const node = doc.createNode(value);
  if (isSeq(node)) { node.flow = true; }
  doc.setIn(path, node);
  const out = doc.toString({ lineWidth: 0 });
  return eol === '\r\n' ? out.replace(/\r?\n/g, '\r\n') : out;
}
