import type { Expr, Instr, Programa } from './ast.ts';
import { corpoCurto, NaoCompilavel, nomesAtribuidos, type FuncaoExpr } from './wasm-tipos.ts';

/** Uma função guardada como valor. No módulo, ela vira uma função como as outras, que recebe junto o que usa de fora. */
export interface Solta { nome: string; capturas: string[]; proprios: Set<string> }

/** Métodos de lista que recebem uma função. */
export const COM_FUNCAO = new Set(['mapear', 'filtrar', 'reduzir', 'algum', 'todos', 'ordenar']);

/** Uma função curta escrita direto em `mapear`, `filtrar`... é copiada para o lugar, então não precisa virar valor. */
export function embutida(chamada: Extract<Expr, { tipo: 'chamada' }>, i: number): boolean {
  const a = chamada.args[i];
  return i === 0 && a.tipo === 'funcao' && chamada.alvo.tipo === 'membro' && COM_FUNCAO.has(chamada.alvo.nome) && corpoCurto(a) !== null;
}

/** Os blocos de dentro de uma instrução. */
export function blocosDe(s: Instr): Instr[][] {
  switch (s.tipo) {
    case 'se': return [...s.ramos.map((r) => r.corpo), ...(s.senao ? [s.senao] : [])];
    case 'tentar': return [s.corpo, s.captura];
    case 'enquanto': case 'paraIntervalo': case 'paraEm': case 'ciclo': return [s.corpo];
    default: return [];
  }
}

/** Troca `func f() ... fim` dentro de outra função por `f = func() ... fim`, que é o mesmo. */
export function declararComoVariavel(corpo: Instr[], topo = false): Instr[] {
  const deExpr = (e: Expr): Expr => {
    switch (e.tipo) {
      case 'funcao': return { ...e, corpo: declararComoVariavel(e.corpo) };
      case 'texto': return { ...e, partes: e.partes.map((p) => (typeof p === 'string' ? p : deExpr(p))) };
      case 'lista': return { ...e, itens: e.itens.map(deExpr) };
      case 'objeto': return { ...e, campos: e.campos.map((c) => ({ ...c, valor: deExpr(c.valor) })) };
      case 'binario': case 'curto': return { ...e, esq: deExpr(e.esq), dir: deExpr(e.dir) };
      case 'unario': return { ...e, valor: deExpr(e.valor) };
      case 'chamada': return { ...e, alvo: deExpr(e.alvo), args: e.args.map(deExpr) };
      case 'membro': return { ...e, alvo: deExpr(e.alvo) };
      case 'indice': return { ...e, alvo: deExpr(e.alvo), indice: deExpr(e.indice) };
      default: return e;
    }
  };
  return corpo.map((s): Instr => {
    const bloco = (c: Instr[]) => declararComoVariavel(c);
    switch (s.tipo) {
      case 'funcDecl': {
        const funcao = { ...s.funcao, corpo: bloco(s.funcao.corpo) };
        if (topo) return { ...s, funcao };
        return { tipo: 'atribuir', alvo: { tipo: 'nome', nome: funcao.nome!, linha: s.linha }, op: '=', valor: funcao, linha: s.linha };
      }
      case 'expr': return { ...s, expr: deExpr(s.expr) };
      case 'atribuir': return { ...s, alvo: deExpr(s.alvo), valor: deExpr(s.valor) };
      case 'lembrar': return { ...s, valor: deExpr(s.valor) };
      case 'se': return { ...s, ramos: s.ramos.map((r) => ({ ...r, cond: deExpr(r.cond), corpo: bloco(r.corpo) })), senao: s.senao && bloco(s.senao) };
      case 'enquanto': return { ...s, cond: deExpr(s.cond), corpo: bloco(s.corpo) };
      case 'paraEm': return { ...s, iteravel: deExpr(s.iteravel), corpo: bloco(s.corpo) };
      case 'paraIntervalo': return { ...s, inicio: deExpr(s.inicio), fim: deExpr(s.fim), passo: s.passo && deExpr(s.passo), corpo: bloco(s.corpo) };
      case 'ciclo': return { ...s, ate: s.ate && deExpr(s.ate), corpo: bloco(s.corpo) };
      case 'tentar': return { ...s, corpo: bloco(s.corpo), captura: bloco(s.captura) };
      case 'retornar': return { ...s, valor: s.valor && deExpr(s.valor) };
      default: return s;
    }
  });
}

interface Escopo { nomes: Set<string>; dono: FuncaoExpr; curta: boolean }

/**
 * Acha as funções guardadas como valor e o que cada uma usa das funções em volta.
 * `presas` diz, para cada função, quais variáveis dela precisam continuar vivas depois que ela termina.
 */
