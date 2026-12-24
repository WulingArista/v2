// booking.js: halaman Daftar Booking (kartu, status, edit, reschedule, riwayat)
import { S, g, esc, rpc, hariIni, fmtTgl, fmtJam, fmtWaktu, toast, bukaLinkExternal, waLink, setting } from './core.js';

let data = [];
let daftarSA = [], daftarJenis = [], daftarMekanik = [];
let seqMuat = 0, terpasang = false, timerDiam = null, pendingLama = -1;
let rs = { b: null };

const kelasStatus = function(s) { return String(s || '').toUpperCase().replace(/\s+/g, ''); };
const adalahHS = function(b) { return String(b.jenis_service || '').toLowerCase() === 'home service'; };

// ---------- pembuka halaman ----------
export async function mulaiDaftarBooking() {
  if (!terpasang) { pasangPendengar(); terpasang = true; }
  const el = g('filterTanggal');
  if (!el.value) el.value = hariIni();
  await Promise.all([muatReferensi(), muatData(false)]);
  muatNotif();
}

export function muatUlangDiam() {
  clearTimeout(timerDiam);
  timerDiam = setTimeout(function() { muatData(true); muatNotif(); }, 400);
}

function pasangPendengar() {
  g('filterTanggal').addEventListener('change', function() { muatData(false); });
  g('filterStatus').addEventListener('change', render);
  g('searchBox').addEventListener('input', render);
  g('btnRefresh').addEventListener('click', async function() { await muatReferensi(); await muatData(true); muatNotif(); });
  g('list').addEventListener('click', klikKartu);
  g('list').addEventListener('change', ubahDropdown);
  g('rsTanggal').addEventListener('change', isiJamReschedule);
  g('rsBatal').addEventListener('click', tutupReschedule);
  g('rsSimpan').addEventListener('click', simpanReschedule);
}

// ---------- data ----------
async function muatReferensi() {
  const urut = function(t) { return S.db.from(t).select('nama').eq('aktif', true).order('urutan').order('nama'); };
  const r = await Promise.all([urut('sa'), urut('jenis_service'), urut('mekanik')]);
  daftarSA = (r[0].data || []).map(function(x) { return x.nama; });
  daftarJenis = (r[1].data || []).map(function(x) { return x.nama; });
  daftarMekanik = (r[2].data || []).map(function(x) { return x.nama; });
}

async function muatData(diam) {
  const tgl = g('filterTanggal').value || hariIni();
  const seq = ++seqMuat;
  if (!data.length && !diam) g('list').innerHTML = '<div class="loading">⏳ Memuat data...</div>';
  else g('listRefreshIndicator').style.display = 'flex';
  const r = await S.db.from('bookings').select('*').eq('tanggal', tgl).order('jam').order('kode');
  if (seq !== seqMuat) return;
  g('listRefreshIndicator').style.display = 'none';
  if (r.error) { g('list').innerHTML = '<div class="empty">Gagal memuat data: ' + esc(r.error.message) + '</div>'; return; }
  data = r.data || [];
  render();
}

async function muatNotif() {
  const r = await rpc('admin_notif', {});
  const el = g('notif');
  if (!r.ok) { el.className = 'notif-slim warn'; el.textContent = r.pesan; return; }
  const d = r.data;
  let html = '', warn = false;
  if (d.gantung > 0) {
    html += '<div style="margin-bottom:8px; border-bottom:1px dashed #f87171; padding-bottom:8px;">⚠️ <b>PERINGATAN:</b> Terdapat <b>' + d.gantung + ' booking</b> menggantung dari hari lalu. Segera selesaikan!</div>';
    warn = true;
  }
  if (d.total > 0) {
    const rinci = (d.detail || []).map(function(x) { return fmtTgl(x.tanggal) + ': ' + x.jumlah; }).join(', ');
    html += '<div>🔔 ' + d.total + ' booking pending baru<br><span class="small">' + esc(rinci) + '</span></div>';
    warn = true;
    if (pendingLama !== -1 && d.total > pendingLama) toast('info', 'Ada booking pending baru masuk', 4000);
  } else {
    html += '<div>✅ Tidak ada booking pending baru.</div>';
  }
  pendingLama = d.total;
  el.innerHTML = html;
  el.className = 'notif-slim ' + (warn ? 'warn' : 'ok');
}

