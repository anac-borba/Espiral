import type { Expr, Instr, Programa } from './ast.ts';

/** Tipos que o WebAssembly conhece. `nada` é o resultado de uma função que não devolve valor. */
export type Tipo =
  | { k: 'num' | 'bool' | 'texto' | 'nada' }
  | { k: 'lista'; item: Tipo }
  | { k: 'objeto'; campos: Map<string, Tipo> }
  | { k: 'var'; achado: Tipo | null };

export type FuncaoExpr = Extract<Expr, { tipo: 'funcao' }>;
type Chamada = Extract<Expr, { tipo: 'chamada' }>;

export class NaoCompilavel extends Error {
  constructor(public motivo: string, public linha: number) { super(motivo); }
}

export const NUM: Tipo = { k: 'num' }, BOOL: Tipo = { k: 'bool' }, TEXTO: Tipo = { k: 'texto' }, NADA: Tipo = { k: 'nada' };
export const listaDe = (item: Tipo): Lista => ({ k: 'lista', item });
export type Lista = Extract<Tipo, { k: 'lista' }>;
export type Objeto = Extract<Tipo, { k: 'objeto' }>;
const nova = (): Tipo => ({ k: 'var', achado: null });

/** O tipo já descoberto por trás de uma variável de tipo. */
export function real(t: Tipo): Tipo {
  while (t.k === 'var' && t.achado) t = t.achado;
  return t;
}
export function nomeDoTipo(t: Tipo): string {
  t = real(t);
  if (t.k === 'objeto') return `objeto {${[...t.campos].map(([c, x]) => `${JSON.stringify(c)}: ${nomeDoTipo(x)}`).join(', ')}}`;
  return t.k === 'lista' ? `lista de ${nomeDoTipo(t.item)}` : { num: 'número', bool: 'lógico', texto: 'texto', nada: 'nada', var: 'desconhecido' }[t.k];
}

/** Nomes que um bloco atribui, sem entrar em outras funções. */
export function nomesAtribuidos(corpo: Instr[], dest: Set<string>) {
  for (const s of corpo) {
    if (s.tipo === 'atribuir' && s.alvo.tipo === 'nome') dest.add(s.alvo.nome);
    if (s.tipo === 'paraIntervalo' || s.tipo === 'paraEm' || s.tipo === 'lembrar') dest.add(s.nome);
    if (s.tipo === 'se') { s.ramos.forEach((r) => nomesAtribuidos(r.corpo, dest)); if (s.senao) nomesAtribuidos(s.senao, dest); }
    if (s.tipo === 'enquanto' || s.tipo === 'paraIntervalo' || s.tipo === 'paraEm' || s.tipo === 'ciclo') nomesAtribuidos(s.corpo, dest);
  }
}

function algumRetornoComValor(corpo: Instr[]): boolean {
  return corpo.some((s) =>
    s.tipo === 'retornar' ? s.valor !== null
      : s.tipo === 'se' ? s.ramos.some((r) => algumRetornoComValor(r.corpo)) || (!!s.senao && algumRetornoComValor(s.senao))
        : (s.tipo === 'enquanto' || s.tipo === 'paraIntervalo' || s.tipo === 'paraEm' || s.tipo === 'ciclo') && algumRetornoComValor(s.corpo));
}

/** O corpo de uma função curta, `func(x) => valor`, que dá para copiar no lugar da chamada. */
export function corpoCurto(f: FuncaoExpr): Expr | null {
  const [s] = f.corpo;
  return f.corpo.length === 1 && s.tipo === 'retornar' ? s.valor : null;
}

/** A chave de `o["nome"]`, quando dá para saber qual é sem rodar o programa. */
export const chaveFixa = (e: Expr): string | null => (e.tipo === 'texto' && e.partes.every((p) => typeof p === 'string') ? e.partes.join('') : null);

