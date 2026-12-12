import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { chaveOpenAiConfigurada, gerarLegendaIa, salvarChaveOpenAi } from "@/lib/legenda-ia";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  return NextResponse.json({ configurado: chaveOpenAiConfigurada() });
}

/** Salva a chave e já testa gerando uma legenda de exemplo. */
export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { chave?: string };
  salvarChaveOpenAi(body.chave || "");
  const configurado = chaveOpenAiConfigurada();
  if (!configurado) return NextResponse.json({ configurado, teste: null });

  const legenda = await gerarLegendaIa({
    titulo: "Fone de Ouvido Bluetooth sem Fio",
    loja: "amazon",
    preco: 89.9,
    desconto_pct: 40,
    cupom: "",
    nichos: "tech",
  });
  const teste = legenda ? { ok: true, legenda } : { ok: false, erro: "A OpenAI recusou ou não respondeu." };
  return NextResponse.json({ configurado, teste });
}
