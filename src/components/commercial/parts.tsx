"use client";

import { AlertTriangle, CheckCircle2, CircleDashed, Inbox, XCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Badge, Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { EmptyState, ErrorState, Modal } from "@/components/ui/states";
import { CommercialApiMissing } from "@/lib/api/commercial";
import type { Check, HistoryEntry, Pricing, ScheduleRow } from "@/lib/commercial/types";
import { formatDay, formatMoney, formatPct } from "@/lib/commercial/util";
import { cn } from "@/lib/cn";

// ── Status ───────────────────────────────────────────────────────────────────

type Tone = "neutral" | "live" | "draft" | "danger" | "signal" | "caution" | "info";

const STATUS: Record<string, [string, Tone]> = {
  draft: ["Draft", "draft"],
  in_approval: ["In approval", "caution"],
  approved: ["Approved", "live"],
  returned: ["Returned", "caution"],
  rejected: ["Rejected", "danger"],
  issued: ["Issued", "info"],
  accepted: ["Accepted", "live"],
  declined: ["Declined", "neutral"],
  expired: ["Expired", "neutral"],
  superseded: ["Superseded", "neutral"],
  awaiting_countersignature: ["Awaiting countersignature", "caution"],
  scheduled: ["Scheduled", "info"],
  active: ["Active", "live"],
  suspended: ["Suspended", "danger"],
  ended: ["Ended", "neutral"],
  part_paid: ["Part paid", "caution"],
  paid: ["Paid", "live"],
  void: ["Void", "neutral"],
  overdue: ["Overdue", "danger"],
  open: ["Open", "info"],
  closed: ["Closed", "neutral"],
  pending: ["Pending", "caution"],
  revoked: ["Ended early", "neutral"],
  withdrawn: ["Withdrawn", "neutral"],
  published: ["Published", "live"],
};

export function CommercialStatus({ status }: { status: string }) {
  const [label, tone] = STATUS[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export const money = formatMoney;

/**
 * For a failed load: an empty state while the commercial API doesn't exist
 * yet, otherwise the usual error with a retry.
 */
export function LoadFailed({ error, onRetry, title, body }: { error: unknown; onRetry?: () => void; title: string; body: ReactNode }) {
  if (error instanceof CommercialApiMissing) return <EmptyState icon={<Inbox className="h-6 w-6" />} title={title} body={body} />;
  return <ErrorState error={error} onRetry={onRetry} />;
}

// ── Inputs ───────────────────────────────────────────────────────────────────

/** A whole-number input that keeps what is being typed and reports a number. */
export function NumberInput({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  id,
  disabled,
  className,
  suffix,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  id?: string;
  disabled?: boolean;
  className?: string;
  suffix?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        inputMode="numeric"
        disabled={disabled}
        value={text}
        className={suffix ? "pr-14" : undefined}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(/,/g, ""));
          if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(Math.min(max ?? Infinity, Math.max(min, Math.round(n / step) * step)));
        }}
        onBlur={() => setText(String(value))}
      />
      {suffix ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-faint">{suffix}</span> : null}
    </div>
  );
}

/** Money typed in major units (12.50), held as minor units (1250). */
export function MoneyInput({ value, onChange, currency, id, disabled }: { value: number; onChange: (minor: number) => void; currency: string; id?: string; disabled?: boolean }) {
  const [text, setText] = useState((value / 100).toFixed(2));
  useEffect(() => setText((value / 100).toFixed(2)), [value]);
  return (
    <div className="relative">
      <Input
        id={id}
        inputMode="decimal"
        disabled={disabled}
        value={text}
        className="pr-12"
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(/,/g, ""));
          if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100));
        }}
        onBlur={() => setText((value / 100).toFixed(2))}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-faint">{currency}</span>
    </div>
  );
}

/** Basis points typed as a percentage. */
export function PercentInput({ value, onChange, id, disabled }: { value: number; onChange: (bps: number) => void; id?: string; disabled?: boolean }) {
  const [text, setText] = useState(String(value / 100));
  useEffect(() => setText(String(value / 100)), [value]);
  return (
    <div className="relative">
      <Input
        id={id}
        inputMode="decimal"
        disabled={disabled}
        value={text}
        className="pr-8"
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100));
        }}
        onBlur={() => setText(String(value / 100))}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-faint">%</span>
    </div>
  );
}

