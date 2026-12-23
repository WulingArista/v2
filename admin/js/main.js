// main.js: pembuka aplikasi (login, kerangka, sidebar, jam, realtime)
import { S, g, muatKonfigurasi, pulihkanSesi, masuk, keluar, muatPengaturan, setting, toast } from './core.js';
import { mulaiDaftarBooking, muatUlangDiam } from './booking.js';

const SB_KEY = 'wuling_admin_sidebar_mini';

function tampil(id) {
  ['layarMuat', 'layarGalat', 'layarLogin', 'layarApp'].forEach(function(x) { g(x).style.display = (x === id) ? (x === 'layarApp' ? 'block' : 'flex') : 'none'; });
}
function galat(teks) { g('galatIsi').textContent = teks; tampil('layarGalat'); }

function sedangMobile() { return window.innerWidth <= 820; }
function ukurHeader() {
  const h = g('hdr');
  if (h) document.documentElement.style.setProperty('--hdr-h', h.offsetHeight + 'px');
}

function atur() {
  ukurHeader();
  const sb = g('sidebar');
  if (sedangMobile()) { sb.classList.remove('mini'); }
  else {
    let mini = false;
    try { mini = localStorage.getItem(SB_KEY) === '1'; } catch (e) {}
    sb.classList.toggle('mini', mini);
    sb.classList.remove('open');
    g('sbBackdrop').classList.remove('show');
  }
}

function toggleSidebar() {
  const sb = g('sidebar');
  if (sedangMobile()) {
    const buka = !sb.classList.contains('open');
    sb.classList.toggle('open', buka);
    g('sbBackdrop').classList.toggle('show', buka);
  } else {
    const mini = !sb.classList.contains('mini');
    sb.classList.toggle('mini', mini);
    try { localStorage.setItem(SB_KEY, mini ? '1' : '0'); } catch (e) {}
  }
}
function tutupSidebarMobile() {
  if (!sedangMobile()) return;
  g('sidebar').classList.remove('open');
  g('sbBackdrop').classList.remove('show');
}

function perbaruiJam() {
  const n = new Date();
  g('jam').textContent = n.toLocaleTimeString('id-ID');
  g('tanggalText').textContent = n.toLocaleDateString('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function pasangRealtime() {
  S.db.channel('bookings-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, function() { muatUlangDiam(); })
    .subscribe();
  // cadangan bila koneksi realtime terputus
  setInterval(function() { if (!document.hidden) muatUlangDiam(); }, 90000);
}

let appTerpasang = false;
async function bukaApp() {
  await muatPengaturan();
  const nama = setting('NAMA_DEALER', S.dealer.nama || 'Wuling');
  g('dealerNama').textContent = nama;
  g('dealerSub').textContent = 'Panel Admin Booking • ' + (S.profil ? S.profil.nama : '');
  const logo = setting('LOGO_URL', '');
  if (logo) {
    g('logoImg').src = logo; g('logoImg').style.display = 'block'; g('logoIcon').style.display = 'none';
    g('logoImg').onerror = function() { g('logoImg').style.display = 'none'; g('logoIcon').style.display = 'flex'; };
  } else { g('logoIcon').textContent = nama.charAt(0) || 'W'; }
  document.title = 'Panel Admin - ' + nama;

  tampil('layarApp');
  if (!appTerpasang) {
    appTerpasang = true;
    g('btnBurger').addEventListener('click', toggleSidebar);
    g('sbBackdrop').addEventListener('click', tutupSidebarMobile);
    g('btnLogout').addEventListener('click', async function() {
      await keluar();
      location.reload();
    });
    Array.prototype.forEach.call(document.querySelectorAll('#sidebar .sb-item'), function(b) {
      b.addEventListener('click', function() {
        tutupSidebarMobile();
        if (b.dataset.segera) toast('info', b.dataset.segera + ' belum dipindahkan ke versi baru. Menyusul di tahap berikutnya.', 3500);
      });
    });
    window.addEventListener('resize', atur);
    perbaruiJam();
    setInterval(perbaruiJam, 1000);
  }
  atur();
  setTimeout(ukurHeader, 300);
  pasangRealtime();
  await mulaiDaftarBooking();
}

function tampilLogin() {
  g('loginDealer').textContent = S.dealer.nama || 'Panel Admin Booking';
  tampil('layarLogin');
  g('formLogin').addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn = g('btnLogin'), err = g('loginErr');
    err.textContent = '';
    btn.disabled = true;
    btn.textContent = 'Memeriksa...';
    try {
      await masuk(g('loginEmail').value, g('loginPass').value);
      g('loginPass').value = '';
      await bukaApp();
    } catch (x) {
      err.textContent = x.message || 'Gagal masuk.';
    }
    btn.disabled = false;
    btn.textContent = 'Masuk';
  });
}

async function mulai() {
  try { await muatKonfigurasi(); } catch (e) { galat(e.message); return; }
  document.title = 'Panel Admin - ' + (S.dealer.nama || S.kode);
  let p = null;
  try { p = await pulihkanSesi(); } catch (e) { p = null; }
  if (p) await bukaApp(); else tampilLogin();
}

mulai();
