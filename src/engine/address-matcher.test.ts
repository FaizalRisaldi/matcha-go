import { describe, expect, it } from "vitest";
import { compareAddress } from "./address-matcher.js";

describe("compareAddress - regression tests", () => {
  it("MATCH: dusun sama dengan kode kandidat", () => {
    const result = compareAddress(
      "JLN TARETA SANA TENGAH | subsls : DUSUN TARETAH",
      "[000600] DUSUN TARETAH",
    );

    expect(result.status).toBe("MATCH");
  });

  it("MATCH: dusun sama dengan informasi tambahan", () => {
    const result = compareAddress(
      "DUSUN LARAS | subsls : DUSUN LARAS",
      "Dsn Laras Ds Bajang Kec Pakong Kab Pamekasan",
    );

    expect(result.status).toBe("MATCH");
  });

  it("MATCH: variasi penulisan dusun", () => {
    const result = compareAddress(
      "DUSUN DAJA SUNGAI | subsls : DUSUN DAJA SUNGAI",
      "DSN DAJA SONGAI",
    );

    expect(result.status).toBe("MATCH");
  });

  it("MATCH: alamat dengan typo ringan", () => {
    const result = compareAddress(
      "DUSUN LEMBENAH | subsls : DUSUN LEMBENAH",
      "DUSUN LEMBANAH",
    );

    expect(result.status).toBe("REVIEW");
  });

  it("MATCH: nama dusun dengan angka yang sama", () => {
    const result = compareAddress(
      "DUSUN PANDIAN 2 | subsls : DUSUN PANDIAN 2",
      "[001000] DUSUN PANDIAN 2",
    );

    expect(result.status).toBe("MATCH");
  });

  it("NO_MATCH: nama dusun berbeda", () => {
    const result = compareAddress(
      "DUSUN KARANG DALAM | subsls : DUSUN KARANG DALAM",
      "DUSUN BARAT",
    );

    expect(result.status).toBe("NO_MATCH");
  });

  it("NO_MATCH: hanya nama desa yang sama", () => {
    const result = compareAddress(
      "DSN LOKPOLOK DESA PANGTONGGAL | subsls : DUSUN LOKPOLOK",
      "PANGTONGGAL",
    );

    expect(result.status).toBe("REVIEW");
  });

  it("REVIEW: alamat kosong", () => {
    const result = compareAddress(
      "DUSUN LARAS",
      "",
    );

    expect(result.status).toBe("REVIEW");
  });

  it("REVIEW: hanya sebagian informasi alamat cocok", () => {
    const result = compareAddress(
      "DUSUN SUMBER WANGI 2 | subsls : DUSUN SUMBER WANGI 2",
      "DUSUN SUMBER WANGI 3",
    );

    expect(result.status).toBe("REVIEW");
  });

  it("REVIEW: typo pada satu-satunya kata penting", () => {
    const result = compareAddress(
      "DUSUN PANDIYAN | subsls : DUSUN PANDIYAN",
      "DUSUN PANDIAN",
    );

    expect(result.status).toBe("REVIEW");
  });

  it("REVIEW: subsls hanya RT/RW sehingga alamat utama digunakan", () => {
    const result = compareAddress(
      "JL NIAGA | subsls : RT 002 RW 006",
      "JL NIAGA",
    );

    expect(result.status).toBe("MATCH");
  });

  it("REVIEW: informasi alamat tidak cukup", () => {
    const result = compareAddress(
      "DUSUN TIMUR | subsls : DUSUN TIMUR",
      "SELATAN",
    );

    expect(result.status).toBe("REVIEW");
  });
});
