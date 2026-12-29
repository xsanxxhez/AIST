import type { NextConfig } from 'next'
const config: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ['mammoth', 'pdf2json', '@prisma/client'],
  poweredByHeader: false,
  devIndicators: false,
}
export default config
