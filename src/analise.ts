import { talvez } from './sugestao.ts';
import type { Expr, Instr, Programa } from './ast.ts';
import { Compilador } from './compilador.ts';
import { ligar, nomesOferecidos, type Modulo, type Origem } from './modulos.ts';
import { ErroEspiral } from './erros.ts';
import { PALAVRAS, tokenizar } from './lexico.ts';
import { Parser } from './parser.ts';

export interface Diagnostico { linha: number; mensagem: string; gravidade: 'erro' | 'aviso' }
export interface Simbolo { nome: string; tipo: 'funcao' | 'variavel' | 'lembrado' | 'parametro'; linha: number; detalhe: string; importadoDe?: string }

type Tipo =
  | { k: 'numero' | 'texto' | 'logico' | 'nulo' | '?' }
  | { k: 'lista'; item: Tipo }
  | { k: 'objeto'; campos: Map<string, Tipo> | null }
  | { k: 'funcao'; params: number | null; ret: Tipo }
  | { k: 'quantico'; item: Tipo };

const T = {
  numero: { k: 'numero' } as Tipo, texto: { k: 'texto' } as Tipo, logico: { k: 'logico' } as Tipo,
  nulo: { k: 'nulo' } as Tipo, nada: { k: '?' } as Tipo,
  lista: (item: Tipo): Tipo => ({ k: 'lista', item }),
};

export function nomeDoTipo(t: Tipo): string {
  switch (t.k) {
    case 'numero': return 'número';
    case 'texto': return 'texto';
    case 'logico': return 'lógico';
    case 'nulo': return 'nulo';
    case '?': return 'desconhecido';
    case 'lista': return t.item.k === '?' ? 'lista' : `lista de ${nomeDoTipo(t.item)}`;
    case 'objeto': return t.campos ? `objeto {${[...t.campos.keys()].join(', ')}}` : 'objeto';
    case 'funcao': return t.params === null ? 'função' : `função de ${t.params} ${t.params === 1 ? 'argumento' : 'argumentos'}`;
    case 'quantico': return t.item.k === '?' ? 'quântico' : `quântico de ${nomeDoTipo(t.item)}`;
  }
}

function unir(a: Tipo, b: Tipo): Tipo {
  if (a.k !== b.k) return T.nada;
  if (a.k === 'lista' && b.k === 'lista') return T.lista(unir(a.item, b.item));
  if (a.k === 'quantico' && b.k === 'quantico') return { k: 'quantico', item: unir(a.item, b.item) };
  return a;
}

