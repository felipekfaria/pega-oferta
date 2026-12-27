// Atualiza os 2 cards de "ofertas reais" da landing page (encontrei-barato-landing)
// com as ofertas de maior desconto % já enviadas ao grupo, e publica via git push
// (o repositório está conectado ao Cloudflare Workers Builds, que republica sozinho).
//
// Uso: node --experimental-sqlite scripts/atualizar-landing.mjs
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const RAIZ = process.cwd(); // esperado: .../pega-oferta/br
const DB_PATH = path.join(RAIZ, "dados", "pega-oferta.db");
const LANDING_DIR = path.join(RAIZ, "..", "..", "encontrei-barato-landing");
const LANDING_HTML = path.join(LANDING_DIR, "index.html");
const MAX_NOME = 38;

// Filtro de sanidade: barra ofertas com desconto fora de uma faixa plausivel ou
// onde o preco_antigo nao bate com uma proporcao razoavel do preco (tipico de erro
// de captura, como pegar o valor de uma parcela como se fosse o preco "de").
const DESCONTO_MIN_PCT = 10;
const DESCONTO_MAX_PCT = 85;
const RAZAO_MAX_PRECO_ANTIGO = 6; // preco_antigo nao pode passar de 6x o preco atual

function ofertaEhSensata(oferta) {
  if (!(oferta.preco > 0) || !(oferta.preco_antigo > 0)) return false;
  if (oferta.preco_antigo <= oferta.preco) return false;
  if (oferta.desconto_pct < DESCONTO_MIN_PCT || oferta.desconto_pct > DESCONTO_MAX_PCT) return false;
  if (oferta.preco_antigo / oferta.preco > RAZAO_MAX_PRECO_ANTIGO) return false;
  return true;
}

function formatarPreco(valor) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function truncar(texto, max) {
  if (texto.length <= max) return texto;
  const cortado = texto.slice(0, max);
  const ultimoEspaco = cortado.lastIndexOf(" ");
  return (ultimoEspaco > 10 ? cortado.slice(0, ultimoEspaco) : cortado) + "…";
}

function escaparHtml(texto) {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function montarCard(oferta) {
  const nome = escaparHtml(truncar(oferta.titulo, MAX_NOME));
  const alt = escaparHtml(oferta.titulo);
  const de = formatarPreco(oferta.preco_antigo);
  const por = formatarPreco(oferta.preco);
  return `<article class="oferta-card">
        <div class="oferta-figura">
          <img src="${oferta.imagem_url}" alt="${alt}" loading="lazy">
        </div>
        <p class="oferta-nome">${nome}</p>
        <p class="oferta-de">de R$ ${de}</p>
        <p class="oferta-por">R$ ${por}</p>
      </article>`;
}

function substituirBloco(html, marcador, novoConteudo) {
  const regex = new RegExp(
    `(<!-- ${marcador}_START -->)[\\s\\S]*?(<!-- ${marcador}_END -->)`
  );
  if (!regex.test(html)) {
    throw new Error(`Marcador ${marcador} não encontrado em index.html`);
  }
  return html.replace(regex, `$1\n      ${novoConteudo}\n      $2`);
}

function rodar(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: "utf8" }).trim();
}

function main() {
  if (!fs.existsSync(DB_PATH)) {
    console.error(`[atualizar-landing] Banco não encontrado em ${DB_PATH}`);
    process.exit(1);
  }
  if (!fs.existsSync(LANDING_HTML)) {
    console.error(`[atualizar-landing] index.html não encontrado em ${LANDING_HTML}`);
    process.exit(1);
  }

  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  const candidatas = db
    .prepare(
      `SELECT titulo, preco, preco_antigo, imagem_url, desconto_pct
       FROM ofertas
       WHERE status = 'enviada'
         AND desconto_pct IS NOT NULL
         AND desconto_pct > 0
         AND imagem_url != ''
       ORDER BY desconto_pct DESC, criado_em DESC
       LIMIT 50`
    )
    .all();
  db.close();

  const ofertas = candidatas.filter(ofertaEhSensata).slice(0, 2);
  const descartadas = candidatas.length - ofertas.length;
  if (descartadas > 0) {
    console.log(`[atualizar-landing] ${descartadas} oferta(s) descartada(s) pelo filtro de sanidade (desconto fora de ${DESCONTO_MIN_PCT}%-${DESCONTO_MAX_PCT}% ou preco_antigo implausivel).`);
  }

  if (ofertas.length < 2) {
    console.log(`[atualizar-landing] Só ${ofertas.length} oferta(s) elegível(eis) — mantendo landing como está.`);
    return;
  }

  let html = fs.readFileSync(LANDING_HTML, "utf8");
  html = substituirBloco(html, "OFERTA_1", montarCard(ofertas[0]));
  html = substituirBloco(html, "OFERTA_2", montarCard(ofertas[1]));

  const anterior = fs.readFileSync(LANDING_HTML, "utf8");
  if (anterior === html) {
    console.log("[atualizar-landing] Nenhuma mudança (ofertas já são as mesmas).");
    return;
  }

  fs.writeFileSync(LANDING_HTML, html, "utf8");
  console.log(
    `[atualizar-landing] Cards atualizados: "${ofertas[0].titulo}" (${ofertas[0].desconto_pct}%) e "${ofertas[1].titulo}" (${ofertas[1].desconto_pct}%).`
  );

  const statusGit = rodar("git", ["status", "--porcelain", "index.html"], LANDING_DIR);
  if (!statusGit) {
    console.log("[atualizar-landing] git não detectou alteração (nada a publicar).");
    return;
  }

  rodar("git", ["add", "index.html"], LANDING_DIR);
  rodar(
    "git",
    ["commit", "-m", "Atualiza ofertas ilustrativas automaticamente (maior desconto enviado)"],
    LANDING_DIR
  );
  rodar("git", ["push"], LANDING_DIR);
  console.log("[atualizar-landing] Publicado (git push) — Cloudflare Workers Builds vai redeployar sozinho.");
}

main();
