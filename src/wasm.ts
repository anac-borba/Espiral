import type { Expr, Instr, Programa } from './ast.ts';
import { ErroEspiral } from './erros.ts';
import { formatarNumero, MAX_CICLOS, MAX_ITENS, MAX_TEXTO, sorteador } from './valores.ts';
import { blocosDe, declararComoVariavel, COM_FUNCAO, embutida, soltar, type Solta } from './wasm-funcoes.ts';
import {
  BOOL, chaveFixa, conferirCriacao, corpoCurto, Inferencia, listaDe, NaoCompilavel, nomeDoTipo, FALHA, nomesAtribuidos, NUM, TEXTO,
  type FuncaoExpr, type Lista, type Objeto, type Tipo, type TipoFuncao,
} from './wasm-tipos.ts';

export type Compilacao =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; motivo: string; linha: number };

const T_I32 = 0x7f, T_F64 = 0x7c, T_TEXTO = 0x6f, T_REF_NULA = 0x63;
const OP = {
  unreachable: 0x00, try: 0x06, catch_all: 0x19, call_ref: 0x14, ref_func: 0xd2, block: 0x02, loop: 0x03, if: 0x04, else: 0x05, end: 0x0b, br: 0x0c, br_if: 0x0d, return: 0x0f,
  call: 0x10, drop: 0x1a, local_get: 0x20, local_set: 0x21, local_tee: 0x22, global_get: 0x23, global_set: 0x24,
  i32_const: 0x41, f64_const: 0x44, i32_eqz: 0x45, i32_eq: 0x46, i32_ne: 0x47, i32_lt_s: 0x48, i32_lt_u: 0x49, i32_gt_s: 0x4a, i32_ge_s: 0x4e,
  f64_eq: 0x61, f64_ne: 0x62, f64_lt: 0x63, f64_gt: 0x64, f64_le: 0x65, f64_ge: 0x66,
  i32_add: 0x6a, i32_sub: 0x6b, i32_mul: 0x6c, i32_rem_s: 0x6f, i32_and: 0x71, i32_xor: 0x73,
  f64_abs: 0x99, f64_neg: 0x9a, f64_ceil: 0x9b, f64_floor: 0x9c, f64_sqrt: 0x9f,
  f64_add: 0xa0, f64_sub: 0xa1, f64_mul: 0xa2, f64_div: 0xa3, f64_min: 0xa4, f64_max: 0xa5, f64_de_i32: 0xb7,
  ref_null: 0xd0, ref_eq: 0xd3,
};
/** Instruções com prefixo: a conversão saturada e as de listas, que vivem na memória com coletor de lixo do WebAssembly. */
const I32_DE_F64 = [0xfc, 0x02];
const GC = {
  struct_new: [0xfb, 0x00], struct_new_default: [0xfb, 0x01], ref_cast: [0xfb, 0x16], struct_get: [0xfb, 0x02], struct_set: [0xfb, 0x05], array_new_default: [0xfb, 0x07], array_new_fixed: [0xfb, 0x08],
  array_get: [0xfb, 0x0b], array_set: [0xfb, 0x0e], array_len: [0xfb, 0x0f], array_copy: [0xfb, 0x11],
};
const VAZIO = 0x40;

function uleb(n: number): number[] {
  const b: number[] = [];
  do {
    let x = n & 0x7f;
    n >>>= 7;
    if (n) x |= 0x80;
    b.push(x);
  } while (n);
  return b;
}
function sleb(n: number): number[] {
  const b: number[] = [];
  for (;;) {
    const x = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(x & 0x40)) || (n === -1 && x & 0x40)) return b.push(x), b;
    b.push(x | 0x80);
  }
}
const f64 = (v: number) => [...new Uint8Array(new Float64Array([v]).buffer)];
const nome = (s: string) => { const u = [...new TextEncoder().encode(s)]; return [...uleb(u.length), ...u]; };
const vetor = (itens: number[][]) => [...uleb(itens.length), ...itens.flat()];
const secao = (id: number, conteudo: number[]) => [id, ...uleb(conteudo.length), ...conteudo];

/** Funções que o módulo pede a quem o roda. Textos são valores do JavaScript, guardados por referência. */
const N = T_F64, I = T_I32, X = T_TEXTO;
const IMPORTS = {
  mostrar: [[X], []], erro: [[I, I], []], erro_posicao: [[N, I, I], []],
  potencia: [[N, N], [N]], arredondar: [[N, N, I], [N]], resto: [[N, N], [N]],
  constante: [[I, I], [X]], de_num: [[N], [X]], de_logico: [[I], [X]], citar: [[X], [X]], juntar: [[X, X], [X]],
  igual: [[X, X], [I]], comparar: [[X, X], [I]], tamanho: [[X], [I]], letra: [[X, N, I], [X]], para_num: [[X, I], [N]], formatar_num: [[N, N, I], [X]],
  repetir_livre: [[X, N, I], [X]], unir: [[X, X, I], [X]], repetir: [[X, N, I], [X]], maiusculas: [[X], [X]], minusculas: [[X], [X]], aparar: [[X], [X]],
  contem: [[X, X], [I]], comeca_com: [[X, X], [I]], termina_com: [[X, X], [I]], posicao: [[X, X], [N]], trocar: [[X, X, X], [X]],
  fatiar: [[X, N, N], [X]], dividir: [[X, X], [I]], pedaco: [[I], [X]],
  sortear: [[N, N], [N]], muitas_voltas: [[I], []],
  erro_texto: [[], [X]], erro_linha: [[], [N]], chave_num: [[N], []], chave_texto: [[X], []], ordenar: [[], []], ordem: [[I], [I]],
} satisfies Record<string, [number[], number[]]>;
type Importada = keyof typeof IMPORTS;
const NOMES_IMPORTS = Object.keys(IMPORTS) as Importada[];
const IMP = Object.fromEntries(NOMES_IMPORTS.map((n, i) => [n, i])) as Record<Importada, number>;

const ERRO = { passos: 1, divisao: 2, passoZero: 3, raiz: 4, listaVazia: 5, intervalo: 6, minimo: 7, maximo: 8, soma: 9, media: 10, lista: 11, sol: 12 };

/** O módulo não consegue terminar igual à máquina virtual, então o programa recomeça nela. */
export class Recomecar extends Error {}
export const ERROS: Record<number, (maxPassos: number) => string> = {
  1: (m) => `o programa passou de ${m.toLocaleString('pt-BR')} passos; talvez haja um laço infinito`,
  2: () => 'divisão por zero',
  3: () => 'o passo do "para" não pode ser zero',
  4: () => 'raiz() de número negativo',
  5: () => 'a lista está vazia',
  6: () => 'intervalo grande demais',
  7: () => 'minimo() precisa de pelo menos um número',
  8: () => 'maximo() precisa de pelo menos um número',
  9: () => 'soma() precisa de pelo menos um número',
  10: () => 'media() precisa de pelo menos um número',
  11: () => 'lista grande demais',
};

function sempreRetorna(corpo: Instr[]): boolean {
  const u = corpo[corpo.length - 1];
  if (!u) return false;
  if (u.tipo === 'retornar') return true;
  if (u.tipo === 'tentar') return sempreRetorna(u.corpo) && sempreRetorna(u.captura);
  if (u.tipo === 'se') return !!u.senao && u.ramos.every((r) => sempreRetorna(r.corpo)) && sempreRetorna(u.senao);
  return false;
}

/** Tenta compilar o programa para WebAssembly. */
export function compilarWasm(programa: Programa): Compilacao {
  try {
    return { ok: true, bytes: new Gerador(programa).modulo() };
  } catch (e) {
    if (e instanceof NaoCompilavel) return { ok: false, motivo: e.motivo, linha: e.linha };
    throw e;
  }
}

/** As primeiras variáveis globais do módulo: os dois limites, que vêm de fora, e o que os ciclos acompanham. */
const LIMITE_SOL = 1, COMBUSTIVEL = 2, PISO = 3, NUMERO = 4, FIXAS = 5;

function algum(corpo: Instr[], tipo: Instr['tipo']): boolean {
  return corpo.some((s) => s.tipo === tipo || blocosDe(s).some((b) => algum(b, tipo)));
}

class Gerador {
  readonly tipos: Inferencia;
  /** Com ciclos, cada instrução gasta um passo, para nunca contar menos que a máquina virtual. */
  readonly comCiclos: boolean;
  private readonly programa: Programa;
  private funcoes = new Map<string, FuncaoExpr>();
  private soltas: Map<FuncaoExpr, Solta>;
  private presas: Map<FuncaoExpr, Set<string>>;
  private fechos = new Map<string, { base: number; assinatura: number }>();
  private caixas = new Map<string, number>();
  private porReferencia = new Set<number>();
  /** A linha da instrução que está sendo escrita. */
  linha = 0;
  private indiceFuncao = new Map<string, number>();
  private globais = new Map<string, number>();
  private constantes = new Map<string, number>();
  private listas = new Map<string, { item: Tipo; vetor: number; estrutura: number }>();
  private objetos = new Map<string, number>();
  private marcas = new Map<string, number>();
  /** Definições da seção de tipos, na ordem dos índices. */
  private definicoes: number[][] = [];
  private assinaturas = new Map<string, number>();
  /** Funções de apoio (acrescentar, comparar e escrever listas), criadas só quando o programa precisa. */
  private apoios = new Map<string, { indice: number; assinatura: number; corpo: number[] }>();

  constructor(original: Programa) {
    const programa = { corpo: declararComoVariavel(original.corpo, true) };
    this.programa = programa;
    for (const s of programa.corpo) {
      if (s.tipo === 'importar') throw new NaoCompilavel('"importar" ainda não é compilado para WebAssembly', s.linha);
      if (s.tipo !== 'funcDecl') continue;
      const n = s.funcao.nome!;
      if (this.funcoes.has(n)) throw new NaoCompilavel(`a função "${n}" é declarada duas vezes`, s.linha);
      this.indiceFuncao.set(n, NOMES_IMPORTS.length + 1 + this.funcoes.size);
      this.funcoes.set(n, s.funcao);
    }
    const principal = programa.corpo.filter((s) => s.tipo !== 'funcDecl');
    const nomes = new Set<string>();
    nomesAtribuidos(principal, nomes);
    const { soltas, presas } = soltar(programa, this.funcoes, nomes);
    this.soltas = soltas;
    this.presas = presas;
    for (const x of soltas.values()) this.indiceFuncao.set(x.nome, NOMES_IMPORTS.length + 1 + this.indiceFuncao.size);
    const corpos = [principal, ...[...this.funcoes.values(), ...soltas.keys()].map((f) => f.corpo)];
    this.comCiclos = corpos.some((c) => algum(c, 'ciclo'));
    for (const f of [null, ...this.funcoes.values(), ...soltas.keys()]) {
      const atribuidos = new Set<string>();
      nomesAtribuidos(f ? f.corpo : principal, atribuidos);
      for (const n of atribuidos) if (this.funcoes.has(n) && !f?.params.includes(n)) throw new NaoCompilavel(`"${n}" é ao mesmo tempo função e variável`, f?.linha ?? 0);
    }
    this.tipos = new Inferencia(this.funcoes, programa, soltas);
    conferirCriacao(programa, this.funcoes, nomes, soltas);
    for (const n of nomes) this.globais.set(n, this.globais.size + FIXAS);
    const marcar = (corpo: Instr[]) => {
      for (const s of corpo) {
        if (s.tipo === 'lembrar' && !this.marcas.has(s.nome)) this.marcas.set(s.nome, FIXAS + nomes.size + this.marcas.size);
        blocosDe(s).forEach(marcar);
      }
    };
    marcar(principal);
  }