export const NATIVAS: Record<string, { ret: Tipo; doc: string; params: string }> = {
  mostrar: { ret: T.nulo, params: '...valores', doc: 'Escreve os valores na saída, separados por espaço.' },
  tamanho: { ret: T.numero, params: 'valor', doc: 'Quantidade de itens de uma lista, letras de um texto, campos de um objeto ou possibilidades de um valor quântico.' },
  perguntar: { ret: T.texto, params: 'pergunta', doc: 'Mostra a pergunta, espera a resposta de quem usa o programa e a devolve como texto.' },
  texto: { ret: T.texto, params: 'valor', doc: 'Converte qualquer valor em texto.' },
  inspecionar: { ret: T.texto, params: 'valor', doc: 'Texto que mostra o valor como no código: textos aparecem entre aspas.' },
  numero: { ret: T.numero, params: 'valor', doc: 'Converte um texto em número. Aceita vírgula decimal.' },
  tipo: { ret: T.texto, params: 'valor', doc: 'Nome do tipo do valor: "número", "texto", "lista"...' },
  intervalo: { ret: T.lista(T.numero), params: 'inicio, fim', doc: 'Lista de números de início até fim, sem incluir o fim. Com um argumento, começa em 0.' },
  possibilidades: { ret: T.lista(T.nada), params: 'quantico', doc: 'Lista com todas as possibilidades de um valor quântico, sem observá-lo.' },
  eh_quantico: { ret: T.logico, params: 'valor', doc: 'Verdadeiro se o valor ainda está em superposição.' },
  arredondar: { ret: T.numero, params: 'numero, casas', doc: 'Arredonda para o número de casas decimais (0 por padrão).' },
  raiz: { ret: T.numero, params: 'numero', doc: 'Raiz quadrada.' },
  absoluto: { ret: T.numero, params: 'numero', doc: 'Valor absoluto (sem sinal).' },
  minimo: { ret: T.numero, params: '...numeros', doc: 'Menor número entre os argumentos ou de uma lista.' },
  maximo: { ret: T.numero, params: '...numeros', doc: 'Maior número entre os argumentos ou de uma lista.' },
  piso: { ret: T.numero, params: 'numero', doc: 'Arredonda para baixo.' },
  chaves: { ret: T.lista(T.texto), params: 'objeto', doc: 'Lista com os nomes dos campos de um objeto.' },
  aleatorio: { ret: T.numero, params: 'minimo, maximo', doc: 'Inteiro sorteado entre mínimo e máximo, incluindo os dois. Usa a semente da execução.' },
  ciclo_atual: { ret: T.numero, params: '', doc: 'Número da volta atual do ciclo mais interno (0 fora de ciclos).' },
  potencia: { ret: T.numero, params: 'base, expoente', doc: 'A base elevada ao expoente.' },
  teto: { ret: T.numero, params: 'numero', doc: 'Arredonda para cima.' },
  soma: { ret: T.numero, params: '...numeros', doc: 'Soma dos números dos argumentos ou de uma lista.' },
  media: { ret: T.numero, params: '...numeros', doc: 'Média dos números dos argumentos ou de uma lista.' },
  valores: { ret: T.lista(T.nada), params: 'objeto', doc: 'Lista com os valores dos campos de um objeto.' },
  tem_campo: { ret: T.logico, params: 'objeto, nome', doc: 'Verdadeiro se o objeto tem um campo com esse nome.' },
  formatar_numero: { ret: T.texto, params: 'numero, casas', doc: 'Número em texto com o número de casas decimais (2 por padrão).' },
};
const METODOS_LISTA: Record<string, [Tipo | 'item' | 'mesma', string]> = {
  adicionar: ['mesma', 'Coloca um item no fim da lista e devolve a própria lista.'],
  remover: ['item', 'Tira o item da posição indicada e o devolve.'],
  contem: [T.logico, 'Verdadeiro se a lista tem o valor.'],
  posicao: [T.numero, 'Posição do valor na lista, ou -1.'],
  tamanho: [T.numero, 'Quantidade de itens.'],
  juntar: [T.texto, 'Junta os itens num texto, com o separador indicado (", " por padrão).'],
  inverter: ['mesma', 'Nova lista na ordem inversa.'],
  ordenar: ['mesma', 'Nova lista ordenada. Aceita uma função de comparação.'],
  mapear: [T.lista(T.nada), 'Nova lista com a função aplicada a cada item.'],
  filtrar: ['mesma', 'Nova lista só com os itens em que a função devolve verdadeiro.'],
  reduzir: [T.nada, 'Combina os itens com a função, a partir de um valor inicial.'],
  primeiro: ['item', 'O primeiro item da lista.'],
  ultimo: ['item', 'O último item da lista.'],
  fatiar: ['mesma', 'Nova lista com os itens de início até fim (sem incluir o fim). Aceita posições negativas.'],
  unicos: ['mesma', 'Nova lista sem itens repetidos.'],
  algum: [T.logico, 'Verdadeiro se a função devolve verdadeiro para algum item.'],
  todos: [T.logico, 'Verdadeiro se a função devolve verdadeiro para todos os itens.'],
  encontrar: ['item', 'O primeiro item em que a função devolve verdadeiro, ou nulo.'],
  contar: [T.numero, 'Quantas vezes o valor aparece na lista.'],
};
const METODOS_TEXTO: Record<string, [Tipo, string]> = {
  maiusculas: [T.texto, 'O texto em letras maiúsculas.'],
  minusculas: [T.texto, 'O texto em letras minúsculas.'],
  aparar: [T.texto, 'O texto sem espaços no começo e no fim.'],
  tamanho: [T.numero, 'Quantidade de letras.'],
  contem: [T.logico, 'Verdadeiro se o texto contém o trecho.'],
  dividir: [T.lista(T.texto), 'Divide o texto no separador (espaço por padrão).'],
  trocar: [T.texto, 'Troca todas as ocorrências de um trecho por outro.'],
  comeca_com: [T.logico, 'Verdadeiro se o texto começa com o trecho.'],
  termina_com: [T.logico, 'Verdadeiro se o texto termina com o trecho.'],
  repetir: [T.texto, 'O texto repetido o número de vezes indicado.'],
  fatiar: [T.texto, 'Pedaço do texto de início até fim (sem incluir o fim). Aceita posições negativas.'],
  posicao: [T.numero, 'Posição do trecho no texto, ou -1.'],
};
export const DOC_PALAVRAS: Record<string, string> = {
  se: 'Executa o bloco se a condição for verdadeira. Pode ter "senao se" e "senao".',
  senao: 'Caminho alternativo de um "se".',
  enquanto: 'Repete o bloco enquanto a condição for verdadeira.',
  para: '"para x em lista" percorre uma lista; "para i de 1 ate 10 passo 2" conta números.',
  ciclo: 'Loop temporal: repete o bloco, e no fim de cada volta tudo o que foi criado nele some. Só sobrevive o que foi guardado com "lembrar".',
  lembrar: 'Guarda uma variável fora da volta do ciclo, para ela sobreviver ao fim do loop. Nas voltas seguintes, a linha é ignorada.',
  supernova: 'Encerra a volta atual do ciclo na hora; a próxima volta começa.',
  escapar: 'Sai do loop temporal.',
  quantico: 'Cria um valor em superposição a partir de uma lista de possibilidades. As contas acontecem em todas elas.',
  observar: 'Colapsa um valor quântico em uma das possibilidades. Se for uma variável, ela muda para sempre.',
  emitir: 'Envia um valor numa frequência: emitir "frequência", valor.',
  sintonizar: 'Espera e recebe o próximo valor emitido numa frequência.',
  transmitir: 'Roda uma função em paralelo, como uma sonda: transmitir sonda("Mar").',
  func: 'Define uma função: func nome(a, b) ... fim, ou func(x) => expressão.',
  importar: 'Roda outro arquivo uma vez e traz as funções e variáveis criadas nele: importar "planetas.esp". Fica fora de blocos.',
  retornar: 'Sai da função devolvendo um valor.',
  tentar: 'Executa o bloco e, se algo der errado, continua no "capturar" em vez de encerrar o programa.',
  capturar: 'O que fazer quando o "tentar" falha. "capturar erro" guarda o que aconteceu em erro.mensagem e erro.linha.',
  fim: 'Fecha um bloco.',
};

