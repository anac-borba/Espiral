import { executar, executarWasm, Parser, type Resultado } from '../src/index.ts';
import { desenharEspiral, type Desenho } from '../src/espiral.ts';
import { PALAVRAS } from '../src/lexico.ts';
import { MISSOES, verificarMissao } from '../src/expedicao.ts';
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
  if (!expedicao) history.replaceState(null, '', '#c=' + codificar(fonte));
  try { desenho = desenharEspiral(Parser.analisar(fonte)); prepararPo(); } catch { desenho = null; graos = []; }
  if (expedicao) return verificar(fonte);
  const r = executar(fonte);
  saida.classList.remove('ok');
  saida.classList.toggle('erro', !!r.erro);
  const linhas = r.saida.map(esc).join('\n');
  saida.innerHTML = r.erro
    ? (linhas ? linhas + '\n' : '') + esc(r.erro.message)
    : (linhas || '<span class="meta">(nada foi mostrado)</span>') + `\n<span class="meta">${r.totalPassos} passos${r.truncado ? ' · linha do tempo resumida' : ''}</span>`;
  ultimo = r; preencherDetalhes();
  animar(r.passos);
}

// ---------- WebAssembly: roda nos dois e compara ----------
async function rodarWasm() {
  const fonte = codigo.value;
  const fmt = (ms: number) => (ms < 10 ? ms.toFixed(1) : ms.toFixed(0)).replace('.', ',') + ' ms';
  let t = performance.now();
  const vm = executar(fonte, { gravar: false });
  const tVm = performance.now() - t;
  t = performance.now();
  const w = await executarWasm(fonte);
  const tW = performance.now() - t;
  saida.classList.remove('ok');
  if (!w.compilado) {
    saida.classList.remove('erro');
    saida.innerHTML = `<span class="meta">Este programa ainda não compila para WebAssembly: ${esc(w.motivo)}${w.linha ? ` (linha ${w.linha})` : ''}. Use "Rodar" para a máquina virtual.</span>`;
    return;
  }
  saida.classList.toggle('erro', !!w.erro);
  const linhas = w.saida.map(esc).join('\n');
  const vezes = tW > 0 ? Math.round(tVm / tW) : 0;
  const comparacao = vm.erro || w.saida.join('\n') !== vm.saida.join('\n')
    ? 'a VM deu outro resultado'
    : `máquina virtual ${fmt(tVm)} · WebAssembly ${fmt(tW)}${vezes > 1 ? ` · ${vezes}× mais rápido` : ''}`;
  saida.innerHTML = (w.erro ? (linhas ? linhas + '\n' : '') + esc(w.erro) : linhas || '<span class="meta">(nada foi mostrado)</span>')
    + `\n<span class="meta">${comparacao} · módulo de ${w.bytes} bytes</span>`;
}

// ---------- detalhes: linha do tempo, ciclos e bytecode ----------
let ultimo: Resultado | null = null, painel = '';
const NOMES_FIM: Record<string, string> = { normal: 'fim', supernova: 'supernova', sol: 'sol explodiu', escapar: 'escapou' };
function preencherDetalhes() {
  if (!ultimo) return;
  const t = $<HTMLInputElement>('tempo');
  t.max = String(Math.max(0, ultimo.passos.length - 1)); t.value = t.max;
  mostrarPasso();
  $('ciclos').innerHTML = ultimo.diario.length
    ? ultimo.diario.map((d) => `<li><span class="num">Ciclo ${d.ciclo}</span><span class="fim">${NOMES_FIM[d.fim] ?? d.fim}</span><span class="vals">${Object.entries(d.valores).map(([k, v]) => `${esc(k)} = ${esc(v)}`).join(' · ') || '—'}</span></li>`).join('')
    : '<li><span class="vals">Este programa não tem ciclos.</span></li>';
  $('bytecode').textContent = ultimo.bytecode;
}
function mostrarPasso() {
  if (!ultimo || !ultimo.passos.length) { $('tempo-n').textContent = 'sem passos'; $('tempo-info').innerHTML = ''; return; }
  const p = ultimo.passos[+$<HTMLInputElement>('tempo').value];
  $('tempo-n').textContent = `passo ${p.n} · linha ${p.linha}${p.ciclo ? ' · ciclo ' + p.ciclo : ''}`;
  const vars = Object.entries(p.vars);
  $('tempo-info').innerHTML = vars.length ? vars.map(([k, v]) => `<span class="chip"><b>${esc(k)}</b> ${esc(v)}</span>`).join('') : '<span class="chip">nenhuma variável ainda</span>';
  if (painel === 'tempo' && desenho) {
    cancelAnimationFrame(animacao); aceso = new Map();
    desenho.nos.forEach((n, i) => { if (n.linha === p.linha) aceso.set(i, 1); });
    pintar();
  }
}
function abrirPainel(nome: string) {
  painel = painel === nome ? '' : nome;
  $('det').hidden = !painel;
  document.querySelectorAll<HTMLElement>('#det-abas button, #det > div').forEach((el) => el.classList.toggle('ativa', el.dataset.p === painel));
  if (painel === 'tempo') mostrarPasso(); else { aceso.clear(); pintar(); }
}
document.querySelectorAll<HTMLButtonElement>('#det-abas button').forEach((b) => (b.onclick = () => abrirPainel(b.dataset.p!)));
$('tempo').addEventListener('input', mostrarPasso);

