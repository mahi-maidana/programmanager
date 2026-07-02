import "./globals.css";

export const metadata = {
  title: "Program Manager",
  description: "Shared program board — phases, activities, daily tasks and program logs",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <div className="pm-backdrop" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