interface Info { tipo: Tipo; linha: number; tipoSimbolo: Simbolo['tipo']; importadoDe?: string }

class Verificador {
  diagnosticos: Diagnostico[] = [];
  simbolos: Simbolo[] = [];
  private escopos: Map<string, Info>[] = [new Map()];
  private funcoesGlobais = new Map<string, { params: number; linha: number }>();
  private perdidas = new Map<string, number>();
  private dentroDeFuncao = 0;
  /** Há um `importar` que não dá para seguir daqui, então um nome desconhecido pode ter vindo dele. */
  private nomesIncertos = false;

  constructor(private modulo: Modulo | null = null, private prontos = new Map<Modulo, Map<string, Tipo>>()) {}

  aviso(linha: number, mensagem: string) { this.diagnosticos.push({ linha, mensagem, gravidade: 'aviso' }); }
  erro(linha: number, mensagem: string) { this.diagnosticos.push({ linha, mensagem, gravidade: 'erro' }); }

  programa(p: Programa) {
    for (const s of p.corpo) if (s.tipo === 'funcDecl') this.funcoesGlobais.set(s.funcao.nome!, { params: s.funcao.params.length, linha: s.linha });
    this.bloco(p.corpo);
  }

  private procurar(nome: string): Info | undefined {
    for (let i = this.escopos.length - 1; i >= 0; i--) { const v = this.escopos[i].get(nome); if (v) return v; }
    return undefined;
  }
  private definir(nome: string, info: Info, onde = this.escopos.length - 1) {
    this.escopos[onde].set(nome, info);
    this.perdidas.delete(nome);
    if (!this.simbolos.some((s) => s.nome === nome && s.linha === info.linha))
      this.simbolos.push({ nome, tipo: info.tipoSimbolo, linha: info.linha, detalhe: nomeDoTipo(info.tipo), ...(info.importadoDe ? { importadoDe: info.importadoDe } : {}) });
  }
  private atribuir(nome: string, tipo: Tipo, linha: number) {
    const existente = this.procurar(nome);
    if (existente) { existente.tipo = unir(existente.tipo, tipo); return; }
    this.definir(nome, { tipo, linha, tipoSimbolo: tipo.k === 'funcao' ? 'funcao' : 'variavel' });
  }

