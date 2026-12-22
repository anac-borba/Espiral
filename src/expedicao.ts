// Tutorial em forma de expedição: cada planeta ensina uma parte da linguagem.
// A verificação roda o código da pessoa e, logo depois, um código de teste escondido.
import { executar, type Resultado } from './index.ts';

export interface Missao {
  id: string;
  planeta: string;
  conceito: string;
  historia: string;
  objetivo: string;
  codigoInicial: string;
  dica: string;
  /** Trechos que o código precisa usar (para garantir que o conceito foi praticado). */
  requisitos: { padrao: RegExp; mensagem: string }[];
  /** Código anexado depois do da pessoa; deve mostrar "__ok" quando tudo estiver certo. */
  teste: string;
  /** O que entra no diário de bordo quando a missão é concluída. */
  diario: string;
  solucao: string;
}

export const MISSOES: Missao[] = [
  {
    id: 'fogueira', planeta: 'Fogueira', conceito: 'Mostrar algo na tela',
    historia: 'Você acorda ao lado da fogueira, no seu planeta natal. Antes de partir, o observatório pede um sinal de que o rádio da nave funciona.',
    objetivo: 'Mostre exatamente o texto "Olá, sistema solar!".',
    codigoInicial: '# Use mostrar("...") para escrever na saída.\n',
    dica: 'mostrar("Olá, sistema solar!")',
    requisitos: [],
    teste: '__s = __saida\n',
    diario: 'O rádio funciona. A expedição pode começar.',
    solucao: 'mostrar("Olá, sistema solar!")',
  },
  {
    id: 'vale', planeta: 'Vale Cinzento', conceito: 'Variáveis e textos',
    historia: 'No Vale Cinzento, a torre de controle precisa registrar a nave antes da decolagem.',
    objetivo: 'Crie as variáveis nave (com o nome da sua nave) e combustivel (um número) e mostre "Nave <nome> pronta com <combustivel>% de combustível", usando {} dentro do texto.',
    codigoInicial: 'nave = "?"\ncombustivel = 0\n# mostre a frase usando {nave} e {combustivel}\n',
    dica: 'mostrar("Nave {nave} pronta com {combustivel}% de combustível")',
    requisitos: [{ padrao: /\{\s*nave\s*\}/, mensagem: 'Use {nave} dentro do texto.' }, { padrao: /\{\s*combustivel\s*\}/, mensagem: 'Use {combustivel} dentro do texto.' }],
    teste: 'se tipo(nave) != "texto" ou nave == "?"\n  mostrar("__erro: dê um nome de verdade para a nave")\nsenao se tipo(combustivel) != "número" ou combustivel <= 0\n  mostrar("__erro: combustivel precisa ser um número maior que zero")\nsenao se nao __saida.contem("Nave {nave} pronta com {combustivel}% de combustível")\n  mostrar("__erro: a frase não está igual à pedida")\nfim\n',
    diario: 'A nave foi registrada na torre do Vale Cinzento.',
    solucao: 'nave = "Pirilampo"\ncombustivel = 86\nmostrar("Nave {nave} pronta com {combustivel}% de combustível")',
  },
  {
    id: 'gemeos', planeta: 'Gêmeos de Areia', conceito: 'Decisões com se e senao',
    historia: 'Nos Gêmeos de Areia, a areia passa de um planeta para o outro. Ficar na superfície quando ela sobe é perigoso.',
    objetivo: 'Escreva a função alerta(areia) que devolve "perigo" se areia for maior que 70, "atenção" se for maior que 40, e "seguro" nos outros casos.',
    codigoInicial: 'func alerta(areia)\n  # use se, senao se e senao\n  retornar "?"\nfim\n',
    dica: 'se areia > 70\n  retornar "perigo"\nsenao se areia > 40\n  retornar "atenção"\nsenao\n  retornar "seguro"\nfim',
    requisitos: [{ padrao: /\bsen[aã]o\b/, mensagem: 'Use senao para os outros casos.' }],
    teste: 'para caso em [[90, "perigo"], [71, "perigo"], [70, "atenção"], [50, "atenção"], [40, "seguro"], [3, "seguro"]]\n  se alerta(caso[0]) != caso[1]\n    mostrar("__erro: alerta({caso[0]}) deveria ser \\"{caso[1]}\\", mas foi \\"{alerta(caso[0])}\\"")\n  fim\nfim\n',
    diario: 'Aprendi a ler o nível da areia antes de pousar.',
    solucao: 'func alerta(areia)\n  se areia > 70\n    retornar "perigo"\n  senao se areia > 40\n    retornar "atenção"\n  senao\n    retornar "seguro"\n  fim\nfim',
  },
  {
    id: 'mar', planeta: 'Mar Profundo', conceito: 'Listas e repetição',
    historia: 'O Mar Profundo tem ilhas que sobem e descem com os ciclones. A sonda mediu a profundidade em vários pontos.',
    objetivo: 'Use um "para" para somar as profundidades da lista e mostre "Profundidade total: <soma> m".',
    codigoInicial: 'profundidades = [120, 85, 340, 15, 60]\ntotal = 0\n# percorra a lista com para ... em ...\n',
    dica: 'para p em profundidades\n  total += p\nfim\nmostrar("Profundidade total: {total} m")',
    requisitos: [{ padrao: /\bpara\b[\s\S]*\bem\b/, mensagem: 'Use "para ... em profundidades".' }],
    teste: 'se nao __saida.contem("Profundidade total: 620 m")\n  mostrar("__erro: a soma deveria dar 620")\nfim\n',
    diario: 'O Mar Profundo tem 620 m somando os pontos medidos.',
    solucao: 'profundidades = [120, 85, 340, 15, 60]\ntotal = 0\npara p em profundidades\n  total += p\nfim\nmostrar("Profundidade total: {total} m")',
  },
  {
    id: 'gigante', planeta: 'Gigante Verde', conceito: 'Funções',
    historia: 'O Gigante Verde é coberto de tempestades. Para escapar da gravidade, o computador de bordo precisa de uma conta.',
    objetivo: 'Escreva a função escape(massa, raio) que devolve a raiz de 2 vezes massa dividido por raio, arredondada para 1 casa decimal.',
    codigoInicial: 'func escape(massa, raio)\n  retornar 0\nfim\n\nmostrar(escape(50, 2))\n',
    dica: 'retornar arredondar(raiz(2 * massa / raio), 1)',
    requisitos: [{ padrao: /\bfunc\s+escape\b/, mensagem: 'Defina a função escape.' }],
    teste: 'para caso em [[50, 2, 7.1], [8, 1, 4], [100, 8, 5]]\n  se escape(caso[0], caso[1]) != caso[2]\n    mostrar("__erro: escape({caso[0]}, {caso[1]}) deveria ser {caso[2]}")\n  fim\nfim\n',
    diario: 'Calculei a velocidade de escape do Gigante Verde.',
    solucao: 'func escape(massa, raio)\n  retornar arredondar(raiz(2 * massa / raio), 1)\nfim\n\nmostrar(escape(50, 2))',
  },
  {
    id: 'lua', planeta: 'Lua Quântica', conceito: 'Valores quânticos',
    historia: 'A Lua Quântica muda de lugar sempre que ninguém está olhando. Ela pode estar em órbita de qualquer planeta.',
    objetivo: 'Guarde em lua um valor quântico com as possibilidades "Mar", "Gigante" e "Cometa", mostre as possibilidades e depois guarde em onde o resultado de observar a lua.',
    codigoInicial: '# lua = quantico [...]\n',
    dica: 'lua = quantico ["Mar", "Gigante", "Cometa"]\nmostrar(possibilidades(lua))\nonde = observar lua',
    requisitos: [{ padrao: /\bqu[aâ]ntico\b/, mensagem: 'Crie a lua com quantico.' }, { padrao: /\bobservar\b/, mensagem: 'Use observar para colapsar a lua.' }],
    teste: 'se eh_quantico(lua)\n  mostrar("__erro: a lua ainda está em superposição: observe a variável lua")\nsenao se nao ["Mar", "Gigante", "Cometa"].contem(onde) ou onde != lua\n  mostrar("__erro: onde deveria ser o lugar onde a lua foi observada")\nfim\n',
    diario: 'Observei a Lua Quântica. Enquanto eu olhar, ela não sai do lugar.',
    solucao: 'lua = quantico ["Mar", "Gigante", "Cometa"]\nmostrar(possibilidades(lua))\nonde = observar lua',
  },
  {
    id: 'cometa', planeta: 'Cometa Branco', conceito: 'Loop temporal',
    historia: 'Dentro do Cometa Branco há uma porta com um código. Você tem uma tentativa por ciclo, e o sol explode a cada erro.',
    objetivo: 'Use um ciclo para testar os códigos 1, 2, 3... (um por volta), lembrando qual é o próximo. O certo é o primeiro número cujo resto da divisão de 7 vezes ele por 10 dá 3. Use supernova quando errar e mostre "Porta aberta com o código <n>".',
    codigoInicial: 'lembrar tentativa = 0\n\nciclo\n  tentativa += 1\n  # se errar, supernova; se acertar, mostre e escape\nfim\n',
    dica: 'se (tentativa * 7) % 10 != 3\n  supernova\nfim\nmostrar("Porta aberta com o código {tentativa}")\nescapar',
    requisitos: [{ padrao: /\bciclo\b/, mensagem: 'Use um ciclo.' }, { padrao: /\blembrar\b/, mensagem: 'Lembre da tentativa entre os ciclos.' }, { padrao: /\bsupernova\b/, mensagem: 'Use supernova quando o código estiver errado.' }],
    teste: 'se nao __saida.contem("Porta aberta com o código 9")\n  mostrar("__erro: o código certo é 9 — confira a conta (tentativa * 7) % 10 == 3")\nfim\n',
    diario: 'Abri a porta do Cometa Branco no nono ciclo. O que eu lembrei me trouxe até aqui.',
    solucao: 'lembrar tentativa = 0\n\nciclo\n  tentativa += 1\n  se (tentativa * 7) % 10 != 3\n    supernova\n  fim\n  mostrar("Porta aberta com o código {tentativa}")\n  escapar\nfim',
  },
  {
    id: 'centro', planeta: 'Centro do Universo', conceito: 'Sinais',
    historia: 'Para chegar ao centro do universo, três sondas precisam responder ao mesmo tempo, cada uma de um ponto do sistema.',
    objetivo: 'Escreva a função sonda(nome) que emite o nome na frequência "centro", transmita três sondas e sintonize "centro" três vezes, guardando as respostas na lista respostas.',
    codigoInicial: 'respostas = []\n\nfunc sonda(nome)\n  # emitir "centro", nome\nfim\n\n# transmitir sonda("...") três vezes\n# depois, sintonizar "centro" três vezes\n',
    dica: 'transmitir sonda("Mar")\ntransmitir sonda("Gigante")\ntransmitir sonda("Cometa")\npara i de 1 ate 3\n  respostas.adicionar(sintonizar "centro")\nfim',
    requisitos: [{ padrao: /\btransmitir\b/, mensagem: 'Transmita as sondas.' }, { padrao: /\bemitir\b/, mensagem: 'A sonda precisa emitir na frequência "centro".' }, { padrao: /\bsintonizar\b/, mensagem: 'Sintonize a frequência "centro".' }],
    teste: 'se tamanho(respostas) != 3\n  mostrar("__erro: respostas deveria ter 3 itens, mas tem {tamanho(respostas)}")\nfim\n',
    diario: 'As três sondas responderam juntas. O sinal do centro do universo ficou claro.',
    solucao: 'respostas = []\n\nfunc sonda(nome)\n  emitir "centro", nome\nfim\n\ntransmitir sonda("Mar")\ntransmitir sonda("Gigante")\ntransmitir sonda("Cometa")\npara i de 1 ate 3\n  respostas.adicionar(sintonizar "centro")\nfim\nmostrar(respostas)',
  },
];

