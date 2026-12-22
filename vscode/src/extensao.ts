import * as path from 'node:path';
import * as vscode from 'vscode';
import { LanguageClient, TransportKind, type LanguageClientOptions, type ServerOptions } from 'vscode-languageclient/node';
import { executar } from '../../src/index.ts';
import { SessaoEspiral } from './sessao.ts';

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

  // Depurador: pontos de parada, passo a passo e passo para trás, com as variáveis de cada passo.
  contexto.subscriptions.push(vscode.debug.registerDebugAdapterDescriptorFactory('espiral', {
    createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new AdaptadorEspiral()),
  }));
  contexto.subscriptions.push(vscode.debug.registerDebugConfigurationProvider('espiral', {
    resolveDebugConfiguration(_pasta, config) {
      // F5 sem launch.json: depura o arquivo aberto.
      if (!config.type && !config.request && !config.name) {
        const editor = vscode.window.activeTextEditor;
        if (editor?.document.languageId !== 'espiral') return undefined;
        return { type: 'espiral', request: 'launch', name: 'Depurar arquivo Espiral', programa: editor.document.fileName, pararNaEntrada: true };
      }
      if (!config.programa) config.programa = vscode.window.activeTextEditor?.document.fileName;
      return config;
    },
  }));
}

class AdaptadorEspiral implements vscode.DebugAdapter {
  private emissor = new vscode.EventEmitter<vscode.DebugProtocolMessage>();
  readonly onDidSendMessage = this.emissor.event;
  private sessao = new SessaoEspiral((m) => this.emissor.fire(m as vscode.DebugProtocolMessage));
  handleMessage(m: vscode.DebugProtocolMessage) { this.sessao.receber(m as never); }
  dispose() { this.emissor.dispose(); }
}

export function deactivate() { return cliente?.stop(); }
