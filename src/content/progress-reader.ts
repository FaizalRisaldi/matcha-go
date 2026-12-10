import type { MatchingProgress } from "../shared/messages.js";

export function readMatchingProgress(): MatchingProgress | null {
  const matchedElement = document.querySelector("#stat_matched");
  const targetElement = document.querySelector("#stat_target");
  const percentageElement = document.querySelector("#stat_pct");

  if (!matchedElement || !targetElement || !percentageElement) {
    return null;
  }

  const matched = Number(matchedElement.textContent?.trim());
  const target = Number(targetElement.textContent?.trim());
  const percentage = Number(percentageElement.textContent?.trim());

  if (
    !Number.isFinite(matched) ||
    !Number.isFinite(target) ||
    !Number.isFinite(percentage)
  ) {
    return null;
  }

  return {
    matched,
    target,
    percentage,
  };
}