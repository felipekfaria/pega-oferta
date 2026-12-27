"use client";

import { use, useEffect, useState } from "react";
import Script from "next/script";
import { ArrowUpRight, Flame, MessageCircle, Tag } from "lucide-react";

interface InfoCampanha {
  existe: boolean;
  campanha_nome?: string;
  nome_vitrine?: string;
  pixel_meta_id?: string;
  lotado?: boolean;
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

// Tela publica de entrada em campanha (Meta Ads): mostra o pixel e um botao, e so entao
// resolve o grupo certo via cascata (ver /api/entrar/[slug] e [slug]/ir, que reusam a mesma
// logica de escolha de grupo do redirect direto em /entrar/[slug] sem tela — ver route.ts
// removido deste path; links antigos sem tela hoje passam por aqui tambem).
export default function EntrarPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [info, setInfo] = useState<InfoCampanha | null>(null);
  const [indo, setIndo] = useState(false);

  useEffect(() => {
    fetch(`/api/entrar/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => setInfo({ existe: false }));
  }, [slug]);

  function entrarNoGrupo() {
    setIndo(true);
    if (typeof window !== "undefined" && window.fbq) {
      window.fbq("track", "Contact");
    }
    const utm = new URLSearchParams(window.location.search).get("utm_source") || "meta_ads";
    window.location.href = `/api/entrar/${encodeURIComponent(slug)}/ir?utm_source=${encodeURIComponent(utm)}`;
  }

  const temPixel = Boolean(info?.pixel_meta_id);

  return (
    <div className="min-h-screen bg-fundo text-tinta">
      {temPixel && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${info?.pixel_meta_id}');
            fbq('track', 'PageView');
          `}
        </Script>
      )}

      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 py-10 text-center">
        {info === null ? (
          <p className="text-sm text-tinta-3">Carregando...</p>
        ) : !info.existe ? (
          <div className="caixa p-8">
            <Tag className="mx-auto h-8 w-8 text-fogo" />
            <p className="mt-3 text-[15px] font-semibold">Esse link não existe mais.</p>
          </div>
        ) : (
          <>
            <span className="glow-fogo mb-5 flex h-16 w-16 items-center justify-center rounded-[18px] bg-acao text-acao-texto">
              <Flame className="h-8 w-8" />
            </span>

            <p className="sobrelinha mb-1.5">{info.nome_vitrine || "Pega Oferta"}</p>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {info.campanha_nome || "Entrar no grupo"}
            </h1>
            <p className="mt-2.5 text-[15px] text-tinta-2">
              Ofertas verificadas direto no seu WhatsApp, todos os dias. Toque abaixo para entrar
              no grupo com vaga agora.
            </p>

            <button
              type="button"
              onClick={entrarNoGrupo}
              disabled={indo}
              className="glow-fogo mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-acao px-6 text-[15px] font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-70"
            >
              <MessageCircle className="h-4.5 w-4.5" />
              <span>{indo ? "Abrindo o grupo..." : "Entrar no grupo"}</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>

            <p className="mt-4 text-xs text-tinta-3">Grátis, sem spam. Saia quando quiser.</p>
          </>
        )}
      </main>
    </div>
  );
}
