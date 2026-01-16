'use client';

import { useState, useRef } from 'react';
import { FileMetadata } from '@/types';
import { extractFileMetadata, saveFile, formatFileSize } from '@/lib/client/file-handler';
import styles from './FileShare.module.css';

interface FileShareProps {
  deviceId: string | null;
  onFileShared: (file: FileMetadata) => void;
}

export default function FileShare({ deviceId, onFileShared }: FileShareProps) {
  const [files, setFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files || []);
    if (selectedFiles.length === 0 || !deviceId) return;

    const newFiles: File[] = [];
    for (const file of selectedFiles) {
      const metadata = extractFileMetadata(file, deviceId);
      await saveFile(file, metadata);
      onFileShared(metadata);
      newFiles.push(file);
    }
    setFiles(prev => [...prev, ...newFiles]);
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const droppedFiles = Array.from(event.dataTransfer.files);
    if (droppedFiles.length === 0 || !deviceId) return;

    const newFiles: File[] = [];
    for (const file of droppedFiles) {
      const metadata = extractFileMetadata(file, deviceId);
      await saveFile(file, metadata);
      onFileShared(metadata);
      newFiles.push(file);
    }
    setFiles(prev => [...prev, ...newFiles]);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
  };

  return (
    <div className={styles.container}>
      <h3>分享文件</h3>
      <div
        className={styles.dropZone}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleFileSelect}
          className={styles.fileInput}
        />
        <div className={styles.dropZoneContent}>
          <p>点击或拖拽文件到这里</p>
          <p className={styles.hint}>支持多文件选择</p>
        </div>
      </div>
      {files.length > 0 && (
        <div className={styles.fileList}>
          <h4>已分享的文件:</h4>
          <ul>
            {files.map((file, index) => (
              <li key={index}>
                <span>{file.name}</span>
                <span className={styles.fileSize}>{formatFileSize(file.size)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
