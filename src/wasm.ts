// Compilador da Espiral para WebAssembly.
//
// Gera o binário .wasm direto da árvore sintática, sem bibliotecas. Cobre a parte
// numérica da linguagem: números, comparações, "e"/"ou"/"nao", variáveis, se/senao,
// enquanto, para ... de ... ate, funções (com recursão), retornar e mostrar(...),
// inclusive com textos interpolados. Programas que usam o resto (textos guardados em
// variáveis, listas, objetos, ciclos, valores quânticos, sinais) não são compilados:
// a função diz por quê e o programa continua rodando na máquina virtual.
//
// Todo valor numérico é um f64; comparações viram i32 (0 ou 1) e só existem dentro de
// condições ou de mostrar(). Os erros que a VM detecta (divisão por zero, passo zero,
// raiz de negativo, laço infinito) também são detectados aqui, com a mesma mensagem.

import type { Expr, Instr, Programa } from './ast.ts';
import { formatarNumero } from './valores.ts';

type Tipo = 'num' | 'bool';
type FuncDecl = Extract<Expr, { tipo: 'funcao' }>;

export type Compilacao =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; motivo: string; linha: number };

class NaoCompilavel extends Error {
  constructor(public motivo: string, public linha: number) {
    super(motivo);
  }
}

// ---------- codificação binária ----------
const T_I32 = 0x7f, T_F64 = 0x7c;
const OP = {
  unreachable: 0x00, block: 0x02, loop: 0x03, if: 0x04, else: 0x05, end: 0x0b, br: 0x0c, br_if: 0x0d, return: 0x0f,
  call: 0x10, drop: 0x1a, local_get: 0x20, local_set: 0x21, local_tee: 0x22, global_get: 0x23, global_set: 0x24,
  i32_const: 0x41, f64_const: 0x44, i32_eqz: 0x45, i32_eq: 0x46, i32_ne: 0x47,
  f64_eq: 0x61, f64_ne: 0x62, f64_lt: 0x63, f64_gt: 0x64, f64_le: 0x65, f64_ge: 0x66,
  f64_abs: 0x99, f64_neg: 0x9a, f64_ceil: 0x9b, f64_floor: 0x9c, f64_trunc: 0x9d, f64_sqrt: 0x9f,
  f64_add: 0xa0, f64_sub: 0xa1, f64_mul: 0xa2, f64_div: 0xa3, f64_min: 0xa4, f64_max: 0xa5,
};
const VAZIO = 0x40; // tipo de bloco sem resultado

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

// Funções importadas do JavaScript (índices fixos, antes das funções do programa).
const IMPORTS = [
  { nome: 'parte_num', params: [T_F64], res: [] as number[] },
  { nome: 'parte_logico', params: [T_I32], res: [] },
  { nome: 'parte_texto', params: [T_I32, T_I32], res: [] },
  { nome: 'fim_linha', params: [], res: [] },
  { nome: 'erro', params: [T_I32], res: [] },
  { nome: 'potencia', params: [T_F64, T_F64], res: [T_F64] },
  { nome: 'arredondar', params: [T_F64, T_F64], res: [T_F64] },
];
const IMP = Object.fromEntries(IMPORTS.map((f, i) => [f.nome, i])) as Record<string, number>;

export const ERROS: Record<number, (maxPassos: number) => string> = {
  1: (m) => `o programa passou de ${m.toLocaleString('pt-BR')} passos; talvez haja um laço infinito`,
  2: () => 'divisão por zero',
  3: () => 'o passo do "para" não pode ser zero',
  4: () => 'raiz() de número negativo',
};

// ---------- análise: quem é global, quem é função ----------
function nomesAtribuidos(corpo: Instr[], dest: Set<string>) {
  for (const s of corpo) {
    if (s.tipo === 'atribuir' && s.alvo.tipo === 'nome') dest.add(s.alvo.nome);
    if (s.tipo === 'paraIntervalo') dest.add(s.nome);
    if (s.tipo === 'se') { s.ramos.forEach((r) => nomesAtribuidos(r.corpo, dest)); if (s.senao) nomesAtribuidos(s.senao, dest); }
    if (s.tipo === 'enquanto' || s.tipo === 'paraIntervalo') nomesAtribuidos(s.corpo, dest);
  }
}

