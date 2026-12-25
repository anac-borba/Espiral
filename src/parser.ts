import type { Expr, Instr, Programa } from './ast.ts';
import { ErroEspiral } from './erros.ts';
import { tokenizar, type Token } from './lexico.ts';

type Funcao = Extract<Expr, { tipo: 'funcao' }>;

/** Limites que mantêm qualquer etapa seguinte longe do fim da pilha do JavaScript. */
const MAX_NIVEIS = 200, MAX_CADEIA = 1500;

/** Parser descendente recursivo. Blocos terminam em `fim`; instruções terminam na quebra de linha. */
export class Parser {
  private pos = 0;
  private niveis = 0;
  constructor(private tokens: Token[]) {}

  static analisar(fonte: string): Programa {
    const p = new Parser(tokenizar(fonte));
    const corpo = p.bloco(['fim-arquivo']);
    return { corpo };
  }

  private get atual() { return this.tokens[this.pos]; }
  private espiar(n = 1) { return this.tokens[Math.min(this.pos + n, this.tokens.length - 1)]; }
  private avancar() { return this.tokens[this.pos++]; }
  private eh(tipo: Token['tipo'], valor?: string) {
    const t = this.atual;
    return t.tipo === tipo && (valor === undefined || t.valor === valor);
  }
  private ehSimbolo(v: string) { return this.eh('simbolo', v); }
  private ehPalavra(v: string) { return this.eh('palavra', v); }
  private aceitar(tipo: Token['tipo'], valor?: string) {
    if (this.eh(tipo, valor)) { this.avancar(); return true; }
    return false;
  }
  private erro(msg: string, t = this.atual): never { throw new ErroEspiral('sintaxe', msg, t.linha); }
  private descrever(t: Token) {
    if (t.tipo === 'linha') return 'fim da linha';
    if (t.tipo === 'fim') return 'fim do arquivo';
    if (t.tipo === 'texto') return 'um texto';
    return `"${t.valor}"`;
  }
  private esperar(tipo: Token['tipo'], valor: string, contexto: string) {
    if (!this.eh(tipo, valor)) this.erro(`esperava "${valor}" ${contexto}, mas encontrei ${this.descrever(this.atual)}`);
    return this.avancar();
  }
  private nome(contexto: string) {
    if (!this.eh('nome')) this.erro(`esperava um nome ${contexto}, mas encontrei ${this.descrever(this.atual)}`);
    return this.avancar().valor;
  }
  private fimDeInstrucao() {
    if (this.aceitar('linha')) return;
    if (this.eh('fim')) return;
    this.erro(`esperava o fim da linha, mas encontrei ${this.descrever(this.atual)}`);
  }
  private pularLinhas() { while (this.aceitar('linha')); }

  /** Lê instruções até encontrar uma das palavras de parada (sem consumi-la). */
  private bloco(paradas: string[], abertura?: Token): Instr[] {
    const corpo: Instr[] = [];
    this.pularLinhas();
    while (true) {
      if (this.eh('fim')) {
        if (paradas.includes('fim-arquivo')) return corpo;
        this.erro(`o bloco aberto na linha ${abertura?.linha} não foi fechado com "fim"`, abertura);
      }
      if (this.eh('palavra') && paradas.includes(this.atual.valor)) return corpo;
      corpo.push(this.nivel(this.instrucao));
      this.pularLinhas();
    }
  }

