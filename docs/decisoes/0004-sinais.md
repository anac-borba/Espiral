# 4. Sinais com concorrência cooperativa

**Situação:** aceita

## Contexto
Os sinais (`emitir`, `sintonizar`, `transmitir`) permitem que partes do programa conversem por frequências, como os sinais que o jogo capta no espaço. A execução precisa ser determinística para os testes e para o depurador.

## Decisão
`transmitir` cria uma tarefa com a própria pilha. A máquina virtual alterna entre as tarefas a cada três instruções, em ordem. `sintonizar` faz a tarefa dormir até alguém emitir naquela frequência. Se todas dormirem, o programa termina com "silêncio no sistema solar".

## Alternativas consideradas
- **Web Workers ou threads de verdade:** paralelismo real, mas execução não determinística e sem memória compartilhada simples.
- **Promessas e async/await:** exigiria tornar toda a máquina virtual assíncrona.

## Consequências
- O mesmo programa sempre intercala as tarefas na mesma ordem, então a linha do tempo mostra exatamente o que aconteceu.
- Detectar impasse (deadlock) é simples: nenhuma tarefa pronta para rodar.
- Não há ganho de velocidade com vários núcleos, o que não é objetivo da linguagem.
