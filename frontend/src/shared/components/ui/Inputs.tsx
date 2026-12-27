import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as SliderPrimitive from "@radix-ui/react-slider";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { Calendar, Check, ChevronDown, Eye, EyeOff, Search } from "lucide-react";
import {
  forwardRef,
  useId,
  useMemo,
  useState,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

import { cn } from "@/shared/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, className, id, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

    return (
      <div className="space-y-1.5">
        {label ? (
          <label htmlFor={inputId} className="block text-sm font-medium text-text-primary">
            {label}
          </label>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            "flex h-11 w-full rounded-md border bg-surface px-3.5 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:outline-none focus:ring-2 focus:ring-accent-text disabled:cursor-not-allowed disabled:opacity-50",
            error ? "border-status-danger" : "border-border hover:border-border-strong",
            className,
          )}
          {...props}
        />
        {error ? (
          <p id={`${inputId}-error`} role="alert" className="text-xs text-status-danger">
            {error}
          </p>
        ) : hint ? (
          <p id={`${inputId}-hint`} className="text-xs text-text-muted">
            {hint}
          </p>
        ) : null}
      </div>
    );
  },
);
Input.displayName = "Input";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  showCounter?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      hint,
      error,
      maxLength,
      value,
      defaultValue,
      showCounter = true,
      className,
      id,
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const currentLen =
      typeof value === "string"
        ? value.length
        : typeof defaultValue === "string"
          ? defaultValue.length
          : 0;

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label htmlFor={textareaId} className="block text-sm font-medium text-text-primary">
              {label}
            </label>
          ) : (
            <span />
          )}
          {showCounter && maxLength ? (
            <span className="font-mono text-xs tabular-nums text-text-muted">
              {currentLen}/{maxLength}
            </span>
          ) : null}
        </div>
        <textarea
          ref={ref}
          id={textareaId}
          maxLength={maxLength}
          value={value}
          defaultValue={defaultValue}
          aria-invalid={Boolean(error) || undefined}
          className={cn(
            "min-h-[104px] w-full rounded-md border bg-surface px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:outline-none focus:ring-2 focus:ring-accent-text disabled:cursor-not-allowed disabled:opacity-50",
            error ? "border-status-danger" : "border-border hover:border-border-strong",
            className,
          )}
          {...props}
        />
        {error ? (
          <p role="alert" className="text-xs text-status-danger">
            {error}
          </p>
        ) : hint ? (
          <p className="text-xs text-text-muted">{hint}</p>
        ) : null}
      </div>
    );
  },
);
Textarea.displayName = "Textarea";

function evaluatePasswordStrength(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: "Enter password" };
  let score = 0;
  if (password.length >= 10) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 14) score += 1;
  const labels = ["Weak", "Fair", "Good", "Strong", "Very strong"];
  return { score, label: labels[score] ?? "Weak" };
}

export interface PasswordInputProps extends Omit<InputProps, "type"> {
  showStrength?: boolean;
}

export function PasswordInput({
  label = "Password",
  showStrength = true,
  value,
  onChange,
  error,
  hint,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const [internalValue, setInternalValue] = useState("");
  const currentValue = typeof value === "string" ? value : internalValue;
  const strength = evaluatePasswordStrength(currentValue);
  const id = useId();

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-text-primary">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => {
            setInternalValue(e.target.value);
            onChange?.(e);
          }}
          aria-invalid={Boolean(error) || undefined}
          className={cn(
            "flex h-11 w-full rounded-md border bg-surface pl-3.5 pr-11 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-text disabled:opacity-50",
            error ? "border-status-danger" : "border-border hover:border-border-strong",
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-text-muted hover:bg-surface-muted hover:text-text-primary"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {showStrength && currentValue.length > 0 ? (
        <div className="space-y-1 pt-0.5">
          <div className="grid grid-cols-4 gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={cn(
                  "h-1.5 rounded-full transition-colors",
                  strength.score >= step
                    ? strength.score >= 3
                      ? "bg-accent"
                      : "bg-status-warning"
                    : "bg-surface-muted",
                )}
              />
            ))}
          </div>
          <p className="font-mono text-[11px] text-text-muted">Strength: {strength.label}</p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-status-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  label?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  error?: string;
}

