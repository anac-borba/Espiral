// espiral                          terminal interativo
// espiral programa.esp             executa (--bytecode mostra o bytecode, --semente N fixa os sorteios,
//                                  --wasm compila para WebAssembly quando o programa permite)
// espiral verificar programa.esp   procura erros sem executar
// espiral formatar programa.esp    mostra o código formatado (--escrever grava no arquivo)
import { readFileSync, writeFileSync } from 'node:fs';
import { verificar } from './analise.ts';
import { formatar } from './formatador.ts';
import { executar, executarWasm } from './index.ts';
import { iniciarRepl } from './repl.ts';

const args = process.argv.slice(2);
const ler = (f?: string) => {
  if (!f) { console.error('Faltou o arquivo .esp'); process.exit(2); }
  return readFileSync(f, 'utf8');
};

if (!args.length) iniciarRepl();
else if (args[0] === 'verificar') {
  const ds = verificar(ler(args[1]));
  for (const d of ds) console.log(`${args[1]}:${d.linha}: ${d.gravidade === 'erro' ? 'erro' : 'aviso'}: ${d.mensagem}`);
  if (!ds.length) console.log('Nenhum problema encontrado.');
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
    if (r.erro) { console.error('\n' + r.erro.message); process.exit(1); }
  } else {
    for (const linha of w.saida) console.log(linha);
    if (w.erro) { console.error('\n' + w.erro); process.exit(1); }
  }
} else {
  const i = args.indexOf('--semente');
  const r = executar(ler(args[0]), { gravar: false, semente: i >= 0 ? Number(args[i + 1]) : 22 });
  if (args.includes('--bytecode')) console.log(r.bytecode + '\n');
  for (const linha of r.saida) console.log(linha);
  if (r.erro) { console.error('\n' + r.erro.message); process.exit(1); }
}