  private instrucao(): Instr {
    const t = this.atual, linha = t.linha;
    if (t.tipo === 'palavra') {
      switch (t.valor) {
        case 'se': return this.se();
        case 'enquanto': {
          this.avancar();
          const cond = this.expressao();
          this.fimDeInstrucao();
          const corpo = this.bloco(['fim'], t);
          this.esperar('palavra', 'fim', `para fechar o "enquanto" da linha ${linha}`);
          return { tipo: 'enquanto', cond, corpo, linha };
        }
        case 'para': return this.para();
        case 'ciclo': {
          this.avancar();
          const ate = this.aceitar('palavra', 'ate') ? this.expressao() : null;
          this.fimDeInstrucao();
          const corpo = this.bloco(['fim'], t);
          this.esperar('palavra', 'fim', `para fechar o "ciclo" da linha ${linha}`);
          return { tipo: 'ciclo', ate, corpo, linha };
        }
        case 'tentar': return this.tentar();
        case 'importar': {
          this.avancar();
          const partes = this.eh('texto') ? interpolar(this.atual.valor, linha) : [];
          const caminho = partes[0];
          if (partes.length !== 1 || typeof caminho !== 'string' || !caminho.endsWith('.esp'))
            this.erro('"importar" precisa do nome de um arquivo .esp entre aspas, como importar "planetas.esp"', t);
          this.avancar();
          this.fimDeInstrucao();
          return { tipo: 'importar', caminho, linha };
        }
        case 'func':
          if (this.espiar().tipo === 'nome') {
            this.avancar();
            const nome = this.avancar().valor;
            return { tipo: 'funcDecl', funcao: this.restoDaFuncao(nome, t), linha };
          }
          break;
        case 'lembrar': {
          this.avancar();
          const nome = this.nome('depois de "lembrar"');
          this.esperar('simbolo', '=', `depois de "lembrar ${nome}"`);
          const valor = this.expressao();
          this.fimDeInstrucao();
          return { tipo: 'lembrar', nome, valor, linha };
        }
        case 'emitir': {
          this.avancar();
          const frequencia = this.expressao();
          this.esperar('simbolo', ',', 'entre a frequência e o valor de "emitir"');
          const valor = this.expressao();
          this.fimDeInstrucao();
          return { tipo: 'emitir', frequencia, valor, linha };
        }
        case 'transmitir': {
          this.avancar();
          const chamada = this.expressao();
          if (chamada.tipo !== 'chamada') this.erro('"transmitir" precisa de uma chamada de função, como transmitir sonda("Mar")', t);
          this.fimDeInstrucao();
          return { tipo: 'transmitir', chamada, linha };
        }
        case 'retornar': {
          this.avancar();
          const valor = this.eh('linha') || this.eh('fim') ? null : this.expressao();
          this.fimDeInstrucao();
          return { tipo: 'retornar', valor, linha };
        }
        case 'parar': case 'continuar': case 'supernova': case 'escapar': {
          this.avancar();
          this.fimDeInstrucao();
          return { tipo: t.valor, linha } as Instr;
        }
        case 'senao': this.erro('"senao" sem um "se" antes');
        case 'capturar': this.erro('"capturar" sem um "tentar" antes');
        case 'fim': this.erro('"fim" sem um bloco aberto');
      }
    }
    const expr = this.expressao();
    if (this.eh('simbolo') && ['=', '+=', '-=', '*=', '/='].includes(this.atual.valor)) {
      if (!['nome', 'membro', 'indice'].includes(expr.tipo)) this.erro('só dá para atribuir a um nome, a um campo ou a uma posição de lista');
      const op = this.avancar().valor as '=' | '+=' | '-=' | '*=' | '/=';
      const valor = this.expressao();
      this.fimDeInstrucao();
      return { tipo: 'atribuir', alvo: expr, op, valor, linha };
    }
    this.fimDeInstrucao();
    return { tipo: 'expr', expr, linha };
  }

  private se(): Instr {
    const abertura = this.avancar();
    const ramos: { cond: Expr; corpo: Instr[]; linha: number }[] = [];
    let cond = this.expressao();
    this.fimDeInstrucao();
    let corpo = this.bloco(['senao', 'fim'], abertura);
    ramos.push({ cond, corpo, linha: abertura.linha });
    let senao: Instr[] | null = null;
    while (this.ehPalavra('senao')) {
      const t = this.avancar();
      if (this.aceitar('palavra', 'se')) {
        cond = this.expressao();
        this.fimDeInstrucao();
        corpo = this.bloco(['senao', 'fim'], abertura);
        ramos.push({ cond, corpo, linha: t.linha });
      } else {
        this.fimDeInstrucao();
        senao = this.bloco(['fim'], abertura);
        break;
      }
    }
    this.esperar('palavra', 'fim', `para fechar o "se" da linha ${abertura.linha}`);
    return { tipo: 'se', ramos, senao, linha: abertura.linha };
  }

  private tentar(): Instr {
    const abertura = this.avancar(), linha = abertura.linha;
    this.fimDeInstrucao();
    const corpo = this.bloco(['capturar', 'fim'], abertura);
    this.esperar('palavra', 'capturar', `no "tentar" da linha ${linha}`);
    const nome = this.eh('linha') ? null : this.nome('depois de "capturar"');
    this.fimDeInstrucao();
    const captura = this.bloco(['fim'], abertura);
    this.esperar('palavra', 'fim', `para fechar o "tentar" da linha ${linha}`);
    return { tipo: 'tentar', corpo, nome, captura, linha };
  }

  private para(): Instr {
    const abertura = this.avancar(), linha = abertura.linha;
    const nome = this.nome('depois de "para"');
    if (this.aceitar('palavra', 'em')) {
      const iteravel = this.expressao();
      this.fimDeInstrucao();
      const corpo = this.bloco(['fim'], abertura);
      this.esperar('palavra', 'fim', `para fechar o "para" da linha ${linha}`);
      return { tipo: 'paraEm', nome, iteravel, corpo, linha };
    }
    if (this.aceitar('palavra', 'de')) {
      const inicio = this.expressao();
      this.esperar('palavra', 'ate', 'no "para ... de ... ate ..."');
      const fim = this.expressao();
      const passo = this.aceitar('palavra', 'passo') ? this.expressao() : null;
      this.fimDeInstrucao();
      const corpo = this.bloco(['fim'], abertura);
      this.esperar('palavra', 'fim', `para fechar o "para" da linha ${linha}`);
      return { tipo: 'paraIntervalo', nome, inicio, fim, passo, corpo, linha };
    }
    this.erro('depois de "para nome" use "em lista" ou "de início ate fim"');
  }