function sempreRetorna(corpo: Instr[]): boolean {
  const u = corpo[corpo.length - 1];
  if (!u) return false;
  if (u.tipo === 'retornar') return true;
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

class Gerador {
  private funcoes: FuncDecl[] = [];
  private indiceFuncao = new Map<string, number>();
  private globais = new Map<string, number>(); // 0 é o combustível (limite de passos)
  private textos: number[] = [];
  private posTexto = new Map<string, [number, number]>();
  private tipos: string[] = [];

  constructor(private programa: Programa) {
    for (const s of programa.corpo) {
      if (s.tipo === 'funcDecl') {
        const f = s.funcao;
        if (!f.nome) throw new NaoCompilavel('função sem nome', s.linha);
        if (this.indiceFuncao.has(f.nome)) throw new NaoCompilavel(`a função "${f.nome}" é declarada duas vezes`, s.linha);
        this.indiceFuncao.set(f.nome, IMPORTS.length + 1 + this.funcoes.length); // +1: a principal vem antes
        this.funcoes.push(f);
      }
    }
    const atribuidos = new Set<string>();
    nomesAtribuidos(programa.corpo.filter((s) => s.tipo !== 'funcDecl'), atribuidos);
    for (const n of atribuidos) {
      if (this.indiceFuncao.has(n)) throw new NaoCompilavel(`"${n}" é ao mesmo tempo função e variável`, 0);
      this.globais.set(n, this.globais.size + 1);
    }
  }

  private tipo(params: number[], res: number[]): number {
    const chave = `${params.join(',')}>${res.join(',')}`;
    let i = this.tipos.indexOf(chave);
    if (i < 0) { i = this.tipos.length; this.tipos.push(chave); }
    return i;
  }

  private texto(s: string): [number, number] {
    let p = this.posTexto.get(s);
    if (!p) {
      const b = [...new TextEncoder().encode(s)];
      p = [this.textos.length, b.length];
      this.textos.push(...b);
      this.posTexto.set(s, p);
    }
    return p;
  }

  modulo(): Uint8Array {
    const impTipos = IMPORTS.map((f) => this.tipo(f.params, f.res));
    const principal = new Funcao(this, [], null, this.programa.corpo.filter((s) => s.tipo !== 'funcDecl'));
    const corpos = [principal.gerar(), ...this.funcoes.map((f) => new Funcao(this, f.params, f, f.corpo).gerar())];
    const funcTipos = [this.tipo([], []), ...this.funcoes.map((f) => this.tipo(f.params.map(() => T_F64), [T_F64]))];

    const tiposSec = this.tipos.map((k) => {
      const [p, r] = k.split('>').map((x) => (x ? x.split(',').map(Number) : []));
      return [0x60, ...vetor(p.map((t) => [t])), ...vetor(r.map((t) => [t]))];
    });
    const imports = [
      ...IMPORTS.map((f, i) => [...nome('env'), ...nome(f.nome), 0x00, ...uleb(impTipos[i])]),
      [...nome('env'), ...nome('passos'), 0x03, T_F64, 0x00], // global importada: limite de passos
    ];
    const globais = [...this.globais.values()].map(() => [T_F64, 0x01, OP.f64_const, ...f64(0), OP.end]);
    // O combustível é a global 1 do módulo (a 0 é a importada); as variáveis vêm depois.
    globais.unshift([T_F64, 0x01, OP.global_get, 0, OP.end]);
    const paginas = Math.max(1, Math.ceil(this.textos.length / 65536));
    return new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      ...secao(1, vetor(tiposSec)),
      ...secao(2, vetor(imports)),
      ...secao(3, vetor(funcTipos.map((t) => uleb(t)))),
      ...secao(5, vetor([[0x00, ...uleb(paginas)]])),
      ...secao(6, vetor(globais)),
      ...secao(7, vetor([[...nome('principal'), 0x00, ...uleb(IMPORTS.length)], [...nome('memoria'), 0x02, 0]])),
      ...secao(10, vetor(corpos.map((c) => [...uleb(c.length), ...c]))),
      ...secao(11, vetor([[0x00, OP.i32_const, ...sleb(0), OP.end, ...uleb(this.textos.length), ...this.textos]])),
    ]);
  }

  // usados pelas funções
  global(n: string) { const g = this.globais.get(n); return g === undefined ? undefined : g + 1; }
  funcao(n: string) { const i = this.indiceFuncao.get(n); return i === undefined ? undefined : { i, decl: this.funcoes[i - IMPORTS.length - 1] }; }
  ehGlobal(n: string) { return this.globais.has(n); }
  textoEm(s: string) { return this.texto(s); }
}

const COMBUSTIVEL = 1;

