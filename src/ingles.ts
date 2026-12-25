export type Idioma = 'pt' | 'en';

const TIPOS: Record<string, string> = {
  'número': 'number', 'texto': 'text', 'lógico': 'boolean', 'nulo': 'null', 'lista': 'list',
  'objeto': 'object', 'função': 'function', 'quântico': 'quantum', 'desconhecido': 'unknown',
};

const CONTEXTOS: Record<string, string> = {
  'como parâmetro': 'as a parameter',
  'depois de "lembrar"': 'after "lembrar"',
  'depois de "para"': 'after "para"',
  'depois de "capturar"': 'after "capturar"',
  'depois do ponto': 'after the dot',
  'entre a frequência e o valor de "emitir"': 'between the frequency and the value of "emitir"',
  'no "para ... de ... ate ..."': 'in "para ... de ... ate ..."',
  'para abrir os parâmetros da função': 'to open the function parameters',
  'para fechar a lista': 'to close the list',
  'para fechar o objeto': 'to close the object',
  'para fechar o índice': 'to close the index',
};

const tipo = (t: string): string => {
  const lista = /^lista de (.+)$/.exec(t);
  if (lista) return `list of ${tipo(lista[1])}`;
  if (t.startsWith('objeto {')) return 'object' + t.slice(6);
  return TIPOS[t] ?? t;
};

const encontrado = (t: string): string =>
  ({ 'fim da linha': 'the end of the line', 'fim do arquivo': 'the end of the file', 'um texto': 'a text' })[t] ?? t;

const contexto = (c: string): string => {
  const tentar = /^no "tentar" da linha (\d+)$/.exec(c);
  return tentar ? `in the "tentar" on line ${tentar[1]}` : CONTEXTOS[c] ?? c;
};

const plural = (n: string, palavra: string) => `${n} ${palavra}${n === '1' ? '' : 's'}`;

type Regra = [RegExp, (...g: string[]) => string];

const T = '([a-zçãâáéêíóôõúü]+(?: de [a-zçãâáéêíóôõúü]+)?|objeto \\{[^}]*\\})';

