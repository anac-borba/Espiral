import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { leitorDeDisco } from '../src/arquivos.ts';
import { executar } from '../src/index.ts';

const origem = (f: string) => ({ arquivo: resolve('exemplos', f), ler: leitorDeDisco(resolve('exemplos', f)) });
const rodar = (codigo: string, opcoes = {}) => {
  const r = executar(codigo, opcoes);
  if (r.erro) throw r.erro;
  return r.saida;
};
const erro = (codigo: string) => {
  const r = executar(codigo);
  assert.ok(r.erro, 'esperava um erro');
  return r.erro!;
};

test('aritmética com precedência e textos', () => {
  assert.deepEqual(rodar('mostrar(1 + 2 * 3, (1 + 2) * 3, 7 % 3, -2 * -3, 10 / 4)'), ['7 9 1 6 2.5']);
  assert.deepEqual(rodar('nome = "Espiral"\nmostrar("Olá, {nome}! {1 + 1} ciclos.")'), ['Olá, Espiral! 2 ciclos.']);
  assert.deepEqual(rodar('mostrar("chaves: \\{literal\\}")'), ['chaves: {literal}']);
  assert.deepEqual(rodar('mostrar("ha" * 3, "a" < "b")'), ['hahaha verdadeiro']);
});

test('lógica com curto-circuito', () => {
  assert.deepEqual(rodar('func boom()\n  mostrar("não devia rodar")\n  retornar verdadeiro\nfim\nmostrar(falso e boom(), verdadeiro ou boom(), nao falso)'), ['falso verdadeiro verdadeiro']);
});

test('se, senao se e senao', () => {
  const p = (n: number) => rodar(`n = ${n}\nse n > 10\n  mostrar("grande")\nsenão se n > 5\n  mostrar("médio")\nsenao\n  mostrar("pequeno")\nfim`);
  assert.deepEqual([p(20), p(7), p(1)], [['grande'], ['médio'], ['pequeno']]);
});

test('laços com parar e continuar', () => {
  assert.deepEqual(rodar('s = 0\npara i de 1 ate 10\n  se i % 2 == 0\n    continuar\n  fim\n  se i > 7\n    parar\n  fim\n  s += i\nfim\nmostrar(s)'), ['16']);
  assert.deepEqual(rodar('para i de 10 ate 1 passo -3\n  mostrar(i)\nfim'), ['10', '7', '4', '1']);
  assert.deepEqual(rodar('n = 0\nenquanto n < 3\n  n += 1\nfim\nmostrar(n)'), ['3']);
  assert.deepEqual(rodar('para x em [1, 2, 3]\n  se x == 2\n    parar\n  fim\n  mostrar(x)\nfim\nmostrar("depois")'), ['1', 'depois']);
});

test('funções, recursão e clausuras', () => {
  assert.deepEqual(rodar('func fat(n)\n  se n <= 1\n    retornar 1\n  fim\n  retornar n * fat(n - 1)\nfim\nmostrar(fat(10))'), ['3628800']);
  assert.deepEqual(rodar('func contador()\n  n = 0\n  retornar func()\n    n += 1\n    retornar n\n  fim\nfim\nc = contador()\nc()\nc()\nmostrar(c())'), ['3']);
  assert.deepEqual(rodar('dobro = func(x) => x * 2\nmostrar([1, 2, 3].mapear(dobro))'), ['[2, 4, 6]']);
});

test('listas, objetos e métodos', () => {
  assert.deepEqual(rodar('l = [3, 1, 2]\nl.adicionar(5)\nmostrar(l, l[-1], tamanho(l), l.ordenar(), l.contem(2))'), ['[3, 1, 2, 5] 5 4 [1, 2, 3, 5] verdadeiro']);
  assert.deepEqual(rodar('p = {nome: "Lua", agua: falso}\np.agua = verdadeiro\np["tamanho"] = 3\nmostrar(p, p.nome.maiusculas())'), ['{nome: "Lua", agua: verdadeiro, tamanho: 3} LUA']);
  assert.deepEqual(rodar('mostrar([1, 2, 3, 4].reduzir(func(a, b) => a + b, 0), "a,b".dividir(","))'), ['10 ["a", "b"]']);
});

test('ciclo: o que não é lembrado some a cada volta', () => {
  const saida = rodar(`lembrar tentativas = 0
ciclo ate tentativas == 3
  tentativas += 1
  temporario = 99
  mostrar("volta {ciclo_atual()}: tentativas = {tentativas}")
fim
mostrar(tentativas)`);
  assert.deepEqual(saida, ['volta 1: tentativas = 1', 'volta 2: tentativas = 2', 'volta 3: tentativas = 3', '3']);
  const e = erro('ciclo ate verdadeiro\n  x = 1\nfim\nmostrar(x)');
  assert.match(e.message, /"x" não existe/);
});

