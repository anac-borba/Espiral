import type { Expr, Instr, Programa } from './ast.ts';
import { ErroEspiral } from './erros.ts';
import type { Valor } from './valores.ts';

/** Uma instrução de bytecode. `a` e `b` são operandos; `linha` aponta para o código-fonte. */
export interface Op {
  op: string;
  a?: number | string;
  b?: number | string;
  linha: number;
}

/** Função compilada: seu bytecode, constantes e parâmetros. */
export interface Proto {
  nome: string;
  /** Linha em que a função foi escrita; zero no programa principal. */
  linha: number;
  params: string[];
  codigo: Op[];
  constantes: Valor[];
  protos: Proto[];
  /** Nome do arquivo importado de onde a função veio; nulo no programa principal. */
  arquivo: string | null;
  /** Arquivos que este importa, pelo caminho escrito no código. */
  importa?: Map<string, { id: string; proto: Proto; nomes: string[] }>;
}

type Laco = { tipo: 'enquanto' | 'paraEm' | 'paraIntervalo'; quebras: number[]; continuacoes: number[]; tentativas: number };

/**
 * Compila a árvore sintática para bytecode de uma máquina de pilha.
 * Cada instrução da linguagem começa com um `LINHA`, usado pelo depurador e pelo limite do ciclo.
 */
export class Compilador {
  private proto: Proto;
  private lacos: Laco[] = [];
  private ciclos = 0;
  private tentativas = 0;
  private dentroDeFuncao: boolean;
  private temporarios = 0;

  private constructor(nome: string, params: string[], dentroDeFuncao: boolean, private arquivo: string | null, linha = 0) {
    this.proto = { nome, linha, params, codigo: [], constantes: [], protos: [], arquivo };
    this.dentroDeFuncao = dentroDeFuncao;
  }

  static compilar(programa: Programa, arquivo: string | null = null): Proto {
    const c = new Compilador('principal', [], false, arquivo);
    for (const s of programa.corpo) {
      if (s.tipo === 'importar') c.importar(s); else c.instrucao(s);
    }
    c.emitir('CONST', c.constante(null), undefined, 0);
    c.emitir('RETORNAR', undefined, undefined, 0);
    return c.proto;
  }

  private emitir(op: string, a?: number | string, b?: number | string, linha = 0): number {
    this.proto.codigo.push({ op, a, b, linha });
    return this.proto.codigo.length - 1;
  }
  private constante(v: Valor): number {
    const i = this.proto.constantes.findIndex((x) => x === v);
    if (i >= 0 && v !== null) return i;
    this.proto.constantes.push(v);
    return this.proto.constantes.length - 1;
  }
  private aqui() { return this.proto.codigo.length; }
  private remendar(i: number, alvo = this.aqui()) { this.proto.codigo[i].a = alvo; }
  private erro(msg: string, linha: number): never { throw new ErroEspiral('sintaxe', msg, linha); }

  private instrucoes(lista: Instr[]) { for (const i of lista) this.instrucao(i); }

  private importar(s: Extract<Instr, { tipo: 'importar' }>) {
    this.emitir('LINHA', s.linha, undefined, s.linha);
    this.emitir('IMPORTAR', s.caminho, undefined, s.linha);
    this.emitir('DESCARTAR', undefined, undefined, s.linha);
    this.emitir('TRAZER', s.caminho, undefined, s.linha);
  }

