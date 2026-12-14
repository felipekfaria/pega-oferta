import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { listarOfertasSuspeitas, revisarOfertaSuspeita } from "@/lib/grupos";

export const dynamic = "force-dynamic";

/** Ofertas onde o titulo e o link parecem ser de produtos diferentes, aguardando revisao. */
export async function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  return NextResponse.json({ ofertas: listarOfertasSuspeitas() });
}

/** Libera (volta a poder ser enviada) ou descarta de vez uma oferta suspeita. */
export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { oferta_id?: string; decisao?: string };
  const ofertaId = String(body.oferta_id || "").trim();
  if (!ofertaId) return NextResponse.json({ erro: "Campo oferta_id obrigatorio." }, { status: 400 });
  if (body.decisao !== "liberar" && body.decisao !== "descartar") {
    return NextResponse.json({ erro: "Campo decisao precisa ser 'liberar' ou 'descartar'." }, { status: 400 });
  }
  const ok = revisarOfertaSuspeita(ofertaId, body.decisao);
  if (!ok) return NextResponse.json({ erro: "Oferta nao encontrada ou ja revisada." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