// ---------- tampilan ----------
function hitungStatistik(list) {
  g('statTotal').textContent = list.length;
  g('statPending').textContent = list.filter(function(r) { return r.status === 'PENDING'; }).length;
  g('statProgress').textContent = list.filter(function(r) { return ['CONFIRM', 'CHECK IN', 'PROSES'].indexOf(r.status) > -1; }).length;
  g('statDone').textContent = list.filter(function(r) { return r.status === 'CLOSED'; }).length;
}

export function render() {
  const status = g('filterStatus').value;
  const q = g('searchBox').value.trim().toLowerCase();
  const tampil = data.filter(function(r) {
    if (status && r.status !== status) return false;
    if (!q) return true;
    return (r.nama + ' ' + r.nopol + ' ' + (r.no_hp || '') + ' ' + (r.model || '') + ' ' + r.kode).toLowerCase().indexOf(q) > -1;
  });
  hitungStatistik(tampil);
  const list = g('list');
  list.className = 'v-booking';
  if (!tampil.length) { list.innerHTML = '<div class="panel empty">Tidak ada booking yang cocok.</div>'; return; }
  list.innerHTML = '<div class="grid">' + tampil.map(kartuHtml).join('') + '</div>';
}

function opsi(daftar, terpilih, kosong) {
  let h = kosong ? '<option value="">' + esc(kosong) + '</option>' : '';
  let ada = false;
  daftar.forEach(function(n) {
    if (n === terpilih) ada = true;
    h += '<option value="' + esc(n) + '"' + (n === terpilih ? ' selected' : '') + '>' + esc(n) + '</option>';
  });
  if (terpilih && !ada) h += '<option value="' + esc(terpilih) + '" selected>' + esc(terpilih) + '</option>';
  return h;
}

function tombol(aksi, kelas, label) {
  return '<button class="' + kelas + '" data-aksi="' + aksi + '">' + label + '</button>';
}

function kartuHtml(r) {
  const hs = adalahHS(r);
  let h = '<div class="card" id="card_' + r.id + '" data-id="' + r.id + '">';
  h += '<div class="cardTop"><div class="card-id">📌 ' + esc(r.kode) + '</div><span class="status-badge status-' + kelasStatus(r.status) + '"><span class="dot"></span>' + esc(r.status) + '</span></div>';
  h += '<div class="info-block"><div class="info-label">Customer</div><div class="info-value">' + esc(r.nama) + '</div><div class="info-phone">📞 ' + esc(r.no_hp || '-') + '</div></div>';
  h += '<div class="info-grid"><div><div class="info-label">Kendaraan</div><div class="info-value">' + esc(r.model || '-') + '</div><span class="plat-pill">' + esc(r.nopol) + '</span></div>';
  h += '<div><div class="info-label">Jadwal</div><div class="info-value">' + esc(fmtTgl(r.tanggal)) + '</div><div class="info-time">' + esc(fmtJam(r.jam)) + '</div></div></div>';
  h += '<div class="km-row">Kilometer: ' + (r.km ? '<span class="km-value">' + esc(r.km) + ' KM</span>' : '<span class="km-empty">Belum diinput</span>') + '</div>';
  h += '<div class="keluhan-box"><div class="keluhan-head"><span class="info-label" style="margin:0;">📝 Keluhan / Catatan</span>' + tombol('keluhan', 'btn-edit-small', 'Edit') + '</div><div class="keluhan-text">' + (esc(r.keluhan) || '-') + '</div></div>';

  h += '<div class="field-row"><label>Jenis</label><select id="jenis_' + r.id + '">' + opsi(daftarJenis, r.jenis_service) + '</select>' + tombol('jenis', 'btn-edit-small', 'Ubah') + '</div>';
  if (hs) {
    const pic = setting('PIC_WMS', r.sa || '');
    h += '<div class="field-row"><label>SA</label><select id="sa_' + r.id + '" data-sa="1"><option value="' + esc(pic) + '" selected>' + esc(pic) + '</option></select></div>';
  } else {
    h += '<div class="field-row"><label>SA</label><select id="sa_' + r.id + '" data-sa="1">' + opsi(daftarSA, r.sa, 'Pilih SA') + '</select></div>';
  }
  if (r.mekanik) h += '<div class="field-row"><label>Mekanik</label><span class="mekanik-locked">' + esc(r.mekanik) + '</span></div>';

  h += '<div class="card-actions">';
  if (r.status === 'PENDING') h += tombol('confirm', 'btn-block btn-primary-blue', '✔️ Confirm');
  if (r.status === 'CONFIRM') {
    h += tombol('checkin', 'btn-block btn-primary-blue', '📥 Check In');
    h += '<div class="btn-row-2">' + tombol('wa-followup', 'btn-sm btn-follow', '📱 Follow Up') + tombol('reschedule', 'btn-sm btn-outline', '🗓️ Reschedule') + '</div>';
    h += '<div class="btn-row-2">' + tombol('noshow', 'btn-sm btn-outline', '🚫 No Show') + tombol('cancel', 'btn-sm btn-danger', '❌ Cancel') + '</div>';
  }
  if (r.status === 'CHECK IN') h += tombol('proses', 'btn-block btn-primary-blue', '⚙️ Proses');
  if (r.status === 'PROSES') h += tombol('selesai', 'btn-block btn-primary-blue', '✅ Selesai');
  if (r.status === 'SELESAI') {
    h += tombol('wa-selesai', 'btn-block btn-primary-green', '📱 WA Selesai');
    h += tombol('tutup', 'btn-block btn-warn', '🔒 Tutup');
  }
  h += tombol('riwayat', 'btn-sm btn-outline', '📜 Riwayat');
  h += '</div></div>';
  return h;
}

