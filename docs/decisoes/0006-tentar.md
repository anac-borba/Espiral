# 6. Erros capturados com `tentar` e `capturar`

**Situação:** aceita

## Contexto
Qualquer erro encerrava o programa inteiro, até uma conversão de texto em número que falhasse. Um tratamento de erros precisa conviver com o que já muda o caminho da execução: `supernova`, `escapar`, o sol que explode sozinho e as tarefas dos sinais.

## Decisão
`tentar ... capturar erro ... fim` executa o primeiro bloco e, se algo der errado, continua no segundo. `erro` é um objeto comum com `mensagem` e `linha`, e o nome é opcional.

- A máquina virtual guarda, em cada tarefa, uma pilha de tentativas com o quadro, a altura da pilha, os ciclos e o ambiente para onde voltar.
- `supernova`, `escapar` e a explosão do sol não são erros: atravessam o `tentar`.
- O limite total de passos e o "silêncio no sistema solar" não podem ser capturados.

## Alternativas consideradas
- **Devolver o erro como valor** (como em Go ou Rust): mais explícito, mas exigiria mudar toda a biblioteca padrão e os programas existentes.
- **Capturar também o limite de passos:** um laço infinito com `tentar` dentro nunca terminaria e travaria a página.
- **Escopo próprio para o bloco:** só `ciclo` e funções criam escopo na linguagem, e `se` e `para` não. O `tentar` segue os dois últimos.

## Consequências
- `tentar` e `capturar` viram palavras reservadas, então programas que usavam esses nomes em variáveis ou funções precisam trocá-los.
- O nome do erro não pode ser `e`, que já é o operador lógico.
- Uma sonda trata os próprios erros: um `tentar` em volta de `transmitir` não captura o que acontece dentro dela.
- A mensagem capturada fica em português, mesmo com `--en`.
- No começo, programas com `tentar` rodavam só na máquina virtual. Desde a [decisão 10](0010-funcoes-e-tentar-no-webassembly.md), também compilam para WebAssembly.
