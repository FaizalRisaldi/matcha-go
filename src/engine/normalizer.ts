
export function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("id-ID");
}

/**
 * Mengambil nama dusun dari format:
 * "JLN TARETA SANA TENGAH | subsls : DUSUN TARETAH"
 * "[000600] DUSUN TARETAH"
 */
export function extractDusun(address: string): string {
  const match = address.match(
    /DUSUN\s+(.+?)(?=\s*(?:\||,|;|$))/i,
  );

  return match?.[1]?.trim().replace(/\s+/g, " ") ?? "";
}

/**
 * Mengambil kode dari elemen tag wilayah.
 * Contoh: "35 · JAWA TIMUR" menjadi "35"
 */
export function extractRegionCode(value: string): string {
  const match = value.trim().match(/^(\d+)/);

  return match?.[1] ?? "";
}