export const METODOS_TEXTO: Record<string, { ret: Tipo; args: [number, number] }> = {
  maiusculas: { ret: TEXTO, args: [0, 0] }, minusculas: { ret: TEXTO, args: [0, 0] }, aparar: { ret: TEXTO, args: [0, 0] },
  tamanho: { ret: NUM, args: [0, 0] }, contem: { ret: BOOL, args: [1, 1] }, dividir: { ret: listaDe(TEXTO), args: [0, 1] },
  trocar: { ret: TEXTO, args: [2, 2] }, comeca_com: { ret: BOOL, args: [1, 1] }, termina_com: { ret: BOOL, args: [1, 1] },
  repetir: { ret: TEXTO, args: [1, 1] }, fatiar: { ret: TEXTO, args: [1, 2] }, posicao: { ret: NUM, args: [1, 1] },
};
const SO_DE_LISTA = new Set(['adicionar', 'remover', 'juntar', 'inverter', 'ordenar', 'mapear', 'filtrar', 'reduzir', 'primeiro', 'ultimo', 'unicos', 'algum', 'todos', 'contar']);

/** Uma regra que só se decide quando o tipo de um operando aparece. `forcar` escolhe quando nada mais ajuda, e as marcadas como `ultima` esperam as outras. */
interface Pendencia { tentar: () => boolean; forcar: () => void; ultima: boolean }

/**
 * Descobre o tipo de cada variável, parâmetro e expressão sem anotações no código.
 * Cada nome tem um tipo só no programa inteiro; quando isso não vale, o programa fica na máquina virtual.
 */
export class Inferencia {
  readonly globais = new Map<string, Tipo>();
  readonly locais = new Map<FuncaoExpr, Map<string, Tipo>>();
  readonly retornos = new Map<FuncaoExpr, Tipo>();
  /** `e` e `ou` usados só para decidir um caminho, em que os lados podem ter tipos diferentes. */
  readonly condicoes = new Set<Expr>();
  private tipos = new Map<Expr, Tipo>();
  private pendencias: Pendencia[] = [];
  private escopos: Map<string, Tipo>[] = [this.globais];
  private atual: FuncaoExpr | null = null;

  constructor(private funcoes: Map<string, FuncaoExpr>, programa: Programa) {
    const principal = programa.corpo.filter((s) => s.tipo !== 'funcDecl');
    const nomes = new Set<string>();
    nomesAtribuidos(principal, nomes);
    for (const n of nomes) this.globais.set(n, nova());
    for (const f of funcoes.values()) {
      const locais = new Map<string, Tipo>(f.params.map((p) => [p, nova()])), atribuidos = new Set<string>();
      nomesAtribuidos(f.corpo, atribuidos);
      for (const n of atribuidos) if (!locais.has(n) && !this.globais.has(n)) locais.set(n, nova());
      this.locais.set(f, locais);
      this.retornos.set(f, algumRetornoComValor(f.corpo) ? nova() : NADA);
    }
    this.bloco(principal);
    for (const f of funcoes.values()) {
      this.atual = f;
      this.escopos.push(this.locais.get(f)!);
      this.bloco(f.corpo);
      this.escopos.pop();
    }
    this.atual = null;
    this.resolver();
  }

  /** Tipo final de uma expressão. O que ficou sem pista (uma lista sempre vazia, por exemplo) vira número. */
  de(e: Expr): Tipo { return this.final(this.tipos.get(e)!); }
  final(t: Tipo): Tipo {
    t = real(t);
    if (t.k === 'var') return NUM;
    if (t.k === 'objeto') return { k: 'objeto', campos: new Map([...t.campos].map(([c, x]) => [c, this.final(x)])) };
    return t.k === 'lista' ? listaDe(this.final(t.item)) : t;
  }

  private resolver() {
    while (this.pendencias.length) {
      const antes = this.pendencias.length;
      this.pendencias = this.pendencias.filter((p) => !p.tentar());
      if (this.pendencias.length === antes) this.pendencias.splice(Math.max(0, this.pendencias.findIndex((p) => !p.ultima)), 1)[0].forcar();
    }
  }
  private adiar(tentar: () => boolean, forcar: () => void, ultima = false) { if (!tentar()) this.pendencias.push({ tentar, forcar, ultima }); }

  private unir(a: Tipo, b: Tipo, linha: number): void {
    a = real(a); b = real(b);
    if (a === b) return;
    if (a.k === 'var') { if (this.contem(b, a)) throw new NaoCompilavel('um valor que contém a si mesmo', linha); a.achado = b; return; }
    if (b.k === 'var') return this.unir(b, a, linha);
    if (a.k === 'lista' && b.k === 'lista') return this.unir(a.item, b.item, linha);
    if (a.k === 'objeto' && b.k === 'objeto') {
      if ([...a.campos.keys()].join('\0') !== [...b.campos.keys()].join('\0')) throw new NaoCompilavel('objetos com campos diferentes no mesmo lugar', linha);
      for (const [c, t] of a.campos) this.unir(t, b.campos.get(c)!, linha);
      return;
    }
    if (a.k !== b.k) throw new NaoCompilavel(`tipos misturados: ${nomeDoTipo(a)} e ${nomeDoTipo(b)}`, linha);
  }
  private contem(t: Tipo, v: Tipo): boolean {
    t = real(t);
    return t === v || (t.k === 'lista' ? this.contem(t.item, v) : t.k === 'objeto' && [...t.campos.values()].some((x) => this.contem(x, v)));
  }