test('lembrar dentro do ciclo só vale na primeira volta', () => {
  const s = rodar('ciclo ate ciclo_atual() == 3\n  lembrar inicio = ciclo_atual()\n  mostrar(inicio)\nfim');
  assert.deepEqual(s, ['1', '1', '1']);
});

test('supernova reinicia a volta e escapar sai do ciclo', () => {
  assert.deepEqual(rodar(`lembrar n = 0
ciclo
  n += 1
  se n < 3
    supernova
  fim
  mostrar("chegou com n = {n}")
  escapar
fim
mostrar("fora")`), ['chegou com n = 3', 'fora']);
});

test('supernova dentro de um laço e de uma chamada limpa a pilha', () => {
  const r = executar(`lembrar voltas = 0
ciclo ate voltas == 4
  voltas += 1
  para x em [1, 2, 3]
    se x == 2
      supernova
    fim
  fim
fim
mostrar(voltas)`);
  assert.equal(r.erro, null);
  assert.deepEqual(r.saida, ['4']);
  assert.equal(r.diario.filter((d) => d.fim === 'supernova').length, 4);
});

test('o sol explode sozinho quando a volta passa do limite', () => {
  const r = executar('lembrar n = 0\nciclo ate n == 2\n  n += 1\n  enquanto verdadeiro\n    x = 1\n  fim\nfim\nmostrar("sobrevivi")', { passosPorCiclo: 500 });
  assert.equal(r.erro, null);
  assert.equal(r.saida.filter((s) => s.includes('O sol explodiu')).length, 2);
  assert.equal(r.saida.at(-1), 'sobrevivi');
});

test('diário de bordo registra o que foi lembrado em cada ciclo', () => {
  const r = executar('lembrar achados = []\nciclo ate tamanho(achados) == 2\n  achados.adicionar(ciclo_atual())\nfim');
  assert.deepEqual(r.diario.map((d) => d.valores.achados), ['[1]', '[1, 2]']);
});

test('valores quânticos: contas em todas as possibilidades', () => {
  assert.deepEqual(rodar('x = quantico [1, 2, 3]\nmostrar(x * 10, x + x)'), ['⟨10 | 20 | 30⟩ ⟨2 | 3 | 4 | 5 | 6⟩']);
  assert.deepEqual(rodar('x = quantico [2, 2, 2]\nmostrar(x, eh_quantico(x))'), ['2 falso']);
});

test('observar colapsa para sempre e é determinístico pela semente', () => {
  const codigo = 'lua = quantico ["a", "b", "c", "d"]\nprimeira = observar lua\nmostrar(primeira, observar lua, eh_quantico(lua))';
  const a = executar(codigo, { semente: 7 }).saida, b = executar(codigo, { semente: 7 }).saida;
  assert.deepEqual(a, b);
  const [p, s, q] = a[0].split(' ');
  assert.equal(p, s);
  assert.equal(q, 'falso');
});

test('um valor quântico não decide caminhos sem ser observado', () => {
  assert.match(erro('x = quantico [1, 2]\nse x > 1\n  mostrar(1)\nfim').message, /observado/);
  assert.match(erro('para i em quantico [[1], [2]]\n  mostrar(i)\nfim').message, /observá-lo/);
});

test('mensagens de erro com a linha certa', () => {
  const e1 = erro('x = 1\ny = x + "a" * falso');
  assert.equal(e1.linha, 2);
  assert.match(e1.message, /não dá para usar "\*" com texto e lógico/);
  const e2 = erro('se verdadeiro\n  mostrar(1)\n');
  assert.equal(e2.tipo, 'sintaxe');
  assert.match(e2.message, /não foi fechado com "fim"/);
  assert.match(erro('supernova').message, /dentro de um "ciclo"/);
  assert.match(erro('retornar 1').message, /dentro de uma função/);
  assert.match(erro('[1, 2][5]').message, /posição 5 não existe/);
  assert.match(erro('func f(a)\n  retornar a\nfim\nf(1, 2)').message, /espera 1 argumento, mas recebeu 2/);
});

test('recursão sem fim vira erro, não trava', () => {
  assert.match(erro('func f(n)\n  retornar f(n + 1)\nfim\nf(0)').message, /pilha de chamadas estourou/);
  const r = executar('enquanto verdadeiro\n  x = 1\nfim', { maxPassos: 10_000 });
  assert.match(r.erro!.message, /laço infinito/);
});

