# Ledgerly · Budget Bloom Pocket

A modern, mobile-first personal finance application with smart expense logging, monthly budgets, recurring subscription tracking, bill splitting, visual insights, and PIN protection.

The application is powered by an offline-first architecture with a complete **Google Sheets backend** via **Google Apps Script (`Code.gs`)** and an automated **Android APK build pipeline via GitHub Actions**.

---

## Architecture Overview

- **Frontend**: Built with React 19, TypeScript, TanStack Router / TanStack Start, Vite, Tailwind CSS v4, and Radix UI.
- **Backend (`Code.gs`)**: Standalone Google Apps Script running inside Google Sheets, exposing a full REST API for data persistence.
- **Data Synchronization**: Offline-first with local persistence in `localStorage`. Automatically syncs with Google Sheets whenever an internet connection is available.
- **Mobile Packaging**: Capacitor native Android container with biometrics, internet, and vibration permissions enabled.

---

## Google Apps Script Backend (`Code.gs`)

The backend script [`Code.gs`](./Code.gs) manages 6 sheets inside your Google Spreadsheet:

1. **`expenses`**: Transaction records (`id`, `user_id`, `date`, `title`, `amount`, `currency`, `category`, `note`, `payment_method`, `type`, `receipt_url`, `created_at`).
2. **`budgets`**: Monthly spending limits (`id`, `user_id`, `category`, `month`, `limit_amount`, `currency`).
3. **`recurring`**: Subscriptions and repeated bills (`id`, `user_id`, `name`, `amount`, `currency`, `frequency`, `next_due`, `category`, `status`).
4. **`splits`**: IOUs and shared expenses (`id`, `expense_id`, `payer_id`, `participant_name`, `amount_owed`, `settled`, `note`).
5. **`categories`**: Category definitions (`id`, `user_id`, `name`, `icon`, `color`).
6. **`users`**: User profiles and security preferences (`id`, `email`, `name`, `avatar_url`, `default_currency`, `pin_hash`, `biometrics_enabled`, `monthly_budget`, `created_at`, `updated_at`).

### Supported API Actions

- `ping`: Health check.
- `init_database`: Automatic sheet creation, header styling, and seeding default categories.
- `get_all_data`: Fast single round-trip fetch for all user data.
- `add_expense`, `update_expense`, `delete_expense`, `batch_sync_expenses`.
- `save_budget`: Single or batch category budget persistence.
- `save_recurring`, `delete_recurring`.
- `save_split`, `settle_split`, `delete_split`.
- `sync_user`: Profile and settings synchronization.
- `migrateOldExpenses`: One-click conversion for legacy expense spreadsheets.

---

## Quick Setup: Deploying the Backend

1. **Create or open a Google Sheet**:
   - Go to [Google Sheets](https://sheets.new) and create a new blank spreadsheet.
2. **Open Apps Script Editor**:
   - In Google Sheets menu, click **Extensions** > **Apps Script**.
3. **Paste `Code.gs`**:
   - Delete any default code in `Code.gs` and paste the entire contents of [`Code.gs`](./Code.gs).
4. **Deploy as Web App**:
   - Click **Deploy** > **New deployment**.
   - Select type: **Web app**.
   - **Execute as**: `Me (your email)`
   - **Who has access**: `Anyone` *(required for the web app to communicate with your sheet)*
   - Click **Deploy** and authorize permissions when prompted.
5. **Connect to the App**:
   - Copy the deployed **Web app URL** (ending in `/exec`).
   - In the app, click **Google Sheet** (or go to **Settings** > **Data & sync** > **Connect**), paste your URL, and click **Connect**.
   - Alternatively, create a `.env` file from [`.env.example`](./.env.example):
     ```env
     VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
     ```

---

## Android APK Build Pipeline (GitHub Actions)

An automated GitHub Actions workflow is configured in [`.github/workflows/build-apk.yml`](./.github/workflows/build-apk.yml).

### How It Works:
1. Every time you push to `main` (or run it manually from GitHub's **Actions** tab), GitHub Actions triggers automatically.
2. It sets up Node.js 20, Java 17, and the Android SDK.
3. Builds the web application, prepares the native assets, and invokes Gradle to assemble the Android APK.
4. Uploads the generated APK (`app-debug.apk`) as a downloadable artifact named **`ledgerly-android-apk`** on the GitHub Actions run summary page.
5. Download the APK directly from GitHub and install it on your Android phone!

---

## Key Features

- **Dashboard**: Monthly spending overview, budget pacing progress, net income/spending, and quick sync action.
- **Expenses**: Full transaction list, smart NLP text input (*e.g., "45 coffee with team"*), speech-to-text recognition, category filtering, search, and CSV export.
- **Commitments & Subscriptions**: Track recurring expenses (daily, weekly, monthly, yearly), auto-log renewals, and manage shared bill IOUs.
- **Visual Insights**: Category spending breakdown, savings rate calculation, and a 6-month historical trend chart.
- **Security & Privacy**: 4-digit PIN lock with temporary lockout after repeated failed attempts and biometric unlock.
- **Themes**: Dark, light, and system auto-theme support.

---

## Local Development

```sh
# Install dependencies
npm install

# Start development server
npm run dev

# Run test suite
npm test

# Build for production
npm run build

# Build and sync for Android native APK
npm run build:apk
```

---

## Built with Lovable

This project was built with [Lovable](https://lovable.dev).

- **Editor**: Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b8ee8636-dab5-4408-b102-670fd9c6527e).
- **Git Sync**: Changes pushed to `main` automatically sync back into the Lovable editor.
