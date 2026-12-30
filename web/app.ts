import { executar, executarPerguntando, executarWasm, Parser, type Leitor, type Resultado } from '../src/index.ts';
import { desenharEspiral, type Desenho } from '../src/espiral.ts';
import { PALAVRAS } from '../src/lexico.ts';
import { MISSOES, verificarMissao } from '../src/expedicao.ts';
import sistemaSolar from '../exemplos/sistema-solar.esp';
import luaQuantica from '../exemplos/lua-quantica.esp';
import tradutor from '../exemplos/tradutor.esp';
import fibonacci from '../exemplos/fibonacci.esp';
import viagem from '../exemplos/viagem.esp';
import planetas from '../exemplos/planetas.esp';

interface Aba { nome: string; fonte: string }
/** O primeiro arquivo de cada exemplo é o programa principal; os outros são importados por ele. */
const EXEMPLOS: Aba[][] = [
  [{ nome: 'sistema-solar.esp', fonte: sistemaSolar }],
  [{ nome: 'lua-quantica.esp', fonte: luaQuantica }],
  [{ nome: 'viagem.esp', fonte: viagem }, { nome: 'planetas.esp', fonte: planetas }],
  [{ nome: 'fibonacci.esp', fonte: fibonacci }],
  [{ nome: 'tradutor.esp', fonte: tradutor }],
];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const codigo = $<HTMLTextAreaElement>('codigo'), realce = $('realce'), saida = $('saida');
const ceu = $<HTMLCanvasElement>('ceu'), g = ceu.getContext('2d')!;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Pedaços do código com a classe de cor de cada um, montados como nós de texto para o código nunca virar HTML. */
function colorir(fonte: string): (Node | string)[] {
  const nos: (Node | string)[] = [];
  const cor = (classe: string, texto: string) => {
    const s = document.createElement('span');
    s.className = classe; s.textContent = texto;
    nos.push(s);
  };
  for (const [m, com, str, num, nome, par] of fonte.matchAll(/(#[^\n]*)|("(?:[^"\\\n]|\\.)*"?)|(\b\d+(?:\.\d+)?\b)|([\p{L}_][\p{L}\p{N}_]*)(\s*\()?|[^#"\p{L}\d_]+|[^]/gu)) {
    if (com) cor('c', com);
    else if (str) cor('s', str);
    else if (num) cor('n', num);
    else if (nome) {
      if (PALAVRAS.has(nome.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) cor('k', nome);
      else if (par) cor('f', nome);
      else nos.push(nome);
      if (par) nos.push(par);
    } else nos.push(m);
  }
  nos.push('\n');
  return nos;
}
function atualizarRealce() {
  realce.replaceChildren(...colorir(codigo.value));
  codigo.style.height = '0';
  codigo.style.height = codigo.scrollHeight + 'px';
}

let arquivos: Aba[] = [{ nome: 'programa.esp', fonte: '' }], aberta = 0;
const lerAba: Leitor = (caminho) => {
  const nome = caminho.replace(/^\.\//, ''), a = arquivos.find((x) => x.nome === nome);
  return a ? { id: a.nome, nome: a.nome, fonte: a.fonte } : null;
};
function desenharAbas() {
  const abas = $('abas');
  abas.innerHTML = '';
  const botao = (texto: string, titulo: string, acao: () => void) => {
    const b = document.createElement('button');
    b.textContent = texto; b.title = titulo; b.onclick = acao;
    abas.append(b);
    return b;
  };
  arquivos.forEach((a, i) => {
    botao(a.nome, i ? 'Arquivo importado' : 'Programa principal', () => abrirAba(i)).classList.toggle('ativa', i === aberta);
    if (i && i === aberta) botao('×', `Remover ${a.nome}`, () => { arquivos.splice(i, 1); abrirAba(0); }).setAttribute('aria-label', `Remover ${a.nome}`);
  });
  if (!expedicao) botao('+', 'Novo arquivo para importar', novaAba).setAttribute('aria-label', 'Novo arquivo');
}
function abrirAba(i: number) {
  aberta = i;
  codigo.value = arquivos[i].fonte;
  atualizarRealce(); desenharAbas();
}
function novaAba() {
  let nome = prompt('Nome do arquivo', 'modulo.esp')?.trim();
  if (!nome) return;
  if (!nome.endsWith('.esp')) nome += '.esp';
  const existe = arquivos.findIndex((a) => a.nome === nome);
  if (existe < 0) arquivos.push({ nome, fonte: '' });
  abrirAba(existe < 0 ? arquivos.length - 1 : existe);
  codigo.focus();
}

let desenho: Desenho | null = null, escrita = new Path2D(), juntas = new Path2D();
let porNo: Path2D[] = [], fundo: HTMLCanvasElement | null = null;
let lugares: [number, number][] = [];
let aceso = new Map<number, number>();

function noturno() { return document.documentElement.dataset.tema === 'noite'; }
const paleta = () => (noturno() ? { linha: '#dfe4ff', brilho: 'rgba(110, 128, 255, .85)', luz: '#ff8a4c' } : { linha: '#232b5c', brilho: '', luz: '#e8692a' });

/** Leva o desenho para o tamanho da tela e guarda os caminhos prontos: um com todas as linhas e um por instrução. */
function prepararEscrita() {
  escrita = new Path2D(); juntas = new Path2D(); porNo = []; lugares = []; fundo = null;
  if (!desenho) return;
  const r = ceu.getBoundingClientRect(), [x0, y0, x1, y1] = desenho.limites;
  const k = Math.min((r.width * 0.84) / Math.max(x1 - x0, 1e-6), (r.height * 0.76) / Math.max(y1 - y0, 1e-6));
  const tela = (p: [number, number]): [number, number] => [r.width / 2 + (p[0] - (x0 + x1) / 2) * k, r.height / 2 + (p[1] - (y0 + y1) / 2) * k];
  const junta = Math.min(1.15, desenho.passo * k * 0.2);
  porNo = desenho.nos.map(() => new Path2D());
  lugares = desenho.nos.map((n) => tela([n.x, n.y]));
  for (const t of desenho.tracos) {
    const de = tela(t.de), ate = tela(t.ate);
    for (const c of [escrita, porNo[t.no]]) { c.moveTo(...de); c.lineTo(...ate); }
    if (!t.solto) { juntas.moveTo(ate[0] + junta, ate[1]); juntas.arc(ate[0], ate[1], junta, 0, 7); }
  }
}

function ajustarCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, 2), r = ceu.getBoundingClientRect();
  ceu.width = r.width * dpr; ceu.height = r.height * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  prepararEscrita();
  pintar();
}

/** As linhas paradas e o brilho são pintados uma vez só; a animação só desenha por cima o que está aceso. */
function pintarFundo(): HTMLCanvasElement {
  const f = document.createElement('canvas'), c = f.getContext('2d')!, cor = paleta(), dpr = Math.min(devicePixelRatio || 1, 2);
  f.width = ceu.width; f.height = ceu.height;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.lineCap = c.lineJoin = 'round'; c.lineWidth = 1;
  c.strokeStyle = c.fillStyle = cor.linha;
  if (cor.brilho) { c.shadowColor = cor.brilho; c.shadowBlur = 9 * dpr; }
  c.stroke(escrita);
  c.shadowBlur = 0;
  c.fill(juntas);
  return f;
}

function pintar() {
  const r = ceu.getBoundingClientRect();
  g.clearRect(0, 0, r.width, r.height);
  if (!desenho) return;
  const cor = paleta();
  fundo ??= pintarFundo();
  g.drawImage(fundo, 0, 0, r.width, r.height);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = g.fillStyle = cor.luz;
  lugares.forEach(([x, y], i) => {
    const luz = aceso.get(i) ?? 0;
    if (luz > 0.02) {
      g.globalAlpha = Math.min(1, luz * 1.3); g.lineWidth = 1 + luz * 0.6;
      g.stroke(porNo[i]);
      g.globalAlpha = luz * 0.3;
      g.beginPath(); g.arc(x, y, 5 + luz * 6, 0, 7); g.fill();
    }
    g.globalAlpha = 1; g.fillStyle = luz > 0.05 ? cor.luz : cor.linha;
    g.beginPath(); g.arc(x, y, 2.2 + luz * 1.4, 0, 7); g.fill();
    g.fillStyle = cor.luz;
  });
}

/** Endereço com o código: um arquivo só fica em #c=, vários ficam em #p=. */
const endereco = () => (arquivos.length === 1 ? '#c=' + codificar(arquivos[0].fonte) : '#p=' + codificar(JSON.stringify(arquivos.map((a) => [a.nome, a.fonte]))));

let animacao = 0, execucao = 0;
/** Mostra a pergunta embaixo da saída e espera a resposta. Se outro programa começar antes, a promessa fica sem resposta. */
function perguntar(texto: string, ate: Resultado): Promise<string | null> {
  saida.classList.remove('erro', 'ok');
  saida.innerHTML = ate.saida.map(esc).join('\n');
  const f = document.createElement('form'), rotulo = document.createElement('label'), campo = document.createElement('input'), ok = document.createElement('button');
  f.id = 'pergunta'; campo.id = 'resposta'; campo.autocomplete = 'off';
  rotulo.htmlFor = 'resposta'; rotulo.textContent = texto || 'Resposta:';
  ok.textContent = 'Responder';
  f.append(rotulo, campo, ok); saida.append(f);
  saida.scrollTop = saida.scrollHeight;
  campo.focus({ preventScroll: true });
  return new Promise((responder) => { f.onsubmit = (e) => { e.preventDefault(); responder(campo.value); }; });
}

async function rodar() {
  const vez = ++execucao;
  cancelAnimationFrame(animacao);
  const fonte = arquivos[0].fonte;
  if (!expedicao) history.replaceState(null, '', endereco());
  try { desenho = desenharEspiral(Parser.analisar(fonte)); } catch { desenho = null; }
  prepararEscrita();
  if (expedicao) return verificar(fonte);
  const origem = { arquivo: arquivos[0].nome, ler: lerAba };
  const respostas: (string | null)[] = [];
  let r = executar(fonte, { ...origem, respostas: [] });
  if (r.pergunta !== null) {
    pintar();
    r = await executarPerguntando(fonte, origem, async (texto, ate) => { const resposta = await perguntar(texto, ate); respostas.push(resposta); return resposta; });
    if (vez !== execucao) return;
  }
  saida.classList.remove('ok');
  saida.classList.toggle('erro', !!r.erro);
  const linhas = r.saida.map(esc).join('\n');
  saida.innerHTML = r.erro
    ? (linhas ? linhas + '\n' : '') + esc(r.erro.message)
    : (linhas || '<span class="meta">(nada foi mostrado)</span>') + `\n<span class="meta">${r.totalPassos} passos${r.truncado ? ' · linha do tempo resumida' : ''}</span>`;
  ultimo = r; medir = { fonte, respostas }; preencherDetalhes();
  if (painel === 'perfil') mostrarPerfil();
  animar(r.passos);
}

async function rodarWasm() {
  execucao++;
  const fonte = arquivos[0].fonte;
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
  const comparacao = (vm.erro?.message ?? null) !== w.erro || w.saida.join('\n') !== vm.saida.join('\n')
    ? 'a VM deu outro resultado'
    : `máquina virtual ${fmt(tVm)} · WebAssembly ${fmt(tW)}${vezes > 1 ? ` · ${vezes}× mais rápido` : ''}`;
  saida.innerHTML = (w.erro ? (linhas ? linhas + '\n' : '') + esc(w.erro) : linhas || '<span class="meta">(nada foi mostrado)</span>')
    + `\n<span class="meta">${comparacao} · módulo de ${w.bytes} bytes</span>`;
}

let ultimo: Resultado | null = null, painel = '';
/** O programa que a aba Desempenho mede quando é aberta, com as respostas já dadas. */
let medir: { fonte: string; respostas: (string | null)[] } | null = null;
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
/** Roda de novo sem gravar a linha do tempo, que pesaria na medida, e mostra onde o tempo foi gasto. */
function mostrarPerfil() {
  if (!medir) return;
  const { fonte, respostas } = medir, p = executar(fonte, { arquivo: arquivos[0].nome, ler: lerAba, respostas, gravar: false, perfil: true }).perfil;
  if (!p) return;
  const fontes = new Map(arquivos.map((a) => [a.nome, a.fonte.split('\n')]));
  const parte = (v: number) => `${(p.ms ? (100 * v) / p.ms : 0).toFixed(1)}%`;
  const item = (l: string, cod: string, v: string, ms: number) => `<li style="--parte:${parte(ms)}"><span class="l">${l}</span><span class="cod">${esc(cod)}</span><span class="v">${v}</span><span class="p">${parte(ms).replace('.', ',')}</span></li>`;
  const vezes = (n: number) => `${n.toLocaleString('pt-BR')}×`;
  $('perfil-resumo').textContent = `${p.ms.toFixed(p.ms < 10 ? 1 : 0).replace('.', ',')} ms na máquina virtual`;
  $('perfil-linhas').innerHTML = p.linhas.slice(0, 8).map((l) => item(String(l.linha), (fontes.get(l.arquivo ?? arquivos[0].nome)?.[l.linha - 1] ?? '').trim(), vezes(l.vezes), l.ms)).join('');
  $('perfil-titulo').hidden = p.funcoes.length < 2;
  $('perfil-funcoes').innerHTML = p.funcoes.length < 2 ? '' : p.funcoes.slice(0, 8).map((f) => item(f.linha ? String(f.linha) : '', f.nome, vezes(f.chamadas), f.proprio)).join('');
}
function abrirPainel(nome: string) {
  painel = painel === nome ? '' : nome;
  $('det').hidden = !painel;
  document.querySelectorAll<HTMLElement>('#det-abas button, #det > div').forEach((el) => el.classList.toggle('ativa', el.dataset.p === painel));
  if (painel === 'perfil') mostrarPerfil();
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
  execucao++;
  arquivos = [{ nome: `${m.id}.esp`, fonte: m.codigoInicial }]; abrirAba(0);
  saida.className = ''; saida.innerHTML = '<span class="meta">Escreva o código e clique em Verificar.</span>';
  try { desenho = desenharEspiral(Parser.analisar(codigo.value)); } catch { desenho = null; }
  prepararEscrita(); aceso.clear(); pintar();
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
  } else { $('diario').hidden = true; carregar(EXEMPLOS[exemplo]); }
}
$('modo').onclick = alternarModo;
$('m-dica').onclick = () => { $('m-dica-txt').hidden = !$('m-dica-txt').hidden; };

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

let exemplo = 0;
function carregar(abas: Aba[]) {
  arquivos = abas.map((a) => ({ ...a })); abrirAba(0); void rodar();
}
const guardar = () => { arquivos[aberta].fonte = codigo.value; atualizarRealce(); };
codigo.addEventListener('input', guardar);
codigo.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); void rodar(); }
  if (e.key === 'Tab') {
    e.preventDefault();
    const i = codigo.selectionStart;
    codigo.setRangeText('  ', i, codigo.selectionEnd, 'end'); guardar();
  }
});
$('rodar').onclick = () => { void rodar(); };
$('wasm').onclick = () => { void rodarWasm(); };
$('exemplo').onclick = () => { exemplo = (exemplo + 1) % EXEMPLOS.length; carregar(EXEMPLOS[exemplo]); };
$('compartilhar').onclick = async () => {
  const url = location.origin + location.pathname + endereco();
  try { await navigator.clipboard.writeText(url); aviso('Link copiado'); } catch { history.replaceState(null, '', url); aviso('Link na barra de endereço'); }
};
$('tema').onclick = () => {
  const noite = !noturno();
  if (noite) document.documentElement.dataset.tema = 'noite'; else delete document.documentElement.dataset.tema;
  fundo = null;
  try { localStorage.setItem('espiral-tema', noite ? 'noite' : 'dia'); } catch { /* sem armazenamento */ }
  pintar();
};
addEventListener('resize', ajustarCanvas);

if (location.hash === '#expedicao') queueMicrotask(alternarModo);
function abasDoEndereco(): Aba[] | null {
  const [tipo, dados] = [location.hash.slice(0, 3), location.hash.slice(3)];
  try {
    if (tipo === '#c=') return [{ nome: 'compartilhado.esp', fonte: decodificar(dados) }];
    if (tipo !== '#p=') return null;
    const lista = JSON.parse(decodificar(dados)) as [string, string][];
    return lista.length ? lista.map(([nome, fonte]) => ({ nome: String(nome), fonte: String(fonte) })) : null;
  } catch { return null; }
}
const compartilhado = abasDoEndereco();
ajustarCanvas();
carregar(compartilhado ?? EXEMPLOS[0]);