// ---------- penanganan klik ----------
function setBusy(id, busy) {
  const el = document.getElementById('card_' + id);
  if (el) el.classList.toggle('card-busy', !!busy);
}

function klikKartu(e) {
  const btn = e.target.closest('[data-aksi]');
  if (!btn) return;
  const card = btn.closest('.card');
  if (!card) return;
  const b = data.find(function(x) { return x.id === card.dataset.id; });
  if (!b) return;
  const aksi = btn.dataset.aksi;
  const peta = {
    confirm: aksiConfirm, checkin: aksiCheckIn, proses: aksiProses, selesai: aksiSelesai, tutup: aksiTutup,
    noshow: aksiNoShow, cancel: aksiCancel, reschedule: bukaReschedule, keluhan: aksiKeluhan, jenis: aksiJenis, riwayat: aksiRiwayat,
    'wa-followup': function(x) { kirimWa(x, 'FOLLOWUP'); }, 'wa-selesai': function(x) { kirimWa(x, 'SELESAI'); }
  };
  if (peta[aksi]) peta[aksi](b);
}

async function ubahDropdown(e) {
  const sel = e.target;
  if (!sel.dataset || !sel.dataset.sa) return;
  const card = sel.closest('.card');
  const b = data.find(function(x) { return x.id === card.dataset.id; });
  if (!b) return;
  setBusy(b.id, true);
  const r = await rpc('admin_ubah_sa', { p_id: b.id, p_sa: sel.value });
  setBusy(b.id, false);
  if (!r.ok) Swal.fire('Gagal', r.pesan, 'error'); else toast('success', 'SA diperbarui', 1500);
  muatData(true);
}

function kirimWa(b, tipe) {
  try { bukaLinkExternal(waLink(b, tipe)); } catch (err) { Swal.fire('Gagal', err.message, 'error'); }
}

async function ubahStatus(b, ke, opt) {
  opt = opt || {};
  setBusy(b.id, true);
  const r = await rpc('admin_ubah_status', { p_id: b.id, p_ke: ke, p_catatan: opt.catatan || null, p_mekanik: opt.mekanik || null, p_dari: b.status });
  setBusy(b.id, false);
  if (!r.ok) {
    const stale = !!(r.data && r.data.stale);
    await Swal.fire(stale ? 'Data berubah' : 'Gagal', r.pesan, stale ? 'info' : 'error');
    muatData(true);
    return false;
  }
  await muatData(true);
  muatNotif();
  return true;
}

async function konfirmasi(judul, teks, tombolYa) {
  const r = await Swal.fire({
    title: judul, text: teks, icon: 'question', showCancelButton: true,
    confirmButtonText: tombolYa || 'Ya', cancelButtonText: 'Batal', reverseButtons: true,
    confirmButtonColor: '#2563eb', cancelButtonColor: '#64748b'
  });
  return r.isConfirmed;
}