  private procurar(n: string, linha: number): Tipo {
    for (let i = this.escopos.length - 1; i >= 0; i--) { const t = this.escopos[i].get(n); if (t) return t; }
    if (this.funcoes.has(n)) throw new NaoCompilavel(`a função "${n}" usada como valor`, linha);
    throw new NaoCompilavel(`"${n}" não foi definido`, linha);
  }

  private bloco(corpo: Instr[]) { for (const s of corpo) this.instrucao(s); }

  private instrucao(s: Instr) {
    switch (s.tipo) {
      case 'expr': this.expr(s.expr); return;
      case 'atribuir': {
        const alvo = this.valor(s.alvo), v = this.valor(s.valor);
        if (s.alvo.tipo === 'indice' && chaveFixa(s.alvo.indice) === null) this.unir(this.tipos.get(s.alvo.alvo)!, listaDe(nova()), s.linha);
        this.unir(alvo, s.op === '=' ? v : this.operacao(s.op[0], alvo, v, s.linha), s.linha);
        return;
      }
      case 'se':
        for (const r of s.ramos) { this.condicao(r.cond); this.bloco(r.corpo); }
        if (s.senao) this.bloco(s.senao);
        return;
      case 'enquanto': this.condicao(s.cond); this.bloco(s.corpo); return;
      case 'paraIntervalo':
        for (const e of [s.inicio, s.fim, s.passo]) if (e) this.unir(this.valor(e), NUM, s.linha);
        this.unir(this.procurar(s.nome, s.linha), NUM, s.linha);
        this.bloco(s.corpo);
        return;
      case 'paraEm':
        this.elemento(this.valor(s.iteravel), this.procurar(s.nome, s.linha), s.linha, true);
        this.bloco(s.corpo);
        return;
      case 'retornar':
        if (!this.atual) throw new NaoCompilavel('"retornar" fora de uma função', s.linha);
        if (s.valor) this.unir(this.retornos.get(this.atual)!, this.valor(s.valor), s.linha);
        else if (this.retornos.get(this.atual) !== NADA) throw new NaoCompilavel('"retornar" às vezes sem valor', s.linha);
        return;
      case 'ciclo': this.bloco(s.corpo); if (s.ate) this.condicao(s.ate); return;
      case 'lembrar': this.unir(this.procurar(s.nome, s.linha), this.valor(s.valor), s.linha); return;
      case 'parar': case 'continuar': case 'supernova': case 'escapar': return;
      case 'funcDecl': throw new NaoCompilavel('função declarada dentro de outra', s.linha);
      default: throw new NaoCompilavel(`"${s.tipo}" ainda não é compilado para WebAssembly`, s.linha);
    }
  }

  private condicao(e: Expr) {
    if (e.tipo === 'curto') { this.condicoes.add(e); this.tipos.set(e, BOOL); this.condicao(e.esq); this.condicao(e.dir); }
    else this.valor(e);
  }

  /** O tipo de um campo. O nome dele já está no código, então um campo que não existe é percebido aqui. */
  private campo(t: Tipo, nome: string, linha: number): Tipo {
    const r = nova();
    this.adiar(() => {
      const o = real(t);
      if (o.k === 'var') return false;
      if (o.k === 'objeto') {
        const c = o.campos.get(nome);
        if (!c) throw new NaoCompilavel(`o campo "${nome}", que o objeto não tem desde o começo`, linha);
        this.unir(r, c, linha);
      } else if (nome === 'tamanho' && (o.k === 'lista' || o.k === 'texto')) this.unir(r, NUM, linha);
      else throw new NaoCompilavel(`o campo "${nome}" de ${nomeDoTipo(o)}`, linha);
      return true;
    }, () => {
      if (nome !== 'tamanho') throw new NaoCompilavel(`não descobri o tipo de quem tem o campo "${nome}"`, linha);
      this.unir(t, listaDe(nova()), linha);
      this.unir(r, NUM, linha);
    }, true);
    return r;
  }

