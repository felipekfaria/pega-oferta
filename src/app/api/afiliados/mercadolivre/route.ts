import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import {
  buscarItensMercadoLivre,
  salvarCredenciaisMercadoLivre,
  statusMercadoLivreApi,
} from "@/lib/mercadolivre-api";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  return NextResponse.json(statusMercadoLivreApi());
}

/** Salva App ID e Client Secret e ja testa buscando um item de verdade. */
export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { app_id?: string; secret?: string };
  salvarCredenciaisMercadoLivre(body.app_id || "", body.secret);
  const status = statusMercadoLivreApi();
  if (!status.configurado) return NextResponse.json({ ...status, teste: null });
  const r = await buscarItensMercadoLivre("oferta", 0, 1);
  const teste = r.ok ? { ok: true, link: r.itens[0]?.permalink || "(sem resultado, mas a API respondeu)" } : r;
  return NextResponse.json({ ...status, teste });
}
