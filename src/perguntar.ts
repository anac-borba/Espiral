import { readSync } from 'node:fs';

/** Escreve a pergunta no terminal e espera uma linha. Devolve nulo quando a entrada acaba. */
export function perguntarNoTerminal(texto: string): string | null {
  process.stdout.write(texto && !/\s$/.test(texto) ? texto + ' ' : texto);
  const bytes: number[] = [], um = Buffer.alloc(1);
  while (true) {
    let lidos = 0;
    try { lidos = readSync(0, um, 0, 1, null); } catch (e) {
      const codigo = (e as NodeJS.ErrnoException).code;
      if (codigo === 'EAGAIN') { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30); continue; }
      if (codigo !== 'EOF') throw e;
    }
    if (!lidos && !bytes.length) return null;
    if (!lidos || um[0] === 10) return Buffer.from(bytes).toString('utf8').replace(/\r$/, '');
    bytes.push(um[0]);
  }
}
