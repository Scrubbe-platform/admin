"use client";

import { Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { AccountForm, accountInputValid, blankAccount } from "@/components/commercial/AccountForm";
import { DataTable, PageBody, relative, SearchInput, Section, Toolbar, useDebounced, type Column } from "@/components/console/kit";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, Button } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/states";
import { useAccounts, useCommercialAccess, useCommercialMutation } from "@/hooks/useCommercial";
import { createAccount } from "@/lib/api/commercial";
import type { AccountInput, CommercialAccount } from "@/lib/commercial/types";

const COLUMNS: Column<CommercialAccount>[] = [
  {
    key: "name",
    header: "Account",
    render: (a) => (
      <div>
        <p className="font-medium text-ink">{a.name}</p>
        <p className="text-xs text-ink-faint">
          {a.code} · {a.legalName}
        </p>
      </div>
    ),
  },
  { key: "country", header: "Country", render: (a) => <span className="text-ink-muted">{a.region ? `${a.region}, ${a.country}` : a.country}</span> },
  { key: "ws", header: "Workspace", render: (a) => (a.workspace ? <span className="text-ink">{a.workspace.name}</span> : <Badge tone="info">Prospect</Badge>) },
  { key: "updated", header: "Updated", render: (a) => <span className="text-ink-muted">{relative(a.updatedAt)}</span> },
];

export default function AccountsPage() {
  return (
    <Suspense>
      <Accounts />
    </Suspense>
  );
}

function Accounts() {
  const params = useSearchParams();
  const router = useRouter();
  const { can } = useCommercialAccess();
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const list = useAccounts(q);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (params.get("new") === "1" && can("commercial.quote")) setCreating(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  return (
    <>
      <PageHeader
        title="Accounts"
        description="Customers and prospects. The account holds the legal and tax facts and the assessment every quotation starts from. A prospect is linked to its workspace before its contract starts."
        actions={
          can("commercial.quote") ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New account
            </Button>
          ) : null
        }
      />
      <PageBody>
        <Section title="All accounts">
          <Toolbar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search name, legal name or code" />
          </Toolbar>
          <DataTable
            columns={COLUMNS}
            rows={list.data}
            isLoading={list.isLoading}
            error={list.error}
            onRetry={() => list.refetch()}
            rowHref={(a) => `/accounts/${a.id}`}
            empty={{ title: "No accounts", body: search ? "Nothing matches." : "Add the first customer or prospect." }}
          />
        </Section>
      </PageBody>
      <NewAccount open={creating} onClose={() => setCreating(false)} onCreated={(id) => router.push(`/accounts/${id}`)} />
    </>
  );
}

function NewAccount({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState<AccountInput>(blankAccount());
  useEffect(() => {
    if (open) setF(blankAccount());
  }, [open]);
  const create = useCommercialMutation((input: AccountInput) => createAccount(input), { success: "Account created. Fill in the assessment next.", onSuccess: (a) => onCreated(a.id) });
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="New account"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!accountInputValid(f)} loading={create.isPending} onClick={() => create.mutate(f)}>
            Create
          </Button>
        </>
      }
    >
      <AccountForm value={f} onChange={setF} />
    </Modal>
  );
}