  modulo(): Uint8Array {
    const importados = NOMES_IMPORTS.map((n) => this.assinatura(IMPORTS[n][0].map((t) => [t]), IMPORTS[n][1].map((t) => [t])));
    const principal = new Funcao(this, null, this.programa.corpo.filter((s) => s.tipo !== 'funcDecl')).gerar();
    const corpos = [principal, ...[...this.funcoes.values(), ...this.soltas.keys()].map((f) => new Funcao(this, f, f.corpo).gerar())];
    const tipoVazio = this.assinatura([], []);
    const funcTipos = [tipoVazio, ...[...this.funcoes.values()].map((f) => {
      const ret = this.tipos.final(this.tipos.retornos.get(f)!);
      return this.assinatura(f.params.map((p) => this.valtype(this.tipoLocal(f, p))), ret.k === 'nada' ? [] : [this.valtype(ret)]);
    }), ...[...this.soltas.keys()].map((f) => this.fecho(this.tipos.de(f) as TipoFuncao).assinatura)];
    for (const a of this.apoios.values()) { corpos.push(a.corpo); funcTipos.push(a.assinatura); }

    const dados: number[] = [], preparar: number[] = [];
    for (const [texto, global] of this.constantes) {
      const b = [...new TextEncoder().encode(texto)];
      preparar.push(OP.i32_const, ...sleb(dados.length), OP.i32_const, ...sleb(b.length), OP.call, ...uleb(IMP.constante), OP.global_set, ...uleb(global));
      for (const x of b) dados.push(x);
    }
    corpos.push([0, ...preparar, OP.end]);
    funcTipos.push(tipoVazio);
    const iniciar = NOMES_IMPORTS.length + corpos.length - 1;

    const imports = [
      ...NOMES_IMPORTS.map((n, i) => [...nome('env'), ...nome(n), 0x00, ...uleb(importados[i])]),
      [...nome('env'), ...nome('passos'), 0x03, T_F64, 0x00],
      [...nome('env'), ...nome('sol'), 0x03, T_F64, 0x00],
    ];
    const zerada = (t: Tipo) => (t.k === 'num' ? [OP.f64_const, ...f64(0)] : t.k === 'bool' ? [OP.i32_const, 0] : [OP.ref_null, ...this.valtype(t).slice(t.k === 'texto' ? 0 : 1)]);
    const globais = [
      [T_F64, 0x01, OP.global_get, 0, OP.end],
      ...[PISO, NUMERO].map(() => [T_F64, 0x01, OP.f64_const, ...f64(0), OP.end]),
      ...[...this.globais.keys()].map((n) => { const t = this.tipoGlobal(n); return [...this.valtype(t), 0x01, ...zerada(t), OP.end]; }),
      ...[...this.marcas].map(() => [T_I32, 0x01, OP.i32_const, 0, OP.end]),
      ...[...this.constantes].map(() => [T_TEXTO, 0x01, OP.ref_null, T_TEXTO, OP.end]),
    ];
    // Com listas, objetos ou funções guardadas, os tipos formam um grupo só, em que um pode citar outro. Sem eles, o módulo serve até para navegadores antigos.
    const tipos = this.listas.size + this.objetos.size + this.fechos.size + this.caixas.size ? [0x01, 0x4e, ...vetor(this.definicoes)] : vetor(this.definicoes);
    const exportar = (n: string, i: number) => [...nome(n), 0x00, ...uleb(i)];
    return new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      ...secao(1, tipos),
      ...secao(2, vetor(imports)),
      ...secao(3, vetor(funcTipos.map((t) => uleb(t)))),
      ...secao(5, vetor([[0x00, ...uleb(Math.max(1, Math.ceil(dados.length / 65536)))]])),
      ...secao(6, vetor(globais)),
      ...secao(7, vetor([exportar('principal', NOMES_IMPORTS.length), exportar('iniciar', iniciar), [...nome('memoria'), 0x02, 0]])),
      ...(this.porReferencia.size ? secao(9, vetor([[0x03, 0x00, ...vetor([...this.porReferencia].map(uleb))]])) : []),
      ...secao(10, vetor(corpos.map((c) => [...uleb(c.length), ...c]))),
      ...secao(11, vetor([[0x00, OP.i32_const, 0, OP.end, ...uleb(dados.length), ...dados]])),
    ]);
  }

  tipoGlobal(n: string): Tipo { return this.tipos.final(this.tipos.globais.get(n)!); }
  tipoLocal(f: FuncaoExpr, n: string): Tipo { return this.tipos.final(this.tipos.locais.get(f)!.get(n)!); }
  /** Onde fica anotado que um `lembrar` do programa principal já aconteceu. */
  marca(n: string) { return this.marcas.get(n)!; }
  global(n: string) { return this.globais.get(n); }
  funcao(n: string) { return this.indiceFuncao.get(n); }

  constante(s: string): number {
    let i = this.constantes.get(s);
    if (i === undefined) { i = FIXAS + this.globais.size + this.marcas.size + this.constantes.size; this.constantes.set(s, i); }
    return i;
  }

  private assinatura(params: number[][], res: number[][]): number {
    const def = [0x60, ...vetor(params), ...vetor(res)], chave = def.join();
    let i = this.assinaturas.get(chave);
    if (i === undefined) { i = this.definicoes.push(def) - 1; this.assinaturas.set(chave, i); }
    return i;
  }

  /** Uma lista é uma estrutura com o tamanho e um vetor com folga no fim, para acrescentar sem copiar tudo. */
  lista(t: Lista) {
    const chave = nomeDoTipo(t);
    let l = this.listas.get(chave);
    if (!l) {
      const item = this.valtype(t.item);
      const vetorIdx = this.definicoes.push([0x5e, ...item, 0x01]) - 1;
      const estrutura = this.definicoes.push([0x5f, 0x02, T_I32, 0x01, T_REF_NULA, ...sleb(vetorIdx), 0x01]) - 1;
      l = { item: t.item, vetor: vetorIdx, estrutura };
      this.listas.set(chave, l);
    }
    return l;
  }

  /** Um objeto é uma estrutura com um lugar fixo para cada campo, então ler um campo não procura pelo nome. */
  objeto(t: Objeto): number {
    const chave = nomeDoTipo(t);
    let i = this.objetos.get(chave);
    if (i === undefined) {
      const campos = [...t.campos.values()].map((c) => [...this.valtype(c), 0x01]);
      i = this.definicoes.push([0x5f, ...vetor(campos)]) - 1;
      this.objetos.set(chave, i);
    }
    return i;
  }

  /**
   * Uma função guardada é uma estrutura com o endereço do código e, nas que usam variáveis de fora, uma caixa para cada uma.
   * Quem chama só conhece a primeira parte; a própria função recebe a estrutura e abre o resto.
   */
  fecho(t: TipoFuncao) {
    const chave = nomeDoTipo(t);
    let f = this.fechos.get(chave);
    if (!f) {
      const base = this.definicoes.push([]) - 1, assinatura = this.definicoes.push([]) - 1;
      f = { base, assinatura };
      this.fechos.set(chave, f);
      this.definicoes[base] = [0x50, 0x00, 0x5f, 0x01, T_REF_NULA, ...sleb(assinatura), 0x00];
      this.definicoes[assinatura] = [0x60, ...vetor([[T_REF_NULA, ...sleb(base)], ...t.params.map((p) => this.valtype(p))]), ...vetor(t.ret.k === 'nada' ? [] : [this.valtype(t.ret)])];
    }
    return f;
  }
  /** Uma variável que duas funções enxergam mora numa caixa, para uma ver o que a outra guardou. */
  caixa(t: Tipo): number {
    const chave = nomeDoTipo(t);
    let i = this.caixas.get(chave);
    if (i === undefined) { i = this.definicoes.push([0x5f, 0x01, ...this.valtype(t), 0x01]) - 1; this.caixas.set(chave, i); }
    return i;
  }
  private comCaixas = new Map<FuncaoExpr, number>();
  /** O tipo da estrutura desta função, com o lugar das caixas. */
  fechoDe(f: FuncaoExpr, tipos: Tipo[]): number {
    const { base } = this.fecho(this.tipos.de(f) as TipoFuncao);
    if (!tipos.length) return base;
    let i = this.comCaixas.get(f);
    if (i === undefined) {
      const caixas = tipos.map((t) => [T_REF_NULA, ...sleb(this.caixa(t)), 0x00]);
      i = this.definicoes.push([0x50, 0x01, ...uleb(base), 0x5f, ...vetor([[T_REF_NULA, ...sleb(this.fecho(this.tipos.de(f) as TipoFuncao).assinatura), 0x00], ...caixas])]) - 1;
      this.comCaixas.set(f, i);
      this.tiposCapturados.set(f, tipos);
    }
    return i;
  }
  readonly tiposCapturados = new Map<FuncaoExpr, Tipo[]>();
  solta(f: FuncaoExpr) { return this.soltas.get(f); }
  presa(f: FuncaoExpr, n: string) { return this.presas.get(f)?.has(n) ?? false; }
  referir(i: number) { this.porReferencia.add(i); return i; }

  valtype(t: Tipo): number[] {
    switch (t.k) {
      case 'num': return [T_F64];
      case 'bool': return [T_I32];
      case 'texto': return [T_TEXTO];
      case 'lista': return [T_REF_NULA, ...sleb(this.lista(t).estrutura)];
      case 'objeto': return [T_REF_NULA, ...sleb(this.objeto(t))];
      case 'funcao': return [T_REF_NULA, ...sleb(this.fecho(t).base)];
      default: throw new NaoCompilavel('o resultado de uma função que não retorna valor', this.linha);
    }
  }

  /** Uma função declarada, na forma em que as guardadas são chamadas. */
  ponte(n: string, t: TipoFuncao): number {
    return this.novoApoio(`ponte ${n}`, this.fecho(t).assinatura, t.params.length + 1, (m) => {
      t.params.forEach((_, i) => m.get(i + 1));
      m.emit(OP.call, ...uleb(this.funcao(n)!));
    });
  }

  apoio(chave: string, params: Tipo[], ret: Tipo, corpo: (m: Montador) => void): number {
    return this.novoApoio(chave, this.assinatura(params.map((p) => this.valtype(p)), [this.valtype(ret)]), params.length, corpo);
  }
  private novoApoio(chave: string, assinatura: number, nParams: number, corpo: (m: Montador) => void): number {
    let a = this.apoios.get(chave);
    if (!a) {
      a = { indice: NOMES_IMPORTS.length + 1 + this.funcoes.size + this.soltas.size + this.apoios.size, assinatura, corpo: [] };
      this.apoios.set(chave, a);
      const m = new Montador(this, nParams);
      corpo(m);
      a.corpo = m.fechar();
    }
    return a.indice;
  }
}

