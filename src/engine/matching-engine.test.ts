
import { describe, expect, it } from "vitest";
import { compareCandidate } from "./matching-engine.js";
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

const candidate: CandidateData = {
  nomor: "1",
  namaUsaha: "TOKO KELONTONG",
  alamat: "JL KH AMIN JAKFAR",
  provinsi: "35",
  kabupaten: "28",
  kecamatan: "050",
  desa: "015",
  idSbr: "33704254",
  status: "AKTIF",
};

describe("compareCandidate - mandatory geography", () => {
  it("MATCH: seluruh empat wilayah dan data usaha sesuai", () => {
    const result = compareCandidate(source, candidate);

    expect(result.status).toBe("MATCH");
    expect(result.isMatch).toBe(true);

    expect(
      result.rules.filter((rule) =>
        [
          "Provinsi",
          "Kabupaten/Kota",
          "Kecamatan",
          "Desa/Kelurahan",
        ].includes(rule.rule),
      ),
    ).toHaveLength(4);
  });

  it.each([
    ["Provinsi", "provinsi"],
    ["Kabupaten/Kota", "kabupaten"],
    ["Kecamatan", "kecamatan"],
    ["Desa/Kelurahan", "desa"],
  ] as const)(
    "NO_MATCH: %s berbeda",
    (_label, field) => {
      const differentCandidate = {
        ...candidate,
        [field]: "999",
      };

      const result = compareCandidate(
        source,
        differentCandidate,
      );

      expect(result.status).toBe("NO_MATCH");
      expect(result.isMatch).toBe(false);

      const regionRule = result.rules.find(
        (rule) => rule.rule === _label,
      );

      expect(regionRule?.status).toBe("NO_MATCH");
    },
  );

  it.each([
    ["Provinsi", "provinsi"],
    ["Kabupaten/Kota", "kabupaten"],
    ["Kecamatan", "kecamatan"],
    ["Desa/Kelurahan", "desa"],
  ] as const)(
    "REVIEW: %s tidak tersedia",
    (_label, field) => {
      const incompleteCandidate = {
        ...candidate,
        [field]: "",
      };

      const result = compareCandidate(
        source,
        incompleteCandidate,
      );

      expect(result.status).toBe("REVIEW");
      expect(result.isMatch).toBe(false);

      const regionRule = result.rules.find(
        (rule) => rule.rule === _label,
      );

      expect(regionRule?.status).toBe("REVIEW");
    },
  );

  it("NO_MATCH: kode 050 tidak sama dengan 50", () => {
    const differentCandidate = {
      ...candidate,
      kecamatan: "50",
    };

    const result = compareCandidate(
      source,
      differentCandidate,
    );

    expect(result.status).toBe("NO_MATCH");
  });
});
