import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { verificar } from '../src/analise.ts';
import { emIngles, executar } from '../src/index.ts';

const PORTUGUES = /\b(não|esperava|encontrei|precisa|espera |recebeu|dá para|um valor|uma lista|existe|linha \d|você)\b/i;

function programasDosTestes(): string[] {
  const programas = new Set<string>();
  for (const f of readdirSync('tests').filter((f) => f.endsWith('.test.ts') && f !== 'ingles.test.ts')) {
    const s = readFileSync(`tests/${f}`, 'utf8');
    for (const m of s.matchAll(/\b(?:erro|executar|verificar)\(\s*('(?:\\.|[^'\\])*')/g)) programas.add(new Function(`return ${m[1]}`)());
  }
  return [...programas];
}

const EXTRAS = [
  'mostar("oi")', 'x = 1 / 0', 'mostrar(-"a")', 'para i de 1 ate 3 passo 0\n  mostrar(i)\nfim', 'senao', 'fim',
  'func f(a, a)\n  retornar a\nfim', 'mostrar("{}")', 'mostrar("{")', 'x = [1, 2]\nx.voar()', '"a".voar()', 'raiz(-1)',
  'chaves(1)', 'maior()', 'numero("abc")', '[].primeiro()', 'mostrar(@)', 'mostrar("oi', 'escapar', 'continuar',
  'x = {a: 1}\nmostrar(x.b)', 'mostrar(1.a)', 'mostrar(1[0])', 'f = 3\nf()', 'quantico 3', 'lembrar 3', '1 = 2',
];

test('toda mensagem de erro e aviso tem tradução para o inglês', () => {
  const vistas = new Set<string>();
  for (const p of [...programasDosTestes(), ...EXTRAS]) {
    const r = executar(p, { gravar: false });
    if (r.erro) vistas.add(r.erro.mensagemCurta);
    for (const d of verificar(p)) vistas.add(d.mensagem);
  }
  assert.ok(vistas.size >= 40, `poucas mensagens exercitadas: ${vistas.size}`);
  const faltando = [...vistas].filter((m) => emIngles(m) === m || PORTUGUES.test(emIngles(m)));
  assert.deepEqual(faltando, []);
});

test('mensagem completa em inglês com linha e sugestão', () => {
  const r = executar('x = 1\nmostar(x)');
  assert.equal(r.erro!.em('en'), 'Error on line 2: variable "mostar" does not exist here. Did you mean "mostrar"?');
  assert.match(r.erro!.em('pt'), /^Erro na linha 2: a variável "mostar" não existe aqui\. Você quis dizer "mostrar"\?$/);
  assert.match(executar('se verdadeiro\n  mostrar(1)').erro!.em('en'), /^Syntax error on line \d+: the block opened on line 1 was not closed with "fim"$/);
});

test('tipos e contextos também são traduzidos', () => {
  assert.equal(emIngles('não dá para usar "+" com número e lista de texto'), 'cannot use "+" with number and list of text');
  assert.equal(emIngles('esperava ")" para fechar a lista, mas encontrei fim da linha'), 'expected ")" to close the list, but found the end of the line');
  assert.equal(emIngles('a posição 5 não existe numa lista com 1 item'), 'position 5 does not exist in a list with 1 item');
  assert.equal(emIngles('mensagem nova sem tradução'), 'mensagem nova sem tradução');
});