/** Monta o corpo de uma função: guarda os bytes, as variáveis locais e sabe trabalhar com listas e textos. */
class Montador {
  protected extras: number[][] = [];
  protected c: number[] = [];

  constructor(readonly g: Gerador, protected nLocais: number) {}

  fechar(): number[] {
    const grupos: [number, number[]][] = [];
    for (const t of this.extras) {
      const u = grupos[grupos.length - 1];
      if (u && u[1].join() === t.join()) u[0]++;
      else grupos.push([1, t]);
    }
    return [...vetor(grupos.map(([n, t]) => [...uleb(n), ...t])), ...this.c, OP.end];
  }

  emit(...b: number[]) { for (const x of b) this.c.push(x); }
  novo(valtype: number[]): number { this.extras.push(valtype); return this.nLocais++; }
  novoDe(t: Tipo) { return this.novo(this.g.valtype(t)); }
  get(i: number) { this.emit(OP.local_get, ...uleb(i)); }
  set(i: number) { this.emit(OP.local_set, ...uleb(i)); }
  tee(i: number) { this.emit(OP.local_tee, ...uleb(i)); }
  i32(v: number) { this.emit(OP.i32_const, ...sleb(v)); }
  num(v: number) { this.emit(OP.f64_const, ...f64(v)); }
  chamar(f: Importada) { this.emit(OP.call, ...uleb(IMP[f])); }
  chamarApoio(i: number) { this.emit(OP.call, ...uleb(i)); }
  constante(s: string) { this.emit(OP.global_get, ...uleb(this.g.constante(s))); }
  falhar(codigo: number, linha: number) { this.i32(codigo); this.i32(linha); this.chamar('erro'); this.emit(OP.unreachable); }
  /** Gera um bloco (`block`, `loop` ou `if`). Quem precisa contar a profundidade dos saltos troca este método. */
  bloco(op: number, corpo: () => void, tipo: number[] = [VAZIO]) { this.emit(op, ...tipo); corpo(); this.emit(OP.end); }
  se(corpo: () => void) { this.bloco(OP.if, corpo); }

  /** Repete `corpo` para i de 0 até n - 1. Dentro dele, `sair(d)` deixa o laço, com `d` blocos abertos pelo corpo. */
  contar(n: number, corpo: (i: number, sair: (d: number) => void) => void) {
    const i = this.novo([T_I32]);
    this.i32(0); this.set(i);
    this.bloco(OP.block, () => this.bloco(OP.loop, () => {
      this.get(i); this.get(n); this.emit(OP.i32_ge_s, OP.br_if, 1);
      corpo(i, (d) => this.emit(OP.br, 1 + d));
      this.get(i); this.i32(1); this.emit(OP.i32_add); this.set(i);
      this.emit(OP.br, 0);
    }));
  }

  /** Troca o objeto do topo da pilha pelo valor de um campo dele. */
  campo(t: Objeto, nome: string) { this.emit(...GC.struct_get, ...uleb(this.g.objeto(t)), ...uleb([...t.campos.keys()].indexOf(nome))); }

  // Listas. `l` é uma variável local com a lista.
  tamanho(t: Lista, l: number) { this.get(l); this.emit(...GC.struct_get, ...uleb(this.g.lista(t).estrutura), 0); }
  itens(t: Lista, l: number) { this.get(l); this.emit(...GC.struct_get, ...uleb(this.g.lista(t).estrutura), 1); }
  ler(t: Lista, l: number, i: number) { this.itens(t, l); this.get(i); this.emit(...GC.array_get, ...uleb(this.g.lista(t).vetor)); }
  /** Deixa na pilha uma lista vazia com espaço para `cap` itens (uma variável local). */
  vazia(t: Lista, cap: number) {
    const { vetor: v, estrutura } = this.g.lista(t);
    this.i32(0); this.get(cap); this.emit(...GC.array_new_default, ...uleb(v), ...GC.struct_new, ...uleb(estrutura));
  }
  copiar(t: Lista, destino: () => void, posDestino: () => void, origem: () => void, posOrigem: () => void, n: () => void) {
    const v = uleb(this.g.lista(t).vetor);
    destino(); posDestino(); origem(); posOrigem(); n();
    this.emit(...GC.array_copy, ...v, ...v);
  }
  mudarTamanho(t: Lista, l: number, n: () => void) { this.get(l); n(); this.emit(...GC.struct_set, ...uleb(this.g.lista(t).estrutura), 0); }

  /** (lista, item) → a mesma lista, com o item no fim. */
  acrescentar(t: Lista) {
    this.chamarApoio(this.g.apoio(`acrescentar ${nomeDoTipo(t)}`, [t, t.item], t, (m) => {
      const { vetor: v, estrutura } = m.g.lista(t), n = m.novo([T_I32]), maior = m.novo([T_REF_NULA, ...sleb(v)]);
      m.tamanho(t, 0); m.tee(n);
      m.itens(t, 0); m.emit(...GC.array_len, OP.i32_eq);
      m.se(() => {
        m.get(n); m.i32(2); m.emit(OP.i32_mul); m.i32(8); m.emit(OP.i32_add, ...GC.array_new_default, ...uleb(v)); m.set(maior);
        m.copiar(t, () => m.get(maior), () => m.i32(0), () => m.itens(t, 0), () => m.i32(0), () => m.get(n));
        m.get(0); m.get(maior); m.emit(...GC.struct_set, ...uleb(estrutura), 1);
      });
      m.itens(t, 0); m.get(n); m.get(1); m.emit(...GC.array_set, ...uleb(v));
      m.mudarTamanho(t, 0, () => { m.get(n); m.i32(1); m.emit(OP.i32_add); });
      m.get(0);
    }));
  }

  /** (posição, tamanho, linha) → índice conferido. Aceita posições negativas, a partir do fim. */
  conferirPosicao() {
    this.chamarApoio(this.g.apoio('posição', [NUM, BOOL, BOOL], BOOL, (m) => {
      const k = m.novo([T_I32]);
      m.get(0); m.emit(...I32_DE_F64); m.tee(k); m.emit(OP.f64_de_i32); m.get(0); m.emit(OP.f64_eq);
      m.se(() => {
        m.get(k); m.i32(0); m.emit(OP.i32_lt_s);
        m.se(() => { m.get(k); m.get(1); m.emit(OP.i32_add); m.set(k); });
        m.get(k); m.get(1); m.emit(OP.i32_lt_u);
        m.se(() => { m.get(k); m.emit(OP.return); });
      });
      m.get(0); m.get(1); m.get(2); m.chamar('erro_posicao'); m.emit(OP.unreachable);
    }));
  }

  /** Compara os dois valores do topo da pilha. */
  igual(t: Tipo) {
    if (t.k === 'funcao') throw new NaoCompilavel('duas funções comparadas', this.g.linha);
    if (t.k === 'num') this.emit(OP.f64_eq);
    else if (t.k === 'bool') this.emit(OP.i32_eq);
    else if (t.k === 'texto') this.chamar('igual');
    else if (t.k === 'lista') {
      this.chamarApoio(this.g.apoio(`igual ${nomeDoTipo(t)}`, [t, t], BOOL, (m) => {
        const n = m.novo([T_I32]);
        m.get(0); m.get(1); m.emit(OP.ref_eq);
        m.se(() => { m.i32(1); m.emit(OP.return); });
        m.tamanho(t, 0); m.tee(n); m.tamanho(t, 1); m.emit(OP.i32_ne);
        m.se(() => { m.i32(0); m.emit(OP.return); });
        m.contar(n, (i) => {
          m.ler(t, 0, i); m.ler(t, 1, i); m.igual(t.item); m.emit(OP.i32_eqz);
          m.se(() => { m.i32(0); m.emit(OP.return); });
        });
        m.i32(1);
      }));
    } else if (t.k === 'objeto') {
      this.chamarApoio(this.g.apoio(`igual ${nomeDoTipo(t)}`, [t, t], BOOL, (m) => {
        m.get(0); m.get(1); m.emit(OP.ref_eq);
        m.se(() => { m.i32(1); m.emit(OP.return); });
        for (const [c, tipo] of t.campos) {
          m.get(0); m.campo(t, c); m.get(1); m.campo(t, c); m.igual(tipo); m.emit(OP.i32_eqz);
          m.se(() => { m.i32(0); m.emit(OP.return); });
        }
        m.i32(1);
      }));
    }
  }

  /** Troca o valor do topo da pilha pelo texto que o representa. `dentro` de uma lista, textos ganham aspas. */
  paraTexto(t: Tipo, dentro = false, prof = 0) {
    if (t.k === 'funcao') throw new NaoCompilavel('uma função escrita como texto', this.g.linha);
    if (t.k === 'num') this.chamar('de_num');
    else if (t.k === 'bool') this.chamar('de_logico');
    else if (t.k === 'texto') { if (dentro) this.chamar('citar'); }
    else if (t.k === 'lista') {
      if (prof > 6) { this.emit(OP.drop); this.constante('…'); return; }
      this.chamarApoio(this.g.apoio(`texto ${prof} ${nomeDoTipo(t)}`, [t], TEXTO, (m) => {
        const n = m.novo([T_I32]), s = m.novo([T_TEXTO]);
        m.tamanho(t, 0); m.set(n);
        m.constante('['); m.set(s);
        m.contar(n, (i) => {
          m.get(i); m.se(() => { m.get(s); m.constante(', '); m.chamar('juntar'); m.set(s); });
          m.get(s); m.ler(t, 0, i); m.paraTexto(t.item, true, prof + 1); m.chamar('juntar'); m.set(s);
        });
        m.get(s); m.constante(']'); m.chamar('juntar');
      }));
    } else if (t.k === 'objeto') {
      if (prof > 6) { this.emit(OP.drop); this.constante('…'); return; }
      this.chamarApoio(this.g.apoio(`texto ${prof} ${nomeDoTipo(t)}`, [t], TEXTO, (m) => {
        [...t.campos].forEach(([c, tipo], i) => {
          m.constante(`${i ? ', ' : '{'}${c}: `);
          if (i) m.chamar('juntar');
          m.get(0); m.campo(t, c); m.paraTexto(tipo, true, prof + 1); m.chamar('juntar');
        });
        m.constante('}'); m.chamar('juntar');
      }));
    }
  }

  /** Troca o valor do topo por 1 se ele conta como verdadeiro, ou 0. */
  verdade(t: Tipo) {
    if (t.k === 'num') { this.num(0); this.emit(OP.f64_ne); }
    else if (t.k === 'texto') { this.chamar('tamanho'); this.i32(0); this.emit(OP.i32_ne); }
    else if (t.k === 'lista') { this.emit(...GC.struct_get, ...uleb(this.g.lista(t).estrutura), 0); this.i32(0); this.emit(OP.i32_ne); }
    else if (t.k === 'objeto' || t.k === 'funcao') { this.emit(OP.drop); this.i32(1); }
  }
}

