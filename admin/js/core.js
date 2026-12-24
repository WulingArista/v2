// core.js: konfigurasi cabang, klien Supabase, login, dan alat bantu bersama
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm';

// Staging: config ada di repo v2. Saat produksi ganti ke:
// https://raw.githubusercontent.com/WulingArista/dealer-config/main/config.json
export const CONFIG_URL = '../config.json';
export const PERAN_STAF = ['admin', 'cro', 'sa', 'foreman'];

export const S = { db: null, dealer: null, kode: '', profil: null, set: {} };

export function g(id) { return document.getElementById(id); }

export function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------- konfigurasi dan klien ----------
export async function muatKonfigurasi() {
  const kode = (new URLSearchParams(location.search).get('dealer') || '').toUpperCase().trim();
  if (!kode) throw new Error('Kode dealer tidak ada pada link. Contoh: ?dealer=LPG');
  const r = await fetch(CONFIG_URL + (CONFIG_URL.indexOf('?') > -1 ? '&' : '?') + 't=' + Date.now());
  if (!r.ok) throw new Error('Gagal membaca config.json');
  const c = await r.json();
  const d = c[kode];
  if (!d || !d.supabaseUrl || !d.supabaseKey) throw new Error('Kode dealer "' + kode + '" tidak valid.');
  S.kode = kode;
  S.dealer = d;
  S.db = createClient(d.supabaseUrl, d.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'wuling-admin-' + kode.toLowerCase() }
  });
}

// ---------- login ----------
async function muatProfil(id) {
  const r = await S.db.from('profiles').select('username,nama,role,aktif,sa_nama').eq('id', id).maybeSingle();
  if (r.error || !r.data) return null;
  if (!r.data.aktif || PERAN_STAF.indexOf(r.data.role) < 0) return null;
  S.profil = r.data;
  return r.data;
}

export async function pulihkanSesi() {
  const { data } = await S.db.auth.getSession();
  if (!data || !data.session) return null;
  return await muatProfil(data.session.user.id);
}

export async function masuk(identitas, password) {
  let email = String(identitas || '').trim();
  if (email.indexOf('@') < 0 && S.dealer.emailDomain) email += '@' + S.dealer.emailDomain;
  if (email.indexOf('@') < 0) throw new Error('Isi email lengkap.');
  const r = await S.db.auth.signInWithPassword({ email: email, password: password });
  if (r.error) throw new Error(r.error.message === 'Invalid login credentials' ? 'Email atau password salah.' : r.error.message);
  const p = await muatProfil(r.data.user.id);
  if (!p) {
    await S.db.auth.signOut();
    throw new Error('Akun ini tidak punya akses ke panel admin.');
  }
  return p;
}

export async function keluar() {
  try { await S.db.removeAllChannels(); } catch (e) {}
  try { await S.db.auth.signOut(); } catch (e) {}
  S.profil = null;
}

// ---------- pengaturan cabang ----------
export async function muatPengaturan() {
  const r = await S.db.from('pengaturan').select('kunci,nilai');
  S.set = {};
  (r.data || []).forEach(function(x) { S.set[x.kunci] = x.nilai; });
}
export function setting(kunci, bawaan) {
  const v = S.set[kunci];
  return (v !== undefined && v !== null && v !== '') ? v : (bawaan === undefined ? '' : bawaan);
}

// ---------- panggilan fungsi database ----------
export async function rpc(nama, args) {
  let r;
  try { r = await S.db.rpc(nama, args || {}); } catch (e) { return { ok: false, pesan: 'Koneksi gagal. Periksa internet Anda.', data: null }; }
  if (r.error) return { ok: false, pesan: r.error.message, data: null };
  const d = r.data || {};
  return { ok: d.success !== false, pesan: d.message || '', data: d };
}

