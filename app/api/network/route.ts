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

export async function GET(request: Request) {
  try {
    // 优先使用环境变量配置的外部 URL（适用于 Docker 部署）
    const externalUrl = process.env.EXTERNAL_URL || process.env.NEXT_PUBLIC_SERVER_URL;
    if (externalUrl) {
      try {
        const url = new URL(externalUrl);
        console.log('Network API: Using EXTERNAL_URL=', externalUrl);
        return NextResponse.json({
          ip: url.hostname,
          port: url.port || (url.protocol === 'https:' ? '443' : '80'),
          url: externalUrl,
        });
      } catch (e) {
        console.warn('Invalid EXTERNAL_URL format, falling back to auto-detection');
      }
    }

    // 尝试从请求头获取 Host（适用于反向代理场景）
    const hostHeader = request.headers.get('host');
    if (hostHeader) {
      const protocol = request.headers.get('x-forwarded-proto') || 'http';
      const port = process.env.PORT || process.env.NEXT_PUBLIC_PORT || '3000';
      // 如果 Host 头包含端口，使用它；否则使用环境变量中的端口
      const hostParts = hostHeader.split(':');
      const hostname = hostParts[0];
      const hostPort = hostParts[1] || port;
      
      // 检查是否是 Docker 容器的内部 IP（172.x.x.x, 10.x.x.x, 192.168.x.x）
      const isDockerIP = /^(172\.(1[6-9]|2[0-9]|3[0-1])\.|10\.|192\.168\.)/.test(hostname);
      
      if (!isDockerIP && hostname !== 'localhost' && hostname !== '127.0.0.1') {
        const url = `${protocol}://${hostname}${hostPort !== '80' && hostPort !== '443' ? `:${hostPort}` : ''}`;
        console.log('Network API: Using Host header=', url);
        return NextResponse.json({
          ip: hostname,
          port: hostPort,
          url,
        });
      }
    }

    // 回退到自动检测（在 Docker 中可能不准确）
    const ip = getLocalIP();
    const port = process.env.PORT || process.env.NEXT_PUBLIC_PORT || '3000';
    const url = `http://${ip}:${port}`;
    
    console.log('Network API: Auto-detected IP=', ip, 'Port=', port, 'URL=', url);
    console.warn('Warning: In Docker, auto-detected IP may be container IP. Set EXTERNAL_URL environment variable for correct URL.');
    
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
