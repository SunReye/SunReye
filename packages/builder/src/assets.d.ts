// What a consumer's bundler hands the package for an asset it ships: Vite's `?url` import.

declare module "*.wasm?url" {
  const url: string;
  export default url;
}
