"use client";

import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordCell({ password }: { password?: string | null }) {
  const [show, setShow] = useState(false);
  const value = password ?? "";

  return (
    <div className="flex items-center justify-center gap-2">
      <span className="font-mono">
        {show ? value : "•".repeat(value.length || 8)}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShow((prev) => !prev);
        }}
        aria-label={show ? "Hide password" : "Show password"}
        className="p-1 rounded shrink-0 cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-manipulation"
      >
        {show ? (
          <EyeOff aria-hidden="true" className="h-4 w-4 text-gray-700" />
        ) : (
          <Eye aria-hidden="true" className="h-4 w-4 text-gray-700" />
        )}
      </button>
    </div>
  );
}