class Funcao {
  private locais = new Map<string, number>();
  private nLocais = 0;
  private extras: number[] = []; // tipos dos locais além dos parâmetros
  private c: number[] = [];
  private rotulos: { tipo: 'saida' | 'continuar' | 'outro' }[] = [];

  constructor(private g: Gerador, params: string[], private decl: FuncDecl | null, private corpo: Instr[]) {
    params.forEach((p) => this.locais.set(p, this.nLocais++));
    if (decl) {
      const atribuidos = new Set<string>();
      nomesAtribuidos(corpo, atribuidos);
      for (const n of atribuidos) if (!this.locais.has(n) && !g.ehGlobal(n)) this.novoLocal(n);
    }
  }

  private novoLocal(n?: string, tipo = T_F64): number {
    const i = this.nLocais++;
    this.extras.push(tipo);
    if (n) this.locais.set(n, i);
    return i;
  }
  private emit(...b: number[]) { this.c.push(...b); }
  private num(v: number) { this.emit(OP.f64_const, ...f64(v)); }

  gerar(): number[] {
    this.queimar();
    this.instrucoes(this.corpo);
    if (this.decl) {
      if (!sempreRetorna(this.corpo)) {
        throw new NaoCompilavel(`a função "${this.decl.nome}" pode terminar sem retornar um número`, this.decl.linha);
      }
      this.emit(OP.unreachable); // nunca chega aqui: todos os caminhos retornam
    }
    this.emit(OP.end);
    // Locais agrupados por tipo, como o formato pede.
    const grupos: number[][] = [];
    for (const t of this.extras) {
      const u = grupos[grupos.length - 1];
      if (u && u[1] === t) u[0]++;
      else grupos.push([1, t]);
    }
    return [...vetor(grupos.map(([n, t]) => [...uleb(n), t])), ...this.c];
  }

  /** Gasta um passo do limite; acabou, para com o erro de laço infinito. */
  private queimar() {
    this.emit(OP.global_get, COMBUSTIVEL, ...[OP.f64_const, ...f64(1)], OP.f64_sub, OP.global_set, COMBUSTIVEL);
    this.emit(OP.global_get, COMBUSTIVEL, OP.f64_const, ...f64(0), OP.f64_lt, OP.if, VAZIO);
    this.falhar(1);
    this.emit(OP.end);
  }
  private falhar(codigo: number) {
    this.emit(OP.i32_const, ...sleb(codigo), OP.call, IMP.erro, OP.unreachable);
  }

  private bloco(op: number, tipo: 'saida' | 'continuar' | 'outro', corpo: () => void) {
    this.emit(op, VAZIO);
    this.rotulos.push({ tipo });
    corpo();
    this.rotulos.pop();
    this.emit(OP.end);
  }
  private profundidade(tipo: 'saida' | 'continuar', linha: number): number {
    for (let i = this.rotulos.length - 1; i >= 0; i--) if (this.rotulos[i].tipo === tipo) return this.rotulos.length - 1 - i;
    throw new NaoCompilavel(`"${tipo === 'saida' ? 'parar' : 'continuar'}" fora de um laço`, linha);
  }

  // ---------- instruções ----------
  private instrucoes(corpo: Instr[]) { for (const s of corpo) this.instrucao(s); }

