import { executar, Parser, type Resultado } from '../src/index.ts';
import { desenharEspiral, type Desenho, type TipoNo } from '../src/espiral.ts';
import { PALAVRAS } from '../src/lexico.ts';
import sistemaSolar from '../exemplos/sistema-solar.esp';
import luaQuantica from '../exemplos/lua-quantica.esp';
import tradutor from '../exemplos/tradutor.esp';
import fibonacci from '../exemplos/fibonacci.esp';

const EXEMPLOS: [string, string][] = [
  ['Sistema solar · loop temporal', sistemaSolar],
  ['Lua quântica · superposição', luaQuantica],
  ['Tradutor · funções e textos', tradutor],
  ['Fibonacci · recursão', fibonacci],
];
const COR: Record<TipoNo, string> = {
  valor: '#ece6da', lembrar: '#e3a857', decisao: '#9fc7d9', laco: '#9fc7d9', ciclo: '#ff8a5b',
  funcao: '#b9a6ff', saida: '#b9d58a', quantico: '#d58ab4', 'fim-de-ciclo': '#ff6b5b', sinal: '#7fe8d4',
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const codigo = $<HTMLTextAreaElement>('codigo');
let resultado: Resultado | null = null;
let desenho: Desenho | null = null;
let passoAtual = -1;
let aba = 'saida';
let revelar = 1; // 0..1, animação de "escrita" da espiral

// ---------- realce de sintaxe ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function realcar(fonte: string): string {
  const re = /(#[^\n]*)|("(?:\\.|[^"\\])*"?)|(\b\d+(?:\.\d+)?\b)|([\p{L}_][\p{L}\d_]*)(\s*\()?/gu;
  let out = '', ultimo = 0;
  for (const m of fonte.matchAll(re)) {
    out += esc(fonte.slice(ultimo, m.index));
    const [tudo, comentario, texto, numero, nome, parentese] = m;
    if (comentario) out += `<span class="c">${esc(comentario)}</span>`;
    else if (texto) out += `<span class="s">${esc(texto)}</span>`;
    else if (numero) out += `<span class="n">${numero}</span>`;
    else if (nome) {
      const base = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const cls = base === 'quantico' || base === 'observar' ? 'q' : PALAVRAS.has(base) ? 'k' : parentese ? 'f' : '';
      out += (cls ? `<span class="${cls}">${esc(nome)}</span>` : esc(nome)) + (parentese ?? '');
    } else out += esc(tudo);
    ultimo = m.index! + tudo.length;
  }
  return out + esc(fonte.slice(ultimo)) + '\n';
}

function atualizarEditor() {
  $('realce').innerHTML = realcar(codigo.value);
  const n = codigo.value.split('\n').length;
  const linhaAtual = passoAtual >= 0 && resultado ? resultado.passos[passoAtual]?.linha : -1;
  $('numeros').innerHTML = Array.from({ length: n }, (_, i) => `<div class="${i + 1 === linhaAtual ? 'atual' : ''}">${i + 1}</div>`).join('');
  sincronizarRolagem();
}
function sincronizarRolagem() {
  $('realce').scrollTop = codigo.scrollTop;
  $('realce').scrollLeft = codigo.scrollLeft;
  $('numeros').scrollTop = codigo.scrollTop;
  posicionarFaixa();
}
function posicionarFaixa() {
  const f = $('faixa');
  const linha = passoAtual >= 0 && resultado && aba === 'tempo' ? resultado.passos[passoAtual]?.linha : 0;
  if (!linha) { f.style.display = 'none'; return; }
  f.style.display = 'block';
  f.style.top = `${16 + (linha - 1) * 23 - codigo.scrollTop}px`;
}

codigo.addEventListener('input', () => { atualizarEditor(); agendar(); });
codigo.addEventListener('scroll', sincronizarRolagem);
codigo.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const { selectionStart: a, selectionEnd: b } = codigo;
    codigo.setRangeText('  ', a, b, 'end');
    atualizarEditor();
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); rodar(true); }
});

// ---------- execução ----------
let temporizador = 0;
function agendar() { clearTimeout(temporizador); temporizador = window.setTimeout(() => rodar(false), 500); }