export function soltar(programa: Programa, funcoes: Map<string, FuncaoExpr>, globais: Set<string>) {
  const soltas = new Map<FuncaoExpr, Solta>(), presas = new Map<FuncaoExpr, Set<string>>();

  const usar = (n: string, escopos: Escopo[]) => {
    const fora: FuncaoExpr[] = [];
    for (let i = escopos.length - 1; i >= 0; i--) {
      const { nomes, dono, curta } = escopos[i];
      if (nomes.has(n)) {
        if (!fora.length) return;
        if (!presas.has(dono)) presas.set(dono, new Set());
        presas.get(dono)!.add(n);
        for (const f of fora) { const s = soltas.get(f)!; if (!s.capturas.includes(n)) s.capturas.push(n); }
        return;
      }
      if (!curta) fora.push(dono);
    }
  };

  const expr = (e: Expr, escopos: Escopo[]): void => {
    switch (e.tipo) {
      case 'nome': return usar(e.nome, escopos);
      case 'texto': return e.partes.forEach((p) => { if (typeof p !== 'string') expr(p, escopos); });
      case 'lista': return e.itens.forEach((i) => expr(i, escopos));
      case 'objeto': return e.campos.forEach((c) => expr(c.valor, escopos));
      case 'binario': case 'curto': expr(e.esq, escopos); return expr(e.dir, escopos);
      case 'unario': return expr(e.valor, escopos);
      case 'membro': return expr(e.alvo, escopos);
      case 'indice': expr(e.alvo, escopos); return expr(e.indice, escopos);
      case 'chamada':
        expr(e.alvo, escopos);
        return e.args.forEach((a, i) => {
          if (embutida(e, i)) expr(corpoCurto(a as FuncaoExpr)!, [...escopos, { nomes: new Set((a as FuncaoExpr).params), dono: a as FuncaoExpr, curta: true }]);
          else expr(a, escopos);
        });
      case 'funcao': {
        const escritos = new Set<string>(), proprios = new Set<string>();
        nomesAtribuidos(e.corpo, escritos);
        for (const n of escritos) if (!e.params.includes(n) && !globais.has(n) && !escopos.some((x) => x.nomes.has(n))) proprios.add(n);
        soltas.set(e, { nome: `${e.nome ?? 'função'} ${soltas.size}`, capturas: [], proprios });
        return bloco(e.corpo, [...escopos, { nomes: new Set([...e.params, ...proprios]), dono: e, curta: false }]);
      }
    }
  };
  const bloco = (corpo: Instr[], escopos: Escopo[]): void => {
    for (const s of corpo) {
      switch (s.tipo) {
        case 'expr': expr(s.expr, escopos); break;
        case 'atribuir': expr(s.alvo, escopos); expr(s.valor, escopos); break;
        case 'lembrar': usar(s.nome, escopos); expr(s.valor, escopos); break;
        case 'se': s.ramos.forEach((r) => expr(r.cond, escopos)); break;
        case 'enquanto': expr(s.cond, escopos); break;
        case 'paraEm': usar(s.nome, escopos); expr(s.iteravel, escopos); break;
        case 'paraIntervalo': usar(s.nome, escopos); expr(s.inicio, escopos); expr(s.fim, escopos); if (s.passo) expr(s.passo, escopos); break;
        case 'ciclo': if (s.ate) expr(s.ate, escopos); break;
        case 'tentar': if (s.nome) usar(s.nome, escopos); break;
        case 'retornar': if (s.valor) expr(s.valor, escopos); break;
      }
      blocosDe(s).forEach((b) => bloco(b, escopos));
    }
  };

  bloco(programa.corpo.filter((s) => s.tipo !== 'funcDecl'), []);
  for (const f of funcoes.values()) {
    const nomes = new Set<string>();
    nomesAtribuidos(f.corpo, nomes);
    for (const n of nomes) if (globais.has(n)) nomes.delete(n);
    for (const p of f.params) nomes.add(p);
    bloco(f.corpo, [{ nomes, dono: f, curta: false }]);
  }

  const emCiclo = (corpo: Instr[], dentro: boolean, achar: (nomes: Set<string>, linha: number) => void) => {
    for (const s of corpo) {
      if (dentro || s.tipo === 'ciclo') { const nomes = new Set<string>(); nomesAtribuidos(s.tipo === 'ciclo' ? s.corpo : [s], nomes); achar(nomes, s.linha); }
      else blocosDe(s).forEach((b) => emCiclo(b, false, achar));
    }
  };
  for (const [dono, nomes] of presas) {
    emCiclo(dono.corpo, false, (feitos, linha) => {
      for (const n of nomes) if (feitos.has(n)) throw new NaoCompilavel(`"${n}" muda dentro de um ciclo e é usada por uma função guardada`, linha);
    });
  }
  return { soltas, presas };
}

