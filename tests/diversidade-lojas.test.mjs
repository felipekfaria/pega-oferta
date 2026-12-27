// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { selecionarFilaComDiversidade } from "../src/lib/diversidade-lojas.ts";

const fila = [
  { oferta_id: "ml-nova", loja: "mercadolivre", criado_em: "2026-12-09T12:00:00.000Z" },
  { oferta_id: "ml-antiga", loja: "mercadolivre", criado_em: "2026-12-09T11:00:00.000Z" },
  { oferta_id: "shopee-nova", loja: "shopee", criado_em: "2026-12-09T10:00:00.000Z" },
  { oferta_id: "amazon-nova", loja: "amazon", criado_em: "2026-12-09T09:00:00.000Z" },
];

test("grupo prioriza a loja que menos apareceu hoje", () => {
  const ids = selecionarFilaComDiversidade(fila, { mercadolivre: 8, shopee: 1, amazon: 3 }, 1);
  assert.deepEqual(ids, ["shopee-nova"]);
});

test("grupo intercala lojas dentro do mesmo ciclo", () => {
  const ids = selecionarFilaComDiversidade(fila, {}, 3);
  assert.deepEqual(ids, ["ml-nova", "shopee-nova", "amazon-nova"]);
});

test("grupo continua com a loja disponivel quando as outras acabam", () => {
  const ids = selecionarFilaComDiversidade(fila.slice(0, 2), { mercadolivre: 20, shopee: 0 }, 2);
  assert.deepEqual(ids, ["ml-nova", "ml-antiga"]);
});