  private instrucao(s: Instr) {
    switch (s.tipo) {
      case 'expr': {
        const e = s.expr;
        if (e.tipo === 'chamada' && e.alvo.tipo === 'nome' && e.alvo.nome === 'mostrar') return this.mostrar(e.args);
        if (e.tipo !== 'chamada') throw new NaoCompilavel('expressão solta que não é uma chamada', s.linha);
        this.expr(e, 'num');
        this.emit(OP.drop);
        return;
      }
      case 'atribuir': {
        if (s.alvo.tipo !== 'nome') throw new NaoCompilavel('atribuição a campo ou posição de lista', s.linha);
        const n = s.alvo.nome;
        if (s.op !== '=') this.carregar(n, s.linha);
        this.expr(s.valor, 'num');
        if (s.op !== '=') {
          if (s.op === '/=') this.divisao(s.linha);
          else this.emit({ '+=': OP.f64_add, '-=': OP.f64_sub, '*=': OP.f64_mul }[s.op]);
        }
        this.guardar(n, s.linha);
        return;
      }
      case 'se': {
        const ramo = (i: number) => {
          if (i === s.ramos.length) { if (s.senao) this.instrucoes(s.senao); return; }
          this.condicao(s.ramos[i].cond);
          this.emit(OP.if, VAZIO);
          this.rotulos.push({ tipo: 'outro' });
          this.instrucoes(s.ramos[i].corpo);
          if (i + 1 < s.ramos.length || s.senao) { this.emit(OP.else); ramo(i + 1); }
          this.rotulos.pop();
          this.emit(OP.end);
        };
        return ramo(0);
      }
      case 'enquanto':
        return this.bloco(OP.block, 'saida', () => this.bloco(OP.loop, 'continuar', () => {
          this.queimar();
          this.condicao(s.cond);
          this.emit(OP.i32_eqz, OP.br_if, 1);
          this.instrucoes(s.corpo);
          this.emit(OP.br, 0);
        }));
      case 'paraIntervalo': {
        const fim = this.novoLocal(), passo = this.novoLocal();
        this.expr(s.inicio, 'num'); this.guardar(s.nome, s.linha);
        this.expr(s.fim, 'num'); this.emit(OP.local_set, ...uleb(fim));
        if (s.passo) this.expr(s.passo, 'num'); else this.num(1);
        this.emit(OP.local_tee, ...uleb(passo), OP.f64_const, ...f64(0), OP.f64_eq, OP.if, VAZIO);
        this.falhar(3);
        this.emit(OP.end);
        this.bloco(OP.block, 'saida', () => this.bloco(OP.loop, 'outro', () => {
          this.queimar();
          // passo > 0 ? i <= fim : i >= fim
          this.emit(OP.local_get, ...uleb(passo), OP.f64_const, ...f64(0), OP.f64_gt, OP.if, T_I32);
          this.carregar(s.nome, s.linha); this.emit(OP.local_get, ...uleb(fim), OP.f64_le, OP.else);
          this.carregar(s.nome, s.linha); this.emit(OP.local_get, ...uleb(fim), OP.f64_ge, OP.end);
          this.emit(OP.i32_eqz, OP.br_if, 1);
          this.bloco(OP.block, 'continuar', () => this.instrucoes(s.corpo));
          this.carregar(s.nome, s.linha); this.emit(OP.local_get, ...uleb(passo), OP.f64_add);
          this.guardar(s.nome, s.linha);
          this.emit(OP.br, 0);
        }));
        return;
      }
      case 'retornar':
        if (!this.decl) throw new NaoCompilavel('"retornar" fora de uma função', s.linha);
        if (!s.valor) throw new NaoCompilavel('"retornar" sem valor', s.linha);
        this.expr(s.valor, 'num');
        this.emit(OP.return);
        return;
      case 'parar': this.emit(OP.br, ...uleb(this.profundidade('saida', s.linha))); return;
      case 'continuar': this.emit(OP.br, ...uleb(this.profundidade('continuar', s.linha))); return;
      case 'funcDecl': throw new NaoCompilavel('função declarada dentro de outra', s.linha);
      default: throw new NaoCompilavel(`"${s.tipo}" ainda não é compilado para WebAssembly`, s.linha);
    }
  }

  private mostrar(args: Expr[]) {
    args.forEach((a, i) => {
      if (i > 0) this.textoFixo(' ');
      if (a.tipo === 'texto') {
        for (const p of a.partes) {
          if (typeof p === 'string') this.textoFixo(p);
          else this.parte(p);
        }
      } else this.parte(a);
    });
    this.emit(OP.call, IMP.fim_linha);
  }
  private textoFixo(s: string) {
    if (!s) return;
    const [pos, tam] = this.g.textoEm(s);
    this.emit(OP.i32_const, ...sleb(pos), OP.i32_const, ...sleb(tam), OP.call, IMP.parte_texto);
  }
  private parte(e: Expr) {
    const t = this.expr(e);
    this.emit(OP.call, t === 'num' ? IMP.parte_num : IMP.parte_logico);
  }

  // ---------- variáveis ----------
  private carregar(n: string, linha: number) {
    const l = this.locais.get(n);
    if (l !== undefined) return this.emit(OP.local_get, ...uleb(l));
    const g = this.g.global(n);
    if (g !== undefined) return this.emit(OP.global_get, ...uleb(g));
    if (this.g.funcao(n)) throw new NaoCompilavel(`a função "${n}" usada como valor`, linha);
    throw new NaoCompilavel(`"${n}" não foi definido`, linha);
  }
  private guardar(n: string, linha: number) {
    const l = this.locais.get(n);
    if (l !== undefined) return this.emit(OP.local_set, ...uleb(l));
    const g = this.g.global(n);
    if (g !== undefined) return this.emit(OP.global_set, ...uleb(g));
    throw new NaoCompilavel(`"${n}" não pode ser atribuído aqui`, linha);
  }