async function aksiConfirm(b) {
  if (!(await konfirmasi('Confirm booking?', b.nama + ' • ' + fmtJam(b.jam), 'Ya, Confirm'))) return;
  if (!(await ubahStatus(b, 'CONFIRM'))) return;
  const r = await Swal.fire({
    title: 'Booking berhasil di-confirm', text: 'Kirim WA konfirmasi ke customer sekarang?', icon: 'success',
    showCancelButton: true, confirmButtonText: '📱 Kirim WA', cancelButtonText: 'Nanti saja',
    confirmButtonColor: '#16a34a', cancelButtonColor: '#64748b', reverseButtons: true
  });
  if (r.isConfirmed) kirimWa(b, 'CONFIRM');
}

async function aksiCheckIn(b) {
  if (!(await konfirmasi('Check In?', b.nama + ' • ' + b.nopol, 'Ya, Check In'))) return;
  if (await ubahStatus(b, 'CHECK IN')) toast('success', 'Check In berhasil');
}

async function aksiProses(b) {
  if (!daftarMekanik.length) { Swal.fire('Daftar mekanik kosong', 'Isi data mekanik di menu pengaturan terlebih dahulu.', 'warning'); return; }
  const map = {};
  daftarMekanik.forEach(function(n) { map[n] = n; });
  const r = await Swal.fire({
    title: 'Pilih mekanik', input: 'select', inputOptions: map, inputPlaceholder: 'Pilih mekanik',
    showCancelButton: true, confirmButtonText: 'Proses', cancelButtonText: 'Batal', reverseButtons: true,
    confirmButtonColor: '#2563eb', cancelButtonColor: '#64748b',
    inputValidator: function(v) { if (!v) return 'Mekanik wajib dipilih.'; }
  });
  if (!r.isConfirmed) return;
  if (await ubahStatus(b, 'PROSES', { mekanik: r.value })) toast('success', 'Diproses oleh ' + r.value);
}

async function aksiSelesai(b) {
  if (!(await konfirmasi('Pekerjaan selesai?', 'Status booking jadi SELESAI.', 'Ya, Selesai'))) return;
  if (await ubahStatus(b, 'SELESAI')) toast('success', 'Booking SELESAI');
}

async function aksiTutup(b) {
  if (!(await konfirmasi('Tutup booking?', 'Status jadi CLOSED dan tidak bisa dilanjutkan lagi.', 'Ya, Tutup'))) return;
  if (await ubahStatus(b, 'CLOSED')) toast('success', 'Booking ditutup');
}

async function aksiNoShow(b) {
  if (!(await konfirmasi('Tandai No Show?', b.nama + ' tidak datang.', 'Ya, No Show'))) return;
  if (await ubahStatus(b, 'NO SHOW')) toast('success', 'Ditandai No Show');
}

async function aksiCancel(b) {
  const r = await Swal.fire({
    title: 'Cancel booking', input: 'textarea', inputLabel: 'Alasan pembatalan', inputPlaceholder: 'Contoh: customer batal via telepon',
    showCancelButton: true, confirmButtonText: 'Cancel Booking', cancelButtonText: 'Kembali', reverseButtons: true,
    confirmButtonColor: '#dc2626', cancelButtonColor: '#64748b',
    inputValidator: function(v) { if (!v || v.trim().length < 3) return 'Alasan wajib diisi (minimal 3 huruf).'; }
  });
  if (!r.isConfirmed) return;
  if (await ubahStatus(b, 'CANCEL', { catatan: r.value })) toast('success', 'Booking dibatalkan');
}

async function aksiKeluhan(b) {
  const r = await Swal.fire({
    title: 'Edit Keluhan / Catatan', input: 'textarea', inputValue: b.keluhan || '', inputAttributes: { maxlength: 500 },
    showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal', reverseButtons: true,
    confirmButtonColor: '#2563eb', cancelButtonColor: '#64748b'
  });
  if (!r.isConfirmed) return;
  setBusy(b.id, true);
  const x = await rpc('admin_ubah_keluhan', { p_id: b.id, p_keluhan: r.value });
  setBusy(b.id, false);
  if (!x.ok) Swal.fire('Gagal', x.pesan, 'error'); else toast('success', 'Keluhan diperbarui', 1500);
  muatData(true);
}

async function aksiJenis(b) {
  const sel = document.getElementById('jenis_' + b.id);
  if (!sel || sel.value === b.jenis_service) { toast('info', 'Tidak ada perubahan', 1500); return; }
  setBusy(b.id, true);
  const x = await rpc('admin_ubah_jenis', { p_id: b.id, p_jenis: sel.value });
  setBusy(b.id, false);
  if (!x.ok) Swal.fire('Gagal', x.pesan, 'error'); else toast('success', x.pesan, 2200);
  muatData(true);
}

