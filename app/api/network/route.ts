import { NextResponse } from 'next/server';
import os from 'os';

function getLocalIP(): string {
  const interfaces = os.networkInterfaces();
  
  for (const name of Object.keys(interfaces)) {
    const iface = interfaces[name];
    if (!iface) continue;
    
    for (const addr of iface) {
      // 跳过内部（即 127.0.0.1）和非 IPv4 地址
      if (addr.family === 'IPv4' && !addr.internal) {
        return addr.address;
      }
    }
  }
  
  return 'localhost';
}

export async function GET() {
  try {
    const ip = getLocalIP();
    const port = process.env.PORT || process.env.NEXT_PUBLIC_PORT || '3000';
    const url = `http://${ip}:${port}`;
    
    console.log('Network API: IP=', ip, 'Port=', port, 'URL=', url);
    
    return NextResponse.json({
      ip,
      port,
      url,
    });
  } catch (error) {
    console.error('Failed to get network info:', error);
    return NextResponse.json(
      { error: 'Failed to get network info' },
      { status: 500 }
    );
  }
}
