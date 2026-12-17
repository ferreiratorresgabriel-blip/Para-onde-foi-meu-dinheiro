"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Share } from "lucide-react";
import { ativarAvisos, desativarAvisos, enviarAvisoTeste } from "@/app/(app)/configuracoes/avisos-actions";

type PushState = "conferindo" | "sem-suporte" | "sem-https" | "iphone-no-navegador" | "bloqueado" | "desligado" | "ligado";

/** Onde o cartão aparece: na aba Contas ele só aparece enquanto falta ativar. */
type Place = "contas" | "configuracoes";

const HIDDEN_KEY = "lembretes-cartao-oculto";

/** Chave pública VAPID (base64url) no formato que o navegador pede. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function sameKey(current: ArrayBuffer | null, expected: Uint8Array): boolean {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === expected.length && bytes.every((byte, i) => byte === expected[i]);
}

function isIPhone(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalled(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function detect(): Promise<PushState> {
  if (!window.isSecureContext) return "sem-https";
  if (isIPhone() && !isInstalled()) return "iphone-no-navegador";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "sem-suporte";
  if (Notification.permission === "denied") return "bloqueado";
  if (Notification.permission === "granted" && (await currentSubscription())) return "ligado";
  return "desligado";
}

/**
 * Lembretes no celular: explica antes de pedir a permissão (o pedido só sai depois
 * de um toque), mostra o passo a passo do iPhone e permite testar ou desativar.
 */
export function PushCard({ publicKey, place }: { publicKey: string | null; place: Place }) {
  const [state, setState] = useState<PushState>("conferindo");
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    detect()
      .then(async (found) => {
        if (!active) return;
        setState(found);
        setHidden(place === "contas" && localStorage.getItem(HIDDEN_KEY) === "1");
        // O aparelho já estava inscrito: confirma com o servidor (o banco pode ter sido recriado).
        if (found === "ligado" && publicKey && !sessionStorage.getItem("lembretes-sincronizados")) {
          const subscription = await currentSubscription();
          if (subscription) await ativarAvisos(subscription.toJSON());
          sessionStorage.setItem("lembretes-sincronizados", "1");
        }
      })
      .catch(() => active && setState("sem-suporte"));
    return () => {
      active = false;
    };
  }, [place, publicKey]);

  async function enable() {
    if (!publicKey) return;
    setBusy(true);
    setNote(null);
    try {
      // O pedido de permissão precisa ser a primeira coisa depois do toque (exigência do iPhone).
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "bloqueado" : "desligado");
        return;
      }
      await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      const registration = await navigator.serviceWorker.ready;
      const key = keyBytes(publicKey);
      let subscription = await registration.pushManager.getSubscription();
      if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
        // As chaves do servidor mudaram: refaz a inscrição com as novas.
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const result = await ativarAvisos(subscription.toJSON());
      if (!result.ok) {
        setNote(result.error);
        return;
      }
      setState("ligado");
      setNote("Pronto! Os lembretes vão chegar neste celular.");
    } catch {
      setNote("Não consegui ativar os lembretes neste aparelho. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setNote(null);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await desativarAvisos(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState("desligado");
      setNote("Lembretes desativados neste celular.");
    } catch {
      setNote("Não consegui desativar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setNote(null);
    try {
      const result = await enviarAvisoTeste();
      setNote(result.ok ? (result.message ?? null) : result.error);
    } catch {
      setNote("Não consegui mandar o teste. Confira a internet e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  function hideForNow() {
    localStorage.setItem(HIDDEN_KEY, "1");
    setHidden(true);
  }

  if (state === "conferindo") return null;

  if (place === "contas") {
    // Na aba Contas: só quando dá para fazer algo agora, e some com "Agora não".
    if (!publicKey || hidden || (state !== "desligado" && state !== "iphone-no-navegador" && !(state === "ligado" && note))) return null;
  }

  const button = "flex h-12 items-center justify-center rounded-2xl px-4 text-base font-bold transition active:scale-[0.99] disabled:opacity-60";

  return (
    <section aria-labelledby="lembretes-titulo" className="rounded-3xl bg-nevoa p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white" aria-hidden>
          {state === "bloqueado" ? <BellOff size={22} /> : <BellRing size={22} />}
        </span>
        <div className="flex-1">
          <h2 id="lembretes-titulo" className="text-lg font-extrabold leading-snug">
            {state === "ligado" ? "Lembretes ativados neste celular" : "Lembrete antes de vencer"}
          </h2>
          <Explanation state={state} configured={publicKey !== null} />
        </div>
      </div>

      {note && (
        <p role="status" className="mt-4 rounded-2xl bg-white px-4 py-3 text-base font-semibold">
          {note}
        </p>
      )}

      {publicKey && state === "desligado" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={enable} disabled={busy} className={`${button} flex-1 bg-grafite text-white`}>
            {busy ? "Ativando..." : "Ativar lembretes"}
          </button>
          {place === "contas" && (
            <button type="button" onClick={hideForNow} className={`${button} bg-white`}>
              Agora não
            </button>
          )}
        </div>
      )}

      {publicKey && state === "ligado" && place === "configuracoes" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={test} disabled={busy} className={`${button} flex-1 bg-grafite text-white`}>
            Mandar um teste
          </button>
          <button type="button" onClick={disable} disabled={busy} className={`${button} bg-white`}>
            Desativar
          </button>
        </div>
      )}
    </section>
  );
}

function Explanation({ state, configured }: { state: PushState; configured: boolean }) {
  const text = "mt-1 text-base leading-relaxed text-texto-2";
  if (!configured) {
    return (
      <p className={text}>
        As notificações ainda não foram ligadas no servidor do app. Veja a seção &ldquo;Lembretes&rdquo; do README. Enquanto isso, use
        &ldquo;Pôr na agenda&rdquo; em cada conta.
      </p>
    );
  }
  switch (state) {
    case "ligado":
      return (
        <p className={text}>
          Aviso um dia antes (ou quando você escolher), no dia do vencimento e, se atrasar, um por dia até você pagar.
        </p>
      );
    case "desligado":
      return (
        <p className={text}>
          Mando um aviso antes de cada conta vencer, outro no dia e, se atrasar, um por dia até você pagar. O celular vai pedir
          sua permissão.
        </p>
      );
    case "iphone-no-navegador":
      return (
        <>
          <p className={text}>No iPhone, os lembretes só chegam com o app na tela de início:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-base leading-relaxed">
            <li>
              Toque em Compartilhar <Share aria-label="(ícone de quadrado com seta)" size={16} className="inline align-[-2px]" />.
            </li>
            <li>Escolha &ldquo;Adicionar à Tela de Início&rdquo;.</li>
            <li>Abra o app pelo ícone e ative os lembretes aqui.</li>
          </ol>
        </>
      );
    case "bloqueado":
      return (
        <p className={text}>
          As notificações estão bloqueadas para este app. Para receber os lembretes, libere nos ajustes do celular (ou no cadeado ao lado do
          endereço, no navegador) e volte aqui.
        </p>
      );
    case "sem-https":
      return (
        <p className={text}>
          Os lembretes só funcionam quando o app é aberto por um endereço com https. Enquanto isso, use &ldquo;Pôr na agenda&rdquo; em cada
          conta.
        </p>
      );
    default:
      return (
        <p className={text}>
          Este navegador não recebe lembretes. No Android, use o Chrome; no iPhone, instale o app na tela de início. Enquanto isso, use
          &ldquo;Pôr na agenda&rdquo; em cada conta.
        </p>
      );
  }
}
