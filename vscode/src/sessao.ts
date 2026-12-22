// Sessão de depuração da Espiral, no protocolo de depuração do VS Code (Debug Adapter Protocol).
//
// A Espiral já grava cada passo da execução (linha, ciclo, função e variáveis visíveis) para a
// linha do tempo do playground. O depurador aproveita essa gravação: roda o programa inteiro uma
// vez e depois "reproduz" a execução. Por isso ele também anda para trás no tempo.
//
// Esta classe não depende do VS Code: recebe mensagens do protocolo e devolve mensagens por `enviar`.
import { readFileSync } from 'node:fs';
import { executar, type Passo, type Resultado } from '../../src/index.ts';

type Mensagem = { seq: number; type: string; command?: string; arguments?: any; [k: string]: unknown };

const ID_ESCOPO = 1;

export class SessaoEspiral {
  private seq = 1;
  private caminho = '';
  private resultado: Resultado | null = null;
  private passos: Passo[] = [];
  private pos = -1; // passo atual; passos.length = depois do fim
  private saidaMostrada = 0;
  private pontos = new Set<number>();
  private terminou = false;
  private erroMostrado = false;

  constructor(private enviar: (m: object) => void, private ler: (caminho: string) => string = (c) => readFileSync(c, 'utf8')) {}

  receber(m: Mensagem) {
    const a = m.arguments ?? {};
    switch (m.command) {
      case 'initialize':
        this.responder(m, {
          supportsConfigurationDoneRequest: true,
          supportsStepBack: true,
          supportsRestartRequest: false,
          supportsEvaluateForHovers: true,
        });
        this.evento('initialized');
        return;
      case 'launch': {
        this.caminho = a.programa ?? a.program ?? '';
        let fonte: string;
        try {
          fonte = this.ler(this.caminho);
        } catch {
          this.responder(m, undefined, `não consegui abrir o arquivo "${this.caminho}"`);
          return;
        }
        this.resultado = executar(fonte, { gravar: true, semente: typeof a.semente === 'number' ? a.semente : 22 });
        this.passos = this.resultado.passos;
        this.pararNaEntrada = a.pararNaEntrada !== false;
        if (this.resultado.truncado) this.saida('console', 'A gravação tem um limite de passos: depois dele, o depurador mostra só o fim da execução.\n');
        this.responder(m);
        return;
      }
      case 'setBreakpoints': {
        const linhas: number[] = (a.breakpoints ?? []).map((b: { line: number }) => b.line);
        const comCodigo = new Set(this.passos.map((p) => p.linha));
        this.pontos = new Set(linhas);
        this.responder(m, { breakpoints: linhas.map((l) => ({ verified: comCodigo.size === 0 || comCodigo.has(l), line: l })) });
        return;
      }
      case 'configurationDone':
        this.responder(m);
        if (this.pararNaEntrada && this.passos.length) this.irPara(0, 'entry');
        else this.continuar(1);
        return;
      case 'threads':
        this.responder(m, { threads: [{ id: 1, name: 'programa' }] });
        return;
      case 'stackTrace': {
        const p = this.passos[this.pos];
        const frames = p ? [{
          id: 1,
          name: (p.funcao && p.funcao !== 'principal' ? `${p.funcao}()` : 'programa principal') + (p.ciclo ? ` · volta ${p.ciclo} do ciclo` : ''),
          line: p.linha, column: 1,
          source: { name: this.caminho.split(/[\\/]/).pop(), path: this.caminho },
        }] : [];
        this.responder(m, { stackFrames: frames, totalFrames: frames.length });
        return;
      }
      case 'scopes':
        this.responder(m, { scopes: [{ name: 'Variáveis', variablesReference: ID_ESCOPO, expensive: false }] });
        return;
      case 'variables': {
        const vars = this.passos[this.pos]?.vars ?? {};
        this.responder(m, { variables: Object.entries(vars).map(([nome, valor]) => ({ name: nome, value: valor, variablesReference: 0 })) });
        return;
      }
      case 'evaluate': {
        const v = this.passos[this.pos]?.vars?.[String(a.expression ?? '').trim()];
        if (v === undefined) this.responder(m, undefined, 'só dá para ver o valor de variáveis visíveis neste passo');
        else this.responder(m, { result: v, variablesReference: 0 });
        return;
      }
      case 'continue': this.responder(m, { allThreadsContinued: true }); this.continuar(1); return;
      case 'reverseContinue': this.responder(m); this.continuar(-1); return;
      case 'next': case 'stepIn': case 'stepOut': this.responder(m); this.passo(1); return;
      case 'stepBack': this.responder(m); this.passo(-1); return;
      case 'pause': this.responder(m); return;
      case 'disconnect': case 'terminate': this.responder(m); this.terminou = true; return;
      default:
        this.responder(m, undefined, `pedido não suportado: ${m.command}`);
    }
  }

