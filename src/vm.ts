import { talvez } from './sugestao.ts';

const METODOS_LISTA = ['adicionar', 'remover', 'contem', 'posicao', 'tamanho', 'juntar', 'inverter', 'ordenar', 'mapear', 'filtrar', 'reduzir', 'primeiro', 'ultimo', 'fatiar', 'unicos', 'algum', 'todos', 'encontrar', 'contar'];
const METODOS_TEXTO = ['maiusculas', 'minusculas', 'aparar', 'tamanho', 'contem', 'dividir', 'trocar', 'comeca_com', 'termina_com', 'repetir', 'fatiar', 'posicao'];
import type { Op, Proto } from './compilador.ts';
import { Perfilador, type No } from './perfil.ts';
import { ErroEspiral } from './erros.ts';
import {
  Ambiente, MAX_CICLOS, MAX_ITENS, MAX_MONTADO, MAX_TEXTO, ehObjeto, ehQuantico, formatar, formatarNumero, iguais, lista, tipoDe, sorteador, verdadeiro,
  type Funcao, type Lista, type Nativa, type Quantico, type Valor,
} from './valores.ts';

export interface Opcoes {
  /** Semente dos sorteios (observações quânticas e `aleatorio`). Mesma semente, mesma execução. */
  semente?: number;
  /** Instruções que um ciclo pode executar antes de o sol explodir sozinho. */
  passosPorCiclo?: number;
  maxCiclos?: number;
  /** Limite total de instruções, para um laço infinito fora de ciclo não travar a página. */
  maxPassos?: number;
  /** Gravar cada passo para o depurador que volta no tempo. */
  gravar?: boolean;
  maxGravacoes?: number;
  /** Medir o tempo de cada linha e de cada função. */
  perfil?: boolean;
  /** Chamada a cada linha escrita, para quem mostra a saída enquanto o programa roda. */
  aoEscrever?: (linha: string) => void;
  /** Responde a `perguntar` na hora. Nulo quando não há mais respostas. */
  perguntar?: (texto: string) => string | null;
  /** Respostas já conhecidas, na ordem. Quando acabam, a execução para com `PerguntaPendente`. */
  respostas?: (string | null)[];
}

/** O programa parou em um `perguntar` ainda sem resposta. */
export class PerguntaPendente extends Error {
  constructor(public readonly texto: string) { super(texto); }
}

/** Um instante da execução, como o depurador mostra. */
export interface Passo {
  n: number;
  linha: number;
  tarefa: string;
  ciclo: number;
  funcao: string;
  vars: Record<string, string>;
  saida: number;
}
export interface EntradaDiario { ciclo: number; fim: 'normal' | 'supernova' | 'sol' | 'escapar'; valores: Record<string, string>; linha: number }
export interface EventoCiclo { passo: number; ciclo: number; linha: number }

interface Quadro { proto: Proto; ip: number; amb: Ambiente; base: number; no?: No }
interface RegistroCiclo { quadro: number; fimVolta: number; saida: number; numero: number; altura: number; fora: Ambiente; passos: number; linha: number; tentativas: number }
/** Um `tentar` em andamento: o estado para onde voltar se algo der errado dentro dele. */
interface Tentativa { quadro: number; captura: number; altura: number; ciclos: number; amb: Ambiente }
interface Iterador { tipo: 'iterador'; itens: Valor[]; i: number }
/** Uma linha de execução: o programa principal ou uma função transmitida. */
interface Tarefa { id: number; nome: string; pilha: (Valor | Iterador)[]; quadros: Quadro[]; ciclos: RegistroCiclo[]; tentativas: Tentativa[]; esperando: string | null; terminada: boolean }
export interface EventoSinal { passo: number; de: string; frequencia: string; valor: string; linha: number }

export class VM {
  private pilha: (Valor | Iterador)[] = [];
  private quadros: Quadro[] = [];
  private ciclos: RegistroCiclo[] = [];
  private tentativas: Tentativa[] = [];
  private tarefas: Tarefa[] = [];
  private tarefa!: Tarefa;
  private canais = new Map<string, Valor[]>();
  private profundidadeNativa = 0;
  private fatia = 0;
  private motivo: 'fim' | 'pausa' | 'bloqueio' = 'fim';
  private globais = new Ambiente();
  private nativas = new Map<string, Nativa>();
  private sortear: () => number;
  private linha = 0;
  private contador = 0;
  private montado = 0;
  private andou = false;
  private criadas = 0;
  private arquivo: string | null = null;
  private respondidas = 0;
  private modulos = new Map<string, { amb: Ambiente; pronto: boolean }>();
  private op: Opcoes & Required<Pick<Opcoes, 'semente' | 'passosPorCiclo' | 'maxCiclos' | 'maxPassos' | 'gravar' | 'maxGravacoes'>>;

  readonly saida: string[] = [];
  readonly passos: Passo[] = [];
  readonly eventos: EventoCiclo[] = [];
  readonly diario: EntradaDiario[] = [];
  readonly sinais: EventoSinal[] = [];
  readonly perfil: Perfilador | null;
  truncado = false;

  constructor(opcoes: Opcoes = {}) {
    this.op = { semente: 22, passosPorCiclo: 220_000, maxCiclos: MAX_CICLOS, maxPassos: 5_000_000, gravar: true, maxGravacoes: 20_000, ...opcoes };
    this.sortear = sorteador(this.op.semente);
    this.perfil = opcoes.perfil ? new Perfilador() : null;
    this.registrarNativas();
  }

