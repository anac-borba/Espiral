# Mudanças

Todas as versões do projeto, da mais nova para a mais antiga.

## Próxima versão

- Acessibilidade: a página passa no axe (WCAG 2.1 AA) no celular e no computador, no claro e no escuro, e o CI barra qualquer problema novo.
- A saída do programa pode ser percorrida pelo teclado, e os textos verdes e laranja têm mais contraste.
- Tratamento de erros: `tentar ... capturar erro ... fim`, com `erro.mensagem` e `erro.linha`. `supernova` e `escapar` atravessam o bloco.
- `importar "arquivo.esp"` traz as funções e variáveis de outro arquivo. Erros dizem em que arquivo aconteceram.
- `perguntar("Seu nome?")` espera uma resposta, no terminal, no playground e no VS Code.
- Playground com vários arquivos em abas, também nos links compartilhados.
- Textos e listas também compilam para WebAssembly, com os mesmos resultados e as mesmas mensagens de erro da VM, agora com a linha. `exemplos/tradutor.esp` já compila.
- O terminal mostra cada linha na hora em que o programa a escreve.
- `tentar`, `capturar` e `importar` agora são palavras reservadas e não podem mais ser nomes de variáveis ou funções.

## 1.2.0 — 23/12/2026

- Mensagens de erro e avisos em inglês: `--en` ou `LANG=en_US` no terminal e automático no VS Code em inglês, com dicas como "Did you mean...?".
- Teste que confere a tradução de toda mensagem provocada pelos testes.

## 1.1.0 — 22/12/2026

- Compilação da parte numérica para WebAssembly binário, sem bibliotecas, cerca de 110× mais rápida que a VM. O que não é compilado roda na VM.
- `espiral programa.esp --wasm`, `npm run comparar-wasm` e o botão "WebAssembly ⚡" no playground, que roda nos dois e mostra os tempos.

## 1.0.0 — 22/12/2026

Primeira versão estável.

- Compilador para bytecode e máquina virtual próprios, com loop temporal (`ciclo`, `lembrar`, `supernova`), valores quânticos e sinais entre tarefas.
- Verificação de tipos, formatador, REPL e CLI.
- Playground com espiral de pó, linha do tempo que volta passo a passo, expedição em oito planetas, modo noturno e links compartilháveis.
- Extensão do VS Code 1.0.0 com diagnósticos, autocompletar, dicas e formatação.
- Biblioteca padrão de números, listas, textos e objetos, e erros que sugerem o nome certo.
- 50 testes, cobertura de 97%.