type Rotulo = 'saida' | 'continuar' | 'escapar' | 'volta' | 'supernova' | 'outro';
const PALAVRA: Partial<Record<Rotulo, string>> = { saida: 'parar', continuar: 'continuar', escapar: 'escapar', supernova: 'supernova' };

/** Onde mora uma variável: direto numa variável local do módulo ou numa caixa, quando outra função também a usa. */
interface Local { i: number; t: Tipo; caixa?: number }

class Funcao extends Montador {
  private locais = new Map<string, Local>();
  /** Funções passadas a `mapear`, `ordenar`... que chegaram em uma variável. */
  private recebidas = new Map<Expr, number>();
  private rotulos: Rotulo[] = [];
  private proximo: Rotulo = 'outro';
  private marcas = new Map<string, number>();
  /** Desfaz o que cada ciclo aberto mudou nas variáveis globais do módulo, do mais externo para o mais interno. */
  private fecharCiclos: (() => void)[] = [];

  private decl: FuncaoExpr | null;

  constructor(g: Gerador, decl: FuncaoExpr | null, private corpo: Instr[]) {
    const solta = decl && g.solta(decl), primeiro = solta ? 1 : 0;
    super(g, decl ? decl.params.length + primeiro : 0);
    this.decl = decl;
    if (!decl) return;
    const tipos = g.tiposCapturados.get(decl) ?? [];
    solta?.capturas.forEach((n, k) => {
      const t = tipos[k], caixa = g.caixa(t), i = this.novo([T_REF_NULA, ...sleb(caixa)]), meu = g.fechoDe(decl, tipos);
      this.get(0); this.emit(...GC.ref_cast, ...sleb(meu), ...GC.struct_get, ...uleb(meu), ...uleb(k + 1)); this.set(i);
      this.locais.set(n, { i, t, caixa });
    });
    decl.params.forEach((p, i) => this.locais.set(p, this.encaixotar(decl, p, { i: i + primeiro, t: g.tipoLocal(decl, p) })));
    for (const n of g.tipos.locais.get(decl)!.keys()) {
      if (this.locais.has(n)) continue;
      const t = g.tipoLocal(decl, n);
      this.locais.set(n, g.presa(decl, n) ? this.encaixotar(decl, n, { i: -1, t }) : { i: this.novoDe(t), t });
    }
  }

  /** Se outra função usa a variável, passa o valor para uma caixa. */
  private encaixotar(dono: FuncaoExpr, n: string, l: Local): Local {
    if (!this.g.presa(dono, n)) return l;
    const caixa = this.g.caixa(l.t), i = this.novo([T_REF_NULA, ...sleb(caixa)]);
    if (l.i < 0) this.emit(...GC.struct_new_default, ...uleb(caixa));
    else { this.get(l.i); this.emit(...GC.struct_new, ...uleb(caixa)); }
    this.set(i);
    return { i, t: l.t, caixa };
  }

  gerar(): number[] {
    this.queimar(this.decl?.linha ?? this.corpo[0]?.linha ?? 0);
    this.instrucoes(this.corpo);
    if (this.decl && this.g.tipos.retornos.get(this.decl)!.k !== 'nada') {
      if (!sempreRetorna(this.corpo)) throw new NaoCompilavel(`a função "${this.decl.nome ?? 'sem nome'}" pode terminar sem retornar um valor`, this.decl.linha);
      this.emit(OP.unreachable);
    }
    return this.fechar();
  }

  /** Gasta um passo do limite; acabou, para com o erro de laço infinito. */
  private queimar(linha: number, passos = 1) {
    if (this.g.comCiclos) {
      this.emit(OP.global_get, COMBUSTIVEL); this.num(passos); this.emit(OP.f64_sub, OP.global_set, COMBUSTIVEL);
      this.emit(OP.global_get, COMBUSTIVEL, OP.global_get, PISO, OP.f64_lt);
      return this.se(() => this.falhar(ERRO.sol, linha));
    }
    this.emit(OP.global_get, COMBUSTIVEL); this.num(1); this.emit(OP.f64_sub, OP.global_set, COMBUSTIVEL);
    this.emit(OP.global_get, COMBUSTIVEL); this.num(0); this.emit(OP.f64_lt);
    this.se(() => this.falhar(ERRO.passos, linha));
  }

  bloco(op: number, corpo: () => void, tipo: number[] = [VAZIO]) {
    this.rotulos.push(this.proximo);
    this.proximo = 'outro';
    super.bloco(op, corpo, tipo);
    this.rotulos.pop();
  }
  private rotulado(rotulo: Rotulo, op: number, corpo: () => void) { this.proximo = rotulo; this.bloco(op, corpo); }
  private saltar(rotulo: Rotulo, linha: number) {
    const i = this.rotulos.lastIndexOf(rotulo);
    const laco = rotulo === 'saida' || rotulo === 'continuar';
    if (i < 0 || (laco && this.rotulos.lastIndexOf('volta') > i)) throw new NaoCompilavel(`"${PALAVRA[rotulo]}" fora de um ${laco ? 'laço' : 'ciclo'}`, linha);
    this.emit(OP.br, ...uleb(this.rotulos.length - 1 - i));
  }

  private tipo(e: Expr): Tipo { return this.g.tipos.de(e); }
  private instrucoes(corpo: Instr[]) { for (const s of corpo) this.instrucao(s); }

  private instrucao(s: Instr) {
    this.g.linha = s.linha;
    if (this.g.comCiclos) this.queimar(s.linha);
    switch (s.tipo) {
      case 'expr':
        this.expr(s.expr);
        if (this.tipo(s.expr).k !== 'nada') this.emit(OP.drop);
        return;
      case 'atribuir': return this.atribuir(s);
      case 'se': {
        const ramo = (i: number) => {
          if (i === s.ramos.length) { if (s.senao) this.instrucoes(s.senao); return; }
          this.condicao(s.ramos[i].cond);
          this.se(() => {
            this.instrucoes(s.ramos[i].corpo);
            if (i + 1 < s.ramos.length || s.senao) { this.emit(OP.else); ramo(i + 1); }
          });
        };
        return ramo(0);
      }
      case 'enquanto':
        return this.rotulado('saida', OP.block, () => this.rotulado('continuar', OP.loop, () => {
          this.queimar(s.linha);
          this.condicao(s.cond);
          this.emit(OP.i32_eqz, OP.br_if, 1);
          this.instrucoes(s.corpo);
          this.emit(OP.br, 0);
        }));
      case 'paraIntervalo': {
        const fim = this.novo([T_F64]), passo = this.novo([T_F64]);
        this.expr(s.inicio); this.guardar(s.nome);
        this.expr(s.fim); this.set(fim);
        if (s.passo) this.expr(s.passo); else this.num(1);
        this.tee(passo); this.num(0); this.emit(OP.f64_eq);
        this.se(() => this.falhar(ERRO.passoZero, s.linha));
        this.rotulado('saida', OP.block, () => this.bloco(OP.loop, () => {
          this.queimar(s.linha);
          this.get(passo); this.num(0); this.emit(OP.f64_gt);
          this.bloco(OP.if, () => {
            this.carregar(s.nome); this.get(fim); this.emit(OP.f64_le, OP.else);
            this.carregar(s.nome); this.get(fim); this.emit(OP.f64_ge);
          }, [T_I32]);
          this.emit(OP.i32_eqz, OP.br_if, 1);
          this.rotulado('continuar', OP.block, () => this.instrucoes(s.corpo));
          this.carregar(s.nome); this.get(passo); this.emit(OP.f64_add); this.guardar(s.nome);
          this.emit(OP.br, 0);
        }));
        return;
      }
      case 'paraEm': return this.paraEm(s);
      case 'retornar':
        if (s.valor) this.expr(s.valor);
        this.fecharCiclos[0]?.();
        this.emit(OP.return);
        return;
      case 'tentar': return this.tentar(s);
      case 'ciclo': return this.ciclo(s);
      case 'lembrar': return this.lembrar(s);
      case 'supernova': case 'escapar': return this.saltar(s.tipo, s.linha);
      case 'parar': return this.saltar('saida', s.linha);
      case 'continuar': return this.saltar('continuar', s.linha);
      default: throw new NaoCompilavel(`"${s.tipo}" ainda não é compilado para WebAssembly`, s.linha);
    }
  }

  /**
   * Os erros saem do JavaScript como exceções, e o `catch_all` traz a execução de volta. O que os ciclos abertos lá dentro
   * mudaram volta ao que era. Os passos deles continuam contados, então o limite nunca chega depois do que chegaria na VM.
   */
  private tentar(s: Extract<Instr, { tipo: 'tentar' }>) {
    const piso = this.novo([T_F64]), numero = this.novo([T_F64]);
    if (this.g.comCiclos) { this.emit(OP.global_get, PISO); this.set(piso); this.emit(OP.global_get, NUMERO); this.set(numero); }
    this.bloco(OP.try, () => {
      this.instrucoes(s.corpo);
      this.emit(OP.catch_all);
      if (this.g.comCiclos) { this.get(piso); this.emit(OP.global_set, PISO); this.get(numero); this.emit(OP.global_set, NUMERO); }
      this.chamar('erro_texto');
      if (s.nome) { const nome = s.nome; this.guardar(nome, () => { this.chamar('erro_linha'); this.emit(...GC.struct_new, ...uleb(this.g.objeto(FALHA))); }); } else this.emit(OP.drop);
      this.instrucoes(s.captura);
    });
  }

  private ciclo(s: Extract<Instr, { tipo: 'ciclo' }>) {
    const inicio = this.novo([T_F64]), piso = this.novo([T_F64]), numero = this.novo([T_F64]), voltas = this.novo([T_F64]);
    const gasto = () => { this.get(inicio); this.emit(OP.global_get, COMBUSTIVEL, OP.f64_sub); };
    this.emit(OP.global_get, COMBUSTIVEL); this.set(inicio);
    this.emit(OP.global_get, PISO); this.set(piso);
    this.emit(OP.global_get, NUMERO); this.set(numero);
    this.num(0); this.set(voltas);
    const fechar = () => {
      this.get(piso); gasto(); this.emit(OP.f64_sub); this.num(0); this.emit(OP.f64_max, OP.global_set, PISO);
      this.get(numero); this.emit(OP.global_set, NUMERO);
    };
    this.fecharCiclos.push(fechar);
    this.rotulado('escapar', OP.block, () => this.rotulado('volta', OP.loop, () => {
      this.get(voltas); this.num(1); this.emit(OP.f64_add); this.tee(voltas); this.emit(OP.global_set, NUMERO);
      this.get(voltas); this.num(MAX_CICLOS); this.emit(OP.f64_gt);
      this.se(() => { this.i32(s.linha); this.chamar('muitas_voltas'); this.emit(OP.unreachable); });
      this.emit(OP.global_get, COMBUSTIVEL, OP.global_get, LIMITE_SOL, OP.f64_sub); this.num(0); this.emit(OP.f64_max, OP.global_set, PISO);
      this.queimar(s.linha);
      this.rotulado('supernova', OP.block, () => this.instrucoes(s.corpo));
      if (s.ate) { this.condicao(s.ate); this.emit(OP.i32_eqz, OP.br_if, 0); } else this.emit(OP.br, 0);
    }));
    this.fecharCiclos.pop();
    fechar();
  }

