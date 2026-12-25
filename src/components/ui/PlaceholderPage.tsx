import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

/**
 * Honest placeholder for navigation destinations whose real screens are built
 * in a later section. It never implies that data exists behind it.
 */
export function PlaceholderPage({
  title,
  body,
  builtIn,
}: {
  title: string;
  body: string;
  builtIn: string;
}) {
  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col gap-6 px-5 py-6">
      <Link href="/chat" className="inline-flex w-fit items-center gap-2" aria-label="Back to Medixly">
        <Logo />
      </Link>
      <div className="card px-5 py-6">
        <h1 className="display text-title">{title}</h1>
        <p className="mt-2 text-sm text-foreground-muted">{body}</p>
        <p className="mt-3 note px-3 py-2 text-xs">
          Development preview. This screen is built in {builtIn}. No information is stored yet.
        </p>
      </div>
      <Link href="/chat" className="text-sm underline underline-offset-4">
        Back to the conversation
      </Link>
    </main>
  );
}