function rodar(animar: boolean) {
  const fonte = codigo.value;
  const t0 = performance.now();
  resultado = executar(fonte, { semente: animar ? (Date.now() % 100000) : 22 });
  const ms = performance.now() - t0;
  try { desenho = desenharEspiral(Parser.analisar(fonte)); } catch { /* mantém o desenho anterior se a sintaxe estiver quebrada */ }
  passoAtual = resultado.passos.length - 1;
  const est = $('estado');
  if (resultado.erro) {
    est.className = 'estado erro';
    est.textContent = resultado.erro.message;
  } else {
    est.className = 'estado';
    const ciclos = resultado.eventos.length;
    est.textContent = `Executou ${resultado.totalPassos.toLocaleString('pt-BR')} passos em ${ms.toFixed(1)} ms` +
      (ciclos ? ` · ${ciclos} ${ciclos === 1 ? 'ciclo' : 'ciclos'}` : '') + (resultado.truncado ? ' · gravação limitada aos primeiros 20 mil passos' : '');
  }
  if (animar) { revelar = 0; animarRevelacao(); }
  atualizarEditor();
  mostrarAba();
  desenhar();
}

function animarRevelacao() {
  const inicio = performance.now();
  const quadro = (t: number) => {
    revelar = Math.min(1, (t - inicio) / 1100);
    desenhar();
    if (revelar < 1) requestAnimationFrame(quadro);
  };
  requestAnimationFrame(quadro);
}

// ---------- espiral ----------
const tela = $<HTMLCanvasElement>('tela');
let transformar = { s: 1, ox: 0, oy: 0 };
function desenhar() {
  const caixa = $('ceu').getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio);
  tela.width = caixa.width * dpr; tela.height = caixa.height * dpr;
  const g = tela.getContext('2d')!;
  g.scale(dpr, dpr);
  g.clearRect(0, 0, caixa.width, caixa.height);
  if (!desenho) return;
  const [x0, y0, x1, y1] = desenho.limites, pad = 46;
  const s = Math.min((caixa.width - 2 * pad) / (x1 - x0 || 1), (caixa.height - 2 * pad - 24) / (y1 - y0 || 1));
  transformar = { s, ox: caixa.width / 2 - ((x0 + x1) / 2) * s, oy: caixa.height / 2 - ((y0 + y1) / 2) * s - 6 };
  const P = (x: number, y: number): [number, number] => [transformar.ox + x * s, transformar.oy + y * s];
  g.lineCap = 'round'; g.lineJoin = 'round';

  // Traços, revelados aos poucos do centro para fora.
  for (const t of desenho.tracos) {
    const n = Math.max(2, Math.floor(t.pontos.length * revelar));
    g.strokeStyle = t.nivel === 0 ? 'rgba(227,168,87,.85)' : t.nivel === 1 ? 'rgba(227,168,87,.55)' : 'rgba(159,199,217,.45)';
    g.lineWidth = t.nivel === 0 ? 2.2 : t.nivel === 1 ? 1.5 : 1.1;
    g.beginPath();
    t.pontos.slice(0, n).forEach(([x, y], i) => { const [px, py] = P(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); });
    g.stroke();
  }
  // Pontos.
  const linhaAtual = passoAtual >= 0 && resultado ? resultado.passos[passoAtual]?.linha : -1;
  const visiveis = Math.ceil(desenho.nos.length * revelar);
  desenho.nos.slice(0, visiveis).forEach((no) => {
    const [px, py] = P(no.x, no.y), r = no.nivel === 0 ? 4.5 : no.nivel === 1 ? 3.6 : 3;
    if (no.linha === linhaAtual && aba === 'tempo') {
      g.fillStyle = 'rgba(227,168,87,.22)';
      g.beginPath(); g.arc(px, py, r + 9, 0, 7); g.fill();
    }
    g.fillStyle = COR[no.tipo];
    g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
    if (no.tipo === 'quantico') { g.strokeStyle = 'rgba(213,138,180,.6)'; g.lineWidth = 1; g.beginPath(); g.arc(px, py, r + 4, 0, 7); g.stroke(); }
  });
}
addEventListener('resize', desenhar);

