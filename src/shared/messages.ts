import type {
  SourceData,
  CandidateData,
  MatchingResult,
  MatchStatus,
} from "./types.js";

/**
 * Jenis aksi yang tersedia pada kedua mode matching.
 */
export type MatchAction =
  | "MATCH"
  | "UNMATCH"
  | "IGNORE"
  | "SKIP"
  | "TRUE_MATCH"
  | "FALSE_MATCH";

/**
 * Progress matching dari halaman MATCHA PRO.
 */
export interface MatchingProgress {
  matched: number;
  target: number;
  percentage: number;
}

export interface ProgressUpdateMessage {
  type: "MATCHING_PROGRESS_UPDATED";
  progress: MatchingProgress;
}

export type ExtensionMessage =
  | { type: "PING" }
  | { type: "START_AUTOMATION" }
  | { type: "STOP_AUTOMATION" }
  | { type: "READ_MATCHING_DATA" }
  | {
      type: "EXECUTE_MATCH_ACTION";
      sourceId: string;
      sourceName: string;
      candidateId: string;
      candidateName: string;
      matchStatus: MatchStatus;

      /**
       * Aksi yang akan dijalankan.
       * Default MATCH untuk kompatibilitas dengan pemanggilan lama.
       */
      action?: MatchAction;
    };

export type ContentResponse = {
  success: boolean;
  type:
    | "PONG"
    | "AUTOMATION_STATUS"
    | "MATCHING_DATA_RESULT"
    | "ACTION_RESULT"
    | "ERROR";

  connected?: boolean;
  isRunning?: boolean;
  message?: string;
  progress?: MatchingProgress;
  historyId?: string;

  data?: {
    source: SourceData;
    candidates: CandidateData[];
    results: MatchingResult[];
  };
};
