import type { MatchingMode } from "./types.js";

export interface AutomationConfig {
  // Jeda sebelum menekan tombol tindakan.
  beforeActionMs: number;

  // Jeda setelah tombol konfirmasi ditekan.
  afterConfirmMs: number;

  // Batas waktu menunggu modal konfirmasi.
  modalTimeoutMs: number;

  // Jeda setelah usaha berikutnya siap diproses.
  betweenSourcesMs: number;
}

export const DEFAULT_AUTOMATION_CONFIG: AutomationConfig = {
  beforeActionMs: 500,
  afterConfirmMs: 1500,
  modalTimeoutMs: 5000,
  betweenSourcesMs: 1000,
};

const STORAGE_KEYS: Record<MatchingMode, string> = {
  NEW_MATCHING: "webflow_automation_config",
  FALSE_MATCH: "matcha_go_false_match_config",
};

export async function getAutomationConfig(
  mode: MatchingMode = "NEW_MATCHING",
): Promise<AutomationConfig> {
  const storageKey = STORAGE_KEYS[mode];
  const result = await chrome.storage.local.get(storageKey);

  const saved = result[storageKey] as
    | Partial<AutomationConfig>
    | undefined;

  return {
    ...DEFAULT_AUTOMATION_CONFIG,
    ...saved,
  };
}

export async function saveAutomationConfig(
  config: AutomationConfig,
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  const storageKey = STORAGE_KEYS[mode];

  await chrome.storage.local.set({
    [storageKey]: config,
  });
}
