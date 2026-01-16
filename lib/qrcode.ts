import QRCode from 'qrcode';

/**
 * 生成二维码图片的 Data URL
 */
export async function generateQRCode(data: string): Promise<string> {
  try {
    const dataUrl = await QRCode.toDataURL(data, {
      errorCorrectionLevel: 'M',
      type: 'image/png',
      width: 300,
      margin: 1,
    });
    return dataUrl;
  } catch (error) {
    console.error('Error generating QR code:', error);
    throw error;
  }
}

/**
 * 生成 Station 二维码数据
 */
export function generateStationQRData(stationId: string, serverUrl: string): string {
  return `${serverUrl}/station/${stationId}`;
}