export interface Veredito { ok: boolean; mensagens: string[]; resultado: Resultado }

/** Roda o código da missão com o teste escondido e diz se a missão foi cumprida. */
export function verificarMissao(m: Missao, fonte: string): Veredito {
  const resultado = executar(fonte, { gravar: true });
  if (resultado.erro) return { ok: false, mensagens: [resultado.erro.message], resultado };
  const faltando = m.requisitos.filter((r) => !r.padrao.test(fonte.replace(/#.*$/gm, ''))).map((r) => r.mensagem);
  if (m.id === 'fogueira' && !resultado.saida.includes('Olá, sistema solar!')) faltando.push('A saída precisa ser exatamente "Olá, sistema solar!".');
  // O teste vê a saída do programa na variável __saida.
  const saida = JSON.stringify(resultado.saida.join('\n')).replace(/\{/g, '\\{').replace(/\}/g, '\\}');
  const teste = executar(`${fonte}\n__saida = ${saida}\n${m.teste}`, { gravar: false, semente: 22 });
  const erros = teste.erro ? [teste.erro.message] : teste.saida.filter((s) => s.startsWith('__erro: ')).map((s) => s.slice(8));
  const mensagens = [...faltando, ...erros];
  return { ok: mensagens.length === 0, mensagens, resultado };
}
