/** Static export: no server. Deploys to Vercel (or any static host) as plain files. */
const nextConfig = { output: 'export', trailingSlash: true, images: { unoptimized: true }, reactStrictMode: true };
export default nextConfig;
