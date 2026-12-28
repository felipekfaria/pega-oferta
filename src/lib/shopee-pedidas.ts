import { getDb } from "./db";

// O que o agente mandou procurar na Shopee. Cada palavra vale alguns dias e sai sozinha.

const CHAVE = "shopee_pedidas";
export const MAX_PEDIDAS = 8;
export const DIAS_PEDIDA = 3;
export interface Pedida {
  palavra: string;
  ate: string;
}

export function palavrasPedidas(): Pedida[] {
  const v = (getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(CHAVE) as { valor: string } | undefined)?.valor;
  try {
    return (JSON.parse(v || "[]") as Pedida[]).filter((p) => p.ate > new Date().toISOString());
  } catch {
    return [];
  }
}

function salvar(lista: Pedida[]) {
  getDb().prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(CHAVE, JSON.stringify(lista));
}

/** Pedir de novo renova o prazo. false = lista cheia. */
export function pedirPalavra(palavra: string): boolean {
  const outras = palavrasPedidas().filter((p) => p.palavra !== palavra);
  if (outras.length >= MAX_PEDIDAS) return false;
  salvar([...outras, { palavra, ate: new Date(Date.now() + DIAS_PEDIDA * 86_400_000).toISOString() }]);
  return true;
}

export function esquecerPalavra(palavra: string): boolean {
  const antes = palavrasPedidas();
  salvar(antes.filter((p) => p.palavra !== palavra));
  return antes.some((p) => p.palavra === palavra);
}
