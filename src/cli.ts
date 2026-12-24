import { readFileSync, writeFileSync } from 'node:fs';
import { verificar } from './analise.ts';
import { formatar } from './formatador.ts';
import { executar, executarWasm } from './index.ts';
import { traduzir, type Idioma } from './ingles.ts';
import { iniciarRepl } from './repl.ts';

const todos = process.argv.slice(2);
const idioma: Idioma = todos.includes('--en') || /^en/i.test(process.env.LANG ?? '') ? 'en' : 'pt';
const args = todos.filter((a) => a !== '--en');
const ler = (f?: string) => {
  if (!f) { console.error('Faltou o arquivo .esp'); process.exit(2); }
  return readFileSync(f, 'utf8');
};

if (!args.length) iniciarRepl();
else if (args[0] === 'verificar') {
  const ds = verificar(ler(args[1]));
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
    const r = executar(ler(args[0]), { gravar: false });
    for (const linha of r.saida) console.log(linha);
    if (r.erro) { console.error('\n' + r.erro.em(idioma)); process.exit(1); }
  } else {
    for (const linha of w.saida) console.log(linha);
    if (w.erro) { console.error('\n' + w.erro); process.exit(1); }
  }
} else {
  const i = args.indexOf('--semente');
  const r = executar(ler(args[0]), { gravar: false, semente: i >= 0 ? Number(args[i + 1]) : 22 });
  if (args.includes('--bytecode')) console.log(r.bytecode + '\n');
  for (const linha of r.saida) console.log(linha);
  if (r.erro) { console.error('\n' + r.erro.em(idioma)); process.exit(1); }
}
