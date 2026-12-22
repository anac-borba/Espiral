// Conversa com o servidor de linguagem pelo protocolo LSP, como um editor faria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createMessageConnection, StreamMessageReader, StreamMessageWriter } from 'vscode-jsonrpc/node.js';

test('servidor LSP: diagnósticos, autocompletar, dica, definição e formatação', async () => {
  const proc = spawn(process.execPath, ['dist/servidor.js', '--stdio']);
  const c = createMessageConnection(new StreamMessageReader(proc.stdout), new StreamMessageWriter(proc.stdin));
  const diagnosticos = new Promise((ok) => c.onNotification('textDocument/publishDiagnostics', ok));
  c.listen();
  const init = await c.sendRequest('initialize', { processId: null, rootUri: null, capabilities: {} });
  assert.ok(init.capabilities.hoverProvider && init.capabilities.documentFormattingProvider);
  c.sendNotification('initialized', {});
  const uri = 'file:///teste.esp';
  const texto = 'lembrar achados = []\nx = "a" - 1\nachados.adicionar(x)\n';
  c.sendNotification('textDocument/didOpen', { textDocument: { uri, languageId: 'espiral', version: 1, text: texto } });
  const d = await diagnosticos;
  assert.equal(d.diagnostics.length, 1);
  assert.equal(d.diagnostics[0].range.start.line, 1);
  assert.match(d.diagnostics[0].message, /"-" com texto e número/);

  const comp = await c.sendRequest('textDocument/completion', { textDocument: { uri }, position: { line: 2, character: 8 } });
  assert.ok(comp.some((i) => i.label === 'adicionar'));
  const hover = await c.sendRequest('textDocument/hover', { textDocument: { uri }, position: { line: 2, character: 2 } });
  assert.match(hover.contents.value, /lembrado/);
  const def = await c.sendRequest('textDocument/definition', { textDocument: { uri }, position: { line: 2, character: 2 } });
  assert.equal(def.range.start.line, 0);
  const fmt = await c.sendRequest('textDocument/formatting', { textDocument: { uri }, options: { tabSize: 2, insertSpaces: true } });
  assert.equal(fmt.length, 0, 'já está formatado');
  c.dispose();
  proc.kill();
});
