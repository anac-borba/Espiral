# Espiral

[![Testes](https://github.com/anac-borba/Espiral/actions/workflows/testes.yml/badge.svg)](https://github.com/anac-borba/Espiral/actions/workflows/testes.yml)
![Cobertura 97%](https://img.shields.io/badge/cobertura-97%25-2ea44f)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)

*Read in English: [README.en.md](README.en.md)*

Linguagem de programação em português inspirada em **Outer Wilds**, feita do zero, com compilador, máquina virtual, verificação de tipos e extensão para o VS Code. Programas podem rodar dentro de um **loop temporal**, em que tudo se perde no fim de cada volta, menos o que você decide lembrar. Valores podem ficar em **superposição quântica** até alguém observá-los. E todo programa também é desenhado como uma **espiral** que se ramifica, como as conversas escritas que o jogo espalha pelo sistema solar.

**[Abrir o playground](https://anac-borba.github.io/Espiral/)** · **[Extensão para o VS Code](https://marketplace.visualstudio.com/items?itemName=anac-borba.espiral-linguagem)**

[![Prévia do vídeo: uma espiral de linhas finas que se escreve sozinha, um planeta do programa de exemplo e a poeira formando a espiral](docs/filme.gif)](https://anac-borba.github.io/video/espiral.mp4)

**[Assistir ao vídeo completo, com som (58 s)](https://anac-borba.github.io/video/espiral.mp4)**

```
lembrar descobertas = []
lembrar proximo = 0

ciclo ate tamanho(descobertas) == 3
  planeta = sistema[proximo]
  proximo += 1
  se nao planeta.agua
    supernova                     # a volta acaba aqui; o que foi lembrado continua
  fim
  descobertas.adicionar(planeta.nome)
fim
```

![O playground rodando um programa: a espiral acende passo a passo, a linha do tempo volta no tempo e o modo noturno](docs/demo.gif)

## A linguagem

### Loop temporal

`ciclo` repete um bloco como um loop no tempo. Cada volta começa num escopo novo: as variáveis criadas dentro dela desaparecem quando ela acaba. Só sobrevive o que foi guardado com `lembrar`, como o diário de bordo da nave.

| Palavra | O que faz |
| --- | --- |
| `ciclo ate cond` | Repete até `cond` ser verdadeira no fim de uma volta |
| `lembrar x = valor` | Guarda `x` fora da volta. Nas voltas seguintes, a linha é ignorada e o valor antigo continua |
| `supernova` | Encerra a volta na hora, de qualquer profundidade (laços, `se`) |
| `escapar` | Sai do loop temporal |

Se uma volta passar de 220 mil passos, **o sol explode sozinho**: a volta termina e a próxima começa. Isso protege a página de laços infinitos sem derrubar o programa.

### Valores quânticos

```
lua = quantico ["Gigante Verde", "Mar Profundo", "Polo Sul"]
mostrar(lua)                       # ⟨"Gigante Verde" | "Mar Profundo" | "Polo Sul"⟩
distancia = quantico [1, 2, 3] * 1000
mostrar(distancia)                 # ⟨1000 | 2000 | 3000⟩
onde = observar lua                # escolhe uma possibilidade, para sempre
```

Operações com valores quânticos acontecem em todas as combinações ao mesmo tempo. `observar` colapsa a superposição; se o alvo for uma variável, ela muda também. Um valor quântico **não pode decidir um caminho** (`se`, `enquanto`, `para`) sem ser observado antes: o programa avisa com um erro. Os sorteios usam uma semente, então a mesma semente reproduz exatamente a mesma execução.

### Sinais

Funções podem rodar ao mesmo tempo, como sondas espalhadas pelo sistema solar, e conversar por **frequências**, como o sinalscópio do jogo.

```
func sonda(planeta)
  emitir "descobertas", "{planeta} respondeu"
fim

transmitir sonda("Mar Profundo")       # roda em paralelo
transmitir sonda("Gigante Verde")
mostrar(sintonizar "descobertas")      # espera a primeira resposta
```

Por trás, cada função transmitida é uma tarefa com a própria pilha, e a máquina virtual alterna entre elas a cada poucas instruções (concorrência cooperativa). `sintonizar` faz a tarefa dormir até alguém emitir na frequência. Se todas ficarem esperando, o programa avisa: `silêncio no sistema solar`.

### Erros

`tentar` executa um bloco e, se algo der errado, continua no `capturar` em vez de encerrar o programa.

```
tentar
  distancia = numero("estática")
capturar erro
  mostrar("Linha {erro.linha}: {erro.mensagem}")
fim
```

O nome depois de `capturar` é opcional. `supernova` e `escapar` não são erros e atravessam o bloco normalmente. O limite total de passos e o `silêncio no sistema solar` sempre encerram o programa.

### Vários arquivos e perguntas

`importar` roda outro arquivo uma vez e traz as funções e variáveis criadas nele. `perguntar` mostra uma pergunta e devolve a resposta como texto.

```
importar "planetas.esp"

nome = perguntar("Quem está na nave?")
mostrar("Boa viagem, {nome}! São {tamanho(planetas)} planetas.")
```

O caminho vale a partir da pasta de quem importa, e `importar` fica fora de blocos e funções. Só vem o que o arquivo cria fora de blocos, e o que ele mesmo importou não é repassado. No playground, o botão **+** cria outro arquivo.

### O resto

Sintaxe com blocos terminados em `fim`, como Lua, e palavras-chave em português, com ou sem acento (`senão` ou `senao`).

- Tipos: números, textos com interpolação (`"Olá, {nome}!"`), lógicos, `nulo`, listas, objetos e funções.
- Controle: `se` / `senao se` / `senao`, `enquanto`, `para x em lista`, `para i de 1 ate 10 passo 2`, `parar`, `continuar`.
- Funções: `func nome(a, b) ... fim` e anônimas, inclusive na forma curta `func(x) => x * 2`. São valores de primeira classe e têm clausuras.
- Biblioteca padrão:
  - números: `soma`, `media`, `minimo`, `maximo`, `potencia`, `raiz`, `arredondar`, `piso`, `teto`, `absoluto`, `aleatorio`;
  - listas: `mapear`, `filtrar`, `reduzir`, `ordenar`, `encontrar`, `algum`, `todos`, `unicos`, `contar`, `fatiar`, `primeiro`, `ultimo` e outras;
  - textos: `maiusculas`, `minusculas`, `dividir`, `trocar`, `comeca_com`, `termina_com`, `repetir`, `fatiar`, `posicao`;
  - objetos: `chaves`, `valores`, `tem_campo`; e as do jogo: `possibilidades`, `eh_quantico`, `ciclo_atual`.
- Erros em português, com a linha certa e uma sugestão quando o nome parece digitado errado: `Erro na linha 4: a variável "planta" não existe aqui. Você quis dizer "planeta"?`

## Como funciona por dentro

```mermaid
flowchart LR
  fonte["Código .esp"] --> lex["Analisador léxico<br/>lexico.ts"] --> parser["Parser<br/>parser.ts"] --> ast["Árvore sintática"]
  ast --> comp["Compilador<br/>compilador.ts"] --> bc["Bytecode"] --> vm["Máquina virtual<br/>vm.ts"]
  ast --> tipos["Verificação de tipos<br/>analise.ts"]
  ast --> desenho["Espiral<br/>espiral.ts"]
  vm --> grav["Saída, passos gravados,<br/>ciclos e sinais"]
  tipos --> lsp["Servidor LSP<br/>extensão do VS Code"]
  grav --> uso["Playground e<br/>depurador do VS Code"]
  desenho --> uso
```

Tudo é escrito do zero, sem bibliotecas de parsing ou interpretação.

```
código → léxico → parser → árvore sintática → compilador → bytecode → máquina virtual
                                   └→ desenho da espiral
```

- **Léxico** ([`src/lexico.ts`](src/lexico.ts)): transforma o texto em tokens. Quebras de linha encerram instruções, exceto dentro de parênteses, colchetes e chaves. Textos com interpolação aninhada são reconhecidos contando as chaves.
- **Parser** ([`src/parser.ts`](src/parser.ts)): descendente recursivo, com precedência de operadores em níveis e mensagens que dizem o que era esperado e o que foi encontrado.
- **Compilador** ([`src/compilador.ts`](src/compilador.ts)): gera bytecode para uma máquina de pilha, com saltos remendados para `se`, laços, `parar` e `continuar`, e checagens estáticas (`supernova` fora de ciclo, `retornar` fora de função). O bytecode de qualquer programa pode ser visto na aba "Bytecode" do playground.
- **Máquina virtual** ([`src/vm.ts`](src/vm.ts)): pilha de valores, quadros de chamada com ambientes encadeados (clausuras) e um registro de ciclos. `supernova` desenrola quadros e a pilha até a volta do ciclo, mesmo de dentro de um `para`. Nativas como `mapear` chamam funções da linguagem de forma reentrante.
- **Depurador que volta no tempo**: a cada instrução a VM grava a linha, o ciclo e as variáveis visíveis. No playground, a linha do tempo permite ir e voltar passo a passo, ver as variáveis daquele momento e o resumo de cada ciclo. O playground também tem modo noturno e links que guardam o código na própria URL.
- **Espiral** ([`src/espiral.ts`](src/espiral.ts)): o programa vira uma escrita de linhas finas e irregulares que se fecha em espiral, como a dos Nomai em Outer Wilds. Cada instrução é um cruzamento dos fios; cada bloco abre uma espiral menor a partir do seu cruzamento. O traço é sorteado a partir do código: o mesmo programa dá sempre o mesmo desenho. Ao rodar, os pontos acendem na ordem da execução, e na linha do tempo o ponto da linha atual fica aceso.

## Compilação para WebAssembly

Além da máquina virtual, os programas com números, textos, listas, objetos, ciclos, funções guardadas e `tentar` compilam direto para **WebAssembly binário** ([`src/wasm.ts`](src/wasm.ts)), sem nenhuma biblioteca: o compilador descobre o tipo de cada variável ([`src/wasm-tipos.ts`](src/wasm-tipos.ts)) e escreve os bytes do módulo. Funções, recursão, `se`, `enquanto`, `para`, `parar`, `continuar`, as funções de matemática, os métodos de texto e os de lista, inclusive `mapear`, `filtrar`, `reduzir` e `ordenar` com uma função curta, viram código WebAssembly. Um objeto vira uma estrutura com um lugar fixo para cada campo, e os ciclos, com `lembrar`, `supernova` e `escapar`, viram saltos comuns. Uma função guardada leva junto as variáveis que usa de fora ([decisão 10](docs/decisoes/0010-funcoes-e-tentar-no-webassembly.md)). As operações com textos usam os textos do próprio JavaScript. Os erros da VM (divisão por zero, posição que não existe, lista vazia, laço infinito) também são detectados, com a mesma mensagem e a mesma linha.

O que ainda não é compilado (`nulo`, objetos que ganham campos depois de criados, listas com tipos misturados, valores quânticos, sinais, `importar`, `perguntar`) é recusado com o motivo e a linha, e o programa roda na VM. Os testes rodam cada programa nos dois, além de 600 programas sorteados, e exigem a mesma saída e o mesmo erro.

| Programa | VM | WebAssembly | Mais rápido |
| --- | --- | --- | --- |
| fib(25) recursivo | 106 ms | 1,6 ms | 64× |
| primos até 20.000 | 147 ms | 2,7 ms | 55× |
| Collatz de 1 a 3.000 | 131 ms | 2,5 ms | 53× |
| crivo de primos até 200.000 | 229 ms | 4,6 ms | 50× |
| ordenar 20.000 números com função | 116 ms | 3,2 ms | 36× |
| cifra em 50.000 letras | 138 ms | 8,9 ms | 16× |
| 300.000 chamadas a um contador guardado | 241 ms | 1,5 ms | 161× |
| 20.000 erros capturados | 22 ms | 30 ms | mais lento |
| 100 planetas em 1.000 ciclos | 212 ms | 2,2 ms | 96× |

Quando um ciclo passa do tempo do sol, o programa recomeça na VM, que conta cada passo e mostra a explosão no ponto certo.

Programas com listas, objetos ou funções guardadas precisam de um navegador com coleta de lixo no WebAssembly (Chrome 119, Firefox 120, Safari 18.2 ou mais novos). Nos outros, rodam na VM.

Medido no Node 22, contando compilar e instanciar o módulo, com a gravação da linha do tempo desligada na VM. Para repetir: `npm run comparar-wasm`. Na linha de comando: `espiral programa.esp --wasm`. No [playground](https://anac-borba.github.io/espiral/), o botão **WebAssembly ⚡** roda o programa nos dois e mostra os tempos lado a lado (na primeira execução o navegador ainda está compilando, então a diferença aparece menor).

## Ferramentas

- **Verificação de tipos** ([`src/analise.ts`](src/analise.ts)): descobre os tipos sem você precisar declarar e encontra erros antes de rodar, como somar texto com número, chamar um método que não existe, passar o número errado de argumentos, decidir um `se` com um valor quântico ou usar depois do ciclo uma variável que só existia dentro dele.
- **Formatador** ([`src/formatador.ts`](src/formatador.ts)): indentação, espaços e linhas em branco padronizados, preservando os comentários. Formatar duas vezes dá o mesmo resultado.
- **Terminal interativo**: `npm run espiral` sem arquivo abre um REPL que lembra das linhas anteriores e mostra o valor de cada expressão.
- **Extensão do VS Code** ([`vscode/`](vscode)): cores, erros enquanto você digita, autocompletar, dicas, ir para a definição e formatação. Tudo vem de um **servidor de linguagem (LSP)**, que também funciona no Neovim, no Helix e no Zed. Também tem um **depurador** com pontos de parada, variáveis e passo para trás, que reproduz a execução gravada pela máquina virtual. O CI gera o pacote `espiral.vsix` em cada versão.
- **Medição de desempenho** ([`src/perfil.ts`](src/perfil.ts)): mostra em quais linhas e funções o programa gasta o tempo e quantas vezes cada uma rodou. No terminal, `--perfil`; no playground, a aba **Desempenho**.
- **Expedição** ([`src/expedicao.ts`](src/expedicao.ts)): tutorial em oito planetas, cada um ensinando uma parte da linguagem, com verificação automática da resposta.

## Rodar

```bash
npm install
npm test                                   # testes da linguagem (Node 22)
npm run espiral                            # terminal interativo
npm run espiral -- exemplos/sistema-solar.esp
npm run espiral -- exemplos/lua-quantica.esp --bytecode
npm run espiral -- exemplos/tradutor.esp --perfil     # onde o tempo é gasto
npm run espiral -- verificar exemplos/sinais.esp
npm run espiral -- formatar programa.esp --escrever
npm run espiral -- exemplos/sinais.esp --en       # erros em inglês
cd vscode && npm install && npm run pacote    # gera espiral.vsix
npm run build && python3 -m http.server -d web 8000   # playground em http://localhost:8000
```

As mensagens de erro e os avisos também existem em inglês: com `--en` ou `LANG=en_US` no terminal, e automaticamente no VS Code quando ele está em inglês. Um teste confere que toda mensagem que os testes provocam tem tradução.

Exemplos em [`exemplos/`](exemplos): sistema solar (loop temporal), lua quântica (superposição), sinais (sondas em paralelo), tradutor (funções e textos), Fibonacci (recursão com memória), tentar (tratamento de erros) e viagem (dois arquivos e perguntas).

## Decisões técnicas

As principais escolhas do projeto, com as alternativas e as consequências, estão em [docs/decisoes](docs/decisoes/README.md).

## Licença

MIT. Projeto de fã: inspirado em Outer Wilds, sem usar arte, textos ou marcas do jogo.
