import { NextResponse } from "next/server";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { getDb, type Marca } from "@/lib/db";
import { converterLinkAfiliado, desencurtarUrl, detectarLoja, ehPaginaDeProduto } from "@/lib/afiliado";

export const dynamic = "force-dynamic";

/**
 * So pro servico do WhatsApp: cliente manda o link de um produto no privado, aqui ele volta
 * convertido com a nossa tag de afiliado. Silencioso quando nao e loja oficial ou nao e pagina
 * de produto (busca, carrinho, vitrine) - quem chama decide o que fazer com convertido: false.
 */
export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Nao autorizado." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { url?: string };
  const bruto = (body.url || "").trim();
  if (!bruto) return NextResponse.json({ convertido: false });

  const expandida = await desencurtarUrl(bruto);
  if (detectarLoja(expandida) === "outra" || !ehPaginaDeProduto(expandida)) {
    return NextResponse.json({ convertido: false });
  }

  const marca = getDb().prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as Marca | undefined;
  if (!marca) return NextResponse.json({ convertido: false });

  const r = converterLinkAfiliado(expandida, marca);
  if (!r.convertido) return NextResponse.json({ convertido: false });

  return NextResponse.json({ convertido: true, urlAfiliado: r.urlAfiliado, loja: r.loja });
}
