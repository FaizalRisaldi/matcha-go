
import { describe, expect, it } from "vitest";
import { compareBusinessName } from "./name-matcher.js";

describe("compareBusinessName", () => {
  it("mengenali tambahan nama pemilik", () => {
    const result = compareBusinessName(
      "INDUSTRI GENTENG (MOH SUHRI)",
      "Industri genteng",
    );

    expect(result.status).toBe("MATCH");
  });

  it("mengenali jual dan lapak sebagai istilah sejenis", () => {
    const result = compareBusinessName(
      "JUAL PISANG (MARYATI)",
      "Lapak Pisang Maryati",
    );

    expect(result.status).toBe("MATCH");
  });

  it("mengenali tambahan deskripsi layanan", () => {
    const result = compareBusinessName(
      "ALBAR CS STUDIO (MUKSIN)",
      "ALBAR CS STUDIO MELAYANI SERVICE LAPTOP DAN HP",
    );

    expect(result.status).toBe("MATCH");
  });

  it("mengenali tambahan deskripsi produk", () => {
    const result = compareBusinessName(
      "HOME INDUSTRI NIPAH",
      "Home industri makanan Nipah",
    );

    expect(result.status).toBe("MATCH");
  });

  it("mendeteksi typo pada kata", () => {
    const result = compareBusinessName(
      "JASA SERVICE LAPTOP",
      "JASA SERVIS LEPTOP",
    );

    expect(result.status).toBe("MATCH");
  });

  it("meminta pemeriksaan untuk nama yang masih ambigu", () => {
    const result = compareBusinessName(
      "ANYAMAN TIKAR BUK WAQIAH",
      "anyaman tikar b.an",
    );

    expect(result.status).toBe("REVIEW");
  });

  it("tidak mencocokkan jenis usaha yang berbeda", () => {
    const result = compareBusinessName(
      "TOKO SEMBAKO",
      "BENGKEL MOTOR",
    );

    expect(result.status).toBe("NO_MATCH");
  });

  it("meminta pemeriksaan jika salah satu nama kosong", () => {
    const result = compareBusinessName("", "Toko sembako");

    expect(result.status).toBe("REVIEW");
  });
});


describe("Pengujian data SBR", () => {
  const testCases = [
    {
      source: "ANYAMAN TIKAR BUK WAQIAH",
      candidate: "anyaman tikar b.an",
      expected: "REVIEW",
    },
    {
      source: "JUAL PISANG (MARYATI)",
      candidate: "Lapak Pisang Maryati",
      expected: "MATCH",
    },
    {
      source: "HOME INDUSTRI NIPAH",
      candidate: "Home industri makanan Nipah",
      expected: "MATCH",
    },
    {
      source: "INDUSTRI GENTENG (MOH SUHRI)",
      candidate: "Industri genteng",
      expected: "MATCH",
    },
    {
      source: "MADRASAH MADINATUL ULUM PUTRA",
      candidate: "Madrasah Diniyah Madinatul Ulum",
      expected: "REVIEW",
    },
    {
      source: "TOKO SEMBAKO (MANIRAH)",
      candidate: "toko sembako",
      expected: "MATCH",
    },
    {
      source: "ALBAR CS STUDIO (MUKSIN)",
      candidate:
        "ALBAR CS STUDIO.MELAYANI SERVICES LEPTOP DAN HP",
      expected: "MATCH",
    },
  ] as const;

  it.each(testCases)(
    "menguji $source dengan $candidate",
    ({ source, candidate, expected }) => {
      const result = compareBusinessName(source, candidate);

      expect(result.status).toBe(expected);
    },
  );

  it("mencocokkan jenis usaha jika nama pemilik sumber tidak ada di kandidat", () => {
    const result = compareBusinessName(
      "Usaha Sembako Gilang",
      "Toko Sembako",
    );

    expect(result.status).toBe("MATCH");
  });

  it("mencocokkan jika nama pemilik sumber dan kandidat sama", () => {
    const result = compareBusinessName(
      "Usaha Sembako Gilang",
      "Toko Sembako Gilang",
    );

    expect(result.status).toBe("MATCH");
  });

  it("tidak mencocokkan jika nama pemilik kandidat berbeda", () => {
    const result = compareBusinessName(
      "Usaha Sembako Gilang",
      "Toko Sembako Yuliawati",
    );

    expect(result.status).toBe("NO_MATCH");
  });

  it("tidak mencocokkan jika hanya kandidat yang mencantumkan nama pemilik", () => {
    const result = compareBusinessName(
      "Usaha Sembako",
      "Toko Sembako Yuliawati",
    );

    expect(result.status).toBe("NO_MATCH");
  });

  it.each([
    ["PERAJANGAN TEMBAKAU", "Rajang tembakau"],
    ["PERAJANGAN TEMBAKAU", "Merajang tembakau"],
    ["MERAjANG TEMBAKAU", "Perajangan tembakau"],
  ])(
    "mengenali variasi istilah aktivitas usaha: %s dengan %s",
    (source, candidate) => {
      const result = compareBusinessName(source, candidate);

      expect(result.status).toBe("MATCH");
      expect(result.score).toBe(100);
    },
  );

  it.each([
    ["WARUNG SATE (SALIMAH)", "warung lalapan", "NO_MATCH"],
    ["WARUNG SATE (SALIMAH)", "warung makan", "NO_MATCH"],
  ])(
    "tidak menganggap jenis makanan sebagai nama pemilik: %s dengan %s",
    (source, candidate, expected) => {
      const result = compareBusinessName(source, candidate);

      expect(result.status).toBe(expected);
    },
  );
});

describe("Pencocokan aktivitas usaha", () => {
  it.each([
    ["UTP TANAMAN TEMBAKAU (AHMAD)", "Tanaman tembakau", "MATCH"],
    ["UTP TANAMAN TEMBAKAU (AHMAD)", "Perkebunan tembakau", "MATCH"],
    ["UTP TANAMAN TEMBAKAU (AHMAD)", "Budidaya tembakau", "MATCH"],
    ["UTP TANAMAN TEMBAKAU (AHMAD)", "Rajang tembakau", "NO_MATCH"],
    ["UTP TANAMAN TEMBAKAU (AHMAD)", "Perajangan tembakau", "NO_MATCH"],
    ["PERAJANGAN TEMBAKAU", "Rajang tembakau", "MATCH"],
    ["PERAJANGAN TEMBAKAU", "Merajang tembakau", "MATCH"],
  ] as const)(
    "%s dibandingkan dengan %s",
    (source, candidate, expected) => {
      const result = compareBusinessName(source, candidate);
      expect(result.status).toBe(expected);
    },
  );
});