  private restoDaFuncao(nome: string | null, abertura: Token): Funcao {
    this.esperar('simbolo', '(', 'para abrir os parâmetros da função');
    const params: string[] = [];
    if (!this.ehSimbolo(')')) {
      do {
        const p = this.nome('como parâmetro');
        if (params.includes(p)) this.erro(`o parâmetro "${p}" aparece duas vezes`);
        params.push(p);
      } while (this.aceitar('simbolo', ','));
    }
    this.esperar('simbolo', ')', 'para fechar os parâmetros da função');
    if (this.aceitar('simbolo', '=>')) {
      const valor = this.expressao();
      return { tipo: 'funcao', nome, params, corpo: [{ tipo: 'retornar', valor, linha: valor.linha }], linha: abertura.linha };
    }
    this.fimDeInstrucao();
    const corpo = this.bloco(['fim'], abertura);
    this.esperar('palavra', 'fim', `para fechar a função da linha ${abertura.linha}`);
    return { tipo: 'funcao', nome, params, corpo, linha: abertura.linha };
  }

  terminou() { return this.atual.tipo === 'fim'; }

  expressao(): Expr { return this.nivel(this.ou); }

  private nivel<T>(ler: () => T): T {
    if (++this.niveis > MAX_NIVEIS) this.erro('código aninhado demais');
    const r = ler.call(this);
    this.niveis--;
    return r;
  }
  private elo(n: number) { if (n > MAX_CADEIA) this.erro('expressão longa demais: divida em partes'); }

