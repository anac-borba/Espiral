import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createMessageConnection, StreamMessageReader, StreamMessageWriter } from 'vscode-jsonrpc/node';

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

test('servidor LSP: segue os arquivos importados, no disco e abertos no editor', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'espiral-'));
  writeFileSync(join(pasta, 'mapa.esp'), 'lua = "Polo"\n');
  const uri = pathToFileURL(join(pasta, 'viagem.esp')).href, uriMapa = pathToFileURL(join(pasta, 'mapa.esp')).href;
  const proc = spawn(process.execPath, ['dist/servidor.js', '--stdio']);
  const c = createMessageConnection(new StreamMessageReader(proc.stdout), new StreamMessageWriter(proc.stdin));
  const chegou = [], esperando = [];
  c.onNotification('textDocument/publishDiagnostics', (d) => { if (d.uri === uri) { chegou.push(d.diagnostics); esperando.shift()?.(); } });
  const proximo = (n) => (chegou.length >= n ? chegou[n - 1] : new Promise((ok) => esperando.push(() => ok(chegou[n - 1]))));
  c.listen();
  await c.sendRequest('initialize', { processId: null, rootUri: null, capabilities: {} });
  c.sendNotification('initialized', {});
  c.sendNotification('textDocument/didOpen', { textDocument: { uri, languageId: 'espiral', version: 1, text: 'importar "mapa.esp"\nmostrar(lua)\n' } });
  assert.deepEqual(await proximo(1), []);
  c.sendNotification('textDocument/didOpen', { textDocument: { uri: uriMapa, languageId: 'espiral', version: 1, text: 'sol = 1\n' } });
  const [d] = await proximo(2);
  assert.match(d.message, /"lua" não existe/);
  c.dispose();
  proc.kill();
});
