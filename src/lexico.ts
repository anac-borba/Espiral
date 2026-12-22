import { ErroEspiral } from './erros.ts';

export type TipoToken = 'numero' | 'texto' | 'nome' | 'palavra' | 'simbolo' | 'linha' | 'fim';

export interface Token {
  tipo: TipoToken;
  valor: string;
  linha: number;
  /** Texto como foi escrito (com acento, se tiver). */
  bruto?: string;
  /** Coluna inicial (0 = começo da linha), usada pelo editor. */
  coluna?: number;
}

// Palavras reservadas. Formas com acento são aceitas e convertidas para a forma sem acento.
export const PALAVRAS = new Set([
  'se', 'senao', 'fim', 'enquanto', 'para', 'em', 'de', 'ate', 'passo', 'func', 'retornar',
  'parar', 'continuar', 'ciclo', 'supernova', 'escapar', 'lembrar', 'quantico', 'observar',
  'e', 'ou', 'nao', 'verdadeiro', 'falso', 'nulo', 'emitir', 'sintonizar', 'transmitir',
]);
const ACENTOS: Record<string, string> = { 'senão': 'senao', 'até': 'ate', 'não': 'nao', 'quântico': 'quantico' };

const SIMBOLOS = ['==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '=>', '+', '-', '*', '/', '%', '<', '>', '=', '(', ')', '[', ']', '{', '}', ',', '.', ':'];

const ehLetra = (c: string) => /[\p{L}_]/u.test(c);
const ehDigito = (c: string) => c >= '0' && c <= '9';

/**
 * Divide o código em tokens. Quebras de linha encerram instruções, exceto dentro de
 * parênteses, colchetes e chaves, onde uma expressão pode continuar na linha seguinte.
 */
export function tokenizar(fonte: string): Token[] {
  const tokens: Token[] = [];
  let i = 0, linha = 1, aninhamento = 0, inicioLinha = 0, inicioToken = 0;
  const empurrar = (tipo: TipoToken, valor: string, l = linha, bruto?: string) =>
    tokens.push({ tipo, valor, linha: l, bruto: bruto ?? valor, coluna: inicioToken - inicioLinha });

  while (i < fonte.length) {
    const c = fonte[i];
    inicioToken = i;
    if (c === '\n') {
      if (aninhamento === 0 && tokens.length && tokens[tokens.length - 1].tipo !== 'linha') empurrar('linha', '\n');
      linha++; i++; inicioLinha = i; continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '#') { while (i < fonte.length && fonte[i] !== '\n') i++; continue; }

    if (ehDigito(c)) {
      let j = i;
      while (j < fonte.length && ehDigito(fonte[j])) j++;
      if (fonte[j] === '.' && ehDigito(fonte[j + 1] ?? '')) { j++; while (j < fonte.length && ehDigito(fonte[j])) j++; }
      empurrar('numero', fonte.slice(i, j)); i = j; continue;
    }

    if (ehLetra(c)) {
      let j = i;
      while (j < fonte.length && (ehLetra(fonte[j]) || ehDigito(fonte[j]))) j++;
      const bruto = fonte.slice(i, j), palavra = ACENTOS[bruto] ?? bruto;
      empurrar(PALAVRAS.has(palavra) ? 'palavra' : 'nome', PALAVRAS.has(palavra) ? palavra : bruto, linha, bruto);
      i = j; continue;
    }

    if (c === '"') {
      // Guarda o texto bruto; a interpolação {expr} é analisada depois, pelo parser.
      // Dentro de {...} pode haver outros textos entre aspas, então as chaves são contadas.
      const inicio = linha;
      let j = i + 1, chaves = 0, bruto = '';
      while (true) {
        if (j >= fonte.length) throw new ErroEspiral('sintaxe', 'texto sem as aspas de fechamento', inicio);
        const d = fonte[j];
        if (d === '\n' && chaves === 0) throw new ErroEspiral('sintaxe', 'texto sem as aspas de fechamento', inicio);
        if (d === '\\' && chaves === 0) { bruto += d + (fonte[j + 1] ?? ''); j += 2; continue; }
        if (d === '"' && chaves === 0) break;
        if (d === '"' && chaves > 0) {
          // Texto aninhado dentro da interpolação.
          let k = j + 1;
          while (k < fonte.length && fonte[k] !== '"') { if (fonte[k] === '\\') k++; k++; }
          bruto += fonte.slice(j, k + 1); j = k + 1; continue;
        }
        if (d === '{') chaves++;
        if (d === '}') chaves = Math.max(0, chaves - 1);
        if (d === '\n') { linha++; inicioLinha = j + 1; }
        bruto += d; j++;
      }
      empurrar('texto', bruto, inicio); i = j + 1; continue;
    }

    const s = SIMBOLOS.find((x) => fonte.startsWith(x, i));
    if (!s) throw new ErroEspiral('sintaxe', `caractere inesperado "${c}"`, linha);
    if (s === '(' || s === '[' || s === '{') aninhamento++;
    if (s === ')' || s === ']' || s === '}') aninhamento = Math.max(0, aninhamento - 1);
    empurrar('simbolo', s); i += s.length;
  }
  if (tokens.length && tokens[tokens.length - 1].tipo !== 'linha') empurrar('linha', '\n');
  empurrar('fim', '');
  return tokens;
}
