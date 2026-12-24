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
  ) {
    super(`${tipo === 'sintaxe' ? 'Erro de sintaxe' : 'Erro'} na linha ${linha}: ${mensagemCurta}`);
    this.name = 'ErroEspiral';
  }

  /** A mensagem completa no idioma pedido. */
  em(idioma: Idioma): string {
    return `${cabecalho(this.tipo, this.linha, idioma)}: ${traduzir(this.mensagemCurta, idioma)}`;
  }
}