  // ---------- expressões ----------
  private condicao(e: Expr) {
    if (this.expr(e) === 'num') this.emit(OP.f64_const, ...f64(0), OP.f64_ne);
  }

  /** Divide o que está na pilha (a, b), parando com erro se b for zero. */
  private divisao(linha: number) {
    void linha;
    const b = this.novoLocal();
    this.emit(OP.local_tee, ...uleb(b), OP.f64_const, ...f64(0), OP.f64_eq, OP.if, VAZIO);
    this.falhar(2);
    this.emit(OP.end, OP.local_get, ...uleb(b), OP.f64_div);
  }

  private expr(e: Expr, esperado?: Tipo): Tipo {
    const t = this.exprSemChecar(e);
    if (esperado && t !== esperado) {
      throw new NaoCompilavel(esperado === 'num' ? 'um valor lógico usado onde se espera um número' : 'um número usado onde se espera um valor lógico', e.linha);
    }
    return t;
  }

  private exprSemChecar(e: Expr): Tipo {
    switch (e.tipo) {
      case 'numero': this.num(e.valor); return 'num';
      case 'logico': this.emit(OP.i32_const, e.valor ? 1 : 0); return 'bool';
      case 'nome': this.carregar(e.nome, e.linha); return 'num';
      case 'unario':
        if (e.op === '-') { this.expr(e.valor, 'num'); this.emit(OP.f64_neg); return 'num'; }
        this.condicao(e.valor); this.emit(OP.i32_eqz); return 'bool';
      case 'curto': {
        this.expr(e.esq, 'bool');
        this.emit(OP.if, T_I32);
        if (e.op === 'e') { this.expr(e.dir, 'bool'); this.emit(OP.else, OP.i32_const, 0); }
        else { this.emit(OP.i32_const, 1, OP.else); this.expr(e.dir, 'bool'); }
        this.emit(OP.end);
        return 'bool';
      }
      case 'binario': return this.binario(e);
      case 'chamada': return this.chamada(e);
      case 'texto': throw new NaoCompilavel('texto fora de mostrar()', e.linha);
      default: throw new NaoCompilavel(`"${e.tipo}" ainda não é compilado para WebAssembly`, e.linha);
    }
  }

  private binario(e: Extract<Expr, { tipo: 'binario' }>): Tipo {
    const comp: Record<string, number> = { '<': OP.f64_lt, '>': OP.f64_gt, '<=': OP.f64_le, '>=': OP.f64_ge };
    if (e.op === '==' || e.op === '!=') {
      const t = this.expr(e.esq);
      this.expr(e.dir, t);
      this.emit(t === 'num' ? (e.op === '==' ? OP.f64_eq : OP.f64_ne) : e.op === '==' ? OP.i32_eq : OP.i32_ne);
      return 'bool';
    }
    if (comp[e.op]) { this.expr(e.esq, 'num'); this.expr(e.dir, 'num'); this.emit(comp[e.op]); return 'bool'; }
    if (e.op === '%') {
      // Resto com o sinal do divisor, igual à VM: ((a % b) + b) % b, com a % b = a - b·trunc(a/b).
      const a = this.novoLocal(), b = this.novoLocal(), r = this.novoLocal();
      this.expr(e.esq, 'num'); this.emit(OP.local_set, ...uleb(a));
      this.expr(e.dir, 'num'); this.emit(OP.local_tee, ...uleb(b), OP.f64_const, ...f64(0), OP.f64_eq, OP.if, VAZIO);
      this.falhar(2);
      this.emit(OP.end);
      const resto = (x: number) => this.emit(OP.local_get, ...uleb(x), OP.local_get, ...uleb(b), OP.local_get, ...uleb(x),
        OP.local_get, ...uleb(b), OP.f64_div, OP.f64_trunc, OP.f64_mul, OP.f64_sub);
      resto(a);
      this.emit(OP.local_get, ...uleb(b), OP.f64_add, OP.local_set, ...uleb(r));
      resto(r);
      return 'num';
    }
    const arit: Record<string, number> = { '+': OP.f64_add, '-': OP.f64_sub, '*': OP.f64_mul };
    this.expr(e.esq, 'num');
    this.expr(e.dir, 'num');
    if (e.op === '/') { this.divisao(e.linha); return 'num'; }
    if (!arit[e.op]) throw new NaoCompilavel(`operador "${e.op}"`, e.linha);
    this.emit(arit[e.op]);
    return 'num';
  }