  get totalPassos() { return this.contador; }

  executar(principal: Proto) {
    this.tarefas = [];
    this.canais.clear();
    const main = this.novaTarefa('principal', { proto: principal, ip: 0, amb: this.globais, base: 0, no: this.perfil?.raiz });
    let vez = 0;
    while (true) {
      const vivas = this.tarefas.filter((t) => !t.terminada);
      if (main.terminada && vivas.every((t) => t.esperando !== null)) return;
      const prontas = vivas.filter((t) => t.esperando === null);
      if (!prontas.length) {
        this.ativar(main);
        const q = main.quadros[main.quadros.length - 1];
        this.linha = q.proto.codigo[q.ip].linha || this.linha;
        this.arquivo = q.proto.arquivo;
        this.erro(`silêncio no sistema solar: tudo está sintonizado esperando, e ninguém vai emitir. O programa principal espera a frequência "${main.esperando}"`);
      }
      const t = prontas[vez++ % prontas.length];
      this.ativar(t);
      this.fatia = 3;
      this.motivo = 'fim';
      this.rodar(1);
      if (this.motivo !== 'fim') continue;
      t.terminada = true;
      if (t !== main) this.tarefas.splice(this.tarefas.indexOf(t), 1);
    }
  }

  private novaTarefa(nome: string, quadro: Quadro): Tarefa {
    const t: Tarefa = { id: this.criadas++, nome, pilha: [], quadros: [quadro], ciclos: [], tentativas: [], esperando: null, terminada: false };
    this.tarefas.push(t);
    return t;
  }

  private ativar(t: Tarefa) {
    this.tarefa = t;
    this.pilha = t.pilha;
    this.quadros = t.quadros;
    this.ciclos = t.ciclos;
    this.tentativas = t.tentativas;
  }

  private erro(msg: string, fatal = false): never { throw new ErroEspiral('execucao', msg, this.linha, fatal, this.arquivo); }

  private escrever(linha: string) {
    this.saida.push(linha);
    this.op.aoEscrever?.(linha);
  }

  /** Executa até a pilha de quadros ficar menor que `ate` (permite chamadas reentrantes das nativas). */
  private rodar(ate: number): Valor {
    while (true) {
      try { return this.executarQuadros(ate); } catch (e) {
        const erro = e instanceof RangeError ? new ErroEspiral('execucao', 'a memória acabou (recursão profunda demais?)', this.linha, false, this.arquivo) : e;
        if (!this.capturar(erro, ate)) throw erro;
      }
    }
  }

  /**
   * Leva a execução para o `capturar` do `tentar` mais interno. Se ele estiver num quadro abaixo de `ate`,
   * quem trata é o `rodar` de fora, depois que a nativa no meio do caminho for desfeita.
   */
  private capturar(e: unknown, ate: number): boolean {
    const t = this.tentativas[this.tentativas.length - 1];
    if (!t || t.quadro < ate - 1 || !(e instanceof ErroEspiral) || e.fatal) return false;
    this.tentativas.pop();
    this.ciclos.length = t.ciclos;
    this.quadros.length = t.quadro + 1;
    this.pilha.length = t.altura;
    this.pilha.push({ tipo: 'objeto', campos: new Map<string, Valor>([['mensagem', e.mensagemCurta], ['linha', e.linha]]) });
    const q = this.quadros[t.quadro];
    q.amb = t.amb;
    q.ip = t.captura;
    return true;
  }

