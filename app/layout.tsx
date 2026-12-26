import type { Metadata, Viewport } from 'next';
import { MotionProvider } from './motion-provider';
import '@fontsource-variable/geist';
import '../src/index.css';

export const metadata: Metadata = {
  title: 'Stock ERP ? Inventory, GST Invoicing & Customer Payments',
  icons: { icon: '/appicon-symbol.png', apple: '/appicon-symbol.png' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-[var(--erp-btn-primary)] selection:text-[var(--erp-btn-text)]">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
