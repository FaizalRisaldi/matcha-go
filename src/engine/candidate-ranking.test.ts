
import { describe, expect, it } from "vitest";
import { rankCandidates } from "./matching-engine.js";
import type {
  SourceData,
  CandidateData,
} from "../shared/types.js";

const source: SourceData = {
  id: "230105895",
  namaUsaha: "TOKO KELONTONG",
  alamat: "JL KH AMIN JAKFAR",
  provinsi: "35",
  kabupaten: "28",
  kecamatan: "050",
  desa: "015",
};

function createCandidate(
  overrides: Partial<CandidateData> = {},
): CandidateData {
  return {
    nomor: "1",
    namaUsaha: "TOKO KELONTONG",
    alamat: "JL KH AMIN JAKFAR",
    provinsi: "35",
    kabupaten: "28",
    kecamatan: "050",
    desa: "015",
    idSbr: "33704254",
    status: "AKTIF",
    ...overrides,
  };
}

describe("rankCandidates", () => {
  it("hanya memasukkan kandidat yang lolos empat wilayah wajib", () => {
    const candidates = [
      createCandidate({
        idSbr: "111",
        kecamatan: "080",
      }),
      createCandidate({
        idSbr: "222",
      }),
      createCandidate({
        idSbr: "333",
        desa: "",
      }),
      createCandidate({
        idSbr: "444",
        kabupaten: "99",
      }),
    ];

    const result = rankCandidates(source, candidates);

    expect(
      result.rankedCandidates.map((item) => item.candidate.idSbr),
    ).toEqual(["222"]);

    expect(result.bestCandidate?.candidate.idSbr).toBe("222");
  });

  it("mengurutkan kandidat berdasarkan skor tertinggi", () => {
    const candidates = [
      createCandidate({
        idSbr: "111",
        namaUsaha: "TOKO",
      }),
      createCandidate({
        idSbr: "222",
        namaUsaha: "TOKO KELONTONG",
      }),
    ];

    const result = rankCandidates(source, candidates);

    expect(result.rankedCandidates[0].candidate.idSbr).toBe("222");
    expect(result.rankedCandidates[0].score).toBeGreaterThan(
      result.rankedCandidates[1].score,
    );
  });

  it("menandai kandidat dengan skor tertinggi yang sama", () => {
    const candidates = [
      createCandidate({ idSbr: "111" }),
      createCandidate({ idSbr: "222" }),
    ];

    const result = rankCandidates(source, candidates);

    expect(result.isTopScoreTied).toBe(true);
    expect(result.bestCandidate?.score).toBe(100);
  });

  it("tidak memilih kandidat jika seluruh wilayah tidak cocok", () => {
    const candidates = [
      createCandidate({
        idSbr: "111",
        kecamatan: "080",
      }),
      createCandidate({
        idSbr: "222",
        desa: "010",
      }),
    ];

    const result = rankCandidates(source, candidates);

    expect(result.rankedCandidates).toHaveLength(0);
    expect(result.bestCandidate).toBeNull();
    expect(result.isTopScoreTied).toBe(false);
  });

  it("tidak menganggap kandidat dengan wilayah kosong layak", () => {
    const candidates = [
      createCandidate({
        idSbr: "111",
        provinsi: "",
      }),
      createCandidate({
        idSbr: "222",
        kecamatan: "",
      }),
    ];

    const result = rankCandidates(source, candidates);

    expect(result.rankedCandidates).toHaveLength(0);
    expect(result.bestCandidate).toBeNull();
  });
});