  private instrucao(s: Instr) {
    this.emitir('LINHA', s.linha, undefined, s.linha);
    switch (s.tipo) {
      case 'expr':
        this.expr(s.expr);
        this.emitir('DESCARTAR', undefined, undefined, s.linha);
        return;
      case 'atribuir': return this.atribuir(s);
      case 'lembrar': {
        const pulo = this.emitir('SE_LEMBRADO', 0, s.nome, s.linha);
        this.expr(s.valor);
        this.emitir('LEMBRAR', s.nome, undefined, s.linha);
        this.remendar(pulo);
        return;
      }
      case 'se': {
        const saidas: number[] = [];
        for (const r of s.ramos) {
          this.expr(r.cond);
          const falso = this.emitir('SE_FALSO', 0, undefined, r.linha);
          this.instrucoes(r.corpo);
          saidas.push(this.emitir('PULAR', 0, undefined, r.linha));
          this.remendar(falso);
        }
        if (s.senao) this.instrucoes(s.senao);
        saidas.forEach((i) => this.remendar(i));
        return;
      }
      case 'enquanto': {
        const inicio = this.aqui();
        this.expr(s.cond);
        const saida = this.emitir('SE_FALSO', 0, undefined, s.linha);
        const laco = this.abrirLaco('enquanto');
        this.instrucoes(s.corpo);
        this.emitir('PULAR', inicio, undefined, s.linha);
        this.remendar(saida);
        this.fecharLaco(laco, inicio, this.aqui());
        return;
      }
      case 'paraEm': {
        this.expr(s.iteravel);
        this.emitir('ITERADOR', undefined, undefined, s.linha);
        const inicio = this.aqui();
        const prox = this.emitir('PROXIMO', 0, s.nome, s.linha);
        const laco = this.abrirLaco('paraEm');
        this.instrucoes(s.corpo);
        this.emitir('PULAR', inicio, undefined, s.linha);
        this.remendar(prox);
        this.fecharLaco(laco, inicio, this.aqui());
        return;
      }
      case 'paraIntervalo': {
        const n = this.temporarios++, fim = `$fim${n}`, passo = `$passo${n}`;
        this.expr(s.inicio); this.emitir('ATRIBUIR', s.nome, undefined, s.linha);
        this.expr(s.fim); this.emitir('ATRIBUIR', fim, undefined, s.linha);
        if (s.passo) this.expr(s.passo); else this.emitir('CONST', this.constante(1), undefined, s.linha);
        this.emitir('ATRIBUIR', passo, undefined, s.linha);
        const teste = this.aqui();
        this.emitir('NO_INTERVALO', s.nome, `${fim}|${passo}`, s.linha);
        const saida = this.emitir('SE_FALSO', 0, undefined, s.linha);
        const laco = this.abrirLaco('paraIntervalo');
        this.instrucoes(s.corpo);
        const incremento = this.aqui();
        this.emitir('CARREGAR', s.nome, undefined, s.linha);
        this.emitir('CARREGAR', passo, undefined, s.linha);
        this.emitir('BINARIO', '+', undefined, s.linha);
        this.emitir('ATRIBUIR', s.nome, undefined, s.linha);
        this.emitir('PULAR', teste, undefined, s.linha);
        this.remendar(saida);
        this.fecharLaco(laco, incremento, this.aqui());
        return;
      }
      case 'ciclo': {
        const entrar = this.emitir('CICLO_ENTRAR', 0, 0, s.linha);
        const volta = this.emitir('CICLO_VOLTA', undefined, undefined, s.linha);
        const lacosFora = this.lacos;
        this.lacos = [];
        this.ciclos++;
        this.instrucoes(s.corpo);
        this.ciclos--;
        this.lacos = lacosFora;
        const fimDaVolta = this.emitir('CICLO_FIM_VOLTA', undefined, undefined, s.linha);
        if (s.ate) {
          this.expr(s.ate);
          this.emitir('SE_FALSO', volta, undefined, s.linha);
        } else this.emitir('PULAR', volta, undefined, s.linha);
        const sair = this.emitir('CICLO_SAIR', undefined, undefined, s.linha);
        this.proto.codigo[entrar].a = fimDaVolta;
        this.proto.codigo[entrar].b = sair;
        return;
      }
      case 'importar': this.erro('"importar" só pode ser usado fora de blocos e funções', s.linha);
      case 'tentar': {
        const tentar = this.emitir('TENTAR', 0, undefined, s.linha);
        this.tentativas++;
        this.instrucoes(s.corpo);
        this.tentativas--;
        this.emitir('FIM_TENTAR', undefined, undefined, s.linha);
        const saida = this.emitir('PULAR', 0, undefined, s.linha);
        this.remendar(tentar);
        if (s.nome) this.emitir('ATRIBUIR', s.nome, undefined, s.linha);
        else this.emitir('DESCARTAR', undefined, undefined, s.linha);
        this.instrucoes(s.captura);
        this.remendar(saida);
        return;
      }
      case 'supernova':
        if (!this.ciclos) this.erro('"supernova" só pode ser usada dentro de um "ciclo"', s.linha);
        this.emitir('SUPERNOVA', undefined, undefined, s.linha);
        return;
      case 'escapar':
        if (!this.ciclos) this.erro('"escapar" só pode ser usado dentro de um "ciclo"', s.linha);
        this.emitir('ESCAPAR', undefined, undefined, s.linha);
        return;
      case 'parar': case 'continuar': {
        const laco = this.lacos[this.lacos.length - 1];
        if (!laco) this.erro(`"${s.tipo}" só pode ser usado dentro de "enquanto" ou "para"`, s.linha);
        for (let i = laco.tentativas; i < this.tentativas; i++) this.emitir('FIM_TENTAR', undefined, undefined, s.linha);
        if (s.tipo === 'parar') {
          if (laco.tipo === 'paraEm') this.emitir('DESCARTAR', undefined, undefined, s.linha);
          laco.quebras.push(this.emitir('PULAR', 0, undefined, s.linha));
        } else laco.continuacoes.push(this.emitir('PULAR', 0, undefined, s.linha));
        return;
      }
      case 'retornar':
        if (!this.dentroDeFuncao) this.erro('"retornar" só pode ser usado dentro de uma função', s.linha);
        if (s.valor) this.expr(s.valor); else this.emitir('CONST', this.constante(null), undefined, s.linha);
        this.emitir('RETORNAR', undefined, undefined, s.linha);
        return;
      case 'emitir':
        this.expr(s.frequencia);
        this.expr(s.valor);
        this.emitir('EMITIR', undefined, undefined, s.linha);
        return;
      case 'transmitir':
        this.expr(s.chamada.alvo);
        s.chamada.args.forEach((a) => this.expr(a));
        this.emitir('TRANSMITIR', s.chamada.args.length, undefined, s.linha);
        return;
      case 'funcDecl':
        this.funcao(s.funcao);
        this.emitir('ATRIBUIR', s.funcao.nome!, undefined, s.linha);
        return;
    }
  }

