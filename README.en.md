# Espiral

[![Tests](https://github.com/anac-borba/Espiral/actions/workflows/testes.yml/badge.svg)](https://github.com/anac-borba/Espiral/actions/workflows/testes.yml)
![Coverage 97%](https://img.shields.io/badge/coverage-97%25-2ea44f)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)

*Leia em português: [README.md](README.md)*

A programming language in Portuguese inspired by **Outer Wilds**. Programs can run inside a **time loop**, where everything is lost at the end of each lap except what you choose to remember. Values can stay in **quantum superposition** until someone observes them. And every program is also drawn as a branching **spiral**, like the written conversations the game scatters across its solar system.

**[Open the playground](https://anac-borba.github.io/Espiral/)** · **[VS Code extension](https://marketplace.visualstudio.com/items?itemName=anac-borba.espiral-linguagem)** (interface in Portuguese)

[![Video preview: a spiral of thin lines writing itself, a planet from the example program and dust forming the spiral](docs/filme.gif)](https://anac-borba.github.io/video/espiral.mp4)

**[Watch the full video, with sound (58 s, in Portuguese)](https://anac-borba.github.io/video/espiral.mp4)**

![The playground running a program: the spiral lights up step by step, the timeline rewinds, and night mode](docs/demo.gif)

```
lembrar descobertas = []          # remember discoveries
lembrar proximo = 0               # remember next

ciclo ate tamanho(descobertas) == 3
  planeta = sistema[proximo]
  proximo += 1
  se nao planeta.agua
    supernova                     # the lap ends here; what was remembered lives on
  fim
  descobertas.adicionar(planeta.nome)
fim
```

## The language

### Time loop

`ciclo` (cycle) repeats a block as a loop in time. Each lap starts in a fresh scope: variables created inside it vanish when it ends. Only what was stored with `lembrar` (remember) survives, like the ship's log.

| Keyword | What it does |
| --- | --- |
| `ciclo ate cond` | Repeats until `cond` is true at the end of a lap |
| `lembrar x = value` | Keeps `x` outside the lap. On later laps the line is ignored and the old value stays |
| `supernova` | Ends the lap immediately, from any depth (loops, `se`) |
| `escapar` | Leaves the time loop |

If a lap goes past 220,000 steps, **the sun explodes on its own**: the lap ends and the next one begins. This protects the page from infinite loops without bringing the program down.

### Quantum values

```
lua = quantico ["Gigante Verde", "Mar Profundo", "Polo Sul"]
mostrar(lua)                       # ⟨"Gigante Verde" | "Mar Profundo" | "Polo Sul"⟩
distancia = quantico [1, 2, 3] * 1000
mostrar(distancia)                 # ⟨1000 | 2000 | 3000⟩
onde = observar lua                # picks one possibility, for good
```

Operations on quantum values happen across all combinations at once. `observar` (observe) collapses the superposition, and if the target is a variable, the variable changes too. A quantum value **cannot decide a path** (`se`, `enquanto`, `para`) without being observed first: the program reports an error. Random picks use a seed, so the same seed reproduces exactly the same run.

### Errors

`tentar` (try) runs a block and, if something goes wrong, continues in `capturar` (catch) instead of ending the program.

```
tentar
  distancia = numero("estática")
capturar erro
  mostrar("Linha {erro.linha}: {erro.mensagem}")   # line and message
fim
```

The name after `capturar` is optional. `supernova` and `escapar` are not errors and pass straight through the block. The total step limit and the "silence in the solar system" deadlock always end the program.

### Multiple files and questions

`importar` (import) runs another file once and brings in the functions and variables created in it. `perguntar` (ask) shows a question and returns the answer as text.

```
importar "planetas.esp"

nome = perguntar("Quem está na nave?")            # who is on the ship?
mostrar("Boa viagem, {nome}! São {tamanho(planetas)} planetas.")
```

The path is relative to the importing file, and `importar` must stay outside blocks and functions. Only what the file creates outside blocks comes in, and what it imported itself is not passed along. In the playground, the **+** button creates another file.

### Everything else

Blocks end in `fim`, as in Lua, and keywords are in Portuguese, with or without accents (`senão` or `senao`).

- Types: numbers, strings with interpolation (`"Olá, {nome}!"`), booleans, `nulo` (null), lists, objects and functions.
- Control flow: `se` / `senao se` / `senao` (if / else if / else), `enquanto` (while), `para x em lista` (for each), `para i de 1 ate 10 passo 2` (for with a step), `parar` (break), `continuar` (continue).
- Functions: `func nome(a, b) ... fim`, plus anonymous ones, including the short form `func(x) => x * 2`. They are first-class values and have closures.
- Library: `mostrar`, `tamanho`, `intervalo`, `possibilidades`, `ciclo_atual` and others. Lists have `mapear`, `filtrar`, `reduzir`, `ordenar` and more; strings have `maiusculas`, `dividir`, `trocar` and more.
- Error messages in Portuguese that point to the right line: `Erro na linha 4: a variável "planetas" não existe aqui` (line 4: the variable "planetas" does not exist here).

### Standard library and errors

The standard library covers numbers (`soma`, `media`, `potencia`, `teto`...), lists (`mapear`, `filtrar`, `encontrar`, `unicos`, `fatiar`...), text (`dividir`, `trocar`, `comeca_com`, `repetir`...) and objects (`chaves`, `valores`, `tem_campo`). Errors are in Portuguese, point to the right line and suggest the closest name when one looks mistyped: `Erro na linha 4: a variável "planta" não existe aqui. Você quis dizer "planeta"?` (“did you mean "planeta"?”).

## How it works inside

```mermaid
flowchart LR
  src[".esp source"] --> lex["Lexer<br/>lexico.ts"] --> parser["Parser<br/>parser.ts"] --> ast["Syntax tree"]
  ast --> comp["Compiler<br/>compilador.ts"] --> bc["Bytecode"] --> vm["Virtual machine<br/>vm.ts"]
  ast --> types["Type checker<br/>analise.ts"]
  ast --> spiral["Spiral layout<br/>espiral.ts"]
  vm --> rec["Output, recorded steps,<br/>cycles and signals"]
  types --> lsp["LSP server<br/>VS Code extension"]
  rec --> use["Playground and<br/>VS Code debugger"]
  spiral --> use
```

Everything is written from scratch, with no parsing or interpreter libraries.

```
code → lexer → parser → syntax tree → compiler → bytecode → virtual machine
                            └→ spiral drawing
```

- **Lexer** ([`src/lexico.ts`](src/lexico.ts)): turns text into tokens. Line breaks end statements, except inside parentheses, brackets and braces. Strings with nested interpolation are recognized by counting braces.
- **Parser** ([`src/parser.ts`](src/parser.ts)): recursive descent, with operator precedence in levels and messages that say what was expected and what was found.
- **Compiler** ([`src/compilador.ts`](src/compilador.ts)): generates bytecode for a stack machine, with patched jumps for `se`, loops, `parar` and `continuar`, and static checks (`supernova` outside a cycle, `retornar` outside a function). The bytecode of any program can be seen in the playground's "Bytecode" tab.
- **Virtual machine** ([`src/vm.ts`](src/vm.ts)): a value stack, call frames with linked environments (closures) and a record of cycles. `supernova` unwinds frames and the stack back to the cycle's lap, even from inside a `para`. Native functions such as `mapear` call the language's own functions reentrantly.
- **Time-travel debugger**: at every instruction the VM records the line, the cycle and the visible variables. In the playground, the timeline lets you step back and forth, see the variables at that moment and a summary of each cycle. The playground also has night mode and links that keep the code in the URL itself.
- **Spiral** ([`src/espiral.ts`](src/espiral.ts)): the program becomes a script of thin, irregular lines that curls into a spiral, like the Nomai writing in Outer Wilds. Each statement is a crossing of the threads, and each block opens a smaller spiral from its crossing. The strokes are drawn at random from the code itself: the same program always gives the same drawing. When the program runs, the points light up in execution order, and in the timeline the current line's point stays lit.

## Compiling to WebAssembly

Besides the virtual machine, programs with numbers, text, lists, objects, cycles, closures and `tentar` compile straight to **binary WebAssembly** ([`src/wasm.ts`](src/wasm.ts)), with no libraries: the compiler works out the type of every variable ([`src/wasm-tipos.ts`](src/wasm-tipos.ts)) and writes the module bytes itself. Functions, recursion, `se`, `enquanto`, `para`, `parar`, `continuar`, the math functions, the text methods and the list methods, including `mapear`, `filtrar`, `reduzir` and `ordenar` with a short function, become WebAssembly code. Text operations use JavaScript's own strings. The VM's errors (division by zero, missing position, empty list, infinite loop) are detected too, with the same message and the same line.

Anything not compiled yet (`nulo`, objects that gain fields after creation, lists with mixed types, quantum values, signals, `importar`, `perguntar`) is rejected with the reason and line, and the program runs on the VM. The tests run every program on both, plus 600 randomly generated ones, and require the same output and the same error.

| Program | VM | WebAssembly | Faster |
| --- | --- | --- | --- |
| recursive fib(25) | 106 ms | 1.6 ms | 64× |
| primes up to 20,000 | 147 ms | 2.7 ms | 55× |
| Collatz from 1 to 3,000 | 131 ms | 2.5 ms | 53× |
| prime sieve up to 200,000 | 229 ms | 4.6 ms | 50× |
| sorting 20,000 numbers with a function | 116 ms | 3.2 ms | 36× |
| cipher over 50,000 letters | 138 ms | 8.9 ms | 16× |
| 300,000 calls to a stored counter | 241 ms | 1.5 ms | 161× |
| 20,000 caught errors | 22 ms | 30 ms | slower |
| 100 planets over 1,000 cycles | 212 ms | 2.2 ms | 96× |

When a cycle runs past the sun's time limit, the program starts over on the VM, which counts every step and shows the explosion at the right point.

Programs with lists, objects or closures need a browser with WebAssembly garbage collection (Chrome 119, Firefox 120, Safari 18.2 or newer). On others they run on the VM.

Measured on Node 22, including compiling and instantiating the module, with timeline recording turned off on the VM. To reproduce: `npm run comparar-wasm`. From the command line: `espiral programa.esp --wasm`. In the [playground](https://anac-borba.github.io/espiral/), the **WebAssembly ⚡** button runs the program on both and shows the times side by side (on the first run the browser is still compiling, so the gap looks smaller).

## Tools

- **Type checker**: infers types without annotations and catches errors before running, such as adding text to a number or using a variable after the loop it lived in.
- **Profiler** ([`src/perfil.ts`](src/perfil.ts)): shows which lines and functions take the time and how often each one ran. In the terminal, `--perfil`; in the playground, the **Desempenho** tab.
- **Formatter** and an interactive **REPL** (`npm run espiral` with no file).
- **Error messages and warnings in English**, with `--en` or `LANG=en_US` in the terminal and automatically in VS Code when it is set to English. A test checks that every message triggered by the test suite has a translation.
- **VS Code extension** ([`vscode/`](vscode)): colors, errors as you type, completion, hovers, go to definition and formatting, all from a **language server (LSP)** that also works in Neovim, Helix and Zed. It includes a **debugger** with breakpoints, variables and stepping backwards, which replays the execution recorded by the virtual machine.
- **Expedition**: a tutorial across eight planets, each teaching a part of the language, with automatic answer checking.

## Run

```bash
npm install
npm test                                   # 23 tests (Node 22)
npm run espiral -- exemplos/sistema-solar.esp
npm run espiral -- exemplos/lua-quantica.esp --bytecode
npm run espiral -- exemplos/sinais.esp --en       # errors in English
npm run build && python3 -m http.server -d web 8000   # playground at http://localhost:8000
```

Examples in [`exemplos/`](exemplos): solar system (time loop), quantum moon (superposition), translator (functions and strings), Fibonacci (recursion with memory), tentar (error handling) and viagem (two files and questions).

## Technical decisions

The main design choices, with the alternatives and trade-offs, are recorded (in Portuguese) in [docs/decisoes](docs/decisoes/README.md).

## License

MIT. Fan project: inspired by Outer Wilds, without using the game's art, text or trademarks.
