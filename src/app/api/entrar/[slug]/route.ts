import { NextResponse } from "next/server";
import { getConfigOperacao } from "@/lib/db";
import { escolherGrupoDaCascata } from "@/lib/db-v3";

/** Dados da campanha pra tela de /entrar/[slug] (pixel, titulo, se o grupo escolhido ja esta lotado). */
export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const escolhido = escolherGrupoDaCascata(slug);
  if (!escolhido) {
    return NextResponse.json({ existe: false }, { status: 404 });
  }

  const config = getConfigOperacao();
  return NextResponse.json({
    existe: true,
    campanha_nome: escolhido.campanha_nome,
    nome_vitrine: config.nome_vitrine,
    pixel_meta_id: config.pixel_meta_id,
    lotado: escolhido.membros_atuais >= escolhido.limite_membros,
  });
}