async function aksiRiwayat(b) {
  const r = await S.db.from('status_log').select('dari,ke,oleh_nama,catatan,waktu').eq('booking_id', b.id).order('waktu').order('id');
  if (r.error) { Swal.fire('Gagal', r.error.message, 'error'); return; }
  let h = '<div style="text-align:left;">';
  (r.data || []).forEach(function(x) {
    const judul = (x.dari && x.dari !== x.ke) ? esc(x.dari) + ' → <b>' + esc(x.ke) + '</b>' : '<b>' + esc(x.ke) + '</b>';
    h += '<div class="rwy-item"><div class="rwy-waktu">' + esc(fmtWaktu(x.waktu)) + ' • ' + esc(x.oleh_nama || '-') + '</div>' +
         '<div>' + judul + (x.catatan ? ' — ' + esc(x.catatan) : '') + '</div></div>';
  });
  h += '</div>';
  Swal.fire({ title: 'Riwayat ' + esc(b.kode), html: h, confirmButtonText: 'Tutup', confirmButtonColor: '#64748b', width: 560 });
}

// ---------- reschedule ----------
function bukaReschedule(b) {
  rs = { b: b };
  g('rsInfo').innerHTML = '<b>' + esc(b.nama) + '</b> • ' + esc(b.jenis_service || '') + '<br>Jadwal sekarang: ' + esc(fmtTgl(b.tanggal)) + ' ' + esc(fmtJam(b.jam));
  g('rsTanggal').min = hariIni();
  g('rsTanggal').value = b.tanggal;
  g('modalReschedule').style.display = 'flex';
  isiJamReschedule();
}

function tutupReschedule() { g('modalReschedule').style.display = 'none'; }

async function isiJamReschedule() {
  const tgl = g('rsTanggal').value;
  const sel = g('rsJam');
  const info = g('rsLibur');
  info.style.display = 'none';
  if (!tgl) { sel.innerHTML = '<option value="">Pilih tanggal dulu</option>'; return; }
  sel.innerHTML = '<option value="">Memuat slot...</option>';
  const r = await rpc('admin_slot', { p_tanggal: tgl, p_booking: rs.b.id });
  if (g('rsTanggal').value !== tgl) return;
  if (!r.ok) { sel.innerHTML = '<option value="">' + esc(r.pesan || 'Gagal memuat slot') + '</option>'; return; }
  if (r.data.libur) { info.textContent = '⚠️ ' + r.data.libur + ' (admin tetap boleh reschedule ke tanggal ini)'; info.style.display = 'block'; }
  const jamLama = (tgl === rs.b.tanggal) ? fmtJam(rs.b.jam) : '';
  let h = '<option value="">-- Pilih jam --</option>';
  (r.data.slots || []).forEach(function(s) {
    const penuh = s.sisa <= 0;
    h += '<option value="' + esc(s.jam) + '"' + (penuh ? ' disabled' : '') + (s.jam === jamLama && !penuh ? ' selected' : '') + '>' +
         esc(s.jam) + (penuh ? ' (Penuh)' : ' (Sisa ' + s.sisa + ')') + '</option>';
  });
  sel.innerHTML = h;
}

async function simpanReschedule() {
  const tgl = g('rsTanggal').value, jam = g('rsJam').value;
  if (!tgl || !jam) { Swal.fire('Perhatian', 'Tanggal dan jam baru wajib dipilih.', 'warning'); return; }
  const b = rs.b;
  if (tgl === b.tanggal && jam === fmtJam(b.jam)) { Swal.fire('Perhatian', 'Jadwal sama dengan yang sekarang.', 'info'); return; }
  const btn = g('rsSimpan');
  btn.disabled = true;
  const r = await rpc('admin_reschedule', { p_id: b.id, p_tanggal: tgl, p_jam: jam });
  btn.disabled = false;
  if (!r.ok) { Swal.fire('Gagal', r.pesan, 'error'); isiJamReschedule(); return; }
  tutupReschedule();
  toast('success', r.pesan, 3000);
  muatData(true);
  muatNotif();
}

// dipakai Input Manual: tampilkan tanggal booking yang baru dibuat
export function lihatTanggal(tgl) {
  g('filterTanggal').value = tgl;
  muatData(false);
  muatNotif();
}
