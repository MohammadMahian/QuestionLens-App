// The parts of the "qrcode" package the admin panel uses (it ships no types of its own).
declare module 'qrcode' {
  interface Options { margin?: number; width?: number; errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }
  const QRCode: { toDataURL(text: string, opts?: Options): Promise<string> }
  export default QRCode
}
