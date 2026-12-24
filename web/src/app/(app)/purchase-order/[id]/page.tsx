"use client";

import { useParams } from "next/navigation";
import { PurchaseOrderDetail } from "@/components/purchase-order-detail";
import { BackButton, DetailMessage } from "@/components/ui/detail-page";
import { DetailSkeleton } from "@/components/ui/table-skeleton";
import { usePurchaseOrderDetail } from "@/hooks/use-stock-po";

export default function PurchaseOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, isLoading, isError } = usePurchaseOrderDetail(params.id);
  if (isLoading) return <DetailSkeleton />;
  if (isError) return <DetailMessage kind="error" />;
  if (!data) {
    return <DetailMessage kind="empty" title="Purchase order not found" hint="It may belong to a company that is not synced." action={<BackButton href="/purchase-orders" label="Back to purchase orders" />} />;
  }
  return <PurchaseOrderDetail po={data} />;
}
