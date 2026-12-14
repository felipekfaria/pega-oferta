/**
 * Servidor MCP remoto (Streamable HTTP) que expoe a API v1 do pega-oferta como ferramentas
 * pra agentes externos (OpenBot e outros clientes MCP). Nao fala com o WhatsApp: so chama
 * a API HTTP do painel (ja protegida por token po_live_...), e a ferramenta de publicar so
 * aceita canais do Buffer (Outras Redes), nunca jids de grupo.
 */
import crypto from "node:crypto";
import type { NextFunction, Request as RequisicaoExpress, Response as RespostaExpress } from "express";
import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

const PEGA_API_URL = (process.env.PEGA_API_URL || "").replace(/\/+$/, "");
const PEGA_API_TOKEN = process.env.PEGA_API_TOKEN || "";
const MCP_SHARED_SECRET = process.env.MCP_SHARED_SECRET || "";
const PORT = Number(process.env.MCP_PORT) || 4420;
const HOSTS_PERMITIDOS = (process.env.MCP_HOSTS_PERMITIDOS || "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

if (!PEGA_API_URL || !PEGA_API_TOKEN || !MCP_SHARED_SECRET) {
  console.error("Defina PEGA_API_URL, PEGA_API_TOKEN e MCP_SHARED_SECRET antes de iniciar (veja .env.example).");
  process.exit(1);
}

function iguaisSemVazarTempo(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Chama a API v1 do pega-oferta com o token de servico. */
async function chamarPegaOferta(caminho: string, opcoes: RequestInit = {}): Promise<Response> {
  return fetch(`${PEGA_API_URL}${caminho}`, {
    ...opcoes,
    headers: { Authorization: `Bearer ${PEGA_API_TOKEN}`, ...(opcoes.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
}

async function jsonDoPega(caminho: string, opcoes: RequestInit = {}): Promise<unknown> {
  const res = await chamarPegaOferta(caminho, opcoes);
  const corpo = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = corpo && typeof corpo === "object" && "erro" in corpo ? String((corpo as { erro: unknown }).erro) : `pega-oferta respondeu HTTP ${res.status}.`;
    throw new Error(msg);
  }
  return corpo;
}

function textoJson(valor: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(valor, null, 2) }] };
}

function erroFerramenta(e: unknown) {
  return { content: [{ type: "text" as const, text: `Erro: ${e instanceof Error ? e.message : String(e)}` }], isError: true as const };
}

const handler = createMcpHandler(() => {
  const server = new McpServer({ name: "pega-oferta", version: "0.1.0" });

  server.registerTool(
    "status",
    {
      description: "Status geral do pega-oferta: total de ofertas, pendentes, piloto automatico e se o WhatsApp esta online.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textoJson(await jsonDoPega("/api/v1/status"));
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "listar_ofertas",
    {
      description: "Lista as ultimas ofertas coletadas pelo pega-oferta (ate 50): titulo, loja, preco, imagem, cupom e status.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textoJson(await jsonDoPega("/api/v1/ofertas"));
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "listar_cupons",
    {
      description: "Lista os ultimos cupons de desconto conhecidos pelo pega-oferta (ate 50).",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textoJson(await jsonDoPega("/api/v1/cupons"));
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "listar_canais_redes",
    {
      description:
        "Lista os canais de Outras Redes (Buffer: Instagram, Facebook, X, Threads, Bluesky, Mastodon, LinkedIn) " +
        "ja ligados na Esteira do pega-oferta. Use o canal_id devolvido aqui em publicar_oferta_no_buffer.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textoJson(await jsonDoPega("/api/v1/redes"));
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "gerar_arte_oferta",
    {
      description:
        "Gera a arte (JPEG) de uma oferta existente, sem publicar nada. 'formato' e opcional: " +
        "'vertical' (1080x1920, Story do Instagram — padrao, se nao informar) ou 'quadrado' " +
        "(1080x1080, mesma identidade usada no WhatsApp e no Facebook). Use um oferta_id devolvido " +
        "por listar_ofertas.",
      inputSchema: z.object({
        oferta_id: z.string().describe("id da oferta, ex.: ofr_abc123"),
        formato: z.enum(["vertical", "quadrado"]).optional().describe("vertical (padrao) ou quadrado"),
      }),
    },
    async ({ oferta_id, formato }: { oferta_id: string; formato?: "vertical" | "quadrado" }) => {
      try {
        const res = await chamarPegaOferta("/api/v1/arte", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ oferta_id, ...(formato ? { formato } : {}) }),
        });
        if (!res.ok) {
          const corpo = await res.json().catch(() => null);
          const msg = corpo && typeof corpo === "object" && "erro" in corpo ? String((corpo as { erro: unknown }).erro) : `Falha ao gerar a arte (HTTP ${res.status}).`;
          throw new Error(msg);
        }
        const bytes = Buffer.from(await res.arrayBuffer());
        return { content: [{ type: "image" as const, data: bytes.toString("base64"), mimeType: "image/jpeg" }] };
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "listar_ofertas_suspeitas",
    {
      description:
        "Lista ofertas onde o titulo e o link parecem ser de produtos diferentes (ex.: titulo fala de um " +
        "tenis mas o link e de outro). Essas ofertas ficam retidas, fora da fila normal de envio, ate alguem " +
        "decidir. Confira cada uma: o titulo descreve o mesmo produto do link (pelo nome/slug na URL)? Depois " +
        "chame revisar_oferta_suspeita com a decisao.",
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textoJson(await jsonDoPega("/api/v1/ofertas-suspeitas"));
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "revisar_oferta_suspeita",
    {
      description:
        "Decide uma oferta marcada como suspeita (titulo e link de produtos possivelmente diferentes). " +
        "'liberar' quer dizer que voce conferiu e o titulo bate com o produto do link: ela volta a entrar na " +
        "fila normal de envio dos grupos. 'descartar' quer dizer que o link realmente e de outro produto: ela " +
        "e descartada de vez, nunca sera enviada. Use oferta_id de listar_ofertas_suspeitas.",
      inputSchema: z.object({
        oferta_id: z.string().describe("id da oferta, de listar_ofertas_suspeitas"),
        decisao: z.enum(["liberar", "descartar"]),
      }),
    },
    async ({ oferta_id, decisao }: { oferta_id: string; decisao: "liberar" | "descartar" }) => {
      try {
        return textoJson(
          await jsonDoPega("/api/v1/ofertas-suspeitas", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ oferta_id, decisao }),
          })
        );
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  server.registerTool(
    "publicar_oferta_no_buffer",
    {
      description:
        "Publica AGORA uma oferta existente nos canais do Buffer informados (Instagram, Facebook, X, etc.). " +
        "Acao real e irreversivel: gera a arte (quando for Instagram) e sai o post na rede. Nunca envia pra " +
        "grupos de WhatsApp — essa ferramenta so alcanca canais do Buffer. Pegue os canal_id em " +
        "listar_canais_redes. Exige confirmar: true, senao nao publica nada.",
      inputSchema: z.object({
        oferta_id: z.string().describe("id da oferta, ex.: ofr_abc123"),
        canal_ids: z.array(z.string()).min(1).describe("ids dos canais do Buffer, de listar_canais_redes"),
        confirmar: z.boolean().describe("tem que ser true: confirma que quer publicar de verdade, agora, sem volta"),
      }),
    },
    async ({ oferta_id, canal_ids, confirmar }: { oferta_id: string; canal_ids: string[]; confirmar: boolean }) => {
      if (!confirmar) {
        return {
          content: [{ type: "text" as const, text: "Nada publicado. Chame de novo com confirmar: true pra publicar de verdade." }],
          isError: true as const,
        };
      }
      try {
        const destinos = canal_ids.map((id) => {
          if (!id || /[:\s]/.test(id)) throw new Error(`canal_id invalido: "${id}"`);
          return `buffer:${id}`;
        });
        const resultado = await jsonDoPega("/api/v1/disparar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ oferta_id, destinos }),
        });
        return textoJson(resultado);
      } catch (e) {
        return erroFerramenta(e);
      }
    }
  );

  return server;
});

const app = createMcpExpressApp(HOSTS_PERMITIDOS.length ? { allowedHosts: HOSTS_PERMITIDOS } : undefined);

app.get("/saude", (_req, res) => {
  res.json({ ok: true, pega_api_url: PEGA_API_URL });
});

/** O SDK nao verifica token: a verificacao e por conta de quem serve (ver docs do MCP TS SDK). */
function autenticarMcp(req: RequisicaoExpress, res: RespostaExpress, next: NextFunction) {
  const cab = req.headers.authorization || "";
  const token = cab.toLowerCase().startsWith("bearer ") ? cab.slice(7).trim() : "";
  if (!token || !iguaisSemVazarTempo(token, MCP_SHARED_SECRET)) {
    res.status(401).json({ erro: "Token invalido ou ausente. Envie Authorization: Bearer <MCP_SHARED_SECRET>." });
    return;
  }
  next();
}

const node = toNodeHandler(handler);
app.all("/mcp", autenticarMcp, (req, res) => void node(req, res, req.body));

app.listen(PORT, "127.0.0.1", () => {
  console.log(`MCP pega-oferta ouvindo em http://127.0.0.1:${PORT}/mcp (fala com ${PEGA_API_URL})`);
});
