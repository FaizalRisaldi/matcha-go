import { normalize } from "./normalizer.js";
import type {
  MatchStatus,
  NameMatchDetail,
} from "../shared/types.js";

// Istilah yang memiliki makna atau konteks usaha serupa.
const SYNONYM_GROUPS: string[][] = [
  ["jual", "lapak", "penjualan", "jualan"],
  ["servis", "service", "services", "perbaikan"],
  ["hp", "handphone", "ponsel"],
  ["laptop", "leptop"],
  ["rajang", "merajang", "perajangan"],
  ["sayur", "sayuran", "sayur-sayuran"],
];

// Kelompok aktivitas usaha yang memiliki makna serupa.
const BUSINESS_ACTIVITY_GROUPS = {
  CULTIVATION: [
    "pertanian",
    "petani",
    "tanaman",
    "tanam",
    "perkebunan",
    "budidaya",
  ],
  TOBACCO_PROCESSING: [
    "rajang",
    "merajang",
    "perajangan",
  ],
} as const;

type BusinessActivity = keyof typeof BUSINESS_ACTIVITY_GROUPS;

const BUSINESS_ACTIVITY_WORDS = new Set<string>(
  Object.values(BUSINESS_ACTIVITY_GROUPS).flat(),
);

function getBusinessActivity(words: string[]): BusinessActivity | null {
  for (const [activity, terms] of Object.entries(BUSINESS_ACTIVITY_GROUPS)) {
    if (words.some((word) => (terms as readonly string[]).includes(word))) {
      return activity as BusinessActivity;
    }
  }

  return null;
}

// Kata umum yang tidak menjadi pembeda jenis usaha.
const GENERIC_BUSINESS_WORDS = new Set([
  "usaha",
  "toko",
  "warung",
  "kios",
  "utp",
  "upt",
]);

// Kata keterangan usaha, produk, layanan, dan jenis tambahan.
// Tidak dianggap sebagai nama pemilik.
const BUSINESS_DESCRIPTION_WORDS = new Set([
  "grosir",
  "eceran",
  "cabang",
  "melayani",
  "makanan",
  "minuman",
  "produk",
  "jualan",
  "dan",
  "jasa",
  "buk",
  "bu",
  "b",
  "cs",
  "service",
  "services",
  "servis",
  "perbaikan",
  "laptop",
  "leptop",
  "hp",
  "handphone",
  "ponsel",

  // Keterangan produk atau objek layanan.
  "pakaian",
  "baju",
  "busana",
  "pakaian",
  "celana",
  "seragam",
  "sepatu",
  "tas",
  "kain",
  "barang",
]);

// Kata kualifikasi yang tetap diperhitungkan dalam kemiripan,
// tetapi tidak dianggap sebagai nama pemilik.
const BUSINESS_QUALIFIER_WORDS = new Set([
  "putra",
  "putri",
  "diniyah",
]);

function canonicalizeWord(word: string): string {
  for (const [activity, terms] of Object.entries(BUSINESS_ACTIVITY_GROUPS)) {
    if ((terms as readonly string[]).includes(word)) {
      return activity === "CULTIVATION" ? "tanaman" : "rajang";
    }
  }

  for (const group of SYNONYM_GROUPS) {
    if (group.includes(word)) {
      return group[0];
    }
  }

  return word;
}

// Mengambil nama yang ditulis dalam tanda kurung.
// Mendukung (), <>.
function extractBracketedText(value: string): {
  cleaned: string;
  extracted: string[];
} {
  const extracted: string[] = [];

  const cleaned = value.replace(
    /\(([^)]*)\)|<([^>]*)>/g,
    (_, parentheses: string | undefined, angle: string | undefined) => {
      const content = parentheses ?? angle ?? "";

      if (content.trim()) {
        extracted.push(content.trim());
      }

      return " ";
    },
  );

  return { cleaned, extracted };
}

