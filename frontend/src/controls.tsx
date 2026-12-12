import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Check, ChevronDown } from "lucide-react";
import { clamp } from "./model";
export function Btn({
  tip,
  children,
  active = false,
  on,
  disabled = false,
  cls = "",
  ...rest
}: {
  tip: string;
  children: ReactNode;
  active?: boolean;
  on?: () => void;
  disabled?: boolean;
  cls?: string;
  [key: string]: any;
}) {
  return (
    <button
      type="button"
      title={tip}
      aria-label={tip}
      className={"btn " + cls + (active ? " active" : "")}
      onClick={on}
      disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}
export function Toggle({
  value,
  set,
  title,
}: {
  value: boolean;
  set: (v: boolean) => void;
  title: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={value}
      aria-label={title}
      className={"toggle " + (value ? "on" : "")}
      onClick={() => set(!value)}
    >
      <i />
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    const dlg = ref.current;
    return () => dlg?.close();
  }, []);
  return (
    <dialog
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="inner">
        <header>
          <h2>{title}</h2>
          <Btn tip="閉じる" on={close}>
            <X />
          </Btn>
        </header>
        <div className="content">{children}</div>
      </div>
    </dialog>
  );
}
export function Numeric({
  value,
  set,
  min = 1,
  max = 128,
  label,
  step = 1,
}: {
  value: number;
  set: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
  step?: number;
}) {
  const [v, upd] = useState(String(value));
  useEffect(() => upd(String(value)), [value]);
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="decimal"
      value={v}
      step={step}
      min={min}
      max={max}
      onChange={(e) => upd(e.target.value)}
      onBlur={() => {
        const checked = clamp(
          Math.round((parseFloat(v) || 0) / step) * step,
          min,
          max,
        );
        set(checked);
        upd(String(checked));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}
export function Select({
  label,
  value,
  options,
  set,
}: {
  label: string;
  value: string | number;
  options: Record<string, string>;
  set: (v: string) => void;
}) {
  return (
    <div className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </div>
  );
}
export function Row({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="row">
      <span>{label}</span>
      <div className="flex">{children}</div>
    </div>
  );
}
export function Ok({ on, children }: { on?: () => void; children: ReactNode }) {
  return (
    <button className="primary" onClick={on}>
      <Check />
      {children}
    </button>
  );
}
export function Logo() {
  return (
    <svg viewBox="0 0 36 36" width="34" height="34" fill="none" aria-hidden>
      <rect width="36" height="36" rx="10" fill="var(--accent)" />
      {[0, 5.4, 10.8].map((d) => (
        <path
          key={d}
          d={
            "M6 " +
            (15 + d) +
            " C13 " +
            (15 + d) +
            " 13 " +
            (6 + d) +
            " 20 " +
            (10 + d) +
            " S27 " +
            (10 + d) +
            " 30 " +
            (8 + d)
          }
          stroke="white"
          strokeWidth="2.65"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
export function Metronome() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14.7 7 14 3h-4L5 21h14l-2.3-9M8 17h8M12 17l8-13m-2.7 1 2.5 1.5" />
    </svg>
  );
}
