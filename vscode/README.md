# Espiral para VS Code

Suporte completo à [linguagem Espiral](https://github.com/anac-borba/Espiral), uma linguagem de programação em português inspirada em Outer Wilds.

- **Cores** para o código, com destaque para o loop temporal (`ciclo`, `lembrar`, `supernova`), os valores quânticos e os sinais.
- **Erros enquanto você digita**: erros de sintaxe e de tipo aparecem sublinhados antes de rodar, como `não dá para usar "-" com texto e número`, ou quando uma variável criada dentro de um ciclo é usada depois dele.
- **Autocompletar** de palavras-chave, funções prontas, variáveis do arquivo e métodos de listas e textos.
- **Dicas ao passar o mouse** e **ir para a definição** (F12).
- **Formatação** do documento (Shift+Alt+F).
- Comando **Espiral: rodar o arquivo atual**, que mostra a saída num painel.
- **Depurador** (F5): pontos de parada, passo a passo, as variáveis de cada momento e o número da volta do ciclo. Como a Espiral grava a execução, o depurador também **anda para trás** (botões de voltar um passo e de voltar até o ponto de parada anterior). Um erro para o depurador na linha em que aconteceu.

Para instalar, procure **Espiral** nas extensões do VS Code ou abra a [página no Marketplace](https://marketplace.visualstudio.com/items?itemName=anac-borba.espiral-linguagem).

Tudo isso vem de um servidor de linguagem (LSP), que também funciona em outros editores: `node dist/servidor.js --stdio`.

```
lembrar descobertas = []
ciclo ate tamanho(descobertas) == 3
  ...
fim
```
