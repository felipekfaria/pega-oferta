import { NextResponse } from "next/server";
import { escolherGrupoDaCascata, registrarCliqueCascata } from "@/lib/db-v3";

/** Resolve o grupo da cascata e redireciona pro WhatsApp. Chamado pela tela de /entrar/[slug] (apos o pixel disparar). */
export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const { searchParams } = new URL(req.url);
  const utmSource = searchParams.get("utm_source") || "direto";

  const escolhido = escolherGrupoDaCascata(slug);
  if (!escolhido) {
    return new Response(null, { status: 307, headers: { Location: "/vitrine" } });
  }

  registrarCliqueCascata(slug, escolhido.id, utmSource);
  return NextResponse.redirect(escolhido.link_convite, { status: 302 });
}
