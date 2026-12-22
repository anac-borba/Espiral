// Uso: npm run espiral -- programa.esp [--bytecode]
import { readFileSync } from 'node:fs';
import { executar } from './index.ts';

const arquivo = process.argv[2];
if (!arquivo) {
  console.error('Uso: npm run espiral -- programa.esp [--bytecode]');
  process.exit(2);
}
const r = executar(readFileSync(arquivo, 'utf8'), { gravar: false });
if (process.argv.includes('--bytecode')) console.log(r.bytecode + '\n');
for (const linha of r.saida) console.log(linha);
if (r.erro) {
  console.error('\n' + r.erro.message);
  process.exit(1);
}
