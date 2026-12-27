/**
 * Moeda do sistema: BRL (padrao, Brasil) ou EUR (grupos em Portugal, ex.: Amazon.es).
 * Cada instancia roda com uma moeda so, escolhida no .env: PEGA_MOEDA no servidor e
 * NEXT_PUBLIC_PEGA_MOEDA (mesmo valor) pras telas do painel. Quem roda os dois grupos
 * (BR e PT) sobe duas instancias do pega-oferta, uma com cada .env.
 */
export type Moeda = "BRL" | "EUR";

const BRUTO = (process.env.PEGA_MOEDA || process.env.NEXT_PUBLIC_PEGA_MOEDA || "BRL").toUpperCase();
export const MOEDA_ATUAL: Moeda = BRUTO === "EUR" ? "EUR" : "BRL";

const CONFIG: Record<Moeda, { simbolo: string; locale: string; iso: string }> = {
  BRL: { simbolo: "R$", locale: "pt-BR", iso: "BRL" },
  EUR: { simbolo: "€", locale: "pt-PT", iso: "EUR" },
};

/** "R$" ou "€", pra montar texto na mao (ex.: `${simboloMoeda()} ${valor}`). */
export function simboloMoeda(): string {
  return CONFIG[MOEDA_ATUAL].simbolo;
}

/** Preco por extenso na moeda configurada: "R$ 179,90" ou "179,90 €". NBSP trocado por espaco normal. */
export function formatarPreco(valor: number): string {
  const c = CONFIG[MOEDA_ATUAL];
  return new Intl.NumberFormat(c.locale, { style: "currency", currency: c.iso })
    .format(valor)
    .replace(/\u00a0/g, " ");
}
