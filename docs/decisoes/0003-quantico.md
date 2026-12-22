# 3. Valores quânticos como superposição explícita

**Situação:** aceita

## Contexto
A linguagem tem valores "em superposição", que só se definem quando observados. A semântica precisa ser previsível e testável.

## Decisão
`quantico [a, b, c]` cria um valor com várias possibilidades. Operações entre valores quânticos combinam todas as possibilidades (produto cartesiano). `observar` escolhe uma delas com um gerador de números pseudoaleatórios com semente (mulberry32).

## Alternativas consideradas
- **Probabilidades com pesos:** mais fiel à física, mas complica a explicação e os testes.
- **Sortear na criação:** perderia a graça de fazer contas com todas as possibilidades antes de observar.

## Consequências
- Com a mesma semente, o programa dá sempre o mesmo resultado, então os testes são estáveis.
- O número de possibilidades pode crescer rápido em contas encadeadas entre vários valores quânticos. Hoje não há limite, e um teto fica como melhoria futura.
- O texto mostra a superposição de forma legível: `⟨a | b⟩`.
