# IronPulse — Personal Fitness, Visualizer & Tracker

A responsive, athletic dark-mode personal fitness web application built with **React, TypeScript, Vite, Tailwind CSS, Lucide React, and Recharts**. Zero backend required—all data persists locally in `localStorage` with one-click JSON export/import backups.

## Features

- **60fps Animated Exercise Library:** 14 upright (seated/standing) exercises tailored to **Nautilus Instinct** machines and the **Matrix Functional Trainer** (zero abdominal/crunch movements), complete with glowing active muscle highlights, synchronized live breathing cue bar (`Exhale (Push/Pull)` / `Inhale (Controlled Return)`), speed toggles (`0.5x`, `1x`, `1.5x`), Play/Pause, Prev/Next, optional Lower Back Extension toggle, and one-tap **Log This Exercise**.
- **Progressive Overload Workout Logger:** Visual calendar strip, date picker, quick templates (*Full Body A*, *Full Body B*, *Upper Body*, *Lower & Posterior*) + custom routine saving, automatic **Previous Session** reference (`Last: 70 lbs × 10`), emerald progressive overload win highlights, and a floating **Rest Timer** (`60s` / `90s` / `120s` / custom + Web Audio chime).
- **Tasks & Daily To-Do Manager:** Create, check off, edit inline, delete, and filter gym habits, nutrition goals, quick sets, and personal to-dos by `Today`, `Upcoming`, `Completed`, or `Category`, with `Once` / `Daily` / `Weekly` repeat support.
- **Body Weight & Progress Dashboard:** Quick weigh-in logger, 4 live KPI cards, and interactive Recharts line charts for **Body Weight Trend** (`30D` / `90D` / `All`) and **Strength Progression** (Max Weight or Total Volume across all 14 exercises).
- **PWA / Mobile Gym UX:** One-handed mobile bottom navigation bar, collapsible desktop sidebar, and `manifest.json` + app icons for Add to Home Screen full-screen mode.

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Free GitHub Pages Deployment Checklist

This repository is preconfigured with `base: './'`, hash-safe navigation (no 404 on refresh), and `.github/workflows/deploy.yml`.

1. **Push to GitHub (`main` branch):** Create a new GitHub repository and push this project to the `main` branch.
2. **Enable GitHub Pages via Actions:** Open your repository on GitHub → **Settings** → **Pages** → under **Build and deployment**, set **Source** to **GitHub Actions**.
3. **Verify & Install on Your Phone:** Wait ~1 minute for the **Deploy to GitHub Pages** workflow in the **Actions** tab to complete, open your live `https://<username>.github.io/<repo-name>/` URL on your phone, and choose **Add to Home Screen** for a full-screen gym app experience.
