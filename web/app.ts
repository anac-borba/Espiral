import { executar, Parser } from '../src/index.ts';
import { desenharEspiral, type Desenho } from '../src/espiral.ts';
import { PALAVRAS } from '../src/lexico.ts';
import sistemaSolar from '../exemplos/sistema-solar.esp';
import luaQuantica from '../exemplos/lua-quantica.esp';
import tradutor from '../exemplos/tradutor.esp';
import fibonacci from '../exemplos/fibonacci.esp';

const EXEMPLOS: [string, string][] = [
  ['sistema-solar.esp', sistemaSolar],
  ['lua-quantica.esp', luaQuantica],
  ['fibonacci.esp', fibonacci],
  ['tradutor.esp', tradutor],
];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const codigo = $<HTMLTextAreaElement>('codigo'), realce = $('realce'), saida = $('saida');
const ceu = $<HTMLCanvasElement>('ceu'), g = ceu.getContext('2d')!;

// ---------- realce de sintaxe ----------
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function colorir(fonte: string): string {
  return fonte.replace(/(#[^\n]*)|("(?:[^"\\\n]|\\.)*"?)|(\b\d+(?:\.\d+)?\b)|([\p{L}_][\p{L}\p{N}_]*)(\s*\()?|([^#"\p{L}\d_]+)/gu,
    (m, com, str, num, nome, par, resto) => {
      if (com) return `<span class="c">${esc(com)}</span>`;
      if (str) return `<span class="s">${esc(str)}</span>`;
      if (num) return `<span class="n">${num}</span>`;
      if (nome) {
        const base = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (PALAVRAS.has(base)) return `<span class="k">${nome}</span>${par ?? ''}`;
        return par ? `<span class="f">${nome}</span>${par}` : nome;
      }
      return esc(resto ?? m);
    }) + '\n';
}
function atualizarRealce() {
  realce.innerHTML = colorir(codigo.value);
  codigo.style.height = '0';
  codigo.style.height = codigo.scrollHeight + 'px';
}

// ---------- espiral de pó ----------
interface Grao { x: number; y: number; r: number; a: number; cor: number }
let desenho: Desenho | null = null, graos: Grao[] = [];
let aceso = new Map<number, number>(); // índice do nó -> brilho (0..1)

function noturno() { return document.documentElement.dataset.tema === 'noite'; }
function paleta() {
  return noturno() ? ['#f2f2f5', '#c9cdf5', '#8d9bff', '#ff8a4c'] : ['#1b1d33', '#1b1d33', '#5b6bd6', '#e8692a'];
}

function semear(seed: number) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += rnd(); return u / 2 - 1; };
  return { rnd, gauss };
}

/** Transforma os traços da espiral em grãos de pó (pontinhos), espaçados pelo comprimento do arco. */
function escalaAtual() {
  const r = ceu.getBoundingClientRect();
  if (!desenho) return 1;
  const [x0, y0, x1, y1] = desenho.limites;
  return (Math.min(r.width, r.height) * 0.62) / Math.max(x1 - x0, y1 - y0, 1e-6);
}
function prepararPo() {
  graos = [];
  if (!desenho) return;
  const { rnd, gauss } = semear(11), px = 1 / escalaAtual(), passoArco = 3.2 * px;
  for (const t of desenho.tracos) {
    let resto = 0;
    for (let i = 1; i < t.pontos.length; i++) {
      const [x0, y0] = t.pontos[i - 1], [x1, y1] = t.pontos[i];
      const seg = Math.hypot(x1 - x0, y1 - y0);
      resto += seg;
      while (resto >= passoArco) {
        resto -= passoArco;
        const f = seg ? 1 - resto / seg : 0, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
        for (let j = 0; j < (rnd() < 0.4 ? 2 : 1); j++) {
          const grande = rnd() < 0.06, sp = (t.nivel ? 1.1 : 1.6) * px;
          graos.push({ x: x + gauss() * sp, y: y + gauss() * sp, r: grande ? 1.6 + rnd() : 0.55 + rnd() * 0.75, a: grande ? 0.95 : 0.35 + rnd() * 0.5, cor: (rnd() * 3) | 0 });
        }
      }
    }
  }
}

function ajustarCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, 2), r = ceu.getBoundingClientRect();
  ceu.width = r.width * dpr; ceu.height = r.height * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  prepararPo();
  pintar();
}

