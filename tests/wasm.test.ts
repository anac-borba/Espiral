import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executar, executarWasm } from '../src/index.ts';

// Cada programa roda na VM e no WebAssembly; a saída tem que ser idêntica.
const PROGRAMAS: Record<string, string> = {
  aritmetica: 'mostrar(1 + 2 * 3, 10 / 4, 7 % 3, -7 % 3, 7 % -3, 2.5 * 2)',
  comparacoes: 'mostrar(1 < 2, 2 <= 1, 3 == 3, 3 != 3, nao (1 > 2), verdadeiro e falso, falso ou verdadeiro)',
  variaveis: 'x = 10\nx += 5\nx -= 3\nx *= 2\nx /= 4\nmostrar(x)',
  se: 'para i de 1 ate 6\n  se i % 3 == 0\n    mostrar("{i} fizz")\n  senao se i % 2 == 0\n    mostrar("{i} par")\n  senao\n    mostrar(i)\n  fim\nfim',
  enquanto: 'n = 27\npassos = 0\nenquanto n != 1\n  se n % 2 == 0\n    n = n / 2\n  senao\n    n = 3 * n + 1\n  fim\n  passos += 1\nfim\nmostrar("collatz(27) em {passos} passos")',
  pararContinuar: 's = 0\npara i de 1 ate 10\n  se i % 2 == 0\n    continuar\n  fim\n  se i > 7\n    parar\n  fim\n  s += i\nfim\nmostrar(s)',
  passoNegativo: 'para i de 10 ate 1 passo -3\n  mostrar(i)\nfim',
  recursao: 'func fib(n)\n  se n < 2\n    retornar n\n  fim\n  retornar fib(n - 1) + fib(n - 2)\nfim\nmostrar("fib(20) = {fib(20)}")',
  globais: 'total = 0\nfunc somar(v)\n  total += v\n  retornar total\nfim\nsomar(3)\nsomar(4)\nmostrar(total)',
  matematica: 'mostrar(raiz(16), absoluto(-3), piso(2.7), teto(2.1), minimo(4, 2, 9), maximo(4, 2, 9), potencia(2, 10), arredondar(3.14159, 2))',
  primos: 'func primo(n)\n  se n < 2\n    retornar 0\n  fim\n  d = 2\n  enquanto d * d <= n\n    se n % d == 0\n      retornar 0\n    fim\n    d += 1\n  fim\n  retornar 1\nfim\nc = 0\npara i de 1 ate 1000\n  c += primo(i)\nfim\nmostrar("{c} primos até 1000")',
};

for (const [nome, fonte] of Object.entries(PROGRAMAS)) {
  test(`WebAssembly igual à VM: ${nome}`, async () => {
    const vm = executar(fonte);
    assert.equal(vm.erro, null, vm.erro?.message);
    const w = await executarWasm(fonte);
    assert.ok(w.compilado, w.compilado ? '' : w.motivo);
    assert.equal(w.erro, null);
    assert.deepEqual(w.saida, vm.saida);
  });
}

test('WebAssembly detecta os mesmos erros', async () => {
  for (const [fonte, msg] of [
    ['x = 0\nmostrar(1 / x)', 'divisão por zero'],
    ['mostrar(5 % 0)', 'divisão por zero'],
    ['para i de 1 ate 3 passo 0\n  mostrar(i)\nfim', 'passo'],
    ['mostrar(raiz(-1))', 'raiz'],
  ]) {
    const w = await executarWasm(fonte);
    assert.ok(w.compilado && w.erro?.includes(msg), `${fonte} → ${JSON.stringify(w)}`);
  }
  const laco = await executarWasm('enquanto verdadeiro\n  x = 1\nfim', { maxPassos: 10_000 });
  assert.ok(laco.compilado && laco.erro?.includes('laço infinito'));
});

test('o que o WebAssembly não cobre fica na VM, com o motivo', async () => {
  for (const fonte of ['l = [1, 2]\nmostrar(l)', 'nome = "Ana"\nmostrar(nome)', 'lembrar n = 0\nciclo ate n == 2\n  n += 1\nfim']) {
    const w = await executarWasm(fonte);
    assert.equal(w.compilado, false);
    assert.ok(!w.compilado && w.motivo.length > 0);
  }
});
