
import type { MatchingRuleResult, MatchingMode } from "./types.js";

export type HistoryAction =
  | "MATCH"
  | "UNMATCH"
  | "IGNORE"
  | "SKIP"
  // Kompatibilitas dengan riwayat versi sebelumnya.
  | "TRUE_MATCH"
  | "FALSE_MATCH";

export type HistoryStatus =
  | "PENDING"
  | "CONFIRMING"
  | "SUCCESS"
  | "CONFIRMED"
  | "FAILED";

export interface HistoryRecord {
  id: string;
  timestamp: string;
  sourceId: string;
  sourceName: string;
  candidateId: string;
  candidateName: string;
  matchStatus: "MATCH" | "NO_MATCH" | "REVIEW";
  action: HistoryAction;
  status: HistoryStatus;
  message: string;
  rules?: MatchingRuleResult[];
}

const STORAGE_KEYS: Record<MatchingMode, string> = {
  NEW_MATCHING: "webflow_history",
  FALSE_MATCH: "matcha_go_false_match_history",
};

const MAX_HISTORY = 500;

export async function getHistory(
  mode: MatchingMode = "NEW_MATCHING",
): Promise<HistoryRecord[]> {
  const storageKey = STORAGE_KEYS[mode];
  const result = await chrome.storage.local.get(storageKey);

  return (result[storageKey] ?? []) as HistoryRecord[];
}

export async function saveHistory(
  record: HistoryRecord,
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  const storageKey = STORAGE_KEYS[mode];
  const history = await getHistory(mode);

  await chrome.storage.local.set({
    [storageKey]: [
      record,
      ...history.filter((item) => item.id !== record.id),
    ].slice(0, MAX_HISTORY),
  });
}

export async function updateHistory(
  id: string,
  changes: Partial<HistoryRecord>,
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  const storageKey = STORAGE_KEYS[mode];
  const history = await getHistory(mode);

  const updated = history.map((record) =>
    record.id === id
      ? { ...record, ...changes }
      : record,
  );

  await chrome.storage.local.set({
    [storageKey]: updated,
  });
}

/**
 * Memeriksa apakah tindakan yang sebelumnya dikonfirmasi
 * benar-benar membawa halaman ke sumber berikutnya.
 */
export async function reconcilePendingHistory(
  currentSourceId: string,
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  if (!currentSourceId) return;

  const storageKey = STORAGE_KEYS[mode];
  const history = await getHistory(mode);
  let changed = false;

  const updated = history.map((record) => {
    if (
      record.status === "CONFIRMING" &&
      record.sourceId !== currentSourceId
    ) {
      changed = true;

      return {
        ...record,
        status: "SUCCESS" as const,
        message:
          "Berhasil dikonfirmasi dan halaman berpindah ke usaha berikutnya.",
      };
    }

    return record;
  });

  if (changed) {
    await chrome.storage.local.set({
      [storageKey]: updated,
    });
  }
}

export async function clearHistory(
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  const storageKey = STORAGE_KEYS[mode];

  await chrome.storage.local.set({
    [storageKey]: [],
  });
}
