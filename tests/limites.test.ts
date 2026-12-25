import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { executar, executarWasm, emIngles } from '../src/index.ts';

const isolado = (codigo: string, memoria = 600) => {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', `--max-old-space-size=${memoria}`, '--import', 'tsx', '--input-type=module', '-e',
    `const m = await import(${JSON.stringify(new URL('../src/index.ts', import.meta.url).href)});
     const r = m.executar(${JSON.stringify(codigo)});
     console.log(JSON.stringify({ saida: r.saida.map((s) => s.slice(0, 200)), tamanho: r.saida.join('').length, erro: r.erro?.message ?? null }));`,
  ], { encoding: 'utf8', timeout: 40_000 });
  assert.equal(r.status, 0, `${r.signal ?? ''} ${r.stderr.slice(0, 300)}`);
  return JSON.parse(r.stdout) as { saida: string[]; tamanho: number; erro: string | null };
};

for (const [nome, codigo] of Object.entries({
  enquanto: 'enquanto verdadeiro\nfim',
  para: 'para i de 1 ate 10000000000\nfim',
  'enquanto com condição': 'x = 1\nenquanto x > 0\nfim',
})) test(`laço vazio também para no limite de passos: ${nome}`, () => assert.match(isolado(codigo).erro!, /passou de 5\.000\.000 passos/));

test('laço vazio dentro do ciclo faz o sol explodir', () => {
  const r = isolado('ciclo ate n == 2\n  lembrar n = 0\n  n += 1\n  se n == 1\n    enquanto verdadeiro\n    fim\n  fim\nfim\nmostrar("fim", n)');
  assert.equal(r.erro, null);
  assert.match(r.saida[0], /O sol explodiu no ciclo 1/);
  assert.equal(r.saida[1], 'fim 2');
});

test('laço vazio não impede as outras tarefas de rodar', () => {
  assert.deepEqual(executar('pronto = falso\nfunc f()\n  pronto = verdadeiro\nfim\ntransmitir f()\nenquanto nao pronto\nfim\nmostrar("ok")', { maxPassos: 1000 }).saida, ['ok']);
});

test('laços com conteúdo contam os mesmos passos de antes', () => {
  assert.equal(executar('para i de 1 ate 10\n  x = i\nfim').totalPassos, 11);
});

test('listas e textos que dobram sem parar viram erro, igual no WebAssembly', async () => {
  for (const c of ['l = [1]\nenquanto verdadeiro\n  l = l + l\nfim', 't = "a"\nenquanto verdadeiro\n  t = t + t\nfim', 't = "a" * 10000000000', 't = "a"\nenquanto verdadeiro\n  t = "{t}{t}"\nfim']) {
    const { erro } = isolado(c);
    assert.match(erro!, /na linha [1-9].*grande demais/, c);
    const w = await executarWasm(c);
    assert.equal(w.compilado && w.erro, erro);
  }
});

test('lista que contém a si mesma várias vezes não estoura ao ser escrita', () => {
  const r = isolado(`l = []\n${'l.adicionar(l)\n'.repeat(14)}mostrar(l)`);
  assert.equal(r.erro, null);
  assert.ok(r.tamanho <= 10_000_100, String(r.tamanho));
});

test('gravar os passos de um programa com lista grande continua rápido', () => {
  const t = performance.now();
  const r = executar('l = intervalo(0, 100000)\npara i de 1 ate 3000\n  x = i\nfim');
  assert.equal(r.erro, null);
  assert.equal(r.passos.at(-1)!.vars.l.length, 78);
  assert.ok(performance.now() - t < 4000, `${Math.round(performance.now() - t)} ms`);
});

test('memória esgotada diz a linha e pode ser capturada', () => {
  const comparar = 'a = []\na.adicionar(a)\nb = []\nb.adicionar(b)\n';
  assert.match(executar(`${comparar}mostrar(a == b)`).erro!.message, /na linha 5: a memória acabou/);
  assert.deepEqual(executar(`${comparar}tentar\n  mostrar(a == b)\ncapturar\n  mostrar("capturado")\nfim`).saida, ['capturado']);
});

test('código aninhado ou encadeado demais é erro de sintaxe com linha', () => {
  for (const c of [`\nx = ${'('.repeat(20000)}1${')'.repeat(20000)}`, `\nx = ${'nao '.repeat(20000)}1`, `\nx = ${'-'.repeat(20000)}1`, `\nx = ${Array(20000).fill('1').join(' + ')}`,
    `\nx = ${'['.repeat(20000)}`, `\nx = a${'.b'.repeat(20000)}`, `\nx = ${'f('.repeat(20000)}`, `\n${'se verdadeiro\n'.repeat(5000)}`]) {
    const e = executar(c).erro!;
    assert.equal(e.tipo, 'sintaxe', c.slice(0, 30));
    assert.match(e.message, /demais/, c.slice(0, 30));
    assert.ok(e.linha >= 2);
  }
  assert.deepEqual(executar(`mostrar(${Array(500).fill('1').join(' + ')}, ${'('.repeat(60)}1${')'.repeat(60)})`).saida, ['500 1']);
});

