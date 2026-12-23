"use client";

import { useEffect, useMemo, useState } from "react";

import { CommercialStatus, Notice } from "@/components/commercial/parts";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/states";
import { useCommercialAccess, useCommercialMutation } from "@/hooks/useCommercial";
import type { CommercialCapability } from "@/lib/commercial/access";
import { liveVersion } from "@/lib/commercial/engine";
import type { Versioned, VersionedSettings } from "@/lib/commercial/types";
import { formatDay, todayISO } from "@/lib/commercial/util";

/** Local working copy of a versioned setting: the draft if there is one, otherwise the live version. */
export function useDraftState<T>(settings: VersionedSettings<T> | undefined) {
  const live = settings ? liveVersion(settings, todayISO()) : null;
  const base = settings?.draft?.data ?? live?.data ?? null;
  const key = JSON.stringify(base);
  const [work, setWork] = useState<T | null>(base);
  // Reset when the server's copy changes, not on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setWork(base), [key]);
  const dirty = useMemo(() => work !== null && JSON.stringify(work) !== key, [work, key]);
  return { live, draft: settings?.draft ?? null, work, setWork, dirty, reset: () => setWork(base) };
}

export interface DraftApi<T> {
  save: (data: T) => Promise<unknown>;
  request: (note: string, effectiveFrom: string) => Promise<unknown>;
  withdraw: () => Promise<unknown>;
  publish: () => Promise<unknown>;
  discard: () => Promise<unknown>;
}

/**
 * Draft, then ask, then a second person publishes. The person who asked
 * can withdraw but never publish their own change.
 */
export function DraftBar<T>({
  what,
  cap,
  live,
  draft,
  work,
  dirty,
  reset,
  api,
  withDate,
  errors,
}: {
  what: string;
  cap: CommercialCapability;
  live: Versioned<T> | null;
  draft: Versioned<T> | null;
  work: T | null;
  dirty: boolean;
  reset: () => void;
  api: DraftApi<T>;
  withDate?: boolean;
  errors: string[];
}) {
  const { can, actor } = useCommercialAccess();
  const [asking, setAsking] = useState(false);
  const save = useCommercialMutation((d: T) => api.save(d), { success: "Draft saved. Nothing changes until it is published." });
  const discard = useCommercialMutation(() => api.discard(), { success: "Draft discarded." });
  const withdraw = useCommercialMutation(() => api.withdraw(), { success: "Back to draft." });
  const publish = useCommercialMutation(() => api.publish(), { success: `Published. New ${what} apply from the effective date; existing quotations keep the version they were priced on.` });
  const mayEdit = can(cap);
  const pending = draft?.status === "pending";
  const mine = pending && draft?.requestedBy?.id === actor?.id;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3">
        <div className="text-sm">
          {live ? (
            <p className="text-ink">
              Live: version {live.version}, effective {formatDay(live.effectiveFrom)}
              <span className="text-ink-muted"> · published by {live.publishedBy?.name ?? "—"}</span>
            </p>
          ) : null}
          {draft ? (
            <p className="mt-0.5 flex items-center gap-2 text-ink-muted">
              <CommercialStatus status={pending ? "pending" : "draft"} /> Version {draft.version}
              {pending ? ` asked for by ${draft.requestedBy?.name}${draft.effectiveFrom ? `, effective ${formatDay(draft.effectiveFrom)}` : ""}: “${draft.note}”` : " being edited"}
            </p>
          ) : (
            <p className="mt-0.5 text-ink-muted">No draft. Editing below starts one.</p>
          )}
        </div>
        {mayEdit ? (
          <div className="flex flex-wrap gap-2">
            {!pending ? (
              <>
                {dirty ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={reset}>
                      Undo
                    </Button>
                    <Button size="sm" variant="primary" disabled={errors.length > 0} loading={save.isPending} onClick={() => work && save.mutate(work)}>
                      Save draft
                    </Button>
                  </>
                ) : null}
                {draft && !dirty ? (
                  <>
                    <Button size="sm" variant="ghost" loading={discard.isPending} onClick={() => discard.mutate(undefined)}>
                      Discard draft
                    </Button>
                    <Button size="sm" variant="primary" disabled={errors.length > 0} onClick={() => setAsking(true)}>
                      Ask for publishing
                    </Button>
                  </>
                ) : null}
              </>
            ) : mine ? (
              <Button size="sm" loading={withdraw.isPending} onClick={() => withdraw.mutate(undefined)}>
                Withdraw request
              </Button>
            ) : (
              <>
                <Button size="sm" loading={withdraw.isPending} onClick={() => withdraw.mutate(undefined)}>
                  Send back
                </Button>
                <Button size="sm" variant="primary" loading={publish.isPending} onClick={() => publish.mutate(undefined)}>
                  Publish
                </Button>
              </>
            )}
          </div>
        ) : null}
      </div>
      {pending && mine ? <Notice tone="caution">You asked for this change, so a second person must publish it.</Notice> : null}
      {errors.length ? (
        <Notice tone="danger">
          {errors.slice(0, 5).map((e) => (
            <p key={e}>{e}</p>
          ))}
        </Notice>
      ) : null}
      <AskDialog open={asking} onClose={() => setAsking(false)} withDate={!!withDate} onConfirm={(note, date) => api.request(note, date)} />
    </div>
  );
}

function AskDialog({ open, onClose, withDate, onConfirm }: { open: boolean; onClose: () => void; withDate: boolean; onConfirm: (note: string, date: string) => Promise<unknown> }) {
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayISO());
  useEffect(() => {
    if (open) {
      setNote("");
      setDate(todayISO());
    }
  }, [open]);
  const ask = useCommercialMutation(() => onConfirm(note.trim(), date), { success: "Sent. A second person can now publish it.", onSuccess: onClose });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ask for publishing"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={note.trim().length < 10 || (withDate && date < todayISO())} loading={ask.isPending} onClick={() => ask.mutate(undefined)}>
            Send
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {withDate ? (
          <Field label="Effective from" htmlFor="ask-date" hint="Today or later">
            <Input id="ask-date" type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        ) : (
          <p className="text-sm text-ink-muted">Takes effect when it is published.</p>
        )}
        <Field label="What changed and why" htmlFor="ask-note" required hint="Where the figures come from. At least 10 characters.">
          <Textarea id="ask-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

export function VersionHistory<T>({ settings }: { settings: VersionedSettings<T> }) {
  return (
    <ul className="divide-y divide-line">
      {[...settings.versions].reverse().map((v) => (
        <li key={v.version} className="px-4 py-2.5 text-sm">
          <p className="text-ink">
            Version {v.version} · effective {formatDay(v.effectiveFrom)}
          </p>
          <p className="text-xs text-ink-muted">{v.note}</p>
          <p className="text-2xs text-ink-faint">
            Asked by {v.requestedBy?.name ?? "—"} · published by {v.publishedBy?.name ?? "—"}
            {v.publishedAt ? `, ${new Date(v.publishedAt).toLocaleDateString("en-GB")}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
