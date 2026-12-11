"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generateTemporaryPassword } from "@/lib/password";

export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable: the value is still visible to copy manually.
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={copy}
      disabled={!value}
    >
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

type Props = {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
};

export function TempPasswordField({
  id,
  label = "Temporary password",
  value,
  onChange,
  error,
}: Props) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          className="min-w-0 flex-1 font-mono"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange(generateTemporaryPassword())}
        >
          Generate
        </Button>
        <CopyButton value={value} />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}