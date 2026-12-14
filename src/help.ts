import * as vscode from 'vscode';
import * as path from 'path';
import { diagnose, catalog, Diagnosis, Action } from './lexicon';
import { tr } from './l10n';

const SCHEME = 'arducode-help';
const pages = new Map<string, string>();
const rawLines = new WeakMap<vscode.Diagnostic, string>();
let last = '';

/** Garde la ligne brute du compilateur, pour l'action rapide « Expliquer ». */
export const attach = (d: vscode.Diagnostic, line: string) => { rawLines.set(d, line); };
/** Sortie du dernier échec (vide après un succès). */
export const remember = (text: string) => { last = text; };

const quote = (s: string) => s.split('\n').map(l => '> ' + l).join('\n');

function render(list: Diagnosis[], intro?: string): string {
  const out = ['# Arducode — ' + tr("Help"), ''];
  if (intro) { out.push(intro, ''); }
  list.forEach((d, i) => {
    out.push(`## ${list.length > 1 ? `${i + 1}. ` : ''}${d.title}`, '');
    if (d.evidence) { out.push('**' + tr("What the tool said") + '**', '', quote(d.evidence), ''); }
    out.push('**' + tr("Probable causes") + '**', '', ...d.causes.map(c => '- ' + c), '');
    out.push('**' + tr("How to fix it") + '**', '', ...d.fixes.map((f, k) => `${k + 1}. ${f}`), '');
  });
  return out.join('\n');
}

async function open(name: string, markdown: string) {
  const uri = vscode.Uri.from({ scheme: SCHEME, path: `/${name}.md`, query: String(Date.now()) });
  pages.set(uri.toString(), markdown);
  try { await vscode.commands.executeCommand('markdown.showPreview', uri); }
  catch { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri)); }
}

const generic = () => [tr("Read the first error line in the Arducode output: the lines after it are often only consequences."), tr("Set verbose: true in the arducode section of sketch.yaml to see the full commands."), tr("Check the board, the port and the libraries of the project."), tr("Search the first error line on the Arduino forum.")];

/** Page d'aide pour la sortie donnée (ou le dernier échec). */
export async function explain(text?: string) {
  const source = text ?? last;
  const found = source ? diagnose(source, tr) : [];
  if (found.length) { await open('help', render(found)); return; }
  if (source) {
    const steps = generic();
    await open('help', ['# Arducode — ' + tr("Help"), '', tr("No known cause matches this error. Try these steps:"), '', ...steps.map((s, i) => `${i + 1}. ${s}`), '', tr("The Troubleshooting command lists the problems Arducode knows."), ''].join('\n'));
    return;
  }
  await troubleshooting();
}

/** Tous les problèmes connus, au choix. */
export async function troubleshooting() {
  const all = catalog(tr);
  const p = await vscode.window.showQuickPick(all.map(d => ({ label: d.title, description: d.causes[0], d })), { placeHolder: tr("Which problem do you have?"), matchOnDescription: true });
  if (p) { await open('help', render([p.d])); }
}

const LABEL: Record<Action, () => string> = {
  findLibrary: () => tr("Find the library"), installBoard: () => tr("Install a board"), selectPort: () => tr("Select port"),
  selectBoard: () => tr("Select board"), boardOptions: () => tr("Board options"),
};

async function act(d: Diagnosis, board?: string) {
  const run = (c: string, ...a: unknown[]) => vscode.commands.executeCommand('arducode.' + c, ...a);
  if (d.action === 'findLibrary') { await run('manageLibraries', path.parse(d.arg ?? '').name.replace(/_/g, ' ')); }
  if (d.action === 'installBoard') { await run('manageCores', d.arg ?? board?.split(':').slice(0, 2).join(':') ?? ''); }
  if (d.action === 'selectPort') { await run('selectPort'); }
  if (d.action === 'selectBoard') { await run('selectBoard'); }
  if (d.action === 'boardOptions') { await run('boardOptions'); }
}

export interface Report { title: string; board?: string; fallback?: { label: string; run: () => unknown } }

/** Message d'échec clair : ce qui s'est passé en une phrase, un bouton Expliquer et, si utile, l'action qui règle le problème. */
export async function report(text: string, o: Report) {
  last = text;
  const found = diagnose(text, tr), top = found[0];
  if (!top) {
    const pick = await vscode.window.showErrorMessage(tr("{0}: failed.", o.title), ...(o.fallback ? [o.fallback.label] : []), tr("Explain"));
    if (pick === tr("Explain")) { await explain(text); } else if (pick) { await o.fallback?.run(); }
    return;
  }
  const buttons = [tr("Explain"), ...(top.action ? [LABEL[top.action]()] : [])];
  const pick = await vscode.window.showErrorMessage(`${o.title}: ${top.title}`, ...buttons);
  if (pick === tr("Explain")) { await explain(text); } else if (pick) { await act(top, o.board); }
}

export function register(ctx: vscode.ExtensionContext) {
  ctx.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: uri => pages.get(uri.toString()) ?? '' }),
    vscode.languages.registerCodeActionsProvider({ scheme: 'file', language: 'cpp' }, {
      provideCodeActions(_doc, _range, c) {
        return c.diagnostics.filter(d => d.source === 'arduino' && rawLines.has(d)).map(d => {
          const a = new vscode.CodeAction(tr("Explain this error (Arducode)"), vscode.CodeActionKind.QuickFix);
          a.diagnostics = [d];
          a.command = { command: 'arducode.explainError', title: a.title, arguments: [rawLines.get(d)] };
          return a;
        });
      },
    }, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }));
}
