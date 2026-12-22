"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { PurchaseOrderDetail } from "@/components/purchase-order-detail";
import { StateBlock } from "@/components/ui/state-block";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { usePurchaseOrderDetail } from "@/hooks/use-stock-po";

export default function PurchaseOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, isLoading, isError } = usePurchaseOrderDetail(params.id);
  if (isLoading) return <DetailSkeleton />;
  if (isError) return <div className="p-6"><StateBlock kind="error" /></div>;
  if (!data) {
    return (
      <div className="p-6">
        <StateBlock kind="empty" title="Purchase order not found" hint="It may belong to a company that is not synced." action={<Link href="/purchase-orders" className="text-xs text-primary hover:underline">Back to purchase orders</Link>} />
      </div>
    );
  }
  return <PurchaseOrderDetail po={data} />;
}
