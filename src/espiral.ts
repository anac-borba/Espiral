import type { Expr, Instr, Programa } from './ast.ts';

export type TipoNo = 'valor' | 'lembrar' | 'decisao' | 'laco' | 'ciclo' | 'funcao' | 'saida' | 'quantico' | 'fim-de-ciclo' | 'sinal';

export interface No { x: number; y: number; linha: number; tipo: TipoNo; nivel: number }
export type Ponto = [number, number];
/** Uma linha do desenho. `no` é a instrução em que ela chega; `solto` marca as pontas sem ligação. */
export interface Traco { de: Ponto; ate: Ponto; no: number; solto: boolean; nivel: number }
export interface Desenho { nos: No[]; tracos: Traco[]; limites: [number, number, number, number]; passo: number }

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
    case 'tentar': return { tipo: 'decisao', filhos: [s.corpo, s.captura] };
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

const GUIA: Ponto[] = [[48, 178], [74, 222], [104, 275], [138, 325], [185, 365], [240, 398], [300, 412], [360, 408], [420, 388], [478, 372], [522, 335], [568, 300], [594, 256], [592, 205], [578, 150], [552, 102], [510, 72], [462, 58], [412, 64], [374, 88], [352, 124], [352, 164], [374, 196], [408, 212], [440, 208], [456, 190]];
const AMOSTRAS = 600;
/** Depois deste número de blocos as espirais menores já não cabem na tela com detalhe, então saem simplificadas. */
const RAMOS_DETALHADOS = 150;

/** Curva-guia com comprimento 1, que sai da origem para a direita e se fecha em espiral. */
const CURVA: Ponto[] = (() => {
  const fina: Ponto[] = [];
  for (let i = 0; i < GUIA.length - 1; i++) {
    const [a, b, c, d] = [GUIA[Math.max(0, i - 1)], GUIA[i], GUIA[i + 1], GUIA[Math.min(GUIA.length - 1, i + 2)]];
    const eixo = (k: 0 | 1, t: number) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let t = 0; t < 1; t += 0.025) fina.push([eixo(0, t), eixo(1, t)]);
  }
  const ac = [0];
  for (let i = 1; i < fina.length; i++) ac.push(ac[i - 1] + Math.hypot(fina[i][0] - fina[i - 1][0], fina[i][1] - fina[i - 1][1]));
  const total = ac[ac.length - 1], giro = -Math.atan2(fina[8][1] - fina[0][1], fina[8][0] - fina[0][0]), saida: Ponto[] = [];
  for (let i = 0, j = 0; i <= AMOSTRAS; i++) {
    const alvo = (total * i) / AMOSTRAS;
    while (j < ac.length - 2 && ac[j + 1] < alvo) j++;
    const f = (alvo - ac[j]) / (ac[j + 1] - ac[j]), x = (fina[j][0] + (fina[j + 1][0] - fina[j][0]) * f - fina[0][0]) / total, y = (fina[j][1] + (fina[j + 1][1] - fina[j][1]) * f - fina[0][1]) / total;
    saida.push([x * Math.cos(giro) - y * Math.sin(giro), x * Math.sin(giro) + y * Math.cos(giro)]);
  }
  return saida;
})();
const GIRO_INICIAL = Math.atan2(GUIA[1][1] - GUIA[0][1], GUIA[1][0] - GUIA[0][0]);

