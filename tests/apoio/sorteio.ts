type T = 'num' | 'bool' | 'texto' | 'nums' | 'textos' | 'tabela' | 'ficha' | 'conta' | 'frase';
const TIPOS: T[] = ['num', 'bool', 'texto', 'nums', 'textos', 'tabela', 'ficha'];

/** Escreve um programa sorteado, sempre o mesmo para a mesma semente, só com o que o WebAssembly compila. */
export function programaSorteado(semente: number): string {
  let s = semente * 7919 + 1;
  const sorte = (n: number) => { s = (s * 48271) % 2147483647; return s % n; };
  const um = <X>(l: X[]): X => l[sorte(l.length)];
  const linhas: string[] = [];
  let nivel = 0, laco = 0, param = 0;
  const vars: Record<T, string[]> = { num: ['a', 'b'], bool: ['p'], texto: ['t', 'u'], nums: ['l', 'm'], textos: ['k'], tabela: ['g'], ficha: ['o', 'q'], conta: ['c', 'j', 'dobro'], frase: ['w'] };
  let ciclos = 0;
  /** Às vezes o programa sorteado pode falhar, para comparar também os erros. */
  const arriscar = (arriscado: () => string, seguro: () => string) => (sorte(25) === 0 ? arriscado() : seguro());
  const escrever = (l: string) => linhas.push('  '.repeat(nivel) + l);
  const curta = (tipos: T[], ret: T, d: number) => {
    const ps = tipos.map(() => `x${param++}`);
    ps.forEach((p, i) => vars[tipos[i]].push(p));
    const corpo = e(ret, d);
    ps.forEach((_, i) => vars[tipos[i]].pop());
    return `func(${ps.join(', ')}) => ${corpo}`;
  };

  function e(t: T, d: number): string {
    if (d <= 0 || sorte(5) === 0) {
      if (sorte(3)) return um(vars[t]);
      switch (t) {
        case 'num': return um(['0', '1', '2', '3', '7', '0.5', '10', '(-1)', '(-2.5)']);
        case 'bool': return um(['verdadeiro', 'falso']);
        case 'texto': return um(['""', '"a"', '"Zé"', '"b c"', '"lua 😀"', '"10"', '"É"']);
        case 'nums': return um(['[1, 2, 3]', '[0]', '[5, 3, 5, 1]', 'intervalo(4)']);
        case 'textos': return um(['["b", "a", "É"]', '["x"]', '"a b a".dividir()']);
        case 'tabela': return um(['[[1], [2, 3]]', '[[0, 1], [0, 1]]']);
        case 'ficha': return um(['{x: 1, n: "sol"}', '{x: 0, n: ""}']);
        case 'conta': return um(['dobro', 'somador(2)', 'contador()']);
        case 'frase': return 'func(v) => "<{v}>"';
      }
    }
    const x = (q: T) => e(q, d - 1), lista = () => um<T>(['nums', 'textos', 'tabela']);
    const item = (l: T): T => (l === 'nums' ? 'num' : l === 'textos' ? 'texto' : 'nums');
    switch (t) {
      case 'num': return um([
        () => `(${x('num')} ${um(['+', '-', '*'])} ${x('num')})`, () => `(${x('num')} ${um(['/', '%'])} ${arriscar(() => x('num'), () => `(absoluto(${x('num')}) + 1)`)})`, () => `tamanho(${x(um<T>(['texto', 'nums', 'textos', 'tabela']))})`,
        () => `(-${x('num')})`, () => `${um(['piso', 'teto', 'absoluto', 'soma'])}(${x('num')})`, () => `${um(['soma', 'media', 'maximo', 'minimo'])}(${arriscar(() => x('nums'), () => `([1] + ${x('nums')})`)})`,
        () => arriscar(() => `${x('nums')}[${x('num')}]`, () => `(${x('nums')} + [8, 6])[${um(['0', '1', '-1', '-2'])}]`), () => `${arriscar(() => x('nums'), () => `(${x('nums')} + [9])`)}.${um(['primeiro', 'ultimo'])}()`, () => { const l = lista(); return `${x(l)}.${um(['posicao', 'contar'])}(${x(item(l))})`; },
        () => `${x('texto')}.posicao(${x('texto')})`, () => `${x('nums')}.reduzir(${curta(['num', 'num'], 'num', d - 1)}, ${x('num')})`, () => `arredondar(${x('num')}, 1)`, () => `(${x('num')} ou ${x('num')})`,
        () => `${x('ficha')}.x`, () => `${x('ficha')}["x"]`, () => 'aleatorio(1, 9)', () => 'ciclo_atual()', () => `${um(vars.conta)}(${x('num')})`, () => `${um(vars.conta)}(${x('num')})`, () => `[${x('conta')}, ${x('conta')}][${um(['0', '1'])}](${x('num')})`, () => `${x('nums')}.reduzir(${um(['somar', 'fsomar'])}, 0)`, () => `[${x('ficha')}, ${x('ficha')}].posicao(${x('ficha')})`,
      ])();
      case 'bool': return um([
        () => { const q = um(TIPOS); return `(${x(q)} ${um(['==', '!='])} ${x(q)})`; }, () => { const q = um<T>(['num', 'texto']); return `(${x(q)} ${um(['<', '>', '<=', '>='])} ${x(q)})`; },
        () => `(${x('bool')} ${um(['e', 'ou'])} ${x('bool')})`, () => `(nao ${x(um(TIPOS))})`, () => { const l = lista(); return `${x(l)}.contem(${x(item(l))})`; },
        () => `${x('texto')}.${um(['contem', 'comeca_com', 'termina_com'])}(${x('texto')})`, () => { const l = lista(); return `${x(l)}.${um(['algum', 'todos'])}(${curta([item(l)], um(TIPOS), d - 1)})`; },
      ])();
      case 'texto': return um([
        () => `(${x('texto')} + ${x(um(TIPOS))})`, () => `(${x(um(TIPOS))} + ${x('texto')})`, () => `texto(${x(um(TIPOS))})`, () => `inspecionar(${x(um(TIPOS))})`,
        () => `${x('texto')}.${um(['maiusculas', 'minusculas', 'aparar'])}()`, () => `${x('texto')}.fatiar(${x('num')}, ${x('num')})`, () => arriscar(() => `${x('texto')}[${x('num')}]`, () => `(${x('texto')} + "ç😀")[${um(['0', '1', '-1', '-2'])}]`),
        () => `${x(lista())}.juntar(${x('texto')})`, () => `${x('texto')}.trocar(${x('texto')}, "-")`, () => `(${x('texto')} * 2)`, () => `w(${x('texto')})`, () => `${x('textos')}.mapear(w).juntar("")`, () => `(${x('textos')} + ["w"]).ultimo()`, () => `(${x('texto')} e ${x('texto')})`,
        () => `${x('ficha')}.n`, () => `chaves(${x('ficha')}).juntar(${x('texto')})`, () => `[${x('ficha')}, ${x('ficha')}].ordenar(${(() => { const [a, b] = [`x${param++}`, `x${param++}`]; return `func(${a}, ${b}) => ${a}.x - ${b}.x`; })()}).primeiro().n`,
      ])();
      case 'ficha': return um([
        () => `{x: ${x('num')}, n: ${x('texto')}}`, () => `(${x('ficha')} ou ${x('ficha')})`, () => `[${x('ficha')}, ${x('ficha')}].unicos()[0]`, () => `${x('nums')}.mapear(func(v) => {x: 1, n: "{v}"}).reduzir(func(a, b) => b, ${x('ficha')})`,
      ])();
      case 'conta': return um([() => curta(['num'], 'num', d - 1), () => `somador(${x('num')})`, () => 'contador()', () => `compor(${x('conta')}, ${x('conta')})`])();
      case 'frase': return curta(['texto'], 'texto', d - 1);
      default: return um([
        () => `${x(t)}.${um(['ordenar', 'inverter', 'unicos'])}()`, () => `${x(t)}.fatiar(${x('num')})`, () => `${x(t)}.fatiar(${x('num')}, ${x('num')})`, () => `(${x(t)} + ${x(t)})`,
        () => `${x(t)}.filtrar(${curta([item(t)], um(TIPOS), d - 1)})`, () => { const l = lista(); return `${x(l)}.mapear(${curta([item(l)], item(t), d - 1)})`; },
        () => `${x(t)}.ordenar(${(() => { const [a, b] = [`x${param++}`, `x${param++}`]; return `func(${a}, ${b}) => ${um([`tamanho("{${a}}") - tamanho("{${b}}")`, `tamanho("{${b}}") - tamanho("{${a}}")`])}`; })()})`,
        () => `[${x(item(t))}, ${x(item(t))}]`, () => (t === 'nums' ? `${x('nums')}.mapear(${um(vars.conta)})` : x(t)), () => (t === 'textos' ? `${x('texto')}.dividir(${x('texto')})` : t === 'nums' ? `intervalo(${1 + sorte(5)})` : `[${x('nums')}]`),
      ])();
    }
  }

  function instrucao(d: number) {
    const t = um(TIPOS), alvo = um(vars[t].filter((v) => !/^[xir]\d/.test(v)));
    um([
      () => escrever(`${alvo} = ${e(t, 2)}`), () => escrever(`mostrar(${e(um(TIPOS), 3)}, ${e(um(TIPOS), 2)})`), () => escrever(`mostrar("{${um(vars[t])}} {${um(vars.num)}}")`),
      () => escrever(`${um(['l', 'm'])}.adicionar(${e('num', 2)})`), () => escrever(`k.adicionar(${e('texto', 1)})`), () => escrever(`g.adicionar(${e('nums', 1)})`),
      () => { const l = um(['l', 'm']); escrever(`${l}.adicionar(2)`); escrever(`${l}[${arriscar(() => e('num', 1), () => um(['0', '-1']))}] ${um(['=', '+=', '*='])} ${e('num', 2)}`); }, () => { const l = um(['l', 'k', 'g']); escrever(`se ${l}`); nivel++; escrever(`mostrar(${l}.remover(${arriscar(() => e('num', 1), () => um(['0', '-1']))}))`); nivel--; escrever('fim'); },
      () => { const [v, q] = um<[string, T]>([['c', 'conta'], ['j', 'conta'], ['w', 'frase']]); escrever(`${v} = ${e(q, 2)}`); },
      () => {
        const v = `z${laco++}`;
        escrever('tentar'); bloco(d); if (sorte(2)) escrever(`  mostrar(${um(['1 / 0', '[1][3]', 'numero("x")', 'raiz(-4)'])})`);
        escrever(`capturar${sorte(4) ? ` ${v}` : ''}`); if (linhas[linhas.length - 1].endsWith(v)) escrever(`  mostrar(${v}.mensagem, ${v}.linha)`); bloco(d); escrever('fim');
      },
      () => escrever(`t += ${e(um(TIPOS), 1)}`), () => escrever(`mostrar(calcular(${e('num', 1)}, ${e('nums', 1)}))`),
      () => { escrever(`se ${e(um(TIPOS), 2)}`); bloco(d); if (sorte(2)) { escrever('senao'); bloco(d); } escrever('fim'); },
      () => {
        const l = um<T>(['nums', 'textos', 'texto']), v = `i${laco++}`, q: T = l === 'nums' ? 'num' : 'texto';
        escrever(`para ${v} em ${e(l, 1)}.fatiar(0, 4)`); vars[q].push(v); bloco(d, true); vars[q].splice(vars[q].indexOf(v), 1); escrever('fim');
      },
      () => { const f = um(['o', 'q']); escrever(sorte(2) ? `${f}.x ${um(['=', '+=', '-='])} ${e('num', 2)}` : `${f}["n"] ${um(['=', '+='])} ${e('texto', 1)}`); }, () => escrever(`${um(['o', 'q'])} = ${um(['o', 'q'])}`),
      () => {
        const r = `r${laco++}`, guarda = ciclos === 0;
        escrever(`ciclo ate ciclo_atual() >= ${1 + sorte(3)}${sorte(3) ? '' : ` ou ${e('bool', 1)}`}`);
        nivel++; ciclos++;
        if (guarda) { escrever(`lembrar ${r} = ${e('num', 1)}`); escrever(`${r} += ${e('num', 1)}`); vars.num.push(r); }
        nivel--; bloco(d); nivel++;
        if (sorte(3) === 0) { escrever(`se ${e('bool', 1)}`); escrever(`  ${um(['supernova', 'escapar'])}`); escrever('fim'); }
        escrever(`mostrar(ciclo_atual(), ${guarda ? r : 'a'})`);
        ciclos--; nivel--;
        if (guarda) vars.num.splice(vars.num.indexOf(r), 1);
        escrever('fim');
      },
      () => { const v = `i${laco++}`; escrever(`para ${v} de 0 ate ${sorte(4)}`); vars.num.push(v); bloco(d, true); vars.num.splice(vars.num.indexOf(v), 1); escrever('fim'); },
    ])();
  }
  function bloco(d: number, emLaco = false) {
    nivel++;
    const n = 1 + sorte(2);
    for (let i = 0; i < n; i++) if (d > 0) instrucao(d - 1); else escrever(`mostrar(${e(um(TIPOS), 1)})`);
    if (emLaco && sorte(4) === 0) escrever(um(['parar', 'continuar']));
    nivel--;
  }

  escrever('func calcular(n, lista)\n  se n > 2\n    lista.adicionar(n)\n    retornar lista\n  fim\n  retornar lista.mapear(func(v) => v + n)\nfim');
  escrever('func dobro(n) => n * 2\nfunc somar(x, y) => x + y\nfunc somador(n)\n  retornar func(x) => x + n\nfim\nfunc contador()\n  feitos = 0\n  func proximo(v)\n    feitos += v\n    retornar feitos\n  fim\n  retornar proximo\nfim\nfunc compor(f, h) => func(x) => f(h(x))');
  escrever('c = somador(1)\nj = contador()\nw = func(v) => v + "!"\nfsomar = somar');
  escrever('a = 1\nb = 2.5\np = verdadeiro\nt = "Olá"\nu = ""\nl = [4, 2, 9]\nm = []\nk = ["um", "dois"]\ng = [[1], [2, 3]]\no = {x: 1, n: "lua"}\nq = {x: 2, n: ""}');
  for (let i = 0; i < 12; i++) instrucao(2);
  return linhas.join('\n');
}
