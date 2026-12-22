# 1. Compilar para bytecode em vez de interpretar a árvore

**Situação:** aceita

## Contexto
A linguagem precisa de recursos que dependem de controlar a execução instrução por instrução: o depurador que volta no tempo, o limite de passos de cada volta do ciclo ("o sol explodiu") e a troca entre tarefas dos sinais.

## Decisão
O código passa por analisador léxico, parser de descida recursiva e árvore sintática, e é compilado para bytecode. Uma máquina virtual de pilha executa esse bytecode.

## Alternativas consideradas
- **Interpretar a árvore direto:** mais simples de começar, mas pausar no meio de uma expressão e retomar depois (para alternar tarefas) exigiria reescrever o interpretador em estilo de continuações.
- **Gerar JavaScript:** rápido, mas perderia o controle passo a passo e o limite de execução.

## Consequências
- Pausar e retomar é só guardar o ponteiro de instrução e a pilha de cada tarefa.
- Cada instrução pode ser gravada com a linha e as variáveis visíveis, o que alimenta a linha do tempo.
- O bytecode aparece no playground e na CLI (`--bytecode`), útil para explicar o compilador.
