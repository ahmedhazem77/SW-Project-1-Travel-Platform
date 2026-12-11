import Link from "next/link";
import type { ReactNode } from "react";

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-md border p-10 text-center text-muted-foreground">{children}</div>;
}

export function LoadError({ message, href }: { message: string; href: string }) {
  return (
    <div role="alert" className="space-y-3 rounded-md border p-6 text-center">
      <p className="text-destructive">{message}</p>
      <Link href={href} className="text-sm underline">
        Try again
      </Link>
    </div>
  );
}

export function NoProvider({ kind }: { kind: "hotel" | "airline" }) {
  return (
    <div role="alert" className="rounded-md border p-6 text-center">
      <p className="font-medium">No {kind} is linked to your account.</p>
      <p className="text-sm text-muted-foreground">Ask an administrator to assign your moderator account to a {kind}.</p>
    </div>
  );
}

export const LINK_BUTTON =
  "inline-flex h-8 items-center rounded-md border px-3 text-sm hover:bg-muted";
export const PRIMARY_LINK =
  "inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground hover:opacity-90";
