import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import { Navbar } from "@/components/ui/layout/Navbar";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Travel Planning & Booking Platform",
  description: "Search flights, book hotels and plan itineraries.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        <Suspense fallback={<header className="h-14 border-b" />}>
          <Navbar />
        </Suspense>
        {children}
      </body>
    </html>
  );
}