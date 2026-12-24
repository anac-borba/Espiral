import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executar, executarWasm } from '../src/index.ts';
import { programaSorteado } from './apoio/sorteio.ts';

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

const igualAVm = async (fonte: string, contexto = fonte) => {
  const vm = executar(fonte, { gravar: false }), w = await executarWasm(fonte);
  assert.ok(w.compilado, w.compilado ? '' : `${w.motivo}\n${contexto}`);
  assert.deepEqual([w.saida, w.erro], [vm.saida, vm.erro?.message ?? null], contexto);
  return vm;
};

const TEXTOS_E_LISTAS = [
'l = [3, 1, 2]\nl.adicionar(5)\nmostrar(l, l[-1], tamanho(l), l.ordenar(), l.contem(2), l.contem(9), l.posicao(1), l.posicao(8), l.contar(3))',
'l = []\npara i de 1 ate 100\n  l.adicionar(i * i)\nfim\nmostrar(l.tamanho(), l.tamanho, l[99], soma(l), media(l), minimo(l), maximo(l))\nmostrar(l.fatiar(0, 5), l.fatiar(-3), l.fatiar(5, 2), l.fatiar(98, 500), l.fatiar(-500, 2))',
'mostrar([1, 2, 3, 4].reduzir(func(a, b) => a + b, 0), "a,b".dividir(","), "a b c".dividir(), "abc".dividir(""))',
'n = [[1, 2], [3], []]\nn[2].adicionar(9)\nmostrar(n, n[0][1], n == [[1, 2], [3], [9]], n == [[1, 2], [3], []], n.contem([3]), n.inverter(), n.ordenar())\nn[0][1] += 5\nmostrar(n)\na = n[0]\na.adicionar(7)\nmostrar(n, a)',
't = "Olá, mundo 😀!"\nmostrar(t, tamanho(t), t[0], t[-1], t[11], t.tamanho, t.maiusculas(), t.minusculas(), t.fatiar(0, 3), t.fatiar(-2), t.posicao("!"), t.posicao("z"))\npara c em t\n  mostrar(c)\nfim',
'mostrar("ab" * 3, "ab" * 0, "ab" * -1, "a" < "b", "b" <= "a", "a" == "a", "a" != "b", "é" > "z", "x" + 1, 1 + "x", "x" + verdadeiro, "l:" + [1, 2])',
'nomes = ["Zé", "ana", "Élio", "Bia"]\nmostrar(nomes.ordenar(), nomes, nomes.juntar(" e "), nomes.juntar(), nomes.juntar(1))\nmostrar(nomes.mapear(func(n) => n.tamanho()), nomes.filtrar(func(n) => n.contem("a")), nomes.algum(func(n) => n == "ana"), nomes.todos(func(n) => n))',
'l = [5, 3, 9, 1, 7, 7, 2]\nmostrar(l.ordenar(func(a, b) => b - a), l)\np = ["bb", "a", "ccc", "dd", "e"]\nmostrar(p.ordenar(func(a, b) => a.tamanho() - b.tamanho()), p.ordenar(func(x, y) => 0))\nmostrar([1].ordenar(func(a, b) => a - b), l.fatiar(0, 0).ordenar(func(a, b) => a - b))',
'l = [1, 2, 3]\npara x em l\n  l.adicionar(x * 10)\n  l[2] = 99\nfim\nmostrar(l)\nmostrar(l.remover(0), l.remover(-1), l)',
'mostrar([1, 2, 1, 3, 2].unicos(), ["a", "a"].unicos(), [[1], [1], [2]].unicos(), [verdadeiro, falso, verdadeiro].unicos())',
'mostrar([] == [], [] == ["a"], [1] == [1], [1, 2] + [3], ["a"] + [], [verdadeiro] + [falso])',
'func f(l, x)\n  l.adicionar(x)\n  retornar l\nfim\na = f(["q"], "w")\nmostrar(a, a.primeiro(), a.ultimo())',
'func anunciar(n)\n  mostrar("olá {n}")\nfim\nanunciar("Bia")\nfunc sair(n)\n  se n > 2\n    retornar\n  fim\n  mostrar(n)\nfim\nsair(1)\nsair(5)',
'func f()\n  mostrar("dentro")\n  retornar 1\nfim\nmostrar("fora", f())\nl = [1]\nmostrar(l, l.adicionar(2))\nmostrar("{l} {l.adicionar(3)}")',
'mostrar(texto(1.5) + "!", inspecionar("a\\"b"), texto([1, "a".tamanho()]), numero("3,5") + 1, numero(" 7 "), tipo("a"), tipo(1), tipo([1]), tipo(verdadeiro), formatar_numero(3.14159), formatar_numero(2, 3))',
'x = "" ou "padrão"\ny = 0 ou 5\nz = 3 e 4\nw = [] ou [1]\nmostrar(x, y, z, w, nao "", nao [1], nao 0)\nse "a" e 1 e [2]\n  mostrar("ok")\nfim\nse "" ou []\n  mostrar("nunca")\nsenao\n  mostrar("vazio")\nfim',
'b = 3 > 2\nc = b e falso\nmostrar(b, c, b == c)\nenquanto b\n  b = falso\nfim\nmostrar(b)',
'mostrar(intervalo(5), intervalo(2, 6), intervalo(3, 1), intervalo(0.5, 3), intervalo(1, 6).mapear(func(n) => n * n).filtrar(func(n) => n % 2 == 0))',
'mostrar(5.5 % 2, -5.5 % 2, 5 % -3, -4 % 2, 100000000000000000000 % 7, 0.3 % 0.1, 7 % 2.5, 2147483648 % 3, -2147483648 % -1)',
'mostrar("a-b-c".trocar("-", "+"), "  x ".aparar(), "abc".comeca_com("ab"), "abc".termina_com("bc"), "ab".repetir(2), "a1b".contem(1), "x" == 1, 1 == verdadeiro, "a" != 1)',
'l = ["a", "b"]\nl[0] += "z"\nl[-1] = "q" * 2\nmostrar(l)\nl2 = l\nl2 += ["novo"]\nmostrar(l, l2)',
'mostrar([[[[[[[[1]]]]]]]])',
'fator = 3\nmostrar([1, 2].mapear(func(x) => x * fator), [1, 2].mapear(func(x) => [x].mapear(func(y) => x + y)))\nfunc dobro(n)\n  retornar n * 2\nfim\nmostrar([1, 2].mapear(dobro), [3, 4].reduzir(func(a, x) => a + texto(x), "s"))',
'para p em ["a", "b", "c"]\n  se p == "b"\n    continuar\n  fim\n  para q em [1, 2, 3]\n    se q == 2\n      parar\n    fim\n    mostrar(p, q)\n  fim\nfim',
'func palindromo(t)\n  r = ""\n  para c em t\n    r = c + r\n  fim\n  retornar r == t\nfim\nmostrar(palindromo("arara"), palindromo("casa"))',
'mostrar()\nmostrar("")\nmostrar("a", "", "b")\nmostrar("\\{x\\}")', 'mostrar("\ufeffbom")',
'mostrar(maximo(1, 5, 3), minimo(4), soma(1, 2, 3), media(1, 2), soma([0.1, 0.2]))',
'"a".maiusculas()\n[1, 2]\n3\nmostrar("fim")',
];
test('textos e listas: mesma saída da VM', async () => {
  for (const fonte of TEXTOS_E_LISTAS) assert.equal((await igualAVm(fonte)).erro, null, fonte);
  await igualAVm(readFileSync('exemplos/tradutor.esp', 'utf8'));
});

