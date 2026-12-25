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

const AMOSTRAS = 600;
/** Depois deste número de blocos as espirais menores já não cabem na tela com detalhe, então saem simplificadas. */
const RAMOS_DETALHADOS = 150;
/** Até aqui a curva ainda está do lado de fora da espiral, onde uma resposta tem espaço para nascer. */
const ULTIMO_RAMO = 0.7;
/** Espaço livre entre duas espirais, em relação ao comprimento da principal. */
const FOLGA = 0.034;

/**
 * Curva-guia com comprimento 1, que sai da origem para a direita. Segue as paredes de escrita dos Nomai em
 * Outer Wilds: começa quase reta e se fecha em uma volta e meia, com cada quarto de volta mais curto que o anterior.
 */
const CURVA: Ponto[] = (() => {
  const encolhe = 0.69, quartos = 6.3, fim = 1 - encolhe ** quartos, saida: Ponto[] = [[0, 0]];
  for (let i = 1, x = 0, y = 0; i <= AMOSTRAS; i++) {
    const giro = (Math.log(1 - fim * ((i - 0.5) / AMOSTRAS)) / Math.log(encolhe)) * (Math.PI / 2);
    x += Math.cos(giro) / AMOSTRAS; y += Math.sin(giro) / AMOSTRAS;
    saida.push([x, y]);
  }
  return saida;
})();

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
  private soma: [number, number, number] = [0, 0, 0];
  constructor(private lado: number) {}
  private chave(x: number, y: number) { return Math.floor(x / this.lado) * 1048576 + Math.floor(y / this.lado); }
  centro(): Ponto { return [this.soma[0] / this.soma[2], this.soma[1] / this.soma[2]]; }
  marcar(p: Ponto) {
    this.soma[0] += p[0]; this.soma[1] += p[1]; this.soma[2]++;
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
  let blocos = 0;
  const contar = (instrs: Instr[]): void => {
    for (const s of instrs) {
      misturar(s.linha * 31 + s.tipo.length);
      for (const f of classificar(s).filhos) if (f.length) { blocos++; contar(f); }
    }
  };
  contar(programa.corpo);
  const { rnd, entre, torto } = sorteio(semente);
  const passo = (1 + 0.12 * Math.min(4, blocos)) / Math.min(230, 150 + 5 * programa.corpo.length);
  let ramos = 0;
  const linhas = new Ocupado(passo), espacos = new Ocupado(FOLGA * 1.3);

  function fiar(instrs: Instr[], e: Eixo, letra: number, nivel: number) {
    let u = letra;
    const medir = (s: number) => { u = letra * (1.15 - 0.6 * Math.min(1, s / e.comprimento)); };
    const ligar = (de: Ponto, ate: Ponto, no: number, solto = false) => {
      tracos.push({ de, ate, no, solto, nivel });
      linhas.marcar(ate); linhas.marcar([(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2]);
    };
    const livre = (ps: Ponto[], de: Ponto) => ps.every((p) => !linhas.perto(p, u * 0.6, de));
    const ponta = (p: Ponto, ang: number, no: number) => {
      const q = mais(p, ang, u * entre(0.7, 1.05));
      if (!livre([q], p)) return;
      const dobra = rnd() < 0.3 ? mais(q, ang + (rnd() < 0.5 ? 1 : -1) * entre(0.8, 1.4), u * entre(0.6, 0.9)) : null;
      const segue = !!dobra && livre([dobra], q);
      ligar(p, q, no, !segue);
      if (segue) ligar(q, dobra!, no, true);
    };
    const poligono = (p: Ponto, ang: number, no: number): Ponto | null => {
      const k = [4, 4, 4, 4, 5, 5, 6][Math.floor(rnd() * 7)], r = (u * entre(0.8, 0.95)) / (2 * Math.sin(Math.PI / k)), c = mais(p, ang, r);
      const vs = Array.from({ length: k }, (_, i): Ponto => (i ? mais(c, ang + Math.PI + (2 * Math.PI * i) / k, r) : p));
      if (!livre(vs.slice(1), p)) return null;
      vs.forEach((v, i) => ligar(v, vs[(i + 1) % k], no));
      if (rnd() < 0.28) {
        const j = 1 + Math.floor(rnd() * (k - 2)), [a, b] = [vs[j], vs[j + 1]], fora = Math.atan2((a[1] + b[1]) / 2 - c[1], (a[0] + b[0]) / 2 - c[0]), d = distancia(a, b);
        const [a2, b2] = [mais(a, fora, d), mais(b, fora, d)];
        if (livre([a2, b2], p)) { ligar(a, a2, no); ligar(a2, b2, no); ligar(b2, b, no); }
      } else if (rnd() < 0.4) { const j = 1 + Math.floor(rnd() * (k - 1)); ponta(vs[j], ang + Math.PI + (2 * Math.PI * j) / k, no); }
      return vs[k > 4 && rnd() < 0.3 ? (k >> 1) + 1 : k >> 1];
    };
    const fio = (a: Ponto, b: Ponto, s0: number, s1: number, desvio: (s: number) => number, lado: number, no: number) => {
      let p = a, s = s0, antes = '';
      for (let volta = 0; volta < 160 && s1 - s > u * 2.2 && distancia(p, b) > u * 2.4; volta++) {
        medir(s);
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
      medir(s0);
      if (largo < u * 5 || rnd() < 0.12) return fio(a, b, s0, s1, () => 0, rnd() < 0.5 ? 1 : -1, no);
      const teto = Math.min(entre(1.2, 2.4) * u * Math.min(1, largo / (u * 9)), e.comprimento * 0.02);
      for (const lado of [1, -1]) {
        const amp = teto * entre(0.8, 1.15), onda = entre(0.08, 0.16) / u, fase = entre(0, 6);
        fio(a, b, s0, s1, (s) => lado * amp * Math.min(1, 1.7 * Math.sin((Math.PI * (s - s0)) / largo)) * (1 + 0.22 * Math.sin(onda * s + fase)), lado, no);
      }
    };

    const inicio = nos.length, onde: Ponto[] = [], partes = instrs.map(classificar);
    const ultimo = partes.map((p) => p.filhos.some((f) => f.length)).lastIndexOf(true), meio = (i: number) => (i + 0.55) / instrs.length;
    const vira = ultimo >= 0 && meio(ultimo) > ULTIMO_RAMO ? meio(ultimo) : 0;
    const lugar = (i: number) => e.comprimento * (!vira ? meio(i) : i <= ultimo ? (meio(i) / vira) * ULTIMO_RAMO : ULTIMO_RAMO + ((meio(i) - vira) / (1 - vira)) * (1 - ULTIMO_RAMO));
    instrs.forEach((s, i) => {
      const s0 = lugar(i);
      medir(s0);
      const [x, y] = mais(noEixo(e, s0), direcao(e, s0) + Math.PI / 2, torto(u * 0.4));
      onde.push([x, y]);
      nos.push({ x, y, linha: s.linha, tipo: partes[i].tipo, nivel });
    });
    let p = noEixo(e, 0), s = 0;
    medir(0);
    if (!nivel) for (const [ang, d] of [[2.5, 4], [-2.35, 2.6]]) {
      const h = direcao(e, 0), q = mais(p, h + ang, u * d), m = mais(q, h + ang + torto(0.8), u);
      ligar(p, q, inicio); ligar(q, m, inicio); ponta(m, h + ang + 1.2, inicio); ponta(m, h + ang - 1, inicio);
    }
    const percorrer = (fim: Ponto, s1: number, no: number) => {
      while (s1 - s > u * 24) {
        medir(s);
        const ate = s + u * (rnd() < 0.35 ? entre(4, 8) : entre(8, 19)), q = mais(noEixo(e, ate), direcao(e, ate) + Math.PI / 2, torto(u * 0.8));
        trecho(p, q, s, ate, no); p = q; s = ate;
      }
      trecho(p, fim, s, s1, no); p = fim; s = s1;
    };
    instrs.forEach((_, i) => percorrer(onde[i], lugar(i), inicio + i));
    percorrer(noEixo(e, e.comprimento), e.comprimento, inicio + instrs.length - 1);
    poligono(p, direcao(e, e.comprimento), inicio + instrs.length - 1);
    for (let i = 0; i <= 60; i++) espacos.marcar(noEixo(e, (e.comprimento * i) / 60));

    const comBloco = partes.map((_, i) => i).filter((i) => partes[i].filhos.some((f) => f.length));
    comBloco.forEach((i, k) => {
      const folga = Math.min(...[comBloco[k - 1], comBloco[k + 1]].filter((v) => v !== undefined).map((v) => Math.abs(lugar(v) - lugar(i))), e.comprimento), corpos = partes[i].filhos.filter((f) => f.length);
      corpos.forEach((corpo) => {
        const cheio = Math.min(e.comprimento * 0.86, Math.max(e.comprimento * 0.3, folga * 2.6)) * Math.min(1, 0.78 + 0.05 * corpo.length);
        const muitos = ++ramos > RAMOS_DETALHADOS;
        let melhor: Eixo | null = null;
        if (muitos) melhor = { x: onde[i][0], y: onde[i][1], giro: direcao(e, lugar(i)) + (ramos % 2 ? 1.2 : -1.2), lado: ramos % 2 ? 1 : -1, comprimento: cheio };
        else procurar: for (const folgado of [FOLGA * 1.25, FOLGA * 0.6, 0]) for (const tamanho of [1, 0.88, 0.76, 0.64, 0.52, 0.42, 0.32]) {
          let longe = -1;
          for (const abre of [-1.2, -0.8, -1.6, -2, -0.45, 1.3, 0.8, 1.8]) for (const lado of [1, -1] as const) {
            const c: Eixo = { x: onde[i][0], y: onde[i][1], giro: direcao(e, lugar(i)) + abre * e.lado, lado, comprimento: cheio * tamanho };
            if (folgado && Array.from({ length: 34 }, (_, t) => noEixo(c, (c.comprimento * (t + 7)) / 40)).some((q) => espacos.perto(q, folgado))) continue;
            const d = distancia(noEixo(c, c.comprimento * 0.8), espacos.centro());
            if (d > longe) { longe = d; melhor = c; }
          }
          if (longe >= 0) break procurar;
        }
        if (melhor) fiar(corpo, melhor, muitos ? melhor.comprimento / 8 : letra * Math.max(0.5, Math.min(0.93, Math.sqrt(melhor.comprimento / e.comprimento / 0.6))), nivel + 1);
      });
    });
  }

  if (programa.corpo.length) fiar(programa.corpo, { x: 0, y: 0, giro: -1.9, lado: 1, comprimento: 1 }, passo, 0);
  const limites: Desenho['limites'] = tracos.length ? [Infinity, Infinity, -Infinity, -Infinity] : [-1, -1, 1, 1];
  for (const t of tracos) for (const [x, y] of [t.de, t.ate]) {
    limites[0] = Math.min(limites[0], x); limites[1] = Math.min(limites[1], y); limites[2] = Math.max(limites[2], x); limites[3] = Math.max(limites[3], y);
  }
  return { nos, tracos, limites, passo };
}
