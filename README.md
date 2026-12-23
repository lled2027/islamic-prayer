# 🕌 Prayer Widget

A cross-platform desktop prayer-time widget with an **iOS 16 glassmorphic** UI, built with **Electron + Express**.

## Features

- Live prayer times (Fajr, Dhuhr, Asr, Maghrib, Isha) for **Seeb / Muscat, Oman**
- Real-time countdown to the next prayer with a progress bar
- Hijri + Gregorian date display
- Auto-refresh every 30 s with stale-cache fallback on network failure
- Frameless, transparent window with drag-to-move title bar
- Cross-platform: Windows, macOS, Linux

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop shell | Electron 31 |
| Local server | Express 4 |
| Data source | [Aladhan API](https://aladhan.com/prayer-times-api) (Umm al-Qura method) |
| UI | Vanilla HTML/CSS/JS – glassmorphism, backdrop-filter |

## Getting Started

### Prerequisites

- **Node.js** ≥ 18
- **npm** ≥ 9

### Install & Run

```bash
cd prayer-widget
npm install
npm start   