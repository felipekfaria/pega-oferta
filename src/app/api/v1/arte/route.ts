import { autenticarApiV1 } from "@/lib/api-tokens";
import { getDb, type Oferta } from "@/lib/db";
import { gerarArteStory, lerModeloArte, validarModelo } from "@/lib/arte-story";

export const dynamic = "force-dynamic";

/**
 * Gera a arte de uma oferta (JPEG), pro agente externo (Designer) revisar ou publicar por
 * fora do Buffer. "formato": "vertical" (1080x1920, Story — padrao, mantido por compatibilidade)
 * ou "quadrado" (1080x1080, mesma identidade do WhatsApp e do Facebook). Usa o modelo salvo em
 * Conexoes, a menos que "modelo" venha no corpo. Para publicar pelo Buffer, o jeito mais simples
 * continua /api/v1/disparar com destinos: ["buffer:<canal_id>"] — ele gera e publica a arte sozinho.
 */
export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return Response.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { oferta_id?: string; modelo?: unknown; formato?: "vertical" | "quadrado" };
  const r = body.modelo === undefined ? { modelo: lerModeloArte() } : validarModelo(body.modelo);
  if ("erro" in r) return Response.json({ erro: r.erro }, { status: 400 });
  const formato = body.formato === "quadrado" ? "quadrado" : "vertical";

  if (!body.oferta_id) {
    return Response.json({ erro: "Campo oferta_id obrigatorio." }, { status: 400 });
  }
  const oferta = getDb().prepare("SELECT * FROM ofertas WHERE id = ?").get(body.oferta_id) as Oferta | undefined;
  if (!oferta) return Response.json({ erro: "Oferta nao encontrada." }, { status: 404 });

  try {
    const jpeg = await gerarArteStory(oferta, r.modelo, formato);
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return Response.json({ erro: e instanceof Error ? e.message : "Falha ao gerar a arte." }, { status: 500 });
  }
}