  /** Só a primeira vez guarda o valor. A marca vive tanto quanto a variável: no programa inteiro ou em uma chamada da função. */
  private lembrar(s: Extract<Instr, { tipo: 'lembrar' }>) {
    let marca = this.marcas.get(s.nome);
    if (this.decl && marca === undefined) { marca = this.novo([T_I32]); this.marcas.set(s.nome, marca); }
    if (marca !== undefined) this.get(marca); else this.emit(OP.global_get, ...uleb(this.g.marca(s.nome)));
    this.emit(OP.i32_eqz);
    this.se(() => {
      this.expr(s.valor); this.guardar(s.nome);
      this.i32(1);
      if (marca !== undefined) this.set(marca); else this.emit(OP.global_set, ...uleb(this.g.marca(s.nome)));
    });
  }

  /** Percorre uma cópia da lista, como a máquina virtual: mudar a lista no meio do laço não muda o laço. */
  private paraEm(s: Extract<Instr, { tipo: 'paraEm' }>) {
    const origem = this.tipo(s.iteravel), t = origem.k === 'objeto' ? listaDe(TEXTO) : origem;
    const n = this.novo([T_I32]), i = this.novo([T_I32]), fonte = this.novoDe(t);
    this.expr(s.iteravel);
    if (origem.k === 'objeto') { this.emit(OP.drop); this.chaves(origem); }
    this.set(fonte);
    if (t.k === 'lista') { this.duplicar(t, fonte); this.set(fonte); this.tamanho(t, fonte); } else { this.get(fonte); this.chamar('tamanho'); }
    this.set(n);
    this.i32(0); this.set(i);
    this.rotulado('saida', OP.block, () => this.bloco(OP.loop, () => {
      this.queimar(s.linha);
      this.get(i); this.get(n); this.emit(OP.i32_ge_s, OP.br_if, 1);
      if (t.k === 'lista') this.ler(t, fonte, i);
      else { this.get(fonte); this.get(i); this.emit(OP.f64_de_i32); this.i32(s.linha); this.chamar('letra'); }
      this.guardar(s.nome);
      this.get(i); this.i32(1); this.emit(OP.i32_add); this.set(i);
      this.rotulado('continuar', OP.block, () => this.instrucoes(s.corpo));
      this.emit(OP.br, 0);
    }));
  }

  private atribuir(s: Extract<Instr, { tipo: 'atribuir' }>) {
    const alvo = s.alvo, campo = campoDe(alvo);
    if (campo) {
      const t = this.tipo(campo.dono) as Objeto, o = this.guardado(campo.dono), tc = t.campos.get(campo.nome)!, v = this.novoDe(tc);
      if (s.op === '=') this.expr(s.valor);
      else this.operar(s.op[0], tc, () => { this.get(o); this.campo(t, campo.nome); }, s.valor, tc, s.linha);
      this.set(v);
      this.get(o); this.get(v);
      this.emit(...GC.struct_set, ...uleb(this.g.objeto(t)), ...uleb([...t.campos.keys()].indexOf(campo.nome)));
      return;
    }
    if (alvo.tipo === 'indice') {
      const t = this.tipo(alvo.alvo) as Lista, l = this.guardado(alvo.alvo), i = this.guardado(alvo.indice), v = this.novoDe(t.item);
      if (s.op === '=') this.expr(s.valor);
      else this.operar(s.op[0], t.item, () => this.lerPosicao(t, l, i, s.linha), s.valor, t.item, s.linha);
      this.set(v);
      this.itens(t, l); this.posicaoDe(t, l, i, s.linha); this.get(v);
      this.emit(...GC.array_set, ...uleb(this.g.lista(t).vetor));
      return;
    }
    const n = (alvo as Extract<Expr, { tipo: 'nome' }>).nome;
    if (s.op === '=') this.expr(s.valor);
    else { const t = this.tipoDoNome(n); this.operar(s.op[0], t, () => this.carregar(n), s.valor, t, s.linha); }
    this.guardar(n);
  }

  private tipoDoNome(n: string): Tipo { return this.locais.get(n)?.t ?? this.g.tipoGlobal(n); }
  private carregar(n: string) {
    const l = this.locais.get(n);
    if (!l) { this.emit(OP.global_get, ...uleb(this.g.global(n)!)); return; }
    this.get(l.i);
    if (l.caixa !== undefined) this.emit(...GC.struct_get, ...uleb(l.caixa), 0);
  }
  /** Guarda o valor do topo da pilha. `completar` termina de montá-lo. */
  private guardar(n: string, completar?: () => void) {
    completar?.();
    const l = this.locais.get(n);
    if (!l) { this.emit(OP.global_set, ...uleb(this.g.global(n)!)); return; }
    if (l.caixa === undefined) return this.set(l.i);
    const v = this.novoDe(l.t);
    this.set(v); this.get(l.i); this.get(v); this.emit(...GC.struct_set, ...uleb(l.caixa), 0);
  }

  /** Deixa na pilha uma função declarada, como valor. */
  private comoValor(n: string, t: TipoFuncao) {
    this.emit(OP.ref_func, ...uleb(this.g.referir(this.g.ponte(n, t))), ...GC.struct_new, ...uleb(this.g.fecho(t).base));
  }
  /** Deixa na pilha uma função escrita aqui, junto com as caixas do que ela usa. */
  private criarFuncao(f: FuncaoExpr) {
    const { nome, capturas } = this.g.solta(f)!, locais = capturas.map((n) => this.locais.get(n)!);
    const tipo = this.g.fechoDe(f, locais.map((l) => l.t));
    this.emit(OP.ref_func, ...uleb(this.g.referir(this.g.funcao(nome)!)));
    locais.forEach((l) => this.get(l.i));
    this.emit(...GC.struct_new, ...uleb(tipo));
  }
  /** Chama a função guardada na variável local `f`, com o que `args` puser na pilha. */
  private chamarGuardada(f: number, t: TipoFuncao, args: () => void) {
    const { base, assinatura } = this.g.fecho(t);
    this.get(f); args(); this.get(f);
    this.emit(...GC.struct_get, ...uleb(base), 0, OP.call_ref, ...uleb(assinatura));
  }
  private ehDeclarada(e: Expr): boolean { return e.tipo === 'nome' && !this.locais.has(e.nome) && this.g.global(e.nome) === undefined && this.g.funcao(e.nome) !== undefined; }

  /** Calcula a expressão e a deixa numa variável local nova. */
  private guardado(e: Expr): number { this.expr(e); const l = this.novoDe(this.tipo(e)); this.set(l); return l; }

  private posicaoDe(t: Lista, l: number, i: number, linha: number) { this.get(i); this.tamanho(t, l); this.i32(linha); this.conferirPosicao(); }
  private lerPosicao(t: Lista, l: number, i: number, linha: number) {
    this.itens(t, l); this.posicaoDe(t, l, i, linha); this.emit(...GC.array_get, ...uleb(this.g.lista(t).vetor));
  }

  private condicao(e: Expr) {
    if (this.g.tipos.condicoes.has(e) && e.tipo === 'curto') {
      this.condicao(e.esq);
      this.bloco(OP.if, () => {
        if (e.op === 'e') { this.condicao(e.dir); this.emit(OP.else); this.i32(0); }
        else { this.i32(1); this.emit(OP.else); this.condicao(e.dir); }
      }, [T_I32]);
    } else { this.expr(e); this.verdade(this.tipo(e)); }
  }

  private expr(e: Expr): void {
    switch (e.tipo) {
      case 'numero': return this.num(e.valor);
      case 'logico': return this.i32(e.valor ? 1 : 0);
      case 'nome': return this.ehDeclarada(e) ? this.comoValor(e.nome, this.tipo(e) as TipoFuncao) : this.carregar(e.nome);
      case 'funcao': return this.criarFuncao(e);
      case 'texto': return this.textoComPartes(e.partes);
      case 'lista': {
        const l = this.g.lista(this.tipo(e) as Lista);
        this.i32(e.itens.length);
        e.itens.forEach((i) => this.expr(i));
        this.emit(...GC.array_new_fixed, ...uleb(l.vetor), ...uleb(e.itens.length), ...GC.struct_new, ...uleb(l.estrutura));
        return;
      }
      case 'unario':
        if (e.op === '-') { this.expr(e.valor); this.emit(OP.f64_neg); } else { this.condicao(e.valor); this.emit(OP.i32_eqz); }
        return;
      case 'curto': {
        const t = this.tipo(e);
        if (this.g.tipos.condicoes.has(e)) return this.condicao(e);
        const v = this.guardado(e.esq);
        this.get(v); this.verdade(t);
        this.bloco(OP.if, () => {
          if (e.op === 'e') { this.expr(e.dir); this.emit(OP.else); this.get(v); }
          else { this.get(v); this.emit(OP.else); this.expr(e.dir); }
        }, this.g.valtype(t));
        return;
      }
      case 'binario': return this.binario(e);
      case 'objeto': e.campos.forEach((c) => this.expr(c.valor)); this.emit(...GC.struct_new, ...uleb(this.g.objeto(this.tipo(e) as Objeto))); return;
      case 'indice': {
        const t = this.tipo(e.alvo);
        if (t.k === 'objeto') { this.expr(e.alvo); return this.campo(t, campoDe(e)!.nome); }
        if (t.k === 'lista') { const l = this.guardado(e.alvo), i = this.guardado(e.indice); return this.lerPosicao(t, l, i, e.linha); }
        this.expr(e.alvo); this.expr(e.indice); this.i32(e.linha); this.chamar('letra');
        return;
      }
      case 'membro': {
        const t = this.tipo(e.alvo);
        if (t.k !== 'objeto') return this.quantidade(e.alvo);
        this.expr(e.alvo);
        return this.campo(t, e.nome);
      }
      case 'chamada': return e.alvo.tipo === 'membro' ? this.metodo(e, e.alvo) : this.chamada(e);
      default: throw new NaoCompilavel(`"${e.tipo}" ainda não é compilado para WebAssembly`, e.linha);
    }
  }

  /** Deixa na pilha uma lista com os nomes dos campos. */
  private chaves(t: Objeto) {
    const l = this.g.lista(listaDe(TEXTO)), nomes = [...t.campos.keys()];
    this.i32(nomes.length);
    nomes.forEach((n) => this.constante(n));
    this.emit(...GC.array_new_fixed, ...uleb(l.vetor), ...uleb(nomes.length), ...GC.struct_new, ...uleb(l.estrutura));
  }

  /** Calcula todas as partes antes de transformar qualquer uma em texto, como a máquina virtual. */
  private textoComPartes(partes: (string | Expr)[]) {
    const locais = partes.map((p) => (typeof p === 'string' ? -1 : this.guardado(p)));
    if (!partes.length) return this.constante('');
    const linha = partes.find((p): p is Expr => typeof p !== 'string')?.linha ?? 0;
    partes.forEach((p, i) => {
      if (typeof p === 'string') this.constante(p);
      else { this.get(locais[i]); this.paraTexto(this.tipo(p)); }
      if (i) { this.i32(linha); this.chamar('unir'); }
    });
  }

