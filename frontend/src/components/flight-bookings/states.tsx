import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Inbox, Info, TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Card className="items-center gap-2 px-6 py-10 text-center">
      <Inbox className="size-8 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{title}</p>
      {children && <div className="text-sm text-muted-foreground">{children}</div>}
    </Card>
  );
}

const NOTICE = {
  error: { icon: AlertCircle, className: "border-red-200 bg-red-50 text-red-800", role: "alert" },
  warning: { icon: TriangleAlert, className: "border-amber-200 bg-amber-50 text-amber-900", role: "status" },
  success: { icon: CheckCircle2, className: "border-green-200 bg-green-50 text-green-800", role: "status" },
  info: { icon: Info, className: "border-blue-200 bg-blue-50 text-blue-800", role: "status" },
} as const;

/** A coloured message box. Red, amber and green are used for status only. */
export function Notice({
  kind,
  title,
  children,
  className,
}: {
  kind: keyof typeof NOTICE;
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  const { icon: Icon, className: tone, role } = NOTICE[kind];
  return (
    <div role={role} className={cn("flex gap-3 rounded-lg border p-4 text-sm", tone, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="grid gap-1">
        <p className="font-medium">{title}</p>
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}

export function CardsSkeleton({ count = 3, label }: { count?: number; label: string }) {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, index) => (
        <Card key={index} className="gap-3 p-4">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ))}
    </div>
  );
}