interface Eixo { x: number; y: number; giro: number; lado: 1 | -1; comprimento: number }
function noEixo(e: Eixo, s: number): Ponto {
  const f = Math.min(1, Math.max(0, s / e.comprimento)) * AMOSTRAS, i = Math.min(AMOSTRAS - 1, Math.floor(f)), [a, b] = [CURVA[i], CURVA[i + 1]];
  const x = (a[0] + (b[0] - a[0]) * (f - i)) * e.comprimento, y = (a[1] + (b[1] - a[1]) * (f - i)) * e.comprimento * e.lado;
  return [e.x + x * Math.cos(e.giro) - y * Math.sin(e.giro), e.y + x * Math.sin(e.giro) + y * Math.cos(e.giro)];
}
function direcao(e: Eixo, s: number): number {
  const h = e.comprimento / 300, [a, b] = [noEixo(e, s - h), noEixo(e, s + h)];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

const mais = ([x, y]: Ponto, ang: number, d: number): Ponto => [x + Math.cos(ang) * d, y + Math.sin(ang) * d];
const distancia = (a: Ponto, b: Ponto) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Sorteio com semente: o mesmo programa sempre dá o mesmo desenho, e programas diferentes dão desenhos diferentes. */
function sorteio(semente: number) {
  let s = semente >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { rnd, entre: (a: number, b: number) => a + (b - a) * rnd(), torto: (d: number) => (rnd() + rnd() + rnd() - 1.5) * 2 * d };
}

/** Guarda por onde o desenho já passou, para as linhas e as espirais menores não caírem umas sobre as outras. */
class Ocupado {
  private celulas = new Map<number, Ponto[]>();
  constructor(private lado: number) {}
  private chave(x: number, y: number) { return Math.floor(x / this.lado) * 1048576 + Math.floor(y / this.lado); }
  marcar(p: Ponto) {
    const k = this.chave(p[0], p[1]), c = this.celulas.get(k);
    if (!c) this.celulas.set(k, [p]); else if (c.length < 12) c.push(p);
  }
  perto(p: Ponto, raio: number, fora?: Ponto) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of this.celulas.get(this.chave(p[0] + i * this.lado, p[1] + j * this.lado)) ?? []) if (distancia(p, q) < raio && !(fora && distancia(fora, q) < 1e-9)) return true;
    }
    return false;
  }
}

/**
 * Desenha o programa como uma escrita em espiral: dois fios de linhas curtas e irregulares, com pequenos
 * polígonos e pontas soltas, que se separam e voltam a se cruzar. Cada instrução é um cruzamento; cada bloco
 * (se, laço, ciclo, função) abre uma espiral menor a partir do seu cruzamento, como uma conversa que se ramifica.
 */
