import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { completar, definicao, dica, verificar } from '../src/analise.ts';
import { emIngles, executar, executarPerguntando, executarWasm, type Leitor } from '../src/index.ts';

const origem = (arquivos: Record<string, string>) => {
  const ler: Leitor = (caminho) => (caminho in arquivos ? { id: caminho, nome: caminho, fonte: arquivos[caminho] } : null);
  return { arquivo: 'principal.esp', ler };
};
const rodar = (fonte: string, arquivos: Record<string, string>, opcoes = {}) => {
  const r = executar(fonte, { ...origem(arquivos), ...opcoes });
  if (r.erro) throw r.erro;
  return r.saida;
};
const erro = (fonte: string, arquivos: Record<string, string>) => {
  const r = executar(fonte, origem(arquivos));
  assert.ok(r.erro, 'esperava um erro');
  return r.erro;
};

test('importar traz funções e variáveis criadas fora de blocos', () => {
  assert.deepEqual(rodar('importar "a.esp"\nmostrar(dobro(base))', { 'a.esp': 'base = 21\nfunc dobro(n)\n  retornar n * 2\nfim' }), ['42']);
  const e = erro('importar "a.esp"\nmostrar(i)', { 'a.esp': 'para i de 1 ate 3\n  x = i\nfim' });
  assert.match(e.message, /"i" não existe/);
});

test('um arquivo importado por dois caminhos roda uma vez só', () => {
  const arquivos = { 'a.esp': 'importar "c.esp"\nfunc a()\n  retornar somar()\nfim', 'b.esp': 'importar "c.esp"\nfunc b()\n  retornar somar()\nfim', 'c.esp': 'mostrar("c rodou")\ntotal = 0\nfunc somar()\n  total += 1\n  retornar total\nfim' };
  assert.deepEqual(rodar('importar "a.esp"\nimportar "b.esp"\nmostrar(a(), b(), a())', arquivos), ['c rodou', '1 2 3']);
});

test('os nomes de cada arquivo ficam separados, e a importação não se repassa', () => {
  assert.deepEqual(rodar('importar "a.esp"\nsegredo_local = 5\nmostrar(ler())\nvalor = 9\nmostrar(ler())', { 'a.esp': 'valor_interno = 1\nfunc ler()\n  retornar valor_interno\nfim' }), ['1', '1']);
  assert.match(erro('importar "a.esp"\nmostrar(fundo)', { 'a.esp': 'importar "b.esp"\nx = fundo', 'b.esp': 'fundo = 1' }).message, /"fundo" não existe/);
});

test('ciclos, sinais e funções da biblioteca funcionam dentro do arquivo importado', () => {
  assert.deepEqual(rodar('importar "a.esp"\nmostrar(n, recebido, [1, 2].mapear(dobro))', { 'a.esp': 'lembrar n = 0\nciclo ate n == 3\n  n += 1\nfim\nfunc sonda()\n  emitir "x", 7\nfim\ntransmitir sonda()\nrecebido = sintonizar "x"\ndobro = func(v) => v * 2' }), ['3 7 [2, 4]']);
});

test('erros dizem em que arquivo aconteceram', () => {
  const arquivos = { 'a.esp': 'func f(n)\n  retornar 1 / n\nfim' };
  const e = erro('importar "a.esp"\nf(0)', arquivos);
  assert.equal(e.message, 'Erro na linha 2 de a.esp: divisão por zero');
  assert.equal(e.em('en'), 'Error on line 2 of a.esp: division by zero');
  assert.equal(erro('importar "a.esp"\nx = 1\nmostrar([f(1), 1 / 0])', arquivos).message, 'Erro na linha 3: divisão por zero');
  assert.match(erro('importar "a.esp"', { 'a.esp': 'x = 1\nse x' }).message, /^Erro de sintaxe na linha 2 de a\.esp: /);
});

test('problemas de importação aparecem antes de o programa rodar', () => {
  const casos: [string, Record<string, string>, RegExp, RegExp][] = [
    ['mostrar("oi")\nimportar "nada.esp"', {}, /não encontrei o arquivo "nada\.esp"/, /could not find/],
    ['importar "a.esp"', { 'a.esp': 'importar "b.esp"', 'b.esp': 'importar "a.esp"' }, /importação em círculo: a\.esp → b\.esp → a\.esp/, /circular import/],
    ['importar "a.esp"\nimportar "b.esp"', { 'a.esp': 'x = 1', 'b.esp': 'x = 2' }, /"x" vem de dois arquivos/, /two imported files/],
    ['x = 1\nimportar "a.esp"', { 'a.esp': 'x = 1' }, /"x" já é criado neste arquivo/, /already created/],
    ['importar "a.esp"\nfunc x()\n  retornar 1\nfim', { 'a.esp': 'x = 1' }, /"x" já é criado neste arquivo/, /already created/],
    ['se verdadeiro\n  importar "a.esp"\nfim', { 'a.esp': 'x = 1' }, /fora de blocos e funções/, /outside blocks/],
    ['importar a', {}, /nome de um arquivo \.esp entre aspas/, /in quotes/],
    ['importar "{a}.esp"', {}, /nome de um arquivo \.esp entre aspas/, /in quotes/],
    ['importar "a.txt"', {}, /nome de um arquivo \.esp entre aspas/, /in quotes/],
  ];
  for (const [fonte, arquivos, pt, en] of casos) {
    const r = executar(fonte, origem(arquivos));
    assert.deepEqual(r.saida, [], fonte);
    assert.match(r.erro!.message, pt);
    assert.match(emIngles(r.erro!.mensagemCurta), en);
  }
  assert.match(erro('importar "principal.esp"', { 'principal.esp': 'x = 1' }).message, /em círculo/);
});

