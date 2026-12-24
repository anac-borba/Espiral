# Como contribuir

Correções, exemplos novos e ideias para a linguagem são bem-vindos.

## Preparar o ambiente

```
npm ci
npm run typecheck
npm test
```

A extensão do VS Code fica em `vscode/` e é testada com `npm install && npm test` dentro dessa pasta.

## Antes de abrir um pull request

- Toda mudança na linguagem vem com teste. Erro novo precisa de teste que mostre a mensagem e a sugestão.
- Exemplos novos ficam em `exemplos/` e precisam rodar sem erro.
- Descreva no pull request o que muda para quem escreve programas em Espiral.

## Relatar problemas

Use as issues. Para falhas de segurança, siga o [SECURITY.md](SECURITY.md). Este projeto segue o [código de conduta](CODE_OF_CONDUCT.md).
