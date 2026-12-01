export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>Reconectando…</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.5 system-ui, -apple-system, sans-serif; background: #fafafa; color: #111; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
      p { color: #4b5563; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #111; color: #fff; }
      .secondary { background: #fff; color: #111; border-color: #d1d5db; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1 id="t">Reconectando ao Delivery OS…</h1>
      <p id="m">O servidor demorou para responder. Vamos tentar de novo automaticamente.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Tentar agora</button>
        <a class="secondary" href="/">Ir para o início</a>
      </div>
    </div>
    <script>
      (function () {
        var key = "dos-error-retry";
        var n = 0;
        try { n = Number(sessionStorage.getItem(key) || "0"); } catch (e) {}
        if (n >= 4) {
          document.getElementById("t").textContent = "Não foi possível carregar a página";
          document.getElementById("m").textContent = "Verifique sua internet e toque em Tentar agora.";
          try { sessionStorage.removeItem(key); } catch (e) {}
          return;
        }
        var delay = [1500, 3000, 6000, 10000][n];
        try { sessionStorage.setItem(key, String(n + 1)); } catch (e) {}
        setTimeout(function () { location.reload(); }, delay);
      })();
    </script>
  </body>
</html>`;
}