  private importar(s: Extract<Instr, { tipo: 'importar' }>) {
    const m = this.modulo?.importados.get(s.caminho);
    if (!m) { this.nomesIncertos = true; return; }
    for (const [nome, tipo] of this.oferecidos(m)) this.definir(nome, { tipo, linha: s.linha, tipoSimbolo: tipo.k === 'funcao' ? 'funcao' : 'variavel', importadoDe: s.caminho });
  }
  private oferecidos(m: Modulo): Map<string, Tipo> {
    let tipos = this.prontos.get(m);
    if (!tipos) {
      const v = new Verificador(m, this.prontos);
      v.programa(m.programa);
      tipos = new Map(nomesOferecidos(m.programa).map((n) => [n, v.escopos[0].get(n)?.tipo ?? T.nada]));
      this.prontos.set(m, tipos);
    }
    return tipos;
  }

  private bloco(instrs: Instr[]) { for (const s of instrs) this.instrucao(s); }

  private instrucao(s: Instr) {
    switch (s.tipo) {
      case 'expr': this.expr(s.expr); return;
      case 'atribuir': {
        const v = this.expr(s.valor);
        if (s.alvo.tipo === 'nome') {
          if (s.op !== '=') { const atual = this.expr(s.alvo); this.operacao(s.op[0], atual, v, s.linha); }
          this.atribuir(s.alvo.nome, s.op === '=' ? v : this.resultado(s.op[0], this.procurar(s.alvo.nome)?.tipo ?? T.nada, v), s.linha);
        } else this.expr(s.alvo);
        return;
      }
      case 'lembrar': {
        const v = this.expr(s.valor);
        const onde = this.escopos.length >= 2 && this.cicloAtivo ? this.escopos.length - 2 : this.escopos.length - 1;
        if (!this.escopos[onde].has(s.nome)) this.definir(s.nome, { tipo: v, linha: s.linha, tipoSimbolo: 'lembrado' }, onde);
        return;
      }
      case 'se':
        for (const r of s.ramos) { this.condicao(r.cond, r.linha); this.bloco(r.corpo); }
        if (s.senao) this.bloco(s.senao);
        return;
      case 'enquanto': this.condicao(s.cond, s.linha); this.bloco(s.corpo); return;
      case 'paraEm': {
        const it = this.expr(s.iteravel);
        if (it.k === 'quantico') this.erro(s.linha, 'não dá para percorrer um valor quântico sem observá-lo antes');
        else if (it.k === 'numero' || it.k === 'logico' || it.k === 'nulo') this.erro(s.linha, `não dá para percorrer um valor do tipo ${nomeDoTipo(it)}`);
        this.atribuir(s.nome, it.k === 'lista' ? it.item : it.k === 'texto' ? T.texto : T.nada, s.linha);
        this.bloco(s.corpo);
        return;
      }
      case 'paraIntervalo':
        for (const e of [s.inicio, s.fim, s.passo]) if (e) { const t = this.expr(e); if (t.k !== 'numero' && t.k !== '?') this.erro(s.linha, `o "para ... de ... ate" precisa de números, não ${nomeDoTipo(t)}`); }
        this.atribuir(s.nome, T.numero, s.linha);
        this.bloco(s.corpo);
        return;
      case 'ciclo': {
        this.escopos.push(new Map());
        const antes = this.cicloAtivo;
        this.cicloAtivo = true;
        this.bloco(s.corpo);
        this.cicloAtivo = antes;
        const volta = this.escopos.pop()!;
        for (const [nome, info] of volta) if (info.tipoSimbolo !== 'lembrado') this.perdidas.set(nome, s.linha);
        if (s.ate) this.condicao(s.ate, s.linha);
        return;
      }
      case 'importar': this.importar(s); return;
      case 'tentar':
        this.bloco(s.corpo);
        if (s.nome) this.atribuir(s.nome, { k: 'objeto', campos: new Map([['mensagem', T.texto], ['linha', T.numero]]) }, s.linha);
        this.bloco(s.captura);
        return;
      case 'funcDecl': {
        const f = s.funcao;
        this.atribuir(f.nome!, { k: 'funcao', params: f.params.length, ret: T.nada }, s.linha);
        const ret = this.funcao(f);
        const info = this.procurar(f.nome!);
        if (info && info.tipo.k === 'funcao') info.tipo.ret = ret;
        return;
      }
      case 'retornar': if (s.valor) this.retornos.push(this.expr(s.valor)); return;
      case 'emitir': this.expr(s.frequencia); this.expr(s.valor); return;
      case 'transmitir': this.expr(s.chamada); return;
      default: return;
    }
  }
  private cicloAtivo = false;
  private retornos: Tipo[] = [];

