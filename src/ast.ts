export type Expr =
  | { tipo: 'numero'; valor: number; linha: number }
  | { tipo: 'texto'; partes: (string | Expr)[]; linha: number }
  | { tipo: 'logico'; valor: boolean; linha: number }
  | { tipo: 'nulo'; linha: number }
  | { tipo: 'nome'; nome: string; linha: number }
  | { tipo: 'lista'; itens: Expr[]; linha: number }
  | { tipo: 'objeto'; campos: { chave: string; valor: Expr }[]; linha: number }
  | { tipo: 'binario'; op: string; esq: Expr; dir: Expr; linha: number }
  | { tipo: 'unario'; op: '-' | 'nao'; valor: Expr; linha: number }
  | { tipo: 'curto'; op: 'e' | 'ou'; esq: Expr; dir: Expr; linha: number }
  | { tipo: 'chamada'; alvo: Expr; args: Expr[]; linha: number }
  | { tipo: 'membro'; alvo: Expr; nome: string; linha: number }
  | { tipo: 'indice'; alvo: Expr; indice: Expr; linha: number }
  | { tipo: 'funcao'; nome: string | null; params: string[]; corpo: Instr[]; linha: number }
  | { tipo: 'quantico'; valor: Expr; linha: number }
  | { tipo: 'observar'; valor: Expr; linha: number }
  | { tipo: 'sintonizar'; frequencia: Expr; linha: number };

export type Instr =
  | { tipo: 'expr'; expr: Expr; linha: number }
  | { tipo: 'atribuir'; alvo: Expr; op: '=' | '+=' | '-=' | '*=' | '/='; valor: Expr; linha: number }
  | { tipo: 'lembrar'; nome: string; valor: Expr; linha: number }
  | { tipo: 'se'; ramos: { cond: Expr; corpo: Instr[]; linha: number }[]; senao: Instr[] | null; linha: number }
  | { tipo: 'enquanto'; cond: Expr; corpo: Instr[]; linha: number }
  | { tipo: 'paraEm'; nome: string; iteravel: Expr; corpo: Instr[]; linha: number }
  | { tipo: 'paraIntervalo'; nome: string; inicio: Expr; fim: Expr; passo: Expr | null; corpo: Instr[]; linha: number }
  | { tipo: 'ciclo'; ate: Expr | null; corpo: Instr[]; linha: number }
  | { tipo: 'importar'; caminho: string; linha: number }
  | { tipo: 'tentar'; corpo: Instr[]; nome: string | null; captura: Instr[]; linha: number }
  | { tipo: 'funcDecl'; funcao: Extract<Expr, { tipo: 'funcao' }>; linha: number }
  | { tipo: 'retornar'; valor: Expr | null; linha: number }
  | { tipo: 'emitir'; frequencia: Expr; valor: Expr; linha: number }
  | { tipo: 'transmitir'; chamada: Extract<Expr, { tipo: 'chamada' }>; linha: number }
  | { tipo: 'parar' | 'continuar' | 'supernova' | 'escapar'; linha: number };

export type Programa = { corpo: Instr[] };