  private ou(): Expr {
    let elos = 0, esq = this.e();
    while (this.ehPalavra('ou')) { this.elo(++elos); const l = this.avancar().linha; esq = { tipo: 'curto', op: 'ou', esq, dir: this.e(), linha: l }; }
    return esq;
  }
  private e(): Expr {
    let elos = 0, esq = this.nao();
    while (this.ehPalavra('e')) { this.elo(++elos); const l = this.avancar().linha; esq = { tipo: 'curto', op: 'e', esq, dir: this.nao(), linha: l }; }
    return esq;
  }
  private nao(): Expr {
    if (this.ehPalavra('nao')) { const l = this.avancar().linha; return { tipo: 'unario', op: 'nao', valor: this.nivel(this.nao), linha: l }; }
    return this.comparacao();
  }
  private comparacao(): Expr {
    let elos = 0, esq = this.soma();
    while (this.eh('simbolo') && ['==', '!=', '<', '>', '<=', '>='].includes(this.atual.valor)) {
      this.elo(++elos);
      const t = this.avancar();
      esq = { tipo: 'binario', op: t.valor, esq, dir: this.soma(), linha: t.linha };
    }
    return esq;
  }
  private soma(): Expr {
    let elos = 0, esq = this.produto();
    while (this.ehSimbolo('+') || this.ehSimbolo('-')) {
      this.elo(++elos);
      const t = this.avancar();
      esq = { tipo: 'binario', op: t.valor, esq, dir: this.produto(), linha: t.linha };
    }
    return esq;
  }
  private produto(): Expr {
    let elos = 0, esq = this.unario();
    while (this.ehSimbolo('*') || this.ehSimbolo('/') || this.ehSimbolo('%')) {
      this.elo(++elos);
      const t = this.avancar();
      esq = { tipo: 'binario', op: t.valor, esq, dir: this.unario(), linha: t.linha };
    }
    return esq;
  }
  private unario(): Expr {
    if (this.ehSimbolo('-')) { const l = this.avancar().linha; return { tipo: 'unario', op: '-', valor: this.nivel(this.unario), linha: l }; }
    if (this.ehPalavra('quantico')) { const l = this.avancar().linha; return { tipo: 'quantico', valor: this.nivel(this.unario), linha: l }; }
    if (this.ehPalavra('observar')) { const l = this.avancar().linha; return { tipo: 'observar', valor: this.nivel(this.unario), linha: l }; }
    if (this.ehPalavra('sintonizar')) { const l = this.avancar().linha; return { tipo: 'sintonizar', frequencia: this.nivel(this.unario), linha: l }; }
    return this.posfixo();
  }
  private posfixo(): Expr {
    let elos = 0, e = this.primario();
    while (true) {
      this.elo(++elos);
      if (this.ehSimbolo('(')) {
        const l = this.avancar().linha, args: Expr[] = [];
        if (!this.ehSimbolo(')')) do { args.push(this.expressao()); } while (this.aceitar('simbolo', ','));
        this.esperar('simbolo', ')', 'para fechar a chamada');
        e = { tipo: 'chamada', alvo: e, args, linha: l };
      } else if (this.ehSimbolo('.')) {
        const l = this.avancar().linha;
        e = { tipo: 'membro', alvo: e, nome: this.nome('depois do ponto'), linha: l };
      } else if (this.ehSimbolo('[')) {
        const l = this.avancar().linha, indice = this.expressao();
        this.esperar('simbolo', ']', 'para fechar o índice');
        e = { tipo: 'indice', alvo: e, indice, linha: l };
      } else return e;
    }
  }
  private primario(): Expr {
    const t = this.atual, linha = t.linha;
    switch (t.tipo) {
      case 'numero': this.avancar(); return { tipo: 'numero', valor: Number(t.valor), linha };
      case 'texto': this.avancar(); return { tipo: 'texto', partes: interpolar(t.valor, linha), linha };
      case 'nome': this.avancar(); return { tipo: 'nome', nome: t.valor, linha };
      case 'palavra':
        if (t.valor === 'verdadeiro' || t.valor === 'falso') { this.avancar(); return { tipo: 'logico', valor: t.valor === 'verdadeiro', linha }; }
        if (t.valor === 'nulo') { this.avancar(); return { tipo: 'nulo', linha }; }
        if (t.valor === 'func') { this.avancar(); return this.restoDaFuncao(null, t); }
        break;
      case 'simbolo':
        if (t.valor === '(') {
          this.avancar();
          const e = this.expressao();
          this.esperar('simbolo', ')', 'para fechar o parêntese');
          return e;
        }
        if (t.valor === '[') {
          this.avancar();
          const itens: Expr[] = [];
          if (!this.ehSimbolo(']')) do { if (this.ehSimbolo(']')) break; itens.push(this.expressao()); } while (this.aceitar('simbolo', ','));
          this.esperar('simbolo', ']', 'para fechar a lista');
          return { tipo: 'lista', itens, linha };
        }
        if (t.valor === '{') {
          this.avancar();
          const campos: { chave: string; valor: Expr }[] = [];
          if (!this.ehSimbolo('}')) do {
            if (this.ehSimbolo('}')) break;
            const k = this.atual;
            if (k.tipo !== 'nome' && k.tipo !== 'texto' && k.tipo !== 'palavra') this.erro('esperava o nome de um campo');
            this.avancar();
            this.esperar('simbolo', ':', `depois do campo "${k.valor}"`);
            campos.push({ chave: k.valor, valor: this.expressao() });
          } while (this.aceitar('simbolo', ','));
          this.esperar('simbolo', '}', 'para fechar o objeto');
          return { tipo: 'objeto', campos, linha };
        }
    }
    this.erro(`esperava um valor, mas encontrei ${this.descrever(t)}`);
  }
}

/** Separa "Olá, {nome}!" em partes de texto e expressões, tratando os escapes. */
function interpolar(bruto: string, linha: number): (string | Expr)[] {
  const partes: (string | Expr)[] = [];
  let texto = '', i = 0;
  const escapes: Record<string, string> = { n: '\n', t: '\t', '"': '"', '\\': '\\', '{': '{', '}': '}' };
  while (i < bruto.length) {
    const c = bruto[i];
    if (c === '\\') { texto += escapes[bruto[i + 1]] ?? bruto[i + 1]; i += 2; continue; }
    if (c === '{') {
      let prof = 1, j = i + 1, emTexto = false;
      while (j < bruto.length && prof > 0) {
        if (bruto[j] === '"') emTexto = !emTexto;
        else if (!emTexto && bruto[j] === '{') prof++;
        else if (!emTexto && bruto[j] === '}') prof--;
        if (prof > 0) j++;
      }
      if (prof > 0) throw new ErroEspiral('sintaxe', 'chave "{" sem fechamento dentro do texto', linha);
      const codigo = bruto.slice(i + 1, j).trim();
      if (!codigo) throw new ErroEspiral('sintaxe', 'interpolação vazia "{}" dentro do texto', linha);
      if (texto) { partes.push(texto); texto = ''; }
      const tokens = tokenizar(codigo).filter((t) => t.tipo !== 'linha').map((t) => ({ ...t, linha }));
      const p = new Parser(tokens);
      partes.push(p.expressao());
      if (!p.terminou()) throw new ErroEspiral('sintaxe', `não entendi a interpolação {${codigo}}`, linha);
      i = j + 1; continue;
    }
    texto += c; i++;
  }
  if (texto || partes.length === 0) partes.push(texto);
  return partes;
}
