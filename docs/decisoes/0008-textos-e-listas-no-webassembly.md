# 8. Textos e listas no WebAssembly

**Situação:** aceita

## Contexto
Só programas com números compilavam para WebAssembly. Textos e listas aparecem em quase todo programa, e a linguagem não declara tipos, mas o WebAssembly exige um tipo para cada valor.

## Decisão
**Tipos descobertos antes de compilar.** O compilador acompanha o uso de cada variável e dá a ela um único tipo: número, lógico, texto ou lista de um tipo só. Se não conseguir, recusa com o motivo e a linha, e o programa roda na máquina virtual.

**Textos são os do JavaScript**, guardados como referência externa (`externref`). Juntar, comparar e fatiar são funções que o módulo importa.

**Listas ficam dentro do módulo**, com a coleta de lixo do WebAssembly (WasmGC): uma estrutura com o tamanho e um vetor que dobra quando enche. Funções curtas passadas a `mapear`, `filtrar`, `reduzir` e `ordenar` são escritas direto no laço, sem chamada.

## Alternativas consideradas
- **Guardar tudo na memória do módulo:** funciona em navegadores antigos, mas exige escrever um coletor de lixo e refazer maiúsculas, acentos e emojis.
- **Listas também no JavaScript:** mais simples, mas cada leitura de posição sairia do módulo, e o ganho de velocidade se perderia.
- **Um valor genérico com o tipo dentro:** aceitaria listas misturadas e objetos, com uma conferência de tipo em cada operação.

## Consequências
- Programas com listas pedem Chrome 119, Firefox 120, Safari 18.2 ou mais novos. Os outros continuam compilando para navegadores antigos.
- Textos ganham menos velocidade que números e listas, porque cada operação sai do módulo.
- Uma variável que muda de tipo ou que pode ser usada antes de ser criada deixa o programa na máquina virtual.
- Descobrir os tipos custa cerca de 0,3 ms a mais por programa, o que pesa nos que terminam em poucos milissegundos.
- Os testes comparam a saída e o erro com os da máquina virtual, inclusive em programas sorteados com sementes fixas.
