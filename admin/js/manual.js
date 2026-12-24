// manual.js: Input Booking Manual (booking dari WhatsApp yang dimasukkan admin/CRO)
import { S, g, esc, rpc, hariIni, toast } from './core.js';

let terpasang = false, seq = 0, setelahSimpan = null;

export function siapkanInputManual(callback) {
  setelahSimpan = callback;
  if (terpasang) return;
  terpasang = true;
  g('manTanggal').addEventListener('change', isiJamManual);
  g('manJenis').addEventListener('change', isiJamManual);
  g('manBatal').addEventListener('click', tutupInputManual);
  g('manSimpan').addEventListener('click', simpanManual);

  const nama = g('manNama'), nopol = g('manNopol'), hp = g('manHp');
  const kapital = ['PT', 'CV', 'UD', 'TBK', 'KOPERASI', 'DINAS'];
  nama.addEventListener('blur', function() {
    nama.value = nama.value.trim().split(' ').filter(Boolean).map(function(w) {
      return kapital.indexOf(w.toUpperCase()) > -1 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(' ');
  });
  nopol.addEventListener('input', function() { nopol.value = nopol.value.toUpperCase(); });
  nopol.addEventListener('blur', function() {
    const v = nopol.value.toUpperCase().split('').filter(function(c) { return (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'); }).join('');
    const m = v.match(/^([A-Z]{1,2})([0-9]{1,4})([A-Z]{0,3})$/);
    if (m) nopol.value = (m[1] + ' ' + m[2] + ' ' + m[3]).trim();
  });
  hp.addEventListener('input', function() { hp.value = hp.value.split('').filter(function(c) { return (c >= '0' && c <= '9') || c === '+'; }).join(''); });
}

function isiSelect(id, daftar, placeholder) {
  const el = g(id);
  el.innerHTML = '<option value="">' + esc(placeholder) + '</option>' + daftar.map(function(n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
}

export async function bukaInputManual() {
  const urut = function(t) { return S.db.from(t).select('nama').eq('aktif', true).order('urutan').order('nama'); };
  const r = await Promise.all([urut('model_kendaraan'), urut('jenis_service')]);
  isiSelect('manModel', (r[0].data || []).map(function(x) { return x.nama; }), 'Pilih model');
  isiSelect('manJenis', (r[1].data || []).map(function(x) { return x.nama; }), 'Pilih jenis service');
  g('manTanggal').min = hariIni();
  g('manTanggal').value = hariIni();
  g('modalManual').style.display = 'flex';
  isiJamManual();
}

export function tutupInputManual() { g('modalManual').style.display = 'none'; }

async function isiJamManual() {
  const tgl = g('manTanggal').value;
  const jenis = g('manJenis').value;
  const sel = g('manJam');
  if (!tgl) { sel.innerHTML = '<option value="">Pilih tanggal dulu</option>'; return; }
  const mySeq = ++seq;
  sel.innerHTML = '<option value="">Memuat slot...</option>';
  const hs = String(jenis).toLowerCase() === 'home service';
  const r = await rpc('admin_slot', { p_tanggal: tgl, p_booking: null, p_home_service: hs });
  if (mySeq !== seq) return;
  if (!r.ok) { sel.innerHTML = '<option value="">' + esc(r.pesan || 'Gagal memuat slot') + '</option>'; return; }
  const slots = r.data.slots || [];
  const adaKosong = slots.some(function(s) { return s.sisa > 0; });
  let h = r.data.libur ? '<option value="">⚠️ HARI LIBUR (Bypass Admin)</option>'
        : (adaKosong ? '<option value="">-- Pilih Jam --</option>' : '<option value="">-- Semua Slot Penuh --</option>');
  slots.forEach(function(s) {
    const penuh = s.sisa <= 0;
    h += '<option value="' + esc(s.jam) + '"' + (penuh ? ' disabled' : '') + '>' + esc(s.jam) + (penuh ? ' (Penuh)' : ' (Sisa ' + s.sisa + ')') + '</option>';
  });
  sel.innerHTML = h;
}

async function simpanManual() {
  const v = {
    nama: g('manNama').value.trim(), hp: g('manHp').value.trim(), nopol: g('manNopol').value.trim(), model: g('manModel').value,
    jenis: g('manJenis').value, tanggal: g('manTanggal').value, jam: g('manJam').value, keluhan: g('manKeluhan').value.trim()
  };
  if (!v.nama || !v.hp || !v.nopol || !v.model || !v.jenis || !v.tanggal || !v.jam) {
    Swal.fire('Perhatian', 'Mohon lengkapi form (nama, HP, plat, model, jenis, tanggal, dan jam)!', 'warning');
    return;
  }
  const btn = g('manSimpan');
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';
  const r = await rpc('admin_buat_booking', { p: v });
  btn.disabled = false;
  btn.textContent = 'Simpan Data';
  if (!r.ok) {
    Swal.fire('Gagal', r.pesan, 'error');
    if (String(r.pesan).toLowerCase().indexOf('penuh') > -1) isiJamManual();
    return;
  }
  tutupInputManual();
  ['manNama', 'manHp', 'manNopol', 'manKeluhan'].forEach(function(id) { g(id).value = ''; });
  g('manModel').value = '';
  g('manJenis').value = '';
  await Swal.fire({ title: 'Berhasil!', html: '<div style="white-space:pre-line">' + esc(r.pesan) + '</div>', icon: 'success', confirmButtonColor: '#2563eb' });
  if (setelahSimpan) setelahSimpan(v.tanggal);
}