  private funcao(f: Extract<Expr, { tipo: 'funcao' }>): Tipo {
    const retornosFora = this.retornos, cicloFora = this.cicloAtivo;
    this.retornos = []; this.cicloAtivo = false;
    this.escopos.push(new Map());
    this.dentroDeFuncao++;
    f.params.forEach((p) => this.definir(p, { tipo: T.nada, linha: f.linha, tipoSimbolo: 'parametro' }));
    this.bloco(f.corpo);
    this.dentroDeFuncao--;
    this.escopos.pop();
    const ret = this.retornos.length ? this.retornos.reduce(unir) : T.nulo;
    this.retornos = retornosFora; this.cicloAtivo = cicloFora;
    return ret;
  }

  private condicao(e: Expr, linha: number) {
    const t = this.expr(e);
    if (t.k === 'quantico') this.erro(linha, 'um valor quântico não pode decidir um caminho sem ser observado antes (use "observar")');
  }

  private resultado(op: string, a: Tipo, b: Tipo): Tipo {
    if (a.k === 'quantico' || b.k === 'quantico') return { k: 'quantico', item: this.resultado(op, a.k === 'quantico' ? a.item : a, b.k === 'quantico' ? b.item : b) };
    if (['==', '!=', '<', '>', '<=', '>='].includes(op)) return T.logico;
    if (op === '+') {
      if (a.k === 'texto' || b.k === 'texto') return T.texto;
      if (a.k === 'lista' && b.k === 'lista') return T.lista(unir(a.item, b.item));
    }
    if (a.k === 'numero' && b.k === 'numero') return T.numero;
    if (op === '*' && a.k === 'texto') return T.texto;
    return T.nada;
  }

  private operacao(op: string, a: Tipo, b: Tipo, linha: number) {
    const base = (t: Tipo) => (t.k === 'quantico' ? t.item : t);
    const x = base(a), y = base(b);
    if (x.k === '?' || y.k === '?' || ['==', '!='].includes(op)) return;
    const ok =
      (x.k === 'numero' && y.k === 'numero') ||
      (op === '+' && (x.k === 'texto' || y.k === 'texto')) ||
      (op === '+' && x.k === 'lista' && y.k === 'lista') ||
      (['<', '>', '<=', '>='].includes(op) && x.k === 'texto' && y.k === 'texto') ||
      (op === '*' && x.k === 'texto' && y.k === 'numero');
    if (!ok) this.erro(linha, `não dá para usar "${op}" com ${nomeDoTipo(x)} e ${nomeDoTipo(y)}`);
  }

