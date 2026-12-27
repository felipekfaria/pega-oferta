"use client";

import { useEffect, useState } from "react";

/** App ID + Client Secret da API oficial do Mercado Livre: busca ofertas direto no catalogo. */
export function MercadoLivreApiCard() {
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/afiliados/mercadolivre")
      .then((r) => r.json())
      .then((d: { configurado?: boolean; app_id?: string }) => {
        setConfigurado(Boolean(d.configurado));
        setAppId(d.app_id || "");
      })
      .catch(() => {});
  }, []);

  async function salvar() {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/mercadolivre", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app_id: appId, secret }),
      });
      const d = (await r.json()) as {
        configurado?: boolean;
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      setConfigurado(Boolean(d.configurado));
      setSecret("");
      if (!d.configurado) setMsg({ ok: true, texto: "Desligada. O ML continua só pela tag colada acima." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: `Funcionando. Exemplo: ${d.teste.link}` });
      else setMsg({ ok: false, texto: `Salvo, mas o Mercado Livre recusou: ${d.teste?.erro || "erro desconhecido"}` });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section>
      <h3>Catálogo oficial (opcional)</h3>
      <p className="dica mt-2">
        Com o App ID e o Client Secret o pega busca ofertas direto no catálogo do ML, sem depender de link de grupo.
        Peça as credenciais em developers.mercadolibre.com.br → Minhas aplicações.
      </p>
      <div className="formu mt-5">
        <label>
          App ID
          <input value={appId} onChange={(e) => setAppId(e.target.value)} className="num campo" />
        </label>
        <label>
          Client Secret
          <input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={configurado ? "Guardada. Vazio mantém a mesma" : ""}
            className="campo"
            autoComplete="off"
          />
        </label>
        <button type="button" onClick={salvar} disabled={salvando} className="fn-bot is-forte">
          {salvando ? "Testando" : "Salvar e testar"}
        </button>
        {msg && (
          <p role="status" className={`dica break-all ${msg.ok ? "is-ok" : "is-erro"}`}>
            {msg.texto}
          </p>
        )}
      </div>
    </section>
  );
}
