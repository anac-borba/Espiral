import * as path from 'node:path';
import * as vscode from 'vscode';
import { LanguageClient, TransportKind, type LanguageClientOptions, type ServerOptions } from 'vscode-languageclient/node';
import { executar } from '../../src/index.ts';

let cliente: LanguageClient | undefined;

export function activate(contexto: vscode.ExtensionContext) {
  const modulo = contexto.asAbsolutePath(path.join('dist', 'servidor.js'));
  const servidor: ServerOptions = {
    run: { module: modulo, transport: TransportKind.ipc },
    debug: { module: modulo, transport: TransportKind.ipc },
  };
  const opcoes: LanguageClientOptions = { documentSelector: [{ language: 'espiral' }] };
  cliente = new LanguageClient('espiral', 'Espiral', servidor, opcoes);
  cliente.start();

  // "Espiral: rodar o arquivo atual" mostra a saída num painel.
  const saida = vscode.window.createOutputChannel('Espiral');
  contexto.subscriptions.push(vscode.commands.registerCommand('espiral.rodar', () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const r = executar(editor.document.getText(), { gravar: false, semente: Date.now() % 100000 });
    saida.clear();
    r.saida.forEach((l) => saida.appendLine(l));
    if (r.erro) saida.appendLine(`\n${r.erro.message}`);
    saida.show(true);
  }));
}

export function deactivate() { return cliente?.stop(); }
