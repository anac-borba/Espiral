/** Uma função dentro de quem a chamou. A recursão volta para o mesmo nó, então o total nunca conta duas vezes. */
export interface No { nome: string; linha: number; chamadas: number; ms: number; passos: number; pai: No | null; filhos: Map<string, No> }
export interface LinhaMedida { arquivo: string | null; linha: number; vezes: number; ms: number }
export interface FuncaoMedida { nome: string; linha: number; chamadas: number; proprio: number; total: number; passos: number }
export interface Perfil { ms: number; passos: number; linhas: LinhaMedida[]; funcoes: FuncaoMedida[]; arvore: No }

/**
 * Mede onde o tempo vai enquanto a máquina virtual roda. A cada mudança de linha, o tempo desde a anterior
 * fica com a linha e a função que estavam rodando.
 */
export class Perfilador {
  readonly raiz: No = { nome: 'principal', linha: 0, chamadas: 1, ms: 0, passos: 0, pai: null, filhos: new Map() };
  private linhas = new Map<string, LinhaMedida>();
  private no: No = this.raiz;
  private linha: LinhaMedida | null = null;
  private marca: number;

  constructor(private relogio: () => number = () => performance.now()) { this.marca = relogio(); }

  private fechar() {
    const agora = this.relogio(), dt = agora - this.marca;
    this.marca = agora;
    if (!this.linha) return;
    this.linha.ms += dt;
    this.no.ms += dt;
  }

  /** O nó de `nome` chamado a partir de `pai`. */
  entrar(pai: No, nome: string, linha: number): No {
    const chave = `${nome}:${linha}`;
    for (let n: No | null = pai; n; n = n.pai) if (n.nome === nome && n.linha === linha) { n.chamadas++; return n; }
    let filho = pai.filhos.get(chave);
    if (!filho) pai.filhos.set(chave, filho = { nome, linha, chamadas: 0, ms: 0, passos: 0, pai, filhos: new Map() });
    filho.chamadas++;
    return filho;
  }

  /** A execução está agora nesta linha. `nova` conta mais uma passagem por ela; sem isso, é só a volta de uma chamada. */
  ir(no: No, arquivo: string | null, linha: number, nova: boolean) {
    this.fechar();
    const chave = `${arquivo ?? ''}:${linha}`;
    let l = this.linhas.get(chave);
    if (!l) this.linhas.set(chave, l = { arquivo, linha, vezes: 0, ms: 0 });
    if (nova) { l.vezes++; no.passos++; }
    this.linha = l;
    this.no = no;
  }

  resultado(): Perfil {
    this.fechar();
    this.linha = null;
    const funcoes = new Map<string, FuncaoMedida>();
    const somar = (n: No): number => {
      let total = n.ms;
      for (const f of n.filhos.values()) total += somar(f);
      const chave = `${n.nome}:${n.linha}`, m = funcoes.get(chave) ?? { nome: n.nome, linha: n.linha, chamadas: 0, proprio: 0, total: 0, passos: 0 };
      m.chamadas += n.chamadas; m.proprio += n.ms; m.passos += n.passos; m.total += total;
      funcoes.set(chave, m);
      return total;
    };
    const ms = somar(this.raiz);
    const linhas = [...this.linhas.values()];
    return {
      ms, passos: linhas.reduce((s, l) => s + l.vezes, 0), arvore: this.raiz,
      linhas: linhas.sort((a, b) => b.ms - a.ms || b.vezes - a.vezes),
      funcoes: [...funcoes.values()].sort((a, b) => b.proprio - a.proprio || b.passos - a.passos),
    };
  }
}

const ms = (v: number) => (v < 10 ? v.toFixed(2) : v.toFixed(0)).replace('.', ',');
const por = (v: number, t: number) => `${(t ? (100 * v) / t : 0).toFixed(1).replace('.', ',')}%`;

/** O relatório da linha de comando. */
export function relatorio(p: Perfil, codigo: (arquivo: string | null, linha: number) => string, quantas = 10): string {
  const tabela = (cabeca: string[], linhas: string[][]) => {
    const larguras = cabeca.map((c, i) => Math.max(c.length, ...linhas.map((l) => l[i].length)));
    return [cabeca, ...linhas].map((l) => ('  ' + l.map((c, i) => (i === l.length - 1 ? c : c.padStart(larguras[i]))).join('  ')).trimEnd()).join('\n');
  };
  return [
    `${ms(p.ms)} ms, ${p.passos.toLocaleString('pt-BR')} passos`,
    '', 'Funções, pelo tempo gasto nelas mesmas',
    tabela(['próprio', 'com as que chama', 'chamadas', 'função'], p.funcoes.slice(0, quantas).map((f) => [por(f.proprio, p.ms), por(f.total, p.ms), f.chamadas.toLocaleString('pt-BR'), f.linha ? `${f.nome} (linha ${f.linha})` : f.nome])),
    '', 'Linhas mais demoradas',
    tabela(['tempo', 'ms', 'vezes', 'linha', 'código'], p.linhas.slice(0, quantas).map((l) => [por(l.ms, p.ms), ms(l.ms), l.vezes.toLocaleString('pt-BR'), String(l.linha), (l.arquivo ? `${l.arquivo.split(/[\\/]/).pop()}: ` : '') + codigo(l.arquivo, l.linha).trim().slice(0, 70)])),
  ].join('\n');
}