  /** `item` é o que sai de `t` ao percorrer ou indexar: o item de uma lista, uma letra de um texto ou, só ao percorrer, a chave de um objeto. */
  private elemento(t: Tipo, item: Tipo, linha: number, percorrer = false) {
    this.adiar(() => {
      const r = real(t);
      if (r.k === 'var') return false;
      if (r.k === 'texto' || (percorrer && r.k === 'objeto')) this.unir(item, TEXTO, linha);
      else this.unir(r, listaDe(item), linha);
      return true;
    }, () => this.unir(t, listaDe(item), linha));
  }

  private operacao(op: string, a: Tipo, b: Tipo, linha: number): Tipo {
    if (op === '+') {
      const r = nova();
      const decidir = () => {
        const x = real(a), y = real(b);
        if (x.k === 'texto' || y.k === 'texto') { this.unir(r, TEXTO, linha); return true; }
        if (x.k === 'var' || y.k === 'var') return false;
        if (x.k !== 'num' && x.k !== 'lista') throw new NaoCompilavel(`"+" com ${nomeDoTipo(x)}`, linha);
        this.unir(x, y, linha); this.unir(r, x, linha);
        return true;
      };
      this.adiar(decidir, () => { this.unir(a, b, linha); if (real(a).k === 'var') this.unir(a, NUM, linha); decidir(); });
      return r;
    }
    this.unir(b, NUM, linha);
    if (op !== '*') { this.unir(a, NUM, linha); return NUM; }
    this.adiar(() => {
      const x = real(a);
      if (x.k === 'var') return false;
      if (x.k !== 'texto') this.unir(x, NUM, linha);
      return true;
    }, () => this.unir(a, NUM, linha));
    return a;
  }

  /** Uma expressão que precisa ter valor. */
  private valor(e: Expr): Tipo {
    const t = this.expr(e);
    if (real(t).k === 'nada') throw new NaoCompilavel('o resultado de uma função que não retorna valor', e.linha);
    return t;
  }
  private expr(e: Expr): Tipo {
    const t = this.semGuardar(e);
    this.tipos.set(e, t);
    return t;
  }

  private semGuardar(e: Expr): Tipo {
    switch (e.tipo) {
      case 'numero': return NUM;
      case 'logico': return BOOL;
      case 'texto': e.partes.forEach((p) => { if (typeof p !== 'string') this.valor(p); }); return TEXTO;
      case 'nome': return this.procurar(e.nome, e.linha);
      case 'lista': {
        const item = nova();
        for (const i of e.itens) this.unir(item, this.valor(i), i.linha);
        return listaDe(item);
      }
      case 'unario':
        if (e.op === 'nao') { this.condicao(e.valor); return BOOL; }
        this.unir(this.valor(e.valor), NUM, e.linha);
        return NUM;
      case 'curto': { const a = this.valor(e.esq); this.unir(a, this.valor(e.dir), e.linha); return a; }
      case 'binario': {
        const a = this.valor(e.esq), b = this.valor(e.dir);
        if (e.op === '==' || e.op === '!=') {
          this.adiar(() => {
            const x = real(a), y = real(b);
            if (x.k === y.k && (x.k === 'lista' || x.k === 'objeto')) this.unir(x, y, e.linha);
            return x.k !== 'var' && y.k !== 'var';
          }, () => this.unir(a, b, e.linha));
          return BOOL;
        }
        if (['<', '>', '<=', '>='].includes(e.op)) { this.unir(a, b, e.linha); return BOOL; }
        return this.operacao(e.op, a, b, e.linha);
      }
      case 'objeto': {
        const campos = new Map<string, Tipo>();
        for (const { chave, valor } of e.campos) {
          if (campos.has(chave)) throw new NaoCompilavel(`o campo "${chave}" repetido`, e.linha);
          campos.set(chave, this.valor(valor));
        }
        if (!campos.size) throw new NaoCompilavel('um objeto que começa sem campos', e.linha);
        return { k: 'objeto', campos };
      }
      case 'indice': {
        const chave = chaveFixa(e.indice);
        if (chave !== null) {
          const dono = this.valor(e.alvo);
          this.valor(e.indice);
          this.adiar(() => {
            const k = real(dono).k;
            if (k === 'var') return false;
            if (k !== 'objeto') throw new NaoCompilavel(`um texto como posição de ${nomeDoTipo(dono)}`, e.linha);
            return true;
          }, () => {}, true);
          return this.campo(dono, chave, e.linha);
        }
        const t = this.valor(e.alvo), item = nova();
        this.unir(this.valor(e.indice), NUM, e.linha);
        this.elemento(t, item, e.linha);
        return item;
      }
      case 'membro':
        return this.campo(this.valor(e.alvo), e.nome, e.linha);
      case 'chamada': return e.alvo.tipo === 'membro' ? this.metodo(e, e.alvo) : this.chamada(e);
      default: throw new NaoCompilavel(`"${e.tipo}" ainda não é compilado para WebAssembly`, e.linha);
    }
  }

