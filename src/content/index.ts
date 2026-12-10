import type {
  ExtensionMessage,
  ContentResponse,
  MatchAction,
  ProgressUpdateMessage,
} from "../shared/messages.js";

import type { MatchingMode } from "../shared/types.js";

import {
  startAutomation,
  stopAutomation,
  getAutomationState,
} from "../shared/automation-state.js";

import { runAutomationStep } from "./automation-runner.js";

import { readSourceData } from "./page-reader.js";

import {
  readCandidates,
  readFalseMatchCandidate,
} from "./candidate-reader.js";

import { compareCandidate } from "../engine/matching-engine.js";
import { executeMatchAction } from "./action-runner.js";
import { reconcilePendingHistory } from "../shared/history.js";
import { readMatchingProgress } from "./progress-reader.js";

type DetectedMatchingMode = MatchingMode | "UNSUPPORTED";

let isRunning = false;
let lastProgressKey = "";

/**
 * Deteksi mode berdasarkan URL halaman MATCHA PRO.
 *
 * /36 = Matching Data Baru
 * /35 = Pemeriksaan False Match
 */
function getMatchingMode(): DetectedMatchingMode {
  const path = window.location.pathname;

  if (/\/matching\/kegiatan\/36\/?$/.test(path)) {
    return "NEW_MATCHING";
  }

  if (/\/matching\/kegiatan\/35\/?$/.test(path)) {
    return "FALSE_MATCH";
  }

  return "UNSUPPORTED";
}

/**
 * Membaca kandidat sesuai mode halaman.
 */
function getCandidatesByMode(mode: MatchingMode) {
  if (mode === "NEW_MATCHING") {
    return readCandidates();
  }

  const candidate = readFalseMatchCandidate();

  return candidate ? [candidate] : [];
}

/**
 * Memeriksa apakah aksi sesuai dengan mode halaman.
 */
function isActionAllowed(
  action: MatchAction,
  mode: DetectedMatchingMode,
): boolean {
  if (mode === "NEW_MATCHING") {
    return [
      "MATCH",
      "UNMATCH",
      "IGNORE",
      "SKIP",
    ].includes(action);
  }

  if (mode === "FALSE_MATCH") {
    return [
      "TRUE_MATCH",
      "FALSE_MATCH",
      "SKIP",
    ].includes(action);
  }

  return false;
}

/**
 * Mengirim progress matching ke popup.
 */
function publishMatchingProgress() {
  const progress = readMatchingProgress();

  if (!progress) return;

  const progressKey = JSON.stringify(progress);

  // Hindari mengirim data yang tidak berubah.
  if (progressKey === lastProgressKey) return;

  lastProgressKey = progressKey;

  const message: ProgressUpdateMessage = {
    type: "MATCHING_PROGRESS_UPDATED",
    progress,
  };

  void chrome.runtime.sendMessage(message).catch(() => {
    // Popup mungkin sedang tidak terbuka.
  });
}

// Pantau perubahan angka progress pada halaman MATCHA PRO.
const progressObserver = new MutationObserver(() => {
  publishMatchingProgress();
});

if (document.body) {
  progressObserver.observe(document.body, {
    childList: true,
    characterData: true,
    subtree: true,
  });
}

// Baca progress awal.
publishMatchingProgress();

/**
 * Memulihkan status otomasi dan riwayat sesuai mode halaman.
 */
async function restoreAutomationState(): Promise<void> {
  const mode = getMatchingMode();

  if (mode === "UNSUPPORTED") {
    isRunning = false;
    return;
  }

  const state = await getAutomationState(mode);

  isRunning = state.isRunning;

  const source = readSourceData();

  if (source) {
    await reconcilePendingHistory(source.id, mode);
  }

  if (state.isRunning) {
    console.log(
      `[Matcha Go] Melanjutkan otomasi ${mode} setelah halaman dimuat.`,
    );

    void runAutomationStep();
  }
}

// Jalankan pemulihan setelah content script aktif.
void restoreAutomationState().catch((error: unknown) => {
  isRunning = false;

  console.error(
    "[Matcha Go] Gagal memulihkan status otomasi:",
    error,
  );
});

console.log("[Matcha Go] Content Script aktif.");

/**
 * Menangani pesan dari popup/background.
 */
