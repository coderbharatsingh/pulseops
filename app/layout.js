import "./globals.css";

export const metadata = {
  title: "PulseOps | Service Operations",
  description: "A clear view of service usage, reliability, and cost.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