test('uma função transmitida que já terminou libera a vaga', () => {
  const r = executar('func f(n)\n  emitir "a", n\nfim\ns = 0\npara i de 1 ate 500\n  transmitir f(i)\n  s += sintonizar "a"\nfim\nmostrar(s)');
  assert.equal(r.erro, null);
  assert.deepEqual(r.saida, ['125250']);
  assert.match(executar('func f()\n  sintonizar "nunca"\nfim\npara i de 1 ate 500\n  transmitir f()\nfim').erro!.message, /limite de 200/);
});

test('funções da biblioteca sem os argumentos dão um erro da linguagem', async () => {
  for (const f of ['tamanho', 'texto', 'inspecionar', 'numero', 'tipo', 'intervalo', 'possibilidades', 'eh_quantico', 'arredondar', 'raiz', 'absoluto', 'minimo', 'maximo', 'piso', 'chaves', 'aleatorio', 'potencia', 'teto', 'soma', 'media', 'valores', 'tem_campo', 'formatar_numero']) {
    const e = executar(`x = ${f}()`).erro;
    assert.ok(e, f);
    assert.match(emIngles(e.mensagemCurta), /expects|needs/, `${f}: ${e.mensagemCurta}`);
    const w = await executarWasm(`x = ${f}()`);
    assert.ok(!w.compilado || w.erro, f);
  }
  assert.match(executar('potencia(2)').erro!.message, /espera 2 argumentos/);
  for (const f of ['tamanho', 'contem', 'remover', 'dividir', 'trocar', 'comeca_com', 'fatiar', 'ordenar', 'mapear', 'reduzir', 'juntar', 'repetir'])
    for (const dono of ['[1, 2]', '"ab"']) assert.doesNotThrow(() => executar(`x = ${dono}.${f}()`), `${dono}.${f}`);
});

test('maximo e soma aceitam listas de um milhão', () => {
  assert.deepEqual(executar('l = intervalo(0, 1000000)\nmostrar(maximo(l), minimo(l), soma(l))', { gravar: false }).saida, ['999999 0 499999500000']);
});

test('casas decimais fora do limite dão um erro claro', () => {
  for (const c of ['formatar_numero(1, 200)', 'formatar_numero(1, -1)', 'arredondar(1.5, 400)', 'arredondar(1.5, 0.5)']) assert.match(executar(`mostrar(${c})`).erro!.message, /casas/, c);
  assert.deepEqual(executar('mostrar(arredondar(1234, -2), arredondar(1.005, 2), formatar_numero(1.5, 0))').saida, ['1200 1 2']);
});

test('espaço especial copiado da internet e marca de início de arquivo são ignorados', () => {
  assert.deepEqual(executar('\ufeffx\u00a0=\u20092\r\nmostrar(x)').saida, ['2']);
});

test('casas decimais inválidas dão o mesmo erro no WebAssembly', async () => {
  for (const c of ['c = 200\nmostrar(formatar_numero(1, c))', 'c = 0.5\nmostrar(arredondar(1.5, c))']) {
    const w = await executarWasm(c);
    assert.ok(w.compilado);
    assert.equal(w.erro, executar(c).erro!.message);
  }
});

test('frequência com nome vazio espera e responde como as outras', () => {
  assert.match(isolado('para i de 1 ate 3\n  x = sintonizar ""\nfim').erro!, /silêncio no sistema solar/);
  assert.deepEqual(isolado('func f()\n  emitir "", 7\nfim\ntransmitir f()\nmostrar(sintonizar "")').saida, ['7']);
});

test('texto que dobra de tamanho a cada passo para com uma explicação, em vez de travar a página', () => {
  const fonte = 'memo = {}\nfunc fib(n)\n  se n < 2\n    retornar n\n  fim\n  chave = texto(memo)\n  se memo[chave] != nulo\n    retornar memo[chave]\n  fim\n  valor = fib(n - 1) + fib(n - 2)\n  memo[chave] = valor\n  retornar valor\nfim\ntentar\n  mostrar(fib(60))\ncapturar erro\n  mostrar("capturado")\nfim';
  const inicio = performance.now(), r = executar(fonte);
  assert.equal(r.erro?.message, 'Erro na linha 6: o programa montou texto demais; evite passar listas e objetos grandes para texto tantas vezes');
  assert.deepEqual(r.saida, []);
  assert.ok(performance.now() - inicio < 8000, `${(performance.now() - inicio).toFixed(0)} ms`);
  assert.match(emIngles(r.erro!.message.replace('Erro na linha 6: ', '')), /^the program built too much text/);
});

test('mostrar muitas listas médias continua permitido', () => {
  const r = executar('l = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\npara i de 1 ate 20000\n  t = texto(l)\nfim\nmostrar(t.tamanho())', { gravar: false });
  assert.equal(r.erro, null);
});
