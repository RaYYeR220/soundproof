import type { NextConfig } from 'next';

export default {
  transpilePackages: ['soundproof', '@soundproof/panel'],
  poweredByHeader: false,
} satisfies NextConfig;
