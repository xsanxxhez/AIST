import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
// Внешние пакеты для server components
serverExternalPackages: ['mammoth', 'pdf2json', '@prisma/client'],

// Экспериментальные фичи
experimental: {
serverActions: {
bodySizeLimit: '10mb',
},
},

// Отключаем strict mode
reactStrictMode: false,

// Настройки для работы с файлами
webpack: (config) => {
    config.module.rules.push({
      test: /\.node$/,
      use: 'node-loader',
    });
    return config;
  },

  // Настройки для production
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },

  // Настройки для изображений
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '**.googleusercontent.com',
      },
    ],
  },

  // Настройки для TypeScript
  typescript: {
    ignoreBuildErrors: false,
  },

  // Настройки для ESLint
  eslint: {
    ignoreDuringBuilds: false,
  },

  trailingSlash: false,
  poweredByHeader: false,
  compress: true,
}

export default nextConfig