test('a linha do tempo mostra só o programa principal', () => {
  const r = executar('importar "a.esp"\nmostrar(f())', origem({ 'a.esp': 'y = 1\ny = 2\ny = 3\nfunc f()\n  z = y\n  retornar z\nfim' }));
  assert.deepEqual(r.passos.map((p) => p.linha), [1, 2]);
});

test('o verificador conhece os nomes e os tipos importados', () => {
  const o = origem({ 'a.esp': 'nome = "Lua"\nfunc f(a, b)\n  retornar a + b\nfim', 'ruim.esp': 'x = (', 'indireto.esp': 'importar "ruim.esp"' });
  const msgs = (c: string, origem = o) => verificar(c, origem).map((d) => `${d.linha}: ${d.mensagem}`);
  assert.deepEqual(msgs('importar "a.esp"\nmostrar(nome.maiusculas(), f(1, 2))'), []);
  assert.deepEqual(msgs('importar "a.esp"\nx = nome - 1\nf(1)\nmostrar(zzzz)'), [
    '2: não dá para usar "-" com texto e número',
    '3: a função espera 2 argumentos, mas recebeu 1',
    '4: a variável "zzzz" não existe aqui',
  ]);
  const [d] = verificar('importar "a.esp"\nimportar "indireto.esp"', o);
  assert.equal(d.linha, 2);
  assert.match(d.mensagem, /^há um erro na linha 1 de ruim\.esp: esperava um valor/);
  assert.match(emIngles(d.mensagem), /^there is an error on line 1 of ruim\.esp: expected a value/);
  assert.deepEqual(verificar('importar "a.esp"\nmostrar(nome)'), [], 'sem como ler o arquivo, não acusa nomes desconhecidos');
  const fonte = 'importar "a.esp"\nmostrar(nome)';
  assert.match(dica(fonte, 2, 9, o)!, /importado de "a\.esp"/);
  assert.equal(definicao(fonte, 2, 9, o), 1);
  assert.ok(completar(fonte, 2, 0, o).some((s) => s.rotulo === 'f'));
});

test('perguntar devolve texto e pode ser respondida na hora', () => {
  const perguntas: string[] = [], respostas = ['7', 'Ana'];
  const saida = rodar('n = numero(perguntar("Número?"))\nmostrar(n + 1, perguntar("Nome:", n))', {}, { perguntar: (t: string) => { perguntas.push(t); return respostas.shift() ?? null; } });
  assert.deepEqual(saida, ['8 Ana']);
  assert.deepEqual(perguntas, ['Número?', 'Nome: 7']);
});

test('sem resposta, perguntar dá um erro que pode ser capturado', () => {
  assert.match(executar('perguntar("oi")').erro!.message, /ficou sem resposta/);
  assert.equal(emIngles('perguntar() ficou sem resposta'), 'perguntar() got no answer');
  assert.deepEqual(rodar('tentar\n  x = perguntar("oi")\ncapturar erro\n  mostrar(erro.mensagem)\nfim', {}, { respostas: [null] }), ['perguntar() ficou sem resposta']);
});

test('respostas que chegam depois: o programa repete tudo igual até a próxima pergunta', async () => {
  const fonte = 'lua = observar quantico ["a", "b", "c", "d", "e"]\nmostrar(lua)\ntentar\n  x = [1, 2].mapear(func(i) => perguntar("Valor {i}?"))\ncapturar\n  mostrar("nunca")\nfim\nmostrar(x, lua)';
  const r1 = executar(fonte, { respostas: [] });
  assert.equal(r1.pergunta, 'Valor 1?');
  assert.equal(r1.erro, null);
  const vistas: string[] = [];
  const r = await executarPerguntando(fonte, { semente: 5 }, async (t, ate) => { vistas.push(`${ate.saida.length} ${t}`); return t === 'Valor 1?' ? 'um' : 'dois'; });
  assert.deepEqual(vistas, ['1 Valor 1?', '2 Valor 2?']);
  assert.equal(r.erro, null);
  assert.deepEqual(r.saida.slice(1), ['Valor 1? um', 'Valor 2? dois', `["um", "dois"] ${r.saida[0]}`]);
});

test('no terminal: importa do disco, pergunta na ordem certa e avisa quando a entrada acaba', () => {
  const cli = (args: string[], input: string) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', 'tsx', 'src/cli.ts', ...args], { input, encoding: 'utf8', env: { ...process.env, LANG: 'pt_BR' } });
  const r = cli(['exemplos/viagem.esp'], 'Ana\nrápido\r\n250');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'Mapa carregado: 3 planetas\nQuem está na nave? Velocidade da nave (km/h)? Isso não é um número. Tente de novo.\nVelocidade da nave (km/h)? Boa viagem, Ana!\nFogueira: 0 h\nVale Cinzento: 3 h\nMar Profundo: 8 h\n');
  const fim = cli(['exemplos/viagem.esp'], '');
  assert.equal(fim.status, 1);
  assert.match(fim.stderr, /ficou sem resposta/);
  assert.match(cli(['verificar', 'exemplos/viagem.esp'], '').stdout, /Nenhum problema/);
});

test('o WebAssembly deixa importar e perguntar para a VM', async () => {
  for (const [fonte, motivo] of [['importar "a.esp"\nmostrar(f(1))', 'importar'], ['mostrar(perguntar("oi"))', 'perguntar']]) {
    const w = await executarWasm(fonte);
    assert.ok(!w.compilado && w.motivo.includes(motivo));
  }
});
