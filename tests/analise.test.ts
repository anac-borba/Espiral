import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { leitorDeDisco } from '../src/arquivos.ts';
import { completar, definicao, dica, simbolos, verificar } from '../src/analise.ts';

const origem = (f: string) => ({ arquivo: resolve('exemplos', f), ler: leitorDeDisco(resolve('exemplos', f)) });
const msgs = (c: string) => verificar(c).map((d) => `${d.linha}: ${d.mensagem}`);

test('os exemplos não têm nenhum aviso', () => {
  for (const f of readdirSync('exemplos')) assert.deepEqual(verificar(readFileSync(`exemplos/${f}`, 'utf8'), origem(f)), [], f);
});

test('erros de tipo encontrados antes de rodar', () => {
  const d = msgs('nome = "Lua"\nx = nome - 1\ny = [1, 2]\ny.empurrar(3)\nz = y["a"]\nmostrar(-nome)');
  assert.deepEqual(d, [
    '2: não dá para usar "-" com texto e número',
    '4: listas não têm o método ".empurrar()"',
    '5: a posição de uma lista precisa ser um número, não texto',
    '6: não dá para negar um valor do tipo texto',
  ]);
});

test('variável inexistente e variável que some no fim do ciclo', () => {
  assert.deepEqual(msgs('mostrar(planetas)'), ['1: a variável "planetas" não existe aqui']);
  const d = msgs('ciclo ate verdadeiro\n  achado = 1\n  lembrar total = 0\nfim\nmostrar(achado, total)');
  assert.deepEqual(d, ['5: "achado" foi criada dentro do ciclo da linha 1 e some no fim de cada volta; para ela sobreviver, use "lembrar"']);
});

test('funções: número de argumentos, retorno e uso antes da definição', () => {
  assert.deepEqual(msgs('func soma(a, b)\n  retornar a + b\nfim\nsoma(1)'), ['4: a função espera 2 argumentos, mas recebeu 1']);
  assert.deepEqual(msgs('t = func() => "oi"\nx = t() - 1'), ['2: não dá para usar "-" com texto e número']);
  assert.deepEqual(msgs('f()\nfunc f()\n  retornar 1\nfim'), ['1: a função "f" é usada antes de ser definida (linha 2)']);
  assert.deepEqual(msgs('func a()\n  retornar b()\nfim\nfunc b()\n  retornar 1\nfim\na()'), []);
});

test('regras quânticas e de objetos', () => {
  assert.deepEqual(msgs('x = quantico [1, 2]\nse x > 1\n  mostrar(1)\nfim'), ['2: um valor quântico não pode decidir um caminho sem ser observado antes (use "observar")']);
  assert.deepEqual(msgs('x = quantico [1, 2]\nse observar x > 1\n  mostrar(1)\nfim'), []);
  assert.deepEqual(msgs('p = {nome: "Lua"}\nmostrar(p.agua)'), ['2: o objeto não tem o campo "agua" (tem: nome)']);
});

test('erros de sintaxe viram um diagnóstico', () => {
  const [d] = verificar('se verdadeiro\n  mostrar(1');
  assert.equal(d.gravidade, 'erro');
  assert.equal(d.linha, 2);
});

test('símbolos, definição, dicas e autocompletar', () => {
  const fonte = 'lembrar achados = []\nfunc sonda(p)\n  retornar p\nfim\nx = sonda(1)\nachados.adicionar(x)';
  assert.deepEqual(simbolos(fonte).map((s) => `${s.nome}:${s.tipo}:${s.linha}`), ['achados:lembrado:1', 'sonda:funcao:2', 'p:parametro:2', 'x:variavel:5']);
  assert.equal(definicao(fonte, 6, 2), 1);
  assert.equal(definicao(fonte, 5, 5), 2);
  assert.match(dica(fonte, 6, 2)!, /lembrado \(sobrevive aos ciclos\)/);
  assert.match(dica(fonte, 6, 11)!, /\.adicionar\(\)/);
  assert.match(dica('ciclo ate verdadeiro\nfim', 1, 2)!, /Loop temporal/);
  assert.ok(completar(fonte, 6, 8).some((s) => s.rotulo === 'adicionar'));
  const nomes = completar(fonte, 6, 0).map((s) => s.rotulo);
  for (const n of ['achados', 'sonda', 'mostrar', 'ciclo', 'lembrar']) assert.ok(nomes.includes(n), n);
});
