import { readFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import type { Leitor } from './modulos.ts';

const ler = (caminho: string) => readFileSync(caminho, 'utf8');

/** Lê arquivos importados do disco, a partir da pasta de quem importa. `principal` é o caminho completo do programa. */
export function leitorDeDisco(principal: string, abrir: (caminho: string) => string = ler): Leitor {
  const raiz = dirname(principal);
  return (caminho, de) => {
    const id = resolve(dirname(de || principal), caminho);
    try { return { id, nome: relative(raiz, id).replace(/\\/g, '/') || basename(id), fonte: abrir(id) }; } catch { return null; }
  };
}
