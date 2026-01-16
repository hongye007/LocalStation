'use client';

import { DeviceInfo } from '@/types';
import styles from './DeviceList.module.css';

interface DeviceListProps {
  devices: DeviceInfo[];
  currentDeviceId: string | null;
}

export default function DeviceList({ devices, currentDeviceId }: DeviceListProps) {
  return (
    <div className={styles.container}>
      <h3>设备列表 ({devices.length})</h3>
      <div className={styles.devices}>
        {devices.length === 0 ? (
          <p className={styles.empty}>暂无设备</p>
        ) : (
          devices.map((device) => (
            <div
              key={device.id}
              className={`${styles.device} ${
                device.id === currentDeviceId ? styles.current : ''
              }`}
            >
              <div className={styles.deviceInfo}>
                <span className={styles.deviceName}>{device.name}</span>
                {device.id === currentDeviceId && (
                  <span className={styles.badge}>当前设备</span>
                )}
              </div>
              <div className={styles.fileCount}>
                分享 {device.files.length} 个文件
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
