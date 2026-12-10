import type { MatchingMode } from "./types.js";

export interface AutomationState {
  mode: MatchingMode;
  isRunning: boolean;
  currentSourceId: string | null;
  processedCount: number;
  startedAt: string | null;
  lastMessage: string;
  waitingForNextSource: boolean;
}

const STORAGE_KEYS: Record<MatchingMode, string> = {
  NEW_MATCHING: "webflow_automation_state",
  FALSE_MATCH: "matcha_go_false_match_state",
};

function createDefaultState(mode: MatchingMode): AutomationState {
  return {
    mode,
    isRunning: false,
    currentSourceId: null,
    processedCount: 0,
    startedAt: null,
    lastMessage: "Otomasi belum dijalankan.",
    waitingForNextSource: false,
  };
}

export async function getAutomationState(
  mode: MatchingMode = "NEW_MATCHING",
): Promise<AutomationState> {
  const storageKey = STORAGE_KEYS[mode];
  const result = await chrome.storage.local.get(storageKey);

  return {
    ...createDefaultState(mode),
    ...(result[storageKey] ?? {}),
    mode,
  };
}

export async function saveAutomationState(
  state: AutomationState,
  mode: MatchingMode = state.mode,
): Promise<void> {
  const storageKey = STORAGE_KEYS[mode];

  await chrome.storage.local.set({
    [storageKey]: {
      ...state,
      mode,
    },
  });
}

export async function startAutomation(
  sourceId: string,
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  await saveAutomationState({
    mode,
    isRunning: true,
    currentSourceId: sourceId,
    processedCount: 0,
    startedAt: new Date().toISOString(),
    lastMessage: "Otomasi dimulai.",
    waitingForNextSource: false,
  }, mode);
}

export async function stopAutomation(
  message = "Otomasi dihentikan.",
  mode: MatchingMode = "NEW_MATCHING",
): Promise<void> {
  const state = await getAutomationState(mode);

  await saveAutomationState({
    ...state,
    isRunning: false,
    waitingForNextSource: false,
    lastMessage: message,
  }, mode);
}
