import type { Proto } from './compilador.ts';

export type Valor =
  | number | string | boolean | null
  | Lista | Objeto | Funcao | Nativa | Quantico;

export interface Lista { tipo: 'lista'; itens: Valor[] }
export interface Objeto { tipo: 'objeto'; campos: Map<string, Valor> }
export interface Funcao { tipo: 'funcao'; proto: Proto; ambiente: Ambiente }
export interface Nativa { tipo: 'nativa'; nome: string; fn: (args: Valor[], linha: number) => Valor }
/** Superposição: várias possibilidades ao mesmo tempo, até alguém observar. */
export interface Quantico { tipo: 'quantico'; opcoes: Valor[] }

/** Tamanhos máximos, iguais na máquina virtual e no WebAssembly, para um programa não derrubar a página. */
export const MAX_ITENS = 10_000_000;
export const MAX_TEXTO = 100_000_000;
/** Total de letras que um programa pode montar a partir de listas e objetos. */
export const MAX_MONTADO = 200_000_000;

/** Voltas que um ciclo pode dar. */
export const MAX_CICLOS = 10_000;

/** Sorteios que se repetem com a mesma semente, iguais na máquina virtual e no WebAssembly. */
export const sorteador = (a: number) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export class Ambiente {
  readonly vars = new Map<string, Valor>();
  /** Nomes guardados com `lembrar`: sobrevivem ao fim de cada ciclo. */
  readonly lembrados = new Set<string>();
  constructor(readonly pai: Ambiente | null = null) {}

  procurar(nome: string): Ambiente | null {
    for (let a: Ambiente | null = this; a; a = a.pai) if (a.vars.has(nome)) return a;
    return null;
  }
}

export const lista = (itens: Valor[]): Lista => ({ tipo: 'lista', itens });
export const ehObjeto = (v: Valor): v is Lista | Objeto | Funcao | Nativa | Quantico => typeof v === 'object' && v !== null;
export const ehQuantico = (v: Valor): v is Quantico => ehObjeto(v) && v.tipo === 'quantico';

export function tipoDe(v: Valor): string {
  if (v === null) return 'nulo';
  if (typeof v === 'number') return 'número';
  if (typeof v === 'string') return 'texto';
  if (typeof v === 'boolean') return 'lógico';
  return { lista: 'lista', objeto: 'objeto', funcao: 'função', nativa: 'função', quantico: 'quântico' }[v.tipo];
}

export function verdadeiro(v: Valor): boolean {
  if (v === null || v === false || v === 0 || v === '') return false;
  if (ehObjeto(v) && v.tipo === 'lista') return v.itens.length > 0;
  return true;
}

export function iguais(a: Valor, b: Valor): boolean {
  if (a === b) return true;
  if (!ehObjeto(a) || !ehObjeto(b) || a.tipo !== b.tipo) return false;
  if (a.tipo === 'lista' && b.tipo === 'lista') return a.itens.length === b.itens.length && a.itens.every((x, i) => iguais(x, b.itens[i]));
  if (a.tipo === 'objeto' && b.tipo === 'objeto') {
    if (a.campos.size !== b.campos.size) return false;
    for (const [k, v] of a.campos) if (!b.campos.has(k) || !iguais(v, b.campos.get(k)!)) return false;
    return true;
  }
  if (a.tipo === 'quantico' && b.tipo === 'quantico') return a.opcoes.length === b.opcoes.length && a.opcoes.every((x) => b.opcoes.some((y) => iguais(x, y)));
  return false;
}

export function formatarNumero(n: number): string {
  if (Number.isInteger(n)) return String(n);
  if (!Number.isFinite(n)) return Number.isNaN(n) ? 'indefinido' : n > 0 ? 'infinito' : '-infinito';
  return String(Number(n.toPrecision(12)));
}

/** Representação em texto. `dentro` = aparece dentro de uma lista ou objeto (textos ganham aspas). O que passar de `limite` caracteres vira "…". */
export function formatar(v: Valor, dentro = false, prof = 0, limite = 10_000_000): string {
  if (v === null) return 'nulo';
  if (typeof v === 'number') return formatarNumero(v);
  if (typeof v === 'boolean') return v ? 'verdadeiro' : 'falso';
  if (typeof v === 'string') return dentro ? JSON.stringify(v.length > limite ? v.slice(0, limite + 1) : v) : v;
  if (prof > 6) return '…';
  const juntar = <T>(itens: Iterable<T>, sep: string, escrever: (item: T, resta: number) => string) => {
    let s = '';
    for (const item of itens) {
      if (s.length >= limite) return `${s}…`;
      s += (s && sep) + escrever(item, limite - s.length);
    }
    return s;
  };
  switch (v.tipo) {
    case 'lista': return `[${juntar(v.itens, ', ', (x, resta) => formatar(x, true, prof + 1, resta))}]`;
    case 'objeto': return `{${juntar(v.campos, ', ', ([k, x], resta) => `${k}: ${formatar(x, true, prof + 1, resta)}`)}}`;
    case 'funcao': return `<função ${v.proto.nome}>`;
    case 'nativa': return `<função ${v.nome}>`;
    case 'quantico': return `⟨${juntar(v.opcoes, ' | ', (x, resta) => formatar(x, true, prof + 1, resta))}⟩`;
  }
}
