
import type {
  MatchStatus,
  MatchingRuleResult,
  MatchingMode,
} from "../shared/types.js";

import type {
  HistoryAction,
  HistoryRecord,
} from "../shared/history.js";

import {
  saveHistory,
  updateHistory,
} from "../shared/history.js";

import { readSourceData } from "./page-reader.js";

import {
  readCandidates,
  readFalseMatchCandidate,
} from "./candidate-reader.js";

import { getAutomationConfig } from "../shared/automation-config.js";

type AutomationAction =
  | "MATCH"
  | "UNMATCH"
  | "IGNORE"
  | "SKIP"
  | "TRUE_MATCH"
  | "FALSE_MATCH";

type DetectedMatchingMode = MatchingMode | "UNSUPPORTED";

interface ExecuteActionParams {
  sourceId: string;
  sourceName: string;
  candidateId: string;
  candidateName: string;
  matchStatus: MatchStatus;
  action: AutomationAction;
  rules: MatchingRuleResult[];
}

interface ActionConfig {
  action: HistoryAction;
  buttonSelector: string;
  title: string;
  confirmText: string;
}

const ACTION_CONFIG: Record<AutomationAction, ActionConfig> = {
  MATCH: {
    action: "MATCH",
    buttonSelector: "#btn_match",
    title: "Konfirmasi Match",
    confirmText: "Ya, Match!",
  },

  UNMATCH: {
    action: "UNMATCH",
    buttonSelector: "#btn_unmatch",
    title: "Konfirmasi Unmatch",
    confirmText: "Ya, Unmatch",
  },

  IGNORE: {
    action: "IGNORE",
    buttonSelector: "#btn_ignore",
    title: "Konfirmasi Ignore",
    confirmText: "Ya, Abaikan",
  },

  SKIP: {
    action: "SKIP",
    buttonSelector: "#btn_skip",
    title: "Lewati Data Ini?",
    confirmText: "Ya, Lewati",
  },

  TRUE_MATCH: {
    action: "TRUE_MATCH",
    buttonSelector: "#btn_true_match",
    title: "Konfirmasi Match",
    confirmText: "Ya, Match!",
  },

  FALSE_MATCH: {
    action: "FALSE_MATCH",
    buttonSelector: "#btn_false_match",
    title: "Konfirmasi False Match",
    confirmText: "Ya, False Match",
  },
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Deteksi mode halaman berdasarkan URL.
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

function isFalseMatchAction(action: AutomationAction): boolean {
  return action === "TRUE_MATCH" || action === "FALSE_MATCH";
}

/**
 * Memastikan aksi sesuai dengan mode halaman.
 */
function validateActionMode(
  action: AutomationAction,
  mode: DetectedMatchingMode,
): asserts mode is MatchingMode {
  if (mode === "UNSUPPORTED") {
    throw new Error("Halaman MATCHA PRO ini belum didukung.");
  }

  if (mode === "NEW_MATCHING") {
    if (
      action !== "MATCH" &&
      action !== "UNMATCH" &&
      action !== "IGNORE" &&
      action !== "SKIP"
    ) {
      throw new Error(
        "Aksi True Match / False Match tidak dapat digunakan pada halaman Matching Data Baru.",
      );
    }

    return;
  }

  if (
    action !== "TRUE_MATCH" &&
    action !== "FALSE_MATCH" &&
    action !== "SKIP"
  ) {
    throw new Error(
      "Aksi ini tidak tersedia pada halaman Pemeriksaan False Match.",
    );
  }
}

/**
 * Memeriksa apakah tombol tersedia untuk diklik.
 */
function isButtonAvailable(button: HTMLButtonElement): boolean {
  if (!button.isConnected) return false;

  if (button.disabled) return false;

  if (button.getAttribute("aria-disabled") === "true") {
    return false;
  }

  const style = window.getComputedStyle(button);

  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.pointerEvents === "none"
  ) {
    return false;
  }

  return button.getClientRects().length > 0;
}

/**
 * Mengambil informasi diagnostik tombol.
 */
function inspectButton(selector: string): string {
  const button = document.querySelector<HTMLButtonElement>(selector);

  if (!button) {
    return `Tombol ${selector} tidak ditemukan di DOM.`;
  }

  const style = window.getComputedStyle(button);

  return JSON.stringify(
    {
      id: button.id,
      className: button.className,
      disabled: button.disabled,
      ariaDisabled: button.getAttribute("aria-disabled"),
      display: style.display,
      visibility: style.visibility,
      pointerEvents: style.pointerEvents,
      opacity: style.opacity,
      clientRects: button.getClientRects().length,
      connected: button.isConnected,
      html: button.outerHTML,
    },
    null,
    2,
  );
}

/**
 * Menunggu tombol ditemukan dan tersedia.
 */
