import "./globals.css";
import Providers from "./providers";

export const metadata = {
  title: "Aura - Vision Through Sound",
  description:
    "The Aura App empowers visually impaired learners through a suite of AI-driven tools.",
  icons: {
    icon: "/logo.jpg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
