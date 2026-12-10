import { useCallback, useEffect, useState } from "react";
import {
  Play,
  Square,
  Workflow,
  Globe,
  CheckCircle2,
  Settings2,
  Activity,
  RefreshCw,
} from "lucide-react";

import type {
  ContentResponse,
  ExtensionMessage,
  MatchingProgress,
  ProgressUpdateMessage,
} from "./shared/messages.js";


type ConnectionStatus = "checking" | "connected" | "disconnected";

function App() {
  const [connection, setConnection] =
    useState<ConnectionStatus>("checking");

  const [isRunning, setIsRunning] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [notification, setNotification] = useState("");

  const sendMessage = useCallback(
    async (message: ExtensionMessage): Promise<ContentResponse | null> => {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });

        if (!tab.id) {
          return null;
        }

        const response = await chrome.tabs.sendMessage(
          tab.id,
          message,
        ) as ContentResponse;

        return response;
      } catch {
        return null;
      }
    },
    [],
  );

  const checkConnection = useCallback(async () => {
    setConnection("checking");

    const response = await sendMessage({
      type: "PING",
    });

    if (response?.success && response.connected) {
      setConnection("connected");
      setIsRunning(response.isRunning ?? false);
      setProgress(response.progress ?? null);
    } else {
      setConnection("disconnected");
      setIsRunning(false);
      setProgress(null);
    }
  }, [sendMessage]);

  useEffect(() => {
    const handleProgressUpdate = (message: ProgressUpdateMessage) => {
      if (message.type === "MATCHING_PROGRESS_UPDATED") {
        setProgress(message.progress);
      }
    };

    chrome.runtime.onMessage.addListener(handleProgressUpdate);

    return () => {
      chrome.runtime.onMessage.removeListener(handleProgressUpdate);
    };
  }, []);

  useEffect(() => {
    void checkConnection();
  }, [checkConnection]);

  const handleStart = async () => {
    setIsLoading(true);
    setNotification("");

    const response = await sendMessage({
      type: "START_AUTOMATION",
    });

    if (response?.success) {
      setIsRunning(response.isRunning ?? false);
      setNotification(response.message ?? "Perintah berhasil dikirim.");
    } else {
      setConnection("disconnected");
      setNotification("Gagal mengirim perintah ke MATCHA PRO.");
    }

    setIsLoading(false);
  };

  const handleStop = async () => {
    setIsLoading(true);
    setNotification("");

    const response = await sendMessage({
      type: "STOP_AUTOMATION",
    });

    if (response?.success) {
      setIsRunning(response.isRunning ?? false);
      setNotification(response.message ?? "Perintah berhasil dikirim.");
    } else {
      setConnection("disconnected");
      setNotification("Gagal menghentikan otomasi.");
    }

    setIsLoading(false);
  };

  const handleReadData = async () => {
    setIsLoading(true);
    setNotification("");
    setMatchingData(null);

    const response = await sendMessage({
      type: "READ_MATCHING_DATA",
    });

    if (response?.success && response.data) {
      setMatchingData(response.data);
      setNotification("Data berhasil dibaca dari MATCHA PRO.");
    } else {
      console.error("Gagal membaca data:", response);

      setNotification(
        response?.message ??
          "Content script tidak merespons. Coba refresh halaman MATCHA PRO.",
      );
    }

    setIsLoading(false);
  };


  const isConnected = connection === "connected";


  const [matchingData, setMatchingData] =
    useState<NonNullable<ContentResponse["data"]> | null>(null);
  
  const [progress, setProgress] =
    useState<MatchingProgress | null>(null);


  return (
    <main className="w-[380px] min-h-[500px] bg-slate-50">
      {/* Header */}
      <header className="bg-slate-900 px-5 py-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
            <Workflow size={22} />
          </div>

          <div>
            <h1 className="text-lg font-bold">
              WebFlow Automation
            </h1>
            <p className="text-xs text-slate-400">
              MATCHA PRO Assistant
            </p>
          </div>
        </div>
      </header>

      <div className="space-y-4 p-5">
        {/* Connection Status */}
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">
              Status Koneksi
            </h2>

            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                connection === "connected"
                  ? "bg-green-100 text-green-700"
                  : connection === "checking"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-red-100 text-red-700"
              }`}
            >
              {connection === "connected"
                ? "Terhubung"
                : connection === "checking"
                  ? "Memeriksa..."
                  : "Belum terhubung"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Globe size={20} />
            </div>

            <div className="flex-1">
              <p className="text-sm font-medium text-slate-700">
                MATCHA PRO
              </p>
              <p className="text-xs text-slate-400">
                matchapro.web.bps.go.id
              </p>
            </div>

            <button
              onClick={() => void checkConnection()}
              disabled={connection === "checking"}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40"
              title="Periksa koneksi"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </section>

        {/* Matching Progress */}
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={17} className="text-[#0078b8]" />
              <h2 className="text-sm font-semibold text-slate-800">
                Progress Matching
              </h2>
            </div>

            {progress && (
              <span className="text-xs text-slate-500">
                {progress.matched} / {progress.target}
              </span>
            )}
          </div>

          {progress ? (
            <>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#0078b8] transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(0, progress.percentage),
                    )}%`,
                  }}
                />
              </div>

              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  Data berhasil di-match
                </p>

                <p className="text-sm font-bold text-[#0078b8]">
                  {progress.percentage.toFixed(2)}%
                </p>
              </div>
            </>
          ) : (
            <p className="py-3 text-center text-xs text-slate-400">
              Progress belum tersedia. Pastikan halaman MATCHA PRO terbuka.
            </p>
          )}
        </section>

        {/* Matching Rules */}
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center gap-2">
            <Settings2 size={17} className="text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-800">
              Aturan Matching
            </h2>
          </div>

          <div className="space-y-3">
            {[
              "Nama usaha",
              "Dusun",
              "Provinsi",
              "Desa",
            ].map((rule) => (
              <div
                key={rule}
                className="flex items-center justify-between"
              >
                <span className="text-sm text-slate-600">
                  {rule}
                </span>

                <CheckCircle2
                  size={16}
                  className="text-green-500"
                />
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg bg-blue-50 p-3">
            <p className="text-xs leading-relaxed text-blue-700">
              Semua aturan wajib cocok. Jika hanya terdapat satu
              kandidat dan seluruh aturan terpenuhi, sistem dapat
              melanjutkan proses True Match.
            </p>
          </div>
        </section>

        {/* Automation Control */}
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center gap-2">
            <Activity size={17} className="text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-800">
              Kontrol Otomasi
            </h2>
          </div>

          <div className="mb-4 rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">
              Status proses
            </p>

            <p className="mt-1 text-sm font-semibold text-slate-700">
              {isRunning ? "Sedang berjalan" : "Tidak berjalan"}
            </p>
          </div>

          <div className="flex gap-2">

            <button
              onClick={() => void handleReadData()}
              disabled={!isConnected || isLoading}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Activity size={16} />
              Baca dan Cocokkan Data
            </button>

            <button
              onClick={() => void handleStart()}
              disabled={!isConnected || isRunning || isLoading}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Play size={16} />
              Mulai
            </button>

            <button
              onClick={() => void handleStop()}
              disabled={!isConnected || !isRunning || isLoading}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Square size={15} />
              Berhenti
            </button>
          </div>

          {notification && (
            <p className="mt-3 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
              {notification}
            </p>
          )}
        </section>

        {matchingData && (
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                Hasil Pemeriksaan
              </h2>

              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                {matchingData.candidates.length} Kandidat
              </span>
            </div>

            <div className="mb-4 rounded-lg bg-slate-50 p-3">
              <p className="mb-2 text-xs font-semibold text-slate-500">
                DATA SUMBER
              </p>

              <p className="text-sm font-semibold text-slate-800">
                {matchingData.source.namaUsaha}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                ID: {matchingData.source.id}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                Alamat: {matchingData.source.alamat}
              </p>

              <p className="text-xs text-slate-500">
                Provinsi: {matchingData.source.provinsi} · Desa:{" "}
                {matchingData.source.desa}
              </p>
            </div>

            {matchingData.results.length === 0 ? (
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
                Tidak ditemukan kandidat pada halaman ini.
              </p>
            ) : (
              matchingData.results.map((result, index) => (
                <div
                  key={`${result.candidate.idSbr}-${index}`}
                  className="mb-3 rounded-lg border border-slate-200 p-3"
                >
                  <div className="mb-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-500">
                        KANDIDAT {result.candidate.nomor}
                      </p>

                      <span className="text-xs font-medium text-slate-500">
                        {result.candidate.status}
                      </span>
                    </div>

                    <p className="mt-1 text-sm font-semibold text-slate-800">
                      {result.candidate.namaUsaha}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      IDSBR: {result.candidate.idSbr}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {result.rules.map((rule) => (
                      <div
                        key={rule.rule}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-xs text-slate-600">
                          {rule.rule}
                        </span>

                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            rule.isMatch
                              ? "bg-green-100 text-green-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {rule.isMatch ? "Cocok" : "Tidak cocok"}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div
                    className={`mt-3 rounded-lg p-2 text-center text-xs font-semibold ${
                      result.isMatch
                        ? "bg-green-50 text-green-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {result.isMatch
                      ? "Semua aturan terpenuhi"
                      : "Tidak memenuhi semua aturan"}
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {/* Footer */}
        <footer className="text-center">
          <p className="text-xs text-slate-400">
            WebFlow Automation v1.0.0
          </p>
        </footer>
      </div>
    </main>
  );
}

export default App;