export function CheckboxList<T extends string>({ options, value, onChange, disabled, columns = 2 }: { options: Array<[T, string]>; value: T[]; onChange: (v: T[]) => void; disabled?: boolean; columns?: 2 | 3 }) {
  return (
    <div className={cn("grid gap-x-4 gap-y-1.5", columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      {options.map(([key, label]) => (
        <label key={key} className={cn("flex items-center gap-2 text-sm", disabled ? "text-ink-faint" : "text-ink")}>
          <input
            type="checkbox"
            className="h-4 w-4 accent-signal-strong"
            disabled={disabled}
            checked={value.includes(key)}
            onChange={(e) => onChange(e.target.checked ? [...value, key] : value.filter((v) => v !== key))}
          />
          {label}
        </label>
      ))}
    </div>
  );
}

// ── Dialogs ──────────────────────────────────────────────────────────────────

/** A confirmation with a note. `minLength` 0 makes the note optional. */
export function NoteDialog({
  open,
  onClose,
  title,
  body,
  label = "Note",
  hint = "Recorded in the history and the audit log",
  placeholder,
  confirmLabel,
  danger,
  loading,
  minLength = 5,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body?: ReactNode;
  label?: string;
  hint?: string;
  placeholder?: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  minLength?: number;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!open) setNote("");
  }, [open]);
  const ok = note.trim().length >= minLength;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "primary"} disabled={!ok} loading={loading} onClick={() => onConfirm(note.trim())}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {body ? <div className="text-sm leading-6 text-ink-muted">{body}</div> : null}
        <Field label={label} htmlFor="note-dialog" hint={minLength ? `${hint}. At least ${minLength} characters.` : `${hint}. Optional.`} required={minLength > 0}>
          <Textarea id="note-dialog" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={placeholder} />
        </Field>
      </div>
    </Modal>
  );
}

// ── Read-outs ────────────────────────────────────────────────────────────────

