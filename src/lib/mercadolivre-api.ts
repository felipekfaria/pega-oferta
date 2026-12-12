import { getDb } from "./db";

/**
 * API oficial do Mercado Livre (developers.mercadolibre.com). App ID + Client Secret geram um
 * token de aplicativo (client_credentials), sem precisar de login de usuario, pra buscar itens
 * publicos por categoria/palavra-chave e pegar preco/estoque direto da loja.
 * Credenciais: https://developers.mercadolibre.com.br → Minhas aplicacoes → criar aplicacao.
 */
const TOKEN_URL = "https://api.mercadolibre.com/oauth/token";
const SEARCH_URL = "https://api.mercadolibre.com/sites/MLB/search";

let tokenCache: { token: string; expiraEm: number } | null = null;

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return (row?.valor || "").trim();
}

function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chave, valor);
}

export function credenciaisMercadoLivre(): { appId: string; secret: string } | null {
  const appId = lerCfg("ml_api_app_id");
  const secret = lerCfg("ml_api_secret");
  return appId && secret ? { appId, secret } : null;
}

/** O que a tela pode ver: nunca devolve o Client Secret. */
export function statusMercadoLivreApi(): { configurado: boolean; app_id: string } {
  return { configurado: Boolean(credenciaisMercadoLivre()), app_id: lerCfg("ml_api_app_id") };
}

export function salvarCredenciaisMercadoLivre(appId: string, secret?: string) {
  gravarCfg("ml_api_app_id", appId.trim());
  // Secret vazia mantem a atual (a tela nao recebe o Secret de volta)
  if (secret !== undefined && secret.trim()) gravarCfg("ml_api_secret", secret.trim());
  if (!appId.trim()) gravarCfg("ml_api_secret", "");
  tokenCache = null;
}

async function tokenDeAplicativo(
  cred = credenciaisMercadoLivre()
): Promise<{ ok: true; token: string } | { ok: false; erro: string }> {
  if (!cred) return { ok: false, erro: "App ID e Client Secret do Mercado Livre não configurados." };
  if (tokenCache && tokenCache.expiraEm > Date.now()) return { ok: true, token: tokenCache.token };

  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: cred.appId,
        client_secret: cred.secret,
      }),
    });
    const d = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      message?: string;
      error?: string;
    };
    if (!res.ok || !d.access_token) {
      return { ok: false, erro: d.message || d.error || `Mercado Livre respondeu ${res.status}.` };
    }
    tokenCache = { token: d.access_token, expiraEm: Date.now() + (d.expires_in || 21600) * 1000 - 60_000 };
    return { ok: true, token: d.access_token };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com o Mercado Livre." };
  }
}

export interface MLItemBusca {
  id: string;
  title: string;
  price: number;
  original_price: number | null;
  thumbnail: string;
  permalink: string;
  sold_quantity?: number;
  seller?: { nickname?: string };
}

/** Busca publica por palavra-chave (sites/MLB/search). offset pagina, limit maximo 50. */
export async function buscarItensMercadoLivre(
  query: string,
  offset = 0,
  limit = 50,
  cred = credenciaisMercadoLivre()
): Promise<{ ok: true; itens: MLItemBusca[] } | { ok: false; erro: string }> {
  const tok = await tokenDeAplicativo(cred);
  if (!tok.ok) return tok;

  try {
    const url = new URL(SEARCH_URL);
    url.searchParams.set("q", query);
    url.searchParams.set("offset", String(offset));
    url.searchParams.set("limit", String(limit));
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${tok.token}` },
    });
    const d = (await res.json().catch(() => ({}))) as { results?: MLItemBusca[]; message?: string; error?: string };
    if (!res.ok) return { ok: false, erro: d.message || d.error || `Mercado Livre respondeu ${res.status}.` };
    return { ok: true, itens: d.results || [] };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com o Mercado Livre." };
  }
}