  private chamada(e: Extract<Expr, { tipo: 'chamada' }>): Tipo {
    if (e.alvo.tipo !== 'nome') throw new NaoCompilavel('chamada de método', e.linha);
    const n = e.alvo.nome, args = e.args;
    const f = this.g.funcao(n);
    if (f) {
      if (args.length !== f.decl.params.length) {
        throw new NaoCompilavel(`"${n}" recebe ${f.decl.params.length} argumento(s), não ${args.length}`, e.linha);
      }
      args.forEach((a) => this.expr(a, 'num'));
      this.emit(OP.call, ...uleb(f.i));
      return 'num';
    }
    const um = (op: number) => { this.aridade(n, args, 1, e.linha); this.expr(args[0], 'num'); this.emit(op); return 'num' as const; };
    switch (n) {
      case 'absoluto': return um(OP.f64_abs);
      case 'piso': return um(OP.f64_floor);
      case 'teto': return um(OP.f64_ceil);
      case 'raiz': {
        this.aridade(n, args, 1, e.linha);
        const v = this.novoLocal();
        this.expr(args[0], 'num');
        this.emit(OP.local_tee, ...uleb(v), OP.f64_const, ...f64(0), OP.f64_lt, OP.if, VAZIO);
        this.falhar(4);
        this.emit(OP.end, OP.local_get, ...uleb(v), OP.f64_sqrt);
        return 'num';
      }
      case 'minimo': case 'maximo':
        if (args.length < 2) throw new NaoCompilavel(`${n}() com menos de dois números`, e.linha);
        this.expr(args[0], 'num');
        for (const a of args.slice(1)) { this.expr(a, 'num'); this.emit(n === 'minimo' ? OP.f64_min : OP.f64_max); }
        return 'num';
      case 'potencia':
        this.aridade(n, args, 2, e.linha);
        args.forEach((a) => this.expr(a, 'num'));
        this.emit(OP.call, IMP.potencia);
        return 'num';
      case 'arredondar':
        if (args.length < 1 || args.length > 2) throw new NaoCompilavel('arredondar() recebe 1 ou 2 argumentos', e.linha);
        this.expr(args[0], 'num');
        if (args[1]) this.expr(args[1], 'num'); else this.num(0);
        this.emit(OP.call, IMP.arredondar);
        return 'num';
      default:
        throw new NaoCompilavel(`a função "${n}" não existe no WebAssembly`, e.linha);
    }
  }
  private aridade(n: string, args: Expr[], k: number, linha: number) {
    if (args.length !== k) throw new NaoCompilavel(`${n}() recebe ${k} argumento(s)`, linha);
  }
}

// ---------- execução ----------

export interface ResultadoWasm {
  saida: string[];
  erro: string | null;
}

/** Instancia o módulo e roda a função principal, com as mesmas regras de saída da VM. */
export async function rodarWasm(bytes: Uint8Array, maxPassos = 5_000_000): Promise<ResultadoWasm> {
  const saida: string[] = [];
  let linha = '';
  let memoria: WebAssembly.Memory | null = null;
  class Parada extends Error {}
  const env = {
    passos: new WebAssembly.Global({ value: 'f64', mutable: false }, maxPassos),
    parte_num: (v: number) => { linha += formatarNumero(v); },
    parte_logico: (v: number) => { linha += v ? 'verdadeiro' : 'falso'; },
    parte_texto: (p: number, n: number) => { linha += new TextDecoder().decode(new Uint8Array(memoria!.buffer, p, n)); },
    fim_linha: () => { saida.push(linha); linha = ''; },
    erro: (c: number) => { throw new Parada(ERROS[c](maxPassos)); },
    potencia: (a: number, b: number) => a ** b,
    arredondar: (v: number, casas: number) => { const f = 10 ** casas; return Math.round(v * f) / f; },
  };
  const { instance } = await WebAssembly.instantiate(bytes, { env });
  memoria = instance.exports.memoria as WebAssembly.Memory;
  try {
    (instance.exports.principal as () => void)();
    return { saida, erro: null };
  } catch (e) {
    if (e instanceof Parada) return { saida, erro: e.message };
    if (e instanceof RangeError) return { saida, erro: 'recursão profunda demais: a pilha de chamadas estourou' };
    throw e;
  }
}
