// ─── Configuration ────────────────────────────────────────────────────────────
const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const API_URL = '/api/prayer-times';
const REFRESH_INTERVAL = 30_000; // 30 s
const CLOCK_INTERVAL = 1_000;   // 1 s

// ─── State ────────────────────────────────────────────────────────────────────
let prayerTimes = null; // { Fajr: "04:32", Dhuhr: "12:05", ... }
let hijriDate = null;   // "1447-08-23" formatted string
let lastFetch = 0;

// ─── DOM References ───────────────────────────────────────────────────────────
const $clock = document.getElementById('clock');
const $gregorian = document.getElementById('gregorian-date');
const $hijri = document.getElementById('hijri-date');
const $nextName = document.getElementById('next-prayer-name');
const $nextTimer = document.getElementById('countdown-timer');
const $nextBar = document.getElementById('countdown-bar');
const $list = document.getElementById('schedule-list');
const $banner = document.getElementById('status-banner');

// ─── Window Controls ──────────────────────────────────────────────────────────
document.getElementById('btn-min').addEventListener('click', () => window.electronAPI?.minimize());
document.getElementById('btn-close').addEventListener('click', () => window.electronAPI?.close());

// ─── Utilities ────────────────────────────────────────────────────────────────
function parseTime(str) {
  // "04:32" or "04:32 PM" → minutes since midnight
  const [time, period] = str.split(' ');
  let [h, m] = time.split(':').map(Number);
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return h * 60 + m;
}

function formatCountdown(ms) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function formatHijri(hijri) {
  if (!hijri) return '';
  const monthNames = ['Muharram','Safar','Rabi al-Awwal','Rabi al-Thani','Jumada al-Awwal','Jumada al-Thani','Rajab','Shaban','Ramadan','Shawwal','Dhu al-Qi\'dah','Dhu al-Hijjah'];
  const month = monthNames[(hijri.month.number - 1) % 12] || hijri.month.en;
  return `${hijri.day} ${month} ${hijri.year} AH`;
}

function showBanner(msg) {
  $banner.textContent = msg;
  $banner.classList.remove('hidden');
  setTimeout(() => $banner.classList.add('hidden'), 8000);
}

// ─── Fetch Prayer Times ───────────────────────────────────────────────────────
async function fetchPrayerTimes() {
  try {
    const res = await fetch(API_URL, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (data._stale) showBanner('Showing cached data – reconnecting…');

    // Normalize times to 24h "HH:MM"
    prayerTimes = {};
    for (const p of PRAYERS) {
      const raw = data.timings?.[p];
      if (!raw) throw new Error(`Missing ${p} in API response`);
      prayerTimes[p] = raw.split(' ')[0]; // strip " AM"/" PM"
    }

    // Hijri date
    const h = data.date?.hijri;
    hijriDate = h ? formatHijri(h) : '';

    lastFetch = Date.now();
    updateSchedule();
  } catch (err) {
    console.error('[fetch]', err);
    showBanner(`Connection error: ${err.message}`);
  }
}

// ─── Update Schedule List ─────────────────────────────────────────────────────
function updateSchedule() {
  const items = $list.querySelectorAll('.schedule-item');
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  items.forEach(item => {
    const name = item.dataset.prayer;
    const timeStr = prayerTimes[name];
    item.querySelector('.prayer-time').textContent = timeStr || '--:--';

    const prayerMin = parseTime(timeStr);
    item.classList.toggle('passed', prayerMin < nowMin);
    item.classList.remove('active');
  });

  // Highlight active (next upcoming) prayer
  const next = getNextPrayer();
  if (next) {
    const activeItem = $list.querySelector(`[data-prayer="${next.name}"]`);
    activeItem?.classList.add('active');
  }
}

// ─── Get Next Prayer ──────────────────────────────────────────────────────────
function getNextPrayer() {
  if (!prayerTimes) return null;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  for (const p of PRAYERS) {
    const pm = parseTime(prayerTimes[p]);
    if (pm > nowMin) return { name: p, minutes: pm };
  }
  // All prayers passed → next is tomorrow's Fajr
  return { name: 'Fajr', minutes: parseTime(prayerTimes.Fajr) + 1440 };
}

// ─── Clock & Countdown Tick ───────────────────────────────────────────────────
function tick() {
  const now = new Date();

  // Clock
  $clock.textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $gregorian.textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  $hijri.textContent = hijriDate || '';

  // Countdown
  const next = getNextPrayer();
  if (next) {
    $nextName.textContent = next.name;

    let targetMs;
    if (next.minutes > 1440) {
      // Tomorrow
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const [h, m] = prayerTimes[next.name].split(':').map(Number);
      tomorrow.setHours(h, m, 0, 0);
      targetMs = tomorrow.getTime() - now.getTime();
    } else {
      const [h, m] = prayerTimes[next.name].split(':').map(Number);
      const target = new Date(now);
      target.setHours(h, m, 0, 0);
      targetMs = target.getTime() - now.getTime();
    }

    $nextTimer.textContent = formatCountdown(targetMs);

    // Progress bar: fraction of time elapsed since previous prayer
    const prev = getPrevPrayer(next.name);
    const prevMin = prev ? parseTime(prayerTimes[prev]) : 0;
    const totalSpan = next.minutes - prevMin;
    const elapsed = (now.getHours() * 60 + now.getMinutes()) - prevMin;
    const pct = Math.min(100, Math.max(0, (elapsed / totalSpan) * 100));
    $nextBar.style.width = `${pct}%`;
  }
}

function getPrevPrayer(currentName) {
  const idx = PRAYERS.indexOf(currentName);
  return idx > 0 ? PRAYERS[idx - 1] : null;
}

// ─── Day Rollover Detection ───────────────────────────────────────────────────
let lastDay = new Date().getDate();
function checkDayRollover() {
  const today = new Date().getDate();
  if (today !== lastDay) {
    lastDay = today;
    fetchPrayerTimes();
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────
fetchPrayerTimes();
setInterval(tick, CLOCK_INTERVAL);
setInterval(() => { fetchPrayerTimes(); checkDayRollover(); }, REFRESH_INTERVAL);
tick();   