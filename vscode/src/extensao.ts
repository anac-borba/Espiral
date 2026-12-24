import * as path from 'node:path';
import * as vscode from 'vscode';
import { LanguageClient, TransportKind, type LanguageClientOptions, type ServerOptions } from 'vscode-languageclient/node';
import { leitorDeDisco } from '../../src/arquivos.ts';
import { executarPerguntando } from '../../src/index.ts';
import { SessaoEspiral } from './sessao.ts';

const perguntar = async (texto: string) => (await vscode.window.showInputBox({ prompt: texto, ignoreFocusOut: true })) ?? null;

let cliente: LanguageClient | undefined;
const idioma: 'pt' | 'en' = /^pt/i.test(vscode.env.language) ? 'pt' : 'en';

export function activate(contexto: vscode.ExtensionContext) {
  const modulo = contexto.asAbsolutePath(path.join('dist', 'servidor.js'));
  const servidor: ServerOptions = {
    run: { module: modulo, transport: TransportKind.ipc },
    debug: { module: modulo, transport: TransportKind.ipc },
  };
  const opcoes: LanguageClientOptions = { documentSelector: [{ language: 'espiral' }] };
  cliente = new LanguageClient('espiral', 'Espiral', servidor, opcoes);
  cliente.start();

  const saida = vscode.window.createOutputChannel('Espiral');
  contexto.subscriptions.push(vscode.commands.registerCommand('espiral.rodar', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const arquivo = editor.document.fileName;
    const mostrar = (linhas: string[]) => { saida.clear(); linhas.forEach((l) => saida.appendLine(l)); };
    const r = await executarPerguntando(
      editor.document.getText(),
      { gravar: false, semente: Date.now() % 100000, arquivo, ler: leitorDeDisco(arquivo) },
      (texto, ate) => { mostrar(ate.saida); saida.show(true); return perguntar(texto); },
    );
    mostrar(r.saida);
    if (r.erro) saida.appendLine(`\n${r.erro.em(idioma)}`);
    saida.show(true);
  }));

  contexto.subscriptions.push(vscode.debug.registerDebugAdapterDescriptorFactory('espiral', {
    createDebugAdapterDescriptor: () => new vscode.DebugAdapterInlineImplementation(new AdaptadorEspiral()),
  }));
  contexto.subscriptions.push(vscode.debug.registerDebugConfigurationProvider('espiral', {
    resolveDebugConfiguration(_pasta, config) {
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
  private sessao = new SessaoEspiral((m) => this.emissor.fire(m as vscode.DebugProtocolMessage), undefined, idioma, perguntar);
  handleMessage(m: vscode.DebugProtocolMessage) { this.sessao.receber(m as never); }
  dispose() { this.emissor.dispose(); }
}

export function deactivate() { return cliente?.stop(); }
