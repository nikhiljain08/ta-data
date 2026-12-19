import type { ReactNode } from "react";
import type { Detail, DetailKind, ListKind, Row, Scope } from "../../main/query/types";
import type { QueryBridge } from "./bridge";
import { Marks, absText, date, flag, money, moneyIn, qty, str, text } from "./cells";
import { formatMoney } from "./format";
import { hrefFor } from "./route";
import { useQuery } from "./useQuery";

const KIND: Record<ListKind, { detail: DetailKind; back: string }> = {
  ledgers: { detail: "ledger", back: "ledgers" },
  vouchers: { detail: "voucher", back: "vouchers" },
  "stock-items": { detail: "stock-item", back: "stock items" },
  "purchase-orders": { detail: "purchase-order", back: "purchase orders" },
};

function Fields({ row, fields }: { row: Row; fields: [string, ReactNode][] }) {
  return (
    <dl className="fields">
      {fields.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Table({ label, head, rows, right = [] }: { label: string; head: string[]; rows: ReactNode[][]; right?: number[] }) {
  return (
    <>
      <h2>{label}</h2>
      <table className="data" aria-label={label}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={right.includes(i) ? "right" : undefined}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={right.includes(j) ? "right" : undefined}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function recentVouchers(d: Detail, scope: Scope, withQty: boolean): ReactNode {
  const rows = d.lists["recentVouchers"] ?? [];
  const head = withQty ? ["Date", "Voucher no", "Type", "Party", "Quantity", "Amount"] : ["Date", "Voucher no", "Type", "Party", "Side", "Amount"];
  return (
    <>
      <p className="muted">{`${d.voucherCount ?? 0} ${d.voucherCount === 1 ? "voucher" : "vouchers"} in total`}</p>
      <Table
        label="Recent vouchers"
        head={head}
        right={[4, 5]}
        rows={rows.map((r) => [
          date(r, "date"),
          <a key="a" href={hrefFor({ scope, page: "vouchers", id: Number(r["id"]) })}>{text(r, "voucher_number")}</a>,
          text(r, "voucher_type"),
          text(r, "party_ledger"),
          withQty ? qty(r, "quantity") : flag(r, "is_deemed_positive") ? "Debit" : "Credit",
          formatMoney(absText(str(r, "amount")), str(d.row, "currency") || "INR"),
        ])}
      />
    </>
  );
}

export function DetailPage({ api, kind, scope, id, version }: { api: QueryBridge; kind: ListKind; scope: Scope; id: number; version: string }) {
  const k = KIND[kind];
  const { data, error, loading } = useQuery(() => api.queryDetail({ kind: k.detail, company: scope, id }), [kind, scope, id, version]);
  const back = <a href={hrefFor({ scope, page: kind })}>{`\u2190 Back to ${k.back}`}</a>;
  if (error !== null) return <section><p role="alert" className="error">{error}</p>{back}</section>;
  if (data === null) {
    return (
      <section>
        {loading ? <p className="muted">Loading</p> : <p>This {k.detail.replace("-", " ")} could not be found.</p>}
        {back}
      </section>
    );
  }
  const r = data.row;
  const cur = str(r, "currency") || "INR";
  const company: [string, ReactNode][] = scope === "all" ? [["Company", str(r, "company_name")]] : [];
  let title = "";
  let body: ReactNode = null;
  if (data.kind === "voucher") {
    title = `Voucher ${str(r, "voucher_number")}`;
    const b = data.balance;
    body = (
      <>
        <Fields row={r} fields={[...company, ["Type", text(r, "voucher_type")], ["Date", date(r, "date")], ["Party", text(r, "party_ledger")], ["Narration", text(r, "narration")], ["Status", <Marks key="m" row={r} />]]} />
        {b !== undefined && (
          <p data-testid="voucher-balance" className={b.balanced ? "" : "error"}>
            {b.balanced
              ? `Balanced: debit ${moneyIn(b.debit, cur)} = credit ${moneyIn(b.credit, cur)}`
              : `Not balanced: difference ${moneyIn(b.difference, cur)} (debit ${moneyIn(b.debit, cur)}, credit ${moneyIn(b.credit, cur)})`}
          </p>
        )}
        <Table
          label="Ledger entries"
          head={["Ledger", "Debit", "Credit"]}
          right={[1, 2]}
          rows={(data.lists["ledgerEntries"] ?? []).map((e) => {
            const amt = moneyIn(absText(str(e, "amount")), cur);
            return flag(e, "is_deemed_positive") ? [text(e, "ledger_name"), amt, ""] : [text(e, "ledger_name"), "", amt];
          })}
        />
        {(data.lists["inventoryEntries"] ?? []).length > 0 && (
          <Table
            label="Stock entries"
            head={["Item", "Quantity", "Rate", "Amount", "Godown"]}
            right={[1, 2, 3]}
            rows={(data.lists["inventoryEntries"] ?? []).map((e) => [text(e, "stock_item_name"), qty(e, "quantity"), moneyIn(str(e, "rate"), cur), moneyIn(absText(str(e, "amount")), cur), text(e, "godown_name")])}
          />
        )}
        {(data.lists["gst"] ?? []).length > 0 && (
          <Table
            label="GST"
            head={["HSN", "Type", "Taxable value", "CGST", "SGST", "IGST"]}
            right={[2, 3, 4, 5]}
            rows={(data.lists["gst"] ?? []).map((e) => [text(e, "hsn_code"), text(e, "gst_type"), money(e, "taxable_value"), money(e, "cgst_amount"), money(e, "sgst_amount"), money(e, "igst_amount")])}
          />
        )}
      </>
    );
  } else if (data.kind === "ledger") {
    title = str(r, "name");
    body = (
      <>
        <Fields row={r} fields={[...company, ["Group", text(r, "parent")], ["Opening balance", money(r, "opening_balance")], ["Closing balance", money(r, "closing_balance")], ["Balance", money(r, "balance")], ["GSTIN", text(r, "gstin")], ["PAN", text(r, "pan")], ["GST registration", text(r, "gst_registration_type")], ["State", text(r, "state")], ["Address", text(r, "address")], ["Mobile", text(r, "mobile")], ["Email", text(r, "email")]]} />
        {recentVouchers(data, scope, false)}
      </>
    );
  } else if (data.kind === "stock-item") {
    title = str(r, "name");
    body = (
      <>
        <Fields row={r} fields={[...company, ["Group", text(r, "parent")], ["Category", text(r, "category")], ["Unit", text(r, "base_units")], ["HSN", text(r, "hsn_code")], ["GST applicable", text(r, "gst_applicable")], ["Supply type", text(r, "gst_type_of_supply")], ["Opening quantity", qty(r, "opening_balance")], ["Opening value", money(r, "opening_value")], ["Closing quantity", qty(r, "closing_balance")], ["Closing rate", money(r, "closing_rate")], ["Closing value", money(r, "closing_value")]]} />
        {recentVouchers(data, scope, true)}
      </>
    );
  } else {
    title = `Purchase order ${str(r, "voucher_number")}`;
    body = (
      <>
        <Fields row={r} fields={[...company, ["Supplier", text(r, "party_ledger")], ["Date", date(r, "date")], ["Due", date(r, "order_due_date")], ["Amount", money(r, "amount")], ["Narration", text(r, "narration")], ["Status", <Marks key="m" row={r} />]]} />
        <Table
          label="Items"
          head={["Item", "Ordered", "Billed", "Pending", "Rate", "Amount"]}
          right={[1, 2, 3, 4, 5]}
          rows={(data.lists["items"] ?? []).map((e) => [text(e, "stock_item_name"), qty(e, "quantity"), qty(e, "billed_qty"), qty(e, "pending_qty"), money(e, "rate"), money(e, "amount")])}
        />
      </>
    );
  }
  return (
    <section>
      {back}
      <h1>{title}</h1>
      {body}
    </section>
  );
}
