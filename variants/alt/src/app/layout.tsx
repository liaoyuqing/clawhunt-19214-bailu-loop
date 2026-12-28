import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "白鹭 · 社区旧物循环站",
  description: "虚构社区旧物置换与公益捐赠登记台的合成演练环境",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
