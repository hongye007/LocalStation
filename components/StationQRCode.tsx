'use client';

import { useState, useEffect } from 'react';
import { generateQRCode, generateStationQRData } from '@/lib/qrcode';
import styles from './StationQRCode.module.css';

interface StationQRCodeProps {
  stationId: string;
}

export default function StationQRCode({ stationId }: StationQRCodeProps) {
  const [qrCode, setQrCode] = useState<string | null>(null);

  useEffect(() => {
    if (stationId) {
      // 从 API 获取服务器 IP 地址
      fetch('/api/network')
        .then(res => res.json())
        .then(data => {
          console.log('Network API response:', data);
          const serverUrl = data.url || `http://${data.ip}:${data.port}`;
          console.log('Using server URL for QR code:', serverUrl);
          const qrData = generateStationQRData(stationId, serverUrl);
          return generateQRCode(qrData);
        })
        .then(setQrCode)
        .catch((error) => {
          console.error('Failed to generate QR code:', error);
          // 如果 API 失败，尝试使用当前 origin
          const fallbackUrl = window.location.origin;
          const qrData = generateStationQRData(stationId, fallbackUrl);
          generateQRCode(qrData).then(setQrCode);
        });
    }
  }, [stationId]);

  if (!qrCode) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>正在生成二维码...</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.qrCodeWrapper}>
        <div className={styles.qrCode}>
          <img src={qrCode} alt="Station QR Code" />
        </div>
        <div className={styles.qrCodeEnlarged}>
          <img src={qrCode} alt="Station QR Code Enlarged" />
        </div>
        <div className={styles.tooltip}>扫描二维码加入此 Station</div>
      </div>
    </div>
  );
}
