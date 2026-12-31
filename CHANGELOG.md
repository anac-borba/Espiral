# Mudanças

Todas as versões do projeto, da mais nova para a mais antiga.

## Próxima versão

- Funções guardadas em variáveis, funções dentro de funções e `tentar` compilam para WebAssembly ([decisão 10](docs/decisoes/0010-funcoes-e-tentar-no-webassembly.md)).
- Correção: um programa que passava um objeto cada vez maior para texto prendia a página. O total de texto montado a partir de listas e objetos agora tem um limite, com um erro que diz a linha.
- Espiral redesenhada: em vez de pó, linhas finas e irregulares que se cruzam a cada instrução. As proporções seguem as paredes de escrita dos Nomai em Outer Wilds: volta e meia, letras que diminuem até o centro e um bloco para cada resposta, sempre do lado de fora.
- A animação do playground ficou mais leve: as linhas paradas são pintadas uma vez só. O trecho em execução acende em laranja, e o mesmo programa dá sempre o mesmo desenho.
- Correção: `sintonizar ""` (frequência com nome vazio) congelava a página para sempre. Achado pelo ataque novo com programas aleatórios.
- Ataque com programas aleatórios (fuzzing) a cada mudança e em volume maior toda semana. Ele confere que nenhum erro do JavaScript escapa, que o WebAssembly e a máquina virtual concordam e que formatar não muda o resultado. Para repetir uma falha: `npm run ataque -- 1 SEMENTE`.
- Correção: um laço vazio (`enquanto verdadeiro` seguido de `fim`) congelava a página para sempre, porque só linhas de dentro do laço contavam como passo.
- Correção: chamar `tamanho()`, `texto()` e outras funções da biblioteca sem argumentos quebrava o programa com um erro do JavaScript.
- Correção: gravar a linha do tempo de um programa com lista grande deixou de travar (de 35 s para menos de 0,1 s num teste com 100 mil itens), porque só os primeiros 80 caracteres de cada valor são montados.
- Correção: o limite de 200 funções transmitidas contava também as que já tinham terminado.
- Listas acima de 10 milhões de itens, textos acima de 100 milhões de letras e código aninhado demais dão um erro com a linha, em vez de derrubar a aba. As mesmas mensagens valem no WebAssembly.
- "A memória acabou" agora diz a linha e pode ser capturada com `tentar`.
- `maximo`, `minimo`, `soma` e `media` aceitam listas de um milhão de itens.
- Espaços especiais copiados da internet deixaram de ser "caractere inesperado".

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
