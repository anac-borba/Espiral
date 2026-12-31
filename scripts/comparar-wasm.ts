import { executar, executarWasm } from '../src/index.ts';

const PROGRAMAS: [string, string][] = [
  ['fib(25) recursivo', 'func fib(n)\n  se n < 2\n    retornar n\n  fim\n  retornar fib(n - 1) + fib(n - 2)\nfim\nmostrar(fib(25))'],
  ['primos até 20.000', 'func primo(n)\n  se n < 2\n    retornar 0\n  fim\n  d = 2\n  enquanto d * d <= n\n    se n % d == 0\n      retornar 0\n    fim\n    d += 1\n  fim\n  retornar 1\nfim\nc = 0\npara i de 1 ate 20000\n  c += primo(i)\nfim\nmostrar(c)'],
  ['Collatz de 1 a 3.000', 'total = 0\npara k de 1 ate 3000\n  n = k\n  enquanto n != 1\n    se n % 2 == 0\n      n = n / 2\n    senao\n      n = 3 * n + 1\n    fim\n    total += 1\n  fim\nfim\nmostrar(total)'],
  ['crivo de primos até 200.000', 'n = 200000\ncrivo = intervalo(n + 1).mapear(func(i) => i > 1)\ni = 2\nenquanto i * i <= n\n  se crivo[i]\n    para j de i * i ate n passo i\n      crivo[j] = falso\n    fim\n  fim\n  i += 1\nfim\nmostrar(crivo.contar(verdadeiro))'],
  ['ordenar 20.000 números com função', 'l = []\nx = 1\npara i de 1 ate 20000\n  x = (x * 1103 + 7) % 65537\n  l.adicionar(x)\nfim\no = l.ordenar(func(a, b) => b - a)\nmostrar(o[0], o[-1])'],
  ['cifra em 50.000 letras', 'alfabeto = "abcdefghijklmnopqrstuvwxyz"\ntexto_claro = "o sol explode em vinte e dois minutos " * 1350\ncifrado = ""\npara c em texto_claro\n  p = alfabeto.posicao(c)\n  se p < 0\n    cifrado += c\n  senao\n    cifrado += alfabeto[(p + 3) % 26]\n  fim\nfim\nmostrar(tamanho(cifrado), cifrado.fatiar(0, 20))'],
  ['300.000 chamadas a um contador guardado', 'func contador()\n  n = 0\n  func proximo(v)\n    n += v\n    retornar n\n  fim\n  retornar proximo\nfim\nc = contador()\npara i de 1 ate 300000\n  c(i)\nfim\nmostrar(c(0))'],
  ['20.000 erros capturados', 's = 0\npara i de 1 ate 20000\n  tentar\n    s += 10 / (i % 2)\n  capturar\n    s -= 1\n  fim\nfim\nmostrar(s)'],
  ['100 planetas em 1.000 ciclos', 'planetas = intervalo(100).mapear(func(i) => {x: i, y: 0, vx: 0, vy: 1 + i / 100})\nciclo ate ciclo_atual() == 1000\n  para p em planetas\n    d = p.x * p.x + p.y * p.y + 1\n    p.vx -= p.x / d\n    p.vy -= p.y / d\n    p.x += p.vx * 0.1\n    p.y += p.vy * 0.1\n  fim\nfim\nmostrar(arredondar(planetas[7].x, 6), arredondar(planetas[99].y, 6))'],
];

const melhor = async (f: () => Promise<unknown> | unknown, n = 5) => {
  let m = Infinity;
  for (let i = 0; i < n; i++) { const t = performance.now(); await f(); m = Math.min(m, performance.now() - t); }
  return m;
};

console.log('| Programa | VM | WebAssembly | Mais rápido |');
console.log('| --- | --- | --- | --- |');
for (const [nome, fonte] of PROGRAMAS) {
  const opc = { gravar: false, maxPassos: 1e9, passosPorCiclo: 1e9 };
  const vm = executar(fonte, opc);
  const w = await executarWasm(fonte, { maxPassos: 1e9, passosPorCiclo: 1e9 });
  if (vm.erro || !w.compilado || w.erro || w.saida.join() !== vm.saida.join()) throw new Error(`${nome}: resultados diferentes`);
  const tVm = await melhor(() => executar(fonte, opc), 3);
  const tW = await melhor(() => executarWasm(fonte, { maxPassos: 1e9, passosPorCiclo: 1e9 }));
  console.log(`| ${nome} | ${tVm.toFixed(0)} ms | ${tW.toFixed(1)} ms | ${(tVm / tW).toFixed(0)}× |`);
}
