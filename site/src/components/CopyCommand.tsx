import { useEffect, useRef, useState } from "react";
import { Button, type ButtonProps } from "./ui/button";

export type CopyCommandProps = {
  /** Copied exactly as given */
  command: string;
  /** The button's text at rest */
  label: string;
  /** The button's text for 2 seconds after a copy; also announced */
  copiedLabel: string;
  /** Shown with the command when the browser refuses the clipboard */
  failedText: string;
  size?: ButtonProps["size"];
  /** primary for the main action of a page, secondary (the default) on cards and in code blocks */
  variant?: "primary" | "secondary";
};

const COPIED_MS = 2000;

export function CopyCommand({ command, label, copiedLabel, failedText, size, variant = "secondary" }: CopyCommandProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef(0);
  const latest = useRef(0);

  // Another command (or leaving the page) ends the old message
  useEffect(() => {
    setState("idle");
    return () => {
      latest.current++;
      window.clearTimeout(timer.current);
    };
  }, [command]);

  const copy = async () => {
    const attempt = ++latest.current;
    window.clearTimeout(timer.current);
    let ok = true;
    try {
      // Without a secure context navigator.clipboard is undefined, which ends here as well
      await navigator.clipboard.writeText(command);
    } catch {
      ok = false;
    }
    if (attempt !== latest.current) return;
    setState(ok ? "copied" : "failed");
    if (ok) timer.current = window.setTimeout(() => setState("idle"), COPIED_MS);
  };

  const copied = state === "copied";
  return (
    <span className="copy-command" data-failed={state === "failed" || undefined}>
      <Button variant={variant} size={size} icon={copied ? <CheckIcon /> : <CopyIcon />} onClick={copy}>
        <span className="copy-command__label" data-other={copied ? label : copiedLabel}>
          {copied ? copiedLabel : label}
        </span>
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
      {state === "failed" && (
        <span className="copy-command__fallback">
          <span role="alert">{failedText}</span>
          <code className="copy-command__text" tabIndex={0}>
            {command}
          </code>
        </span>
      )}
    </span>
  );
}

/* Icons: Hugeicons Free (MIT, © Hugeicons), as drawn in affectUI's text-field-clean.tsx */
function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 15c0-2.828 0-4.243.879-5.121C10.757 9 12.172 9 15 9h1c2.828 0 4.243 0 5.121.879C22 10.757 22 12.172 22 15v1c0 2.828 0 4.243-.879 5.121C20.243 22 18.828 22 16 22h-1c-2.828 0-4.243 0-5.121-.879C9 20.243 9 18.828 9 16v-1Z" />
      <path d="M17 9c-.003-2.957-.047-4.489-.908-5.538a4 4 0 0 0-.554-.554C14.43 2 12.788 2 9.5 2c-3.287 0-4.931 0-6.038.908a4 4 0 0 0-.554.554C2 4.57 2 6.212 2 9.5c0 3.287 0 4.931.908 6.038a4 4 0 0 0 .554.554c1.05.86 2.58.906 5.538.908" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5 9.5 17 19 7" />
    </svg>
  );
}
