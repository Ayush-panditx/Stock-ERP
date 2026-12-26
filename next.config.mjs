import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/** @returns {import('next').NextConfig} */
export default function config(phase) {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    devIndicators: false,
    ...(dev ? {
      async rewrites() {
        return [{ source: '/api/:path*', destination: 'http://127.0.0.1:3001/api/:path*' }];
      },
    } : { output: 'export' }),
  };
}
