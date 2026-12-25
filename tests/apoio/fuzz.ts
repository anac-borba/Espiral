import { readFileSync, readdirSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { completar, dica, simbolos, verificar } from '../../src/analise.ts';
import { desenharEspiral } from '../../src/espiral.ts';
import { formatar } from '../../src/formatador.ts';
import { ErroEspiral, executar, executarWasm, Parser } from '../../src/index.ts';

type Sorte = () => number;
/** Gerador com semente: a mesma semente repete o mesmo programa. */
const sorte = (a: number): Sorte => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const ate = (s: Sorte, n: number) => Math.floor(s() * n);
const um = <T>(s: Sorte, l: readonly T[]): T => l[ate(s, l.length)];

const pasta = new URL('../../exemplos/', import.meta.url);
const PROGRAMAS = [
  ...readdirSync(pasta).filter((f) => f.endsWith('.esp')).map((f) => readFileSync(new URL(f, pasta), 'utf8')),
  'x = 10\ny = x % 3 - 0.5\nse x > y e nao (x == 2)\n  mostrar(x / y, x * -y)\nsenao\n  mostrar("não")\nfim',
  'l = [3, 1, 2]\npara i de 0 ate 2\n  l[i] = l[i] * 2\nfim\nmostrar(l, l.tamanho())\nl.adicionar([1, "a"])\nmostrar(l)',
  'func f(n)\n  se n < 2\n    retornar n\n  fim\n  retornar f(n - 1) + f(n - 2)\nfim\nmostrar(f(8))',
  't = "olá"\npara c em t\n  mostrar(c + "!", t[0])\nfim\nmostrar("{t} {1 + 2}")',
  'ciclo ate n == 3\n  lembrar n = 0\n  n += 1\n  mostrar(n)\nfim',
];
const PECAS = ['fim', 'se', 'senao', 'enquanto', 'para', 'func', 'retornar', 'ciclo', 'lembrar', 'quantico', 'observar', 'escapar', 'parar', 'transmitir', 'emitir', 'sintonizar', 'tentar', '[', ']', '(', ')', '{', '}', '"', ',', '.', '=', '==', '+', '-', '*', '/', '%', '<', '>=', '=>', 'e', 'ou', 'nao', 'verdadeiro', 'nada', '0', '-1', '1e308', '0.1', '9007199254740993', '""', '"{x}"', '[]', '\n', '  ', '#', 'ã', '\ud800', '\0', '😀'];
const TOKENS = /"[^"\n]*"|[\p{L}_][\p{L}\p{N}_]*|\d+(?:\.\d+)?|\n[ ]*|[ ]+|./gu;

