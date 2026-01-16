import os from 'os';

/**
 * 获取本机局域网 IP 地址
 */
export function getLocalIP(): string {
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

/**
 * 获取服务器 URL
 */
export function getServerUrl(port: number = 3000): string {
  if (typeof window !== 'undefined') {
    // 客户端：获取当前页面的 hostname，如果是 localhost 则尝试获取 IP
    const hostname = window.location.hostname;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      // 在浏览器中无法直接获取本机 IP，需要从服务器获取
      // 这里先返回当前 origin，实际 IP 应该从服务器配置获取
      return window.location.origin;
    }
    return window.location.origin;
  }
  
  // 服务端：使用本机 IP
  const ip = getLocalIP();
  return `http://${ip}:${port}`;
}

/**
 * 获取用于分享的服务器 URL（始终使用 IP）
 */
export function getShareServerUrl(port: number = 3000): string {
  if (typeof window !== 'undefined') {
    // 客户端：尝试从当前 URL 获取端口，然后使用 IP
    const currentPort = window.location.port || port.toString();
    // 注意：浏览器中无法直接获取本机 IP，需要从服务器 API 获取
    // 这里先返回一个占位符，实际应该调用 API 获取
    return `http://${window.location.hostname}:${currentPort}`;
  }
  
  // 服务端：使用本机 IP
  const ip = getLocalIP();
  return `http://${ip}:${port}`;
}