  private abrirLaco(tipo: Laco['tipo']): Laco {
    const l: Laco = { tipo, quebras: [], continuacoes: [], tentativas: this.tentativas };
    this.lacos.push(l);
    return l;
  }
  private fecharLaco(l: Laco, continuar: number, sair: number) {
    this.lacos.pop();
    l.quebras.forEach((i) => this.remendar(i, sair));
    l.continuacoes.forEach((i) => this.remendar(i, continuar));
  }

  private atribuir(s: Extract<Instr, { tipo: 'atribuir' }>) {
    const composto = s.op !== '=' ? s.op[0] : null;
    const alvo = s.alvo;
    if (alvo.tipo === 'nome') {
      if (composto) { this.emitir('CARREGAR', alvo.nome, undefined, s.linha); this.expr(s.valor); this.emitir('BINARIO', composto, undefined, s.linha); }
      else this.expr(s.valor);
      this.emitir('ATRIBUIR', alvo.nome, undefined, s.linha);
    } else if (alvo.tipo === 'membro') {
      this.expr(alvo.alvo);
      if (composto) { this.emitir('DUPLICAR', undefined, undefined, s.linha); this.emitir('CAMPO', alvo.nome, undefined, s.linha); this.expr(s.valor); this.emitir('BINARIO', composto, undefined, s.linha); }
      else this.expr(s.valor);
      this.emitir('DEFINIR_CAMPO', alvo.nome, undefined, s.linha);
    } else if (alvo.tipo === 'indice') {
      this.expr(alvo.alvo); this.expr(alvo.indice);
      if (composto) { this.emitir('DUPLICAR2', undefined, undefined, s.linha); this.emitir('INDICE', undefined, undefined, s.linha); this.expr(s.valor); this.emitir('BINARIO', composto, undefined, s.linha); }
      else this.expr(s.valor);
      this.emitir('DEFINIR_INDICE', undefined, undefined, s.linha);
    }
  }