const VALORES = ['0', '1', '-1', '2', '0.5', '1e308', '9007199254740993', '""', '"a"', '"{1}"', '"😀é"', '[]', '[1, [2]]', 'verdadeiro', 'falso', 'nada', '(0 - 1)', 'func(q) => q', 'quantico [1, 2]'];
const OPERADORES = ['+', '-', '*', '/', '%', '==', '!=', '<', '>', '<=', '>=', 'e', 'ou'];
/** Troca valores, operadores e nomes por outros do mesmo tipo, para o programa continuar válido e chegar a rodar. */
function mesmaForma(t: string[], s: Sorte): void {
  const nomes = t.filter((x) => /^[\p{L}_]/u.test(x) && !PECAS.includes(x) && !['ate', 'de', 'em', 'capturar', 'mostrar', 'erro', 'vez'].includes(x));
  for (let n = 1 + ate(s, 5); n > 0; n--) {
    const valor = s() < 0.5, op = s() < 0.5;
    const onde = t.map((x, i) => ({ x, i })).filter(({ x }) => (valor ? /^["\d]/.test(x) : op ? OPERADORES.includes(x) : nomes.includes(x)));
    if (onde.length) t[um(s, onde).i] = valor ? um(s, VALORES) : op ? um(s, OPERADORES) : um(s, nomes);
  }
}

export function programa(s: Sorte): string {
  const t = um(s, PROGRAMAS).match(TOKENS)!, outro = um(s, PROGRAMAS).split('\n');
  if (s() < 0.6) { mesmaForma(t, s); return t.join(''); }
  for (let n = ate(s, 6); n >= 0; n--) {
    const i = ate(s, t.length);
    switch (ate(s, 6)) {
      case 0: t.splice(i, 1 + ate(s, 3)); break;
      case 1: t.splice(i, 0, um(s, PECAS)); break;
      case 2: t[i] = um(s, PECAS); break;
      case 3: { const j = ate(s, t.length); [t[i], t[j]] = [t[j], t[i]]; break; }
      case 4: t.splice(i, 0, '\n' + um(s, outro) + '\n'); break;
      default: t.splice(i, 0, ...t.slice(i, i + ate(s, 12)));
    }
    if (!t.length) t.push('x');
  }
  return t.join('');
}

const analisa = (f: string) => { try { return Parser.analisar(f); } catch (e) { if (e instanceof ErroEspiral) return null; throw e; } };
const igual = (nome: string, a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${nome}: ${x?.slice(0, 200)} ≠ ${y?.slice(0, 200)}`); };
/** O formatador junta linhas em branco, então o número da linha pode mudar. */
const semLinha = (l: string[]) => l.map((x) => x.replace(/linha \d+/g, 'linha N'));
const PASSOS = 3000, limite = (e: string | null | undefined) => !!e && /passou de|sol explodiu|memória|profund|grande demais/.test(e);
const roda = (f: string) => executar(f, { maxPassos: PASSOS, passosPorCiclo: 500, maxCiclos: 20, semente: 7, gravar: false, respostas: ['1', 'oi', null] });

export const ALVOS: Record<string, (fonte: string, s: Sorte) => void | Promise<void>> = {
  'executar nunca deixa escapar um erro do JavaScript': (f) => { const { erro } = roda(f); if (erro && (!erro.message || erro.linha < 0)) throw new Error(`erro sem explicação: ${erro.message}`); },
  'WebAssembly e máquina virtual dão o mesmo resultado': async (f) => {
    if (!analisa(f)) return;
    const w = await executarWasm(f, { maxPassos: PASSOS });
    if (!w.compilado) return;
    const v = roda(f), ev = v.erro?.message ?? null;
    if (limite(ev) || limite(w.erro) || v.pergunta !== null) return;
    igual('erro', ev, w.erro ?? null); igual('saída', v.saida, w.saida);
  },
  'formatar não muda o que o programa faz': (f) => {
    if (!analisa(f)) return;
    const g = formatar(f);
    if (!analisa(g)) throw new Error(`o texto formatado não é válido:\n${g.slice(0, 300)}`);
    igual('formatar duas vezes', formatar(g), g);
    const a = roda(f), b = roda(g);
    if (!limite(a.erro?.message) && !limite(b.erro?.message)) igual('saída', semLinha(a.saida), semLinha(b.saida));
  },
  'editor aguenta código pela metade': (f, s) => { verificar(f); simbolos(f); const l = 1 + ate(s, f.split('\n').length); completar(f, l, ate(s, 30)); dica(f, l, ate(s, 30)); },
  'desenhar a espiral': (f) => { const p = analisa(f); if (p && desenharEspiral(p).nos.some((n) => !Number.isFinite(n.x + n.y))) throw new Error('ponto fora do desenho'); },
};
const PLANTADOS: typeof ALVOS = {
  'plantado: tropeço': (_, s) => { if (s() < 0.2) (null as unknown as string).trim(); },
  'plantado: laço': () => { for (;;); },
};

if (!isMainThread && workerData?.fuzz) {
  const { alvo, inicio, vezes } = workerData as { alvo: string; inicio: number; vezes: number };
  for (let i = 0; i < vezes; i++) {
    const semente = inicio + i, s = sorte(semente), fonte = programa(s);
    parentPort!.postMessage({ semente });
    try { await (ALVOS[alvo] ?? PLANTADOS[alvo])(fonte, s); } catch (e) {
      parentPort!.postMessage({ falha: `semente ${semente}: ${e instanceof Error ? (e.stack ?? e.message).split('\n').slice(0, 3).join('\n    ') : e}\n    programa: ${JSON.stringify(fonte)}` });
    }
  }
  parentPort!.postMessage({ fim: true });
}

/** Roda um alvo numa thread separada. Um programa que prende a thread por 5 s conta como falha. */
export function atacar(alvo: string, vezes: number, inicio = 1): Promise<string[]> {
  return new Promise((ok) => {
    const falhas: string[] = [];
    let ultima = inicio, visto = Date.now() + 15_000, pronto = false;
    const w = new Worker(new URL(import.meta.url), { workerData: { fuzz: true, alvo, inicio, vezes }, execArgv: ['--disable-warning=ExperimentalWarning', '--import', 'tsx'] });
    const fim = () => { if (pronto) return; pronto = true; clearInterval(vigia); void w.terminate(); ok(falhas); };
    const vigia = setInterval(() => { if (Date.now() - visto > 5000) { falhas.push(`semente ${ultima}: prendeu a thread por mais de 5 s\n    programa: ${JSON.stringify(programa(sorte(ultima)))}`); fim(); } }, 500);
    w.on('message', (m) => { if (m.semente !== undefined) { ultima = m.semente; visto = Date.now(); } if (m.falha) falhas.push(m.falha); if (m.fim) fim(); });
    w.on('error', (e: Error) => { falhas.push(`semente ${ultima}: derrubou a thread (${e.message})\n    programa: ${JSON.stringify(programa(sorte(ultima)))}`); fim(); });
  });
}

if (isMainThread && process.argv[1]?.endsWith('fuzz.ts')) {
  const vezes = Number(process.argv[2]) || 20_000, inicio = Number(process.argv[3]) || Math.floor(Date.now() / 1000) % 1e9;
  console.log(`${vezes} programas por alvo, a partir da semente ${inicio}`);
  for (const alvo of Object.keys(ALVOS)) {
    const falhas = await atacar(alvo, vezes, inicio);
    console.log(`${falhas.length ? 'FALHA' : 'ok   '} ${alvo}: ${falhas.length} falhas`);
    for (const f of falhas.slice(0, 6)) console.log('  ' + f);
    if (falhas.length) process.exitCode = 1;
  }
}