  expr(e: Expr): Tipo {
    switch (e.tipo) {
      case 'numero': return T.numero;
      case 'texto': e.partes.forEach((p) => typeof p !== 'string' && this.expr(p)); return T.texto;
      case 'logico': return T.logico;
      case 'nulo': return T.nulo;
      case 'nome': {
        const v = this.procurar(e.nome);
        if (v) return v.tipo;
        if (NATIVAS[e.nome]) return { k: 'funcao', params: null, ret: NATIVAS[e.nome].ret };
        const g = this.funcoesGlobais.get(e.nome);
        if (g) {
          if (!this.dentroDeFuncao) this.erro(e.linha, `a função "${e.nome}" é usada antes de ser definida (linha ${g.linha})`);
          return { k: 'funcao', params: g.params, ret: T.nada };
        }
        const perdida = this.perdidas.get(e.nome);
        if (perdida) this.erro(e.linha, `"${e.nome}" foi criada dentro do ciclo da linha ${perdida} e some no fim de cada volta; para ela sobreviver, use "lembrar"`);
        else if (!this.nomesIncertos) this.erro(e.linha, `a variável "${e.nome}" não existe aqui${talvez(e.nome, [...Object.keys(NATIVAS), ...this.funcoesGlobais.keys(), ...this.escopos.flatMap((m) => [...m.keys()])])}`);
        return T.nada;
      }
      case 'lista': {
        const itens = e.itens.map((i) => this.expr(i));
        return T.lista(itens.length ? itens.reduce(unir) : T.nada);
      }
      case 'objeto': return { k: 'objeto', campos: new Map(e.campos.map((c) => [c.chave, this.expr(c.valor)])) };
      case 'binario': {
        const a = this.expr(e.esq), b = this.expr(e.dir);
        this.operacao(e.op, a, b, e.linha);
        return this.resultado(e.op, a, b);
      }
      case 'unario': {
        const t = this.expr(e.valor);
        if (e.op === 'nao') return t.k === 'quantico' ? { k: 'quantico', item: T.logico } : T.logico;
        const b = t.k === 'quantico' ? t.item : t;
        if (b.k !== 'numero' && b.k !== '?') this.erro(e.linha, `não dá para negar um valor do tipo ${nomeDoTipo(b)}`);
        return t;
      }
      case 'curto': this.expr(e.esq); this.expr(e.dir); return T.nada;
      case 'chamada': {
        if (e.alvo.tipo === 'membro') return this.metodo(e.alvo, e.args, e.linha);
        const f = this.expr(e.alvo);
        e.args.forEach((a) => this.expr(a));
        if (f.k === 'funcao') {
          if (f.params !== null && f.params !== e.args.length)
            this.erro(e.linha, `a função espera ${f.params} ${f.params === 1 ? 'argumento' : 'argumentos'}, mas recebeu ${e.args.length}`);
          return f.ret;
        }
        if (f.k !== '?') this.erro(e.linha, `um valor do tipo ${nomeDoTipo(f)} não pode ser chamado como função`);
        return T.nada;
      }
      case 'membro': {
        const t = this.expr(e.alvo);
        if (t.k === 'objeto' && t.campos && !t.campos.has(e.nome)) this.aviso(e.linha, `o objeto não tem o campo "${e.nome}" (tem: ${[...t.campos.keys()].join(', ')})`);
        if (t.k === 'objeto' && t.campos) return t.campos.get(e.nome) ?? T.nada;
        if ((t.k === 'lista' || t.k === 'texto') && e.nome === 'tamanho') return T.numero;
        if (t.k === 'numero' || t.k === 'logico' || t.k === 'nulo') this.erro(e.linha, `um valor do tipo ${nomeDoTipo(t)} não tem o campo "${e.nome}"`);
        return T.nada;
      }
      case 'indice': {
        const t = this.expr(e.alvo), i = this.expr(e.indice);
        if (t.k === 'lista') { if (i.k !== 'numero' && i.k !== '?') this.erro(e.linha, `a posição de uma lista precisa ser um número, não ${nomeDoTipo(i)}`); return t.item; }
        if (t.k === 'texto') return T.texto;
        return T.nada;
      }
      case 'funcao': return { k: 'funcao', params: e.params.length, ret: this.funcao(e) };
      case 'quantico': {
        const t = this.expr(e.valor);
        if (t.k !== 'lista' && t.k !== '?' && t.k !== 'quantico') this.erro(e.linha, '"quantico" precisa de uma lista com as possibilidades, como quantico [1, 2, 3]');
        return { k: 'quantico', item: t.k === 'lista' ? t.item : T.nada };
      }
      case 'observar': { const t = this.expr(e.valor); return t.k === 'quantico' ? t.item : t; }
      case 'sintonizar': this.expr(e.frequencia); return T.nada;
    }
  }

