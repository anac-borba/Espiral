import { cabecalho, traduzir, type Idioma } from './ingles.ts';

export type TipoErro = 'sintaxe' | 'execucao';

/** Erro da linguagem, sempre com a linha do código onde aconteceu. */
export class ErroEspiral extends Error {
  constructor(
    public readonly tipo: TipoErro,
    public readonly mensagemCurta: string,
    public readonly linha: number,
    /** Encerra o programa mesmo dentro de um `tentar`. */
    public readonly fatal = false,
    /** Nome do arquivo importado onde aconteceu; nulo no programa principal. */
    public readonly arquivo: string | null = null,
  ) {
    super(`${tipo === 'sintaxe' ? 'Erro de sintaxe' : 'Erro'} na linha ${linha}${arquivo ? ` de ${arquivo}` : ''}: ${mensagemCurta}`);
    this.name = 'ErroEspiral';
  }

  /** A mensagem completa no idioma pedido. */
  em(idioma: Idioma): string {
    return `${cabecalho(this.tipo, this.linha, idioma, this.arquivo)}: ${traduzir(this.mensagemCurta, idioma)}`;
  }
}
