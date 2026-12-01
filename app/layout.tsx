import "./globals.css";
export const metadata = { title: "Vampir Köylü Online", description: "Arkadaşlarınla gerçek zamanlı Vampir Köylü" };
export const viewport = { width: "device-width", initialScale: 1, maximumScale: 1 };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="tr"><body>{children}</body></html>);
}