  private executarQuadros(ate: number): Valor {
    let retorno: Valor = null;
    while (this.quadros.length >= ate) {
      if (ate === 1 && this.profundidadeNativa === 0 && this.fatia <= 0 && this.tarefas.length > 1) { this.motivo = 'pausa'; return null; }
      const q = this.quadros[this.quadros.length - 1];
      const ins: Op = q.proto.codigo[q.ip++];
      this.linha = ins.linha || this.linha;
      this.arquivo = q.proto.arquivo;
      switch (ins.op) {
        case 'LINHA': this.fatia--; this.aoMudarDeLinha(ins.a as number); break;
        case 'CONST': this.pilha.push(q.proto.constantes[ins.a as number]); break;
        case 'DESCARTAR': this.pilha.pop(); break;
        case 'DUPLICAR': this.pilha.push(this.pilha[this.pilha.length - 1]); break;
        case 'DUPLICAR2': { const n = this.pilha.length; this.pilha.push(this.pilha[n - 2], this.pilha[n - 1]); break; }
        case 'CARREGAR': this.pilha.push(this.carregar(ins.a as string, q.amb)); break;
        case 'ATRIBUIR': {
          const v = this.tirar(), nome = ins.a as string;
          (q.amb.procurar(nome) ?? q.amb).vars.set(nome, v);
          break;
        }
        case 'SE_LEMBRADO': if (this.memoria(q).lembrados.has(ins.b as string)) q.ip = ins.a as number; break;
        case 'LEMBRAR': { const m = this.memoria(q), nome = ins.a as string; m.vars.set(nome, this.tirar()); m.lembrados.add(nome); break; }
        case 'PULAR': {
          const volta = (ins.a as number) < q.ip;
          q.ip = ins.a as number;
          if (!volta) break;
          this.perfil?.ir(q.no!, this.arquivo, ins.linha, true);
          if (!this.andou) { this.fatia--; this.contarPasso(); }
          this.andou = false;
          break;
        }
        case 'SE_FALSO': if (!this.decidir(this.tirar())) q.ip = ins.a as number; break;
        case 'SE_FALSO_MANTER': if (!this.decidir(this.topo())) q.ip = ins.a as number; break;
        case 'SE_VERDADEIRO_MANTER': if (this.decidir(this.topo())) q.ip = ins.a as number; break;
        case 'BINARIO': { const d = this.tirar(), e = this.tirar(); this.pilha.push(this.binario(ins.a as string, e, d)); break; }
        case 'NEGAR': this.pilha.push(this.mapearQuantico([this.tirar()], ([v]) => { if (typeof v !== 'number') this.erro(`não dá para negar um valor do tipo ${tipoDe(v)}`); return -v; })); break;
        case 'NAO': this.pilha.push(this.mapearQuantico([this.tirar()], ([v]) => !verdadeiro(v))); break;
        case 'JUNTAR_TEXTO': {
          const partes = this.pilha.splice(this.pilha.length - (ins.a as number)) as Valor[];
          this.pilha.push(this.textoAte(partes.map((v) => this.escrito(v))));
          break;
        }
        case 'LISTA': this.pilha.push(lista(this.pilha.splice(this.pilha.length - (ins.a as number)) as Valor[])); break;
        case 'OBJETO': {
          const n = ins.a as number, itens = this.pilha.splice(this.pilha.length - 2 * n) as Valor[];
          const campos = new Map<string, Valor>();
          for (let i = 0; i < itens.length; i += 2) campos.set(itens[i] as string, itens[i + 1]);
          this.pilha.push({ tipo: 'objeto', campos });
          break;
        }
        case 'CAMPO': this.pilha.push(this.campo(this.tirar(), ins.a as string)); break;
        case 'DEFINIR_CAMPO': {
          const v = this.tirar(), o = this.tirar();
          if (!ehObjeto(o) || o.tipo !== 'objeto') this.erro(`não dá para criar o campo "${ins.a}" em um valor do tipo ${tipoDe(o)}`);
          o.campos.set(ins.a as string, v);
          break;
        }
        case 'INDICE': { const i = this.tirar(), alvo = this.tirar(); this.pilha.push(this.indice(alvo, i)); break; }
        case 'DEFINIR_INDICE': {
          const v = this.tirar(), i = this.tirar(), alvo = this.tirar();
          if (ehObjeto(alvo) && alvo.tipo === 'lista') alvo.itens[this.posicao(alvo, i)] = v;
          else if (ehObjeto(alvo) && alvo.tipo === 'objeto' && typeof i === 'string') alvo.campos.set(i, v);
          else this.erro(`não dá para alterar uma posição de um valor do tipo ${tipoDe(alvo)}`);
          break;
        }
        case 'FUNCAO': this.pilha.push({ tipo: 'funcao', proto: q.proto.protos[ins.a as number], ambiente: q.amb }); break;
        case 'CHAMAR': {
          const n = ins.a as number, args = this.pilha.splice(this.pilha.length - n) as Valor[];
          this.chamar(this.tirar(), args);
          break;
        }
        case 'METODO': {
          const n = ins.b as number, args = this.pilha.splice(this.pilha.length - n) as Valor[];
          this.pilha.push(this.metodo(this.tirar(), ins.a as string, args));
          break;
        }
        case 'RETORNAR': {
          retorno = this.tirar();
          const fim = this.quadros.pop()!;
          this.pilha.length = fim.base;
          while (this.ciclos.length && this.ciclos[this.ciclos.length - 1].quadro >= this.quadros.length) this.ciclos.pop();
          while (this.tentativas.length && this.tentativas[this.tentativas.length - 1].quadro >= this.quadros.length) this.tentativas.pop();
          if (this.perfil) this.voltarAoPerfil();
          if (this.quadros.length >= ate) this.pilha.push(retorno);
          break;
        }
        case 'ITERADOR': {
          const v = this.tirar();
          if (ehQuantico(v)) this.erro('não dá para percorrer um valor quântico sem observá-lo antes');
          let itens: Valor[];
          if (ehObjeto(v) && v.tipo === 'lista') itens = [...v.itens];
          else if (typeof v === 'string') itens = [...v];
          else if (ehObjeto(v) && v.tipo === 'objeto') itens = [...v.campos.keys()];
          else this.erro(`não dá para percorrer um valor do tipo ${tipoDe(v)}`);
          this.pilha.push({ tipo: 'iterador', itens, i: 0 });
          break;
        }
        case 'PROXIMO': {
          const it = this.pilha[this.pilha.length - 1] as Iterador;
          if (it.i >= it.itens.length) { this.pilha.pop(); q.ip = ins.a as number; }
          else { const nome = ins.b as string; (q.amb.procurar(nome) ?? q.amb).vars.set(nome, it.itens[it.i++]); }
          break;
        }
        case 'NO_INTERVALO': {
          const [fim, passo] = (ins.b as string).split('|');
          const i = this.carregar(ins.a as string, q.amb), f = this.carregar(fim, q.amb), p = this.carregar(passo, q.amb);
          if (typeof i !== 'number' || typeof f !== 'number' || typeof p !== 'number') this.erro('o "para ... de ... ate" precisa de números');
          if (p === 0) this.erro('o passo do "para" não pode ser zero');
          this.pilha.push(p > 0 ? i <= f : i >= f);
          break;
        }
        case 'QUANTICO': {
          const v = this.tirar();
          if (ehQuantico(v)) { this.pilha.push(v); break; }
          if (!ehObjeto(v) || v.tipo !== 'lista' || v.itens.length === 0) this.erro('"quantico" precisa de uma lista com as possibilidades, como quantico [1, 2, 3]');
          this.pilha.push(this.superpor(v.itens));
          break;
        }
        case 'OBSERVAR': {
          const v = this.tirar();
          this.pilha.push(ehQuantico(v) ? v.opcoes[Math.floor(this.sortear() * v.opcoes.length)] : v);
          break;
        }
        case 'EMITIR': {
          const valor = this.tirar(), freq = this.frequencia(this.tirar());
          const fila = this.canais.get(freq) ?? [];
          fila.push(valor);
          this.canais.set(freq, fila);
          this.sinais.push({ passo: this.passos.length, de: this.tarefa.nome, frequencia: freq, valor: this.escrito(valor, true), linha: ins.linha });
          for (const t of this.tarefas) if (t.esperando === freq) t.esperando = null;
          break;
        }
        case 'SINTONIZAR': {
          const freq = this.frequencia(this.tirar());
          const fila = this.canais.get(freq);
          if (fila && fila.length) { this.pilha.push(fila.shift()!); break; }
          if (this.profundidadeNativa > 0) this.erro('não dá para sintonizar dentro de mapear, filtrar ou ordenar');
          this.pilha.push(freq);
          q.ip--;
          this.tarefa.esperando = freq;
          this.motivo = 'bloqueio';
          return null;
        }
        case 'TRANSMITIR': {
          const n = ins.a as number, args = this.pilha.splice(this.pilha.length - n) as Valor[];
          const f = this.tirar();
          if (!ehObjeto(f) || f.tipo !== 'funcao') this.erro('"transmitir" precisa de uma função escrita na linguagem');
          if (args.length !== f.proto.params.length) this.erro(`a função ${f.proto.nome} espera ${f.proto.params.length} argumentos, mas recebeu ${args.length}`);
          if (this.tarefas.length >= 200) this.erro('sinais demais transmitidos ao mesmo tempo (limite de 200)');
          const amb = new Ambiente(f.ambiente);
          f.proto.params.forEach((p, i) => amb.vars.set(p, args[i]));
          this.novaTarefa(`${f.proto.nome}#${this.criadas}`, { proto: f.proto, ip: 0, amb, base: 0, no: this.entrar(q, f.proto) });
          break;
        }
        case 'IMPORTAR': {
          const { id, proto } = q.proto.importa!.get(ins.a as string)!;
          if (this.modulos.get(id)?.pronto) { this.pilha.push(null); break; }
          const amb = new Ambiente();
          this.modulos.set(id, { amb, pronto: false });
          this.quadros.push({ proto, ip: 0, amb, base: this.pilha.length, no: this.perfil?.entrar(q.no!, id.split(/[\\/]/).pop()!, 0) });
          break;
        }
        case 'TRAZER': {
          const { id, nomes } = q.proto.importa!.get(ins.a as string)!, m = this.modulos.get(id)!;
          m.pronto = true;
          for (const nome of nomes) q.amb.vars.set(nome, m.amb.vars.get(nome)!);
          break;
        }
        case 'TENTAR':
          this.tentativas.push({ quadro: this.quadros.length - 1, captura: ins.a as number, altura: this.pilha.length, ciclos: this.ciclos.length, amb: q.amb });
          break;
        case 'FIM_TENTAR': this.tentativas.pop(); break;
        case 'CICLO_ENTRAR':
          this.ciclos.push({ quadro: this.quadros.length - 1, fimVolta: ins.a as number, saida: ins.b as number, numero: 0, altura: this.pilha.length, fora: q.amb, passos: 0, linha: ins.linha, tentativas: this.tentativas.length });
          break;
        case 'CICLO_VOLTA': {
          const c = this.cicloAtual();
          if (++c.numero > this.op.maxCiclos) this.erro(`o ciclo passou de ${this.op.maxCiclos} voltas; ele precisa de um "ate" ou de um "escapar"`);
          c.passos = 0;
          q.amb = new Ambiente(c.fora);
          this.eventos.push({ passo: this.passos.length, ciclo: c.numero, linha: ins.linha });
          break;
        }
        case 'CICLO_FIM_VOLTA': this.fecharVolta(this.cicloAtual(), 'normal'); break;
        case 'CICLO_SAIR': this.ciclos.pop(); break;
        case 'SUPERNOVA': this.supernova('supernova'); break;
        case 'ESCAPAR': {
          const c = this.desenrolarAte(this.cicloAtual());
          this.fecharVolta(c, 'escapar');
          this.quadros[c.quadro].ip = c.saida;
          break;
        }
        default: this.erro(`instrução desconhecida ${ins.op}`);
      }
    }
    return retorno;
  }

