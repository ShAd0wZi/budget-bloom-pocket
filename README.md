# Budget Bloom Pocket

Only frontend no need backend



Got it — here’s the frontend-only version. It should use local/mock data and simulated states, with no real backend, authentication, or Google Sheets integration.



## Prompt



Build the final **frontend-only** version of a mobile personal finance app. Use local mock data, local state management, and simulated loading/sync states. Do **not** implement a real backend, database, authentication service, Google Sheets integration, or cloud sync. Prioritize a polished, intuitive UI, smooth animations, clean component structure, and realistic placeholder data.



### 1. PIN Lock Screen



- 4-dot PIN entry with haptic feedback

- Biometric unlock button for Face ID / Fingerprint when available

- Clear error message for an incorrect PIN

- Automatically prompt biometric authentication on app launch

- Brute-force protection with a temporary lockout after repeated failed attempts

- “Forgot PIN” recovery flow, simulated entirely on the frontend



### 2. Dashboard



- Time-based greeting header using a mock user name

- Database connection status pill: Sheets Live, Demo, or Connect

- Lock button when PIN protection is active

- Hero card showing monthly total spent with a budget progress bar

- Budget pacing celebration badge, such as “Great pacing!”

- Quick actions: Log Expense, Insights, and Commitments

- Quick stats tiles for active subscriptions and total amount owed by friends

- Recent expenses list showing the top 5 entries with category icons, amounts, and dates

- Pull-to-refresh that simulates a sync with a short loading state

- Connect Google Sheet modal trigger, opening a frontend-only modal

- Dynamically display the user’s name from local app state

- Correctly map each expense category to its matching icon

- Sort expenses by date, newest first



### 3. Expenses List + Add Modal



- Full expense list with search

- Horizontally scrollable category filter chips

- Expense cards showing category icon, name, note, date, sync status, receipt indicator, amount, and delete action

- Tap an expense card to open Expense Detail

- Add Expense modal with:

  - Smart NLP-style input bar, for example: “45 coffee with team”

  - Voice input button, UI-only or using the device’s available speech input

  - Amount input with a currency picker

  - Currency conversion preview using static/mock exchange rates

  - Category grid picker

  - Note or description field

  - Receipt attachment through camera and gallery

  - Receipt preview with a remove button

  - Save button

- Fix category icons so every category displays the correct icon

- Fix receipt image selection so it does not crash on supported devices

- Add a date picker so users can log expenses for past or future dates

- Allow editing an existing expense

- Add an expense type selector: Expense, Income, or Transfer



### 4. Insights



- Month navigator with previous and next arrows

- Overview card showing total spent for the selected month and an export button

- Budget health section showing spent amount versus limit with a progress bar

- “Manage Category Budgets” link that opens the Budget Manager modal

- Smart insights showing top spending category and daily average spend

- Donut chart for the top 5 spending categories

- Color distribution bar

- Category breakdown list with individual progress bars and percentages

- Bar chart showing spending by category

- Line chart showing a 6-month spending trend

- CSV export that generates a file locally and opens the share sheet

- Budget Manager modal with per-category limit inputs and a save-all action

- Re-initialize the Budget Manager modal whenever the selected month changes

- Show a loading indicator during CSV export

- Add an income versus expense comparison section



### 5. Commitments



- Segmented control with Subscriptions and Split Bills tabs

- Subscriptions list showing name, amount, frequency, next due date, and delete action

- Add subscription modal with service name, amount, and frequency

- Split Bills list showing person, note, amount, and a settle/unsettle toggle

- “Total Owed To You” banner

- Add split modal with person, amount, and note

- Helpful empty states for both tabs

- Allow editing an existing subscription

- Add a category selector when creating a subscription

- Include Daily as a subscription frequency option

- Allow deleting split bills

- Automatically create a local expense entry when a subscription renewal is simulated



### 6. Settings



- Google Sheets connection row that opens a frontend-only Connect Sheet modal

- Sync with Google Sheets row showing a simulated last sync timestamp

- 4-digit PIN lock toggle with a remove confirmation

- Biometric unlock toggle, requiring PIN protection to be enabled first

- “Lock Vault Now” button

- Base currency picker supporting 12 currencies

- Theme mode selector: Dark, Light, and System

- About section with app name and version information

- Clear data / reset app option with confirmation

- Logout option that returns the user to the PIN Lock Screen

- Notification preferences allowing users to enable or disable budget alerts

- Remove the notification test button from the final release



### 7. Expense Detail



- Back navigation button

- Amount hero card showing currency and sync status badge

- Detail rows for date, category, note, currency, payment method, type, and expense ID

- Receipt image viewer

- “No receipt attached” placeholder

- Associated splits list with settle status

- Delete button with confirmation

- Edit expense button

- Share individual expense option



### General Requirements



- Frontend only: all data should be stored locally or mocked in memory/local storage

- No real API calls, backend endpoints, OAuth, or cloud database integration

- Simulate sync, connection status, and loading states convincingly

- Use consistent typography, spacing, colors, and iconography across all screens

- Support dark and light themes

- Handle loading, empty, error, and offline states gracefully

- Keep sensitive-looking data protected behind PIN or biometric authentication

- Ensure every user action has clear feedback, such as loading states, success toasts, or error 

messages

- Make the app production-ready from a UI/UX perspective, accessible, and responsive across supported device sizes

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b8ee8636-dab5-4408-b102-670fd9c6527e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
