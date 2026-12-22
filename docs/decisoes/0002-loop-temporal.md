# 2. Como o loop temporal guarda e esquece valores

**Situação:** aceita

## Contexto
A ideia central, inspirada em Outer Wilds, é que tudo se perde no fim de cada volta, menos o que a pessoa decidiu lembrar. A regra precisa ser simples de explicar e fácil de verificar.

## Decisão
Cada volta do `ciclo` roda em um escopo novo, descartado no fim. `lembrar x = valor` cria a variável no escopo de fora do ciclo na primeira volta, e a linha é ignorada nas voltas seguintes. `supernova` encerra a volta, `escapar` sai do loop, e uma volta que passa de 220 mil passos termina sozinha com "o sol explodiu".

## Alternativas consideradas
- **Copiar e restaurar todo o estado do programa a cada volta:** caro e difícil de prever com objetos compartilhados.
- **Marcar variáveis como persistentes na declaração (como `static`):** menos claro do que uma palavra que se lê como uma ação.

## Consequências
- O verificador estático avisa quando uma variável criada dentro do ciclo é usada depois dele, sugerindo usar `lembrar`.
- O limite de passos impede loops infinitos de travar o navegador.
- O diário de bordo registra como cada volta terminou e o valor do que foi lembrado.
