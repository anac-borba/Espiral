export type TipoErro = 'sintaxe' | 'execucao';

/** Erro da linguagem, sempre com a linha do código onde aconteceu. */
export class ErroEspiral extends Error {
  constructor(
    public readonly tipo: TipoErro,
    public readonly mensagemCurta: string,
    public readonly linha: number,
  ) {
    super(`${tipo === 'sintaxe' ? 'Erro de sintaxe' : 'Erro'} na linha ${linha}: ${mensagemCurta}`);
    this.name = 'ErroEspiral';
  }
}
