import type { CandidateData } from "../shared/types.js";

function getText(root: Element, selector: string): string {
  return root.querySelector(selector)?.textContent?.trim() ?? "";
}

function getRegionCode(root: Element, selector: string): string {
  const text = getText(root, selector);
  return text.match(/^\s*(\d+)/)?.[1] ?? "";
}

function getCandidateName(root: Element): string {
  const nameElement = root.querySelector(".mp-candidate-name");

  if (!nameElement) return "";

  const clone = nameElement.cloneNode(true) as HTMLElement;

  clone.querySelectorAll(".mp-status-badge").forEach((badge) => {
    badge.remove();
  });

  return clone.textContent?.trim().replace(/\s+/g, " ") ?? "";
}

function getCandidateStatus(root: Element): string {
  return getText(root, ".mp-status-badge");
}

function getCandidateId(root: Element): string {
  return (
    root.getAttribute("data-idsbr")?.trim() ||
    root.getAttribute("data-id")?.trim() ||
    getText(root, ".mp-tag.id").replace("IDSBR:", "").trim()
  );
}

function mapCandidate(candidate: Element): CandidateData {
  return {
    nomor: getText(candidate, ".mp-candidate-no"),
    namaUsaha: getCandidateName(candidate),
    alamat: getText(candidate, ".mp-candidate-addr"),

    provinsi: getRegionCode(candidate, ".mp-tag.prov"),
    kabupaten: getRegionCode(candidate, ".mp-tag.kab"),
    kecamatan: getRegionCode(candidate, ".mp-tag.kec"),
    desa: getRegionCode(candidate, ".mp-tag.des"),

    idSbr: getCandidateId(candidate),
    status: getCandidateStatus(candidate),
  };
}

/**
 * Membaca seluruh kandidat pada halaman Matching Data Baru (/36).
 */
export function readCandidates(): CandidateData[] {
  const candidateContainer = document.querySelector("#candidates_list");

  if (!candidateContainer) {
    console.warn("[Matcha Go] Kontainer kandidat tidak ditemukan.");
    return [];
  }

  const candidateElements = candidateContainer.querySelectorAll(
    ".mp-candidate-body",
  );

  const candidates = Array.from(candidateElements).map(mapCandidate);

  console.log(
    "[Matcha Go] Jumlah kandidat Matching Data Baru:",
    candidates.length,
  );

  return candidates;
}

/**
 * Membaca satu kandidat rekomendasi pada halaman False Match (/35).
 *
 * Hanya membaca tampilan kartu dalam #candidates_list.
 * Tampilan tabel tidak dibaca untuk menghindari kandidat duplikat.
 */
export function readFalseMatchCandidate(): CandidateData | null {
  const candidateContainer = document.querySelector("#candidates_list");

  if (!candidateContainer) {
    console.warn(
      "[Matcha Go] Kontainer kandidat False Match tidak ditemukan.",
    );
    return null;
  }

  const candidate = candidateContainer.querySelector(
    ".mp-candidate.mp-candidate-card[data-recommended='1']",
  );

  if (!candidate) {
    console.warn(
      "[Matcha Go] Kartu kandidat rekomendasi False Match tidak ditemukan.",
    );
    return null;
  }

  const result = mapCandidate(candidate);

  if (!result.idSbr) {
    console.warn(
      "[Matcha Go] ID SBR kandidat False Match tidak ditemukan.",
    );
    return null;
  }

  console.log("[Matcha Go] Kandidat False Match:", result);

  return result;
}