export function SelectField({
  label,
  value,
  onValueChange,
  options,
  placeholder = "Select an option",
  disabled,
  error,
}: SelectFieldProps) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={id} className="block text-sm font-medium text-text-primary">
          {label}
        </label>
      ) : null}
      <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectPrimitive.Trigger
          id={id}
          aria-invalid={Boolean(error) || undefined}
          className={cn(
            "flex h-11 w-full items-center justify-between rounded-md border bg-surface px-3.5 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text disabled:cursor-not-allowed disabled:opacity-50",
            error ? "border-status-danger" : "border-border hover:border-border-strong",
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon>
            <ChevronDown className="h-4 w-4 text-text-muted" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={4}
            className="z-50 max-h-64 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-border bg-surface-raised p-1 shadow-popover"
          >
            <SelectPrimitive.Viewport>
              {options.map((opt) => (
                <SelectPrimitive.Item
                  key={opt.value}
                  value={opt.value}
                  className="relative flex cursor-pointer select-none items-center justify-between rounded-md px-3 py-2 text-sm text-text-primary outline-none focus:bg-surface-muted"
                >
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5 text-accent-text" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {error ? (
        <p role="alert" className="text-xs text-status-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface SearchableComboboxProps {
  label?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function SearchableCombobox({
  label,
  options,
  value,
  onChange,
  placeholder = "Search...",
}: SearchableComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const id = useId();
  const selectedLabel = options.find((o) => o.value === value)?.label ?? "";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  return (
    <div className="relative space-y-1.5">
      {label ? (
        <label htmlFor={id} className="block text-sm font-medium text-text-primary">
          {label}
        </label>
      ) : null}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          value={open ? query : selectedLabel}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          className="flex h-11 w-full rounded-md border border-border bg-surface pl-10 pr-3.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-text"
        />
      </div>
      {open ? (
        <ul
          role="listbox"
          className="absolute z-40 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-border bg-surface-raised p-1 shadow-popover"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-text-muted">No matches</li>
          ) : (
            filtered.map((opt) => (
              <li key={opt.value} role="option" aria-selected={opt.value === value}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt.value);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-surface-muted",
                    opt.value === value ? "font-medium text-accent-text" : "text-text-primary",
                  )}
                >
                  <span>{opt.label}</span>
                  {opt.value === value ? <Check className="h-3.5 w-3.5" /> : null}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

interface CheckboxFieldProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function CheckboxField({ label, checked, onCheckedChange, disabled }: CheckboxFieldProps) {
  const id = useId();
  return (
    <div className="flex items-center gap-2.5">
      <CheckboxPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        disabled={disabled}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border-strong bg-surface transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-accent-fg disabled:opacity-50"
      >
        <CheckboxPrimitive.Indicator>
          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <label htmlFor={id} className="cursor-pointer text-sm text-text-primary">
        {label}
      </label>
    </div>
  );
}

interface RadioGroupFieldProps {
  label?: string;
  value: string;
  onValueChange: (val: string) => void;
  options: SelectOption[];
}

export function RadioGroupField({ label, value, onValueChange, options }: RadioGroupFieldProps) {
  return (
    <fieldset className="space-y-2">
      {label ? <legend className="text-sm font-medium text-text-primary">{label}</legend> : null}
      <RadioGroupPrimitive.Root value={value} onValueChange={onValueChange} className="space-y-2">
        {options.map((opt) => (
          <label key={opt.value} className="flex cursor-pointer items-center gap-2.5 text-sm">
            <RadioGroupPrimitive.Item
              value={opt.value}
              className="flex h-5 w-5 items-center justify-center rounded-full border border-border-strong bg-surface data-[state=checked]:border-accent-text"
            >
              <RadioGroupPrimitive.Indicator className="h-2.5 w-2.5 rounded-full bg-accent-text" />
            </RadioGroupPrimitive.Item>
            <span>{opt.label}</span>
          </label>
        ))}
      </RadioGroupPrimitive.Root>
    </fieldset>
  );
}

interface SwitchFieldProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function SwitchField({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: SwitchFieldProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor={id} className="cursor-pointer text-sm font-medium text-text-primary">
          {label}
        </label>
        {description ? <p className="text-xs text-text-muted">{description}</p> : null}
      </div>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-border bg-surface-muted transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
      >
        <SwitchPrimitive.Thumb className="block h-4 w-4 translate-x-1 rounded-full bg-text-primary transition-transform data-[state=checked]:translate-x-6 data-[state=checked]:bg-accent-fg" />
      </SwitchPrimitive.Root>
    </div>
  );
}

interface SliderFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export function SliderField({
  label,
  value,
  onChange,
  min = 1,
  max = 40,
  step = 1,
  unit = "hrs/wk",
}: SliderFieldProps) {
  const id = useId();
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-sm">
        <label htmlFor={id} className="font-medium text-text-primary">
          {label}
        </label>
        <span className="font-mono text-xs tabular-nums text-accent-text">
          {value} {unit}
        </span>
      </div>
      <SliderPrimitive.Root
        id={id}
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(vals) => {
          const next = vals[0];
          if (typeof next === "number") onChange(next);
        }}
        aria-label={label}
        className="relative flex h-5 w-full touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-surface-muted">
          <SliderPrimitive.Range className="absolute h-full bg-accent" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={label}
          className="block h-4 w-4 rounded-full border-2 border-accent-text bg-surface shadow-card transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-accent-text"
        />
      </SliderPrimitive.Root>
    </div>
  );
}

interface DatePickerProps extends Omit<InputProps, "type"> {
  label?: string;
}

export function DatePicker({ label = "Due date", className, ...props }: DatePickerProps) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-text-primary">
        {label}
      </label>
      <div className="relative">
        <Calendar
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          id={id}
          type="date"
          className={cn(
            "flex h-11 w-full rounded-md border border-border bg-surface pl-10 pr-3.5 font-mono text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-text",
            className,
          )}
          {...props}
        />
      </div>
    </div>
  );
}
