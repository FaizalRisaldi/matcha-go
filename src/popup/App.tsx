
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  CircleX,
  Database,
  LoaderCircle,
  Play,
  Square,
  History,
  Trash2,
  Clock3,
  ChevronDown,
  ChevronUp,
  Zap,
  Settings2,
  ArrowUpRight,
  Radio,
  WifiOff,
  Wifi,
} from "lucide-react";

import type {
  ContentResponse,
  ExtensionMessage,
  MatchingProgress,
  ProgressUpdateMessage,
} from "../shared/messages.js";

import type {
  MatchStatus,
  MatchingResult,
  MatchingMode,
} from "../shared/types.js";

import type {
  HistoryRecord,
  HistoryAction,
} from "../shared/history.js";

import {
  getHistory,
  clearHistory,
} from "../shared/history.js";

import type { AutomationState } from "../shared/automation-state.js";
import { getAutomationState } from "../shared/automation-state.js";

import {
  getAutomationConfig,
  saveAutomationConfig,
} from "../shared/automation-config.js";

import type { AutomationConfig } from "../shared/automation-config.js";

type LoadingAction = "PING" | "READ" | "TOGGLE" | null;

type MatchingData = NonNullable<ContentResponse["data"]>;

// Mengirim pesan ke content script pada tab aktif.
async function sendToActiveTab(
  message: ExtensionMessage,
): Promise<ContentResponse> {
  const tabs = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  const activeTab = tabs[0];

  if (!activeTab?.id) {
    throw new Error("Tab aktif tidak ditemukan.");
  }

  return chrome.tabs.sendMessage(
    activeTab.id,
    message,
  ) as Promise<ContentResponse>;
}

type DetectedMatchingMode = MatchingMode | "UNSUPPORTED";

async function getActiveMatchingMode(): Promise<DetectedMatchingMode> {
  const tabs = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  const activeTab = tabs[0];

  if (!activeTab?.url) {
    return "UNSUPPORTED";
  }

  try {
    const pathname = new URL(activeTab.url).pathname;

    if (/\/matching\/kegiatan\/36(?:\/|$)/.test(pathname)) {
      return "NEW_MATCHING";
    }

    if (/\/matching\/kegiatan\/35(?:\/|$)/.test(pathname)) {
      return "FALSE_MATCH";
    }

    return "UNSUPPORTED";
  } catch {
    return "UNSUPPORTED";
  }
}

function getMatchingModeLabel(
  mode: DetectedMatchingMode | null,
): string {
  switch (mode) {
    case "NEW_MATCHING":
      return "Matching Data Baru";
    case "FALSE_MATCH":
      return "Pemeriksaan False Match";
    default:
      return "Halaman tidak didukung";
  }
}

function getStatusLabel(status: MatchStatus): string {
  switch (status) {
    case "MATCH":
      return "MATCH";
    case "REVIEW":
      return "REVIEW";
    case "NO_MATCH":
      return "NO MATCH";
  }
}

function getStatusClass(status: MatchStatus): string {
  switch (status) {
    case "MATCH":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200";
    case "REVIEW":
      return "bg-amber-50 text-amber-700 ring-1 ring-amber-200";
    case "NO_MATCH":
      return "bg-rose-50 text-rose-700 ring-1 ring-rose-200";
  }
}

function StatusBadge({ status }: { status: MatchStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ${getStatusClass(status)}`}
    >
      {getStatusLabel(status)}
    </span>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ElementType;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0078b8]">
          <Icon size={18} />
        </div>

        <div className="min-w-0">
          <h2 className="text-[13px] font-bold tracking-tight text-slate-900">
            {title}
          </h2>

          {description && (
            <p className="mt-0.5 text-[10px] text-slate-500">
              {description}
            </p>
          )}
        </div>
      </div>

      {action}
    </div>
  );
}

function InfoItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2.5">
      <p className="text-[10px] font-medium text-slate-400">
        {label}
      </p>

      <p className="mt-1 break-words text-xs font-semibold leading-relaxed text-slate-800">
        {value || "-"}
      </p>
    </div>
  );
}

// Ringkasan seluruh hasil matching.
function MatchingSummary({
  results,
}: {
  results: MatchingResult[];
}) {
  const matchCount = results.filter(
    (result) => result.status === "MATCH",
  ).length;

  const reviewCount = results.filter(
    (result) => result.status === "REVIEW",
  ).length;

  const noMatchCount = results.filter(
    (result) => result.status === "NO_MATCH",
  ).length;

  const summaryItems = [
    {
      label: "MATCH",
      count: matchCount,
      color: "text-emerald-700",
      background: "bg-emerald-50",
      indicator: "bg-emerald-500",
    },
    {
      label: "REVIEW",
      count: reviewCount,
      color: "text-amber-700",
      background: "bg-amber-50",
      indicator: "bg-amber-500",
    },
    {
      label: "NO MATCH",
      count: noMatchCount,
      color: "text-rose-700",
      background: "bg-rose-50",
      indicator: "bg-rose-500",
    },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div>
          <h3 className="text-xs font-bold text-slate-900">
            Ringkasan Hasil
          </h3>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Distribusi hasil pemeriksaan kandidat
          </p>
        </div>

        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
          {results.length} kandidat
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 p-3">
        {summaryItems.map((item) => (
          <div
            key={item.label}
            className={`rounded-xl ${item.background} px-2 py-3 text-center`}
          >
            <p className={`text-2xl font-extrabold ${item.color}`}>
              {item.count}
            </p>

            <div className="mt-1 flex items-center justify-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${item.indicator}`} />
              <span className={`text-[9px] font-bold tracking-wide ${item.color}`}>
                {item.label}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-100 px-4 py-3">
        {results.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            Tidak ada kandidat untuk diperiksa.
          </p>
        ) : matchCount > 0 ? (
          <p className="flex items-center gap-2 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 size={14} />
            {matchCount} kandidat memenuhi seluruh aturan matching.
          </p>
        ) : (
          <p className="flex items-center gap-2 text-[11px] font-medium text-slate-600">
            <CircleAlert size={14} />
            Belum ada kandidat yang memenuhi seluruh aturan matching.
          </p>
        )}
      </div>
    </section>
  );
}

