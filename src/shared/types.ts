export type MatchingMode = "NEW_MATCHING" | "FALSE_MATCH";

export type MatchStatus = "MATCH" | "REVIEW" | "NO_MATCH";

export interface SourceData {
  id: string;
  namaUsaha: string;
  alamat: string;
  provinsi: string;
  kabupaten: string;
  kecamatan: string;
  desa: string;
}

export interface CandidateData {
  nomor: string;
  namaUsaha: string;
  alamat: string;
  provinsi: string;
  kabupaten: string;
  kecamatan: string;
  desa: string;
  idSbr: string;
  status: string;
}

export interface MatchingRuleResult {
  rule: string;
  sourceValue: string;
  candidateValue: string;
  isMatch: boolean;
  status: MatchStatus;
  reason: string;
}

export interface NameMatchDetail {
  status: MatchStatus;
  score: number;
  sourceNormalized: string;
  candidateNormalized: string;
  matchedWords: string[];
  unmatchedSourceWords: string[];
  unmatchedCandidateWords: string[];
  reason: string;
}

export interface AddressMatchDetail {
  status: MatchStatus;
  score: number;
  sourceNormalized: string;
  candidateNormalized: string;
  matchedWords: string[];
  unmatchedSourceWords: string[];
  unmatchedCandidateWords: string[];
  reason: string;
}

export interface MatchingResult {
  isMatch: boolean;
  status: MatchStatus;
  rules: MatchingRuleResult[];
  candidate: CandidateData;
  nameMatch: NameMatchDetail;
  addressMatch: AddressMatchDetail;
}
