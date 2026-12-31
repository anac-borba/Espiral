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

const OBJETOS_E_CICLOS = [
'o = {nome: "Lua", raio: 2.5, viva: falso, luas: [1, 2]}\nmostrar(o, o.nome, o["raio"], o.viva, o.luas[1], tamanho(o), tipo(o), chaves(o), tem_campo(o, "raio"), tem_campo(o, "massa"))\no.raio += 1\no["nome"] = "Fobos"\no.nome += "!"\no.luas.adicionar(7)\nmostrar("{o}", o == {nome: "Fobos!", raio: 3.5, viva: falso, luas: [1, 2, 7]}, o != o, nao o)\npara c em o\n  mostrar(c)\nfim',
'func criar(x, y)\n  retornar {x: x, y: y}\nfim\nfunc mover(p, d)\n  p.x += d.x\n  p.y += d.y\nfim\na = criar(1, 2)\nb = a\nmover(a, {x: 10, y: 20})\nmostrar(a, b, a == b, valores(a), soma(valores(b)))',
'ps = [{n: "Zé", i: 30}, {n: "ana", i: 25}, {n: "Bia", i: 41}]\nmostrar(ps.ordenar(func(a, b) => a.i - b.i), ps.mapear(func(p) => p.n), ps.filtrar(func(p) => p.i > 26).tamanho(), ps.reduzir(func(s, p) => s + p.i, 0))\nps[0].i = 1\nps.adicionar({n: "ana", i: 25})\nmostrar(ps[0], ps[-1].n, ps.unicos(), ps.contem({n: "Bia", i: 41}), ps.posicao({n: "x", i: 0}), ps.ordenar(), ps)',
'g = {a: {b: {c: [1, {d: 2}.d]}}}\ng.a.b.c[0] = 5\nh = g.a\nh.b.c.adicionar(9)\nmostrar(g, g.a.b == h.b, {tamanho: 3}.tamanho, {a: 1} e {a: 2}, {a: {b: {c: {d: {e: {f: {g: {h: 1}}}}}}}})',
'x = 0\nciclo ate x > 3\n  y = x * 2\n  x += 1\n  mostrar(ciclo_atual(), x, y)\nfim\nmostrar(ciclo_atual())',
'ciclo ate total >= 10\n  lembrar total = 0\n  lembrar visitas = ["a"]\n  total += ciclo_atual()\n  visitas.adicionar("v{total}")\n  se total == 3\n    supernova\n  fim\n  mostrar(total)\nfim\nmostrar(total, visitas)',
'ciclo\n  lembrar n = 0\n  n += 1\n  para i de 1 ate 5\n    se i == 3\n      supernova\n    fim\n    se n == 4\n      escapar\n    fim\n    mostrar(n, i)\n  fim\nfim\nmostrar("fim {n}")',
'func contar(ate_onde)\n  ciclo\n    lembrar c = 0\n    c += 1\n    se c > ate_onde\n      retornar c * ciclo_atual()\n    fim\n  fim\n  retornar 0\nfim\nciclo ate ciclo_atual() == 3\n  mostrar(contar(2), ciclo_atual(), contar(4))\nfim\nmostrar(ciclo_atual())',
'a = 0\nciclo ate a == 3\n  a += 1\n  b = 0\n  ciclo ate b == 2\n    b += 1\n    mostrar(a, b, ciclo_atual())\n  fim\n  mostrar(ciclo_atual())\nfim',
'para i de 1 ate 3\n  ciclo ate ciclo_atual() == 2\n    lembrar s = i * 100\n    s += 1\n    mostrar(i, s)\n  fim\nfim\nfunc f()\n  lembrar k = 5\n  lembrar k = 6\n  k += 1\n  retornar k\nfim\nmostrar(f(), f())',
'para i de 1 ate 20\n  mostrar(aleatorio(1, 6), aleatorio(0, 1) == 1 ou aleatorio(5, 9) > 6)\nfim',
'foguete = {posicao: 0, combustivel: 5}\nciclo ate foguete.combustivel <= 0\n  foguete.posicao += aleatorio(1, 3)\n  foguete.combustivel -= 1\n  mostrar("{ciclo_atual()}: {foguete}")\nfim',
];
test('objetos, ciclos e sorteios: mesma saída da VM', async () => {
  for (const fonte of OBJETOS_E_CICLOS) assert.equal((await igualAVm(fonte)).erro, null, fonte);
  assert.match((await igualAVm('ciclo\n  x = 1\nfim')).erro!.message, /10000 voltas/);
  assert.ok((await igualAVm('o = {l: [1]}\nciclo\n  mostrar(o.l[ciclo_atual() - 1])\nfim')).erro);
});