async function waitForAvailableButton(
  selector: string,
  timeout: number,
): Promise<HTMLButtonElement> {
  const startedAt = Date.now();
  let buttonFound = false;

  while (Date.now() - startedAt < timeout) {
    const button = document.querySelector<HTMLButtonElement>(selector);

    if (button) {
      buttonFound = true;

      if (isButtonAvailable(button)) {
        return button;
      }
    }

    await delay(100);
  }

  if (!buttonFound) {
    throw new Error(
      `Tombol ${selector} tidak ditemukan setelah menunggu ${timeout} ms.`,
    );
  }

  throw new Error(
    `Tombol ${selector} ditemukan tetapi belum tersedia setelah ${timeout} ms.\n${inspectButton(selector)}`,
  );
}

/**
 * Menunggu modal konfirmasi muncul.
 */
function waitForModal(timeout: number): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const startedAt = Date.now();

    const timer = window.setInterval(() => {
      const modal = document.querySelector<HTMLElement>(
        ".swal2-popup.swal2-show",
      );

      if (modal) {
        window.clearInterval(timer);
        resolve(modal);
        return;
      }

      if (Date.now() - startedAt >= timeout) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, 100);
  });
}

/**
 * Membuat catatan history.
 */
function createHistoryRecord(
  params: ExecuteActionParams,
  action: HistoryAction,
): HistoryRecord {
  return {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    sourceId: params.sourceId,
    sourceName: params.sourceName,
    candidateId: params.candidateId,
    candidateName: params.candidateName,
    matchStatus: params.matchStatus,
    action,
    status: "PENDING",
    message: "Tindakan sedang diproses.",
    rules: params.rules,
  };
}

/**
 * Memilih kandidat pada Matching Data Baru.
 */
async function selectCandidate(
  candidateId: string,
  timeout: number,
): Promise<void> {
  const startedAt = Date.now();

  const cards = Array.from(
    document.querySelectorAll<HTMLElement>(
      ".mp-candidate-card[data-idsbr]",
    ),
  );

  const targetCard = cards.find(
    (card) => card.getAttribute("data-idsbr") === candidateId,
  );

  if (!targetCard) {
    throw new Error(
      `Kartu kandidat IDSBR ${candidateId} tidak ditemukan.`,
    );
  }

  if (
    targetCard.classList.contains("selected") &&
    targetCard.getAttribute("aria-checked") === "true"
  ) {
    return;
  }

  targetCard.click();

  while (Date.now() - startedAt < timeout) {
    const selected = targetCard.classList.contains("selected");

    const checked =
      targetCard.getAttribute("aria-checked") === "true";

    if (selected && checked) {
      return;
    }

    await delay(100);
  }

  throw new Error(
    `Kandidat IDSBR ${candidateId} gagal dipilih atau status pemilihannya tidak terverifikasi.`,
  );
}

/**
 * Memastikan kandidat masih tersedia dan sesuai.
 */

function validateCandidate(params: ExecuteActionParams): void {
  // TRUE MATCH dan FALSE MATCH membutuhkan kandidat rekomendasi.
  if (isFalseMatchAction(params.action)) {
    if (!params.candidateId) {
      throw new Error("ID kandidat rekomendasi tidak tersedia.");
    }

    const candidate = readFalseMatchCandidate();

    if (!candidate) {
      throw new Error(
        "Kandidat rekomendasi False Match tidak ditemukan.",
      );
    }

    if (candidate.idSbr !== params.candidateId) {
      throw new Error(
        "ID kandidat rekomendasi berubah. Tindakan dibatalkan.",
      );
    }

    return;
  }

  // MATCH membutuhkan kandidat yang akan dipilih.
  if (params.action === "MATCH") {
    if (!params.candidateId) {
      throw new Error("ID kandidat tidak tersedia.");
    }

    const candidates = readCandidates();

    const candidateExists = candidates.some(
      (candidate) => candidate.idSbr === params.candidateId,
    );

    if (!candidateExists) {
      throw new Error(
        "Kandidat tidak ditemukan lagi pada halaman.",
      );
    }

    return;
  }

  // UNMATCH, IGNORE, dan SKIP tidak membutuhkan ID kandidat.
}


/**
 * Memastikan sumber masih sama.
 */
function validateSource(sourceId: string): void {
  const source = readSourceData();

  if (!source || source.id !== sourceId) {
    throw new Error(
      "ID sumber berubah. Tindakan dibatalkan untuk mencegah salah proses.",
    );
  }
}

/**
 * Memvalidasi modal berdasarkan konfigurasi aksi.
 */
