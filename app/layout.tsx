import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LocalStation - P2P 文件分享',
  description: '局域网多设备 P2P 文件分享系统',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