async function handleMessage(
  message: ExtensionMessage,
): Promise<ContentResponse> {
  const mode = getMatchingMode();

  switch (message.type) {
    case "PING": {
      if (mode !== "UNSUPPORTED") {
        const state = await getAutomationState(mode);
        isRunning = state.isRunning;
      } else {
        isRunning = false;
      }

      return {
        success: true,
        type: "PONG",
        connected: true,
        isRunning,
        progress: readMatchingProgress() ?? undefined,
      };
    }

    case "START_AUTOMATION": {
      if (mode === "UNSUPPORTED") {
        return {
          success: false,
          type: "ERROR",
          message: "Halaman MATCHA PRO ini belum didukung.",
        };
      }

      const source = readSourceData();

      if (!source) {
        return {
          success: false,
          type: "ERROR",
          message: "Data usaha tidak ditemukan.",
        };
      }

      const currentState = await getAutomationState(mode);

      if (currentState.isRunning) {
        isRunning = true;

        return {
          success: true,
          type: "AUTOMATION_STATUS",
          connected: true,
          isRunning: true,
          message:
            mode === "FALSE_MATCH"
              ? "Otomasi Pemeriksaan False Match sedang berjalan."
              : "Otomasi Matching Data Baru sedang berjalan.",
        };
      }

      await startAutomation(source.id, mode);

      isRunning = true;

      void runAutomationStep();

      return {
        success: true,
        type: "AUTOMATION_STATUS",
        connected: true,
        isRunning: true,
        message:
          mode === "FALSE_MATCH"
            ? "Otomasi Pemeriksaan False Match berhasil dimulai."
            : "Otomasi Matching Data Baru berhasil dimulai.",
      };
    }

    case "STOP_AUTOMATION": {
      if (mode === "UNSUPPORTED") {
        return {
          success: false,
          type: "ERROR",
          message: "Halaman MATCHA PRO ini belum didukung.",
        };
      }

      await stopAutomation(
        "Otomasi dihentikan oleh pengguna.",
        mode,
      );

      isRunning = false;

      return {
        success: true,
        type: "AUTOMATION_STATUS",
        connected: true,
        isRunning: false,
        message:
          mode === "FALSE_MATCH"
            ? "Otomasi Pemeriksaan False Match berhasil dihentikan."
            : "Otomasi Matching Data Baru berhasil dihentikan.",
      };
    }

    case "READ_MATCHING_DATA": {
      if (mode === "UNSUPPORTED") {
        return {
          success: false,
          type: "ERROR",
          message: "Halaman MATCHA PRO ini belum didukung.",
        };
      }

      const source = readSourceData();

      if (!source) {
        return {
          success: false,
          type: "ERROR",
          message:
            "Data sumber tidak ditemukan pada halaman MATCHA PRO.",
        };
      }

      const candidates = getCandidatesByMode(mode);

      if (candidates.length === 0) {
        return {
          success: false,
          type: "ERROR",
          message:
            mode === "FALSE_MATCH"
              ? "Kandidat rekomendasi tidak ditemukan."
              : "Daftar kandidat tidak ditemukan.",
        };
      }

      const results = candidates.map((candidate) =>
        compareCandidate(source, candidate),
      );

      const state = await getAutomationState(mode);
      isRunning = state.isRunning;

      return {
        success: true,
        type: "MATCHING_DATA_RESULT",
        connected: true,
        isRunning,
        message:
          mode === "FALSE_MATCH"
            ? "Data sumber dan kandidat rekomendasi berhasil dibaca."
            : "Data berhasil dibaca dan diperiksa.",
        data: {
          source,
          candidates,
          results,
        },
      };
    }

    case "EXECUTE_MATCH_ACTION": {
      if (mode === "UNSUPPORTED") {
        return {
          success: false,
          type: "ACTION_RESULT",
          connected: true,
          isRunning: false,
          message: "Halaman MATCHA PRO ini belum didukung.",
        };
      }

      const source = readSourceData();

      if (!source) {
        return {
          success: false,
          type: "ACTION_RESULT",
          connected: true,
          isRunning,
          message: "Data sumber tidak ditemukan.",
        };
      }

      if (source.id !== message.sourceId) {
        return {
          success: false,
          type: "ACTION_RESULT",
          connected: true,
          isRunning,
          message:
            "ID data sumber sudah berubah. Silakan baca ulang data sebelum melakukan tindakan.",
        };
      }

      const action: MatchAction = message.action ?? "MATCH";

      if (!isActionAllowed(action, mode)) {
        return {
          success: false,
          type: "ACTION_RESULT",
          connected: true,
          isRunning,
          message:
            "Aksi yang diminta tidak sesuai dengan mode halaman MATCHA PRO.",
        };
      }

      const candidates = getCandidatesByMode(mode);

      const candidate = candidates.find(
        (item) => item.idSbr === message.candidateId,
      );

      if (!candidate) {
        return {
          success: false,
          type: "ACTION_RESULT",
          connected: true,
          isRunning,
          message: "Kandidat tidak ditemukan atau sudah berubah.",
        };
      }

      const matchingResult = compareCandidate(source, candidate);

      const result = await executeMatchAction({
        sourceId: message.sourceId,
        sourceName: message.sourceName,
        candidateId: message.candidateId,
        candidateName: message.candidateName,
        matchStatus: message.matchStatus,
        action,
        rules: matchingResult.rules,
      });

      const state = await getAutomationState(mode);
      isRunning = state.isRunning;

      return {
        success: result.success,
        type: "ACTION_RESULT",
        connected: true,
        isRunning,
        message: result.message,
        historyId: result.historyId,
      };
    }
  }
}

/**
 * Listener pesan dari popup/background.
 */
chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender,
    sendResponse: (response: ContentResponse) => void,
  ) => {
    void handleMessage(message)
      .then(sendResponse)
      .catch((error: unknown) => {
        sendResponse({
          success: false,
          type: "ERROR",
          message:
            error instanceof Error
              ? error.message
              : "Terjadi kesalahan pada content script.",
        });
      });

    // Menjaga channel tetap terbuka untuk proses asynchronous.
    return true;
  },
);
