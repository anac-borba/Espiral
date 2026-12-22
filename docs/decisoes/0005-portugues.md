# 5. Palavras-chave em português, com ou sem acento

**Situação:** aceita

## Contexto
A linguagem é pensada para quem fala português, inclusive quem está aprendendo a programar. Exigir ou proibir acentos vira fonte de erro boba.

## Decisão
As palavras-chave são em português (`se`, `senao`, `enquanto`, `func`, `fim`...), e o analisador léxico aceita as duas formas (`senão` e `senao`, `até` e `ate`). As mensagens de erro são em português, apontam a linha e sugerem o nome mais parecido quando um nome parece digitado errado.

## Alternativas consideradas
- **Palavras-chave em inglês:** mais familiar para quem já programa, mas foge da proposta.
- **Só sem acento:** obrigaria a escrever errado.

## Consequências
- Nomes de variáveis também aceitam acentos.
- A extensão do VS Code e o realce do playground tratam as duas formas.
- A sugestão de nomes compara sem acento, então `funcao` sugere `função` e vice-versa.
