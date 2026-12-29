import React from 'react';
import '../index.css';

export const metadata = {
  title: 'UNO',
  description: 'Play UNO against the computer or with friends in private rooms.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-slate-950 text-slate-100 font-sans">
        {children}
      </body>
    </html>
  );
}