  /** Tamanho de um texto ou de uma lista, como número. */
  private quantidade(e: Expr) {
    const t = this.tipo(e);
    this.expr(e);
    if (t.k === 'objeto') { this.emit(OP.drop); return this.num(t.campos.size); }
    if (t.k === 'lista') this.emit(...GC.struct_get, ...uleb(this.g.lista(t).estrutura), 0); else this.chamar('tamanho');
    this.emit(OP.f64_de_i32);
  }

  private binario(e: Extract<Expr, { tipo: 'binario' }>) {
    const t = this.tipo(e.esq), d = this.tipo(e.dir);
    if (e.op === '==' || e.op === '!=') {
      this.expr(e.esq); this.expr(e.dir);
      if (t.k !== d.k) { this.emit(OP.drop, OP.drop); this.i32(0); } else this.igual(t);
      if (e.op === '!=') this.emit(OP.i32_eqz);
      return;
    }
    const numeros = { '<': OP.f64_lt, '>': OP.f64_gt, '<=': OP.f64_le, '>=': OP.f64_ge }[e.op];
    if (numeros !== undefined) {
      if (t.k !== 'num' && t.k !== 'texto') throw new NaoCompilavel(`"${e.op}" com ${nomeDoTipo(t)}`, e.linha);
      this.expr(e.esq); this.expr(e.dir);
      if (t.k === 'num') { this.emit(numeros); return; }
      this.chamar('comparar'); this.i32(0);
      this.emit(...{ '<': [OP.i32_lt_s], '>': [OP.i32_gt_s], '<=': [OP.i32_gt_s, OP.i32_eqz], '>=': [OP.i32_ge_s] }[e.op]!);
      return;
    }
    this.operar(e.op, t, () => this.expr(e.esq), e.dir, this.tipo(e), e.linha);
  }

  /** Uma conta com o lado esquerdo já descrito por `esq`. */
  private operar(op: string, t: Tipo, esq: () => void, dir: Expr, res: Tipo, linha: number) {
    const d = this.tipo(dir);
    if (op === '+' && res.k === 'texto') {
      esq();
      if (t.k === 'texto' && d.k === 'texto') { this.expr(dir); this.i32(linha); this.chamar('unir'); return; }
      const a = this.novoDe(t); this.set(a);
      const b = this.guardado(dir);
      this.get(a); this.paraTexto(t); this.get(b); this.paraTexto(d); this.i32(linha); this.chamar('unir');
      return;
    }
    if (op === '+' && res.k === 'lista') {
      const a = this.novoDe(res); esq(); this.set(a);
      const b = this.guardado(dir), n = this.novo([T_I32]);
      this.tamanho(res, a); this.tamanho(res, b); this.emit(OP.i32_add); this.tee(n); this.i32(MAX_ITENS); this.emit(OP.i32_gt_s);
      this.se(() => this.falhar(ERRO.lista, linha));
      const r = this.novoDe(res);
      this.vazia(res, n); this.set(r);
      this.copiar(res, () => this.itens(res, r), () => this.i32(0), () => this.itens(res, a), () => this.i32(0), () => this.tamanho(res, a));
      this.copiar(res, () => this.itens(res, r), () => this.tamanho(res, a), () => this.itens(res, b), () => this.i32(0), () => this.tamanho(res, b));
      this.mudarTamanho(res, r, () => this.get(n));
      this.get(r);
      return;
    }
    esq(); this.expr(dir);
    if (op === '*' && t.k === 'texto') { this.i32(linha); return this.chamar('repetir_livre'); }
    if (op === '/' || op === '%') {
      const b = this.novo([T_F64]);
      this.tee(b); this.num(0); this.emit(OP.f64_eq);
      this.se(() => this.falhar(ERRO.divisao, linha));
      this.get(b);
      if (op === '/') this.emit(OP.f64_div); else this.resto();
      return;
    }
    this.emit({ '+': OP.f64_add, '-': OP.f64_sub, '*': OP.f64_mul }[op]!);
  }

  /** Resto com o sinal do divisor, para (a, b) na pilha. Dois inteiros pequenos usam a instrução de inteiros; o resto dos casos é do JavaScript. */
  private resto() {
    const x = this.novo([T_F64]), y = this.novo([T_F64]), a = this.novo([T_I32]), b = this.novo([T_I32]);
    this.set(y); this.set(x);
    this.get(x); this.emit(...I32_DE_F64); this.tee(a); this.emit(OP.f64_de_i32); this.get(x); this.emit(OP.f64_eq);
    this.get(y); this.emit(...I32_DE_F64); this.tee(b); this.emit(OP.f64_de_i32); this.get(y); this.emit(OP.f64_eq, OP.i32_and);
    this.bloco(OP.if, () => {
      this.get(a); this.get(b); this.emit(OP.i32_rem_s); this.tee(a);
      this.se(() => {
        this.get(a); this.get(b); this.emit(OP.i32_xor); this.i32(0); this.emit(OP.i32_lt_s);
        this.se(() => { this.get(a); this.get(b); this.emit(OP.i32_add); this.set(a); });
      });
      this.get(a); this.emit(OP.f64_de_i32, OP.else);
      this.get(x); this.get(y); this.chamar('resto');
    }, [T_F64]);
  }

  private chamada(e: Extract<Expr, { tipo: 'chamada' }>) {
    if (e.alvo.tipo !== 'nome' || this.locais.has(e.alvo.nome) || this.g.global(e.alvo.nome) !== undefined) {
      const t = this.tipo(e.alvo) as TipoFuncao, c = this.guardado(e.alvo);
      return this.chamarGuardada(c, t, () => e.args.forEach((a) => this.expr(a)));
    }
    const n = e.alvo.nome, args = e.args, f = this.g.funcao(n);
    if (f !== undefined) { args.forEach((a) => this.expr(a)); this.emit(OP.call, ...uleb(f)); return; }
    const um = (op: number) => { this.expr(args[0]); this.emit(op); };
    switch (n) {
      case 'mostrar':
        this.textoComPartes(args.flatMap((a, i): (string | Expr)[] => (i ? [' ', a] : [a])));
        return this.chamar('mostrar');
      case 'absoluto': return um(OP.f64_abs);
      case 'piso': return um(OP.f64_floor);
      case 'teto': return um(OP.f64_ceil);
      case 'raiz': {
        const v = this.guardado(args[0]);
        this.get(v); this.num(0); this.emit(OP.f64_lt);
        this.se(() => this.falhar(ERRO.raiz, e.linha));
        this.get(v); this.emit(OP.f64_sqrt);
        return;
      }
      case 'chaves': this.expr(args[0]); this.emit(OP.drop); return this.chaves(this.tipo(args[0]) as Objeto);
      case 'valores': {
        const t = this.tipo(args[0]) as Objeto, o = this.guardado(args[0]), l = this.g.lista(this.tipo(e) as Lista);
        this.i32(t.campos.size);
        for (const c of t.campos.keys()) { this.get(o); this.campo(t, c); }
        this.emit(...GC.array_new_fixed, ...uleb(l.vetor), ...uleb(t.campos.size), ...GC.struct_new, ...uleb(l.estrutura));
        return;
      }
      case 'tem_campo': this.expr(args[0]); this.emit(OP.drop); return this.i32((this.tipo(args[0]) as Objeto).campos.has(chaveFixa(args[1])!) ? 1 : 0);
      case 'aleatorio': args.forEach((a) => this.expr(a)); return this.chamar('sortear');
      case 'ciclo_atual': this.emit(OP.global_get, NUMERO); return;
      case 'potencia': args.forEach((a) => this.expr(a)); return this.chamar('potencia');
      case 'arredondar': case 'formatar_numero':
        this.expr(args[0]);
        if (args[1]) this.expr(args[1]); else this.num(n === 'arredondar' ? 0 : 2);
        this.i32(e.linha);
        return this.chamar(n === 'arredondar' ? 'arredondar' : 'formatar_num');
      case 'minimo': case 'maximo': case 'soma': case 'media': return this.resumo(n, args, e.linha);
      case 'intervalo': return this.intervalo(args, e);
      case 'tamanho': return this.quantidade(args[0]);
      case 'texto': case 'inspecionar': this.expr(args[0]); return this.paraTexto(this.tipo(args[0]), n === 'inspecionar');
      case 'tipo': this.expr(args[0]); this.emit(OP.drop); { const { k } = this.tipo(args[0]); if (k === 'funcao') throw new NaoCompilavel('tipo() de uma função', e.linha); return this.constante(k === 'lista' || k === 'objeto' ? k : nomeDoTipo(this.tipo(args[0]))); }
      case 'numero': {
        const t = this.tipo(args[0]);
        if (t.k !== 'num' && t.k !== 'texto') throw new NaoCompilavel(`numero() com ${nomeDoTipo(t)}`, e.linha);
        this.expr(args[0]);
        if (t.k === 'num') return;
        this.i32(e.linha);
        return this.chamar('para_num');
      }
      default: throw new NaoCompilavel(`a função "${n}" não existe no WebAssembly`, e.linha);
    }
  }

  private resumo(n: 'minimo' | 'maximo' | 'soma' | 'media', args: Expr[], linha: number) {
    const op = n === 'minimo' ? OP.f64_min : n === 'maximo' ? OP.f64_max : OP.f64_add;
    const inicial = n === 'minimo' ? Infinity : n === 'maximo' ? -Infinity : 0;
    const t = args.length === 1 ? this.tipo(args[0]) : NUM;
    this.num(inicial);
    if (t.k !== 'lista') {
      for (const a of args) { this.expr(a); this.emit(op); }
      if (n === 'media') { this.num(args.length); this.emit(OP.f64_div); }
      return;
    }
    const r = this.novo([T_F64]), k = this.novo([T_I32]);
    this.set(r);
    const l = this.guardado(args[0]);
    this.tamanho(t, l); this.tee(k); this.emit(OP.i32_eqz);
    this.se(() => this.falhar(ERRO[n], linha));
    this.contar(k, (i) => { this.get(r); this.ler(t, l, i); this.emit(op); this.set(r); });
    this.get(r);
    if (n === 'media') { this.get(k); this.emit(OP.f64_de_i32, OP.f64_div); }
  }

  private intervalo(args: Expr[], e: Expr) {
    const t = this.tipo(e) as Lista, a = this.novo([T_F64]), b = this.novo([T_F64]), k = this.novo([T_I32]);
    if (args.length === 2) this.expr(args[0]); else this.num(0);
    this.set(a);
    this.expr(args[args.length - 1]); this.set(b);
    this.get(b); this.get(a); this.emit(OP.f64_sub); this.num(1_000_000); this.emit(OP.f64_gt);
    this.se(() => this.falhar(ERRO.intervalo, e.linha));
    this.num(0); this.get(b); this.get(a); this.emit(OP.f64_sub, OP.f64_ceil, OP.f64_max, ...I32_DE_F64); this.set(k);
    this.construir(t, k, (i) => { this.get(a); this.get(i); this.emit(OP.f64_de_i32, OP.f64_add); });
  }

