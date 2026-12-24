// laporan.js: Reminder H-1 (WA ke customer) dan Report Besok (teks WA untuk grup)
import { g, esc, rpc, fmtTgl, fmtJam, fmtWaktu, toast, bukaLinkExternal, waLink } from './core.js';

let items = [], terpasang = false, kembaliFn = null;

export function siapkanReminder(kembali) {
  kembaliFn = kembali;
  if (terpasang) return;
  terpasang = true;
  g('reminderBox').addEventListener('click', klikReminder);
}

export async function muatReminder() {
  const box = g('reminderBox');
  box.innerHTML = '<div class="loading">⏳ Memuat daftar reminder besok...</div>';
  const r = await rpc('admin_reminder_besok', {});
  if (!r.ok) { box.innerHTML = kepala('') + '<div class="small" style="color:#dc2626;">' + esc(r.pesan) + '</div>'; return; }
  items = r.data.items || [];
  const terkirim = items.filter(function(x) { return !!x.reminder_pada; }).length;

  let h = kepala(fmtTgl(r.data.tanggal));
  h += '<div class="small" style="margin-bottom:10px;">' + items.length + ' booking • ' + terkirim + ' sudah ditandai terkirim • ' + (items.length - terkirim) + ' belum</div>';
  if (!items.length) {
    h += '<div class="empty">Tidak ada booking aktif dengan nomor HP untuk besok.</div>';
  } else {
    h += '<div class="estWrap"><table class="reportTable"><thead><tr><th>Jam</th><th>Customer</th><th>Kendaraan</th><th>SA</th><th>Reminder</th><th>Aksi</th></tr></thead><tbody>';
    items.forEach(function(x, i) {
      const status = x.reminder_pada
        ? '<span style="color:#16a34a; font-weight:800;">✔️ Terkirim</span><div class="small">' + esc(fmtWaktu(x.reminder_pada)) + '</div>'
        : '<span style="color:#b45309; font-weight:800;">⏳ Belum</span>';
      h += '<tr><td><b>' + esc(x.jam) + '</b></td><td>' + esc(x.nama) + '<div class="small">' + esc(x.no_hp) + '</div></td>' +
           '<td>' + esc(x.model || '-') + '<div class="small">' + esc(x.nopol) + '</div></td><td>' + esc(x.sa || '-') + '</td><td>' + status + '</td>' +
           '<td style="white-space:nowrap;"><button class="btn-green" style="padding:7px 12px; font-size:12px;" data-aksi="kirim" data-i="' + i + '">📱 Kirim WA</button> ' +
           '<button class="btn-gray" style="padding:7px 12px; font-size:12px;" data-aksi="tandai" data-i="' + i + '">Tandai</button></td></tr>';
    });
    h += '</tbody></table></div>';
  }
  box.innerHTML = h;
}

function kepala(tanggal) {
  return '<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">' +
    '<h3 style="margin:0;">📣 Reminder H-1' + (tanggal ? ' • ' + esc(tanggal) : '') + '</h3>' +
    '<div style="display:flex; gap:8px;"><button class="btn-gray" data-aksi="muat">🔄 Muat Ulang</button><button class="btn-gray" data-aksi="tutup">Tutup</button></div></div>';
}

async function klikReminder(e) {
  const btn = e.target.closest('[data-aksi]');
  if (!btn) return;
  const aksi = btn.dataset.aksi;
  if (aksi === 'tutup') { if (kembaliFn) kembaliFn(); return; }
  if (aksi === 'muat') { muatReminder(); return; }
  const x = items[parseInt(btn.dataset.i, 10)];
  if (!x) return;
  if (aksi === 'tandai') {
    const r = await rpc('admin_tandai_reminder', { p_id: x.id });
    if (!r.ok) Swal.fire('Gagal', r.pesan, 'error'); else toast('success', r.pesan, 1800);
    muatReminder();
    return;
  }
  if (aksi === 'kirim') {
    let url;
    try { url = waLink({ nama: x.nama, no_hp: x.no_hp, kode: x.kode, model: x.model, nopol: x.nopol, tanggal: x.tanggal, jam: x.jam, jenis_service: x.jenis_service, sa: x.sa }, 'REMINDER'); }
    catch (err) { Swal.fire('Gagal', err.message, 'error'); return; }
    bukaLinkExternal(url);
    const r = await rpc('admin_tandai_reminder', { p_id: x.id });
    if (r.ok) toast('success', 'Reminder ditandai terkirim', 1800);
    muatReminder();
  }
}

// ---------- Report Besok ----------
export async function kirimReportBesok() {
  Swal.fire({ title: 'Menyiapkan laporan...', allowOutsideClick: false, didOpen: function() { Swal.showLoading(); } });
  const r = await rpc('admin_laporan_besok', {});
  Swal.close();
  if (!r.ok) { Swal.fire('Gagal', r.pesan, 'error'); return; }
  bukaLinkExternal('https://wa.me/?text=' + encodeURIComponent(r.data.teks));
}
