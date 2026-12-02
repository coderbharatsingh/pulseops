import "./globals.css";
import { Providers } from "./providers.js";

export const metadata = {
  title: "PulseOps | Service Operations",
  description: "A clear view of service usage, reliability, and cost.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
