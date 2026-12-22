import { tokenizar, type Token } from './lexico.ts';

const ABRE_BLOCO = new Set(['se', 'enquanto', 'para', 'ciclo']);
const SEM_ESPACO_ANTES = new Set([')', ']', '}', ',', '.', ':']);
const SEM_ESPACO_DEPOIS = new Set(['(', '[', '{', '.']);

/** Separa o comentário do resto da linha, sem confundir um # dentro de um texto. */
function separarComentario(linha: string): [string, string] {
  let emTexto = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '\\' && emTexto) { i++; continue; }
    if (c === '"') emTexto = !emTexto;
    if (c === '#' && !emTexto) return [linha.slice(0, i), linha.slice(i)];
  }
  return [linha, ''];
}

const texto = (t: Token) => (t.tipo === 'texto' ? `"${t.valor}"` : t.bruto ?? t.valor);
const ehValor = (t?: Token) => !!t && (t.tipo === 'nome' || t.tipo === 'numero' || t.tipo === 'texto' || (t.tipo === 'simbolo' && [')', ']', '}'].includes(t.valor)) || (t.tipo === 'palavra' && ['verdadeiro', 'falso', 'nulo'].includes(t.valor)));

/** Reconstrói uma linha de tokens com o espaçamento padrão. */
function juntar(tokens: Token[]): string {
  let out = '';
  tokens.forEach((t, i) => {
    const p = tokens[i - 1], pp = tokens[i - 2];
    let espaco = i > 0;
    if (p) {
      if (t.tipo === 'simbolo' && SEM_ESPACO_ANTES.has(t.valor)) espaco = false;
      if (p.tipo === 'simbolo' && SEM_ESPACO_DEPOIS.has(p.valor)) espaco = false;
      // Chamada e índice: nome( e lista[ sem espaço; func( também.
      if (t.tipo === 'simbolo' && (t.valor === '(' || t.valor === '[') && (ehValor(p) || (p.tipo === 'palavra' && p.valor === 'func'))) espaco = false;
      // Menos unário: -x depois de operador, vírgula, abertura ou palavra-chave.
      if (p.tipo === 'simbolo' && p.valor === '-' && !ehValor(pp) && i >= 1) espaco = false;
      if (t.tipo === 'simbolo' && t.valor === '}' && p.tipo === 'simbolo' && p.valor === '{') espaco = false;
    }
    out += (espaco ? ' ' : '') + texto(t);
  });
  return out;
}

/**
 * Formata um programa: indentação de dois espaços por bloco, espaços em volta dos operadores,
 * comentários preservados e no máximo uma linha em branco seguida. Formatar duas vezes dá o mesmo resultado.
 */
export function formatar(fonte: string): string {
  const linhas = fonte.replace(/\r\n?/g, '\n').split('\n');
  const saida: string[] = [];
  let nivel = 0, colchetes = 0, brancas = 0;
  for (const bruta of linhas) {
    const [codigo, comentario] = separarComentario(bruta);
    const limpo = codigo.trim();
    if (!limpo && !comentario.trim()) { brancas++; continue; }
    let tokens: Token[] | null = null;
    try { tokens = tokenizar(limpo).filter((t) => t.tipo !== 'linha' && t.tipo !== 'fim'); } catch { tokens = null; }

    let recuo = nivel + (colchetes > 0 ? 1 : 0);
    let corpo = limpo;
    if (tokens) {
      const primeiro = tokens[0];
      const fechaAntes = primeiro?.tipo === 'palavra' && (primeiro.valor === 'fim' || primeiro.valor === 'senao');
      const fechaColchete = primeiro?.tipo === 'simbolo' && [')', ']', '}'].includes(primeiro.valor);
      if (fechaAntes) recuo = Math.max(0, nivel - 1);
      if (fechaColchete && colchetes > 0) recuo = nivel;
      let abre = primeiro?.tipo === 'palavra' && ABRE_BLOCO.has(primeiro.valor) ? 1 : 0;
      tokens.forEach((t, i) => {
        // func em forma de bloco (sem =>) abre um bloco que fecha com fim.
        if (t.tipo === 'palavra' && t.valor === 'func' && !tokens!.slice(i).some((x) => x.valor === '=>')) abre++;
      });
      const fecha = tokens.filter((t) => t.tipo === 'palavra' && t.valor === 'fim').length;
      // "senao" fecha e abre ao mesmo tempo: o nível não muda.
      if (!(primeiro?.tipo === 'palavra' && primeiro.valor === 'senao')) nivel = Math.max(0, nivel + abre - fecha);
      for (const t of tokens) {
        if (t.tipo === 'simbolo' && ['(', '[', '{'].includes(t.valor)) colchetes++;
        if (t.tipo === 'simbolo' && [')', ']', '}'].includes(t.valor)) colchetes = Math.max(0, colchetes - 1);
      }
      corpo = juntar(tokens);
    }
    if (brancas && saida.length) saida.push('');
    brancas = 0;
    const com = comentario.trim();
    saida.push('  '.repeat(recuo) + (corpo && com ? `${corpo}  ${com}` : corpo || com));
  }
  return saida.join('\n') + '\n';
}