function validateModal(
  modal: HTMLElement,
  config: ActionConfig,
): HTMLButtonElement {
  const title = modal
    .querySelector("#swal2-title")
    ?.textContent
    ?.trim();

  const confirmButton = modal.querySelector<HTMLButtonElement>(
    ".swal2-confirm",
  );

  const confirmText = confirmButton?.textContent
    ?.replace(/\s+/g, " ")
    .trim();

  if (
    title !== config.title ||
    confirmText !== config.confirmText
  ) {
    throw new Error(
      `Modal tidak sesuai. Ditemukan: "${title}" / "${confirmText}". Konfirmasi otomatis dibatalkan.`,
    );
  }

  if (
    !confirmButton ||
    confirmButton.disabled ||
    !isButtonAvailable(confirmButton)
  ) {
    throw new Error(
      "Tombol konfirmasi tidak tersedia atau tidak aktif.",
    );
  }

  return confirmButton;
}

/**
 * Menjalankan tindakan pada MATCHA PRO.
 */
export async function executeMatchAction(
  params: ExecuteActionParams,
): Promise<{
  success: boolean;
  message: string;
  historyId: string;
}> {
  const config = ACTION_CONFIG[params.action];
  const detectedMode = getMatchingMode();

  if (detectedMode === "UNSUPPORTED") {
    return {
      success: false,
      message: "Halaman MATCHA PRO ini belum didukung.",
      historyId: "",
    };
  }

  const mode = detectedMode;

  const record = createHistoryRecord(
    params,
    config.action,
  );

  await saveHistory(record, mode);

  try {
    const automationConfig = await getAutomationConfig(mode);

    // 1. Validasi mode dan jenis aksi.
    validateActionMode(params.action, mode);

    // 2. Validasi sumber.
    validateSource(params.sourceId);

    // 3. Validasi kandidat.
    validateCandidate(params);

    // 4. Pilih kandidat hanya pada Matching Data Baru.
    if (params.action === "MATCH") {
      await selectCandidate(
        params.candidateId,
        automationConfig.modalTimeoutMs,
      );

      validateSource(params.sourceId);
      validateCandidate(params);

      const selectedCard = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".mp-candidate-card.selected[data-idsbr]",
        ),
      ).find(
        (card) =>
          card.getAttribute("data-idsbr") === params.candidateId &&
          card.getAttribute("aria-checked") === "true",
      );

      if (!selectedCard) {
        throw new Error(
          "Kandidat terbaik tidak lagi terpilih. Tindakan Match dibatalkan.",
        );
      }
    }

    // 5. Jeda sebelum menekan tombol tindakan.
    await delay(automationConfig.beforeActionMs);

    // 6. Validasi ulang halaman, sumber, dan kandidat.
    if (getMatchingMode() !== mode) {
      throw new Error(
        "Mode halaman berubah sebelum tindakan dilakukan.",
      );
    }

    validateSource(params.sourceId);
    validateCandidate(params);

    // 7. Tunggu sampai tombol aksi tersedia.
    const button = await waitForAvailableButton(
      config.buttonSelector,
      automationConfig.modalTimeoutMs,
    );

    // 8. Validasi ulang sebelum klik.
    if (!isButtonAvailable(button)) {
      throw new Error(
        `Tombol ${config.buttonSelector} berubah status sebelum diklik.\n${inspectButton(config.buttonSelector)}`,
      );
    }

    // 9. Klik tombol aksi.
    button.click();

    // 10. Tunggu modal konfirmasi.
    const modal = await waitForModal(
      automationConfig.modalTimeoutMs,
    );

    if (!modal) {
      throw new Error(
        "Modal konfirmasi MATCHA PRO tidak muncul.",
      );
    }

    // 11. Validasi isi modal.
    const confirmButton = validateModal(modal, config);

    // 12. Validasi kembali sumber dan kandidat.
    if (getMatchingMode() !== mode) {
      throw new Error(
        "Mode halaman berubah ketika modal konfirmasi terbuka.",
      );
    }

    validateSource(params.sourceId);
    validateCandidate(params);

    // 13. Catat konfirmasi.
    await updateHistory(
      record.id,
      {
        status: "CONFIRMING",
        message: "Modal tervalidasi. Konfirmasi sedang dikirim.",
      },
      mode,
    );

    // 14. Kirim konfirmasi.
    confirmButton.click();

    // 15. Beri waktu halaman memproses tindakan.
    await delay(automationConfig.afterConfirmMs);

    const finalSource = readSourceData();

    if (finalSource && finalSource.id !== params.sourceId) {
      await updateHistory(
        record.id,
        {
          status: "SUCCESS",
          message:
            "Berhasil dikonfirmasi dan halaman berpindah ke usaha berikutnya.",
        },
        mode,
      );
    } else {
      await updateHistory(
        record.id,
        {
          status: "CONFIRMED",
          message:
            "Tombol konfirmasi telah ditekan. Perpindahan halaman belum terverifikasi.",
        },
        mode,
      );
    }

    return {
      success: true,
      message: "Tindakan berhasil dikirim ke MATCHA PRO.",
      historyId: record.id,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan yang tidak diketahui.";

    await updateHistory(
      record.id,
      {
        status: "FAILED",
        message,
      },
      mode,
    );

    return {
      success: false,
      message,
      historyId: record.id,
    };
  }
}