/** Anima a execução: cada passo acende os pontos da espiral da linha que rodou. */
function animar(passos: { linha: number }[]) {
  aceso = new Map();
  if (!desenho) return pintar();
  const porLinha = new Map<number, number[]>();
  desenho.nos.forEach((n, i) => { const l = porLinha.get(n.linha) ?? []; l.push(i); porLinha.set(n.linha, l); });
  const duracao = Math.min(2600, 300 + passos.length * 18);
  const inicio = performance.now();
  let feito = 0;
  const quadro = (agora: number) => {
    const ate = Math.min(passos.length, Math.floor(((agora - inicio) / duracao) * passos.length));
    for (const [i, v] of aceso) aceso.set(i, v * 0.9);
    for (; feito < ate; feito++) for (const i of porLinha.get(passos[feito].linha) ?? []) aceso.set(i, 1);
    pintar();
    if (feito < passos.length || [...aceso.values()].some((v) => v > 0.02)) animacao = requestAnimationFrame(quadro);
    else { aceso.clear(); pintar(); }
  };
  animacao = requestAnimationFrame(quadro);
}

// ---------- expedição (tutorial) ----------
let expedicao = false, atual = 0;
let feitas: string[] = [];
try { feitas = JSON.parse(localStorage.getItem('espiral-expedicao') || '[]'); } catch { feitas = []; }
const salvarProgresso = () => { try { localStorage.setItem('espiral-expedicao', JSON.stringify(feitas)); } catch { /* sem armazenamento */ } };
const liberada = (i: number) => i === 0 || feitas.includes(MISSOES[i - 1].id) || feitas.includes(MISSOES[i].id);

function desenharTrilha() {
  $('trilha').innerHTML = '';
  MISSOES.forEach((m, i) => {
    const b = document.createElement('button');
    b.title = m.planeta; b.disabled = !liberada(i);
    b.className = i === atual ? 'atual' : feitas.includes(m.id) ? 'feita' : '';
    b.onclick = () => abrirMissao(i);
    $('trilha').append(b);
  });
  const lista = $('diario-lista'); lista.innerHTML = '';
  MISSOES.filter((m) => feitas.includes(m.id)).forEach((m) => {
    const li = document.createElement('li');
    li.innerHTML = `<b>${esc(m.planeta)}</b><span>${esc(m.diario)}</span>`;
    lista.append(li);
  });
  $('diario').hidden = !expedicao || !lista.children.length;
}

function abrirMissao(i: number) {
  atual = i;
  const m = MISSOES[i];
  $('m-planeta').textContent = `Planeta ${i + 1} de ${MISSOES.length} · ${m.planeta}`;
  $('m-conceito').textContent = m.conceito;
  $('m-historia').textContent = m.historia;
  $('m-objetivo').textContent = m.objetivo;
  $('m-dica-txt').textContent = m.dica; $('m-dica-txt').hidden = true;
  $('nome').textContent = `${m.id}.esp`;
  codigo.value = m.codigoInicial; atualizarRealce();
  saida.className = ''; saida.innerHTML = '<span class="meta">Escreva o código e clique em Verificar.</span>';
  try { desenho = desenharEspiral(Parser.analisar(codigo.value)); } catch { desenho = null; }
  prepararPo(); aceso.clear(); pintar();
  desenharTrilha();
}

function verificar(fonte: string) {
  const m = MISSOES[atual], v = verificarMissao(m, fonte);
  const linhas = v.resultado.saida.map(esc).join('\n');
  saida.classList.toggle('erro', !v.ok); saida.classList.toggle('ok', v.ok);
  if (v.ok) {
    if (!feitas.includes(m.id)) { feitas.push(m.id); salvarProgresso(); }
    const ultima = atual === MISSOES.length - 1;
    saida.innerHTML = (linhas ? linhas + '\n' : '') + '✓ Missão cumprida. Anotado no diário de bordo.\n' +
      (ultima ? '<span class="meta">Você chegou ao centro do sistema solar. Expedição completa!</span>' : '<button class="proxima" id="proxima">Próximo planeta ›</button>');
    if (!ultima) $('proxima').onclick = () => abrirMissao(atual + 1);
    desenharTrilha();
  } else {
    saida.innerHTML = (linhas ? linhas + '\n' : '') + v.mensagens.map(esc).join('\n');
  }
  animar(v.resultado.passos);
}

function alternarModo() {
  expedicao = !expedicao;
  document.body.classList.toggle('exp', expedicao);
  $('capa').hidden = expedicao; $('missao').hidden = !expedicao;
  $('modo').textContent = expedicao ? 'Playground' : 'Expedição';
  $('exemplo').hidden = expedicao; $('compartilhar').hidden = expedicao;
  $('rodar').textContent = expedicao ? 'Verificar ▸' : 'Rodar ▸';
  $('wasm').hidden = expedicao;
  if (expedicao) {
    const proxima = MISSOES.findIndex((m) => !feitas.includes(m.id));
    abrirMissao(proxima < 0 ? MISSOES.length - 1 : proxima);
  } else { $('diario').hidden = true; carregar(...EXEMPLOS[exemplo]); }
}
$('modo').onclick = alternarModo;
$('m-dica').onclick = () => { $('m-dica-txt').hidden = !$('m-dica-txt').hidden; };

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
$('wasm').onclick = () => { void rodarWasm(); };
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

if (location.hash === '#expedicao') queueMicrotask(alternarModo);
const compartilhado = location.hash.startsWith('#c=') ? (() => { try { return decodificar(location.hash.slice(3)); } catch { return null; } })() : null;
ajustarCanvas();
if (compartilhado) carregar('compartilhado.esp', compartilhado); else carregar(...EXEMPLOS[0]);
