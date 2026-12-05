import { cn } from "@/lib/utils";

/**
 * Shared input styling for the floating-label fields (56px tall, #F7F7F5 field).
 * Uses `text-[16px]` on phones (`sm:text-[15px]`) so iOS Safari never auto-zooms
 * the viewport on focus while matching studymw-auth-next's exact visual proportions.
 */
export const inputBaseClass =
  "h-[56px] w-full rounded-xl border bg-field px-4 pt-[18px] pb-[14px] text-[16px] sm:text-[15px] text-neutral-900 transition focus:border-brand-700 focus:bg-white focus:outline-none";

type FloatingFieldProps = {
  id: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  inputMode?: "text" | "email" | "numeric";
  autoComplete?: string;
  enterKeyHint?: "next" | "done" | "go";
  maxLength?: number;
  /** Error message; `undefined` means the field is valid. */
  error?: string;
  errorId: string;
  ariaDescribedBy?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /** Extra classes appended to the input (e.g. `pr-12`). */
  className?: string;
  /** Classes for the outer field wrapper (e.g. spacing like `mt-3`). */
  wrapperClassName?: string;
};

/**
 * Text field with a label that behaves like a placeholder: it floats up when
 * the field is focused or filled (CSS-driven, see `.float-label` in globals.css).
 */
export function FloatingField({
  id,
  label,
  name,
  value,
  onChange,
  type = "text",
  inputMode,
  autoComplete,
  enterKeyHint,
  maxLength,
  error,
  errorId,
  ariaDescribedBy,
  inputRef,
  onKeyDown,
  className,
  wrapperClassName,
}: FloatingFieldProps) {
  return (
    <div className={cn("field", wrapperClassName)}>
      <div className="field-box">
        <input
          id={id}
          ref={inputRef}
          name={name}
          type={type}
          value={value}
          inputMode={inputMode}
          maxLength={maxLength}
          placeholder=" "
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          aria-describedby={ariaDescribedBy}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className={cn(
            inputBaseClass,
            error ? "border-red-500" : "border-line",
            className,
          )}
        />
        <label className="float-label" htmlFor={id}>
          {label}
        </label>
      </div>
      <p
        id={errorId}
        role="alert"
        className={cn("mt-1 px-1 text-xs text-red-600", !error && "hidden")}
      >
        {error ?? ""}
      </p>
    </div>
  );
}
