import { normalize } from "./normalizer.js";

import type {
  MatchStatus,
  AddressMatchDetail,
} from "../shared/types.js";

const GENERIC_WORDS = new Set([
  "jalan",
  "jl",
  "jln",
  "gang",
  "gg",
  "dusun",
  "dsn",
  "desa",
  "kelurahan",
  "kel",
  "kecamatan",
  "kec",
  "kabupaten",
  "kab",
  "provinsi",
  "subsls",
  "rt",
  "rw",
  "no",
  "nomor",
  "regency",
  "district",
  "village",
  "pamekasan",
  "madura",
  "jawa",
]);

const FUZZY_THRESHOLD = 0.8;
const MAX_PHRASE_WORDS = 3;

const WEAK_WORDS = new Set([
  "barat",
  "timur",
  "utara",
  "selatan",
  "tengah",
]);

interface AddressParts {
  mainAddress: string;
  subSlsAddress: string;
}

interface WordComparison {
  matchedWords: string[];
  unmatchedSourceWords: string[];
  unmatchedCandidateWords: string[];
  matchedCount: number;
  shorterLength: number;
  longerLength: number;
}

interface AddressEvaluation {
  status: MatchStatus;
  comparison: WordComparison;
  sourceWords: string[];
  reason: string;
}

function levenshtein(a: string, b: string): number {
  const matrix: number[][] = Array.from(
    { length: a.length + 1 },
    () => Array(b.length + 1).fill(0),
  );

  for (let i = 0; i <= a.length; i++) {
    matrix[i][0] = i;
  }

  for (let j = 0; j <= b.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;

      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }

  return matrix[a.length][b.length];
}

/**
 * Memisahkan alamat utama dan subsls dari alamat sumber.
 */
function splitSourceAddress(value: string): AddressParts {
  const parts = value.split(/\|\s*subsls\s*:/i);

  return {
    mainAddress: parts[0]?.trim() ?? "",
    subSlsAddress: parts[1]?.trim() ?? "",
  };
}

/**
 * Menghapus kode wilayah kandidat seperti [000700].
 */
function removeCandidateCode(value: string): string {
  return value.replace(/\[\s*\d+\s*\]/g, " ");
}

/**
 * Menyamakan variasi penulisan alamat.
 */