  private aridade(n: string, args: Expr[], min: number, max: number, linha: number) {
    if (args.length < min || args.length > max) throw new NaoCompilavel(`${n}() com ${args.length} argumento(s)`, linha);
  }

  private chamada(e: Chamada): Tipo {
    if (e.alvo.tipo !== 'nome') throw new NaoCompilavel('chamada de um valor que não é o nome de uma função', e.linha);
    const n = e.alvo.nome, f = this.funcoes.get(n);
    if (this.escopos.some((m) => m.has(n))) throw new NaoCompilavel(`"${n}" guarda uma função em uma variável`, e.linha);
    const args = e.args.map((a) => this.valor(a));
    if (f) {
      this.aridade(n, e.args, f.params.length, f.params.length, e.linha);
      args.forEach((t, i) => this.unir(this.locais.get(f)!.get(f.params[i])!, t, e.linha));
      return this.retornos.get(f)!;
    }
    const numeros = (min: number, max = min) => { this.aridade(n, e.args, min, max, e.linha); args.forEach((t) => this.unir(t, NUM, e.linha)); return NUM; };
    switch (n) {
      case 'mostrar': return NADA;
      case 'absoluto': case 'piso': case 'teto': case 'raiz': return numeros(1);
      case 'potencia': case 'aleatorio': return numeros(2);
      case 'ciclo_atual': return numeros(0);
      case 'arredondar': return numeros(1, 2);
      case 'formatar_numero': numeros(1, 2); return TEXTO;
      case 'intervalo': numeros(1, 2); return listaDe(NUM);
      case 'minimo': case 'maximo': case 'soma': case 'media':
        if (args.length !== 1) return numeros(1, Infinity);
        this.adiar(() => {
          const t = real(args[0]);
          if (t.k === 'var') return false;
          this.unir(t, t.k === 'lista' ? listaDe(NUM) : NUM, e.linha);
          return true;
        }, () => this.unir(args[0], listaDe(NUM), e.linha));
        return NUM;
      case 'tamanho': this.aridade(n, e.args, 1, 1, e.linha); this.elemento(args[0], nova(), e.linha, true); return NUM;
      case 'chaves': this.aridade(n, e.args, 1, 1, e.linha); this.doObjeto(n, args[0], e.linha, () => {}); return listaDe(TEXTO);
      case 'valores': {
        const item = nova();
        this.aridade(n, e.args, 1, 1, e.linha);
        this.doObjeto(n, args[0], e.linha, (o) => { for (const t of o.campos.values()) this.unir(item, t, e.linha); });
        return listaDe(item);
      }
      case 'tem_campo':
        this.aridade(n, e.args, 2, 2, e.linha);
        if (chaveFixa(e.args[1]) === null) throw new NaoCompilavel('tem_campo() com um nome que só se sabe rodando', e.linha);
        this.doObjeto(n, args[0], e.linha, () => {});
        return BOOL;
      case 'texto': case 'inspecionar': case 'tipo': this.aridade(n, e.args, 1, 1, e.linha); return TEXTO;
      case 'numero': this.aridade(n, e.args, 1, 1, e.linha); return NUM;
      default: throw new NaoCompilavel(`a função "${n}" não existe no WebAssembly`, e.linha);
    }
  }

  private doObjeto(n: string, t: Tipo, linha: number, usar: (o: Objeto) => void) {
    this.adiar(() => {
      const o = real(t);
      if (o.k === 'var') return false;
      if (o.k !== 'objeto') throw new NaoCompilavel(`${n}() com ${nomeDoTipo(o)}`, linha);
      usar(o);
      return true;
    }, () => { throw new NaoCompilavel(`não descobri o tipo de quem está em ${n}()`, linha); }, true);
  }

