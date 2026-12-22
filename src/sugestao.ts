// Sugestões para nomes digitados errado: "mostar" -> "mostrar".

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Distância de edição com troca de letras vizinhas (Damerau–Levenshtein restrita). */
export function distancia(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** O candidato mais parecido com o nome, se for parecido o bastante para valer a sugestão. */
export function parecido(nome: string, candidatos: Iterable<string>): string | null {
  const alvo = semAcento(nome), limite = Math.max(1, Math.floor(alvo.length / 3));
  let melhor: string | null = null, menor = Infinity;
  for (const c of candidatos) {
    if (c === nome || c.startsWith('__')) continue;
    const dist = distancia(alvo, semAcento(c));
    if (dist < menor) { menor = dist; melhor = c; }
  }
  return melhor !== null && menor <= limite ? melhor : null;
}

/** Texto pronto para acrescentar ao fim de uma mensagem de erro. */
export function talvez(nome: string, candidatos: Iterable<string>): string {
  const s = parecido(nome, candidatos);
  return s ? `. Você quis dizer "${s}"?` : '';
}