// Menampilkan hasil pemeriksaan setiap aturan matching.
function RuleResult({ result }: { result: MatchingResult }) {
  return (
    <div className="space-y-3">
      {result.rules.map((rule) => (
        <div
          key={rule.rule}
          className="flex items-start justify-between gap-3"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-800">
              {rule.rule}
            </p>

            <div className="mt-1.5 space-y-1">
              <p className="break-words text-[10px] text-slate-500">
                <span className="font-semibold text-slate-400">Sumber:</span>{" "}
                {rule.sourceValue || "-"}
              </p>

              <p className="break-words text-[10px] text-slate-500">
                <span className="font-semibold text-slate-400">Kandidat:</span>{" "}
                {rule.candidateValue || "-"}
              </p>
            </div>

            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
              {rule.reason}
            </p>
          </div>

          <StatusBadge status={rule.status} />
        </div>
      ))}
    </div>
  );
}

// Detail pencocokan nama usaha.
function NameMatchDetailView({
  result,
}: {
  result: MatchingResult;
}) {
  const detail = result.nameMatch;

  return (
    <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold text-slate-800">
          Detail Pencocokan Nama
        </p>

        <span className="rounded-lg bg-white px-2 py-1 text-xs font-extrabold text-[#0078b8] shadow-sm">
          {detail.score}%
        </span>
      </div>

      <div className="mt-3 space-y-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            Alasan
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-700">
            {detail.reason}
          </p>
        </div>

        {detail.matchedWords.length > 0 && (
          <div>
            <p className="text-[10px] font-bold text-slate-500">
              Kata yang cocok
            </p>

            <div className="mt-1.5 flex flex-wrap gap-1">
              {detail.matchedWords.map((word, index) => (
                <span
                  key={`${word}-${index}`}
                  className="rounded-md bg-emerald-100 px-2 py-1 text-[10px] font-medium text-emerald-700"
                >
                  {word}
                </span>
              ))}
            </div>
          </div>
        )}

        {detail.unmatchedSourceWords.length > 0 && (
          <div>
            <p className="text-[10px] font-bold text-slate-500">
              Kata sumber yang belum cocok
            </p>

            <div className="mt-1.5 flex flex-wrap gap-1">
              {detail.unmatchedSourceWords.map((word, index) => (
                <span
                  key={`${word}-${index}`}
                  className="rounded-md bg-rose-100 px-2 py-1 text-[10px] font-medium text-rose-700"
                >
                  {word}
                </span>
              ))}
            </div>
          </div>
        )}

        {detail.unmatchedCandidateWords.length > 0 && (
          <div>
            <p className="text-[10px] font-bold text-slate-500">
              Kata tambahan pada kandidat
            </p>

            <div className="mt-1.5 flex flex-wrap gap-1">
              {detail.unmatchedCandidateWords.map((word, index) => (
                <span
                  key={`${word}-${index}`}
                  className="rounded-md bg-blue-100 px-2 py-1 text-[10px] font-medium text-blue-700"
                >
                  {word}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Kartu hasil pemeriksaan setiap kandidat.
function CandidateResultCard({
  result,
  // onExecute,
  // executing,
}: {
  result: MatchingResult;
  onExecute: (result: MatchingResult) => void;
  executing: boolean;
}) {
  const candidate = result.candidate;

  const resultStyle =
    result.status === "MATCH"
      ? {
          background: "bg-emerald-50",
          text: "text-emerald-700",
          border: "border-emerald-100",
          icon: CheckCircle2,
          title: "Semua aturan terpenuhi",
          description: "Kandidat memenuhi seluruh kriteria matching.",
          button: "bg-emerald-600 hover:bg-emerald-700",
        }
      : result.status === "REVIEW"
        ? {
            background: "bg-amber-50",
            text: "text-amber-700",
            border: "border-amber-100",
            icon: CircleAlert,
            title: "Perlu pemeriksaan lebih lanjut",
            description: "Terdapat data yang belum dapat dipastikan.",
            button: "bg-amber-500 hover:bg-amber-600",
          }
        : {
            background: "bg-rose-50",
            text: "text-rose-700",
            border: "border-rose-100",
            icon: CircleX,
            title: "Terdapat aturan yang tidak cocok",
            description: "Satu atau lebih aturan matching tidak terpenuhi.",
            button: "bg-rose-600 hover:bg-rose-700",
          };

  const ResultIcon = resultStyle.icon;

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Kandidat {candidate.nomor}
            </p>

            <h3 className="mt-1 break-words text-sm font-extrabold leading-snug text-slate-900">
              {candidate.namaUsaha}
            </h3>

            <p className="mt-1 text-[10px] text-slate-400">
              IDSBR: {candidate.idSbr || "-"}
            </p>
          </div>

          <StatusBadge status={result.status} />
        </div>

        <div className="mt-3 flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
              candidate.status.toUpperCase() === "AKTIF"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                candidate.status.toUpperCase() === "AKTIF"
                  ? "bg-emerald-500"
                  : "bg-slate-400"
              }`}
            />
            {candidate.status || "Status tidak diketahui"}
          </span>
        </div>
      </div>

      <div className="p-4">
        <div className={`rounded-xl border ${resultStyle.border} ${resultStyle.background} p-3`}>
          <div className="flex items-start gap-2.5">
            <ResultIcon
              size={17}
              className={`mt-0.5 shrink-0 ${resultStyle.text}`}
            />

            <div>
              <p className={`text-[11px] font-bold ${resultStyle.text}`}>
                {resultStyle.title}
              </p>

              <p className="mt-1 text-[10px] leading-relaxed text-slate-600">
                {resultStyle.description}
              </p>
            </div>
          </div>
        </div>

        <div className="my-4 flex items-center gap-2">
          <span className="h-px flex-1 bg-slate-100" />
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
            Rincian pemeriksaan
          </span>
          <span className="h-px flex-1 bg-slate-100" />
        </div>

        <RuleResult result={result} />

        <NameMatchDetailView result={result} />

        {/* <button
          type="button"
          onClick={() => onExecute(result)}
          disabled={executing}
          className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-white shadow-sm transition-all hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 ${resultStyle.button}`}
        >
          {executing ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : (
            <PlayCircle size={15} />
          )}

          {executing
            ? "Sedang Memproses..."
            : result.status === "MATCH"
              ? "Jalankan True Match"
              : result.status === "NO_MATCH"
                ? "Jalankan False Match"
                : "Lewati Kandidat (Skip)"}
        </button> */}
      </div>
    </article>
  );
}

function HistoryPanel({
  records,
  onClear,
}: {
  records: HistoryRecord[];
  onClear: () => void;
}) {
  const [filter, setFilter] = useState("ALL");

  const filteredRecords = records.filter((record) => {
    return filter === "ALL" || record.status === filter;
  });

  const actionLabel: Record<HistoryAction, string> = {
    MATCH: "Match",
    UNMATCH: "Unmatch",
    IGNORE: "Ignore",
    SKIP: "Skip",
    TRUE_MATCH: "True Match",
    FALSE_MATCH: "False Match",
  };

  const statusClass: Record<string, string> = {
    PENDING: "bg-slate-100 text-slate-700",
    CONFIRMING: "bg-blue-100 text-blue-700",
    CONFIRMED: "bg-amber-100 text-amber-700",
    SUCCESS: "bg-emerald-100 text-emerald-700",
    FAILED: "bg-rose-100 text-rose-700",
  };

  const ruleStatusClass: Record<string, string> = {
    MATCH: "bg-emerald-100 text-emerald-700",
    NO_MATCH: "bg-rose-100 text-rose-700",
    REVIEW: "bg-amber-100 text-amber-700",
  };

  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="p-4">
        <SectionHeading
          icon={History}
          title="Riwayat Penggunaan"
          description="Aktivitas otomasi yang telah dijalankan"
          action={
            <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10px] font-bold text-slate-600">
              {records.length} aktivitas
            </span>
          }
        />

        <div className="flex gap-2">
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-medium text-slate-700 outline-none transition focus:border-[#0078b8] focus:bg-white"
          >
            <option value="ALL">Semua status</option>
            <option value="SUCCESS">Berhasil</option>
            <option value="CONFIRMED">Dikonfirmasi</option>
            <option value="CONFIRMING">Memproses</option>
            <option value="FAILED">Gagal</option>
            <option value="PENDING">Menunggu</option>
          </select>

          <button
            type="button"
            onClick={onClear}
            disabled={records.length === 0}
            title="Hapus semua riwayat"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-100 bg-rose-50 text-rose-600 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="max-h-72 space-y-2 overflow-y-auto border-t border-slate-100 bg-slate-50/60 p-3">
        {filteredRecords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white py-8 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Clock3 size={19} />
            </div>

            <p className="mt-2 text-xs font-semibold text-slate-600">
              Belum ada riwayat penggunaan
            </p>

            <p className="mt-1 text-[10px] text-slate-400">
              Aktivitas otomasi akan muncul di sini.
            </p>
          </div>
        ) : (
          filteredRecords.map((record) => {
            const isExpanded = expandedRecordId === record.id;

            return (
              <div
                key={record.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedRecordId(isExpanded ? null : record.id)
                  }
                  className="flex w-full items-center justify-between gap-2 p-3 text-left transition hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[11px] font-bold text-slate-800">
                      {record.sourceName}
                    </p>

                    <p className="mt-1 break-words text-[10px] text-slate-500">
                      {actionLabel[record.action]} · {record.candidateName}
                    </p>

                    <p className="mt-1.5 text-[9px] text-slate-400">
                      {new Date(record.timestamp).toLocaleString("id-ID")}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-1 text-[9px] font-bold ${
                        statusClass[record.status] ??
                        "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {record.status}
                    </span>

                    {isExpanded ? (
                      <ChevronUp size={14} className="text-slate-400" />
                    ) : (
                      <ChevronDown size={14} className="text-slate-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-white p-2">
                        <p className="text-[9px] font-medium text-slate-400">
                          ID Sumber
                        </p>
                        <p className="mt-1 break-all text-[10px] font-semibold text-slate-700">
                          {record.sourceId}
                        </p>
                      </div>

                      <div className="rounded-lg bg-white p-2">
                        <p className="text-[9px] font-medium text-slate-400">
                          ID SBR
                        </p>
                        <p className="mt-1 break-all text-[10px] font-semibold text-slate-700">
                          {record.candidateId}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-[10px] leading-relaxed text-slate-600">
                      {record.message}
                    </p>

                    {record.rules && record.rules.length > 0 ? (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                        <p className="mb-3 text-[10px] font-bold text-slate-800">
                          Alasan Keputusan
                        </p>

                        <div className="space-y-3">
                          {record.rules.map((rule, index) => (
                            <div
                              key={`${record.id}-${index}`}
                              className="border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[10px] font-bold text-slate-700">
                                  {rule.rule}
                                </p>

                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                    ruleStatusClass[rule.status] ??
                                    "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {rule.status}
                                </span>
                              </div>

                              <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
                                {rule.reason}
                              </p>

                              <div className="mt-2 space-y-1">
                                <p className="break-words text-[9px] text-slate-400">
                                  Sumber: {rule.sourceValue || "-"}
                                </p>

                                <p className="break-words text-[9px] text-slate-400">
                                  Kandidat: {rule.candidateValue || "-"}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-[10px] italic text-slate-400">
                        Rincian alasan tidak tersedia untuk riwayat ini.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function AutomationProgress({
  state,
}: {
  state: AutomationState | null;
}) {
  if (!state) return null;

  const statusText = !state.isRunning
    ? "Tidak aktif"
    : state.waitingForNextSource
      ? "Menunggu usaha berikutnya"
      : "Memproses usaha";

  const statusClass = !state.isRunning
    ? "bg-slate-100 text-slate-600"
    : state.waitingForNextSource
      ? "bg-amber-50 text-amber-700"
      : "bg-emerald-50 text-emerald-700";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <SectionHeading
        icon={Activity}
        title="Progres Otomasi"
        description="Status aktivitas otomatis saat ini"
        action={
          <span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${statusClass}`}>
            {statusText}
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="flex items-center gap-1.5 text-slate-400">
            <CheckCircle2 size={12} />
            <p className="text-[9px] font-semibold">Usaha selesai diproses</p>
          </div>

          <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
            {state.processedCount}
          </p>
        </div>

        <div className="rounded-xl bg-slate-50 p-3">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Database size={12} />
            <p className="text-[9px] font-semibold">ID usaha saat ini</p>
          </div>

          <p className="mt-2 break-all text-sm font-bold text-slate-900">
            {state.currentSourceId || "-"}
          </p>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-blue-500">
          Aktivitas terakhir
        </p>

        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700">
          {state.lastMessage}
        </p>
      </div>

      {state.startedAt && (
        <p className="mt-3 flex items-center gap-1.5 text-[9px] text-slate-400">
          <Clock3 size={11} />
          Dimulai: {new Date(state.startedAt).toLocaleString("id-ID")}
        </p>
      )}
    </section>
  );
}

function App() {
  const [connected, setConnected] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<MatchingProgress | null>(null);

  const [loading, setLoading] = useState<LoadingAction>(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [matchingData, setMatchingData] = useState<MatchingData | null>(null);

  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
  const [executingCandidate, setExecutingCandidate] = useState<string | null>(null);
  const [automationState, setAutomationState] = useState<AutomationState | null>(null);

  const [automationConfig, setAutomationConfig] = useState<AutomationConfig | null>(null);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [configMessage, setConfigMessage] = useState("");

  const [matchingMode, setMatchingMode] =
    useState<DetectedMatchingMode | null>(null);

  const isSupportedMode =
    matchingMode === "NEW_MATCHING" ||
    matchingMode === "FALSE_MATCH";

  // Deteksi mode berdasarkan URL halaman MATCHA PRO yang sedang aktif.
  useEffect(() => {
    let cancelled = false;

    const detectMode = async () => {
      const mode = await getActiveMatchingMode();

      if (!cancelled) {
        setMatchingMode(mode);
      }
    };

    void detectMode();

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshAutomationConfig = useCallback(async () => {
    if (!matchingMode || matchingMode === "UNSUPPORTED") {
      setAutomationConfig(null);
      return;
    }

    try {
      const config = await getAutomationConfig(matchingMode);
      setAutomationConfig(config);
    } catch (error) {
      console.error("Gagal membaca konfigurasi otomasi:", error);
    }
  }, [matchingMode]);

  const handleSaveAutomationConfig = async () => {
    if (
      !automationConfig ||
      !matchingMode ||
      matchingMode === "UNSUPPORTED"
    ) return;

    setIsSavingConfig(true);
    setConfigMessage("");

    try {
      await saveAutomationConfig(automationConfig, matchingMode);
      setConfigMessage("Pengaturan berhasil disimpan.");
    } catch (error) {
      console.error("Gagal menyimpan konfigurasi:", error);
      setConfigMessage("Gagal menyimpan pengaturan.");
    } finally {
      setIsSavingConfig(false);
    }
  };

  useEffect(() => {
    if (!isSupportedMode || !matchingMode) return;

    void refreshAutomationConfig();

    const configStorageKey =
      matchingMode === "NEW_MATCHING"
        ? "webflow_automation_config"
        : "matcha_go_false_match_config";

    const handleConfigChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName === "local" && changes[configStorageKey]) {
        void refreshAutomationConfig();
      }
    };

    chrome.storage.onChanged.addListener(handleConfigChange);

    return () => {
      chrome.storage.onChanged.removeListener(handleConfigChange);
    };
  }, [matchingMode, isSupportedMode, refreshAutomationConfig]);

  const refreshHistory = useCallback(async () => {
    if (!matchingMode || matchingMode === "UNSUPPORTED") {
      setHistoryRecords([]);
      return;
    }

    try {
      const records = await getHistory(matchingMode);
      setHistoryRecords(records);
    } catch (error) {
      console.error("Gagal membaca riwayat:", error);
    }
  }, [matchingMode]);

  const refreshAutomationState = useCallback(async () => {
    if (!matchingMode || matchingMode === "UNSUPPORTED") {
      setAutomationState(null);
      setIsRunning(false);
      return;
    }

    try {
      const state = await getAutomationState(matchingMode);
      setAutomationState(state);
      setIsRunning(state.isRunning);
    } catch (error) {
      console.error("Gagal membaca status otomasi:", error);
    }
  }, [matchingMode]);

  useEffect(() => {
    if (!isSupportedMode || !matchingMode) {
      setHistoryRecords([]);
      setAutomationState(null);
      setIsRunning(false);
      return;
    }

    void refreshHistory();
    void refreshAutomationState();

    const storageKeys =
      matchingMode === "NEW_MATCHING"
        ? {
            history: "webflow_history",
            state: "webflow_automation_state",
          }
        : {
            history: "matcha_go_false_match_history",
            state: "matcha_go_false_match_state",
          };

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== "local") return;

      if (changes[storageKeys.history]) {
        void refreshHistory();
      }

      if (changes[storageKeys.state]) {
        void refreshAutomationState();
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);

    return () => {
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, [
    matchingMode,
    isSupportedMode,
    refreshHistory,
    refreshAutomationState,
  ]);

  const refreshConnection = useCallback(async () => {
    setLoading("PING");
    setError("");

    try {
      const response = await sendToActiveTab({
        type: "PING",
      });

      setConnected(
        response.success && response.connected === true,
      );

      setIsRunning(response.isRunning ?? false);
      setProgress(response.progress ?? null);

      if (!response.success) {
        setError(
          response.message || "Gagal memeriksa koneksi.",
        );
      }
    } catch {
      setConnected(false);
      setIsRunning(false);
      setProgress(null);

      setError(
        "Tidak dapat terhubung. Pastikan halaman MATCHA PRO sudah terbuka dan dimuat ulang.",
      );
    } finally {
      setLoading(null);
    }
  }, []);

  useEffect(() => {
    if (matchingMode === null) return;

    if (matchingMode === "UNSUPPORTED") {
      setConnected(false);
      setIsRunning(false);
      setProgress(null);
      setMatchingData(null);
      setAutomationConfig(null);
      setError(
        "Buka halaman Matching Data Baru atau Pemeriksaan False Match untuk menggunakan Matcha Go.",
      );
      return;
    }

    setError("");
    setMatchingData(null);
    void refreshConnection();
  }, [matchingMode, refreshConnection]);

  useEffect(() => {
    const handleProgressUpdate = (message: unknown) => {
      const update = message as ProgressUpdateMessage;

      if (
        update?.type === "MATCHING_PROGRESS_UPDATED" &&
        update.progress
      ) {
        setProgress(update.progress);
      }
    };

    chrome.runtime.onMessage.addListener(handleProgressUpdate);

    return () => {
      chrome.runtime.onMessage.removeListener(handleProgressUpdate);
    };
  }, []);

  const handleReadData = async () => {
    if (!isSupportedMode) {
      setError("Halaman MATCHA PRO ini tidak didukung.");
      return;
    }

    setLoading("READ");
    setError("");
    setMessage("");

    try {
      const response = await sendToActiveTab({
        type: "READ_MATCHING_DATA",
      });

      setConnected(response.connected ?? true);

      if (!response.success || !response.data) {
        setMatchingData(null);
        setError(
          response.message || "Gagal membaca data.",
        );
        return;
      }

      setMatchingData(response.data);
      setIsRunning(response.isRunning ?? false);
      setMessage(
        response.message || "Data berhasil dibaca.",
      );
    } catch {
      setConnected(false);

      setError(
        "Gagal membaca data. Periksa halaman MATCHA PRO.",
      );
    } finally {
      setLoading(null);
    }
  };

  const handleToggleAutomation = async () => {
    if (!isSupportedMode) {
      setError("Otomasi hanya tersedia pada halaman matching yang didukung.");
      return;
    }

    setLoading("TOGGLE");
    setError("");
    setMessage("");

    try {
      const response = await sendToActiveTab({
        type: isRunning
          ? "STOP_AUTOMATION"
          : "START_AUTOMATION",
      });

      if (!response.success) {
        setError(
          response.message || "Perintah gagal dijalankan.",
        );
        return;
      }

      setConnected(response.connected ?? true);
      setIsRunning(response.isRunning ?? false);

      setMessage(
        response.message || "Status otomasi diperbarui.",
      );

      await refreshAutomationState();
    } catch {
      setConnected(false);
      setError(
        "Gagal mengirim perintah ke MATCHA PRO.",
      );
    } finally {
      setLoading(null);
    }
  };

  const handleExecuteAction = async (
    result: MatchingResult,
  ) => {
    if (!isSupportedMode || !matchingData || executingCandidate) return;

    const candidateId = result.candidate.idSbr;

    if (!candidateId) {
      setError("ID SBR kandidat tidak tersedia.");
      return;
    }

    setExecutingCandidate(candidateId);
    setError("");
    setMessage("");

    try {
      const response = await sendToActiveTab({
        type: "EXECUTE_MATCH_ACTION",
        sourceId: matchingData.source.id,
        sourceName: matchingData.source.namaUsaha,
        candidateId,
        candidateName: result.candidate.namaUsaha,
        matchStatus: result.status,
      });

      if (!response.success) {
        setError(
          response.message || "Tindakan gagal dijalankan.",
        );
      } else {
        setMessage(
          response.message || "Tindakan berhasil dikirim.",
        );
      }

      await refreshHistory();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Gagal menjalankan tindakan.",
      );
    } finally {
      setExecutingCandidate(null);
    }
  };

  const handleClearHistory = async () => {
    if (!matchingMode || matchingMode === "UNSUPPORTED") return;
    if (historyRecords.length === 0) return;

    const confirmed = window.confirm(
      "Apakah kamu yakin ingin menghapus seluruh riwayat penggunaan?",
    );

    if (!confirmed) return;

    await clearHistory(matchingMode);
    await refreshHistory();
  };

  const isBusy = loading !== null;

  // const progressPercentage = progress
  //   ? Math.min(100, Math.max(0, progress.percentage))
  //   : 0;

  const settingsItems = [
    {
      key: "beforeActionMs",
      label: "Sebelum tindakan",
      description: "Jeda sebelum tombol tindakan ditekan.",
    },
    {
      key: "afterConfirmMs",
      label: "Setelah konfirmasi",
      description: "Jeda setelah tombol konfirmasi ditekan.",
    },
    {
      key: "modalTimeoutMs",
      label: "Timeout modal",
      description: "Batas waktu menunggu modal muncul.",
    },
    {
      key: "betweenSourcesMs",
      label: "Antarusaha",
      description: "Jeda sebelum usaha berikutnya diproses.",
    },
  ] as const;

  return (
    <main className="w-[420px] max-h-[600px] overflow-y-auto bg-[#f3f6fb] text-slate-900">
      {/* HEADER */}
      <header className="relative overflow-visible rounded-b-[28px] bg-gradient-to-br from-[#003b73] via-[#005b96] to-[#0078b8] px-5 pt-6 pb-6 text-white shadow-lg">
        {/* Identitas ekstensi */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/icons/icon-white.png"
              alt="Matcha Go"
              className="h-22 w-22 shrink-0 object-contain"
            />

            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight">
                Matcha Go
              </h1>
              <p className="text-xs text-blue-100/80">
                MATCHA PRO Assistant
              </p>
              <span
                className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                  isSupportedMode
                    ? "border border-emerald-300/20 bg-emerald-400/15 text-emerald-100"
                    : "border border-amber-300/20 bg-amber-400/15 text-amber-100"
                }`}
              >
                {matchingMode === null
                  ? "Mendeteksi halaman..."
                  : getMatchingModeLabel(matchingMode)}
              </span>
            </div>
          </div>

          {/* Status koneksi */}
          <div
            title={
              connected
                ? "Terhubung ke halaman MATCHA PRO"
                : "Belum terhubung ke halaman MATCHA PRO"
            }
            aria-label={
              connected
                ? "Terhubung ke MATCHA PRO"
                : "Belum terhubung ke MATCHA PRO"
            }
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
              connected
                ? "border-emerald-300/30 bg-emerald-400/15 text-emerald-300"
                : "border-red-300/30 bg-red-400/15 text-red-300"
            }`}
          >
            {connected ? (
              <Wifi size={18} />
            ) : (
              <WifiOff size={18} />
            )}
          </div>
        </div>

        {/* Progress Matching di dalam header */}
        <div className="mt-6 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white">
                Progress Matching
              </p>
              <p className="mt-0.5 text-xs text-blue-100/80">
                Pencapaian data yang berhasil di-match
              </p>
            </div>

            <p className="shrink-0 text-sm font-bold text-white">
              {progress?.matched ?? 0}
              <span className="font-medium text-blue-100/70">
                {" "}/ {progress?.target ?? 0}
              </span>
            </p>
          </div>

          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-white transition-all duration-500"
              style={{
                width: `${Math.min(progress?.percentage ?? 0, 100)}%`,
              }}
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-xs text-blue-100/90">
              {progress?.matched ?? 0} data berhasil di-match
            </span>

            <span className="text-base font-bold text-white">
              {(progress?.percentage ?? 0).toFixed(2)}%
            </span>
          </div>
        </div>
      </header>

      <div className="space-y-3.5 p-4">
        {/* MATCHING PROGRESS */}
        {/* <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between px-4 pb-3 pt-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-[#0078b8]">
                <Gauge size={17} />
              </div>

              <div>
                <h2 className="text-xs font-bold text-slate-900">
                  Progress Matching
                </h2>
                <p className="mt-0.5 text-[9px] text-slate-400">
                  Pencapaian data yang berhasil di-match
                </p>
              </div>
            </div>

            {progress && (
              <span className="text-xs font-extrabold text-[#0078b8]">
                {progress.matched}
                <span className="font-medium text-slate-400">
                  {" "}/ {progress.target}
                </span>
              </span>
            )}
          </div>

          {progress ? (
            <div className="px-4 pb-4">
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0078b8] to-[#38a5e0] transition-all duration-500"
                  style={{
                    width: `${progressPercentage}%`,
                  }}
                />
              </div>

              <div className="mt-2.5 flex items-center justify-between">
                <p className="text-[10px] font-medium text-slate-400">
                  {progress.matched} data berhasil di-match
                </p>

                <p className="text-sm font-extrabold text-[#0078b8]">
                  {progress.percentage.toFixed(2)}%
                </p>
              </div>
            </div>
          ) : (
            <div className="mx-4 mb-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center">
              <Gauge size={19} className="mx-auto text-slate-300" />
              <p className="mt-2 text-[10px] text-slate-500">
                Progress belum tersedia.
              </p>
              <p className="mt-0.5 text-[9px] text-slate-400">
                Pastikan halaman MATCHA PRO sudah terbuka.
              </p>
            </div>
          )}
        </section> */}

        {/* AUTOMATION CONTROL */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between px-4 pb-3 pt-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-[#0078b8]">
                <Zap size={17} />
              </div>

              <div>
                <h2 className="text-xs font-bold text-slate-900">
                  Kontrol Otomasi
                </h2>
                <p className="mt-0.5 text-[9px] text-slate-400">
                  Kendalikan proses matching otomatis
                </p>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9px] font-bold ${
                isRunning
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isRunning ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              {isRunning ? "AKTIF" : "NONAKTIF"}
            </span>
          </div>

          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={() => void handleToggleAutomation()}
              disabled={!isSupportedMode || !connected || isBusy}
              className={`group flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3.5 text-xs font-bold text-white shadow-sm transition-all hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40 ${
                isRunning
                  ? "bg-gradient-to-r from-rose-600 to-red-500 hover:from-rose-700 hover:to-red-600"
                  : "bg-gradient-to-r from-[#0069a6] to-[#0089c9] hover:from-[#005b91] hover:to-[#0078b8]"
              }`}
            >
              {loading === "TOGGLE" ? (
                <LoaderCircle size={17} className="animate-spin" />
              ) : isRunning ? (
                <Square size={15} fill="currentColor" />
              ) : (
                <Play size={17} fill="currentColor" />
              )}

              {loading === "TOGGLE"
                ? "Memproses..."
                : isRunning
                  ? "Berhenti Otomasi"
                  : "Mulai Otomasi"}
            </button>

            <button
              type="button"
              onClick={() => void handleReadData()}
              disabled={!isSupportedMode || !connected || isBusy}
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#0078b8] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading === "READ" ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : (
                <Database size={15} />
              )}

              Baca Data dan Periksa
              <ArrowUpRight size={13} className="ml-auto text-slate-400" />
            </button>

            <div className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 p-2.5">
              <CircleAlert size={13} className="mt-0.5 shrink-0 text-slate-400" />
              <p className="text-[9px] leading-relaxed text-slate-500">
                Otomasi membaca kandidat, menentukan tindakan, mengonfirmasi modal,
                lalu melanjutkan ke usaha berikutnya.
              </p>
            </div>
          </div>
        </section>

        {/* AUTOMATION SETTINGS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <SectionHeading
            icon={Settings2}
            title="Pengaturan Jeda"
            description="Atur durasi tunggu pada setiap tahapan"
          />

          {!isSupportedMode ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center">
              <CircleAlert size={18} className="mx-auto text-slate-400" />
              <p className="mt-2 text-[11px] font-semibold text-slate-600">
                Pengaturan tidak tersedia
              </p>
              <p className="mt-1 text-[9px] leading-relaxed text-slate-400">
                Buka halaman matching yang didukung untuk mengatur jeda otomasi.
              </p>
            </div>
          ) : automationConfig ? (
            <div className="space-y-2.5">
              {settingsItems.map((item, index) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white text-[9px] font-bold text-slate-400 shadow-sm">
                          {index + 1}
                        </span>

                        <p className="text-[11px] font-bold text-slate-800">
                          {item.label}
                        </p>
                      </div>

                      <p className="mt-1 pl-7 text-[9px] leading-relaxed text-slate-400">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={60000}
                        step={100}
                        value={automationConfig[item.key]}
                        onChange={(event) => {
                          const value = Number(event.target.value);

                          setAutomationConfig((current) =>
                            current
                              ? {
                                  ...current,
                                  [item.key]: Math.min(
                                    60000,
                                    Math.max(
                                      0,
                                      Number.isFinite(value) ? value : 0,
                                    ),
                                  ),
                                }
                              : current,
                          );

                          setConfigMessage("");
                        }}
                        className="w-[66px] rounded-lg border border-slate-200 bg-white px-2 py-2 text-right text-xs font-bold text-slate-800 outline-none transition focus:border-[#0078b8] focus:ring-2 focus:ring-blue-100"
                      />

                      <span className="text-[9px] font-semibold text-slate-400">
                        ms
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void handleSaveAutomationConfig()}
                  disabled={isSavingConfig}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#003b73] px-4 py-3 text-[11px] font-bold text-white transition hover:bg-[#004b8f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSavingConfig ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={14} />
                  )}

                  {isSavingConfig ? "Menyimpan..." : "Simpan Pengaturan"}
                </button>

                {configMessage && (
                  <p
                    className={`mt-2 text-center text-[10px] font-medium ${
                      configMessage.includes("berhasil")
                        ? "text-emerald-600"
                        : "text-rose-600"
                    }`}
                  >
                    {configMessage}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-slate-50 py-6 text-[10px] text-slate-500">
              <LoaderCircle size={14} className="animate-spin" />
              Memuat pengaturan...
            </div>
          )}
        </section>

        {/* AUTOMATION PROGRESS */}
        <AutomationProgress state={automationState} />

        {/* FEEDBACK */}
        {message && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-700">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <p className="leading-relaxed">{message}</p>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] text-rose-700">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            <p className="leading-relaxed">{error}</p>
          </div>
        )}

        {/* MATCHING RESULTS */}
        {matchingData && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Hasil Pemeriksaan
                </h2>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  Detail pencocokan data sumber dan kandidat
                </p>
              </div>

              <span className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[10px] font-bold text-[#0078b8]">
                {matchingData.results.length} Kandidat
              </span>
            </div>

            {/* SOURCE DATA */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <SectionHeading
                icon={Database}
                title="Data Sumber"
                description="Informasi usaha yang sedang diperiksa"
              />

              <div className="rounded-xl bg-gradient-to-r from-[#003b73] to-[#006ca8] p-3.5 text-white">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-blue-100/70">
                  Nama Usaha
                </p>

                <p className="mt-1.5 break-words text-sm font-bold leading-relaxed">
                  {matchingData.source.namaUsaha}
                </p>

                <p className="mt-2 text-[9px] text-blue-100/70">
                  ID Sumber: {matchingData.source.id}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <InfoItem
                  label="Provinsi"
                  value={matchingData.source.provinsi}
                />

                <InfoItem
                  label="Kabupaten"
                  value={matchingData.source.kabupaten}
                />

                <InfoItem
                  label="Kecamatan"
                  value={matchingData.source.kecamatan}
                />

                <InfoItem
                  label="Desa"
                  value={matchingData.source.desa}
                />
              </div>

              <div className="mt-2">
                <InfoItem
                  label="Alamat"
                  value={matchingData.source.alamat}
                />
              </div>
            </section>

            {/* MATCHING SUMMARY */}
            <MatchingSummary results={matchingData.results} />

            {/* CANDIDATE RESULTS */}
            {matchingData.results.length > 0 ? (
              matchingData.results.map((result) => (
                <CandidateResultCard
                  key={result.candidate.idSbr}
                  result={result}
                  onExecute={handleExecuteAction}
                  executing={
                    executingCandidate === result.candidate.idSbr
                  }
                />
              ))
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <Database size={21} />
                </div>

                <p className="mt-3 text-xs font-bold text-slate-700">
                  Tidak ada kandidat ditemukan
                </p>

                <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                  MATCHA PRO tidak menampilkan kandidat untuk data ini.
                </p>
              </div>
            )}
          </section>
        )}

        {/* AUTOMATION MODE */}
        <section className="overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-[#0078b8]">
              <Radio size={16} />
            </div>

            <div>
              <p className="text-[11px] font-bold text-blue-900">
                Mode Konfirmasi Otomatis
              </p>

              <p className="mt-0.5 text-[9px] text-blue-600">
                Validasi modal dan konfirmasi tindakan
              </p>
            </div>
          </div>

          <p className="mt-2.5 text-[10px] leading-relaxed text-blue-800/80">
            Ekstensi akan memvalidasi modal MATCHA PRO dan menekan tombol
            konfirmasi secara otomatis setelah tindakan dijalankan.
          </p>
        </section>

        {/* HISTORY */}
        <HistoryPanel
          records={historyRecords}
          onClear={() => void handleClearHistory()}
        />

        {/* FOOTER */}
        <footer className="pb-2 pt-2">
          <div className="flex items-center justify-center gap-2">
            <span className="h-px flex-1 bg-slate-200" />

            <div className="flex items-center gap-1.5 text-[9px] font-bold tracking-wider text-slate-400">
              MATCHA GO
              <span className="text-emerald-500">●</span>
            </div>

            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <p className="mt-2 text-center text-[9px] text-slate-400">
            MATCHA PRO Assistant · Version 1.0.0
          </p>
        </footer>
      </div>
    </main>
  );
}

export default App;
