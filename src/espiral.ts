import type { Expr, Instr, Programa } from './ast.ts';

export type TipoNo = 'valor' | 'lembrar' | 'decisao' | 'laco' | 'ciclo' | 'funcao' | 'saida' | 'quantico' | 'fim-de-ciclo' | 'sinal';

export interface No { x: number; y: number; linha: number; tipo: TipoNo; nivel: number }
export interface Desenho { nos: No[]; tracos: { pontos: [number, number][]; nivel: number }[]; limites: [number, number, number, number] }

/** Procura um uso de `quantico`/`observar` numa expressão, para destacar o nó. */
function temQuantico(e: Expr | null | undefined): boolean {
  if (!e) return false;
  switch (e.tipo) {
    case 'quantico': case 'observar': return true;
    case 'binario': case 'curto': return temQuantico(e.esq) || temQuantico(e.dir);
    case 'unario': return temQuantico(e.valor);
    case 'chamada': return temQuantico(e.alvo) || e.args.some(temQuantico);
    case 'lista': return e.itens.some(temQuantico);
    case 'objeto': return e.campos.some((c) => temQuantico(c.valor));
    case 'membro': return temQuantico(e.alvo);
    case 'indice': return temQuantico(e.alvo) || temQuantico(e.indice);
    case 'texto': return e.partes.some((p) => typeof p !== 'string' && temQuantico(p));
    default: return false;
  }
}

function classificar(s: Instr): { tipo: TipoNo; filhos: Instr[][] } {
  switch (s.tipo) {
    case 'se': return { tipo: 'decisao', filhos: [...s.ramos.map((r) => r.corpo), ...(s.senao ? [s.senao] : [])] };
    case 'enquanto': case 'paraEm': case 'paraIntervalo': return { tipo: 'laco', filhos: [s.corpo] };
    case 'ciclo': return { tipo: 'ciclo', filhos: [s.corpo] };
    case 'funcDecl': return { tipo: 'funcao', filhos: [s.funcao.corpo] };
    case 'lembrar': return { tipo: temQuantico(s.valor) ? 'quantico' : 'lembrar', filhos: [] };
    case 'supernova': case 'escapar': return { tipo: 'fim-de-ciclo', filhos: [] };
    case 'retornar': return { tipo: 'saida', filhos: [] };
    case 'emitir': case 'transmitir': return { tipo: 'sinal', filhos: [] };
    case 'atribuir': {
      const f = s.valor.tipo === 'funcao' ? [s.valor.corpo] : [];
      return { tipo: temQuantico(s.valor) ? 'quantico' : s.valor.tipo === 'sintonizar' ? 'sinal' : f.length ? 'funcao' : 'valor', filhos: f };
    }
    case 'expr': {
      const ehMostrar = s.expr.tipo === 'chamada' && s.expr.alvo.tipo === 'nome' && s.expr.alvo.nome === 'mostrar';
      return { tipo: temQuantico(s.expr) ? 'quantico' : ehMostrar ? 'saida' : 'valor', filhos: [] };
    }
    default: return { tipo: 'valor', filhos: [] };
  }
}

/**
 * Desenha o programa como uma espiral de Arquimedes que cresce do centro para fora.
 * Cada instrução é um ponto; cada bloco (se, laço, ciclo, função) abre uma espiral menor
 * a partir do seu ponto, girando no sentido contrário, como uma conversa que se ramifica.
 */
export function desenharEspiral(programa: Programa): Desenho {
  const nos: No[] = [], tracos: Desenho['tracos'] = [];

  function espiral(instrs: Instr[], cx: number, cy: number, giro0: number, nivel: number, sentido: 1 | -1) {
    if (!instrs.length) return;
    const a = nivel === 0 ? 0.25 : 0.22, b = 0.2 * Math.pow(0.78, nivel);
    // Espaçamento por ângulo: a espiral sempre dá algumas voltas, mesmo com poucas instruções.
    const voltas = nivel === 0 ? Math.min(5, 2.2 + 0.08 * instrs.length) : Math.min(2.4, 0.9 + 0.12 * instrs.length);
    const passo = (voltas * 2 * Math.PI) / Math.max(1, instrs.length);
    const pontos: [number, number][] = [];
    let theta = 0;
    const ponto = (t: number): [number, number] => {
      const r = a + b * t, ang = giro0 + sentido * t;
      return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
    };
    pontos.push(ponto(0));
    instrs.forEach((s, i) => {
      const alvo = (i + 0.6) * passo;
      while (theta < alvo) { theta = Math.min(alvo, theta + 0.04); pontos.push(ponto(theta)); }
      const [x, y] = ponto(theta);
      const { tipo, filhos } = classificar(s);
      nos.push({ x, y, linha: s.linha, tipo, nivel });
      filhos.forEach((corpo, k) => {
        // Ramo para fora da espiral, girando no sentido contrário.
        const sai = giro0 + sentido * theta + (k - (filhos.length - 1) / 2) * 0.8;
        const d = 0.75 * Math.pow(0.8, nivel);
        espiral(corpo, x + d * Math.cos(sai), y + d * Math.sin(sai), sai + Math.PI, nivel + 1, (sentido * -1) as 1 | -1);
        tracos.push({ pontos: [[x, y], [x + d * Math.cos(sai) * 0.7, y + d * Math.sin(sai) * 0.7]], nivel: nivel + 1 });
      });
    });
    // Um pouco de cauda depois do último ponto, como nos textos em espiral.
    for (let k = 0; k < 18; k++) { theta += 0.04; pontos.push(ponto(theta)); }
    tracos.push({ pontos, nivel });
  }

  espiral(programa.corpo, 0, 0, -Math.PI / 2, 0, 1);
  const xs = tracos.flatMap((t) => t.pontos.map((p) => p[0])), ys = tracos.flatMap((t) => t.pontos.map((p) => p[1]));
  const limites: Desenho['limites'] = xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [-1, -1, 1, 1];
  return { nos, tracos, limites };
}
