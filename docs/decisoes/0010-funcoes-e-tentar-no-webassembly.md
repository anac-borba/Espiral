# 10. Funções guardadas e `tentar` no WebAssembly

**Situação:** aceita

## Contexto
Objetos e ciclos já compilavam (decisão 9). Duas partes comuns da linguagem ainda mandavam o programa inteiro para a máquina virtual: guardar uma função em uma variável e tratar um erro.

## Decisão
**Uma função guardada é uma estrutura** com o endereço do código e, junto, o que ela usa da função em volta. Quem chama só conhece o endereço. A própria função abre o resto.

**Uma variável que duas funções enxergam mora numa caixa.** Um contador que devolve a função `proximo` precisa que `n` continue vivo depois que `contador` termina, e que as duas vejam o mesmo valor. Só essas variáveis pagam pela caixa.

**Os erros usam as exceções do WebAssembly.** Eles já saíam do JavaScript como exceções, então o `tentar` só precisa segurá-las. O limite de passos passa direto, como na máquina virtual.

**Quando a pilha estoura, o programa recomeça na máquina virtual**, que sabe a linha certa.

## Alternativas consideradas
- **Copiar o valor em vez de usar caixa:** mais rápido, mas o contador ficaria sempre em 1.
- **Devolver um código de erro em cada operação:** funciona em qualquer navegador, e deixa mais lento todo programa que não usa `tentar`.
- **A forma nova das exceções (`try_table`):** é a recomendada hoje, mas só existe nos navegadores mais recentes. A anterior funciona em todos.

## Consequências
- Chamar 300 mil vezes um contador guardado ficou cerca de 160 vezes mais rápido.
- Capturar um erro não fica mais rápido: com 20 mil erros seguidos, os dois levam quase o mesmo tempo, porque cada exceção atravessa a fronteira com o JavaScript.
- Comparar duas funções, mostrar uma função na tela e usar numa função guardada uma variável que nasce a cada volta de um ciclo continuam na máquina virtual.
- Os programas sorteados dos testes agora têm funções guardadas e `tentar`. Na criação, 9.000 foram comparados. Dos 8.895 que compilaram, dois deram outro texto para a pilha estourada, e foi por isso que esse caso passou a recomeçar na máquina virtual.
