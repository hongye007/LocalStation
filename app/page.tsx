'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { signalingClient } from '@/lib/client/signaling-client';
import { getServerUrl } from '@/lib/network';
import { loadICEServerConfig } from '@/lib/webrtc-config';
import StationCreator from '@/components/StationCreator';
import StationJoiner from '@/components/StationJoiner';
import ThemeToggle from '@/components/ThemeToggle';
import styles from './page.module.css';

export default function Home() {
  const [connected, setConnected] = useState(false);
  const [stationId, setStationId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    // 加载 WebRTC ICE 服务器配置（包括 TURN 服务器）
    loadICEServerConfig().then(() => {
      // 连接到信令服务器
      const serverUrl = getServerUrl();
      return signalingClient.connect(serverUrl);
    }).then(() => {
      setConnected(true);
    }).catch((error) => {
      console.error('Failed to connect:', error);
    });

    return () => {
      signalingClient.disconnect();
    };
  }, []);

  const handleStationCreated = (createdStationId: string, deviceId: string) => {
    setStationId(createdStationId);
    router.push(`/station/${createdStationId}`);
  };

  const handleStationJoined = (joinedStationId: string, deviceId: string) => {
    setStationId(joinedStationId);
    router.push(`/station/${joinedStationId}`);
  };

  if (!connected) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>正在连接服务器...</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <div className={styles.header}>
          <h1>LocalStation</h1>
          <p>局域网 P2P 文件分享系统</p>
        </div>
        <ThemeToggle />
      </div>

      <div className={styles.content}>
        <StationCreator onStationCreated={handleStationCreated} />
        <div className={styles.divider}>
          <span>或</span>
        </div>
        <StationJoiner onStationJoined={handleStationJoined} />
      </div>
    </div>
  );
}
