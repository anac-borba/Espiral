import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { verificar } from './analise.ts';
import { leitorDeDisco } from './arquivos.ts';
import { formatar } from './formatador.ts';
import { desmontar, ErroEspiral, executar, executarWasm, ligar, relatorio } from './index.ts';
import { traduzir, type Idioma } from './ingles.ts';
import { perguntarNoTerminal } from './perguntar.ts';
import { iniciarRepl } from './repl.ts';

const todos = process.argv.slice(2);
const idioma: Idioma = todos.includes('--en') || /^en/i.test(process.env.LANG ?? '') ? 'en' : 'pt';
const args = todos.filter((a) => a !== '--en');
const ler = (f?: string) => {
  if (!f) { console.error('Faltou o arquivo .esp'); process.exit(2); }
  return readFileSync(f, 'utf8');
};
const origem = (f: string) => ({ arquivo: resolve(f), ler: leitorDeDisco(resolve(f)) });
/** Roda na máquina virtual, mostrando cada linha na hora em que o programa a escreve. */
function rodar(f: string, semente?: number, perfil = false) {
  const r = executar(ler(f), { ...origem(f), perfil, gravar: false, semente: semente ?? 22, aoEscrever: (l) => console.log(l), perguntar: perguntarNoTerminal });
  if (r.perfil) {
    const linhas = new Map<string, string[]>();
    console.log('\n' + relatorio(r.perfil, (arquivo, linha) => {
      const nome = arquivo ?? f;
      if (!linhas.has(nome)) linhas.set(nome, ler(resolve(f, '..', arquivo ?? resolve(f))).split('\n'));
      return linhas.get(nome)![linha - 1] ?? '';
    }));
  }
  if (r.erro) { console.error('\n' + r.erro.em(idioma)); process.exit(1); }
}

if (!args.length) iniciarRepl();
else if (args[0] === 'verificar') {
  const ds = verificar(ler(args[1]), origem(args[1]));
  for (const d of ds) console.log(`${args[1]}:${d.linha}: ${d.gravidade === 'erro' ? (idioma === 'en' ? 'error' : 'erro') : idioma === 'en' ? 'warning' : 'aviso'}: ${traduzir(d.mensagem, idioma)}`);
  if (!ds.length) console.log(idioma === 'en' ? 'No problems found.' : 'Nenhum problema encontrado.');
  process.exit(ds.some((d) => d.gravidade === 'erro') ? 1 : 0);
} else if (args[0] === 'formatar') {
  const novo = formatar(ler(args[1]));
  if (args.includes('--escrever')) writeFileSync(args[1], novo);
  else process.stdout.write(novo);
} else if (args.includes('--wasm')) {
  const w = await executarWasm(ler(args[0]));
  if (!w.compilado) {
    console.error(`Não deu para compilar para WebAssembly (linha ${w.linha}: ${w.motivo}); rodando na VM.`);
    rodar(args[0]);
  } else {
    for (const linha of w.saida) console.log(linha);
    if (w.falha) { console.error('\n' + w.falha.em(idioma)); process.exit(1); }
  }
} else {
  const i = args.indexOf('--semente');
  if (args.includes('--bytecode')) {
    try { console.log(desmontar(ligar(ler(args[0]), origem(args[0])).proto) + '\n'); } catch (e) { if (!(e instanceof ErroEspiral)) throw e; }
  }
  rodar(args[0], i >= 0 ? Number(args[i + 1]) : undefined, args.includes('--perfil'));
}