  /** Deixa na pilha uma lista nova com `k` itens, cada um calculado por `item`. */
  private construir(t: Lista, k: number, item: (i: number) => void) {
    const r = this.novoDe(t), v = this.novoDe(t.item);
    this.vazia(t, k); this.set(r);
    this.contar(k, (i) => {
      item(i); this.set(v);
      this.itens(t, r); this.get(i); this.get(v); this.emit(...GC.array_set, ...uleb(this.g.lista(t).vetor));
    });
    this.mudarTamanho(t, r, () => this.get(k));
    this.get(r);
  }
  private duplicar(t: Lista, l: number) {
    const k = this.novo([T_I32]);
    this.tamanho(t, l); this.set(k);
    this.pedaco(t, l, () => this.i32(0), k);
  }
  /** Uma lista nova com `k` itens de `l`, a partir de `inicio`. */
  private pedaco(t: Lista, l: number, inicio: () => void, k: number) {
    const r = this.novoDe(t);
    this.vazia(t, k); this.set(r);
    this.copiar(t, () => this.itens(t, r), () => this.i32(0), () => this.itens(t, l), inicio, () => this.get(k));
    this.mudarTamanho(t, r, () => this.get(k));
    this.get(r);
  }

  private metodo(e: Extract<Expr, { tipo: 'chamada' }>, m: Extract<Expr, { tipo: 'membro' }>) {
    const t = this.tipo(m.alvo);
    if (t.k === 'lista') return this.metodoDeLista(e, m, t);
    const args = e.args;
    if (m.nome === 'tamanho') return this.quantidade(m.alvo);
    this.expr(m.alvo);
    if (m.nome === 'fatiar') { this.expr(args[0]); if (args[1]) this.expr(args[1]); else this.num(Infinity); return this.chamar('fatiar'); }
    if (m.nome === 'repetir') { this.expr(args[0]); this.i32(e.linha); return this.chamar('repetir'); }
    for (const a of args) { this.expr(a); this.paraTexto(this.tipo(a)); }
    if (m.nome !== 'dividir') return this.chamar(m.nome as Importada);
    if (!args.length) this.constante(' ');
    const k = this.novo([T_I32]);
    this.chamar('dividir'); this.set(k);
    this.construir(this.tipo(e) as Lista, k, (i) => { this.get(i); this.chamar('pedaco'); });
  }

  /** Chama `f` com os valores já guardados em `locais`. Uma função curta é copiada para cá, sem chamada nenhuma. */
  private aplicar(f: Expr, valores: { i: number; t: Tipo }[], passos = 1): Tipo {
    const t = this.tipo(f) as TipoFuncao, passar = () => valores.forEach((v) => this.get(v.i)), recebida = this.recebidas.get(f);
    if (recebida !== undefined) { this.chamarGuardada(recebida, t, passar); return t.ret; }
    if (f.tipo === 'nome') { passar(); this.emit(OP.call, ...uleb(this.g.funcao(f.nome)!)); return t.ret; }
    const curta = f as FuncaoExpr, corpo = corpoCurto(curta)!, fora = this.locais;
    if (this.g.comCiclos) this.queimar(curta.linha, passos);
    this.locais = new Map([...fora, ...curta.params.map((p, i) => [p, this.encaixotar(curta, p, valores[i])] as const)]);
    this.expr(corpo);
    this.locais = fora;
    return this.tipo(corpo);
  }

  private metodoDeLista(e: Extract<Expr, { tipo: 'chamada' }>, m: Extract<Expr, { tipo: 'membro' }>, t: Lista) {
    const args = e.args, item = t.item, l = this.guardado(m.alvo);
    if (args.length && COM_FUNCAO.has(m.nome) && !embutida(e, 0) && !this.ehDeclarada(args[0])) this.recebidas.set(args[0], this.guardado(args[0]));
    const k = this.novo([T_I32]);
    const contarItens = (corpo: (v: number, i: number, sair: (d: number) => void) => void) => {
      const v = this.novoDe(item);
      this.tamanho(t, l); this.set(k);
      this.contar(k, (i, sair) => { this.ler(t, l, i); this.set(v); corpo(v, i, sair); });
    };
    const passa = (v: number) => this.verdade(this.aplicar(args[0], [{ i: v, t: item }]));
    switch (m.nome) {
      case 'tamanho': this.tamanho(t, l); this.emit(OP.f64_de_i32); return;
      case 'adicionar': this.get(l); this.expr(args[0]); return this.acrescentar(t);
      case 'remover': {
        const pos = this.guardado(args[0]), i = this.novo([T_I32]), v = this.novoDe(item);
        this.posicaoDe(t, l, pos, e.linha); this.set(i);
        this.ler(t, l, i); this.set(v);
        this.tamanho(t, l); this.i32(1); this.emit(OP.i32_sub); this.set(k);
        this.copiar(t, () => this.itens(t, l), () => this.get(i), () => this.itens(t, l), () => { this.get(i); this.i32(1); this.emit(OP.i32_add); }, () => { this.get(k); this.get(i); this.emit(OP.i32_sub); });
        this.mudarTamanho(t, l, () => this.get(k));
        return this.get(v);
      }
      case 'contem': case 'posicao': case 'contar': {
        const x = this.guardado(args[0]), r = this.novo([T_I32]);
        this.i32(m.nome === 'posicao' ? -1 : 0); this.set(r);
        contarItens((v, i, sair) => {
          this.get(v); this.get(x); this.igual(item);
          this.se(() => {
            if (m.nome === 'contar') { this.get(r); this.i32(1); this.emit(OP.i32_add); this.set(r); return; }
            if (m.nome === 'contem') this.i32(1); else this.get(i);
            this.set(r); sair(1);
          });
        });
        this.get(r);
        if (m.nome !== 'contem') this.emit(OP.f64_de_i32);
        return;
      }
      case 'juntar': {
        const sep = this.novo([T_TEXTO]), r = this.novo([T_TEXTO]);
        if (args.length) { this.expr(args[0]); this.paraTexto(this.tipo(args[0])); } else this.constante(', ');
        this.set(sep); this.constante(''); this.set(r);
        contarItens((v, i) => {
          this.get(i); this.se(() => { this.get(r); this.get(sep); this.chamar('juntar'); this.set(r); });
          this.get(r); this.get(v); this.paraTexto(item); this.chamar('juntar'); this.set(r);
        });
        return this.get(r);
      }
      case 'inverter': {
        const j = this.novo([T_I32]);
        this.tamanho(t, l); this.set(k);
        return this.construir(t, k, (i) => { this.get(k); this.get(i); this.emit(OP.i32_sub); this.i32(1); this.emit(OP.i32_sub); this.set(j); this.ler(t, l, j); });
      }
      case 'primeiro': case 'ultimo': {
        const i = this.novo([T_I32]);
        this.tamanho(t, l); this.tee(k); this.emit(OP.i32_eqz);
        this.se(() => this.falhar(ERRO.listaVazia, e.linha));
        if (m.nome === 'primeiro') this.i32(0); else { this.get(k); this.i32(1); this.emit(OP.i32_sub); }
        this.set(i);
        return this.ler(t, l, i);
      }
      case 'fatiar': {
        const de = this.novo([T_I32]), ate = this.novo([T_I32]);
        const cortes = args.map((a) => this.guardado(a));
        const limite = (v: number) => {
          this.get(v); this.num(0); this.emit(OP.f64_lt);
          this.bloco(OP.if, () => {
            this.num(0); this.tamanho(t, l); this.emit(OP.f64_de_i32); this.get(v); this.emit(OP.f64_add, OP.f64_max, OP.else);
            this.get(v); this.tamanho(t, l); this.emit(OP.f64_de_i32, OP.f64_min);
          }, [T_F64]);
          this.emit(...I32_DE_F64);
        };
        limite(cortes[0]); this.set(de);
        if (args.length > 1) limite(cortes[1]); else this.tamanho(t, l);
        this.set(ate);
        this.get(ate); this.get(de); this.emit(OP.i32_sub); this.tee(k); this.i32(0); this.emit(OP.i32_lt_s);
        this.se(() => { this.i32(0); this.set(k); });
        return this.pedaco(t, l, () => this.get(de), k);
      }
      case 'unicos': {
        const r = this.listaVazia(t);
        contarItens((v, i) => {
          const j = this.novo([T_I32]), fim = this.novo([T_I32]);
          this.i32(-1); this.set(j);
          this.get(i); this.i32(1); this.emit(OP.i32_add); this.set(fim);
          this.contar(fim, (x, sair) => { this.ler(t, l, x); this.get(v); this.igual(item); this.se(() => { this.get(x); this.set(j); sair(1); }); });
          this.get(j); this.get(i); this.emit(OP.i32_eq);
          this.se(() => { this.get(r); this.get(v); this.acrescentar(t); this.emit(OP.drop); });
        });
        return this.get(r);
      }
      case 'mapear': {
        const novo = this.tipo(e) as Lista, v = this.novoDe(item);
        this.tamanho(t, l); this.set(k);
        return this.construir(novo, k, (i) => { this.ler(t, l, i); this.set(v); this.aplicar(args[0], [{ i: v, t: item }]); });
      }
      case 'filtrar': {
        const r = this.listaVazia(t);
        contarItens((v) => { passa(v); this.se(() => { this.get(r); this.get(v); this.acrescentar(t); this.emit(OP.drop); }); });
        return this.get(r);
      }
      case 'algum': case 'todos': {
        const r = this.novo([T_I32]), todos = m.nome === 'todos';
        this.i32(todos ? 1 : 0); this.set(r);
        contarItens((v, _, sair) => { passa(v); if (todos) this.emit(OP.i32_eqz); this.se(() => { this.i32(todos ? 0 : 1); this.set(r); sair(1); }); });
        return this.get(r);
      }
      case 'reduzir': {
        const acc = this.guardado(args[1]), ta = this.tipo(args[1]);
        contarItens((v) => { this.aplicar(args[0], [{ i: acc, t: ta }, { i: v, t: item }]); this.set(acc); });
        return this.get(acc);
      }
      case 'ordenar': return args.length ? this.ordenarCom(args[0], t, l, k) : this.ordenar(t, l, k);
      default: throw new NaoCompilavel(`o método ".${m.nome}()" de lista`, e.linha);
    }
  }

  private listaVazia(t: Lista): number {
    const zero = this.novo([T_I32]), r = this.novoDe(t);
    this.i32(0); this.set(zero);
    this.vazia(t, zero); this.set(r);
    return r;
  }

  /** O JavaScript recebe uma chave por item e devolve a ordem, com a mesma comparação da máquina virtual. */
  private ordenar(t: Lista, l: number, k: number) {
    const j = this.novo([T_I32]);
    this.tamanho(t, l); this.set(k);
    this.contar(k, (i) => {
      this.ler(t, l, i);
      if (t.item.k === 'num') this.chamar('chave_num'); else { this.paraTexto(t.item); this.chamar('chave_texto'); }
    });
    this.chamar('ordenar');
    this.construir(t, k, (i) => { this.get(i); this.chamar('ordem'); this.set(j); this.ler(t, l, j); });
  }

