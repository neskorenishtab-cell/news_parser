import type { Metadata } from 'next';
import '@fontsource/raleway/cyrillic-400.css';
import '@fontsource/raleway/cyrillic-500.css';
import '@fontsource/raleway/cyrillic-600.css';
import '@fontsource/raleway/cyrillic-800.css';
import '@fontsource/raleway/latin-400.css';
import '@fontsource/raleway/latin-500.css';
import '@fontsource/raleway/latin-600.css';
import '@fontsource/raleway/latin-800.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Редакція новин — Захист Держави',
  description: 'Пошук новин і пости для Telegram-каналу ГО «Захист Держави»',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
