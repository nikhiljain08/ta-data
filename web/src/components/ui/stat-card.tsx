"use client";

import { motion } from "framer-motion";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  delta?: number;
  deltaLabel?: string;
  icon?: React.ElementType;
  loading?: boolean;
  className?: string;
  onClick?: () => void;
}

export function StatCard({
  label,
  value,
  delta,
  deltaLabel,
  icon: Icon,
  loading = false,
  className,
  onClick,
}: StatCardProps) {
  if (loading) {
    return (
      <div className={cn("bg-card border border-border rounded-xl p-4", className)}>
        <div className="h-3 w-20 bg-muted skeleton-shimmer rounded mb-3" />
        <div className="h-7 w-28 bg-muted skeleton-shimmer rounded mb-2" />
        <div className="h-3 w-24 bg-muted skeleton-shimmer rounded" />
      </div>
    );
  }

  const isPositive = delta !== undefined && delta > 0;
  const isNegative = delta !== undefined && delta < 0;

  return (
    <motion.div
      whileHover={onClick ? { y: -1 } : undefined}
      onClick={onClick}
      className={cn(
        "bg-card border border-border rounded-xl p-4 transition-all duration-150",
        onClick && "cursor-pointer hover:border-border/80 hover:shadow-sm",
        className
      )}
    >
      <div className="flex items-center justify-between mb-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
      </div>

      <p className="text-2xl font-semibold num text-foreground tracking-tight leading-none mb-1.5">
        {value}
      </p>

      {delta !== undefined && (
        <div className={cn(
          "flex items-center gap-1 text-xs font-medium",
          isPositive && "text-success",
          isNegative && "text-danger",
          !isPositive && !isNegative && "text-muted-foreground"
        )}>
          {isPositive ? (
            <TrendingUp className="h-3 w-3" />
          ) : isNegative ? (
            <TrendingDown className="h-3 w-3" />
          ) : (
            <Minus className="h-3 w-3" />
          )}
          <span>
            {isPositive ? "+" : ""}{delta}%{deltaLabel ? ` ${deltaLabel}` : ""}
          </span>
        </div>
      )}

      {deltaLabel && delta === undefined && (
        <p className="text-xs text-muted-foreground">{deltaLabel}</p>
      )}
    </motion.div>
  );
}
