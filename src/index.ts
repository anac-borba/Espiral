import { Compilador, desmontar, type Proto } from './compilador.ts';
import { ErroEspiral } from './erros.ts';
import { Parser } from './parser.ts';
import { VM, type EntradaDiario, type EventoCiclo, type EventoSinal, type Opcoes, type Passo } from './vm.ts';

export { ErroEspiral, Parser, Compilador, desmontar, VM };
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
}

/** Compila e executa um programa, devolvendo a saída e a gravação completa da execução. */
export function executar(fonte: string, opcoes: Opcoes = {}): Resultado {
  const vm = new VM(opcoes);
  let erro: ErroEspiral | null = null, proto: Proto | null = null;
  try {
    proto = Compilador.compilar(Parser.analisar(fonte));
    vm.executar(proto);
  } catch (e) {
    if (e instanceof ErroEspiral) erro = e;
    else if (e instanceof RangeError) erro = new ErroEspiral('execucao', 'a memória acabou (recursão profunda demais?)', 0);
    else throw e;
  }
  return {
    saida: vm.saida, erro, passos: vm.passos, eventos: vm.eventos, diario: vm.diario, sinais: vm.sinais,
    totalPassos: vm.totalPassos, truncado: vm.truncado, bytecode: proto ? desmontar(proto) : '',
  };
}
