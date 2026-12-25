// DevSmash writes one request at a time to a private file. This opens the file or runs the command it names.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

exports.activate = context => {
  const inbox = process.env.DEV_STUDIO_INBOX, folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!inbox || !folder) return;
  const same = (a, b) => path.relative(a, b) === '';
  let last = context.workspaceState.get('last', 0), terminal, waiting = null;
  const check = async () => {
    let m;
    try { m = JSON.parse(fs.readFileSync(inbox, 'utf8')); } catch { return; }
    if (!(m.id > last) || !same(m.folder, folder) || Date.now() - m.id > 90000) return;
    last = m.id;
    context.workspaceState.update('last', last);
    if (m.file) {
      const at = new vscode.Position(Math.max(0, (m.line || 1) - 1), 0);
      try { await vscode.window.showTextDocument(vscode.Uri.file(path.resolve(folder, m.file)), { preview: true, selection: new vscode.Range(at, at) }); }
      catch (e) { vscode.window.showErrorMessage(`Could not open ${m.file}. ${e.message}`); }
    }
    if (m.command) {
      // VS Code runs nothing in a new folder until its owner says the folder is trusted.
      if (!vscode.workspace.isTrusted) {
        waiting = m.command;
        const manage = () => vscode.commands.executeCommand('workbench.trust.manage');
        manage();
        vscode.window.showWarningMessage('The editor only runs commands in folders you trust. Trust this one, and your command will run.', 'Trust folder').then(pick => { if (pick) manage(); });
        return;
      }
      run(m.command);
    }
  };
  const run = command => {
    if (!terminal || terminal.exitStatus) terminal = vscode.window.createTerminal({ name: 'DevSmash', cwd: folder });
    terminal.show();
    terminal.sendText(command, true);
  };
  context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { if (waiting) run(waiting); waiting = null; }));
  // Lets "Open in VS Code" open the same file at the same line.
  const note = () => {
    const e = vscode.window.activeTextEditor, doc = e?.document.uri.scheme;
    if (process.env.DEV_STUDIO_NOW && (!e || doc === 'file' || doc === 'vscode-remote')) fs.writeFile(process.env.DEV_STUDIO_NOW, JSON.stringify({ folder, file: e?.document.uri.fsPath, line: (e?.selection.active.line ?? 0) + 1 }), () => {});
  };
  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(note), vscode.window.onDidChangeTextEditorSelection(note));
  note();
  fs.watchFile(inbox, { interval: 250 }, check);
  context.subscriptions.push({ dispose: () => fs.unwatchFile(inbox, check) });
  check();
};
