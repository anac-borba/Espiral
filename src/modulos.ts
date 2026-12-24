import type { Instr, Programa } from './ast.ts';
import { Compilador, type Proto } from './compilador.ts';
import { ErroEspiral, type TipoErro } from './erros.ts';
import { Parser } from './parser.ts';

/** Um arquivo encontrado. `id` identifica o arquivo (o caminho completo); `nome` é como ele aparece nas mensagens. */
export interface Arquivo { id: string; nome: string; fonte: string }
/** Procura o arquivo `caminho`, escrito num `importar` do arquivo `de` (vazio quando é o programa principal sem nome). */
export type Leitor = (caminho: string, de: string) => Arquivo | null;
export interface Origem {
  /** Identificador do programa principal, para achar os arquivos vizinhos e detectar importações em círculo. */
  arquivo?: string;
  ler?: Leitor;
}

export interface Modulo { arquivo: Arquivo; programa: Programa; proto: Proto; importados: Map<string, Modulo> }

/** Nomes que um arquivo oferece a quem o importa: o que é criado fora de qualquer bloco. */
export function nomesOferecidos(programa: Programa): string[] {
  const nomes = new Set<string>();
  for (const s of programa.corpo) { const n = nomeCriado(s); if (n) nomes.add(n); }
  return [...nomes];
}

function nomeCriado(s: Instr): string | null {
  if (s.tipo === 'funcDecl') return s.funcao.nome;
  if (s.tipo === 'lembrar') return s.nome;
  return s.tipo === 'atribuir' && s.op === '=' && s.alvo.tipo === 'nome' ? s.alvo.nome : null;
}

/** Compila o programa e todos os arquivos que ele importa, antes de rodar qualquer um. */
export function ligar(fonte: string, origem: Origem = {}): Modulo {
  const prontos = new Map<string, Modulo>();

  function carregar(arquivo: Arquivo, principal: boolean, caminho: Arquivo[]): Modulo {
    const nome = principal ? null : arquivo.nome;
    const erro = (msg: string, linha: number, tipo: TipoErro = 'sintaxe'): never => { throw new ErroEspiral(tipo, msg, linha, false, nome); };
    try {
      const programa = Parser.analisar(arquivo.fonte);
      const importados = new Map<string, Modulo>(), donos = new Map<string, string>(), criados = new Set<string>();
      const funcoes = new Set(programa.corpo.flatMap((s) => (s.tipo === 'funcDecl' ? [s.funcao.nome!] : [])));
      const aqui = [...caminho, arquivo];
      for (const s of programa.corpo) {
        if (s.tipo !== 'importar') { const n = nomeCriado(s); if (n) criados.add(n); continue; }
        const achado = origem.ler?.(s.caminho, arquivo.id) ?? erro(`não encontrei o arquivo "${s.caminho}"`, s.linha, 'execucao');
        const volta = aqui.findIndex((a) => a.id === achado.id);
        if (volta >= 0) erro(`importação em círculo: ${[...aqui.slice(volta), achado].map((a) => a.nome).join(' → ')}`, s.linha);
        const m = prontos.get(achado.id) ?? carregar(achado, false, aqui);
        prontos.set(achado.id, m);
        importados.set(s.caminho, m);
        for (const n of nomesOferecidos(m.programa)) {
          const dono = donos.get(n);
          if (dono !== undefined && dono !== achado.id) erro(`"${n}" vem de dois arquivos importados; mude o nome em um deles`, s.linha);
          if (criados.has(n) || funcoes.has(n)) erro(`"${n}" já é criado neste arquivo e também vem de "${s.caminho}"; mude um dos nomes`, s.linha);
          donos.set(n, achado.id);
        }
      }
      const proto = Compilador.compilar(programa, nome);
      proto.importa = new Map([...importados].map(([c, m]) => [c, { id: m.arquivo.id, proto: m.proto, nomes: nomesOferecidos(m.programa) }]));
      return { arquivo, programa, proto, importados };
    } catch (e) {
      if (nome && e instanceof ErroEspiral && !e.arquivo) throw new ErroEspiral(e.tipo, e.mensagemCurta, e.linha, e.fatal, nome);
      throw e;
    }
  }

  const id = origem.arquivo ?? '';
  return carregar({ id, nome: id.split(/[\\/]/).pop() || 'programa principal', fonte }, true, []);
}