  private metodo(e: Chamada, m: Extract<Expr, { tipo: 'membro' }>): Tipo {
    const dono = this.valor(m.alvo), r = nova(), linha = e.linha;
    // As funções passadas a mapear, filtrar... são vistas agora, enquanto os nomes em volta estão à mão.
    const args = e.args.map((a) => (a.tipo === 'funcao' ? this.curta(a) : a.tipo === 'nome' && this.funcoes.has(a.nome) ? this.funcao(a.nome) : this.valor(a)));
    const decidir = () => {
      const t = real(dono);
      if (t.k === 'var') return false;
      if (t.k === 'texto') {
        const d = METODOS_TEXTO[m.nome];
        if (!d) throw new NaoCompilavel(`o método ".${m.nome}()" de texto`, linha);
        this.aridade(`.${m.nome}`, e.args, ...d.args, linha);
        for (const a of args) if ('params' in a) throw new NaoCompilavel('uma função usada como valor', linha);
        if (m.nome === 'repetir' || m.nome === 'fatiar') for (const a of args) this.unir(a as Tipo, NUM, linha);
        this.unir(r, d.ret, linha);
      } else if (t.k === 'lista') this.unir(r, this.metodoDeLista(m.nome, t, t.item, args, e), linha);
      else throw new NaoCompilavel(`o método ".${m.nome}()" de ${nomeDoTipo(t)}`, linha);
      return true;
    };
    this.adiar(decidir, () => {
      if (!SO_DE_LISTA.has(m.nome)) throw new NaoCompilavel(`não descobri o tipo de quem chama ".${m.nome}()"`, linha);
      this.unir(dono, listaDe(nova()), linha);
      decidir();
    });
    return r;
  }

  private curta(f: FuncaoExpr): Assinatura {
    const corpo = corpoCurto(f);
    if (!corpo) throw new NaoCompilavel('função sem nome com mais de uma linha', f.linha);
    const params = f.params.map(() => nova());
    this.escopos.push(new Map(f.params.map((p, i) => [p, params[i]])));
    const ret = this.valor(corpo);
    this.escopos.pop();
    return { params, ret };
  }
  funcao(n: string): Assinatura {
    const f = this.funcoes.get(n)!, locais = this.locais.get(f)!;
    return { params: f.params.map((p) => locais.get(p)!), ret: this.retornos.get(f)! };
  }

  /** A quantidade de comparações muda de uma ordenação para outra, e com ela a sequência dos sorteios. */
  private sorteia(e: Expr, vistas = new Set<string>()): boolean {
    const nomes = [...JSON.stringify(e).matchAll(/"tipo":"nome","nome":"([^"]+)"/g)].map((m) => m[1]);
    return nomes.includes('aleatorio') || nomes.some((n) => {
      const f = this.funcoes.get(n);
      if (!f || vistas.has(n)) return false;
      vistas.add(n);
      return this.sorteia(f, vistas);
    });
  }

  private metodoDeLista(n: string, t: Tipo, item: Tipo, args: (Tipo | Assinatura)[], e: Chamada): Tipo {
    const linha = e.linha;
    const quantos = (min: number, max = min) => this.aridade(`.${n}`, e.args, min, max, linha);
    const tipo = (i: number, esperado?: Tipo): Tipo => {
      const a = args[i];
      if ('params' in a) throw new NaoCompilavel('uma função usada como valor', linha);
      if (esperado) this.unir(a, esperado, linha);
      return a;
    };
    const funcao = (i: number, ...params: Tipo[]): Tipo => {
      const f = args[i];
      if (!('params' in f)) throw new NaoCompilavel(`".${n}()" com uma função guardada em variável`, linha);
      if (f.params.length !== params.length) throw new NaoCompilavel(`".${n}()" com uma função de ${f.params.length} argumento(s)`, linha);
      f.params.forEach((p, k) => this.unir(p, params[k], linha));
      if (real(f.ret).k === 'nada') throw new NaoCompilavel('o resultado de uma função que não retorna valor', linha);
      return f.ret;
    };
    switch (n) {
      case 'adicionar': quantos(1); tipo(0, item); return t;
      case 'remover': quantos(1); tipo(0, NUM); return item;
      case 'contem': quantos(1); tipo(0, item); return BOOL;
      case 'posicao': case 'contar': quantos(1); tipo(0, item); return NUM;
      case 'tamanho': quantos(0); return NUM;
      case 'juntar': quantos(0, 1); if (args.length) tipo(0); return TEXTO;
      case 'inverter': case 'unicos': quantos(0); return t;
      case 'primeiro': case 'ultimo': quantos(0); return item;
      case 'fatiar': quantos(1, 2); args.forEach((_, i) => tipo(i, NUM)); return t;
      case 'ordenar':
        quantos(0, 1);
        if (args.length && this.sorteia(e.args[0])) throw new NaoCompilavel('ordenar() com uma função que sorteia', linha);
        if (args.length) this.unir(funcao(0, item, item), NUM, linha); return t;
      case 'mapear': quantos(1); return listaDe(funcao(0, item));
      case 'filtrar': quantos(1); funcao(0, item); return t;
      case 'algum': case 'todos': quantos(1); funcao(0, item); return BOOL;
      case 'reduzir': { quantos(2); const acc = tipo(1); this.unir(funcao(0, acc, item), acc, linha); return acc; }
      default: throw new NaoCompilavel(`o método ".${n}()" de lista`, linha);
    }
  }
}
interface Assinatura { params: Tipo[]; ret: Tipo }

