
import type { SourceData } from "../shared/types.js";

function getText(selector: string): string {
  const element = document.querySelector(selector);

  const value = element?.textContent?.trim() ?? "";

  console.log(
    `[WebFlow] ${selector}:`,
    value || "TIDAK DITEMUKAN",
  );

  return value;
}

/**
 * Mengambil kode wilayah dari badge sumber.
 * Hanya mengambil angka di awal teks.
 */
function getRegionCode(selector: string): string {
  const element = document.querySelector(selector);
  const tag = element?.querySelector(".mp-tag");
  const text = tag?.textContent?.trim() ?? "";

  const code = text.match(/^\s*(\d+)/)?.[1] ?? "";

  console.log(
    `[WebFlow] Kode wilayah ${selector}:`,
    code || "TIDAK DITEMUKAN",
  );

  return code;
}

export function readSourceData(): SourceData | null {
  console.log("[WebFlow] Mulai membaca data sumber");

  const idElement = document.querySelector<HTMLInputElement>(
    "#to_match_id",
  );

  const namaUsaha = getText("#to_match_nama_display");
  const alamat = getText("#to_match_alamat_display");

  console.log("[WebFlow] ID sumber:", idElement?.value);

  if (!idElement?.value || !namaUsaha) {
    console.error("[WebFlow] Data sumber tidak lengkap");
    return null;
  }

  const result: SourceData = {
    id: idElement.value,
    namaUsaha,
    alamat,
    provinsi: getRegionCode("#to_match_provinsi_display"),
    kabupaten: getRegionCode("#to_match_kabkota_display"),
    kecamatan: getRegionCode("#to_match_kecamatan_display"),
    desa: getRegionCode("#to_match_desa_display"),
  };

  console.log("[WebFlow] Hasil data sumber:", result);

  return result;
}
