# Stock ERP

Stock ERP uses Next.js App Router, React, TypeScript, Tailwind CSS, Motion and Capacitor. The Express API handles accounts and the SQLite ledger. Android uses the local ledger and connects to the account service over HTTPS.

## Web

Use Node.js 24 and npm. Run `npm ci` for a fresh checkout. Copy `.env.example` to `.env` to configure the delivery services for account recovery.

- `npm run dev` starts Next.js at http://localhost:5173 and the API on port 3001.
- `npm run typecheck` checks TypeScript. `npm test` runs the Node test suite.
- `npm run build` creates the static frontend in `out/`.
- `npm start` serves the export and API together on port 3001. Stop the development server first.

The Next.js entry point is `app/page.tsx`. Screens in `src/screens/` use the existing hash navigation. The login assets live in `public/login/`. Preserve the database files under `data/` across deployments.

## Android

Install JDK 21 and Android SDK platform 37. Set `JAVA_HOME` and `ANDROID_HOME` and check that `android/local.properties` points to the installed SDK.

Set `NEXT_PUBLIC_AUTH_URL` in `.env` to the public HTTPS origin of the account service without a trailing slash or API path. This value goes into the frontend at build time. Keep credentials in server-only environment variables.

On Windows, `npm run build:apk` exports the frontend, copies it into Android and builds the debug APK at `Stock ERP.apk`. To refresh just the Android web assets after a web build, run `npx cap copy android`.
