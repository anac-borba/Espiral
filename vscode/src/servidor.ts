import {
  CompletionItemKind, createConnection, DiagnosticSeverity, MarkupKind, ProposedFeatures, SymbolKind,
  TextDocumentSyncKind, TextDocuments, type CompletionItem,
} from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { leitorDeDisco } from '../../src/arquivos.ts';
import { completar, definicao, dica, simbolos, verificar } from '../../src/analise.ts';
import { formatar } from '../../src/formatador.ts';
import { traduzir, type Idioma } from '../../src/ingles.ts';

const conexao = createConnection(ProposedFeatures.all);
const documentos = new TextDocuments(TextDocument);

let idioma: Idioma = 'pt';

conexao.onInitialize((p) => {
  idioma = /^pt/i.test(p.locale ?? 'pt') ? 'pt' : 'en';
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      completionProvider: { triggerCharacters: ['.'] },
      hoverProvider: true,
      definitionProvider: true,
      documentSymbolProvider: true,
      documentFormattingProvider: true,
    },
    serverInfo: { name: 'espiral', version: '0.1.0' },
  };
});

const caminhoDe = (uri: string) => (uri.startsWith('file:') ? fileURLToPath(uri) : null);
/** Arquivos importados: o que está aberto no editor vale mais que o que está salvo no disco. */
function origem(doc: TextDocument) {
  const arquivo = caminhoDe(doc.uri);
  if (!arquivo) return {};
  const abrir = (c: string) => documentos.all().find((d) => caminhoDe(d.uri) === c)?.getText() ?? readFileSync(c, 'utf8');
  return { arquivo, ler: leitorDeDisco(arquivo, abrir) };
}

const intervaloDaLinha = (doc: TextDocument, linha: number) => {
  const texto = doc.getText().split('\n')[linha - 1] ?? '';
  const inicio = texto.length - texto.trimStart().length;
  return { start: { line: linha - 1, character: inicio }, end: { line: linha - 1, character: Math.max(inicio + 1, texto.trimEnd().length) } };
};

function diagnosticar(doc: TextDocument) {
  const diagnostics = verificar(doc.getText(), origem(doc)).map((d) => ({
    range: intervaloDaLinha(doc, d.linha),
    message: traduzir(d.mensagem, idioma),
    severity: d.gravidade === 'erro' ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning,
    source: 'espiral',
  }));
  conexao.sendDiagnostics({ uri: doc.uri, diagnostics });
}
documentos.onDidChangeContent((e) => {
  diagnosticar(e.document);
  for (const d of documentos.all()) if (d.uri !== e.document.uri && /^\s*importar\b/m.test(d.getText())) diagnosticar(d);
});

conexao.onCompletion((p): CompletionItem[] => {
  const doc = documentos.get(p.textDocument.uri);
  if (!doc) return [];
  const tipos = { palavra: CompletionItemKind.Keyword, funcao: CompletionItemKind.Function, variavel: CompletionItemKind.Variable, metodo: CompletionItemKind.Method };
  return completar(doc.getText(), p.position.line + 1, p.position.character, origem(doc)).map((s) => ({ label: s.rotulo, kind: tipos[s.tipo], detail: s.detalhe }));
});

conexao.onHover((p) => {
  const doc = documentos.get(p.textDocument.uri);
  const texto = doc && dica(doc.getText(), p.position.line + 1, p.position.character, origem(doc));
  return texto ? { contents: { kind: MarkupKind.Markdown, value: texto } } : null;
});

conexao.onDefinition((p) => {
  const doc = documentos.get(p.textDocument.uri);
  const linha = doc && definicao(doc.getText(), p.position.line + 1, p.position.character, origem(doc));
  return linha ? { uri: p.textDocument.uri, range: intervaloDaLinha(doc!, linha) } : null;
});

conexao.onDocumentSymbol((p) => {
  const doc = documentos.get(p.textDocument.uri);
  if (!doc) return [];
  return simbolos(doc.getText()).filter((s) => s.tipo !== 'parametro').map((s) => ({
    name: s.nome, detail: s.detalhe,
    kind: s.tipo === 'funcao' ? SymbolKind.Function : s.tipo === 'lembrado' ? SymbolKind.Constant : SymbolKind.Variable,
    range: intervaloDaLinha(doc, s.linha), selectionRange: intervaloDaLinha(doc, s.linha),
  }));
});

conexao.onDocumentFormatting((p) => {
  const doc = documentos.get(p.textDocument.uri);
  if (!doc) return [];
  const novo = formatar(doc.getText());
  if (novo === doc.getText()) return [];
  return [{ range: { start: { line: 0, character: 0 }, end: doc.positionAt(doc.getText().length) }, newText: novo }];
});

documentos.listen(conexao);
conexao.listen();
