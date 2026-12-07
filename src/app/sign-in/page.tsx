import { redirect } from "next/navigation";
import { getViewer } from "@/lib/data/league";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next } = await searchParams;
  const viewer = await getViewer().catch(() => null);
  if (viewer) redirect(typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/");

  return (
    <div className="flex flex-1 flex-col bg-forest-900">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-8 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-gold-500/60 font-display text-2xl text-gold-500">C</span>
          <h1 className="mt-4 font-display text-3xl text-white">Connect League Golf</h1>
          <p className="mt-1 text-sm uppercase tracking-[0.2em] text-gold-500">Hidden Lake Golf Club</p>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <SignInForm next={typeof next === "string" ? next : undefined} />
        </div>
        <p className="mt-6 text-center text-sm text-forest-100/70">
          Private league. Accounts are by invitation from the commissioner.
        </p>
      </div>
    </div>
  );
}