/**
 * Confere que toda variável já foi criada quando é usada. Na máquina virtual, usar antes é um erro;
 * aqui não há como perceber isso rodando, então um programa em que não dá para ter certeza fica nela.
 */
export function conferirCriacao(programa: Programa, funcoes: Map<string, FuncaoExpr>, globais: Set<string>) {
  /** Variáveis globais e funções de que cada função precisa, direta ou indiretamente. */
  const precisa = new Map<string, Set<string>>();
  type Usar = (nome: string, linha: number) => void;
  /** Variáveis que só existem dentro da volta de um ciclo do programa principal. Nenhuma função as enxerga. */
  const deUmaVolta = new Map<string, number>();

  const expr = (e: Expr, usar: Usar): void => {
    switch (e.tipo) {
      case 'nome': return usar(e.nome, e.linha);
      case 'texto': return e.partes.forEach((p) => { if (typeof p !== 'string') expr(p, usar); });
      case 'lista': return e.itens.forEach((i) => expr(i, usar));
      case 'objeto': return e.campos.forEach((c) => expr(c.valor, usar));
      case 'binario': case 'curto': expr(e.esq, usar); return expr(e.dir, usar);
      case 'unario': return expr(e.valor, usar);
      case 'chamada': expr(e.alvo, usar); return e.args.forEach((a) => expr(a, usar));
      case 'membro': return expr(e.alvo, usar);
      case 'indice': expr(e.alvo, usar); return expr(e.indice, usar);
      case 'funcao': { const c = corpoCurto(e); if (c) expr(c, (n, l) => { if (!e.params.includes(n)) usar(n, l); }); return; }
    }
  };

  /** Nomes que o ciclo com certeza já guardou com `lembrar` quando termina: os do começo do corpo, antes de qualquer desvio. */
  const lembradosNoComeco = (corpo: Instr[]): string[] => {
    const fim = corpo.findIndex((s) => s.tipo !== 'lembrar' && s.tipo !== 'expr' && s.tipo !== 'atribuir');
    return corpo.slice(0, fim < 0 ? undefined : fim).flatMap((s) => (s.tipo === 'lembrar' ? [s.nome] : []));
  };
  let ciclosAbertos = 0, dentroDeFuncao = true;

  /** Percorre um bloco e devolve o que com certeza foi criado no fim dele, ou nulo se o fim não é alcançado. */
  const bloco = (corpo: Instr[], antes: Set<string>, usar: (criados: Set<string>) => Usar): Set<string> | null => {
    let criados: Set<string> | null = new Set(antes);
    for (const s of corpo) {
      if (!criados) return null;
      const u: Usar = usar(criados);
      switch (s.tipo) {
        case 'expr': expr(s.expr, u); break;
        case 'atribuir':
          if (s.alvo.tipo !== 'nome' || s.op !== '=') expr(s.alvo, u);
          expr(s.valor, u);
          if (s.alvo.tipo === 'nome') criados.add(s.alvo.nome);
          break;
        case 'se': {
          const fins: (Set<string> | null)[] = [];
          for (const r of s.ramos) { expr(r.cond, u); fins.push(bloco(r.corpo, criados, usar)); }
          fins.push(s.senao ? bloco(s.senao, criados, usar) : criados);
          const vivos = fins.filter((f): f is Set<string> => f !== null);
          criados = vivos.length ? new Set([...vivos[0]].filter((n) => vivos.every((v) => v.has(n)))) : null;
          break;
        }
        case 'enquanto': expr(s.cond, u); bloco(s.corpo, criados, usar); break;
        case 'paraIntervalo':
          expr(s.inicio, u); criados.add(s.nome);
          expr(s.fim, u); if (s.passo) expr(s.passo, u);
          bloco(s.corpo, criados, usar);
          break;
        case 'paraEm': expr(s.iteravel, u); bloco(s.corpo, new Set([...criados, s.nome]), usar); break;
        case 'ciclo': {
          const guardados = new Set<string>(), feitos = new Set<string>();
          const olhar = (c: Instr[]) => {
            for (const i of c) {
              if (i.tipo === 'lembrar') {
                if (feitos.has(i.nome) && !guardados.has(i.nome) && !criados!.has(i.nome)) throw new NaoCompilavel(`"${i.nome}" criado na volta antes do "lembrar"`, i.linha);
                guardados.add(i.nome);
              } else {
                const nomes = new Set<string>();
                nomesAtribuidos([{ ...i, ...('corpo' in i && { corpo: [] }), ...(i.tipo === 'se' && { ramos: [], senao: null }) } as Instr], nomes);
                nomes.forEach((n) => feitos.add(n));
                if ('corpo' in i) olhar(i.corpo);
                if (i.tipo === 'se') { i.ramos.forEach((r) => olhar(r.corpo)); if (i.senao) olhar(i.senao); }
              }
            }
          };
          olhar(s.corpo);
          for (const n of feitos) if (!guardados.has(n) && !criados.has(n)) deUmaVolta.set(n, s.linha);
          ciclosAbertos++;
          bloco(s.corpo, criados, usar);
          ciclosAbertos--;
          for (const n of lembradosNoComeco(s.corpo)) criados.add(n);
          if (s.ate) expr(s.ate, usar(criados));
          break;
        }
        case 'lembrar':
          if (ciclosAbertos > 1) throw new NaoCompilavel('"lembrar" em um ciclo dentro de outro', s.linha);
          if (dentroDeFuncao && globais.has(s.nome)) throw new NaoCompilavel(`"lembrar ${s.nome}" com o nome de uma variável de fora da função`, s.linha);
          expr(s.valor, u);
          criados.add(s.nome);
          break;
        case 'funcDecl': criados.add(s.funcao.nome!); break;
        case 'retornar': if (s.valor) expr(s.valor, u); criados = null; break;
        case 'parar': case 'continuar': case 'supernova': case 'escapar': criados = null; break;
      }
    }
    return criados;
  };
  const incerto = (n: string, linha: number): never => { throw new NaoCompilavel(`"${n}" pode ser usado antes de ser criado`, linha); };

  for (const [nome, f] of funcoes) {
    const usados = new Set<string>(), escritos = new Set<string>();
    precisa.set(nome, usados);
    nomesAtribuidos(f.corpo, escritos);
    for (const n of escritos) if (globais.has(n) && !f.params.includes(n)) usados.add(n);
    bloco(f.corpo, new Set(f.params), (criados) => (n, linha) => {
      if (criados.has(n)) return;
      if (globais.has(n) || funcoes.has(n)) usados.add(n);
      else if (escritos.has(n)) incerto(n, linha);
    });
  }
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const s of precisa.values()) for (const n of [...s]) for (const x of precisa.get(n) ?? []) if (!s.has(x)) { s.add(x); mudou = true; }
  }
  deUmaVolta.clear();
  dentroDeFuncao = false;
  bloco(programa.corpo, new Set(), (criados) => (n, linha) => {
    if (!globais.has(n) && !funcoes.has(n)) return;
    if (!criados.has(n)) incerto(n, linha);
    for (const x of precisa.get(n) ?? []) if (!criados.has(x)) incerto(x, linha);
  });
  for (const usados of precisa.values()) for (const n of usados) if (deUmaVolta.has(n)) throw new NaoCompilavel(`"${n}" existe só dentro do ciclo, mas uma função usa esse nome`, deUmaVolta.get(n)!);
}