function tokenize(value: string): string[] {
  return normalize(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map(canonicalizeWord)
    .filter((word) => !GENERIC_BUSINESS_WORDS.has(word));
}

function tokenizeOwner(value: string): string[] {
  return tokenize(value).filter(
    (word) => !BUSINESS_DESCRIPTION_WORDS.has(word),
  );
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

function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;

  if (Math.min(a.length, b.length) < 4) return 0;

  const distance = levenshtein(a, b);

  return 1 - distance / Math.max(a.length, b.length);
}

function findMatchingWords(
  sourceWords: string[],
  candidateWords: string[],
): {
  matchedWords: string[];
  unmatchedSourceWords: string[];
  unmatchedCandidateWords: string[];
} {
  const usedCandidateIndexes = new Set<number>();
  const matchedWords: string[] = [];
  const unmatchedSourceWords: string[] = [];

  for (const sourceWord of sourceWords) {
    let bestIndex = -1;
    let bestScore = 0;

    candidateWords.forEach((candidateWord, index) => {
      if (usedCandidateIndexes.has(index)) return;

      const similarity = wordSimilarity(
        sourceWord,
        candidateWord,
      );

      if (similarity > bestScore) {
        bestScore = similarity;
        bestIndex = index;
      }
    });

    if (bestIndex !== -1 && bestScore >= 0.8) {
      usedCandidateIndexes.add(bestIndex);

      matchedWords.push(
        sourceWord === candidateWords[bestIndex]
          ? sourceWord
          : `${sourceWord} ~ ${candidateWords[bestIndex]}`,
      );
    } else {
      unmatchedSourceWords.push(sourceWord);
    }
  }

  const unmatchedCandidateWords = candidateWords.filter(
    (_, index) => !usedCandidateIndexes.has(index),
  );

  return {
    matchedWords,
    unmatchedSourceWords,
    unmatchedCandidateWords,
  };
}

// Memeriksa apakah dua kumpulan kata kemungkinan merupakan
// nama pemilik yang sama.
function compareOwnerNames(
  sourceOwnerWords: string[],
  candidateOwnerWords: string[],
): "SAME" | "DIFFERENT" | "UNCERTAIN" {
  if (!sourceOwnerWords.length && !candidateOwnerWords.length) {
    return "SAME";
  }

  if (!sourceOwnerWords.length && candidateOwnerWords.length) {
    return "DIFFERENT";
  }

  // Nama pemilik yang hanya tercantum pada sumber boleh diabaikan.
  if (sourceOwnerWords.length && !candidateOwnerWords.length) {
    return "SAME";
  }

  // Nama pendek atau inisial belum cukup untuk dipastikan berbeda.
  if (
    sourceOwnerWords.some((word) => word.length < 4) ||
    candidateOwnerWords.some((word) => word.length < 4)
  ) {
    return "UNCERTAIN";
  }

  const comparison = findMatchingWords(
    sourceOwnerWords,
    candidateOwnerWords,
  );

  const matchedCount = comparison.matchedWords.length;

  if (
    matchedCount === sourceOwnerWords.length &&
    matchedCount === candidateOwnerWords.length
  ) {
    return "SAME";
  }

  return "DIFFERENT";
}

export function compareBusinessName(
  sourceName: string,
  candidateName: string,
): NameMatchDetail {
  const sourceExtracted = extractBracketedText(sourceName);
  const candidateExtracted = extractBracketedText(candidateName);

  const sourceWords = tokenize(sourceExtracted.cleaned);
  const candidateWords = tokenize(candidateExtracted.cleaned);

  const sourceActivity = getBusinessActivity(sourceWords);
  const candidateActivity = getBusinessActivity(candidateWords);

  // Perbedaan aktivitas utama langsung menghasilkan NO_MATCH.
  if (
    sourceActivity &&
    candidateActivity &&
    sourceActivity !== candidateActivity
  ) {
    return {
      status: "NO_MATCH",
      score: 0,
      sourceNormalized: tokenize(sourceName).join(" "),
      candidateNormalized: tokenize(candidateName).join(" "),
      matchedWords: [],
      unmatchedSourceWords: sourceWords,
      unmatchedCandidateWords: candidateWords,
      reason: "Jenis aktivitas usaha berbeda.",
    };
  }

  const sourceExplicitOwnerWords = sourceExtracted.extracted.flatMap(
    tokenizeOwner,
  );

  const candidateExplicitOwnerWords = candidateExtracted.extracted.flatMap(
    tokenizeOwner,
  );

  const sourceNormalized = tokenize(sourceName).join(" ");
  const candidateNormalized = tokenize(candidateName).join(" ");

  if (!sourceWords.length || !candidateWords.length) {
    return {
      status: "REVIEW",
      score: 0,
      sourceNormalized,
      candidateNormalized,
      matchedWords: [],
      unmatchedSourceWords: sourceWords,
      unmatchedCandidateWords: candidateWords,
      reason: "Nama usaha kosong atau tidak dapat diperiksa.",
    };
  }

  const comparison = findMatchingWords(
    sourceWords,
    candidateWords,
  );

  const unmatchedSourceDescriptions =
    comparison.unmatchedSourceWords.filter((word) =>
      BUSINESS_DESCRIPTION_WORDS.has(word),
    );

  const unmatchedCandidateDescriptions =
    comparison.unmatchedCandidateWords.filter((word) =>
      BUSINESS_DESCRIPTION_WORDS.has(word),
    );

  const possibleSourceOwnerWords =
    comparison.unmatchedSourceWords.filter(
      (word) =>
        !BUSINESS_DESCRIPTION_WORDS.has(word) &&
        !BUSINESS_QUALIFIER_WORDS.has(word) &&
        !BUSINESS_ACTIVITY_WORDS.has(word),
    );

  const possibleCandidateOwnerWords =
    comparison.unmatchedCandidateWords.filter(
      (word) =>
        !BUSINESS_DESCRIPTION_WORDS.has(word) &&
        !BUSINESS_QUALIFIER_WORDS.has(word) &&
        !BUSINESS_ACTIVITY_WORDS.has(word),
    );

  const sourceOwnerWords = [
    ...sourceExplicitOwnerWords,
    ...possibleSourceOwnerWords,
  ];

  const candidateOwnerWords = [
    ...candidateExplicitOwnerWords,
    ...possibleCandidateOwnerWords,
  ];

  const ownerResult = compareOwnerNames(
    sourceOwnerWords,
    candidateOwnerWords,
  );

  const effectiveSourceWordCount =
    sourceWords.length -
    possibleSourceOwnerWords.length -
    unmatchedSourceDescriptions.length;

  const sourceCoverage =
    effectiveSourceWordCount > 0
      ? comparison.matchedWords.length / effectiveSourceWordCount
      : 0;

  const score = Math.min(
    100,
    Math.round(sourceCoverage * 100),
  );

  let status: MatchStatus;
  let reason: string;

  if (ownerResult === "DIFFERENT") {
    status = "NO_MATCH";
    reason =
      "Nama pemilik pada kandidat berbeda atau tidak ditemukan pada nama sumber.";
  } else if (ownerResult === "UNCERTAIN") {
    status = "REVIEW";
    reason =
      "Nama pemilik atau inisial belum dapat dipastikan sama.";
  } else if (
    sourceCoverage >= 0.8 &&
    comparison.matchedWords.length >= 1
  ) {
    status = "MATCH";
    reason =
      "Jenis usaha cocok. Kata keterangan produk atau layanan tambahan tidak dianggap sebagai nama pemilik.";
  } else if (
    sourceCoverage >= 0.4 &&
    comparison.matchedWords.length >= 1
  ) {
    status = "REVIEW";
    reason =
      "Terdapat kemiripan nama, tetapi perlu pemeriksaan manual.";
  } else {
    status = "NO_MATCH";
    reason = "Kemiripan nama usaha belum mencukupi.";
  }

  return {
    status,
    score,
    sourceNormalized,
    candidateNormalized,
    matchedWords: comparison.matchedWords,
    unmatchedSourceWords: [
      ...possibleSourceOwnerWords,
      ...unmatchedSourceDescriptions,
    ],
    unmatchedCandidateWords: [
      ...possibleCandidateOwnerWords,
      ...unmatchedCandidateDescriptions,
    ],
    reason,
  };
}