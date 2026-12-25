declare module 'opencc-js' {
  export function Converter(pair: { from: string; to: string }): (input: string) => string;
}
declare module 'qrcode' {
  export function toDataURL(
    text: string,
    options: { errorCorrectionLevel: string; width: number },
  ): Promise<string>;
}
