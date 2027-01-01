/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Contact notes have no length limit in the API; the default of 1 MB is easy to reach by pasting.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
