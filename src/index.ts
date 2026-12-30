import { Compilador, desmontar, type Proto } from './compilador.ts';
import { ErroEspiral } from './erros.ts';
import { Parser } from './parser.ts';
import { ligar, type Origem } from './modulos.ts';
import type { Perfil } from './perfil.ts';
import { PerguntaPendente, VM, type EntradaDiario, type EventoCiclo, type EventoSinal, type Opcoes, type Passo } from './vm.ts';

export { ErroEspiral, Parser, Compilador, desmontar, VM };
export { emIngles, traduzir, type Idioma } from './ingles.ts';
export { ligar, type Arquivo, type Leitor, type Origem } from './modulos.ts';
export { relatorio, type No, type Perfil } from './perfil.ts';
export type { Passo, EntradaDiario, EventoCiclo, EventoSinal, Opcoes };

export interface Resultado {
  saida: string[];
  erro: ErroEspiral | null;
  passos: Passo[];
  eventos: EventoCiclo[];
  diario: EntradaDiario[];
  sinais: EventoSinal[];
  totalPassos: number;
  truncado: boolean;
  bytecode: string;
  /** Texto do `perguntar` que parou a execução, se as `respostas` acabaram. */
  pergunta: string | null;
  /** Onde o tempo foi gasto, quando `perfil` foi pedido. */
  perfil: Perfil | null;
}

/** Compila e executa um programa, devolvendo a saída e a gravação completa da execução. */
export function executar(fonte: string, opcoes: Opcoes & Origem = {}): Resultado {
  const vm = new VM(opcoes);
  let perfil: Perfil | null = null;
  let erro: ErroEspiral | null = null, proto: Proto | null = null, pergunta: string | null = null;
  const rastro = Error.stackTraceLimit;
  Error.stackTraceLimit = 0;
  try {
    proto = ligar(fonte, opcoes).proto;
    vm.executar(proto);
  } catch (e) {
    if (e instanceof ErroEspiral) erro = e;
    else if (e instanceof PerguntaPendente) pergunta = e.texto;
    else if (e instanceof RangeError) erro = new ErroEspiral('execucao', 'a memória acabou (recursão profunda demais?)', 0);
    else throw e;
  } finally {
    perfil = vm.perfil?.resultado() ?? null;
    Error.stackTraceLimit = rastro;
  }
  return {
    saida: vm.saida, erro, passos: vm.passos, eventos: vm.eventos, diario: vm.diario, sinais: vm.sinais,
    totalPassos: vm.totalPassos, truncado: vm.truncado, bytecode: proto ? desmontar(proto) : '', pergunta, perfil,
  };
}

/**
 * Executa um programa que faz perguntas quando a resposta só chega depois (página, VS Code).
 * A cada resposta, o programa roda de novo do começo com as respostas anteriores: com a mesma semente, tudo se repete igual.
 */
export async function executarPerguntando(
  fonte: string, opcoes: Opcoes & Origem, perguntar: (texto: string, ate: Resultado) => Promise<string | null>,
): Promise<Resultado> {
  const respostas: (string | null)[] = [];
  while (true) {
    const r = executar(fonte, { ...opcoes, respostas });
    if (r.pergunta === null) return r;
    respostas.push(await perguntar(r.pergunta, r));
  }
}

export { compilarWasm, rodarWasm, type Compilacao, type OpcoesWasm, type ResultadoWasm } from './wasm.ts';
import { compilarWasm as _compilarWasm, rodarWasm as _rodarWasm, SolExplodiria, type OpcoesWasm } from './wasm.ts';

/**
 * Compila o programa para WebAssembly e roda. Se o programa usa algo que o
 * WebAssembly ainda não cobre, devolve `compilado: false` e o motivo.
 */
export async function executarWasm(fonte: string, opcoes: OpcoesWasm = {}) {
  const c = _compilarWasm(Parser.analisar(fonte));
  if (!c.ok) return { compilado: false as const, motivo: c.motivo, linha: c.linha };
  let r;
  try { r = await _rodarWasm(c.bytes, opcoes); } catch (e) {
    if (e instanceof SolExplodiria) return { compilado: false as const, motivo: 'o programa passou do limite de passos, e com ciclos quem conta cada um é a máquina virtual', linha: 0 };
    if (e instanceof WebAssembly.CompileError) return { compilado: false as const, motivo: 'listas e objetos no WebAssembly precisam de um navegador mais novo', linha: 0 };
    throw e;
  }
  return { compilado: true as const, bytes: c.bytes.length, ...r };
}
