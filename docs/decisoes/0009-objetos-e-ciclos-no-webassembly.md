# 9. Objetos e ciclos no WebAssembly

**Situação:** aceita

## Contexto
Números, textos e listas já compilavam (decisão 8). Faltava o que dá identidade à linguagem: os ciclos. Eles têm três regras difíceis de copiar: variáveis que somem no fim da volta, `lembrar` que só vale na primeira vez e o sol, que explode depois de uma quantidade exata de passos.

## Decisão
**Um objeto é uma estrutura com lugares fixos.** Os campos fazem parte do tipo, na ordem em que aparecem no código. Ler um campo vira uma instrução, sem procurar pelo nome. Um objeto que ganha campos depois de criado, ou uma lista com objetos de campos diferentes, continua na máquina virtual.

**As variáveis da volta não são apagadas.** O compilador confere que nenhuma é lida antes de ser criada de novo na volta seguinte. Quando não dá para ter certeza, o programa é recusado.

**`lembrar` tem uma marca** que dura tanto quanto a variável: o programa inteiro ou uma chamada da função.

**O sol explode só na máquina virtual.** O módulo conta passos sempre a mais, nunca a menos. Se um ciclo chega perto do limite, a execução é abandonada e o programa recomeça na máquina virtual. Como a saída fica guardada até o fim, ninguém vê a troca.

## Alternativas consideradas
- **Contar os passos igual à máquina virtual dentro do módulo:** a explosão pode acontecer dentro de uma função chamada pelo ciclo, e voltar de lá pede exceções do WebAssembly, que navegadores ainda tratam de formas diferentes.
- **Objetos como dicionários do JavaScript:** aceitaria campos novos a qualquer momento, mas cada leitura sairia do módulo.

## Consequências
- A simulação de 100 planetas em 1.000 ciclos ficou 96 vezes mais rápida.
- Em programas com ciclos, cada instrução tem o custo de um contador.
- Os sorteios de `aleatorio` usam o mesmo gerador e a mesma semente nos dois lados.
- Os programas sorteados dos testes agora têm objetos, ciclos, `lembrar`, `supernova` e `escapar`. Além dos 600 de cada execução, 4.000 foram comparados na criação: todos deram a mesma saída, e um mudou só o número da linha no erro de memória cheia.