// Tradutor: passar o mouse sobre um ponto mostra a linha de código.
function noPerto(ev: MouseEvent) {
  if (!desenho) return null;
  const r = tela.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
  let melhor = null, dist = 14;
  for (const no of desenho.nos) {
    const d = Math.hypot(transformar.ox + no.x * transformar.s - mx, transformar.oy + no.y * transformar.s - my);
    if (d < dist) { dist = d; melhor = no; }
  }
  return melhor ? { no: melhor, mx, my } : null;
}
tela.addEventListener('mousemove', (ev) => {
  const t = $('tradutor'), achado = noPerto(ev);
  if (!achado) { t.style.display = 'none'; tela.style.cursor = 'default'; return; }
  const linha = codigo.value.split('\n')[achado.no.linha - 1]?.trim() ?? '';
  t.innerHTML = `<b>linha ${achado.no.linha}</b>\n${esc(linha)}`;
  t.style.display = 'block';
  t.style.left = `${Math.min(achado.mx + 14, tela.clientWidth - 370)}px`;
  t.style.top = `${achado.my + 14}px`;
  tela.style.cursor = 'pointer';
});
tela.addEventListener('mouseleave', () => { $('tradutor').style.display = 'none'; });
tela.addEventListener('click', (ev) => {
  const achado = noPerto(ev);
  if (!achado || !resultado) return;
  const i = resultado.passos.findIndex((p) => p.linha === achado.no.linha);
  if (i >= 0) { passoAtual = i; trocarAba('tempo'); }
});

