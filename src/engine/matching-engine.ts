
import type {
  SourceData,
  CandidateData,
  MatchingResult,
  MatchingRuleResult,
  MatchStatus,
} from "../shared/types.js";

import { compareBusinessName } from "./name-matcher.js";
import { compareAddress } from "./address-matcher.js";

function compareRequiredField(
  rule: string,
  sourceValue: string,
  candidateValue: string,
): MatchingRuleResult {
  const sourceCode = sourceValue.trim();
  const candidateCode = candidateValue.trim();

  if (!sourceCode || !candidateCode) {
    return {
      rule,
      sourceValue,
      candidateValue,
      isMatch: false,
      status: "REVIEW",
      reason: "Kode wilayah sumber atau kandidat tidak tersedia.",
    };
  }

  const isMatch = sourceCode === candidateCode;

  return {
    rule,
    sourceValue,
    candidateValue,
    isMatch,
    status: isMatch ? "MATCH" : "NO_MATCH",
    reason: isMatch
      ? "Kode wilayah sesuai."
      : "Kode wilayah berbeda.",
  };
}

export function compareCandidate(
  source: SourceData,
  candidate: CandidateData,
): MatchingResult {
  const nameMatch = compareBusinessName(
    source.namaUsaha,
    candidate.namaUsaha,
  );

  const addressMatch = compareAddress(
    source.alamat,
    candidate.alamat,
  );

  const rules: MatchingRuleResult[] = [
    {
      rule: "Nama Usaha",
      sourceValue: source.namaUsaha,
      candidateValue: candidate.namaUsaha,
      isMatch: nameMatch.status === "MATCH",
      status: nameMatch.status,
      reason: nameMatch.reason,
    },
    {
      rule: "Alamat",
      sourceValue: source.alamat,
      candidateValue: candidate.alamat,
      isMatch: addressMatch.status === "MATCH",
      status: addressMatch.status,
      reason: addressMatch.reason,
    },
    compareRequiredField(
      "Provinsi",
      source.provinsi,
      candidate.provinsi,
    ),
    compareRequiredField(
      "Kabupaten/Kota",
      source.kabupaten,
      candidate.kabupaten,
    ),
    compareRequiredField(
      "Kecamatan",
      source.kecamatan,
      candidate.kecamatan,
    ),
    compareRequiredField(
      "Desa/Kelurahan",
      source.desa,
      candidate.desa,
    ),
  ];

  let status: MatchStatus;

  if (rules.some((rule) => rule.status === "NO_MATCH")) {
    status = "NO_MATCH";
  } else if (rules.every((rule) => rule.status === "MATCH")) {
    status = "MATCH";
  } else {
    status = "REVIEW";
  }

  return {
    isMatch: status === "MATCH",
    status,
    rules,
    candidate,
    nameMatch,
    addressMatch,
  };
}


export interface RankedCandidate {
  candidate: CandidateData;
  result: MatchingResult;
  score: number;
}

export interface CandidateRanking {
  rankedCandidates: RankedCandidate[];
  bestCandidate: RankedCandidate | null;
  isTopScoreTied: boolean;
}

/**
 * Memeriksa apakah kandidat memenuhi seluruh wilayah wajib.
 */
function hasMatchingRequiredRegions(
  result: MatchingResult,
): boolean {
  const requiredRegions = [
    "Provinsi",
    "Kabupaten/Kota",
    "Kecamatan",
    "Desa/Kelurahan",
  ];

  return requiredRegions.every((region) => {
    const rule = result.rules.find(
      (item) => item.rule === region,
    );

    return rule?.status === "MATCH";
  });
}

/**
 * Membandingkan dan mengurutkan seluruh kandidat.
 *
 * Hanya kandidat yang lolos empat wilayah wajib
 * yang dimasukkan ke daftar ranking.
 *
 * Skor:
 * 50% kemiripan nama usaha
 * 50% kemiripan alamat
 */
export function rankCandidates(
  source: SourceData,
  candidates: CandidateData[],
): CandidateRanking {
  const rankedCandidates = candidates
    .map((candidate) => {
      const result = compareCandidate(source, candidate);

      if (!hasMatchingRequiredRegions(result)) {
        return null;
      }

      const score = Math.round(
        (result.nameMatch.score + result.addressMatch.score) / 2,
      );

      return {
        candidate,
        result,
        score,
      };
    })
    .filter(
      (item): item is RankedCandidate => item !== null,
    )
    .sort((a, b) => b.score - a.score);

  const bestCandidate = rankedCandidates[0] ?? null;

  const isTopScoreTied =
    rankedCandidates.length > 1 &&
    rankedCandidates[0].score === rankedCandidates[1].score;

  return {
    rankedCandidates,
    bestCandidate,
    isTopScoreTied,
  };
}

