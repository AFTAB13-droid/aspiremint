export type EmptyBoxPayoutType = "TOGETHER" | "SEPARATE" | "NONE";

export function normalizeEmptyBoxPayoutType(
  dealType?: string | null,
  payoutType?: string | null
): EmptyBoxPayoutType {
  if (dealType !== "Empty Box") return "NONE";
  if (payoutType === "TOGETHER" || payoutType === "SEPARATE") return payoutType;
  return "NONE";
}

export function getEmptyBoxPayoutInfo(
  dealType?: string | null,
  payoutType?: string | null
): {
  type: EmptyBoxPayoutType;
  label: string;
  shortLabel: string;
  badgeClass: string;
} | null {
  const normalized = normalizeEmptyBoxPayoutType(dealType, payoutType);
  if (normalized === "NONE") return null;

  if (normalized === "TOGETHER") {
    return {
      type: "TOGETHER",
      label: "Order Amount & Commission Together",
      shortLabel: "Amt + Comm Together",
      badgeClass:
        "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800",
    };
  }

  return {
    type: "SEPARATE",
    label: "Order Amount Earlier & Commission Later",
    shortLabel: "Amt Earlier • Comm Later",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  };
}
