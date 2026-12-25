"""Abre a demonstração publicada num navegador de verdade e confere que ela funciona e que passa no axe.

Uso: python testar_demo.py PASTA_DO_SITE
Roda no CI antes de publicar, para uma demonstração quebrada nunca ir ao ar.
"""
import functools
import os
import http.server
import sys
import threading

from axe_playwright_python.sync_playwright import Axe
from playwright.sync_api import sync_playwright, expect

def servir(pasta):
    class Silencioso(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Silencioso, directory=pasta)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}/"

REGRAS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]

def conferir(pg, estado):
    pg.add_style_tag(content="*,*::before,*::after{animation:none!important;transition:none!important}")
    achados = Axe().run(pg, options={"runOnly": {"type": "tag", "values": REGRAS}}).response["violations"]
    problemas = {f"{estado}: {v['id']} em {' '.join(map(str, n['target']))}" for v in achados for n in v["nodes"]}
    sobra = pg.evaluate("document.documentElement.scrollWidth - innerWidth")
    return problemas | ({f"{estado}: a página rola {sobra}px para o lado"} if sobra > 1 else set())

def acessibilidade(b, url, pronto):
    problemas = set()
    for largura in (390, 1280):
        for tema in ("light", "dark"):
            pg = b.new_page(viewport={"width": largura, "height": 860}, color_scheme=tema, reduced_motion="reduce")
            pg.goto(url)
            pronto(pg, expect)
            problemas |= conferir(pg, f"{largura}px, {tema}")
            pg.close()
    return problemas

def rodar(verificar):
    url = servir(sys.argv[1])
    erros = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        pg = b.new_page(viewport={"width": 1280, "height": 860})
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.goto(url)
        verificar(pg, expect)
        barreiras = conferir(pg, "no fim do teste") | acessibilidade(b, url, pronto)
        b.close()
    esperados = [e for e in erros if not getattr(verificar, "erros_esperados", None) or not any(x in e for x in verificar.erros_esperados)]
    if esperados:
        sys.exit("Erros de JavaScript na página:\n" + "\n".join(esperados))
    if barreiras:
        sys.exit("Problemas de acessibilidade:\n" + "\n".join(sorted(barreiras)))
    print("demonstração ok")

def pronto(pg, expect):
    expect(pg.locator("#saida")).to_contain_text("Ciclo", timeout=20000)

def verificar(pg, expect):
    expect(pg.locator("#saida")).to_contain_text("Ciclo", timeout=20000)
    expect(pg.locator("#saida")).to_contain_text("passos")
    pg.click("#det-abas button[data-p=tempo]")
    expect(pg.locator("#tempo-n")).to_contain_text("passo")
    pg.fill("#codigo", 'mostar("oi")')
    pg.click("#rodar")
    expect(pg.locator("#saida")).to_contain_text('Você quis dizer "mostrar"?')
    pg.fill("#codigo", 'func fib(n)\n  se n < 2\n    retornar n\n  fim\n  retornar fib(n - 1) + fib(n - 2)\nfim\nmostrar(fib(15))')
    pg.click("#wasm")
    expect(pg.locator("#saida")).to_contain_text("610", timeout=20000)
    expect(pg.locator("#saida")).to_contain_text("WebAssembly")
    pg.click("#modo")
    pg.fill("#codigo", 'mostrar("Olá, sistema solar!")')
    pg.click("#rodar")
    expect(pg.locator("#saida")).to_contain_text("Missão cumprida")

if __name__ == "__main__":
    rodar(verificar)
