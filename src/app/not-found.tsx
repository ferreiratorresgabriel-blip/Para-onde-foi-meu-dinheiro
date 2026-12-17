import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Esta página não existe</h1>
      <p className="mt-3 text-lg text-texto-2">O endereço pode ter mudado. Volte para o início e continue de lá.</p>
      <Link href="/inicio" className="mt-8 flex h-14 items-center justify-center rounded-2xl bg-grafite text-lg font-bold text-white">
        Ir para o início
      </Link>
    </main>
  );
}
