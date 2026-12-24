# 7. Arquivos importados e perguntas

**Situação:** aceita

## Contexto
Todo programa precisava caber em um arquivo e não havia como receber dados de quem usa. As duas coisas precisam funcionar no terminal, no playground e no VS Code. A máquina virtual é síncrona, e uma página não pode parar para esperar uma resposta.

## Decisão
**`importar "arquivo.esp"`** só aparece fora de blocos e funções, com o caminho escrito como texto fixo. Todos os arquivos são lidos e compilados antes de o programa começar. Cada um roda uma vez, com variáveis próprias, e entrega o que foi criado fora de blocos.

**`perguntar(texto)`** devolve sempre um texto. No terminal, a leitura espera a linha. No playground e no VS Code, a execução para na pergunta e, com a resposta, o programa roda de novo do começo com todas as respostas anteriores. Como a semente é a mesma, tudo se repete igual até a pergunta seguinte.

## Alternativas consideradas
- **Trazer os nomes dentro de um objeto** (`planetas.procurar`): evita conflitos, mas exige mais uma palavra e deixa programas pequenos mais longos.
- **Permitir `importar` em qualquer lugar:** um arquivo faltando só apareceria no meio da execução, e o editor não saberia quais nomes existem.
- **Tornar a máquina virtual assíncrona:** mudaria todas as funções da biblioteca que chamam funções da linguagem, como `mapear`.

## Consequências
- Arquivo que falta, importação em círculo e nomes repetidos são avisados antes de qualquer linha rodar.
- Quem importa recebe uma cópia dos valores. As funções importadas continuam vendo as variáveis do próprio arquivo.
- A linha do tempo e o depurador mostram só o programa principal: uma chamada a uma função importada conta como um passo.
- Um programa com muitas perguntas repete o trabalho a cada resposta, dentro do mesmo limite de passos.
- `importar` vira palavra reservada. `perguntar` é uma função e pode ser redefinida.
- Quando a entrada acaba, `perguntar` dá um erro que `tentar` pode capturar.
