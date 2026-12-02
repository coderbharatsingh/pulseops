import "./globals.css";
import "react-loading-skeleton/dist/skeleton.css";
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";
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
