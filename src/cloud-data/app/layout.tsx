import type { Metadata } from "next";
import "./globals.css";
import "./desk.css";

export const metadata: Metadata = {
  title: "杭州 AI 活动雷达",
  description: "从官方与主办方渠道发现杭州AI活动，查看内容、时间地点、要求、费用与报名方式。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