  private pararNaEntrada = true;

  /** Uma instrução para a frente ou para trás. */
  private passo(direcao: 1 | -1) {
    const i = this.pos + direcao;
    if (i < 0) return this.irPara(0, 'step');
    if (i >= this.passos.length) return this.fim();
    this.irPara(i, 'step');
  }

  /** Corre até o próximo ponto de parada (ou o anterior, para trás). */
  private continuar(direcao: 1 | -1) {
    for (let i = this.pos + direcao; i >= 0 && i < this.passos.length; i += direcao) {
      // Cada passo gravado é o começo de uma instrução, então cada volta de um laço para de novo.
      if (this.pontos.has(this.passos[i].linha)) return this.irPara(i, 'breakpoint');
    }
    if (direcao < 0) return this.irPara(0, 'entry');
    this.fim();
  }

  private irPara(i: number, motivo: string) {
    this.pos = i;
    this.mostrarSaidaAte(this.passos[i].saida);
    this.evento('stopped', { reason: motivo, threadId: 1, allThreadsStopped: true });
  }

  private fim() {
    const r = this.resultado;
    if (!r) return;
    this.mostrarSaidaAte(r.saida.length);
    // Um erro para o depurador na linha dele, como uma exceção; a próxima continuação encerra.
    if (r.erro && !this.erroMostrado) {
      this.erroMostrado = true;
      this.saida('stderr', r.erro.message + '\n');
      const naLinha = this.passos.map((p, i) => [p, i] as const).filter(([p]) => p.linha === r.erro!.linha).pop();
      if (naLinha) {
        this.pos = naLinha[1];
        this.evento('stopped', { reason: 'exception', description: r.erro.message, text: r.erro.message, threadId: 1, allThreadsStopped: true });
        return;
      }
    }
    if (this.terminou) return;
    this.terminou = true;
    this.pos = this.passos.length;
    this.evento('terminated');
    this.evento('exited', { exitCode: r.erro ? 1 : 0 });
  }

  /** Mostra no console as linhas de saída produzidas até o passo atual. Para trás, não apaga nada. */
  private mostrarSaidaAte(n: number) {
    const r = this.resultado;
    if (!r || n <= this.saidaMostrada) return;
    this.saida('stdout', r.saida.slice(this.saidaMostrada, n).join('\n') + '\n');
    this.saidaMostrada = n;
  }

  private saida(categoria: 'stdout' | 'stderr' | 'console', texto: string) {
    this.evento('output', { category: categoria, output: texto });
  }

  private responder(pedido: Mensagem, corpo?: object, erro?: string) {
    this.enviar({
      seq: this.seq++, type: 'response', request_seq: pedido.seq, command: pedido.command, success: !erro,
      ...(erro ? { message: erro, body: { error: { id: 1, format: erro } } } : corpo ? { body: corpo } : {}),
    });
  }

  private evento(nome: string, corpo?: object) {
    this.enviar({ seq: this.seq++, type: 'event', event: nome, ...(corpo ? { body: corpo } : {}) });
  }
}
