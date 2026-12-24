declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  interface ImageHandle {
    is_primary(): boolean;
    get_width(): number;
    get_height(): number;
    display(target: ImageData, done: (result: ImageData | null) => void): void;
    free(): void;
  }
  export default function createHeif(): Promise<{
    HeifDecoder: new () => { decode(bytes: Uint8Array): ImageHandle[] };
  }>;
}