test('gravação dos passos para o depurador', () => {
  const r = executar('a = 1\nb = a + 1\nmostrar(b)');
  assert.deepEqual(r.passos.map((p) => p.linha), [1, 2, 3]);
  assert.deepEqual(r.passos[2].vars, { a: '1', b: '2' });
  assert.equal(r.passos[2].saida, 0);
});

test('todos os exemplos rodam sem erro', () => {
  for (const f of readdirSync('exemplos')) {
    const r = executar(readFileSync(`exemplos/${f}`, 'utf8'), { ...origem(f), respostas: ['Ana', 'rápido', '250'] });
    assert.equal(r.pergunta, null, f);
    assert.equal(r.erro, null, `${f}: ${r.erro?.message}`);
    assert.ok(r.saida.length > 0, f);
  }
});

test('sinais: tarefas transmitidas se intercalam e conversam por frequências', () => {
  const r = executar(`func conta(nome, n)
  para i de 1 ate n
    mostrar("{nome}{i}")
  fim
  emitir "pronto", nome
fim
transmitir conta("a", 3)
transmitir conta("b", 3)
x = sintonizar "pronto"
y = sintonizar "pronto"
mostrar("fim: {x} {y}")`);
  assert.equal(r.erro, null);
  const letras = r.saida.slice(0, 6).map((s) => s[0]).join('');
  assert.notEqual(letras, 'aaabbb', 'as tarefas deviam se intercalar');
  assert.deepEqual([...r.saida.slice(0, 6)].sort(), ['a1', 'a2', 'a3', 'b1', 'b2', 'b3']);
  assert.match(r.saida.at(-1)!, /^fim: [ab] [ab]$/);
  assert.equal(r.sinais.length, 2);
});

test('sinais: esperar algo que ninguém vai emitir é detectado', () => {
  const r = executar('x = sintonizar "eco"\nmostrar(x)');
  assert.match(r.erro!.message, /silêncio no sistema solar/);
  assert.equal(r.erro!.linha, 1);
});

test('sinais: mensagens emitidas antes ficam guardadas na frequência', () => {
  assert.deepEqual(rodar('emitir 7, "um"\nemitir 7, "dois"\nmostrar(sintonizar 7, sintonizar 7)'), ['um dois']);
});

test('biblioteca padrão: listas, textos e números', () => {
  const r = executar(`
l = [3, 1, 3, 2]
mostrar(l.primeiro(), l.ultimo(), l.unicos(), l.contar(3), l.fatiar(1, 3), l.fatiar(-2))
mostrar(l.algum(func(x) => x > 2), l.todos(func(x) => x > 2), l.encontrar(func(x) => x < 3))
t = "espiral"
mostrar(t.comeca_com("esp"), t.termina_com("al"), "ab".repetir(3), t.fatiar(0, 3), t.posicao("ral"), t.posicao("x"))
mostrar(soma(l), media([2, 4]), potencia(2, 10), teto(1.2))
o = {nome: "Gabbro", ciclo: 3}
mostrar(valores(o), tem_campo(o, "nome"), tem_campo(o, "idade"))
`);
  assert.equal(r.erro, null);
  assert.deepEqual(r.saida, [
    '3 2 [3, 1, 2] 2 [1, 3] [3, 2]',
    'verdadeiro falso 1',
    'verdadeiro verdadeiro ababab esp 4 -1',
    '9 3 1024 2',
    '["Gabbro", 3] verdadeiro falso',
  ]);
});

test('erros sugerem o nome certo quando há um parecido', () => {
  assert.match(executar('mostar("oi")').erro!.message, /Você quis dizer "mostrar"\?/);
  assert.match(executar('planeta = 1\nmostrar(planta)').erro!.message, /Você quis dizer "planeta"\?/);
  assert.match(executar('o = {nome: "x"}\nmostrar(o.nmoe)').erro!.message, /Você quis dizer "nome"\?/);
  assert.match(executar('mostrar([1].ordnar())').erro!.message, /Você quis dizer "ordenar"\?/);
  assert.doesNotMatch(executar('mostrar(xyz)').erro!.message, /quis dizer/);
});

test('superposição grande demais para com um erro claro', () => {
  const r = executar('a = quantico intervalo(100)\nb = quantico intervalo(100)\nmostrar(a + b)');
  assert.match(r.erro!.message, /superposição grande demais/);
});
