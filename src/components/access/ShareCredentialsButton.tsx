"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { toast } from "sonner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuthStore } from "@/store/authStore";

export interface CredentialsRow {
  username?: string | null;
  password?: string | null;
  schoolName?: string | null;
}

export function buildCredentialsTemplate(row: CredentialsRow): string {
  const lines = [
    "Parentseye Dashboard Login Credential",
    "",
    "Your login details:",
    `Username: ${row.username ?? ""}`,
    `Password: ${row.password ?? ""}`,
  ];

  if (typeof window !== "undefined") {
    lines.push(`Login: ${window.location.origin}/login`);
  }

  return lines.join("\n");
}

export function ShareCredentialsButton({ row }: { row: CredentialsRow }) {
  const loggedInUsername = useAuthStore((s) => s.decodedToken?.username);
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  if (loggedInUsername === "supersupport" || !row.username || !row.password) {
    return null;
  }

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(buildCredentialsTemplate(row));
      toast.success("Credentials copied");
      setCopied(true);
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn’t copy credentials");
    }
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={handleClick}
          aria-label={`Share credentials for ${row.schoolName ?? row.username}`}
          className="p-1 rounded shrink-0 cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-manipulation"
        >
          {copied ? (
            <Check aria-hidden="true" className="h-4 w-4 text-green-600" />
          ) : (
            <Share2 aria-hidden="true" className="h-4 w-4 text-gray-700" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent>Share credentials</TooltipContent>
    </Tooltip>
  );
}
