import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { leitorDeDisco } from '../src/arquivos.ts';
import { formatar } from '../src/formatador.ts';
import { executar } from '../src/index.ts';

const origem = (f: string) => ({ arquivo: resolve('exemplos', f), ler: leitorDeDisco(resolve('exemplos', f)) });

test('arruma indentação e espaços, preservando comentários e acentos', () => {
  const baguncado = `# expedição
lembrar   achados=[ ]
ciclo ate tamanho(achados)==2
achados.adicionar( ciclo_atual( ) )   # anota
   se ciclo_atual()>1
mostrar("ok: {achados}" , -1)
  senão
      mostrar( "ainda não" )
fim


fim
f = func(x)=>x*2`;
  assert.equal(formatar(baguncado), `# expedição
lembrar achados = []
ciclo ate tamanho(achados) == 2
  achados.adicionar(ciclo_atual())  # anota
  se ciclo_atual() > 1
    mostrar("ok: {achados}", -1)
  senão
    mostrar("ainda não")
  fim

fim
f = func(x) => x * 2
`);
});

test('formatar duas vezes dá o mesmo resultado, e o programa continua igual', () => {
  for (const f of readdirSync('exemplos')) {
    const original = readFileSync(`exemplos/${f}`, 'utf8');
    const opcoes = { ...origem(f), respostas: ['Ana', 'rápido', '250'] };
    const uma = formatar(original);
    assert.equal(formatar(uma), uma, f);
    assert.deepEqual(executar(uma, opcoes).saida, executar(original, opcoes).saida, f);
  }
});

test('objetos, listas em várias linhas e funções em bloco', () => {
  const r = formatar('dados = [\n{nome: "a",valor: 1},\n]\ndobro = func(n)\nretornar n*2\nfim');
  assert.equal(r, 'dados = [\n  {nome: "a", valor: 1},\n]\ndobro = func(n)\n  retornar n * 2\nfim\n');
});
