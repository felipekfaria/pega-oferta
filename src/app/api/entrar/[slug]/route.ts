import { NextResponse } from "next/server";
import { getDbV3, type GrupoCascata } from "@/lib/db-v3";
import { getConfigOperacao } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const db = getDbV3();
  const grupos = db
    .prepare(
      "SELECT * FROM grupos_cascata WHERE campanha_slug = ? AND ativo = 1 ORDER BY ordem ASC"
    )
    .all(slug) as unknown as GrupoCascata[];

  if (grupos.length === 0) {
    return NextResponse.json({ existe: false }, { status: 404 });
  }

  const config = getConfigOperacao();
  const escolhido =
    grupos.find((g) => g.membros_atuais < g.limite_membros) || grupos[grupos.length - 1]!;

  return NextResponse.json({
    existe: true,
    campanha_nome: escolhido.campanha_nome,
    nome_vitrine: config.nome_vitrine,
    pixel_meta_id: config.pixel_meta_id,
    lotado: escolhido.membros_atuais >= escolhido.limite_membros,
  });
}