  /** Ordenação por intercalação, estável, com a função de comparação do programa. */
  private ordenarCom(f: Expr, t: Lista, l: number, k: number) {
    if (this.g.comCiclos && (f.tipo !== 'funcao' || this.recebidas.has(f))) throw new NaoCompilavel('ordenar() com uma função guardada, em um programa com ciclos', f.linha);
    const v = uleb(this.g.lista(t).vetor), a = this.novoDe(t), b = this.novoDe(t), troca = this.novoDe(t);
    const [largura, ini, meio, fim, i, j, d] = Array.from({ length: 7 }, () => this.novo([T_I32]));
    const x = this.novoDe(t.item), y = this.novoDe(t.item);
    const menor = (de: number, soma: number, destino: number) => {
      this.get(de); this.get(soma); this.emit(OP.i32_add); this.tee(destino); this.get(k); this.emit(OP.i32_gt_s);
      this.se(() => { this.get(k); this.set(destino); });
    };
    const pegar = (origem: number) => {
      this.itens(t, b); this.get(d); this.ler(t, a, origem); this.emit(...GC.array_set, ...v);
      this.get(origem); this.i32(1); this.emit(OP.i32_add); this.set(origem);
    };
    this.tamanho(t, l); this.set(k);
    this.duplicar(t, l); this.set(a);
    this.duplicar(t, l); this.set(b);
    this.i32(1); this.set(largura);
    this.bloco(OP.block, () => this.bloco(OP.loop, () => {
      this.get(largura); this.get(k); this.emit(OP.i32_ge_s, OP.br_if, 1);
      this.i32(0); this.set(ini);
      this.bloco(OP.block, () => this.bloco(OP.loop, () => {
        this.get(ini); this.get(k); this.emit(OP.i32_ge_s, OP.br_if, 1);
        menor(ini, largura, meio); menor(meio, largura, fim);
        this.get(ini); this.tee(i); this.set(d); this.get(meio); this.set(j);
        this.bloco(OP.block, () => this.bloco(OP.loop, () => {
          this.get(d); this.get(fim); this.emit(OP.i32_ge_s, OP.br_if, 1);
          this.get(i); this.get(meio); this.emit(OP.i32_ge_s);
          this.bloco(OP.if, () => {
            pegar(j); this.emit(OP.else);
            this.get(j); this.get(fim); this.emit(OP.i32_ge_s);
            this.bloco(OP.if, () => {
              pegar(i); this.emit(OP.else);
              this.ler(t, a, i); this.set(x); this.ler(t, a, j); this.set(y);
              this.aplicar(f, [{ i: x, t: t.item }, { i: y, t: t.item }], 3); this.num(0); this.emit(OP.f64_gt);
              this.bloco(OP.if, () => { pegar(j); this.emit(OP.else); pegar(i); });
            });
          });
          this.get(d); this.i32(1); this.emit(OP.i32_add); this.set(d);
          this.emit(OP.br, 0);
        }));
        this.get(fim); this.set(ini);
        this.emit(OP.br, 0);
      }));
      this.get(a); this.set(troca); this.get(b); this.set(a); this.get(troca); this.set(b);
      this.get(largura); this.i32(2); this.emit(OP.i32_mul); this.set(largura);
      this.emit(OP.br, 0);
    }));
    this.get(a);
  }
}

/** O campo de um objeto em `o.nome` ou `o["nome"]`. */
function campoDe(e: Expr): { dono: Expr; nome: string } | null {
  if (e.tipo === 'membro') return { dono: e.alvo, nome: e.nome };
  const nome = e.tipo === 'indice' ? chaveFixa(e.indice) : null;
  return e.tipo === 'indice' && nome !== null ? { dono: e.alvo, nome } : null;
}

export interface OpcoesWasm { maxPassos?: number; passosPorCiclo?: number; semente?: number }

export interface ResultadoWasm {
  saida: string[];
  erro: string | null;
  /** O mesmo erro, com a linha e a tradução. */
  falha: ErroEspiral | null;
}

/** Instancia o módulo e roda a função principal, com as mesmas regras de saída da VM. */
export async function rodarWasm(bytes: Uint8Array, { maxPassos = 5_000_000, passosPorCiclo = 220_000, semente = 22 }: OpcoesWasm = {}): Promise<ResultadoWasm> {
  const sorteio = sorteador(semente);
  const saida: string[] = [];
  let memoria: WebAssembly.Memory | null = null, pedacos: string[] = [], chaves: (number | string)[] = [], ordem: number[] = [];
  /** O erro que saiu do módulo e ainda não chegou a um `capturar`. */
  let solto: ErroEspiral | null = null, linhaDoErro = 0;
  const falhar = (msg: string, linha: number, fatal = false): never => { throw (solto = new ErroEspiral('execucao', msg, linha, fatal)); };

  /** Letras dos textos já indexados. Nulo quando cada letra ocupa uma posição só e dá para indexar o texto direto. */
  const letras = new Map<string, string[] | null>();
  const letrasDe = (t: string) => {
    let l = letras.get(t);
    if (l === undefined) {
      if (letras.size >= 64) letras.clear();
      l = /[\ud800-\udfff]/.test(t) ? [...t] : null;
      letras.set(t, l);
    }
    return l;
  };
  const tamanho = (t: string) => letrasDe(t)?.length ?? t.length;
  const erroPosicao = (i: number, total: number, linha: number) =>
    falhar(Number.isInteger(i) ? `a posição ${i} não existe numa lista com ${total} ${total === 1 ? 'item' : 'itens'}` : 'a posição de uma lista precisa ser um número inteiro, não número', linha);

  const conferirCasas = (casas: number, menor: number, linha: number) =>
    Number.isInteger(casas) && casas >= menor && casas <= 20 ? casas : falhar(`as casas decimais precisam ser um número inteiro de ${menor} a 20`, linha);

  const env: Record<Importada, (...a: never[]) => unknown> = {
    mostrar: (t: string) => { saida.push(t); },
    sortear: (a: number, b: number) => a + Math.floor(sorteio() * (b - a + 1)),
    muitas_voltas: (linha: number) => falhar(`o ciclo passou de ${MAX_CICLOS} voltas; ele precisa de um "ate" ou de um "escapar"`, linha),
    erro: (c: number, linha: number) => {
      if (c === ERRO.sol) throw new Recomecar('o programa passou do limite de passos, e com ciclos quem conta cada um é a máquina virtual');
      falhar(ERROS[c](maxPassos), linha, c === ERRO.passos);
    },
    erro_posicao: erroPosicao,
    potencia: (a: number, b: number) => a ** b,
    arredondar: (v: number, casas: number, linha: number) => { const f = 10 ** conferirCasas(casas, -20, linha); return Math.round(v * f) / f; },
    resto: (a: number, b: number) => ((a % b) + b) % b,
    constante: (p: number, n: number) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(memoria!.buffer, p, n)),
    de_num: formatarNumero,
    de_logico: (v: number) => (v ? 'verdadeiro' : 'falso'),
    citar: (t: string) => JSON.stringify(t),
    juntar: (a: string, b: string) => a + b,
    unir: (a: string, b: string, linha: number) => (a.length + b.length > MAX_TEXTO ? falhar('texto grande demais', linha) : a + b),
    igual: (a: string, b: string) => (a === b ? 1 : 0),
    comparar: (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0),
    tamanho,
    letra: (t: string, i: number, linha: number) => {
      const l = letrasDe(t), total = l?.length ?? t.length, p = i < 0 ? total + i : i;
      if (!Number.isInteger(i) || p < 0 || p >= total) erroPosicao(i, total, linha);
      return l ? l[p] : t[p];
    },
    para_num: (t: string, linha: number) => {
      const n = Number(t.replace(',', '.'));
      return Number.isNaN(n) ? falhar(`não dá para converter ${JSON.stringify(t)} em número`, linha) : n;
    },
    formatar_num: (v: number, casas: number, linha: number) => formatarNumero(Number(v.toFixed(conferirCasas(casas, 0, linha)))),
    repetir_livre: (t: string, n: number, linha: number) => {
      if (t.length * n > MAX_TEXTO) falhar('texto grande demais', linha);
      return t.repeat(Math.max(0, n));
    },
    repetir: (t: string, n: number, linha: number) => {
      if (n < 0 || !Number.isInteger(n)) falhar('".repetir()" espera um número inteiro maior ou igual a zero', linha);
      if (t.length * n > 1_000_000) falhar('texto grande demais', linha);
      return t.repeat(n);
    },
    maiusculas: (t: string) => t.toLocaleUpperCase('pt-BR'),
    minusculas: (t: string) => t.toLocaleLowerCase('pt-BR'),
    aparar: (t: string) => t.trim(),
    contem: (t: string, x: string) => (t.includes(x) ? 1 : 0),
    comeca_com: (t: string, x: string) => (t.startsWith(x) ? 1 : 0),
    termina_com: (t: string, x: string) => (t.endsWith(x) ? 1 : 0),
    posicao: (t: string, x: string) => { const i = t.indexOf(x); return i < 0 ? -1 : [...t.slice(0, i)].length; },
    trocar: (t: string, de: string, por: string) => t.split(de).join(por),
    fatiar: (t: string, de: number, ate: number) => {
      const l = [...t], pos = (v: number) => (v < 0 ? Math.max(0, l.length + v) : Math.min(v, l.length));
      return l.slice(pos(de), pos(ate)).join('');
    },
    dividir: (t: string, sep: string) => (pedacos = t.split(sep)).length,
    pedaco: (i: number) => pedacos[i],
    erro_texto: () => {
      if (!solto) throw new Recomecar('um limite chegou dentro de um "tentar"');
      if (solto.fatal) throw solto;
      const { mensagemCurta, linha } = solto;
      solto = null; chaves = []; linhaDoErro = linha;
      return mensagemCurta;
    },
    erro_linha: () => linhaDoErro,
    chave_num: (v: number) => { chaves.push(v); },
    chave_texto: (t: string) => { chaves.push(t); },
    ordenar: () => {
      const c = chaves;
      chaves = [];
      ordem = c.map((_, i) => i).sort((a, b) => (typeof c[a] === 'number' ? (c[a] as number) - (c[b] as number) : (c[a] as string).localeCompare(c[b] as string, 'pt-BR')));
    },
    ordem: (i: number) => ordem[i],
  };
  const { instance } = await WebAssembly.instantiate(bytes as BufferSource, { env: { ...env, passos: new WebAssembly.Global({ value: 'f64', mutable: false }, maxPassos), sol: new WebAssembly.Global({ value: 'f64', mutable: false }, passosPorCiclo) } as WebAssembly.ModuleImports });
  memoria = instance.exports.memoria as WebAssembly.Memory;
  const parou = (falha: ErroEspiral): ResultadoWasm => ({ saida, erro: falha.message, falha });
  try {
    (instance.exports.iniciar as () => void)();
    (instance.exports.principal as () => void)();
    return { saida, erro: null, falha: null };
  } catch (e) {
    if (e instanceof ErroEspiral) return parou(e);
    if (e instanceof RangeError || e instanceof WebAssembly.RuntimeError) throw new Recomecar('a pilha de chamadas estourou, e só a máquina virtual sabe em que linha');
    throw e;
  }
}
