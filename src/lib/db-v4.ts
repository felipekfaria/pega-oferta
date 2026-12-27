import { getDbV3 } from "./db-v3";

function lerCfg(chave: string, padrao: string): string {
  const db = getDbV3();
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return row?.valor ?? padrao;
}

function gravarCfg(chave: string, valor: string) {
  const db = getDbV3();
  db.prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, valor);
}

export interface MonitorPreco {
  id: string;
  titulo: string;
  url: string;
  loja: string;
  imagem_url: string;
  preco_atual: number;
  preco_alvo: number;
  menor_preco: number;
  ativo: number;
  status: "monitorando" | "alvo_atingido" | "erro";
  ultimo_check: string;
  criado_em: string;
}

let inicializadoV4 = false;

export function getDbV4() {
  const db = getDbV3();
  if (inicializadoV4) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS monitores_preco (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      url TEXT NOT NULL,
      loja TEXT NOT NULL DEFAULT 'outra',
      imagem_url TEXT NOT NULL DEFAULT '',
      preco_atual REAL NOT NULL DEFAULT 0,
      preco_alvo REAL NOT NULL DEFAULT 0,
      menor_preco REAL NOT NULL DEFAULT 0,
      ativo INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'monitorando',
      ultimo_check TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );
  `);

  try {
    db.exec("ALTER TABLE ofertas ADD COLUMN origem_label TEXT NOT NULL DEFAULT ''");
  } catch {
    /* coluna ja existe */
  }
  db.exec("UPDATE ofertas SET origem_label = 'Exemplo' WHERE exemplo = 1 AND origem_label = ''");
  seedV4(db);
  inicializadoV4 = true;
  return db;
}

function seedV4(db: ReturnType<typeof getDbV3>) {
  // Instalacao limpa: remove os monitores ficticios de demonstracao
  db.prepare("DELETE FROM monitores_preco WHERE id LIKE 'mon_demo%'").run();
}

/** Site que barra leitura demais (ver coleta-ritmo): daqui para baixo nao adianta. */
const BUSCA_PADRAO_MIN = 15;

/** De quantos em quantos minutos os sites sao lidos. */
export const lerBuscaMin = () => Math.max(BUSCA_PADRAO_MIN, Number(lerCfg("auto_intervalo_min", "")) || BUSCA_PADRAO_MIN);

export const salvarBuscaMin = (minutos: number) => gravarCfg("auto_intervalo_min", String(Math.min(720, Math.max(BUSCA_PADRAO_MIN, Math.round(minutos) || BUSCA_PADRAO_MIN))));