  private metodo(m: Extract<Expr, { tipo: 'membro' }>, args: Expr[], linha: number): Tipo {
    const dono = this.expr(m.alvo);
    args.forEach((a) => this.expr(a));
    if (dono.k === 'quantico') { this.erro(linha, `observe o valor quântico antes de chamar ".${m.nome}()"`); return T.nada; }
    if (dono.k === 'lista') {
      const d = METODOS_LISTA[m.nome];
      if (!d) { this.erro(linha, `listas não têm o método ".${m.nome}()"`); return T.nada; }
      return d[0] === 'item' ? dono.item : d[0] === 'mesma' ? dono : d[0];
    }
    if (dono.k === 'texto') {
      const d = METODOS_TEXTO[m.nome];
      if (!d) { this.erro(linha, `textos não têm o método ".${m.nome}()"`); return T.nada; }
      return d[0];
    }
    if (dono.k === 'objeto' && dono.campos) {
      const f = dono.campos.get(m.nome);
      if (!f) this.aviso(linha, `o objeto não tem o campo "${m.nome}"`);
      return f && f.k === 'funcao' ? f.ret : T.nada;
    }
    if (dono.k === 'numero' || dono.k === 'logico' || dono.k === 'nulo') this.erro(linha, `um valor do tipo ${nomeDoTipo(dono)} não tem o método ".${m.nome}()"`);
    return T.nada;
  }
}

