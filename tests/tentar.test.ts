import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verificar } from '../src/analise.ts';
import { formatar } from '../src/formatador.ts';
import { desenharEspiral } from '../src/espiral.ts';
import { emIngles, executar, executarWasm, Parser } from '../src/index.ts';
import { blocosAbertos } from '../src/repl.ts';

const rodar = (codigo: string, opcoes = {}) => {
  const r = executar(codigo, opcoes);
  if (r.erro) throw r.erro;
  return r.saida;
};

test('capturar recebe a mensagem e a linha, e o programa continua', () => {
  assert.deepEqual(rodar('tentar\n  mostrar("antes")\n  x = 1 / 0\n  mostrar("nunca")\ncapturar erro\n  mostrar(erro.mensagem, erro.linha)\nfim\nmostrar("depois")'),
    ['antes', 'divisão por zero 3', 'depois']);
});

test('sem erro, o capturar não roda; o nome do erro é opcional', () => {
  assert.deepEqual(rodar('tentar\n  mostrar("ok")\ncapturar\n  mostrar("nunca")\nfim'), ['ok']);
  assert.deepEqual(rodar('tentar\n  numero("abc")\ncapturar\n  mostrar("não é número")\nfim'), ['não é número']);
});

test('captura erros vindos de chamadas, clausuras e funções da biblioteca', () => {
  assert.deepEqual(rodar(`func inverso(n)
  retornar 1 / n
fim
tentar
  mostrar([2, 0].mapear(func(n) => inverso(n)))
capturar erro
  mostrar(erro.linha)
fim
mostrar([1, 2].mapear(func(n) => n * 2))`), ['2', '[2, 4]']);
  assert.deepEqual(rodar(`func seguro(n)
  tentar
    retornar 10 / n
  capturar
    retornar nulo
  fim
fim
mostrar([5, 0, 2].mapear(seguro))`), ['[2, nulo, 5]']);
});

test('um erro no meio de uma expressão não deixa restos na pilha', () => {
  assert.deepEqual(rodar(`total = 0
para x em [1, 0, 2]
  tentar
    total += 100 + [1, 2, 10 / x][2]
  capturar
    total += 1
  fim
fim
mostrar(total)`), ['216']);
});

test('tentar aninhado: vale o mais interno, e um erro no capturar sobe', () => {
  assert.deepEqual(rodar(`tentar
  tentar
    x = 1 / 0
  capturar erro
    mostrar("dentro: {erro.mensagem}")
    y = [1][5]
  fim
capturar erro
  mostrar("fora: {erro.mensagem}")
fim`), ['dentro: divisão por zero', 'fora: a posição 5 não existe numa lista com 1 item']);
});

test('retornar, parar e continuar saem do tentar sem deixá-lo ativo', () => {
  const sai = (corpo: string) => executar(`${corpo}\nx = 1 / 0`);
  for (const corpo of [
    'func f()\n  tentar\n    retornar 1\n  capturar\n    mostrar("nunca")\n  fim\nfim\nf()',
    'para i em [1, 2]\n  tentar\n    parar\n  capturar\n    mostrar("nunca")\n  fim\nfim',
    'para i de 1 ate 2\n  tentar\n    tentar\n      continuar\n    capturar\n      mostrar("nunca")\n    fim\n  capturar\n    mostrar("nunca")\n  fim\nfim',
    'tentar\n  para i de 1 ate 2\n    parar\n  fim\ncapturar\n  mostrar("nunca")\nfim',
  ]) {
    const r = sai(corpo);
    assert.match(r.erro?.message ?? '', /divisão por zero/, corpo);
    assert.deepEqual(r.saida, [], corpo);
  }
  assert.deepEqual(rodar('tentar\n  para i de 1 ate 3\n    se i == 2\n      parar\n    fim\n  fim\n  x = 1 / 0\ncapturar\n  mostrar("pego")\nfim'), ['pego']);
});

test('supernova e escapar atravessam o tentar', () => {
  const r = executar(`lembrar n = 0
ciclo
  n += 1
  tentar
    se n < 3
      supernova
    fim
    escapar
  capturar
    mostrar("nunca")
  fim
fim
mostrar(n)
x = 1 / 0`);
  assert.deepEqual(r.saida, ['3']);
  assert.match(r.erro!.message, /divisão por zero/);
  assert.deepEqual(r.diario.map((d) => d.fim), ['supernova', 'supernova', 'escapar']);
});

test('supernova num ciclo de dentro mantém o tentar de fora', () => {
  assert.deepEqual(rodar(`tentar
  lembrar n = 0
  ciclo
    n += 1
    se n < 3
      supernova
    fim
    temporario = 1 / 0
  fim
capturar erro
  mostrar(erro.mensagem, n, ciclo_atual())
fim`), ['divisão por zero 3 0']);
});