test('o sol explode na máquina virtual, que conta passo a passo', async () => {
  const longo = 'ciclo ate ciclo_atual() == 2\n  x = 0\n  para i de 1 ate 300000\n    x += i\n  fim\n  mostrar(x)\nfim';
  const w = await executarWasm(longo);
  assert.ok(!w.compilado && w.motivo.includes('limite de passos'));
  const folgado = await executarWasm(longo, { passosPorCiclo: 1e9, maxPassos: 1e9 });
  assert.ok(folgado.compilado && folgado.saida.length === 2);
  for (let voltas = 100; voltas <= 130; voltas += 3) {
    const fonte = `ciclo ate ciclo_atual() == 3\n  x = 0\n  para i de 1 ate ${voltas}\n    x += i\n  fim\n  mostrar(x)\nfim`;
    const vm = executar(fonte, { gravar: false, passosPorCiclo: 240 }), r = await executarWasm(fonte, { passosPorCiclo: 240 });
    if (r.compilado) assert.deepEqual(r.saida, vm.saida, fonte);
  }
});

test('a mesma semente dá os mesmos sorteios nos dois', async () => {
  const fonte = 'l = []\npara i de 1 ate 30\n  l.adicionar(aleatorio(1, 1000))\nfim\nmostrar(l)';
  for (const semente of [1, 7, 99]) {
    const w = await executarWasm(fonte, { semente });
    assert.ok(w.compilado);
    assert.deepEqual(w.saida, executar(fonte, { semente, gravar: false }).saida);
  }
});

const FUNCOES_GUARDADAS = [
  'func dobro(x) => x * 2\nf = dobro\nmostrar(f(4), [1, 2].mapear(f), [1, 2].mapear(dobro))',
  'soma2 = func(a, b) => a + b\nmostrar(soma2(1, 2), [1, 2, 3].reduzir(soma2, 0), [3, 1, 2].ordenar(func(a, b) => b - a))\nd = func(a, b) => b - a\nmostrar([3, 1, 2].ordenar(d))',
  'func somador(n)\n  retornar func(x) => x + n\nfim\na = somador(3)\nb = somador(10)\nmostrar(a(1), b(1), somador(1)(1))',
  'func contador()\n  n = 0\n  func proximo()\n    n += 1\n    retornar n\n  fim\n  retornar proximo\nfim\nc = contador()\nd = contador()\nc()\nc()\nmostrar(c(), d())',
  'func par()\n  n = 0\n  func somar(v)\n    n += v\n    retornar n\n  fim\n  retornar {soma: somar, ver: func() => n}\nfim\np = par()\ns = p.soma\nv = p.ver\ns(4)\ns(5)\nmostrar(v())',
  'func compor(f, g) => func(x) => f(g(x))\nh = compor(func(x) => x + 1, func(x) => x * 10)\nmostrar(h(4))',
  'fs = [func(x) => x + 1, func(x) => x * 2]\npara f em fs\n  mostrar(f(10))\nfim',
  'mostrar([1, 2].mapear(func(x) => [1, 2].mapear(func(y) => x * y)), [1, 2, 3].mapear(func(x) => func(y) => x + y).mapear(func(f) => f(10)))',
  'func f(n)\n  func fat(k)\n    se k < 2\n      retornar 1\n    fim\n    retornar k * fat(k - 1)\n  fim\n  retornar fat(n)\nfim\nmostrar(f(5))',
  'func avisar()\n  mostrar("oi")\nfim\nf = avisar\nf()',
];
const TENTATIVAS = [
  'tentar\n  x = 1 / 0\ncapturar erro\n  mostrar(erro.mensagem, erro.linha, erro)\nfim\nmostrar("fim")',
  'func f(x)\n  tentar\n    retornar 10 / x\n  capturar\n    retornar -1\n  fim\nfim\nmostrar(f(2), f(0))',
  'para i de 1 ate 5\n  tentar\n    se i == 4\n      parar\n    fim\n    mostrar([1, 2][i])\n  capturar er\n    mostrar(er.mensagem)\n    continuar\n  fim\n  mostrar("ok {i}")\nfim',
  'tentar\n  tentar\n    x = numero("a")\n  capturar p\n    mostrar(p.linha)\n    y = [1][9]\n  fim\ncapturar q\n  mostrar(q)\nfim',
  'func b()\n  ciclo ate falso\n    x = 1 / (2 - ciclo_atual())\n  fim\n  retornar 0\nfim\nciclo ate ciclo_atual() == 3\n  tentar\n    b()\n  capturar e2\n    mostrar(ciclo_atual(), e2.linha)\n  fim\nfim\nmostrar(ciclo_atual())',
  'l = [1, 2, 3]\ntentar\n  l.mapear(func(v) => 6 / (v - 2))\ncapturar er\n  mostrar(er.mensagem, l)\nfim',
];
test('funções guardadas em variáveis: mesma saída da VM', async () => {
  for (const fonte of FUNCOES_GUARDADAS) assert.equal((await igualAVm(fonte)).erro, null, fonte);
});
test('tentar e capturar: mesma saída da VM', async () => {
  for (const fonte of [...TENTATIVAS, readFileSync('exemplos/tentar.esp', 'utf8')]) assert.equal((await igualAVm(fonte)).erro, null, fonte);
});
test('tentar não segura o limite de passos', async () => {
  const w = await executarWasm('tentar\n  enquanto verdadeiro\n    a = 1\n  fim\ncapturar\n  mostrar("não")\nfim', { maxPassos: 10_000 });
  assert.ok(w.compilado && w.erro?.includes('laço infinito') && !w.saida.length);
});
test('a pilha que estoura volta para a VM, que sabe a linha', async () => {
  const w = await executarWasm('func r(n) => r(n + 1) + 1\ntentar\n  mostrar(r(0))\ncapturar er\n  mostrar(er.mensagem)\nfim');
  assert.ok(!w.compilado && w.motivo.includes('pilha'));
});

