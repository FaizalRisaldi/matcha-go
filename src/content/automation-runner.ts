import { rankCandidates } from "../engine/matching-engine.js";

import {
  getAutomationState,
  saveAutomationState,
  stopAutomation,
} from "../shared/automation-state.js";

import { executeMatchAction } from "./action-runner.js";

import {
  readCandidates,
  readFalseMatchCandidate,
} from "./candidate-reader.js";

import { readSourceData } from "./page-reader.js";

import type {
  SourceData,
  CandidateData,
  MatchingMode,
  MatchingRuleResult,
  MatchStatus,
} from "../shared/types.js";

import type { MatchAction } from "../shared/messages.js";

import { getAutomationConfig } from "../shared/automation-config.js";

let isProcessing = false;

const WAIT_INTERVAL = 500;
const WAIT_TIMEOUT = 120_000;

type DetectedMatchingMode = MatchingMode | "UNSUPPORTED";

type WaitResult =
  | { status: "READY"; source: SourceData }
  | { status: "STOPPED" }
  | { status: "TIMEOUT" };

interface AutomationDecision {
  action: MatchAction;
  matchStatus: "MATCH" | "NO_MATCH" | "REVIEW";
  candidateId: string;
  candidateName: string;
  rules: MatchingRuleResult[];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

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
 * Membaca kandidat berdasarkan mode.
 */
function readCandidatesByMode(
  mode: MatchingMode,
): CandidateData[] {
  if (mode === "NEW_MATCHING") {
    return readCandidates();
  }

  const candidate = readFalseMatchCandidate();

  return candidate ? [candidate] : [];
}

/**
 * Membuat identitas data kandidat untuk pemeriksaan kestabilan DOM.
 */
function createCandidateSignature(
  candidates: CandidateData[],
): string {
  return JSON.stringify(
    candidates.map((candidate) => ({
      idSbr: candidate.idSbr,
      namaUsaha: candidate.namaUsaha,
      alamat: candidate.alamat,
      provinsi: candidate.provinsi,
      kabupaten: candidate.kabupaten,
      kecamatan: candidate.kecamatan,
      desa: candidate.desa,
    })),
  );
}

/**
 * Menunggu kandidat rekomendasi pada mode False Match tersedia
 * dan memiliki data yang stabil.
 */
async function waitForFalseMatchCandidate(
  expectedSourceId: string,
  mode: MatchingMode,
): Promise<CandidateData | null> {
  const startedAt = Date.now();

  let previousSignature = "";
  let stableCount = 0;

  while (Date.now() - startedAt < WAIT_TIMEOUT) {
    const state = await getAutomationState(mode);

    if (!state.isRunning) {
      return null;
    }

    const source = readSourceData();

    if (!source || source.id !== expectedSourceId) {
      return null;
    }

    const candidate = readFalseMatchCandidate();

    if (!candidate || !candidate.idSbr.trim()) {
      previousSignature = "";
      stableCount = 0;

      await delay(WAIT_INTERVAL);
      continue;
    }

    const signature = createCandidateSignature([candidate]);

    if (signature === previousSignature) {
      stableCount++;
    } else {
      previousSignature = signature;
      stableCount = 1;
    }

    // Dua pembacaan berturut-turut dengan data yang sama.
    if (stableCount >= 2) {
      return candidate;
    }

    await delay(WAIT_INTERVAL);
  }

  return null;
}

/**
 * Menunggu sumber berikutnya beserta kandidatnya siap.
 */
async function waitForNextSource(
  previousSourceId: string | null,
  mode: MatchingMode,
): Promise<WaitResult> {
  const startedAt = Date.now();

  let stableSourceId = "";
  let stableCandidateSignature = "";
  let stableCount = 0;

  while (Date.now() - startedAt < WAIT_TIMEOUT) {
    const state = await getAutomationState(mode);

    if (!state.isRunning) {
      return { status: "STOPPED" };
    }

    const source = readSourceData();

    if (!source || source.id === previousSourceId) {
      stableSourceId = "";
      stableCandidateSignature = "";
      stableCount = 0;

      await delay(WAIT_INTERVAL);
      continue;
    }

    if (source.id !== stableSourceId) {
      stableSourceId = source.id;
      stableCandidateSignature = "";
      stableCount = 0;
    }

    const candidates = readCandidatesByMode(mode);

    // Pada False Match, tunggu satu kandidat rekomendasi.
    if (
      mode === "FALSE_MATCH" &&
      (candidates.length !== 1 || !candidates[0].idSbr.trim())
    ) {
      stableCandidateSignature = "";
      stableCount = 0;

      await delay(WAIT_INTERVAL);
      continue;
    }

    const candidateSignature = createCandidateSignature(candidates);

    if (candidateSignature === stableCandidateSignature) {
      stableCount++;
    } else {
      stableCandidateSignature = candidateSignature;
      stableCount = 1;
    }

    // Dua pembacaan berturut-turut dengan data yang sama.
    if (stableCount >= 2) {
      return {
        status: "READY",
        source,
      };
    }

    await delay(WAIT_INTERVAL);
  }

  return { status: "TIMEOUT" };
}

/**
 * Menentukan aksi untuk Matching Data Baru.
 *
 * Logika ini mempertahankan perilaku runner sebelumnya.
 */
function determineNewMatchingAction(
  source: SourceData,
): AutomationDecision {
  const candidates = readCandidates();

  const validCandidates = candidates.filter(
    (candidate) => candidate.idSbr.trim() !== "",
  );

  const ranking = rankCandidates(source, validCandidates);
  const best = ranking.bestCandidate;

  let action: MatchAction;
  let matchStatus: "MATCH" | "NO_MATCH" | "REVIEW";
  let candidateId = "";
  let candidateName =
    "Tidak ada kandidat yang lolos empat wilayah wajib";

  let rules: MatchingRuleResult[] = [];

  if (!best) {
    action = "UNMATCH";
    matchStatus = "NO_MATCH";
  } else {
    candidateId = best.candidate.idSbr;
    candidateName = best.candidate.namaUsaha;
    matchStatus = best.result.status;
    rules = best.result.rules;

    if (best.result.status === "MATCH") {
      action = "MATCH";
    } else if (best.result.status === "REVIEW") {
      action = "SKIP";
    } else {
      action = "UNMATCH";
    }
  }

  return {
    action,
    matchStatus,
    candidateId,
    candidateName,
    rules,
  };
}

/**
 * Menentukan aksi untuk Pemeriksaan False Match.
 *
 * Hanya satu kandidat rekomendasi yang diperiksa.
 */
async function determineFalseMatchAction(
  source: SourceData,
  mode: MatchingMode,
): Promise<AutomationDecision | null> {
  const candidate = await waitForFalseMatchCandidate(
    source.id,
    mode,
  );

  if (!candidate) {
    return null;
  }

  // Evaluasi kandidat menggunakan mesin matching yang sama.
  const ranking = rankCandidates(source, [candidate]);

  // Jika kandidat tidak lolos persyaratan wilayah,
  // kandidat tetap dianggap ada, tetapi hasilnya NO_MATCH.
  const result = ranking.bestCandidate?.result;

  let action: MatchAction;
  let matchStatus: MatchStatus;
  let rules: MatchingRuleResult[];

  if (!result) {
    action = "FALSE_MATCH";
    matchStatus = "NO_MATCH";
    rules = [];
  } else {
    matchStatus = result.status;
    rules = result.rules;

    if (matchStatus === "MATCH") {
      action = "TRUE_MATCH";
    } else if (matchStatus === "REVIEW") {
      action = "SKIP";
    } else {
      action = "FALSE_MATCH";
    }
  }

  return {
    action,
    matchStatus,
    candidateId: candidate.idSbr,
    candidateName: candidate.namaUsaha,
    rules,
  };
}

/**
 * Mesin otomasi utama.
 */
export async function runAutomationStep(): Promise<void> {
  if (isProcessing) return;

  isProcessing = true;

  let mode: MatchingMode | null = null;

  try {
    const detectedMode = getMatchingMode();

    if (detectedMode === "UNSUPPORTED") {
      console.warn(
        "[Matcha Go] Halaman ini belum didukung. Otomasi tidak dijalankan.",
      );
      return;
    }

    mode = detectedMode;

    let state = await getAutomationState(mode);

    if (!state.isRunning) return;

    while (state.isRunning) {
      // Pastikan mode halaman tidak berubah selama otomasi.
      if (getMatchingMode() !== mode) {
        await stopAutomation(
          "Mode halaman berubah. Otomasi dihentikan untuk mencegah salah proses.",
          mode,
        );
        return;
      }

      let source = readSourceData();

      if (!source) {
        await stopAutomation(
          "Data usaha tidak ditemukan. Otomasi dihentikan.",
          mode,
        );
        return;
      }

      // Jika tindakan sebelumnya sudah dikirim,
      // tunggu usaha berikutnya beserta kandidatnya siap.
      if (state.waitingForNextSource) {
        const next = await waitForNextSource(
          state.currentSourceId,
          mode,
        );

        if (next.status === "STOPPED") return;

        if (next.status === "TIMEOUT") {
          await stopAutomation(
            "Waktu tunggu usaha berikutnya habis. Otomasi dihentikan.",
            mode,
          );
          return;
        }

        source = next.source;

        state = await getAutomationState(mode);

        if (!state.isRunning) return;

        state = {
          ...state,
          currentSourceId: source.id,
          processedCount: state.processedCount + 1,
          waitingForNextSource: false,
          lastMessage: `Usaha berikutnya dimuat: ${source.namaUsaha}.`,
        };

        await saveAutomationState(state, mode);

        // Beri jeda sebelum memproses usaha berikutnya.
        const automationConfig = await getAutomationConfig(mode);

        await delay(automationConfig.betweenSourcesMs);

        // Pastikan otomasi belum dihentikan selama jeda.
        state = await getAutomationState(mode);

        if (!state.isRunning) return;

        // Pastikan halaman masih menampilkan sumber yang sama.
        const latestSource = readSourceData();

        if (!latestSource || latestSource.id !== source.id) {
          await stopAutomation(
            "Data sumber berubah selama jeda. Otomasi dihentikan untuk mencegah salah proses.",
            mode,
          );
          return;
        }

        source = latestSource;
      }

      // Pastikan otomasi belum dihentikan.
      state = await getAutomationState(mode);

      if (!state.isRunning) return;

      // Tentukan tindakan sesuai mode halaman.
      let decision: AutomationDecision | null;

      if (mode === "FALSE_MATCH") {
        decision = await determineFalseMatchAction(source, mode);
      } else {
        decision = determineNewMatchingAction(source);
      }

      if (!decision) {
        await stopAutomation(
          "Kandidat rekomendasi tidak ditemukan atau tidak valid. Otomasi dihentikan.",
          mode,
        );
        return;
      }

      // Pastikan sumber belum berubah selama proses pembacaan kandidat.
      const latestSource = readSourceData();

      if (!latestSource || latestSource.id !== source.id) {
        await stopAutomation(
          "Data sumber berubah sebelum tindakan dijalankan. Otomasi dihentikan.",
          mode,
        );
        return;
      }

      const {
        action,
        matchStatus,
        candidateId,
        candidateName,
        rules,
      } = decision;

      // Simpan status sebelum tindakan dikirim.
      await saveAutomationState(
        {
          ...state,
          currentSourceId: source.id,
          waitingForNextSource: true,
          lastMessage:
            `Memproses ${source.namaUsaha} dengan tindakan ${action}.`,
        },
        mode,
      );

      const actionResult = await executeMatchAction({
        sourceId: source.id,
        sourceName: source.namaUsaha,
        candidateId,
        candidateName,
        matchStatus,
        action,
        rules,
      });

      if (!actionResult.success) {
        await stopAutomation(
          `Tindakan gagal: ${actionResult.message}`,
          mode,
        );
        return;
      }

      state = await getAutomationState(mode);

      if (!state.isRunning) return;

      await saveAutomationState(
        {
          ...state,
          lastMessage:
            `Tindakan ${action} dikirim untuk ${source.namaUsaha}. Menunggu usaha berikutnya.`,
        },
        mode,
      );

      console.log(
        `[Matcha Go] ${source.id} selesai diproses. ` +
          `Mode: ${mode}. ` +
          `Tindakan: ${action}. ` +
          `Kandidat: ${candidateName}.`,
      );

      // Loop akan menunggu ID usaha berubah sebelum memproses lagi.
      state = await getAutomationState(mode);
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Kesalahan pada mesin otomasi.";

    if (mode) {
      await stopAutomation(message, mode);
    }

    console.error("[Matcha Go] Automation error:", error);
  } finally {
    isProcessing = false;
  }
}