/** Erros de sintaxe e de tipo, sem executar o programa. */
export function verificar(fonte: string, origem: Origem = {}): Diagnostico[] {
  let programa: Programa, modulo: Modulo | null = null;
  try {
    programa = Parser.analisar(fonte);
    if (origem.ler) modulo = ligar(fonte, origem); else Compilador.compilar(programa);
  } catch (e) {
    if (e instanceof ErroEspiral && e.arquivo) return [{ linha: linhaDoImportar(fonte, origem, e.arquivo), mensagem: `há um erro na linha ${e.linha} de ${e.arquivo}: ${e.mensagemCurta}`, gravidade: 'erro' }];
    if (e instanceof ErroEspiral) return [{ linha: e.linha, mensagem: e.mensagemCurta, gravidade: 'erro' }];
    throw e;
  }
  const v = new Verificador(modulo);
  v.programa(programa);
  const vistos = new Set<string>();
  return v.diagnosticos.filter((d) => { const k = `${d.linha}|${d.mensagem}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
    .sort((a, b) => a.linha - b.linha);
}

/** Linha do `importar` que leva, direta ou indiretamente, ao arquivo com erro. */
function linhaDoImportar(fonte: string, origem: Origem, nome: string): number {
  const importacoes = Parser.analisar(fonte).corpo.filter((s) => s.tipo === 'importar');
  for (const s of importacoes) {
    try { ligar(`importar ${JSON.stringify(s.caminho)}`, origem); } catch (e) { if (e instanceof ErroEspiral && e.arquivo === nome) return s.linha; }
  }
  return importacoes[0]?.linha ?? 1;
}

export function simbolos(fonte: string, origem: Origem = {}): Simbolo[] {
  try {
    const programa = Parser.analisar(fonte);
    let modulo: Modulo | null = null;
    if (origem.ler) try { modulo = ligar(fonte, origem); } catch { /* sem os nomes importados */ }
    const v = new Verificador(modulo);
    v.programa(programa);
    return v.simbolos.sort((a, b) => a.linha - b.linha);
  } catch { return []; }
}

/** Palavra (nome ou palavra-chave) na posição; linha começa em 1 e coluna em 0. */
export function palavraEm(fonte: string, linha: number, coluna: number): { texto: string; tipo: 'nome' | 'palavra'; depoisDoPonto: boolean } | null {
  const l = fonte.split('\n')[linha - 1];
  if (l === undefined) return null;
  let toks;
  try { toks = tokenizar(l); } catch { return null; }
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if ((t.tipo === 'nome' || t.tipo === 'palavra') && t.coluna! <= coluna && coluna <= t.coluna! + (t.bruto ?? t.valor).length)
      return { texto: t.tipo === 'palavra' ? t.valor : t.valor, tipo: t.tipo, depoisDoPonto: toks[i - 1]?.valor === '.' };
  }
  return null;
}

/** Linha onde o nome na posição foi definido (a definição mais próxima antes do uso). */
export function definicao(fonte: string, linha: number, coluna: number, origem: Origem = {}): number | null {
  const p = palavraEm(fonte, linha, coluna);
  if (!p || p.tipo !== 'nome' || p.depoisDoPonto) return null;
  const candidatos = simbolos(fonte, origem).filter((s) => s.nome === p.texto);
  if (!candidatos.length) return null;
  const antes = candidatos.filter((s) => s.linha <= linha);
  return (antes.length ? antes[antes.length - 1] : candidatos[0]).linha;
}

/** Texto de ajuda para a palavra na posição. */
export function dica(fonte: string, linha: number, coluna: number, origem: Origem = {}): string | null {
  const p = palavraEm(fonte, linha, coluna);
  if (!p) return null;
  if (p.tipo === 'palavra') return DOC_PALAVRAS[p.texto] ? `**${p.texto}** · ${DOC_PALAVRAS[p.texto]}` : null;
  if (p.depoisDoPonto) {
    const l = METODOS_LISTA[p.texto], t = METODOS_TEXTO[p.texto];
    if (l || t) return `**.${p.texto}()** · ${(l ?? t)![1]}`;
    return null;
  }
  const s = simbolos(fonte, origem).filter((x) => x.nome === p.texto && x.linha <= linha).pop();
  if (s) return `**${s.nome}** · ${s.tipo === 'lembrado' ? 'lembrado (sobrevive aos ciclos), ' : s.tipo === 'parametro' ? 'parâmetro, ' : ''}${s.detalhe}, ${s.importadoDe ? `importado de "${s.importadoDe}"` : `definido na linha ${s.linha}`}`;
  const n = NATIVAS[p.texto];
  if (n) return `**${p.texto}(${n.params})** · ${n.doc}`;
  return null;
}

export interface Sugestao { rotulo: string; tipo: 'palavra' | 'funcao' | 'variavel' | 'metodo'; detalhe: string }

/** Sugestões de autocompletar na posição. */
export function completar(fonte: string, linha: number, coluna: number, origem: Origem = {}): Sugestao[] {
  const l = fonte.split('\n')[linha - 1] ?? '';
  const antes = l.slice(0, coluna);
  if (/\.\s*[\p{L}_]*$/u.test(antes)) {
    const lista = Object.entries(METODOS_LISTA).map(([k, v]) => ({ rotulo: k, tipo: 'metodo' as const, detalhe: `lista · ${v[1]}` }));
    const texto = Object.entries(METODOS_TEXTO).filter(([k]) => !METODOS_LISTA[k]).map(([k, v]) => ({ rotulo: k, tipo: 'metodo' as const, detalhe: `texto · ${v[1]}` }));
    return [...lista, ...texto];
  }
  const vistos = new Set<string>();
  const vars = simbolos(fonte, origem).filter((s) => s.linha <= linha && !vistos.has(s.nome) && vistos.add(s.nome))
    .map((s) => ({ rotulo: s.nome, tipo: (s.tipo === 'funcao' ? 'funcao' : 'variavel') as Sugestao['tipo'], detalhe: s.detalhe }));
  const nat = Object.entries(NATIVAS).map(([k, v]) => ({ rotulo: k, tipo: 'funcao' as const, detalhe: v.doc }));
  const pal = [...PALAVRAS].map((k) => ({ rotulo: k, tipo: 'palavra' as const, detalhe: DOC_PALAVRAS[k] ?? '' }));
  return [...vars, ...nat, ...pal];
}