test('programas sorteados dão o mesmo resultado na VM e no WebAssembly', async () => {
  let recusados = 0;
  for (let i = 0; i < 600; i++) {
    const fonte = programaSorteado(i), w = await executarWasm(fonte);
    if (w.compilado) await igualAVm(fonte, `semente ${i}\n${fonte}`); else recusados++;
  }
  assert.ok(recusados < 15, `${recusados} programas recusados`);
});

test('o que o WebAssembly não cobre fica na VM, com o motivo', async () => {
  const casos = ['se falso\n  x = 1\nfim\nmostrar(x)', 'func f()\n  retornar g\nfim\nmostrar(f())\ng = 1', 'mostrar(f())\nfunc f()\n  retornar 1\nfim', 'l = [1, "a"]\nmostrar(l)', 'x = 1\nx = "a"\nmostrar(x)', 'o = {a: 1}\nmostrar(o.b)', 'o = {a: 1}\no.b = 2', 'o = {}\nmostrar(o)', 'l = [{a: 1}, {b: 1}]', 'c = "a"\no = {a: 1}\nmostrar(o[c])', 'o = {f: 1}\nmostrar(o.f())', 'ciclo ate x == 2\n  x = 2\nfim', 'func ver()\n  retornar x\nfim\nciclo ate verdadeiro\n  x = 1\n  mostrar(ver())\nfim', 'ciclo ate verdadeiro\n  ciclo ate verdadeiro\n    lembrar x = 1\n  fim\nfim', 'ciclo ate verdadeiro\n  x = 1\n  lembrar x = 2\nfim', 'x = 1\nfunc f()\n  lembrar x = 2\nfim\nf()', 'func f()\n  supernova\nfim\nciclo ate verdadeiro\n  f()\nfim', 'mostrar([1, 2].ordenar(func(a, b) => aleatorio(0, 1)))', 'o = {a: 1}\no.a = o', 'para x em [1]\nfim\nmostrar(x)', 'l = [[1]]\nl.adicionar(l)', 'x = nulo\nmostrar(x)', 'mostrar([1].encontrar(func(x) => x > 3))','func f(x)\n  mostrar(x)\nfim\nmostrar(f(1))', 'func f()\n  f = 2\n  retornar f\nfim\nmostrar(f())',
    ];
  for (const fonte of casos) {
    const w = await executarWasm(fonte);
    assert.equal(w.compilado, false, fonte);
    assert.ok(!w.compilado && w.motivo.length > 0);
  }
});
