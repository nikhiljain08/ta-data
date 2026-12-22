"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { StockItemDetail } from "@/components/stock-item-detail";
import { StateBlock } from "@/components/ui/state-block";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { useStockItemDetail } from "@/hooks/use-stock-po";

export default function StockItemDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, isLoading, isError } = useStockItemDetail(params.id);
  if (isLoading) return <DetailSkeleton />;
  if (isError) return <div className="p-6"><StateBlock kind="error" /></div>;
  if (!data) {
    return (
      <div className="p-6">
        <StateBlock kind="empty" title="Stock item not found" hint="It may belong to a company that is not synced." action={<Link href="/stock" className="text-xs text-primary hover:underline">Back to stock items</Link>} />
      </div>
    );
  }
  return <StockItemDetail item={data} />;
}