export function desenharEspiral(programa: Programa): Desenho {
  const nos: No[] = [], tracos: Traco[] = [];
  let semente = 2166136261;
  const misturar = (v: number) => { semente = Math.imul(semente ^ v, 16777619); };
  const contar = (instrs: Instr[]): void => { for (const s of instrs) { misturar(s.linha * 31 + s.tipo.length); for (const f of classificar(s).filhos) contar(f); } };
  contar(programa.corpo);
  const { rnd, entre, torto } = sorteio(semente);
  const passo = 1 / Math.min(230, 120 + 7 * programa.corpo.length);
  let ramos = 0;
  const linhas = new Ocupado(passo), espacos = new Ocupado(passo * 4);

  function fiar(instrs: Instr[], e: Eixo, u: number, nivel: number) {
    const ligar = (de: Ponto, ate: Ponto, no: number, solto = false) => {
      tracos.push({ de, ate, no, solto, nivel });
      linhas.marcar(ate); linhas.marcar([(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2]);
    };
    const livre = (ps: Ponto[], de: Ponto) => ps.every((p) => !linhas.perto(p, u * 0.6, de));
    const ponta = (p: Ponto, ang: number, no: number) => {
      const q = mais(p, ang, u * entre(0.7, 1.05));
      if (livre([q], p)) ligar(p, q, no, true);
    };
    const poligono = (p: Ponto, ang: number, no: number): Ponto | null => {
      const k = [4, 4, 4, 4, 5, 5, 6][Math.floor(rnd() * 7)], r = (u * entre(0.8, 0.95)) / (2 * Math.sin(Math.PI / k)), c = mais(p, ang, r);
      const vs = Array.from({ length: k }, (_, i): Ponto => (i ? mais(c, ang + Math.PI + (2 * Math.PI * i) / k, r) : p));
      if (!livre(vs.slice(1), p)) return null;
      vs.forEach((v, i) => ligar(v, vs[(i + 1) % k], no));
      if (rnd() < 0.4) { const j = 1 + Math.floor(rnd() * (k - 1)); ponta(vs[j], ang + Math.PI + (2 * Math.PI * j) / k, no); }
      return vs[k > 4 && rnd() < 0.3 ? (k >> 1) + 1 : k >> 1];
    };
    const fio = (a: Ponto, b: Ponto, s0: number, s1: number, desvio: (s: number) => number, lado: number, no: number) => {
      let p = a, s = s0, antes = '';
      for (let volta = 0; volta < 160 && s1 - s > u * 2.2 && distancia(p, b) > u * 2.4; volta++) {
        for (let tentativa = 0; tentativa < 10; tentativa++) {
          const adiante = Math.min(s1, s + u * entre(2, 3)), rumo = direcao(e, adiante) + Math.PI / 2, alvo = mais(noEixo(e, adiante), rumo, desvio(adiante));
          const h = Math.atan2(alvo[1] - p[1], alvo[0] - p[0]), g = tentativa === 9 ? 1 : rnd(), h2 = h + torto(0.6);
          if (g < 0.23 && antes !== 'poligono') {
            const q = poligono(p, h2, no);
            if (!q) continue;
            p = q; antes = 'poligono';
          } else if (g < 0.42 && antes !== 'elo') {
            const q = mais(p, h2, u * entre(1.8, 3.1));
            if (!livre([q], p)) continue;
            ligar(p, q, no); p = q; antes = 'elo';
          } else if (g < 0.66) {
            const v = rnd() < 0.5 ? 1 : -1, q1 = mais(p, h + v * entre(0.7, 1.05), u * 0.95), q2 = mais(q1, h - v * entre(0.05, 0.3), u), q3 = mais(q2, h - v * entre(0.7, 1.05), u * 0.95);
            if (!livre([q1, q2, q3], p)) continue;
            ligar(p, q1, no); ligar(q1, q2, no); ligar(q2, q3, no);
            if (rnd() < 0.55) ponta(rnd() < 0.5 ? q1 : q2, h + v * entre(1.3, 1.9), no);
            p = q3; antes = 'copo';
          } else {
            const q = mais(p, h2, u * entre(0.85, 1.35));
            if (tentativa < 9 && !livre([q], p)) continue;
            ligar(p, q, no); p = q; antes = 'passo';
            if (rnd() < 0.5) ponta(p, direcao(e, s) + (Math.PI / 2) * lado + torto(0.5), no);
          }
          break;
        }
        const d = direcao(e, s), base = noEixo(e, s);
        s += Math.min(u * 4, Math.max(u * 0.4, (p[0] - base[0]) * Math.cos(d) + (p[1] - base[1]) * Math.sin(d)));
      }
      const n = Math.max(1, Math.min(4, Math.round(distancia(p, b) / (u * 1.7))));
      for (let i = 0; i < n; i++) {
        const f = 1 / (n - i), q: Ponto = i === n - 1 ? b : [p[0] + (b[0] - p[0]) * f + torto(u * 0.2), p[1] + (b[1] - p[1]) * f + torto(u * 0.2)];
        ligar(p, q, no); p = q;
      }
    };
    const trecho = (a: Ponto, b: Ponto, s0: number, s1: number, no: number) => {
      const largo = s1 - s0;
      if (largo < u * 5 || rnd() < 0.12) return fio(a, b, s0, s1, () => 0, rnd() < 0.5 ? 1 : -1, no);
      const teto = Math.min(entre(1.3, 2.6) * u * Math.min(1, largo / (u * 9)), e.comprimento * 0.022);
      for (const lado of [1, -1]) {
        const amp = teto * entre(0.8, 1.15), onda = entre(0.08, 0.16) / u, fase = entre(0, 6);
        fio(a, b, s0, s1, (s) => lado * amp * Math.min(1, 1.7 * Math.sin((Math.PI * (s - s0)) / largo)) * (1 + 0.22 * Math.sin(onda * s + fase)), lado, no);
      }
    };

    const inicio = nos.length, onde: Ponto[] = [], lugar = (i: number) => (e.comprimento * (i + 0.55)) / instrs.length;
    const partes = instrs.map(classificar);
    instrs.forEach((s, i) => {
      const s0 = lugar(i), [x, y] = mais(noEixo(e, s0), direcao(e, s0) + Math.PI / 2, torto(u * 0.4));
      onde.push([x, y]);
      nos.push({ x, y, linha: s.linha, tipo: partes[i].tipo, nivel });
    });
    let p = noEixo(e, 0), s = 0;
    if (!nivel) for (const [ang, d] of [[2.5, 4], [-2.35, 2.6]]) {
      const h = direcao(e, 0), q = mais(p, h + ang, u * d), m = mais(q, h + ang + torto(0.8), u);
      ligar(p, q, inicio); ligar(q, m, inicio); ponta(m, h + ang + 1.2, inicio); ponta(m, h + ang - 1, inicio);
    }
    const percorrer = (fim: Ponto, s1: number, no: number) => {
      while (s1 - s > u * 24) {
        const meio = s + u * (rnd() < 0.35 ? entre(4, 8) : entre(8, 19)), q = mais(noEixo(e, meio), direcao(e, meio) + Math.PI / 2, torto(u * 0.8));
        trecho(p, q, s, meio, no); p = q; s = meio;
      }
      trecho(p, fim, s, s1, no); p = fim; s = s1;
    };
    instrs.forEach((_, i) => percorrer(onde[i], lugar(i), inicio + i));
    percorrer(noEixo(e, e.comprimento), e.comprimento, inicio + instrs.length - 1);
    poligono(p, direcao(e, e.comprimento), inicio + instrs.length - 1);
    for (let i = 0; i <= 60; i++) espacos.marcar(noEixo(e, (e.comprimento * i) / 60));

    const comBloco = partes.map((_, i) => i).filter((i) => partes[i].filhos.some((f) => f.length));
    comBloco.forEach((i, k) => {
      const vizinhos = [comBloco[k - 1], comBloco[k + 1]].filter((v) => v !== undefined).map((v) => Math.abs(v - i));
      const folga = (e.comprimento / instrs.length) * Math.min(...vizinhos, 3), corpos = partes[i].filhos.filter((f) => f.length);
      corpos.forEach((corpo) => {
        const cheio = Math.min(e.comprimento * 0.44, Math.max(e.comprimento * 0.16, folga * 1.7)) * Math.min(1, 0.62 + 0.09 * corpo.length);
        const muitos = ++ramos > RAMOS_DETALHADOS;
        let melhor: Eixo | null = null, menos = Infinity;
        if (muitos) melhor = { x: onde[i][0], y: onde[i][1], giro: direcao(e, lugar(i)) + (ramos % 2 ? 1.2 : -1.2), lado: ramos % 2 ? 1 : -1, comprimento: cheio };
        else for (const tamanho of [1, 0.8, 0.62, 0.46]) {
          for (const abre of [-1.5, -1.1, -0.7, 1.5, 1.1, 0.7, -2, 2]) for (const lado of [1, -1] as const) {
            const giro = direcao(e, lugar(i)) + abre * e.lado, c: Eixo = { x: onde[i][0], y: onde[i][1], giro, lado, comprimento: cheio * tamanho };
            let batidas = 0;
            for (let t = 8; t <= 40; t++) if (espacos.perto(noEixo(c, (c.comprimento * t) / 40), u * 3.4)) batidas++;
            if (batidas < menos) { menos = batidas; melhor = c; }
            if (!menos) break;
          }
          if (!menos) break;
        }
        if (melhor) fiar(corpo, melhor, muitos ? melhor.comprimento / 8 : u * 0.82, nivel + 1);
      });
    });
  }

  if (programa.corpo.length) fiar(programa.corpo, { x: 0, y: 0, giro: GIRO_INICIAL, lado: 1, comprimento: 1 }, passo, 0);
  const limites: Desenho['limites'] = tracos.length ? [Infinity, Infinity, -Infinity, -Infinity] : [-1, -1, 1, 1];
  for (const t of tracos) for (const [x, y] of [t.de, t.ate]) {
    limites[0] = Math.min(limites[0], x); limites[1] = Math.min(limites[1], y); limites[2] = Math.max(limites[2], x); limites[3] = Math.max(limites[3], y);
  }
  return { nos, tracos, limites, passo };
}