// ---------- abas ----------
document.querySelectorAll<HTMLButtonElement>('#abas button').forEach((b) => b.addEventListener('click', () => trocarAba(b.dataset.aba!)));
function trocarAba(nova: string) {
  aba = nova;
  document.querySelectorAll<HTMLButtonElement>('#abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === aba));
  mostrarAba();
  atualizarEditor();
  desenhar();
}

function mostrarAba() {
  const c = $('conteudo');
  if (!resultado) { c.innerHTML = ''; return; }
  if (aba === 'saida') {
    c.innerHTML = `<div class="saida">${resultado.saida.map(esc).join('\n') || '<span class="apagada">(o programa não mostrou nada)</span>'}${resultado.erro ? `\n<span style="color:#ff9b8a">${esc(resultado.erro.message)}</span>` : ''}</div>`;
  } else if (aba === 'tempo') mostrarLinhaDoTempo();
  else if (aba === 'diario') {
    c.innerHTML = resultado.diario.length
      ? `<div class="diario">${resultado.diario.map((d) => `<div class="entrada"><h4>Ciclo ${d.ciclo}<span>${{ normal: 'chegou ao fim da volta', supernova: 'terminou em supernova', sol: 'o sol explodiu', escapar: 'escapou do loop' }[d.fim]}</span></h4>${Object.entries(d.valores).map(([k, v]) => `<div>${esc(k)} = ${esc(v)}</div>`).join('') || '<div style="opacity:.5">nada foi lembrado</div>'}</div>`).join('')}</div>`
      : '<p class="saida apagada">Este programa não usa "ciclo". Experimente o exemplo do sistema solar.</p>';
  } else if (aba === 'guia') c.innerHTML = GUIA;
  else c.innerHTML = `<div class="bytecode">${esc(resultado.bytecode)}</div>`;
}

function mostrarLinhaDoTempo() {
  const c = $('conteudo'), r = resultado!;
  if (!r.passos.length) { c.innerHTML = '<p class="saida apagada">Nenhum passo gravado.</p>'; return; }
  const total = r.passos.length;
  const marcas = r.eventos.map((e) => `<span style="left:${(e.passo / Math.max(1, total - 1)) * 100}%" title="Ciclo ${e.ciclo}">${e.ciclo}</span>`).join('');
  c.innerHTML = `
    <div class="controles">
      <button id="tInicio" title="Início">⏮</button><button id="tVoltar" title="Passo anterior">◀</button>
      <button id="tAvancar" title="Próximo passo">▶</button><button id="tFim" title="Fim">⏭</button>
      <button id="tCiclo" title="Voltar ao começo do ciclo">↺ ciclo</button>
      <span class="info" id="tInfo"></span>
    </div>
    <div class="trilho"><input type="range" id="tTrilho" min="0" max="${total - 1}" value="${passoAtual}"><div class="marcas">${marcas}</div></div>
    <table id="tVars"></table>
    <div class="saida" id="tSaida" style="margin-top:12px"></div>`;
  const ir = (i: number) => { passoAtual = Math.max(0, Math.min(total - 1, i)); preencher(); atualizarEditor(); desenhar(); };
  $('tTrilho').addEventListener('input', (e) => ir(+(e.target as HTMLInputElement).value));
  $('tInicio').onclick = () => ir(0);
  $('tFim').onclick = () => ir(total - 1);
  $('tVoltar').onclick = () => ir(passoAtual - 1);
  $('tAvancar').onclick = () => ir(passoAtual + 1);
  $('tCiclo').onclick = () => {
    // Rebobina até o começo da volta atual (ou da anterior, se já estiver no começo).
    const anteriores = r.eventos.filter((e) => e.passo <= passoAtual);
    const alvo = anteriores.length ? (anteriores.at(-1)!.passo === passoAtual && anteriores.length > 1 ? anteriores.at(-2)! : anteriores.at(-1)!) : null;
    ir(alvo ? alvo.passo : 0);
  };
  const preencher = () => {
    const p = r.passos[passoAtual];
    ($('tTrilho') as HTMLInputElement).value = String(passoAtual);
    $('tInfo').textContent = `passo ${passoAtual + 1} de ${total}${p.ciclo ? ` · ciclo ${p.ciclo}` : ''} · linha ${p.linha}${p.funcao !== 'principal' ? ` · em ${p.funcao}()` : ''}`;
    const vars = Object.entries(p.vars);
    $('tVars').innerHTML = vars.length ? vars.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') : '<tr><td colspan="2" style="color:var(--fraco)">Nenhuma variável ainda.</td></tr>';
    $('tSaida').innerHTML = r.saida.map((s, i) => `<div class="${i < p.saida ? '' : 'apagada'}">${esc(s)}</div>`).join('');
  };
  preencher();
}

const GUIA = `<div class="guia">
<h3>O básico</h3><pre>nome = "Hearth"            <span class="c"># variáveis</span>
idade = 22
se idade >= 18 e nome != ""
  mostrar("Olá, {nome}!")  <span class="c"># {expr} dentro do texto</span>
senao
  mostrar("Ainda não.")
fim</pre>
<h3>Laços e funções</h3><pre>para i de 1 ate 10 passo 2
  mostrar(i)
fim
para planeta em ["Vale", "Mar"]
  mostrar(planeta.maiusculas())
fim
func dobro(x)
  retornar x * 2
fim
triplo = func(x) => x * 3</pre>
<h3>Loop temporal</h3><p>Um <code>ciclo</code> repete o bloco como um loop no tempo. Tudo o que for criado dentro da volta some no fim dela, menos o que for guardado com <code>lembrar</code>. <code>supernova</code> encerra a volta na hora e <code>escapar</code> sai do loop. Se uma volta passar de 220 mil passos, o sol explode sozinho.</p><pre>lembrar tentativas = 0
ciclo ate tentativas == 3
  tentativas += 1
  se tentativas < 3
    supernova
  fim
fim</pre>
<h3>Valores quânticos</h3><p>Um valor <code>quantico</code> está em todas as possibilidades ao mesmo tempo, e as contas acontecem em todas elas. <code>observar</code> escolhe uma, e a variável não muda mais. Um valor quântico não pode decidir um <code>se</code> sem ser observado.</p><pre>lua = quantico ["Gigante", "Mar", "Polo"]
mostrar(lua)              <span class="c"># ⟨"Gigante" | "Mar" | "Polo"⟩</span>
onde = observar lua</pre>
<h3>Funções prontas</h3><p>mostrar, tamanho, texto, numero, tipo, intervalo, possibilidades, eh_quantico, arredondar, raiz, absoluto, minimo, maximo, piso, chaves, aleatorio, ciclo_atual. Listas têm adicionar, remover, contem, posicao, juntar, ordenar, inverter, mapear, filtrar e reduzir; textos têm maiusculas, minusculas, aparar, contem, dividir e trocar.</p>
</div>`;

// ---------- início ----------
const sel = $<HTMLSelectElement>('exemplos');
EXEMPLOS.forEach(([nome], i) => sel.add(new Option(nome, String(i))));
sel.addEventListener('change', () => { codigo.value = EXEMPLOS[+sel.value][1]; codigo.scrollTop = 0; rodar(true); });
$('rodar').addEventListener('click', () => rodar(true));
codigo.value = EXEMPLOS[0][1];
rodar(true);
