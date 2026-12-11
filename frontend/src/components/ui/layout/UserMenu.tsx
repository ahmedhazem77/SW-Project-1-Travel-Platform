"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/ui/auth/LogoutButton";
import { ROLE_LABELS } from "@/lib/format";
import type { Role } from "@/lib/types";

type Props = {
  name: string;
  email: string;
  role: Role;
};

const ITEM_CLASS = "block rounded-md px-3 py-2 text-sm hover:bg-muted";

export function UserMenu({ name, email, role }: Props) {
  const pathname = usePathname();
  // Remember which page the menu was opened on, so navigating closes it.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpenPath(null);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenPath(null);
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpenPath(open ? null : pathname)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-9 max-w-40 items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted"
      >
        <span className="truncate">{name}</span>
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-60 space-y-1 rounded-md border bg-background p-2 shadow-md"
        >
          <div className="border-b px-3 pb-2">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
            <p className="text-xs text-muted-foreground">{ROLE_LABELS[role]}</p>
          </div>
          <Link href="/account/profile" role="menuitem" className={ITEM_CLASS}>
            My profile
          </Link>
          <Link href="/account/password" role="menuitem" className={ITEM_CLASS}>
            Change password
          </Link>
          <div className="border-t pt-1">
            <LogoutButton />
          </div>
        </div>
      )}
    </div>
  );
}