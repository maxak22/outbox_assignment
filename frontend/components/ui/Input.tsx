import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const fieldClasses =
  "block w-full rounded-lg border-0 py-2 px-3 text-sm text-zinc-900 shadow-sm ring-1 ring-inset ring-zinc-200 placeholder:text-zinc-400 transition-shadow focus:ring-2 focus:ring-inset focus:ring-zinc-900 disabled:bg-zinc-50 disabled:text-zinc-400";

function FieldWrapper({
  label,
  error,
  hint,
  htmlFor,
  children,
}: {
  label?: string;
  error?: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div>
      {label && (
        <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-zinc-700">
          {label}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-zinc-400">{hint}</p>}
      {error && <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, className, id, ...rest }: InputProps) {
  // Falls back to a generated id so <label htmlFor> always resolves, even
  // if a caller renders <Input label="..." /> without passing one.
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <FieldWrapper label={label} error={error} hint={hint} htmlFor={inputId}>
      <input
        id={inputId}
        className={cn(fieldClasses, error && "ring-rose-300 focus:ring-rose-500", className)}
        {...rest}
      />
    </FieldWrapper>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Textarea({ label, error, hint, className, id, ...rest }: TextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;

  return (
    <FieldWrapper label={label} error={error} hint={hint} htmlFor={textareaId}>
      <textarea
        id={textareaId}
        className={cn(fieldClasses, "resize-none", error && "ring-rose-300 focus:ring-rose-500", className)}
        {...rest}
      />
    </FieldWrapper>
  );
}