export function ChecksList({ checks }: { checks: Check[] }) {
  return (
    <ul className="divide-y divide-line">
      {checks.map((c) => (
        <li key={c.id} className="flex gap-3 px-4 py-2.5 text-sm">
          {c.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-live" aria-label="Passed" />
          ) : c.level === "block" ? (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-label="Blocks submission" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-caution" aria-label="Warning" />
          )}
          <div className="min-w-0">
            <p className="text-ink">{c.label}</p>
            <p className="text-xs leading-5 text-ink-muted">{c.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PriceSummary({ pricing, title = "Price", footer }: { pricing: Pricing; title?: string; footer?: ReactNode }) {
  const c = pricing;
  const m = (n: number) => formatMoney(n, c.currency);
  const rows: Array<[string, ReactNode, string?]> = [
    ["List, monthly", m(c.listMonthly)],
    ...(c.annualDiscount ? ([["Annual prepayment", `− ${m(c.annualDiscount)}`]] as Array<[string, ReactNode]>) : []),
    ...(c.discretionaryMonthly ? ([["Discretionary discount", `− ${m(c.discretionaryMonthly)}`]] as Array<[string, ReactNode]>) : []),
    ["Monthly recurring", m(c.mrr), "strong"],
    ["One-time fees", c.oneTimeDiscount ? `${m(c.oneTime)} (after ${m(c.oneTimeDiscount)} off)` : m(c.oneTime)],
    [`Contract value, ${c.termMonths} months`, m(c.tcv), "strong"],
    [c.tax.label, c.tax.ok ? m(c.taxTotal) : "Not settled"],
    ["Total invoiced", m(c.total), "strong"],
  ];
  return (
    <Card>
      <div className="border-b border-line px-4 py-3">
        <h2 className="font-semibold text-sm text-ink">{title}</h2>
        {c.fxRate ? <p className="mt-0.5 text-2xs text-ink-faint">{c.currency} at {(c.fxRate / 10_000).toFixed(4)} per USD</p> : null}
      </div>
      <dl className="divide-y divide-line text-sm">
        {rows.map(([k, v, strong]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 px-4 py-2">
            <dt className="text-ink-muted">{k}</dt>
            <dd className={cn("text-right tabular-nums", strong ? "font-semibold text-ink" : "text-ink")}>{v}</dd>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2 px-4 py-2.5 text-xs text-ink-muted">
          <span>Discount {formatPct(c.discountBps)}</span>
          <span className="text-right">Gross margin {formatPct(c.marginBps)}</span>
          <span>ARR {m(c.arr)}</span>
          <span className="text-right">Overage est. {m(c.estimatedMonthlyOverage)}/mo</span>
        </div>
      </dl>
      {c.errors.length ? (
        <div className="border-t border-line px-4 py-2.5 text-xs text-danger">
          {c.errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      ) : null}
      {footer ? <div className="border-t border-line px-4 py-3">{footer}</div> : null}
    </Card>
  );
}

export function LinesTable({ pricing }: { pricing: Pricing }) {
  const m = (n: number) => formatMoney(n, pricing.currency);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-ink-faint">
            <th className="px-4 py-2 font-normal">Item</th>
            <th className="px-4 py-2 text-right font-normal">Qty</th>
            <th className="px-4 py-2 text-right font-normal">Unit</th>
            <th className="px-4 py-2 text-right font-normal">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {pricing.lines.map((l) => (
            <tr key={l.sku} className="align-top">
              <td className="px-4 py-2">
                <p className="text-ink">{l.name}</p>
                <p className="text-xs text-ink-faint">
                  {l.recurring ? "Monthly" : "One-time"}
                  {l.detail ? ` · ${l.detail}` : ""}
                </p>
              </td>
              <td className="px-4 py-2 text-right tabular-nums">{l.qty.toLocaleString("en-GB")}</td>
              <td className="px-4 py-2 text-right tabular-nums">{m(l.unit)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{m(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScheduleTable({ rows, currency }: { rows: ScheduleRow[]; currency: string }) {
  const m = (n: number) => formatMoney(n, currency);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-ink-faint">
            <th className="px-4 py-2 font-normal">#</th>
            <th className="px-4 py-2 font-normal">Covers</th>
            <th className="px-4 py-2 font-normal">Issued</th>
            <th className="px-4 py-2 font-normal">Due</th>
            <th className="px-4 py-2 text-right font-normal">Net</th>
            <th className="px-4 py-2 text-right font-normal">Tax</th>
            <th className="px-4 py-2 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.seq}>
              <td className="px-4 py-2 text-ink-faint">{r.seq}</td>
              <td className="px-4 py-2 text-ink-muted">{r.months ? `${formatDay(r.periodFrom)} – ${formatDay(r.periodTo)}` : "One-time fees, second half"}</td>
              <td className="px-4 py-2">{formatDay(r.issueDate)}</td>
              <td className="px-4 py-2">{formatDay(r.dueDate)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{m(r.net)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{m(r.tax)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{m(r.gross)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HistoryList({ entries, empty = "Nothing has happened yet." }: { entries: HistoryEntry[]; empty?: string }) {
  if (!entries.length) return <p className="px-4 py-6 text-sm text-ink-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {entries.map((h, i) => (
        <li key={`${h.at}-${i}`} className="px-4 py-2.5 text-sm">
          <p className="text-ink">
            {h.action}
            {h.detail ? <span className="text-ink-muted"> · {h.detail}</span> : null}
          </p>
          <p className="text-xs text-ink-faint">
            {h.by.name} · {new Date(h.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function Pending({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 px-4 py-3 text-sm text-ink-muted">
      <CircleDashed className="h-4 w-4 text-caution" aria-hidden />
      {children}
    </p>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "caution" | "danger"; children: ReactNode }) {
  return (
    <Card
      className={cn(
        "p-4 text-sm leading-6",
        tone === "danger" && "border-danger/40 bg-danger-soft text-danger",
        tone === "caution" && "border-caution/40 bg-caution-soft text-ink",
        tone === "info" && "text-ink-muted",
      )}
    >
      {children}
    </Card>
  );
}