const REGRAS: Regra[] = [
  [/^a memória acabou \(recursão profunda demais\?\)$/, () => 'out of memory (recursion too deep?)'],
  [/^silêncio no sistema solar: tudo está sintonizado esperando, e ninguém vai emitir\. O programa principal espera a frequência "(.*)"$/s,
    (f) => `silence in the solar system: everything is tuned in and waiting, and no one will emit. The main program is waiting for frequency "${f}"`],
  [new RegExp(`^não dá para negar um valor do tipo ${T}$`), (t) => `cannot negate a value of type ${tipo(t)}`],
  [new RegExp(`^não dá para criar o campo "(.*)" em um valor do tipo ${T}$`), (c, t) => `cannot create field "${c}" on a value of type ${tipo(t)}`],
  [new RegExp(`^não dá para alterar uma posição de um valor do tipo ${T}$`), (t) => `cannot change a position of a value of type ${tipo(t)}`],
  [/^não dá para percorrer um valor quântico sem observá-lo antes$/, () => 'cannot iterate over a quantum value without observing it first'],
  [new RegExp(`^não dá para percorrer um valor do tipo ${T}$`), (t) => `cannot iterate over a value of type ${tipo(t)}`],
  [new RegExp(`^o "para \\.\\.\\. de \\.\\.\\. ate" precisa de números, não ${T}$`), (t) => `"para ... de ... ate" needs numbers, not ${tipo(t)}`],
  [/^o "para \.\.\. de \.\.\. ate" precisa de números$/, () => '"para ... de ... ate" needs numbers'],
  [/^o passo do "para" não pode ser zero$/, () => 'the step of "para" cannot be zero'],
  [/^"quantico" precisa de uma lista com as possibilidades, como quantico \[1, 2, 3\]$/, () => '"quantico" needs a list of possibilities, like quantico [1, 2, 3]'],
  [/^não dá para sintonizar dentro de mapear, filtrar ou ordenar$/, () => 'cannot tune in inside mapear, filtrar or ordenar'],
  [/^"transmitir" precisa de uma função escrita na linguagem$/, () => '"transmitir" needs a function written in the language'],
  [/^"transmitir" precisa de uma chamada de função, como transmitir sonda\("Mar"\)$/, () => '"transmitir" needs a function call, like transmitir sonda("Mar")'],
  [/^a função (\S+) espera (\d+) argumentos?, mas recebeu (\d+)$/, (f, n, r) => `function ${f} expects ${plural(n, 'argument')}, but got ${r}`],
  [/^a função espera (\d+) argumentos?, mas recebeu (\d+)$/, (n, r) => `the function expects ${plural(n, 'argument')}, but got ${r}`],
  [/^sinais demais transmitidos ao mesmo tempo \(limite de (\d+)\)$/, (n) => `too many signals transmitted at once (limit of ${n})`],
  [/^o ciclo passou de (\d+) voltas; ele precisa de um "ate" ou de um "escapar"$/, (n) => `the cycle went past ${n} loops; it needs an "ate" or an "escapar"`],
  [/^instrução desconhecida (.*)$/, (i) => `unknown instruction ${i}`],
  [/^a variável "(.*)" não existe aqui$/, (v) => `variable "${v}" does not exist here`],
  [new RegExp(`^uma frequência precisa ser um texto ou um número, não ${T}$`), (t) => `a frequency must be a text or a number, not ${tipo(t)}`],
  [/^um valor quântico não pode decidir um caminho sem ser observado antes \(use "observar"\)$/, () => 'a quantum value cannot choose a path without being observed first (use "observar")'],
  [/^o programa passou de ([\d.]+) passos; talvez haja um laço infinito$/, (n) => `the program went past ${n.replace(/\./g, ',')} steps; there may be an infinite loop`],
  [/^superposição grande demais: observe algum valor antes de continuar$/, () => 'superposition too large: observe some value before continuing'],
  [/^divisão por zero$/, () => 'division by zero'],
  [new RegExp(`^não dá para usar "(.*)" com ${T} e ${T}$`), (op, a, b) => `cannot use "${op}" with ${tipo(a)} and ${tipo(b)}`],
  [new RegExp(`^a posição de uma lista precisa ser um número inteiro, não ${T}$`), (t) => `a list position must be an integer, not ${tipo(t)}`],
  [new RegExp(`^a posição de uma lista precisa ser um número, não ${T}$`), (t) => `a list position must be a number, not ${tipo(t)}`],
  [/^a posição (-?\d+) não existe numa lista com (\d+) (?:item|itens)$/, (i, n) => `position ${i} does not exist in a list with ${plural(n, 'item')}`],
  [new RegExp(`^não dá para pegar uma posição de um valor do tipo ${T}$`), (t) => `cannot get a position of a value of type ${tipo(t)}`],
  [/^o objeto não tem o campo "(.*)" \(tem: (.*)\)$/, (c, l) => `the object has no field "${c}" (it has: ${l})`],
  [/^o objeto não tem o campo "(.*)"$/, (c) => `the object has no field "${c}"`],
  [new RegExp(`^um valor do tipo ${T} não tem o campo "(.*)"$`), (t, c) => `a value of type ${tipo(t)} has no field "${c}"`],
  [/^um valor quântico não pode ser chamado como função$/, () => 'a quantum value cannot be called as a function'],
  [new RegExp(`^um valor do tipo ${T} não pode ser chamado como função$`), (t) => `a value of type ${tipo(t)} cannot be called as a function`],
  [/^a pilha de chamadas estourou \(recursão sem fim\?\)$/, () => 'call stack overflow (endless recursion?)'],
  [/^observe o valor quântico antes de chamar "(.*)"$/, (m) => `observe the quantum value before calling "${m}"`],
  [/^"(.*)" espera (\d+) argumentos?, mas recebeu (\d+)$/, (m, n, r) => `"${m}" expects ${plural(n, 'argument')}, but got ${r}`],
  [/^a lista está vazia$/, () => 'the list is empty'],
  [/^uma lista não tem o método "(.*)"$/, (m) => `a list has no method "${m}"`],
  [/^listas não têm o método "(.*)"$/, (m) => `lists have no method "${m}"`],
  [/^"\.repetir\(\)" espera um número inteiro maior ou igual a zero$/, () => '".repetir()" expects an integer greater than or equal to zero'],
  [/^lista grande demais$/, () => 'list too large'],
  [/^código aninhado demais$/, () => 'code nested too deeply'],
  [/^expressão longa demais: divida em partes$/, () => 'expression too long: split it into parts'],
  [/^as casas decimais precisam ser um número inteiro de (-?\d+) a (\d+)$/, (a, b) => `decimal places must be a whole number from ${a} to ${b}`],
  [/^o programa montou texto demais; evite passar listas e objetos grandes para texto tantas vezes$/, () => 'the program built too much text; avoid turning big lists and objects into text so many times'],
  [/^texto grande demais$/, () => 'text too large'],
  [/^um texto não tem o método "(.*)"$/, (m) => `a text has no method "${m}"`],
  [/^textos não têm o método "(.*)"$/, (m) => `texts have no method "${m}"`],
  [new RegExp(`^um valor do tipo ${T} não tem o método "(.*)"$`), (t, m) => `a value of type ${tipo(t)} has no method "${m}"`],
  [/^"\.fatiar\(\)" espera 1 ou 2 argumentos$/, () => '".fatiar()" expects 1 or 2 arguments'],
  [/^"\.fatiar\(\)" espera números$/, () => '".fatiar()" expects numbers'],
  [new RegExp(`^(\\w+)\\(\\) espera um número, não ${T}$`), (f, t) => `${f}() expects a number, not ${tipo(t)}`],
  [/^(\w+)\(\) precisa de pelo menos um número$/, (f) => `${f}() needs at least one number`],
  [new RegExp(`^tamanho\\(\\) não funciona com ${T}$`), (t) => `tamanho() does not work with ${tipo(t)}`],
  [/^não dá para converter (.*) em número$/s, (v) => `cannot convert ${v} to a number`],
  [/^intervalo grande demais$/, () => 'range too large'],
  [/^raiz\(\) de número negativo$/, () => 'raiz() of a negative number'],
  [/^(chaves|valores|tem_campo)\(\) espera um objeto$/, (f) => `${f}() expects an object`],
  [/^esperava "(.*?)" (.+), mas encontrei (.*)$/, (v, c, e) => `expected "${v}" ${contexto(c)}, but found ${encontrado(e)}`],
  [/^esperava um nome (.+), mas encontrei (.*)$/, (c, e) => `expected a name ${contexto(c)}, but found ${encontrado(e)}`],
  [/^esperava o fim da linha, mas encontrei (.*)$/, (e) => `expected the end of the line, but found ${encontrado(e)}`],
  [/^o bloco aberto na linha (\S+) não foi fechado com "fim"$/, (l) => `the block opened on line ${l} was not closed with "fim"`],
  [/^"senao" sem um "se" antes$/, () => '"senao" without a "se" before it'],
  [/^"importar" precisa do nome de um arquivo \.esp entre aspas, como importar "planetas\.esp"$/, () => '"importar" needs the name of an .esp file in quotes, like importar "planetas.esp"'],
  [/^"importar" só pode ser usado fora de blocos e funções$/, () => '"importar" can only be used outside blocks and functions'],
  [/^não encontrei o arquivo "(.*)"$/, (a) => `could not find the file "${a}"`],
  [/^importação em círculo: (.*)$/, (c) => `circular import: ${c.replace(/programa principal/g, 'main program')}`],
  [/^"(.*)" vem de dois arquivos importados; mude o nome em um deles$/, (n) => `"${n}" comes from two imported files; rename it in one of them`],
  [/^"(.*)" já é criado neste arquivo e também vem de "(.*)"; mude um dos nomes$/, (n, a) => `"${n}" is already created in this file and also comes from "${a}"; rename one of them`],
  [/^há um erro na linha (\d+) de (.*?): (.*)$/s, (l, a, m) => `there is an error on line ${l} of ${a}: ${emIngles(m)}`],
  [/^perguntar\(\) ficou sem resposta$/, () => 'perguntar() got no answer'],
  [/^"capturar" sem um "tentar" antes$/, () => '"capturar" without a "tentar" before it'],
  [/^"fim" sem um bloco aberto$/, () => '"fim" without an open block'],
  [/^só dá para atribuir a um nome, a um campo ou a uma posição de lista$/, () => 'you can only assign to a name, a field or a list position'],
  [/^depois de "para nome" use "em lista" ou "de início ate fim"$/, () => 'after "para name" use "em list" or "de start ate end"'],
  [/^o parâmetro "(.*)" aparece duas vezes$/, (p) => `parameter "${p}" appears twice`],
  [/^esperava o nome de um campo$/, () => 'expected the name of a field'],
  [/^esperava um valor, mas encontrei (.*)$/, (e) => `expected a value, but found ${encontrado(e)}`],
  [/^chave "\{" sem fechamento dentro do texto$/, () => 'unclosed "{" inside the text'],
  [/^interpolação vazia "\{\}" dentro do texto$/, () => 'empty interpolation "{}" inside the text'],
  [/^não entendi a interpolação \{(.*)\}$/s, (c) => `could not understand the interpolation {${c}}`],
  [/^"supernova" só pode ser usada dentro de um "ciclo"$/, () => '"supernova" can only be used inside a "ciclo"'],
  [/^"escapar" só pode ser usado dentro de um "ciclo"$/, () => '"escapar" can only be used inside a "ciclo"'],
  [/^"(\w+)" só pode ser usado dentro de "enquanto" ou "para"$/, (p) => `"${p}" can only be used inside "enquanto" or "para"`],
  [/^"retornar" só pode ser usado dentro de uma função$/, () => '"retornar" can only be used inside a function'],
  [/^texto sem as aspas de fechamento$/, () => 'text without closing quotes'],
  [/^caractere inesperado "(.*)"$/, (c) => `unexpected character "${c}"`],
  [/^"(.*)" foi criada dentro do ciclo da linha (\d+) e some no fim de cada volta; para ela sobreviver, use "lembrar"$/,
    (n, l) => `"${n}" was created inside the cycle on line ${l} and disappears at the end of each loop; to keep it, use "lembrar"`],
  [/^a função "(.*)" é usada antes de ser definida \(linha (\d+)\)$/, (f, l) => `function "${f}" is used before it is defined (line ${l})`],
];

/** Uma mensagem curta de erro ou aviso da Espiral, em inglês. Mensagens sem tradução voltam como estão. */
export function emIngles(mensagem: string): string {
  let sugestao = '';
  const s = /\. Você quis dizer "([^"]*)"\?$/.exec(mensagem);
  if (s) { sugestao = `. Did you mean "${s[1]}"?`; mensagem = mensagem.slice(0, s.index); }
  for (const [re, f] of REGRAS) {
    const m = re.exec(mensagem);
    if (m) return f(...m.slice(1)) + sugestao;
  }
  return mensagem + (s ? sugestao : '');
}

export function traduzir(mensagem: string, idioma: Idioma): string {
  return idioma === 'en' ? emIngles(mensagem) : mensagem;
}

export function cabecalho(tipo: 'sintaxe' | 'execucao', linha: number, idioma: Idioma, arquivo: string | null = null): string {
  if (idioma === 'en') return `${tipo === 'sintaxe' ? 'Syntax error' : 'Error'} on line ${linha}${arquivo ? ` of ${arquivo}` : ''}`;
  return `${tipo === 'sintaxe' ? 'Erro de sintaxe' : 'Erro'} na linha ${linha}${arquivo ? ` de ${arquivo}` : ''}`;
}