  /** Valor em texto. Listas e objetos grandes custam caro para montar, então o total montado tem um limite, como os passos. */
  private escrito(v: Valor, dentro = false): string {
    const t = formatar(v, dentro);
    if (ehObjeto(v) && (this.montado += t.length) > MAX_MONTADO) this.erro('o programa montou texto demais; evite passar listas e objetos grandes para texto tantas vezes', true);
    return t;
  }

  private textoAte(partes: string[]): string {
    if (partes.reduce((n, p) => n + p.length, 0) > MAX_TEXTO) this.erro('texto grande demais');
    return partes.join('');
  }

  private somarListas(a: Lista, b: Lista): Lista {
    if (a.itens.length + b.itens.length > MAX_ITENS) this.erro('lista grande demais');
    return lista([...a.itens, ...b.itens]);
  }

  private repetirTexto(t: string, vezes: number): string {
    if (t.length * vezes > MAX_TEXTO) this.erro('texto grande demais');
    return t.repeat(Math.max(0, vezes));
  }

  private tirar(): Valor { return this.pilha.pop() as Valor; }
  private topo(): Valor { return this.pilha[this.pilha.length - 1] as Valor; }

  private carregar(nome: string, amb: Ambiente): Valor {
    const a = amb.procurar(nome);
    if (a) return a.vars.get(nome)!;
    const n = this.nativas.get(nome);
    if (n) return n;
    const visiveis: string[] = [...this.nativas.keys()];
    for (let a: Ambiente | null = amb; a; a = a.pai) visiveis.push(...a.vars.keys());
    this.erro(`a variável "${nome}" não existe aqui${talvez(nome, visiveis)}`);
  }

