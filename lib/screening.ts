import type { ScreeningPolicy } from "@/types/analysis";
import type { ReviewClassification } from "@/types/review";

export function screeningLabel(classification: ReviewClassification, screening?: ScreeningPolicy) {
  if (!screening) return classification;
  if (classification === "Likely Genuine") return "Below threshold";
  if (classification === "Suspicious") return "Flagged for review";
  return classification;
}
