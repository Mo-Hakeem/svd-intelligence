import * as vscode from 'vscode';
import * as fs from 'fs';
import { parseSvd, SvdIndex, SvdPeripheral, SvdRegister } from './svd';

let index: SvdIndex | undefined;
let watcher: vscode.FileSystemWatcher | undefined;

function findSvd(root: string): string | undefined {
  const cfg = vscode.workspace.getConfiguration('svdintel');
  const explicit = cfg.get<string>('svdPath', '');
  if (explicit && fs.existsSync(explicit)) return explicit;
  if (!cfg.get<boolean>('autoDetect', true)) return undefined;
  const hits: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 5 || hits.length > 20) return;
    let ents: fs.Dirent[];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = dir + '/' + e.name;
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.svd$/i.test(e.name)) hits.push(p);
    }
  };
  for (const f of vscode.workspace.workspaceFolders ?? []) walk(f.uri.fsPath, 0);
  return hits[0];
}

async function loadIndex(): Promise<SvdIndex | undefined> {
  const path = findSvd(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '');
  if (!path) { index = undefined; return undefined; }
  index = parseSvd(fs.readFileSync(path, 'utf8'), path);
  return index;
}

function md(s: string): vscode.MarkdownString {
  const m = new vscode.MarkdownString(s);
  m.isTrusted = false;
  return m;
}

function regHover(reg: SvdRegister, periph: string, bit?: string): vscode.MarkdownString {
  let s = `**${periph}.${reg.name}**`;
  if (reg.offset) s += ` @ offset \`${reg.offset}\``;
  s += `\n\n${reg.description || '_no description_'}`;
  if (bit && reg.fields.length) {
    const f = reg.fields.find((x) => x.name === bit);
    if (f) {
      const range = f.lsb !== undefined ? `bits [${f.msb ?? f.lsb}:${f.lsb}]` : '';
      s += `\n\n**field \`${f.name}\`** ${range}\n${f.description || ''}`;
    }
  } else if (reg.fields.length) {
    s += '\n\n**fields:** ' + reg.fields.map((f) => `\`${f.name}\``).join(', ');
  }
  return md(s);
}

class SvdHover implements vscode.HoverProvider {
  async provideHover(doc: vscode.TextDocument, pos: vscode.Position): Promise<vscode.Hover | undefined> {
    const idx = index ?? await loadIndex();
    if (!idx) return undefined;
    const word = doc.getText(doc.getWordRangeAtPosition(pos) ?? new vscode.Range(pos, pos));
    const line = doc.lineAt(pos.line).text;

    // PERIPH->REG or PERIPH->REG.FLD style
    const arrow = /(\w+)\s*->\s*(\w+)(?:\.\s*(\w+))?/.exec(line);
    if (arrow && pos.line === pos.line) {
      const [, periphName, regName, fldName] = arrow;
      const periph = idx.peripherals.get(periphName);
      if (periph) {
        const reg = periph.registers.find((r) => r.name === regName);
        if (reg) {
          const underCursor =
            pos.character >= line.indexOf(regName) &&
            pos.character <= line.indexOf(regName) + regName.length + (fldName ? fldName.length + 1 : 0);
          if (underCursor || !word) {
            return new vscode.Hover(regHover(reg, periphName, fldName), new vscode.Range(pos, pos));
          }
        }
      }
    }
    // bare peripheral name
    const periph = idx.peripherals.get(word);
    if (periph) {
      const regs = periph.registers.slice(0, 12).map((r) => `\`${r.name}\``).join(', ');
      return new vscode.Hover(md(
        `**${periph.name}**${periph.baseAddress ? ` @ \`${periph.baseAddress}\`` : ''}\n\n` +
        `${periph.description || '_no description_'}\n\n**registers:** ${regs}` +
        (periph.registers.length > 12 ? ' …' : '')), new vscode.Range(pos, pos));
    }
    // bare register "PERIPH.REG" not typical in C; also try field inside reg context above
    const combo = idx.registers.get(word);
    if (combo) return new vscode.Hover(regHover(combo.reg, combo.peripheral), new vscode.Range(pos, pos));
    return undefined;
  }
}

class SvdCompletion implements vscode.CompletionItemProvider {
  async provideCompletionItems(doc: vscode.TextDocument, pos: vscode.Position): Promise<vscode.CompletionItem[] | undefined> {
    const idx = index ?? await loadIndex();
    if (!idx) return undefined;
    const line = doc.lineAt(pos.line).text.slice(0, pos.character);
    const arrow = /(\w+)\s*->\s*$/.exec(line) ?? /(\w+)\s*->$/.exec(line);
    if (arrow) {
      const periph = idx.peripherals.get(arrow[1]);
      if (!periph) return undefined;
      return periph.registers.map((r) => {
        const it = new vscode.CompletionItem(r.name, vscode.CompletionItemKind.Field);
        it.detail = `${periph.name} register`;
        it.documentation = md(`${r.description || ''}\n\nfields: ${r.fields.map((f) => f.name).join(', ')}`);
        return it;
      });
    }
    // field completion after PERIPH->REG.
    const dot = /(\w+)\s*->\s*(\w+)\.?\s*$/.exec(line);
    if (dot) {
      const periph = idx.peripherals.get(dot[1]);
      const reg = periph?.registers.find((r) => r.name === dot[2]);
      if (reg?.fields.length) {
        return reg.fields.map((f) => {
          const it = new vscode.CompletionItem(f.name, vscode.CompletionItemKind.EnumMember);
          it.detail = `bit field`;
          it.documentation = md(`${f.description || ''}${f.lsb !== undefined ? `\n\nbits [${f.msb ?? f.lsb}:${f.lsb}]` : ''}`);
          return it;
        });
      }
    }
    return undefined;
  }
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.languages.registerHoverProvider({ language: 'c' }, new SvdHover()),
    vscode.languages.registerHoverProvider({ language: 'cpp' }, new SvdHover()),
    vscode.languages.registerCompletionItemProvider(
      { language: 'c', pattern: '**/*.{c,h}' }, new SvdCompletion(), '.', '>'),
    vscode.languages.registerCompletionItemProvider(
      { language: 'cpp', pattern: '**/*.{cpp,h,hpp,cxx}' }, new SvdCompletion(), '.', '>'),
    vscode.commands.registerCommand('svdintel.selectSvd', async () => {
      const picked = await vscode.window.showOpenDialog({
        filters: { 'SVD files': ['svd'] }, canSelectMany: false });
      if (picked?.length) {
        await vscode.workspace.getConfiguration('svdintel')
          .update('svdPath', picked[0].fsPath, vscode.ConfigurationTarget.Workspace);
        index = undefined;
        await loadIndex();
        vscode.window.showInformationMessage(`SvdIntel: loaded ${picked[0].fsPath}`);
      }
    }),
    vscode.commands.registerCommand('svdintel.status', async () => {
      const idx = index ?? await loadIndex();
      vscode.window.showInformationMessage(idx
        ? `SvdIntel: ${idx.device ?? 'device'} — ${idx.peripherals.size} peripherals, ${idx.registers.size} registers (${idx.svdPath})`
        : 'SvdIntel: no .svd found — set svdintel.svdPath or drop a .svd in the workspace');
    }),
  );
  void loadIndex();
}

export function deactivate() { void watcher; }
