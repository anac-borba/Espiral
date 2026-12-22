import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { blocosAbertos, prepararEntrada } from '../src/repl.ts';

test('sabe quando um bloco ainda está aberto', () => {
  assert.equal(blocosAbertos('se x > 1'), 1);
  assert.equal(blocosAbertos('se x > 1\n  mostrar("fim")\nfim'), 0);
  assert.equal(blocosAbertos('f = func(x) => x * 2'), 0);
  assert.equal(blocosAbertos('ciclo ate n == 3\n  para i em l'), 2);
});

test('expressões soltas mostram o valor', () => {
  assert.equal(prepararEntrada('1 + 2'), 'mostrar(inspecionar(1 + 2))');
  assert.equal(prepararEntrada('x = 3'), 'x = 3');
  assert.equal(prepararEntrada('mostrar(x)'), 'mostrar(x)');
});

test('o terminal interativo mantém as variáveis entre as linhas', () => {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', 'tsx', 'src/cli.ts'], {
    input: 'nomes = ["Mar"]\nnomes.adicionar("Polo")\nnomes\nse tamanho(nomes) > 1\n  mostrar("dois")\nfim\nfoo(\nsair\n', encoding: 'utf8',
  });
  assert.match(r.stdout, /\["Mar", "Polo"\]/);
  assert.match(r.stdout, /dois/);
  assert.match(r.stdout, /Erro de sintaxe na linha 1/);
});
