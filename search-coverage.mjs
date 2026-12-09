const SOURCE_LABELS = Object.freeze({
  openalex: "OpenAlex",
  pubmed: "PubMed",
  europepmc: "Europe PMC",
  doaj: "DOAJ"
});

function sourceLabel(source) {
  return SOURCE_LABELS[source] || String(source || "Sumber tidak dikenal");
}

function stateFor(sourceStates, source) {
  return sourceStates?.[source] || {};
}

function isTimeout(state) {
  return state.timedOut === true ||
    /timeout|timed out|melewati batas waktu|batas waktu permintaan/i.test(
      String(state.error || "")
    );
}

/**
 * Produce a conservative UI status from the per-source search state.
 *
 * A completed provider request does not prove that a database contains every
 * relevant publication. Failures, provider timeouts, and bounded candidate
 * windows are therefore reported as limitations rather than "complete" search.
 */
export function buildSearchCoverageStatus({
  sources = [],
  sourceStates = {},
  articleCount = 0,
  displayPage = 1
} = {}) {
  const selected = [...new Set(Array.isArray(sources) ? sources : [])];
  const count = Math.max(0, Number(articleCount) || 0);
  const failed = selected.filter(source => Boolean(stateFor(sourceStates, source).error));
  const successful = selected.filter(source => !failed.includes(source));
  const pending = selected.filter(source => {
    const item = stateFor(sourceStates, source);
    return item.loading === true || (!item.loaded && !item.error);
  });
  const timedOut = selected.filter(source => isTimeout(stateFor(sourceStates, source)));
  const limited = selected.filter(source => {
    const item = stateFor(sourceStates, source);
    return item.limitReached === true || Boolean(String(item.limitNote || "").trim());
  });
  const names = list => list.map(source => sourceLabel(source)).join(", ");
  const timeoutNames = names(timedOut);

  if (!selected.length) {
    return "Tidak ada sumber yang dipilih untuk ditelusuri.";
  }

  if (!successful.length) {
    const detail = failed.map(source => {
      const timeout = timedOut.includes(source) ? " (timeout)" : "";
      return sourceLabel(source) + timeout;
    }).join(", ");
    return "Pencarian gagal pada semua sumber" +
      (detail ? ": " + detail : "") +
      ". Tidak ada hasil yang dapat ditampilkan. Periksa koneksi atau konfigurasi, lalu coba lagi.";
  }

  if (failed.length) {
    const failedNames = failed.map(source => {
      const timeout = timedOut.includes(source) ? " (timeout)" : "";
      return sourceLabel(source) + timeout;
    }).join(", ");
    const pendingDetail = pending.length
      ? " Sumber lain yang masih diproses: " + names(pending) + "."
      : "";
    return "Menampilkan " + count + " artikel unik dari sumber yang berhasil. " +
      "Sebagian sumber gagal: " + failedNames + ". " +
      "Hasil dan urutan gabungan belum lengkap dan tidak boleh dianggap exhaustif." +
      pendingDetail + " Gunakan tombol Coba lagi.";
  }

  if (pending.length) {
    const status = count
      ? "Menampilkan " + count + " artikel sementara. Masih menunggu: " + names(pending) + "."
      : "Sedang mengambil publikasi dari " + names(pending) + "...";
    const timeoutWarning = timedOut.length
      ? " " + timeoutNames + " juga melaporkan timeout; hasil dari sumber tersebut mungkin tidak lengkap."
      : "";
    return status + timeoutWarning;
  }

  if (timedOut.length) {
    return "Penelusuran sumber terpilih telah diproses, tetapi " + timeoutNames +
      " melaporkan timeout. Hasil sumber tersebut mungkin tidak lengkap dan urutan gabungan dapat bersifat parsial; jangan anggap hasil ini exhaustif.";
  }

  if (limited.length) {
    return "Penelusuran sumber terpilih selesai dalam batas yang dilaporkan. " +
      "Ada pembatasan kandidat atau pagination pada: " + names(limited) +
      ". Lihat catatan pada hasil; hasil gabungan tidak dapat dianggap exhaustif.";
  }

  const finished = selected.every(source => {
    const item = stateFor(sourceStates, source);
    return !item.hasMore || Boolean(item.error);
  });

  if (finished) {
    return "Halaman " + displayPage + " · " + count +
      " artikel unik telah ditemukan dari " + names(selected) +
      ". Semua halaman yang dilaporkan tersedia oleh sumber terpilih telah ditelusuri; ini tidak menjamin seluruh literatur yang relevan telah terindeks.";
  }

  return "Halaman " + displayPage + " · " + count +
    " artikel unik telah ditemukan dari " + names(selected) +
    ". Gunakan navigasi halaman untuk melanjutkan penelusuran.";
}