// ---------- tanggal dan jam (zona Asia/Jakarta) ----------
export function hariIni() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function fmtTgl(iso) {
  const p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || '');
}
export function fmtJam(t) { return String(t || '').slice(0, 5); }
export function fmtWaktu(iso) {
  return new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ---------- tampilan ----------
export function toast(icon, title, ms) {
  Swal.fire({ toast: true, position: 'top', icon: icon, title: title, showConfirmButton: false, timer: ms || 2500 });
}

// Link WhatsApp/telepon dibuka di aplikasi luar (di app Flutter lewat saluran FlutterOpenUrl)
export function bukaLinkExternal(url) {
  if (window.FlutterOpenUrl && window.FlutterOpenUrl.postMessage) { window.FlutterOpenUrl.postMessage(url); return; }
  window.open(url, '_blank', 'noopener');
}

// ---------- pesan WhatsApp (teks sama dengan versi lama) ----------
export function normHp(hp) {
  let d = String(hp || '').split('').filter(function(c) { return c >= '0' && c <= '9'; }).join('');
  if (d.indexOf('620') === 0) d = '62' + d.slice(3);
  else if (d.indexOf('62') === 0) { /* sudah benar */ }
  else if (d.indexOf('0') === 0) d = '62' + d.slice(1);
  else if (d.indexOf('8') === 0) d = '62' + d;
  return d;
}

export function waLink(b, tipe) {
  const hp = normHp(b.no_hp);
  if (hp.length < 10) throw new Error('Nomor HP customer kosong / tidak valid.');
  const dealer = setting('NAMA_DEALER', S.dealer.nama || '');
  const info = setting('WA_ADMIN', '');
  const maps = setting('LINK_MAPS', '');
  const sa = b.sa || '-';
  const tgl = fmtTgl(b.tanggal), jam = fmtJam(b.jam);
  let pesan = '';
  if (tipe === 'CONFIRM') {
    pesan = 'Halo Bapak/Ibu ' + b.nama + ',\n\nBooking service Wuling Anda telah kami *KONFIRMASI*.\n\nID Booking: ' + b.kode +
      '\nKendaraan: ' + (b.model || '') + ' (' + b.nopol + ')\nTanggal: ' + tgl + '\nJam: ' + jam +
      '\nService Advisor: ' + sa + '\n\nLokasi: ' + maps + (info ? '\nInfo: ' + info + '\n\n' : '\n\n') +
      'Mohon datang 15 menit lebih awal dari jadwal.\n\nTerima kasih.\n' + dealer;
  } else if (tipe === 'SELESAI') {
    pesan = 'Halo Bapak/Ibu ' + b.nama + ',\n\nKendaraan Anda telah *SELESAI* di service.\n\nKendaraan: ' + (b.model || '') + ' (' + b.nopol +
      ')\nService Advisor: ' + sa + '\n\nLokasi: ' + maps + (info ? '\nInfo: ' + info + '\n\n' : '\n\n') +
      'Silakan datang untuk pengambilan kendaraan.\n\nTerima kasih.\n' + dealer;
  } else if (tipe === 'FOLLOWUP') {
    pesan = 'Halo Bapak/Ibu ' + b.nama + ',\n\nKami informasikan bahwa jadwal booking service Anda hari ini pukul ' + jam + ' di ' + dealer +
      ' sudah lewat, namun kami belum menerima kedatangan Bapak/Ibu.\n\nID Booking: ' + b.kode + '\nKendaraan: ' + (b.model || '') + ' (' + b.nopol +
      ')\n\nMohon informasikan apakah Bapak/Ibu masih akan datang hari ini, atau ingin melakukan reschedule ke jadwal lain.\n\nTerima kasih.\n' + dealer;
  } else if (tipe === 'REMINDER') {
    const alamat = setting('ALAMAT_DEALER', '');
    pesan = 'Halo Bapak/Ibu ' + b.nama + ',\n\nKami ingin mengingatkan bahwa Anda memiliki jadwal booking service Wuling *besok*.\n\nID Booking: ' + b.kode +
      '\nKendaraan: ' + (b.model || '') + ' (' + b.nopol + ')\nTanggal: ' + tgl + '\nJam: ' + jam + '\nJenis Service: ' + (b.jenis_service || '') +
      '\nService Advisor: ' + sa + '\n\nMohon datang 15 menit lebih awal dari jadwal.\n\n' + (alamat ? 'Alamat: ' + alamat + '\n' : '') +
      'Lokasi: ' + maps + (info ? '\nInfo: ' + info + '\n\n' : '\n\n') + 'Terima kasih.\n' + dealer;
  } else {
    throw new Error('Tipe WA tidak valid.');
  }
  return 'https://wa.me/' + hp + '?text=' + encodeURIComponent(pesan);
}
