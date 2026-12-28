/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ['sharp'],
  experimental: { workerThreads: false },
};
export default nextConfig;