function normalizeAddress(value: string): string {
  return normalize(removeCandidateCode(value))
    .replace(/\b(jl|jln)\b/g, "jalan")
    .replace(/\b(gg)\b/g, "gang")
    .replace(/\bdsn\b/g, "dusun")
    .replace(/\b(rt|rw)\s*0*\d+\b/g, " ")
    .replace(/[|,;:().\[\]]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mengubah alamat menjadi kumpulan kata penting.
 */
function tokenizeAddress(value: string): string[] {
  return normalizeAddress(value)
    .split(" ")
    .filter(
      (word) =>
        word.length > 0 &&
        !GENERIC_WORDS.has(word),
    );
}

/**
 * Menghitung kemiripan dua kata.
 */
function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;

  // Angka dan kata pendek harus cocok persis.
  if (
    /^\d+$/.test(a) ||
    /^\d+$/.test(b) ||
    Math.min(a.length, b.length) < 4
  ) {
    return 0;
  }

  const distance = levenshtein(a, b);

  return 1 - distance / Math.max(a.length, b.length);
}

/**
 * Menggabungkan beberapa kata berurutan untuk menangani
 * perbedaan spasi, misalnya:
 * "balai kambang" menjadi "balaikambang".
 *
 * Angka tidak digabungkan dengan kata.
 */
function joinWords(words: string[]): string {
  return words.join("");
}

/**
 * Membandingkan kata dan frasa dengan fuzzy matching.
 *
 * Mendukung:
 * - Satu kata sumber dengan beberapa kata kandidat.
 * - Beberapa kata sumber dengan satu kata kandidat.
 * - Pencocokan kata biasa.
 *
 * Satu kata hanya dapat digunakan satu kali.
 */
function findMatchingWords(
  sourceWords: string[],
  candidateWords: string[],
): WordComparison {
  const usedSourceIndexes = new Set<number>();
  const usedCandidateIndexes = new Set<number>();

  const matchedWords: string[] = [];

  for (let sourceIndex = 0; sourceIndex < sourceWords.length; sourceIndex++) {
    if (usedSourceIndexes.has(sourceIndex)) continue;

    let bestScore = 0;
    let bestSourceIndexes: number[] = [];
    let bestCandidateIndexes: number[] = [];
    let bestSourceLabel = "";
    let bestCandidateLabel = "";

    // A. Satu atau beberapa kata sumber dibandingkan
    // dengan satu atau beberapa kata kandidat.
    for (
      let sourceLength = 1;
      sourceLength <= MAX_PHRASE_WORDS;
      sourceLength++
    ) {
      const sourceIndexes = Array.from(
        { length: sourceLength },
        (_, offset) => sourceIndex + offset,
      );

      if (
        sourceIndexes.some(
          (index) =>
            index >= sourceWords.length ||
            usedSourceIndexes.has(index),
        )
      ) {
        continue;
      }

      const sourceGroup = sourceIndexes.map(
        (index) => sourceWords[index],
      );

      // Jangan gabungkan angka dengan kata atau angka lain.
      if (
        sourceGroup.some((word) => !/^[a-z]+$/.test(word))
      ) {
        if (sourceLength > 1) continue;
      }

      const sourceLabel = sourceGroup.join(" ");
      const sourceCombined = joinWords(sourceGroup);

      for (
        let candidateIndex = 0;
        candidateIndex < candidateWords.length;
        candidateIndex++
      ) {
        if (usedCandidateIndexes.has(candidateIndex)) continue;

        // B. Bandingkan dengan satu kata kandidat.
        const candidateWord = candidateWords[candidateIndex];

        const similarity = wordSimilarity(
          sourceCombined,
          candidateWord,
        );

        if (similarity > bestScore) {
          bestScore = similarity;
          bestSourceIndexes = sourceIndexes;
          bestCandidateIndexes = [candidateIndex];
          bestSourceLabel = sourceLabel;
          bestCandidateLabel = candidateWord;
        }

        // C. Satu kata sumber dibandingkan dengan
        // beberapa kata kandidat yang berurutan.
        if (sourceLength === 1) {
          for (
            let candidateLength = 2;
            candidateLength <= MAX_PHRASE_WORDS;
            candidateLength++
          ) {
            const candidateIndexes = Array.from(
              { length: candidateLength },
              (_, offset) => candidateIndex + offset,
            );

            if (
              candidateIndexes.some(
                (index) =>
                  index >= candidateWords.length ||
                  usedCandidateIndexes.has(index),
              )
            ) {
              continue;
            }

            const candidateGroup = candidateIndexes.map(
              (index) => candidateWords[index],
            );

            if (
              candidateGroup.some(
                (word) => !/^[a-z]+$/.test(word),
              )
            ) {
              continue;
            }

            const candidateCombined = joinWords(candidateGroup);

            const phraseSimilarity = wordSimilarity(
              sourceCombined,
              candidateCombined,
            );

            if (phraseSimilarity > bestScore) {
              bestScore = phraseSimilarity;
              bestSourceIndexes = sourceIndexes;
              bestCandidateIndexes = candidateIndexes;
              bestSourceLabel = sourceLabel;
              bestCandidateLabel = candidateGroup.join(" ");
            }
          }
        }
      }
    }

    if (
      bestScore >= FUZZY_THRESHOLD &&
      bestSourceIndexes.length > 0 &&
      bestCandidateIndexes.length > 0
    ) {
      bestSourceIndexes.forEach((index) =>
        usedSourceIndexes.add(index),
      );

      bestCandidateIndexes.forEach((index) =>
        usedCandidateIndexes.add(index),
      );

      matchedWords.push(
        bestSourceLabel === bestCandidateLabel
          ? bestSourceLabel
          : `${bestSourceLabel} ~ ${bestCandidateLabel}`,
      );
    }
  }

  const unmatchedSourceWords = sourceWords.filter(
    (_, index) => !usedSourceIndexes.has(index),
  );

  const unmatchedCandidateWords = candidateWords.filter(
    (_, index) => !usedCandidateIndexes.has(index),
  );

  const matchedCount = matchedWords.length;

  return {
    matchedWords,
    unmatchedSourceWords,
    unmatchedCandidateWords,
    matchedCount,
    shorterLength: Math.min(
      sourceWords.length,
      candidateWords.length,
    ),
    longerLength: Math.max(
      sourceWords.length,
      candidateWords.length,
    ),
  };
}

/**
 * Menentukan apakah sebuah bagian alamat memiliki
 * informasi yang cukup kuat untuk menjadi anchor.
 */
function hasUsefulAddress(words: string[]): boolean {
  return words.some((word) => !WEAK_WORDS.has(word));
}

/**
 * Memeriksa apakah hasil pencocokan satu frasa
 * benar-benar sama setelah spasi dihilangkan.
 */
function hasExactJoinedMatch(
  comparison: WordComparison,
): boolean {
  return comparison.matchedWords.some((matchedWord) => {
    const parts = matchedWord.split(" ~ ");

    if (parts.length !== 2) return false;

    return (
      parts[0].replace(/\s+/g, "") ===
      parts[1].replace(/\s+/g, "")
    );
  });
}

/**
 * Menentukan apakah seluruh kata penting pada sisi
 * yang lebih pendek sudah ditemukan.
 */
function isStrongMatch(
  comparison: WordComparison,
  sourceWords: string[],
  candidateWords: string[],
): boolean {
  if (comparison.matchedCount !== comparison.shorterLength) {
    return false;
  }

  // Dua atau lebih kata penting cocok seluruhnya.
  if (comparison.shorterLength >= 2) {
    return true;
  }

  // Satu kata cocok persis di posisi mana pun.
  if (
    sourceWords.length === 1 &&
    candidateWords.includes(sourceWords[0])
  ) {
    return true;
  }

  // Satu frasa yang sama tetapi berbeda pemisahan spasi.
  if (
    comparison.shorterLength === 1 &&
    hasExactJoinedMatch(comparison)
  ) {
    return true;
  }

  // Satu kata yang hanya mirip karena typo tetap REVIEW.
  return false;
}

/**
 * Membandingkan dua kumpulan kata alamat.
 */
function compareWordSets(
  sourceWords: string[],
  candidateWords: string[],
): WordComparison {
  return findMatchingWords(sourceWords, candidateWords);
}

/**
 * Membuat hasil perbandingan satu bagian alamat.
 */
function evaluateAddressPart(
  sourceWords: string[],
  candidateWords: string[],
  partName: string,
): AddressEvaluation {
  const comparison = compareWordSets(
    sourceWords,
    candidateWords,
  );

  if (isStrongMatch(comparison, sourceWords, candidateWords)) {
    return {
      status: "MATCH",
      comparison,
      sourceWords,
      reason: `${partName} cocok. Informasi alamat tambahan diperbolehkan.`,
    };
  }

  if (
    comparison.matchedCount > 0 &&
    comparison.shorterLength > 0 &&
    comparison.matchedCount / comparison.shorterLength >= 0.4
  ) {
    return {
      status: "REVIEW",
      comparison,
      sourceWords,
      reason: `Sebagian informasi ${partName} cocok, tetapi masih perlu pemeriksaan manual.`,
    };
  }

  return {
    status: "NO_MATCH",
    comparison,
    sourceWords,
    reason: `Informasi ${partName} berbeda.`,
  };
}

/**
 * Membuat perbandingan kosong.
 */
function createEmptyComparison(
  sourceWords: string[],
  candidateWords: string[],
): WordComparison {
  return {
    matchedWords: [],
    unmatchedSourceWords: sourceWords,
    unmatchedCandidateWords: candidateWords,
    matchedCount: 0,
    shorterLength: Math.min(
      sourceWords.length,
      candidateWords.length,
    ),
    longerLength: Math.max(
      sourceWords.length,
      candidateWords.length,
    ),
  };
}

/**
 * Menghasilkan detail hasil perbandingan alamat.
 */
function buildResult(
  status: MatchStatus,
  sourceWords: string[],
  candidateWords: string[],
  comparison: WordComparison,
  reason: string,
): AddressMatchDetail {
  // Skor menunjukkan seberapa banyak kata pada sisi
  // yang lebih pendek berhasil ditemukan.
  const score =
    comparison.shorterLength > 0
      ? Math.round(
          (comparison.matchedCount /
            comparison.shorterLength) *
            100,
        )
      : 0;

  return {
    status,
    score,
    sourceNormalized: sourceWords.join(" "),
    candidateNormalized: candidateWords.join(" "),
    matchedWords: comparison.matchedWords,
    unmatchedSourceWords: comparison.unmatchedSourceWords,
    unmatchedCandidateWords:
      comparison.unmatchedCandidateWords,
    reason,
  };
}

/**
 * Membandingkan alamat sumber dengan alamat kandidat.
 *
 * Alamat utama dan subsls dievaluasi secara terpisah.
 */
export function compareAddress(
  sourceAddress: string,
  candidateAddress: string,
): AddressMatchDetail {
  const sourceParts = splitSourceAddress(sourceAddress);

  const mainWords = tokenizeAddress(
    sourceParts.mainAddress,
  );

  const subSlsWords = tokenizeAddress(
    sourceParts.subSlsAddress,
  );

  const candidateWords = tokenizeAddress(
    candidateAddress,
  );

  if (
    !sourceAddress.trim() ||
    !candidateAddress.trim()
  ) {
    const emptyComparison = createEmptyComparison(
      mainWords,
      candidateWords,
    );

    return buildResult(
      "REVIEW",
      mainWords,
      candidateWords,
      emptyComparison,
      "Alamat sumber atau kandidat kosong.",
    );
  }

  if (!candidateWords.length) {
    const emptyComparison = createEmptyComparison(
      mainWords,
      candidateWords,
    );

    return buildResult(
      "REVIEW",
      mainWords,
      candidateWords,
      emptyComparison,
      "Informasi alamat kandidat belum cukup untuk dibandingkan.",
    );
  }

  const evaluations: AddressEvaluation[] = [];

  // Evaluasi alamat utama secara independen.
  if (mainWords.length > 0 && hasUsefulAddress(mainWords)) {
    evaluations.push(
      evaluateAddressPart(
        mainWords,
        candidateWords,
        "alamat utama",
      ),
    );
  }

  // Evaluasi subsls secara independen.
  if (subSlsWords.length > 0 && hasUsefulAddress(subSlsWords)) {
    evaluations.push(
      evaluateAddressPart(
        subSlsWords,
        candidateWords,
        "informasi subsls",
      ),
    );
  }

  // Jika subsls hanya berisi kata arah,
  // hasil alamat utama tidak boleh otomatis menjadi MATCH.
  const weakOnlySubSls =
    subSlsWords.length > 0 &&
    !hasUsefulAddress(subSlsWords);

  if (!evaluations.length) {
    const sourceWords =
      subSlsWords.length > 0
        ? subSlsWords
        : mainWords;

    const emptyComparison = createEmptyComparison(
      sourceWords,
      candidateWords,
    );

    return buildResult(
      "REVIEW",
      sourceWords,
      candidateWords,
      emptyComparison,
      "Informasi inti alamat belum cukup untuk dibandingkan.",
    );
  }

  // Prioritaskan MATCH, kemudian REVIEW, lalu NO_MATCH.
  const selectedEvaluation =
    evaluations.find((item) => item.status === "MATCH") ??
    evaluations.find((item) => item.status === "REVIEW") ??
    evaluations[0];

  let finalStatus = selectedEvaluation.status;
  let reason = selectedEvaluation.reason;

  if (weakOnlySubSls && finalStatus === "MATCH") {
    finalStatus = "REVIEW";
    reason =
      "Alamat utama memiliki kemiripan, tetapi informasi subsls hanya berisi kata arah. Perlu pemeriksaan manual.";
  }

  return buildResult(
    finalStatus,
    selectedEvaluation.sourceWords,
    candidateWords,
    selectedEvaluation.comparison,
    reason,
  );
}