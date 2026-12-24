import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { leitorDeDisco } from './arquivos.ts';
import { ErroEspiral } from './erros.ts';
import { ligar } from './modulos.ts';
import { Parser } from './parser.ts';
import { perguntarNoTerminal } from './perguntar.ts';
import { VM } from './vm.ts';

/** Quantos blocos ficam abertos no texto (para saber se o usuário ainda está digitando um bloco). */
export function blocosAbertos(fonte: string): number {
  let n = 0;
  for (const bruta of fonte.split('\n')) {
    const l = bruta.replace(/#.*$/, '').replace(/"(?:\\.|[^"\\])*"/g, '""').trim();
    const palavras = l.split(/[^\p{L}_]+/u).filter(Boolean).map((w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    if (['se', 'enquanto', 'para', 'ciclo', 'tentar'].includes(palavras[0])) n++;
    if (/\bfunc\b/.test(l) && !l.includes('=>')) n++;
    n -= palavras.filter((w) => w === 'fim').length;
  }
  return n;
}

/** Prepara uma entrada do REPL: uma expressão solta tem o valor mostrado, como num console. */
export function prepararEntrada(fonte: string): string {
  try {
    const p = Parser.analisar(fonte);
    if (p.corpo.length === 1 && p.corpo[0].tipo === 'expr') {
      const e = p.corpo[0].expr;
      const ehMostrar = e.tipo === 'chamada' && e.alvo.tipo === 'nome' && e.alvo.nome === 'mostrar';
      if (!ehMostrar) return `mostrar(inspecionar(${fonte.trim()}))`;
    }
  } catch { /* o erro aparece na execução */ }
  return fonte;
}

export function iniciarRepl() {
  const vm = new VM({ gravar: false, semente: Date.now() % 100000, aoEscrever: (l) => console.log(l), perguntar });
  const ler = leitorDeDisco(join(process.cwd(), 'terminal'));
  let buffer = '';
  /** O terminal interativo já escuta o teclado: ele solta a entrada enquanto a pergunta espera. */
  function perguntar(texto: string): string | null {
    if (!process.stdin.isTTY) return null;
    process.stdin.pause();
    process.stdin.setRawMode(false);
    try { return perguntarNoTerminal(texto); } finally { process.stdin.setRawMode(true); process.stdin.resume(); }
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: '◌ ' });
  console.log('Espiral · terminal interativo. Digite código, "sair" para terminar.\n');
  rl.prompt();
  rl.on('line', (linha) => {
    if (!buffer && linha.trim() === 'sair') { rl.close(); return; }
    buffer += (buffer ? '\n' : '') + linha;
    if (blocosAbertos(buffer) > 0) { rl.setPrompt('… '); rl.prompt(); return; }
    try {
      vm.executar(ligar(prepararEntrada(buffer), { ler }).proto);
    } catch (e) {
      if (e instanceof ErroEspiral) console.log(`\x1b[31m${e.message}\x1b[0m`);
      else throw e;
    }
    buffer = '';
    rl.setPrompt('◌ ');
    rl.prompt();
  });
}