  private frequencia(v: Valor): string {
    if (typeof v !== 'string' && typeof v !== 'number') this.erro(`uma frequência precisa ser um texto ou um número, não ${tipoDe(v)}`);
    return String(v);
  }

  private decidir(v: Valor): boolean {
    if (ehQuantico(v)) this.erro('um valor quântico não pode decidir um caminho sem ser observado antes (use "observar")');
    return verdadeiro(v);
  }

  /** Conta um passo e diz se o sol explodiu. Laços sem nenhuma linha dentro também passam por aqui. */
  private contarPasso(): boolean {
    if (++this.contador > this.op.maxPassos) this.erro(`o programa passou de ${this.op.maxPassos.toLocaleString('pt-BR')} passos; talvez haja um laço infinito`, true);
    const c = this.ciclos[this.ciclos.length - 1];
    if (c && ++c.passos > this.op.passosPorCiclo) {
      this.escrever(`☀ O sol explodiu no ciclo ${c.numero}: a volta passou de ${this.op.passosPorCiclo.toLocaleString('pt-BR')} passos.`);
      this.supernova('sol');
      return true;
    }
    return false;
  }

  private entrar(de: Quadro, proto: Proto) { return this.perfil?.entrar(de.no!, proto.nome, proto.linha); }
  /** Depois de uma chamada, o tempo volta a ser da linha que chamou. */
  private voltarAoPerfil() {
    const q = this.quadros[this.quadros.length - 1];
    if (q) this.perfil!.ir(q.no!, q.proto.arquivo, q.proto.codigo[q.ip - 1].linha, false);
  }

  private aoMudarDeLinha(linha: number) {
    this.andou = true;
    if (this.perfil) this.perfil.ir(this.quadros[this.quadros.length - 1].no!, this.arquivo, linha, true);
    if (this.contarPasso()) return;
    if (!this.op.gravar || this.arquivo) return;
    if (this.passos.length >= this.op.maxGravacoes) { this.truncado = true; return; }
    const q = this.quadros[this.quadros.length - 1], c = this.ciclos[this.ciclos.length - 1];
    this.passos.push({ n: this.contador, linha, tarefa: this.tarefa.nome, ciclo: c?.numero ?? 0, funcao: q.proto.nome, vars: this.fotografar(q.amb), saida: this.saida.length });
  }

  /** Variáveis visíveis neste ponto, já em texto, para o depurador. */
  private fotografar(amb: Ambiente): Record<string, string> {
    const r: Record<string, string> = {};
    for (let a: Ambiente | null = amb; a; a = a.pai)
      for (const [k, v] of a.vars) {
        if (k.startsWith('$') || k in r) continue;
        if (ehObjeto(v) && (v.tipo === 'funcao' || v.tipo === 'nativa')) continue;
        const t = formatar(v, true, 0, 80);
        r[k] = (a.lembrados.has(k) ? '★ ' : '') + (t.length > 80 ? t.slice(0, 77) + '…' : t);
      }
    return r;
  }

  private cicloAtual(): RegistroCiclo { return this.ciclos[this.ciclos.length - 1]; }

  /** Onde `lembrar` guarda: fora da volta do ciclo atual, se o ciclo estiver neste mesmo quadro. */
  private memoria(q: Quadro): Ambiente {
    const c = this.ciclos[this.ciclos.length - 1];
    return c && c.quadro === this.quadros.length - 1 ? c.fora : q.amb;
  }

  /** Volta ao quadro e à altura da pilha do ciclo, desfazendo chamadas e ciclos internos. */
  private desenrolarAte(c: RegistroCiclo): RegistroCiclo {
    this.ciclos.length = this.ciclos.indexOf(c) + 1;
    this.quadros.length = c.quadro + 1;
    this.pilha.length = c.altura;
    this.tentativas.length = c.tentativas;
    return c;
  }

  private supernova(motivo: 'supernova' | 'sol') {
    const c = this.desenrolarAte(this.cicloAtual());
    this.fecharVolta(c, motivo);
    this.quadros[c.quadro].ip = c.fimVolta + 1;
  }

  private fecharVolta(c: RegistroCiclo, fim: EntradaDiario['fim']) {
    this.quadros[c.quadro].amb = c.fora;
    this.pilha.length = c.altura;
    const valores: Record<string, string> = {};
    for (const nome of c.fora.lembrados) valores[nome] = this.escrito(c.fora.vars.get(nome)!, true);
    this.diario.push({ ciclo: c.numero, fim, valores, linha: this.linha });
  }

  private superpor(opcoes: Valor[]): Valor {
    const unicas: Valor[] = [];
    for (const o of opcoes) for (const x of ehQuantico(o) ? o.opcoes : [o]) if (!unicas.some((u) => iguais(u, x))) unicas.push(x);
    return unicas.length === 1 ? unicas[0] : ({ tipo: 'quantico', opcoes: unicas } as Quantico);
  }

