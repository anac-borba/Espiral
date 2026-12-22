// Conversa com a sessão de depuração como o VS Code faria, pelo protocolo de depuração.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { SessaoEspiral } = createRequire(import.meta.url)('../dist/sessao.js');

const PROGRAMA = `total = 0
para i de 1 ate 3
  total = total + i
fim
mostrar("total: {total}")
mostrar(nada_aqui)
`;

function sessao() {
  const msgs = [];
  const s = new SessaoEspiral((m) => msgs.push(m), () => PROGRAMA);
  let seq = 1;
  const pedir = (command, args) => { const antes = msgs.length; s.receber({ seq: seq++, type: 'request', command, arguments: args }); return msgs.slice(antes); };
  return { pedir, msgs };
}
const evento = (ms, nome) => ms.find((m) => m.type === 'event' && m.event === nome);
const resposta = (ms) => ms.find((m) => m.type === 'response');

test('para na entrada, nos pontos de parada, mostra variáveis e anda para trás', () => {
  const { pedir } = sessao();
  assert.ok(resposta(pedir('initialize', {})).body.supportsStepBack);
  assert.ok(resposta(pedir('launch', { programa: 'soma.esp' })).success);
  pedir('setBreakpoints', { source: { path: 'soma.esp' }, breakpoints: [{ line: 3 }] });
  assert.equal(evento(pedir('configurationDone'), 'stopped').body.reason, 'entry');

  const linha = () => resposta(pedir('stackTrace', { threadId: 1 })).body.stackFrames[0].line;
  const vars = () => Object.fromEntries(resposta(pedir('variables', { variablesReference: 1 })).body.variables.map((v) => [v.name, v.value]));
  assert.equal(linha(), 1);

  assert.equal(evento(pedir('continue', { threadId: 1 }), 'stopped').body.reason, 'breakpoint');
  assert.equal(linha(), 3);
  assert.equal(vars().i, '1');
  pedir('continue', { threadId: 1 });
  assert.equal(vars().i, '2');
  assert.equal(vars().total, '1');

  // Para trás: volta ao ponto de parada anterior, com as variáveis daquele momento.
  pedir('reverseContinue', { threadId: 1 });
  assert.equal(vars().i, '1');
  assert.equal(resposta(pedir('evaluate', { expression: 'total' })).body.result, '0');
});

test('mostra a saída e para no erro como uma exceção, depois encerra', () => {
  const { pedir } = sessao();
  pedir('initialize', {});
  pedir('launch', { programa: 'soma.esp', pararNaEntrada: false });
  pedir('setBreakpoints', { breakpoints: [] });
  const ms = pedir('configurationDone');
  const textos = ms.filter((m) => m.event === 'output').map((m) => m.body.output).join('');
  assert.match(textos, /total: 6/);
  assert.match(textos, /nada_aqui/);
  const parada = evento(ms, 'stopped');
  assert.equal(parada.body.reason, 'exception');
  assert.equal(resposta(pedir('stackTrace', { threadId: 1 })).body.stackFrames[0].line, 6);
  assert.ok(evento(pedir('continue', { threadId: 1 }), 'terminated'));
});

test('avisa quando o arquivo não abre', () => {
  const msgs = [];
  const s = new SessaoEspiral((m) => msgs.push(m), () => { throw new Error('sem arquivo'); });
  s.receber({ seq: 1, type: 'request', command: 'launch', arguments: { programa: 'x.esp' } });
  assert.equal(msgs[0].success, false);
});

test('passo a passo anda uma instrução e volta', () => {
  const { pedir } = sessao();
  pedir('initialize', {});
  pedir('launch', { programa: 'soma.esp' });
  pedir('setBreakpoints', { breakpoints: [] });
  pedir('configurationDone');
  const linha = () => resposta(pedir('stackTrace', { threadId: 1 })).body.stackFrames[0].line;
  pedir('next', { threadId: 1 });
  assert.equal(linha(), 2);
  pedir('next', { threadId: 1 });
  assert.equal(linha(), 3);
  pedir('stepBack', { threadId: 1 });
  assert.equal(linha(), 2);
});