test('o sol explode dentro do tentar sem ser capturado', () => {
  const r = executar('lembrar n = 0\nciclo ate n == 2\n  n += 1\n  tentar\n    enquanto verdadeiro\n      x = 1\n    fim\n  capturar\n    mostrar("nunca")\n  fim\nfim', { passosPorCiclo: 300 });
  assert.equal(r.erro, null);
  assert.deepEqual(r.diario.map((d) => d.fim), ['sol', 'sol']);
  assert.ok(!r.saida.includes('nunca'));
});

test('erro dentro de um ciclo: a volta some, mas o que foi lembrado fica', () => {
  const r = executar(`lembrar achados = []
tentar
  ciclo
    perdido = 1
    achados.adicionar(ciclo_atual())
    se ciclo_atual() == 2
      x = 1 / 0
    fim
  fim
capturar
  mostrar(achados)
fim
mostrar(perdido)`);
  assert.deepEqual(r.saida, ['[1, 2]']);
  assert.match(r.erro!.message, /"perdido" não existe/);
});

test('cada sonda tem o próprio tentar', () => {
  const r = executar(`func sonda(n)
  tentar
    emitir "centro", 10 / n
  capturar erro
    emitir "centro", erro.mensagem
  fim
fim
transmitir sonda(0)
transmitir sonda(5)
mostrar([sintonizar "centro", sintonizar "centro"].contem("divisão por zero"))
tentar
  mostrar(sintonizar "outra")
capturar
  mostrar("nunca")
fim`);
  assert.deepEqual(r.saida, ['verdadeiro']);
  assert.match(r.erro!.message, /silêncio no sistema solar/);
});

test('um valor quântico que decide sem ser observado pode ser capturado', () => {
  assert.deepEqual(rodar('x = quantico [1, 2]\ntentar\n  se x > 1\n    mostrar(1)\n  fim\ncapturar\n  mostrar("observe antes", eh_quantico(x))\nfim'), ['observe antes verdadeiro']);
});

test('recursão sem fim é capturada, mas o limite de passos encerra o programa', () => {
  assert.deepEqual(rodar('func f(n)\n  retornar f(n + 1)\nfim\ntentar\n  f(0)\ncapturar erro\n  mostrar(erro.mensagem)\nfim'), ['a pilha de chamadas estourou (recursão sem fim?)']);
  const r = executar('enquanto verdadeiro\n  tentar\n    enquanto verdadeiro\n      x = 1\n    fim\n  capturar\n    mostrar("nunca")\n  fim\nfim', { maxPassos: 5_000 });
  assert.match(r.erro!.message, /laço infinito/);
  assert.deepEqual(r.saida, []);
});

test('erros de sintaxe do tentar, em português e em inglês', () => {
  const msg = (c: string) => executar(c).erro!.mensagemCurta;
  const semCapturar = msg('tentar\n  x = 1\nfim'), solto = msg('capturar erro'), semNome = msg('tentar\n  x = 1\ncapturar 3\nfim');
  assert.equal(semCapturar, 'esperava "capturar" no "tentar" da linha 1, mas encontrei "fim"');
  assert.equal(emIngles(semCapturar), 'expected "capturar" in the "tentar" on line 1, but found "fim"');
  assert.equal(emIngles(solto), '"capturar" without a "tentar" before it');
  assert.equal(emIngles(semNome), 'expected a name after "capturar", but found "3"');
  assert.match(msg('tentar\n  x = 1\ncapturar'), /linha 1 não foi fechado/);
});

test('ferramentas conhecem o tentar', async () => {
  const fonte = 'tentar\n  x = numero("7")\ncapturar erro\n  mostrar(erro.mensagem.maiusculas())\nfim\n';
  assert.deepEqual(verificar(fonte), []);
  assert.deepEqual(verificar('tentar\n  x = 1\ncapturar erro\n  mostrar(erro.mensagm)\nfim').map((d) => d.mensagem), ['o objeto não tem o campo "mensagm" (tem: mensagem, linha)']);
  assert.equal(formatar(fonte.replace(/^ +/gm, '')), fonte);
  assert.equal(blocosAbertos('tentar\n  x = 1\ncapturar erro'), 1);
  assert.equal(blocosAbertos(fonte), 0);
  assert.deepEqual(desenharEspiral(Parser.analisar(fonte)).nos.map((n) => `${n.linha}:${n.tipo}:${n.nivel}`).sort(), ['1:decisao:0', '2:valor:1', '4:saida:1']);
  const w = await executarWasm(fonte);
  assert.ok(!w.compilado && w.motivo.includes('tentar'));
});