  private funcao(f: Extract<Expr, { tipo: 'funcao' }>) {
    const c = new Compilador(f.nome ?? 'anônima', f.params, true, this.arquivo, f.linha);
    c.temporarios = this.temporarios + 1000;
    c.instrucoes(f.corpo);
    c.emitir('CONST', c.constante(null), undefined, f.linha);
    c.emitir('RETORNAR', undefined, undefined, f.linha);
    this.proto.protos.push(c.proto);
    this.emitir('FUNCAO', this.proto.protos.length - 1, undefined, f.linha);
  }

  private expr(e: Expr) {
    const l = e.linha;
    switch (e.tipo) {
      case 'numero': this.emitir('CONST', this.constante(e.valor), undefined, l); return;
      case 'logico': this.emitir('CONST', this.constante(e.valor), undefined, l); return;
      case 'nulo': this.emitir('CONST', this.constante(null), undefined, l); return;
      case 'texto':
        if (e.partes.length === 1 && typeof e.partes[0] === 'string') { this.emitir('CONST', this.constante(e.partes[0]), undefined, l); return; }
        e.partes.forEach((p) => (typeof p === 'string' ? this.emitir('CONST', this.constante(p), undefined, l) : this.expr(p)));
        this.emitir('JUNTAR_TEXTO', e.partes.length, undefined, l);
        return;
      case 'nome': this.emitir('CARREGAR', e.nome, undefined, l); return;
      case 'lista': e.itens.forEach((i) => this.expr(i)); this.emitir('LISTA', e.itens.length, undefined, l); return;
      case 'objeto':
        e.campos.forEach((c) => { this.emitir('CONST', this.constante(c.chave), undefined, l); this.expr(c.valor); });
        this.emitir('OBJETO', e.campos.length, undefined, l);
        return;
      case 'binario': this.expr(e.esq); this.expr(e.dir); this.emitir('BINARIO', e.op, undefined, l); return;
      case 'unario': this.expr(e.valor); this.emitir(e.op === '-' ? 'NEGAR' : 'NAO', undefined, undefined, l); return;
      case 'curto': {
        this.expr(e.esq);
        const pulo = this.emitir(e.op === 'e' ? 'SE_FALSO_MANTER' : 'SE_VERDADEIRO_MANTER', 0, undefined, l);
        this.emitir('DESCARTAR', undefined, undefined, l);
        this.expr(e.dir);
        this.remendar(pulo);
        return;
      }
      case 'chamada':
        if (e.alvo.tipo === 'membro') {
          this.expr(e.alvo.alvo);
          e.args.forEach((a) => this.expr(a));
          this.emitir('METODO', e.alvo.nome, e.args.length, l);
          return;
        }
        this.expr(e.alvo);
        e.args.forEach((a) => this.expr(a));
        this.emitir('CHAMAR', e.args.length, undefined, l);
        return;
      case 'membro': this.expr(e.alvo); this.emitir('CAMPO', e.nome, undefined, l); return;
      case 'indice': this.expr(e.alvo); this.expr(e.indice); this.emitir('INDICE', undefined, undefined, l); return;
      case 'funcao': this.funcao(e); return;
      case 'quantico': this.expr(e.valor); this.emitir('QUANTICO', undefined, undefined, l); return;
      case 'sintonizar': this.expr(e.frequencia); this.emitir('SINTONIZAR', undefined, undefined, l); return;
      case 'observar':
        this.expr(e.valor);
        this.emitir('OBSERVAR', undefined, undefined, l);
        if (e.valor.tipo === 'nome') { this.emitir('DUPLICAR', undefined, undefined, l); this.emitir('ATRIBUIR', e.valor.nome, undefined, l); }
        return;
    }
  }
}

/** Texto legível do bytecode, usado no playground e nos testes. */
export function desmontar(p: Proto, recuo = ''): string {
  const linhas = p.codigo.map((o, i) => `${recuo}${String(i).padStart(4)}  ${o.op.padEnd(18)}${o.a ?? ''}${o.b !== undefined ? ' ' + o.b : ''}`);
  p.protos.forEach((f) => linhas.push(`${recuo}  — função ${f.nome}(${f.params.join(', ')})`, desmontar(f, recuo + '    ')));
  return linhas.join('\n');
}
