'use client';

import { useState, useEffect } from 'react';
import { signalingClient } from '@/lib/client/signaling-client';
import { generateQRCode, generateStationQRData } from '@/lib/qrcode';
import { getServerUrl } from '@/lib/network';
import styles from './StationCreator.module.css';

interface StationCreatorProps {
  onStationCreated: (stationId: string, deviceId: string) => void;
}

export default function StationCreator({ onStationCreated }: StationCreatorProps) {
  const [deviceName, setDeviceName] = useState('');
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [stationId, setStationId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = signalingClient.onMessage((message) => {
      if (message.type === 'station-created') {
        setStationId(message.stationId);
        setDeviceId(message.deviceId);
        onStationCreated(message.stationId, message.deviceId);
        
        // 生成二维码
        const serverUrl = getServerUrl();
        const qrData = generateStationQRData(message.stationId, serverUrl);
        generateQRCode(qrData).then(setQrCode);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [onStationCreated]);

  const handleCreate = () => {
    signalingClient.send({
      type: 'create-station',
      deviceName: deviceName || undefined,
    });
  };

  return (
    <div className={styles.container}>
      <h2>创建 Station</h2>
      <div className={styles.form}>
        <input
          type="text"
          placeholder="设备名称（可选）"
          value={deviceName}
          onChange={(e) => setDeviceName(e.target.value)}
          className={styles.input}
        />
        <button onClick={handleCreate} className={styles.button}>
          创建
        </button>
      </div>
      
      {qrCode && stationId && (
        <div className={styles.result}>
          <div className={styles.qrCode}>
            <img src={qrCode} alt="Station QR Code" />
          </div>
          <div className={styles.info}>
            <p><strong>Station ID:</strong> {stationId}</p>
            <p><strong>设备 ID:</strong> {deviceId}</p>
            <p className={styles.hint}>扫描二维码或分享 Station ID 让其他设备加入</p>
          </div>
        </div>
      )}
    </div>
  );
}
