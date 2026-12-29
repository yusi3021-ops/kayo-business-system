# Kayo Business System

> **Business made simple — manage your business from one place.**  
> Production-quality MERN (MongoDB Atlas, Express, React, Node.js) Business Management, POS, Inventory & Financial Accounting System.

- **Database:** MongoDB Atlas (mandatory cloud database — GridFS for product images, invoices & receipts)
- **Currency:** ETB only (no multi-currency, no tax/VAT)
- **Languages:** አማርኛ (Amharic, default), English, العربية (Arabic with full RTL)
- **Calendars:** Ethiopian (default for Amharic) & Gregorian (English/Arabic), configurable in Settings
- **Business Day:** Flexible start & end times in Addis Ababa (UTC+3), default `18:00 – 18:00`, editable to ANY time including `00:00`
- **Commissions:** Dynamic per-cashier & optional per-product override. Formula: `(Actual Selling Price − Base Price) × Rate`. Rate locked on sale. **Monthly-only payouts.**
- **Supplier Payables:** Separate AP tracking with due dates, partial payments, and automated reminder notifications
- **PWA & Offline Mode:** Installable Progressive Web App with safe offline pending sale queue & idempotent server sync

---

## Project Structure

```
ai-eadit/
├── README.md
├── backend/
│   ├── .env                 # Generated with strong random secrets (set your MongoDB Atlas URI!)
│   ├── .env.example
│   ├── package.json
│   ├── src/
│   │   ├── app.js           # Express app, Helmet, CORS, rate limit, routes
│   │   ├── server.js        # Bootstrap: MongoDB Atlas connect, GridFS, cron scheduler
│   │   ├── config/          # env.js, db.js (Atlas + transactions), storage.js (GridFS)
│   │   ├── models/          # 28 Mongoose collections (business-scoped, indexed, UTC timestamps)
│   │   ├── middleware/      # auth.js, permissions.js, upload.js, errorHandler.js
│   │   ├── utilities/       # businessDay.js, ethiopianCalendar.js, accounting.js, export.js, audit.js, notifications.js
│   │   ├── controllers/     # All REST business logic modules
│   │   ├── routes/          # RESTful API router (/api/*)
│   │   ├── jobs/            # node-cron flexible business-day closing & supplier reminders
│   │   └── scripts/         # initIndexes.js, seed.js
│   └── tests/
│       └── accounting.test.js
└── frontend/
    ├── .env
    ├── .env.example
    ├── package.json
    ├── vite.config.js       # Vite + PWA manifest & caching
    ├── tailwind.config.js   # Blue / Black / White design tokens + dark mode
    └── src/
        ├── api/client.js    # Axios with automatic JWT refresh
        ├── context/         # AuthContext, LanguageContext, ThemeContext, SystemContext
        ├── i18n/            # am.json (default), en.json, ar.json (RTL)
        ├── utils/           # calendar.js, format.js, offlineQueue.js
        ├── components/      # Layout, StatCard, PeriodSwitcher, Modal, ReceiptModal, Toast, CommonUI
        └── pages/
            ├── auth/        # LoginPage, SetupPage, ForgotPasswordPage
            ├── admin/       # 16 full Admin pages incl. Dashboard, Reports/Export, Settings
            ├── cashier/     # Mobile-friendly POS (16-step flow), Commission, Summary, Best-Sellers
            └── stock/       # Optional Stock Manager Dashboard & Low-Stock Alerts
```

---

## 1. MongoDB Atlas Setup (Mandatory)

1. Go to [MongoDB Atlas](https://cloud.mongodb.com/) and create a free/dedicated cluster.
2. Under **Database Access**, create a database user with Read & Write access.
3. Under **Network Access**, allow your IP address (or `0.0.0.0/0` for development).
4. Click **Connect → Drivers → Node.js** and copy your connection string:
   ```
   mongodb+srv://<username>:<password>@<cluster>.mongodb.net/kayo_business?retryWrites=true&w=majority
   ```
5. Open `backend/.env` and replace `MONGODB_URI` with your actual Atlas URI.

### Optional: Google OAuth for Admin
1. Create an OAuth 2.0 Client ID in Google Cloud Console.
2. Set `GOOGLE_CLIENT_ID` in `backend/.env` and `VITE_GOOGLE_CLIENT_ID` in `frontend/.env`.
3. After signing in as Admin, link or switch your Google account anytime in **Settings**.

---

## 2. Run Locally (Windows PowerShell)

### Sync MongoDB Atlas Indexes
```powershell
cd backend
npm.cmd run init-indexes
```

### Start Backend API (port 5000)
```powershell
cd backend
npm.cmd run dev
```

### Start Frontend React App (port 5173)
```powershell
cd frontend
npm.cmd run dev
```

*(Note: On Windows PowerShell where `npm.ps1` execution policy is restricted, use `npm.cmd`.)*

---

## 3. Initial Secure Admin Account Setup (No Default Passwords)

No default password or hardcoded credential exists anywhere in this codebase.

1. Open `backend/.env` and copy the generated `SETUP_TOKEN` value.
2. Open `http://localhost:5173/setup` in your browser.
3. Paste `SETUP_TOKEN`, enter your business **System Name**, **Admin Email**, strong **Password**, default **Language**, and **Business-Day Start/End times** (default `18:00 – 18:00`, can be set to `00:00` or any time).
4. Click **Initialize Kayo Business System** — this permanently creates your business, Admin account, roles, permissions catalog, and default expense categories.

---

## 4. Seed Demo Data (Optional)

To test with sample products (`Samsung A15`, `iPhone 13`, etc.), cashier `cashier1`, and optional stock manager `stock1`:

```powershell
cd backend
$env:SEED_ADMIN_EMAIL="owner@kayo.local"
$env:SEED_ADMIN_PASSWORD="YourStrongAdminPassword123!"
$env:SEED_STAFF_PASSWORD="YourStaffPassword123!"
npm.cmd run seed
```

---

## 5. Run Unit Tests

The accounting, commission, weighted-average cost, flexible Addis Ababa business-day (`18:00` and `00:00`), monthly-only payout, and Ethiopian calendar tests run with Node's built-in test runner:

```powershell
cd backend
npm.cmd test
```

---

## 6. Hard Business Rules Enforced

- **Sale saved before stock is reduced** inside MongoDB ACID transactions (with atomic `$gte` guard — stock can never go negative).
- **Historical prices & commission rates preserved** — changing rates or buying prices never alters past sales.
- **Commission counted exactly once**: `Gross Profit = Net Sales − COGS`, `Net Profit = Gross Profit − Operating Expenses − Commission`. Paying commissions settles the accrued liability and cash/bank balance without double-deducting profit.
- **Monthly-only commission payouts** (`POST /api/commissions/pay-monthly`).
- **Backend-enforced permissions** on every endpoint — unauthorized users cannot reach restricted data through API or UI.
- **Stock Manager is completely optional** and isolated from financial totals/commissions.
- **Flexible Business-Day Times** editable in Settings (including `00:00`) with idempotent cron closing & catch-up.
- **Offline mode** clearly queues sales as `PENDING` with idempotency keys and validates stock on server sync.