  /** Aplica `f` a todas as combinações quando algum argumento está em superposição. */
  private mapearQuantico(args: Valor[], f: (vs: Valor[]) => Valor): Valor {
    if (!args.some(ehQuantico)) return f(args);
    let combos: Valor[][] = [[]];
    for (const a of args) {
      const ops = ehQuantico(a) ? a.opcoes : [a];
      combos = combos.flatMap((c) => ops.map((o) => [...c, o]));
      if (combos.length > 4096) this.erro('superposição grande demais: observe algum valor antes de continuar');
    }
    return this.superpor(combos.map(f));
  }

  private binario(op: string, e: Valor, d: Valor): Valor {
    return this.mapearQuantico([e, d], ([a, b]) => {
      switch (op) {
        case '==': return iguais(a, b);
        case '!=': return !iguais(a, b);
        case '+':
          if (typeof a === 'number' && typeof b === 'number') return a + b;
          if (typeof a === 'string' || typeof b === 'string') return this.textoAte([this.escrito(a), this.escrito(b)]);
          if (ehObjeto(a) && a.tipo === 'lista' && ehObjeto(b) && b.tipo === 'lista') return this.somarListas(a, b);
          break;
        case '-': case '*': case '/': case '%': case '<': case '>': case '<=': case '>=':
          if (typeof a === 'number' && typeof b === 'number') {
            if ((op === '/' || op === '%') && b === 0) this.erro('divisão por zero');
            return { '-': a - b, '*': a * b, '/': a / b, '%': ((a % b) + b) % b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op];
          }
          if (typeof a === 'string' && typeof b === 'string' && ['<', '>', '<=', '>='].includes(op))
            return { '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op as '<'];
          if (op === '*' && typeof a === 'string' && typeof b === 'number') return this.repetirTexto(a, b);
          break;
      }
      this.erro(`não dá para usar "${op}" com ${tipoDe(a)} e ${tipoDe(b)}`);
    });
  }

  private posicao(l: Lista, i: Valor): number {
    if (typeof i !== 'number' || !Number.isInteger(i)) this.erro(`a posição de uma lista precisa ser um número inteiro, não ${tipoDe(i)}`);
    const p = i < 0 ? l.itens.length + i : i;
    if (p < 0 || p >= l.itens.length) this.erro(`a posição ${i} não existe numa lista com ${l.itens.length} ${l.itens.length === 1 ? 'item' : 'itens'}`);
    return p;
  }

  private indice(alvo: Valor, i: Valor): Valor {
    return this.mapearQuantico([alvo, i], ([a, idx]) => {
      if (ehObjeto(a) && a.tipo === 'lista') return a.itens[this.posicao(a, idx)];
      if (typeof a === 'string') { const l = lista([...a]); return l.itens[this.posicao(l, idx)]; }
      if (ehObjeto(a) && a.tipo === 'objeto' && typeof idx === 'string') return a.campos.get(idx) ?? null;
      this.erro(`não dá para pegar uma posição de um valor do tipo ${tipoDe(a)}`);
    });
  }

  private campo(alvo: Valor, nome: string): Valor {
    return this.mapearQuantico([alvo], ([a]) => {
      if (ehObjeto(a) && a.tipo === 'objeto') {
        if (!a.campos.has(nome)) this.erro(`o objeto não tem o campo "${nome}"${talvez(nome, a.campos.keys())}`);
        return a.campos.get(nome)!;
      }
      if (nome === 'tamanho' && ((ehObjeto(a) && a.tipo === 'lista') || typeof a === 'string')) return typeof a === 'string' ? [...a].length : (a as Lista).itens.length;
      this.erro(`um valor do tipo ${tipoDe(a)} não tem o campo "${nome}"`);
    });
  }

  private chamar(f: Valor, args: Valor[]) {
    if (ehObjeto(f) && f.tipo === 'nativa') { this.pilha.push(f.fn(args, this.linha)); return; }
    if (!ehObjeto(f) || f.tipo !== 'funcao') this.erro(`${ehQuantico(f) ? 'um valor quântico' : `um valor do tipo ${tipoDe(f)}`} não pode ser chamado como função`);
    const fn = f as Funcao;
    if (args.length !== fn.proto.params.length)
      this.erro(`a função ${fn.proto.nome} espera ${fn.proto.params.length} ${fn.proto.params.length === 1 ? 'argumento' : 'argumentos'}, mas recebeu ${args.length}`);
    if (this.quadros.length > 400) this.erro('a pilha de chamadas estourou (recursão sem fim?)');
    const amb = new Ambiente(fn.ambiente);
    fn.proto.params.forEach((p, i) => amb.vars.set(p, args[i]));
    this.quadros.push({ proto: fn.proto, ip: 0, amb, base: this.pilha.length, no: this.entrar(this.quadros[this.quadros.length - 1], fn.proto) });
  }

  /** Chama uma função da linguagem a partir de uma nativa (mapear, filtrar, ordenar...). */
  private chamarAgora(f: Valor, args: Valor[]): Valor {
    if (ehObjeto(f) && f.tipo === 'nativa') return f.fn(args, this.linha);
    const profundidade = this.quadros.length;
    this.chamar(f, args);
    this.profundidadeNativa++;
    try { return this.rodar(profundidade + 1); } finally { this.profundidadeNativa--; }
  }

  private metodo(dono: Valor, nome: string, args: Valor[]): Valor {
    if (ehQuantico(dono)) this.erro(`observe o valor quântico antes de chamar ".${nome}()"`);
    const aridade = (n: number) => { if (args.length !== n) this.erro(`".${nome}()" espera ${n} ${n === 1 ? 'argumento' : 'argumentos'}, mas recebeu ${args.length}`); };
    if (ehObjeto(dono) && dono.tipo === 'objeto') {
      if (!dono.campos.has(nome)) this.erro(`o objeto não tem o campo "${nome}"${talvez(nome, dono.campos.keys())}`);
      return this.chamarAgora(dono.campos.get(nome)!, args);
    }
    if (ehObjeto(dono) && dono.tipo === 'lista') {
      const l = dono;
      switch (nome) {
        case 'adicionar': aridade(1); l.itens.push(args[0]); return l;
        case 'remover': aridade(1); return l.itens.splice(this.posicao(l, args[0]), 1)[0];
        case 'contem': aridade(1); return l.itens.some((x) => iguais(x, args[0]));
        case 'posicao': aridade(1); return l.itens.findIndex((x) => iguais(x, args[0]));
        case 'tamanho': aridade(0); return l.itens.length;
        case 'juntar': return l.itens.map((x) => this.escrito(x)).join(args.length ? this.escrito(args[0]) : ', ');
        case 'inverter': aridade(0); return lista([...l.itens].reverse());
        case 'ordenar':
          return lista([...l.itens].sort((a, b) => {
            if (args.length) return Number(this.chamarAgora(args[0], [a, b]));
            if (typeof a === 'number' && typeof b === 'number') return a - b;
            return this.escrito(a).localeCompare(this.escrito(b), 'pt-BR');
          }));
        case 'mapear': aridade(1); return lista(l.itens.map((x) => this.chamarAgora(args[0], [x])));
        case 'filtrar': aridade(1); return lista(l.itens.filter((x) => this.decidir(this.chamarAgora(args[0], [x]))));
        case 'reduzir': aridade(2); return l.itens.reduce<Valor>((acc, x) => this.chamarAgora(args[0], [acc, x]), args[1]);
        case 'primeiro': aridade(0); if (!l.itens.length) this.erro('a lista está vazia'); return l.itens[0];
        case 'ultimo': aridade(0); if (!l.itens.length) this.erro('a lista está vazia'); return l.itens[l.itens.length - 1];
        case 'fatiar': return lista(l.itens.slice(...this.intervaloFatia(args, l.itens.length)));
        case 'unicos': aridade(0); return lista(l.itens.filter((x, i) => l.itens.findIndex((y) => iguais(x, y)) === i));
        case 'algum': aridade(1); return l.itens.some((x) => this.decidir(this.chamarAgora(args[0], [x])));
        case 'todos': aridade(1); return l.itens.every((x) => this.decidir(this.chamarAgora(args[0], [x])));
        case 'encontrar': aridade(1); return l.itens.find((x) => this.decidir(this.chamarAgora(args[0], [x]))) ?? null;
        case 'contar': aridade(1); return l.itens.filter((x) => iguais(x, args[0])).length;
      }
      this.erro(`uma lista não tem o método ".${nome}()"${talvez(nome, METODOS_LISTA)}`);
    }
    if (typeof dono === 'string') {
      switch (nome) {
        case 'maiusculas': return dono.toLocaleUpperCase('pt-BR');
        case 'minusculas': return dono.toLocaleLowerCase('pt-BR');
        case 'aparar': return dono.trim();
        case 'tamanho': return [...dono].length;
        case 'contem': aridade(1); return dono.includes(this.escrito(args[0]));
        case 'dividir': return lista(dono.split(args.length ? this.escrito(args[0]) : ' '));
        case 'trocar': aridade(2); return dono.split(this.escrito(args[0])).join(this.escrito(args[1]));
        case 'comeca_com': aridade(1); return dono.startsWith(this.escrito(args[0]));
        case 'termina_com': aridade(1); return dono.endsWith(this.escrito(args[0]));
        case 'repetir': {
          aridade(1);
          const n = args[0];
          if (typeof n !== 'number' || n < 0 || !Number.isInteger(n)) this.erro('".repetir()" espera um número inteiro maior ou igual a zero');
          if (dono.length * n > 1_000_000) this.erro('texto grande demais');
          return dono.repeat(n);
        }
        case 'fatiar': { const letras = [...dono]; return letras.slice(...this.intervaloFatia(args, letras.length)).join(''); }
        case 'posicao': { aridade(1); const i = dono.indexOf(this.escrito(args[0])); return i < 0 ? -1 : [...dono.slice(0, i)].length; }
      }
      this.erro(`um texto não tem o método ".${nome}()"${talvez(nome, METODOS_TEXTO)}`);
    }
    this.erro(`um valor do tipo ${tipoDe(dono)} não tem o método ".${nome}()"`);
  }

  /** Início e fim de ".fatiar(inicio, fim)", aceitando posições negativas a partir do fim. */
  private intervaloFatia(args: Valor[], total: number): [number, number] {
    if (args.length < 1 || args.length > 2) this.erro('".fatiar()" espera 1 ou 2 argumentos');
    const pos = (v: Valor) => { if (typeof v !== 'number') this.erro('".fatiar()" espera números'); return v < 0 ? Math.max(0, total + v) : Math.min(v, total); };
    return [pos(args[0]), args.length > 1 ? pos(args[1]) : total];
  }

  private registrarNativas() {
    const def = (nome: string, minimo: number, fn: (args: Valor[]) => Valor) => this.nativas.set(nome, { tipo: 'nativa', nome, fn: (args) => {
      if (args.length < minimo) this.erro(`a função ${nome} espera ${minimo} ${minimo === 1 ? 'argumento' : 'argumentos'}, mas recebeu ${args.length}`);
      return fn(args);
    } });
    const casas = (v: Valor | undefined, padrao: number, menor: number) => {
      if (v == null) return padrao;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < menor || v > 20) this.erro(`as casas decimais precisam ser um número inteiro de ${menor} a 20`);
      return v;
    };
    const num = (v: Valor, f: string) => { if (typeof v !== 'number') this.erro(`${f}() espera um número, não ${tipoDe(v)}`); return v; };
    const nums = (args: Valor[], f: string) => {
      const vs = args.length === 1 && ehObjeto(args[0]) && args[0].tipo === 'lista' ? args[0].itens : args;
      if (!vs.length) this.erro(`${f}() precisa de pelo menos um número`);
      return vs.map((v) => num(v, f));
    };
    def('mostrar', 0, (args) => { this.escrever(args.map((a) => this.escrito(a)).join(' ')); return null; });
    def('perguntar', 0, (args) => {
      const texto = args.map((a) => this.escrito(a)).join(' '), { perguntar, respostas } = this.op;
      if (respostas && this.respondidas >= respostas.length) throw new PerguntaPendente(texto);
      const r = respostas ? respostas[this.respondidas++] : perguntar?.(texto) ?? null;
      if (r === null) this.erro('perguntar() ficou sem resposta');
      if (respostas) this.escrever(texto + (texto && !/\s$/.test(texto) ? ' ' : '') + r);
      return r;
    });
    def('tamanho', 1, ([v]) => {
      if (typeof v === 'string') return [...v].length;
      if (ehObjeto(v) && v.tipo === 'lista') return v.itens.length;
      if (ehObjeto(v) && v.tipo === 'objeto') return v.campos.size;
      if (ehQuantico(v)) return v.opcoes.length;
      this.erro(`tamanho() não funciona com ${tipoDe(v)}`);
    });
    def('texto', 1, ([v]) => this.escrito(v));
    def('inspecionar', 1, ([v]) => this.escrito(v, true));
    def('numero', 1, ([v]) => {
      const n = typeof v === 'number' ? v : Number(String(this.escrito(v)).replace(',', '.'));
      if (Number.isNaN(n)) this.erro(`não dá para converter ${this.escrito(v, true)} em número`);
      return n;
    });
    def('tipo', 1, ([v]) => tipoDe(v));
    def('intervalo', 1, (args) => {
      const [a, b] = args.length === 1 ? [0, num(args[0], 'intervalo')] : [num(args[0], 'intervalo'), num(args[1], 'intervalo')];
      if (b - a > 1_000_000) this.erro('intervalo grande demais');
      return lista(Array.from({ length: Math.max(0, Math.ceil(b - a)) }, (_, i) => a + i));
    });
    def('possibilidades', 1, ([v]) => lista(ehQuantico(v) ? [...v.opcoes] : [v]));
    def('eh_quantico', 1, ([v]) => ehQuantico(v));
    def('arredondar', 1, ([v, c]) => { const f = 10 ** casas(c, 0, -20); return Math.round(num(v, 'arredondar') * f) / f; });
    def('raiz', 1, ([v]) => { const n = num(v, 'raiz'); if (n < 0) this.erro('raiz() de número negativo'); return Math.sqrt(n); });
    def('absoluto', 1, ([v]) => Math.abs(num(v, 'absoluto')));
    def('minimo', 0, (args) => nums(args, 'minimo').reduce((a, b) => Math.min(a, b)));
    def('maximo', 0, (args) => nums(args, 'maximo').reduce((a, b) => Math.max(a, b)));
    def('piso', 1, ([v]) => Math.floor(num(v, 'piso')));
    def('chaves', 1, ([v]) => { if (!ehObjeto(v) || v.tipo !== 'objeto') this.erro('chaves() espera um objeto'); return lista([...v.campos.keys()]); });
    def('aleatorio', 2, ([a, b]) => { const x = num(a, 'aleatorio'), y = num(b, 'aleatorio'); return x + Math.floor(this.sortear() * (y - x + 1)); });
    def('ciclo_atual', 0, () => this.ciclos[this.ciclos.length - 1]?.numero ?? 0);
    def('potencia', 2, ([b, e]) => num(b, 'potencia') ** num(e, 'potencia'));
    def('teto', 1, ([v]) => Math.ceil(num(v, 'teto')));
    def('soma', 0, (args) => nums(args, 'soma').reduce((a, b) => a + b, 0));
    def('media', 0, (args) => { const vs = nums(args, 'media'); return vs.reduce((a, b) => a + b, 0) / vs.length; });
    def('valores', 1, ([v]) => { if (!ehObjeto(v) || v.tipo !== 'objeto') this.erro('valores() espera um objeto'); return lista([...v.campos.values()]); });
    def('tem_campo', 2, ([v, nome]) => { if (!ehObjeto(v) || v.tipo !== 'objeto') this.erro('tem_campo() espera um objeto'); return v.campos.has(this.escrito(nome)); });
    def('formatar_numero', 1, ([v, c]) => formatarNumero(Number(num(v, 'formatar_numero').toFixed(casas(c, 2, 0)))));
  }
}