const COM_ERRO = [
'x = 0\nmostrar("a")\nmostrar(1 / x)', 'l = [1, 2]\nmostrar(l[2])', 'l = [1]\nl[5] = 2', 'l = [1]\nmostrar(l[0.5])', 'l = [1]\nmostrar(l[-2])', 'l = [1, 2]\nl.remover(7)', 't = "abc"\nmostrar(t[3])', 't = "abc"\nmostrar(t[1.5])', 'l = [1].fatiar(1)\nmostrar(l.primeiro())', 'mostrar([1].fatiar(1).ultimo())',
'mostrar(numero("abc"))', 'mostrar("a".repetir(-1))', 'mostrar("a".repetir(2000000))', 'mostrar(intervalo(0, 2000000))', 'l = [1].fatiar(1)\nmostrar(soma(l))', 'mostrar(maximo([1].fatiar(1)))', 'mostrar(raiz(-1))', 'func f(l)\n  retornar l[3]\nfim\n\nmostrar(f([1]))', 'mostrar([1, 0].mapear(func(x) => 1 / x))',
];
test('textos e listas: mesma mensagem de erro, na mesma linha', async () => {
  for (const fonte of COM_ERRO) assert.ok((await igualAVm(fonte)).erro, fonte);
});

test('programas sorteados dão o mesmo resultado na VM e no WebAssembly', async () => {
  for (let i = 0; i < 300; i++) { const fonte = programaSorteado(i); await igualAVm(fonte, `semente ${i}\n${fonte}`); }
});

test('o que o WebAssembly não cobre fica na VM, com o motivo', async () => {
  const casos = ['se falso\n  x = 1\nfim\nmostrar(x)', 'func f()\n  retornar g\nfim\nmostrar(f())\ng = 1', 'mostrar(f())\nfunc f()\n  retornar 1\nfim', 'l = [1, "a"]\nmostrar(l)', 'x = 1\nx = "a"\nmostrar(x)', 'o = {a: 1}\nmostrar(o.a)', 'para x em [1]\nfim\nmostrar(x)', 'l = [[1]]\nl.adicionar(l)', 'x = nulo\nmostrar(x)', 'mostrar([1].encontrar(func(x) => x > 3))','func f(x)\n  mostrar(x)\nfim\nmostrar(f(1))', 'func f()\n  f = 2\n  retornar f\nfim\nmostrar(f())',
    'lembrar n = 0\nciclo ate n == 2\n  n += 1\nfim'];
  for (const fonte of casos) {
    const w = await executarWasm(fonte);
    assert.equal(w.compilado, false, fonte);
    assert.ok(!w.compilado && w.motivo.length > 0);
  }
});
