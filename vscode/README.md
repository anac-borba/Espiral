# Espiral para VS Code

Suporte completo à [linguagem Espiral](https://github.com/anac-borba/Espiral), uma linguagem de programação em português inspirada em Outer Wilds.

- **Cores** para o código, com destaque para o loop temporal (`ciclo`, `lembrar`, `supernova`), os valores quânticos e os sinais.
- **Erros enquanto você digita**: erros de sintaxe e de tipo aparecem sublinhados antes de rodar, como `não dá para usar "-" com texto e número`, ou quando uma variável criada dentro de um ciclo é usada depois dele.
- **Autocompletar** de palavras-chave, funções prontas, variáveis do arquivo e métodos de listas e textos.
- **Dicas ao passar o mouse** e **ir para a definição** (F12).
- **Formatação** do documento (Shift+Alt+F).
- Comando **Espiral: rodar o arquivo atual**, que mostra a saída num painel.

Tudo isso vem de um servidor de linguagem (LSP), que também funciona em outros editores: `node dist/servidor.js --stdio`.

```
lembrar descobertas = []
ciclo ate tamanho(descobertas) == 3
  ...
fim
```