function pintar() {
  const r = ceu.getBoundingClientRect();
  g.clearRect(0, 0, r.width, r.height);
  if (!desenho) return;
  const [x0, y0, x1, y1] = desenho.limites;
  // a espiral ocupa no máximo ~62% do palco, para respirar
  const esc = escalaAtual();
  const ox = r.width / 2 - ((x0 + x1) / 2) * esc, oy = r.height / 2 - ((y0 + y1) / 2) * esc;
  const cores = paleta();
  for (const p of graos) {
    g.globalAlpha = p.a; g.fillStyle = cores[p.cor];
    g.beginPath(); g.arc(ox + p.x * esc, oy + p.y * esc, p.r, 0, 7); g.fill();
  }
  desenho.nos.forEach((n, i) => {
    const luz = aceso.get(i) ?? 0, x = ox + n.x * esc, y = oy + n.y * esc;
    if (luz > 0) {
      g.globalAlpha = luz * 0.35; g.fillStyle = cores[3];
      g.beginPath(); g.arc(x, y, 9 + luz * 8, 0, 7); g.fill();
    }
    g.globalAlpha = 1; g.fillStyle = luz > 0.05 ? cores[3] : cores[0];
    g.beginPath(); g.arc(x, y, (n.nivel ? 2.6 : 3.4) + luz * 2, 0, 7); g.fill();
  });
  g.globalAlpha = 1;
}

// ---------- execução ----------
let animacao = 0;
function rodar() {
  cancelAnimationFrame(animacao);
  const fonte = codigo.value;
  history.replaceState(null, '', '#c=' + codificar(fonte));
  try { desenho = desenharEspiral(Parser.analisar(fonte)); prepararPo(); } catch { desenho = null; graos = []; }
  const r = executar(fonte);
  saida.classList.toggle('erro', !!r.erro);
  const linhas = r.saida.map(esc).join('\n');
  saida.innerHTML = r.erro
    ? (linhas ? linhas + '\n' : '') + esc(r.erro.message)
    : (linhas || '<span class="meta">(nada foi mostrado)</span>') + `\n<span class="meta">${r.totalPassos} passos${r.truncado ? ' · linha do tempo resumida' : ''}</span>`;
  // anima a execução: cada passo acende os pontos da linha que rodou
  aceso = new Map();
  if (!desenho) return pintar();
  const porLinha = new Map<number, number[]>();
  desenho.nos.forEach((n, i) => { const l = porLinha.get(n.linha) ?? []; l.push(i); porLinha.set(n.linha, l); });
  const passos = r.passos, duracao = Math.min(2600, 300 + passos.length * 18);
  const inicio = performance.now();
  let ultimo = 0;
  const quadro = (agora: number) => {
    const ate = Math.min(passos.length, Math.floor(((agora - inicio) / duracao) * passos.length));
    for (const [i, v] of aceso) aceso.set(i, v * 0.9);
    for (; ultimo < ate; ultimo++) for (const i of porLinha.get(passos[ultimo].linha) ?? []) aceso.set(i, 1);
    pintar();
    if (ultimo < passos.length || [...aceso.values()].some((v) => v > 0.02)) animacao = requestAnimationFrame(quadro);
    else { aceso.clear(); pintar(); }
  };
  animacao = requestAnimationFrame(quadro);
}

// ---------- links de compartilhamento (o código vai na URL) ----------
function codificar(t: string) {
  const bytes = new TextEncoder().encode(t);
  let bin = ''; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodificar(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function aviso(texto: string) {
  const a = $('aviso'); a.textContent = texto; a.classList.add('on');
  setTimeout(() => a.classList.remove('on'), 1600);
}

// ---------- eventos ----------
let exemplo = 0;
function carregar(nome: string, fonte: string) {
  $('nome').textContent = nome; codigo.value = fonte; atualizarRealce(); rodar();
}
codigo.addEventListener('input', atualizarRealce);
codigo.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); rodar(); }
  if (e.key === 'Tab') {
    e.preventDefault();
    const i = codigo.selectionStart;
    codigo.setRangeText('  ', i, codigo.selectionEnd, 'end'); atualizarRealce();
  }
});
$('rodar').onclick = rodar;
$('exemplo').onclick = () => { exemplo = (exemplo + 1) % EXEMPLOS.length; carregar(...EXEMPLOS[exemplo]); };
$('compartilhar').onclick = async () => {
  const url = location.origin + location.pathname + '#c=' + codificar(codigo.value);
  try { await navigator.clipboard.writeText(url); aviso('Link copiado'); } catch { history.replaceState(null, '', url); aviso('Link na barra de endereço'); }
};
$('tema').onclick = () => {
  const noite = !noturno();
  if (noite) document.documentElement.dataset.tema = 'noite'; else delete document.documentElement.dataset.tema;
  try { localStorage.setItem('espiral-tema', noite ? 'noite' : 'dia'); } catch { /* sem armazenamento */ }
  pintar();
};
addEventListener('resize', ajustarCanvas);

const compartilhado = location.hash.startsWith('#c=') ? (() => { try { return decodificar(location.hash.slice(3)); } catch { return null; } })() : null;
ajustarCanvas();
if (compartilhado) carregar('compartilhado.esp', compartilhado); else carregar(...EXEMPLOS[0]);
